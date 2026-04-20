import { PullRequestContext } from "../../types/analysis.js";
import { parsePrUrl } from "../../utils/parsePrUrl.js";
import { BitbucketApiService } from "./BitbucketApiService.js";
import { McpService } from "./McpService.js";

export class BitbucketService {
  constructor(
    private readonly mcpService: McpService,
    private readonly apiService: BitbucketApiService
  ) {}

  async getPullRequestContext(prUrl: string): Promise<PullRequestContext> {
    parsePrUrl(prUrl);

    if (this.mcpService.isConfigured()) {
      try {
        return await this.fetchViaMcp(prUrl);
      } catch (error) {
        console.warn("MCP fetch failed, falling back to Bitbucket REST API.", error);
      }
    }

    if (this.apiService.isConfigured()) {
      return this.apiService.getPullRequestContext(prUrl);
    }

    throw new Error(
      "This MCP server requires Atlassian MCP credentials or Bitbucket API token credentials."
    );
  }

  private async fetchViaMcp(prUrl: string): Promise<PullRequestContext> {
    const parsed = parsePrUrl(prUrl);

    const pr = (await this.mcpService.callTool("bitbucketPullRequest", {
      action: "get",
      workspaceSlug: parsed.workspace,
      repoSlug: parsed.repository,
      pullRequestId: Number(parsed.pullRequestId)
    })) as Record<string, unknown>;

    const comments = (await this.mcpService.callTool("bitbucketPullRequest", {
      action: "comments",
      workspaceSlug: parsed.workspace,
      repoSlug: parsed.repository,
      pullRequestId: Number(parsed.pullRequestId)
    })) as Record<string, unknown>;

    const diff = (await this.mcpService.callTool("bitbucketPullRequest", {
      action: "diff",
      workspaceSlug: parsed.workspace,
      repoSlug: parsed.repository,
      pullRequestId: Number(parsed.pullRequestId)
    })) as Record<string, unknown>;

    const pipelines = (await this.mcpService.callTool("bitbucketPipeline", {
      action: "list",
      workspaceSlug: parsed.workspace,
      repoSlug: parsed.repository,
      sort: "-created_on",
      limit: 5
    })) as Record<string, unknown>;

    const prData = this.extractStructuredPayload(pr);
    const commentData = this.extractStructuredPayload(comments);
    const diffData = this.extractStructuredPayload(diff);
    const pipelineData = this.extractStructuredPayload(pipelines);

    return {
      workspace: parsed.workspace,
      repository: parsed.repository,
      pullRequestId: parsed.pullRequestId,
      title: String(prData.title ?? "Untitled pull request"),
      description: String(prData.description ?? ""),
      author: String((prData.author as { display_name?: string } | undefined)?.display_name ?? "Unknown"),
      reviewers: Array.isArray(prData.reviewers)
        ? prData.reviewers
            .map((reviewer) =>
              String((reviewer as { display_name?: string }).display_name ?? "")
            )
            .filter(Boolean)
        : [],
      sourceBranch: String(
        (prData.source as { branch?: { name?: string } } | undefined)?.branch?.name ?? "unknown"
      ),
      destinationBranch: String(
        (prData.destination as { branch?: { name?: string } } | undefined)?.branch?.name ??
          "unknown"
      ),
      approvals: Array.isArray(prData.participants)
        ? prData.participants.filter(
            (participant) => Boolean((participant as { approved?: boolean }).approved)
          ).length
        : 0,
      changedFiles: Array.isArray(diffData.files)
        ? diffData.files.map((file) => ({
            path: String((file as { path?: string }).path ?? "unknown"),
            status: String((file as { status?: string }).status ?? "modified"),
            additions: Number((file as { additions?: number }).additions ?? 0),
            deletions: Number((file as { deletions?: number }).deletions ?? 0)
          }))
        : [],
      comments: Array.isArray(commentData.comments)
        ? commentData.comments.map((comment) => ({
            author: String((comment as { author?: string }).author ?? "Unknown"),
            content: String((comment as { content?: string }).content ?? ""),
            file: String((comment as { file?: string }).file ?? "")
          }))
        : [],
      pipelines: Array.isArray(pipelineData.pipelines)
        ? pipelineData.pipelines.map((pipeline) => ({
            state: String((pipeline as { state?: string }).state ?? "UNKNOWN"),
            buildNumber: Number((pipeline as { buildNumber?: number }).buildNumber ?? 0) || undefined,
            url: String((pipeline as { url?: string }).url ?? "")
          }))
        : [],
      diffSummary: String(diffData.summary ?? ""),
      commitSummaries: Array.isArray(diffData.commitSummaries)
        ? diffData.commitSummaries.map((item) => String(item))
        : [],
      failingChecks: Array.isArray(pipelineData.failingChecks)
        ? pipelineData.failingChecks.map((item) => String(item))
        : [],
      linkedWorkItems: Array.isArray(prData.linkedWorkItems)
        ? prData.linkedWorkItems.map((item) => String(item))
        : [],
      lastUpdated: String(prData.updated_on ?? new Date().toISOString()),
      prUrl
    };
  }

  private extractStructuredPayload(payload: Record<string, unknown>): Record<string, unknown> {
    if ("structuredContent" in payload && typeof payload.structuredContent === "object") {
      return payload.structuredContent as Record<string, unknown>;
    }

    if ("content" in payload && Array.isArray(payload.content)) {
      const textBlock = payload.content.find(
        (item) => typeof item === "object" && item !== null && (item as { type?: string }).type === "text"
      ) as { text?: string } | undefined;

      if (textBlock?.text) {
        try {
          return JSON.parse(textBlock.text) as Record<string, unknown>;
        } catch {
          return { raw: textBlock.text };
        }
      }
    }

    return payload;
  }
}
