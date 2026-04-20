import { env } from "../../config/env.js";
import {
  ChangedFile,
  CommentDraft,
  FilePatchSummary,
  PublishedCommentResult,
  PipelineSummary,
  PullRequestComment,
  PullRequestContext
} from "../../types/analysis.js";
import { parsePrUrl } from "../../utils/parsePrUrl.js";

interface BitbucketPullRequestResponse {
  id: number;
  title: string;
  description?: string;
  updated_on: string;
  author?: {
    display_name?: string;
  };
  reviewers?: Array<{
    display_name?: string;
    approved?: boolean;
  }>;
  source?: {
    branch?: {
      name?: string;
    };
  };
  destination?: {
    branch?: {
      name?: string;
    };
  };
  participants?: Array<{
    approved?: boolean;
  }>;
}

interface PaginatedResponse<T> {
  values: T[];
}

interface BitbucketCommentResponse {
  id: number;
  created_on?: string;
  updated_on?: string;
  content?: {
    raw?: string;
  };
  inline?: {
    path?: string;
    from?: number;
    to?: number;
    start_from?: number;
    start_to?: number;
  };
  parent?: {
    id?: number;
  };
  links?: {
    html?: {
      href?: string;
    };
  };
  pending?: boolean;
  deleted?: boolean;
  user?: {
    display_name?: string;
  };
}

export class BitbucketApiService {
  isConfigured(): boolean {
    return Boolean(env.BITBUCKET_EMAIL && env.BITBUCKET_API_TOKEN);
  }

  async getPullRequestContext(prUrl: string): Promise<PullRequestContext> {
    const parsed = parsePrUrl(prUrl);
    const basePath = `/repositories/${parsed.workspace}/${parsed.repository}/pullrequests/${parsed.pullRequestId}`;

    const [pr, comments, diffstat, commits, pipelines] = await Promise.all([
      this.request<BitbucketPullRequestResponse>(basePath),
      this.request<PaginatedResponse<Record<string, unknown>>>(`${basePath}/comments`),
      this.request<PaginatedResponse<Record<string, unknown>>>(`${basePath}/diffstat`),
      this.request<PaginatedResponse<Record<string, unknown>>>(`${basePath}/commits`),
      this.request<PaginatedResponse<Record<string, unknown>>>(
        `/repositories/${parsed.workspace}/${parsed.repository}/pipelines/?sort=-created_on&pagelen=5`
      ).catch(() => ({ values: [] }))
    ]);

    return {
      workspace: parsed.workspace,
      repository: parsed.repository,
      pullRequestId: parsed.pullRequestId,
      title: pr.title,
      description: pr.description ?? "",
      author: pr.author?.display_name ?? "Unknown",
      reviewers: (pr.reviewers ?? [])
        .map((reviewer) => reviewer.display_name)
        .filter(Boolean) as string[],
      sourceBranch: pr.source?.branch?.name ?? "unknown",
      destinationBranch: pr.destination?.branch?.name ?? "unknown",
      approvals: (pr.participants ?? []).filter((participant) => participant.approved).length,
      changedFiles: this.mapChangedFiles(diffstat.values),
      comments: this.mapComments(comments.values),
      pipelines: this.mapPipelines(pipelines.values),
      diffSummary: this.buildDiffSummary(diffstat.values),
      commitSummaries: commits.values
        .map((commit) => String(commit.summary ? (commit.summary as { raw?: string }).raw ?? "" : ""))
        .filter(Boolean)
        .slice(0, 10),
      failingChecks: this.mapPipelines(pipelines.values)
        .filter((pipeline) => pipeline.state !== "SUCCESSFUL" && pipeline.state !== "COMPLETED")
        .map((pipeline) => `Pipeline ${pipeline.buildNumber ?? "unknown"} is ${pipeline.state}`),
      lastUpdated: pr.updated_on,
      prUrl
    };
  }

  async getPullRequestPatch(prUrl: string): Promise<string> {
    const parsed = parsePrUrl(prUrl);
    return this.requestText(
      `/repositories/${parsed.workspace}/${parsed.repository}/pullrequests/${parsed.pullRequestId}/patch`
    );
  }

  async getPullRequestFilePatch(prUrl: string, filePath: string): Promise<FilePatchSummary> {
    const patch = await this.getPullRequestPatch(prUrl);
    const sections = this.parsePatchByFile(patch);
    const match = sections.find(
      (section) => section.filePath === filePath || section.oldPath === filePath
    );

    if (!match) {
      throw new Error(`No patch section found for file ${filePath}.`);
    }

    return match;
  }

  async createPullRequestComment(
    prUrl: string,
    draft: CommentDraft
  ): Promise<PublishedCommentResult> {
    const parsed = parsePrUrl(prUrl);
    const payload = this.buildCommentPayload(draft);
    const response = await this.request<BitbucketCommentResponse>(
      `/repositories/${parsed.workspace}/${parsed.repository}/pullrequests/${parsed.pullRequestId}/comments`,
      {
        method: "POST",
        body: JSON.stringify(payload),
        headers: {
          "Content-Type": "application/json"
        }
      }
    );

    return this.mapPublishedComment(prUrl, response);
  }

  async updatePullRequestComment(
    prUrl: string,
    commentId: number,
    comment: string
  ): Promise<PublishedCommentResult> {
    const parsed = parsePrUrl(prUrl);
    const response = await this.request<BitbucketCommentResponse>(
      `/repositories/${parsed.workspace}/${parsed.repository}/pullrequests/${parsed.pullRequestId}/comments/${commentId}`,
      {
        method: "PUT",
        body: JSON.stringify({
          content: {
            raw: comment
          }
        }),
        headers: {
          "Content-Type": "application/json"
        }
      }
    );

    return this.mapPublishedComment(prUrl, response);
  }

  async deletePullRequestComment(prUrl: string, commentId: number): Promise<void> {
    const parsed = parsePrUrl(prUrl);
    await this.request(
      `/repositories/${parsed.workspace}/${parsed.repository}/pullrequests/${parsed.pullRequestId}/comments/${commentId}`,
      {
        method: "DELETE"
      }
    );
  }

  private buildDiffSummary(values: Record<string, unknown>[]): string {
    const changed = values.length;
    const modified = values.filter((file) => file.status === "modified").length;
    const added = values.filter((file) => file.status === "added").length;
    const removed = values.filter((file) => file.status === "removed").length;

    return `${changed} files changed (${modified} modified, ${added} added, ${removed} removed).`;
  }

  private mapChangedFiles(values: Record<string, unknown>[]): ChangedFile[] {
    return values.map((file) => {
      const newPath =
        (file.new as { path?: string } | undefined)?.path ??
        (file.old as { path?: string } | undefined)?.path ??
        "unknown";

      return {
        path: newPath,
        status: String(file.status ?? "modified"),
        additions: Number(file.lines_added ?? 0),
        deletions: Number(file.lines_removed ?? 0)
      };
    });
  }

  private mapComments(values: Record<string, unknown>[]): PullRequestComment[] {
    return values.slice(0, 20).map((comment) => ({
      id: Number(comment.id ?? 0) || undefined,
      author: (comment.user as { display_name?: string } | undefined)?.display_name ?? "Unknown",
      content:
        (comment.content as { raw?: string } | undefined)?.raw ??
        (comment.inline as { path?: string } | undefined)?.path ??
        "",
      createdOn: String(comment.created_on ?? ""),
      file: (comment.inline as { path?: string } | undefined)?.path,
      fromLine: Number((comment.inline as { from?: number } | undefined)?.from ?? 0) || undefined,
      toLine: Number((comment.inline as { to?: number } | undefined)?.to ?? 0) || undefined,
      pending: Boolean(comment.pending ?? false),
      deleted: Boolean(comment.deleted ?? false),
      parentId: Number((comment.parent as { id?: number } | undefined)?.id ?? 0) || undefined
    }));
  }

  private mapPipelines(values: Record<string, unknown>[]): PipelineSummary[] {
    return values.slice(0, 5).map((pipeline) => ({
      state: String(
        (pipeline.state as { result?: { name?: string }; name?: string } | undefined)?.result?.name ??
          (pipeline.state as { name?: string } | undefined)?.name ??
          "UNKNOWN"
      ),
      buildNumber: Number(pipeline.build_number ?? 0) || undefined,
      url: String((pipeline.links as { html?: { href?: string } } | undefined)?.html?.href ?? "")
    }));
  }

  private buildCommentPayload(draft: CommentDraft): Record<string, unknown> {
    const payload: Record<string, unknown> = {
      content: {
        raw: draft.comment
      }
    };

    if (draft.parentCommentId) {
      payload.parent = {
        id: draft.parentCommentId
      };
    }

    if (draft.filePath) {
      payload.inline = {
        path: draft.filePath,
        ...(draft.fromLine ? { from: draft.fromLine } : {}),
        ...(draft.toLine ? { to: draft.toLine } : {}),
        ...(draft.startFromLine ? { start_from: draft.startFromLine } : {}),
        ...(draft.startToLine ? { start_to: draft.startToLine } : {})
      };
    }

    return payload;
  }

  private mapPublishedComment(
    prUrl: string,
    response: BitbucketCommentResponse
  ): PublishedCommentResult {
    return {
      commentId: response.id,
      prUrl,
      content: response.content?.raw ?? "",
      file: response.inline?.path,
      fromLine: response.inline?.from,
      toLine: response.inline?.to,
      createdOn: response.created_on,
      url: response.links?.html?.href
    };
  }

  private parsePatchByFile(patch: string): FilePatchSummary[] {
    const normalized = patch.replace(/\r\n/g, "\n");
    const lines = normalized.split("\n");
    const sections: FilePatchSummary[] = [];
    let current: {
      oldPath?: string;
      filePath?: string;
      status: FilePatchSummary["status"];
      patchLines: string[];
      commentableLines: Set<number>;
      currentNewLine?: number;
      currentOldLine?: number;
    } | null = null;

    const finalize = () => {
      if (!current?.filePath) {
        current = null;
        return;
      }

      sections.push({
        filePath: current.filePath,
        oldPath: current.oldPath,
        status: current.status,
        patch: current.patchLines.join("\n").trim(),
        commentableLines: Array.from(current.commentableLines).sort((left, right) => left - right)
      });
      current = null;
    };

    for (const line of lines) {
      if (line.startsWith("diff --git ")) {
        finalize();
        current = {
          status: "modified",
          patchLines: [line],
          commentableLines: new Set<number>()
        };
        const match = /^diff --git a\/(.+?) b\/(.+)$/.exec(line);
        if (match) {
          current.oldPath = match[1];
          current.filePath = match[2];
        }
        continue;
      }

      if (!current) {
        continue;
      }

      current.patchLines.push(line);

      if (line.startsWith("new file mode")) {
        current.status = "added";
      } else if (line.startsWith("deleted file mode")) {
        current.status = "removed";
      } else if (line.startsWith("rename from ")) {
        current.status = "renamed";
        current.oldPath = line.replace("rename from ", "").trim();
      } else if (line.startsWith("rename to ")) {
        current.filePath = line.replace("rename to ", "").trim();
      } else if (line.startsWith("--- ")) {
        const value = line.slice(4).trim();
        if (value !== "/dev/null") {
          current.oldPath = value.replace(/^a\//, "");
        }
      } else if (line.startsWith("+++ ")) {
        const value = line.slice(4).trim();
        if (value !== "/dev/null") {
          current.filePath = value.replace(/^b\//, "");
        }
      } else if (line.startsWith("@@")) {
        const match = /@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
        if (match) {
          current.currentOldLine = Number(match[1]);
          current.currentNewLine = Number(match[2]);
        }
      } else if (line.startsWith("+") && !line.startsWith("+++")) {
        if (typeof current.currentNewLine === "number") {
          current.commentableLines.add(current.currentNewLine);
          current.currentNewLine += 1;
        }
      } else if (line.startsWith("-") && !line.startsWith("---")) {
        if (typeof current.currentOldLine === "number") {
          current.currentOldLine += 1;
        }
      } else {
        if (typeof current.currentOldLine === "number") {
          current.currentOldLine += 1;
        }
        if (typeof current.currentNewLine === "number") {
          current.currentNewLine += 1;
        }
      }
    }

    finalize();
    return sections;
  }

  private async request<T>(
    path: string,
    init?: {
      method?: string;
      body?: string;
      headers?: Record<string, string>;
    }
  ): Promise<T> {
    if (!env.BITBUCKET_EMAIL || !env.BITBUCKET_API_TOKEN) {
      throw new Error("Bitbucket API credentials are not configured.");
    }

    const encoded = Buffer.from(
      `${env.BITBUCKET_EMAIL}:${env.BITBUCKET_API_TOKEN}`
    ).toString("base64");

    const response = await fetch(`${env.BITBUCKET_API_BASE_URL}${path}`, {
      method: init?.method ?? "GET",
      body: init?.body,
      headers: {
        Accept: "application/json",
        Authorization: `Basic ${encoded}`,
        ...init?.headers
      }
    });

    if (!response.ok) {
      throw new Error(`Bitbucket API request failed with status ${response.status}`);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return (await response.json()) as T;
  }

  private async requestText(path: string): Promise<string> {
    if (!env.BITBUCKET_EMAIL || !env.BITBUCKET_API_TOKEN) {
      throw new Error("Bitbucket API credentials are not configured.");
    }

    const encoded = Buffer.from(
      `${env.BITBUCKET_EMAIL}:${env.BITBUCKET_API_TOKEN}`
    ).toString("base64");

    const response = await fetch(`${env.BITBUCKET_API_BASE_URL}${path}`, {
      headers: {
        Accept: "text/plain",
        Authorization: `Basic ${encoded}`
      }
    });

    if (!response.ok) {
      throw new Error(`Bitbucket API request failed with status ${response.status}`);
    }

    return await response.text();
  }
}
