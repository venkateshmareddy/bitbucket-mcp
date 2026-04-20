import {
  fileDiffSchema,
  prepareBatchSchema,
  publishBatchSchema,
  pullRequestSchema
} from "../../schemas/analyze.js";
import {
  CommentDraft,
  PreparedCommentDisplay,
  PreparedDraftBatch,
  PreparedCommentDraft,
  PublishedCommentResult,
  PullRequestContext
} from "../../types/analysis.js";
import { BitbucketService } from "./BitbucketService.js";
import { BitbucketApiService } from "./BitbucketApiService.js";

export class BitbucketContextService {
  private readonly preparedBatches = new Map<string, PreparedDraftBatch>();
  private readonly batchTtlMs = 30 * 60 * 1000;

  constructor(
    private readonly bitbucketService: BitbucketService,
    private readonly bitbucketApiService: BitbucketApiService
  ) {}

  async getPullRequestContext(input: unknown): Promise<PullRequestContext> {
    const parsed = pullRequestSchema.parse(input);
    return this.bitbucketService.getPullRequestContext(parsed.prUrl);
  }

  async getCommentableLines(input: unknown): Promise<{
    prUrl: string;
    filePath: string;
    status: "added" | "modified" | "removed" | "renamed";
    commentableLines: number[];
    commentableLineCount: number;
  }> {
    const parsed = fileDiffSchema.parse(input);
    const fileDiff = await this.bitbucketApiService.getPullRequestFilePatch(
      parsed.prUrl,
      parsed.filePath
    );

    return {
      prUrl: parsed.prUrl,
      filePath: fileDiff.filePath,
      status: fileDiff.status,
      commentableLines: fileDiff.commentableLines,
      commentableLineCount: fileDiff.commentableLines.length
    };
  }

  async getFileDiff(input: unknown): Promise<{
    prUrl: string;
    filePath: string;
    oldPath?: string;
    status: "added" | "modified" | "removed" | "renamed";
    patch: string;
    commentableLines: number[];
    commentableLineCount: number;
  }> {
    const parsed = fileDiffSchema.parse(input);
    const fileDiff = await this.bitbucketApiService.getPullRequestFilePatch(
      parsed.prUrl,
      parsed.filePath
    );

    return {
      prUrl: parsed.prUrl,
      filePath: fileDiff.filePath,
      oldPath: fileDiff.oldPath,
      status: fileDiff.status,
      patch: fileDiff.patch,
      commentableLines: fileDiff.commentableLines,
      commentableLineCount: fileDiff.commentableLines.length
    };
  }

  async publishReviewBatch(
    input: unknown
  ): Promise<{
    prUrl: string;
    batchId: string;
    publishedDraftIds: string[];
    publishedCount: number;
    comments: PublishedCommentResult[];
  }> {
    const parsed = publishBatchSchema.parse(input);
    this.cleanupExpiredBatches();

    const batch = this.preparedBatches.get(parsed.batchId);
    if (!batch) {
      throw new Error(
        `Prepared review batch ${parsed.batchId} was not found or has expired. Run prepare_bitbucket_review_batch again.`
      );
    }

    if (batch.prUrl !== parsed.prUrl) {
      throw new Error("The provided prUrl does not match the prepared review batch.");
    }

    const selectedDrafts = parsed.draftIds.map((draftId) => {
      const draft = batch.comments.find((item) => item.draftId === draftId);
      if (!draft) {
        throw new Error(`Draft id ${draftId} was not found in batch ${parsed.batchId}.`);
      }
      if (!draft.publishReady) {
        throw new Error(
          `Draft id ${draftId} is not publish-ready. Resolve warnings or prepare the batch again.`
        );
      }
      return draft;
    });

    const results: PublishedCommentResult[] = [];

    for (const comment of selectedDrafts) {
      results.push(
        await this.bitbucketApiService.createPullRequestComment(
          parsed.prUrl,
          comment as CommentDraft
        )
      );
    }

    return {
      prUrl: parsed.prUrl,
      batchId: parsed.batchId,
      publishedDraftIds: parsed.draftIds,
      publishedCount: results.length,
      comments: results
    };
  }

  async prepareReviewBatch(
    input: unknown
  ): Promise<{
    prUrl: string;
    batchId: string;
    createdAt: string;
    expiresAt: string;
    preparedCount: number;
    readyToPublishCount: number;
    comments: PreparedCommentDraft[];
    reviewComments: PreparedCommentDisplay[];
    globalWarnings: string[];
  }> {
    const parsed = prepareBatchSchema.parse(input);
    const context = await this.getPullRequestContext({ prUrl: parsed.prUrl });
    const knownPaths = new Set(context.changedFiles.map((file) => file.path));
    const knownCommentIds = new Set(
      context.comments.map((comment) => comment.id).filter((value): value is number => Boolean(value))
    );

    const prepared = parsed.comments.map((comment, index) =>
      this.prepareDraft(comment as CommentDraft, index, knownPaths, knownCommentIds)
    );

    const globalWarnings: string[] = [];
    if (!context.changedFiles.length) {
      globalWarnings.push(
        "No changed file metadata was available, so inline file validation was limited."
      );
    }
    if (!context.comments.length) {
      globalWarnings.push(
        "No existing PR comments were available, so reply target validation was limited."
      );
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.batchTtlMs);
    const batchId = `batch-${crypto.randomUUID()}`;
    const storedBatch: PreparedDraftBatch = {
      batchId,
      prUrl: parsed.prUrl,
      createdAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
      comments: prepared
    };

    this.preparedBatches.set(batchId, storedBatch);

    return {
      prUrl: parsed.prUrl,
      batchId,
      createdAt: storedBatch.createdAt,
      expiresAt: storedBatch.expiresAt,
      preparedCount: prepared.length,
      readyToPublishCount: prepared.filter((item) => item.publishReady).length,
      comments: prepared,
      reviewComments: prepared.map((item) => this.toDisplayComment(item)),
      globalWarnings
    };
  }

  async prepareInlineReviewBatch(
    input: unknown
  ): Promise<{
    prUrl: string;
    batchId: string;
    createdAt: string;
    expiresAt: string;
    preparedCount: number;
    readyToPublishCount: number;
    comments: PreparedCommentDraft[];
    reviewComments: PreparedCommentDisplay[];
    globalWarnings: string[];
  }> {
    const parsed = prepareBatchSchema.parse(input);
    const context = await this.getPullRequestContext({ prUrl: parsed.prUrl });
    const patch = await this.bitbucketApiService.getPullRequestPatch(parsed.prUrl);
    const filePatches = this.extractPatchMap(patch);
    const knownPaths = new Set(context.changedFiles.map((file) => file.path));
    const knownCommentIds = new Set(
      context.comments.map((comment) => comment.id).filter((value): value is number => Boolean(value))
    );

    const prepared = parsed.comments.map((comment, index) =>
      this.prepareInlineDraft(
        comment as CommentDraft,
        index,
        knownPaths,
        knownCommentIds,
        filePatches
      )
    );

    const globalWarnings: string[] = [];
    if (!filePatches.size) {
      globalWarnings.push(
        "No file patch data was available, so inline line validation was limited."
      );
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.batchTtlMs);
    const batchId = `batch-${crypto.randomUUID()}`;
    const storedBatch: PreparedDraftBatch = {
      batchId,
      prUrl: parsed.prUrl,
      createdAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
      comments: prepared
    };

    this.preparedBatches.set(batchId, storedBatch);

    return {
      prUrl: parsed.prUrl,
      batchId,
      createdAt: storedBatch.createdAt,
      expiresAt: storedBatch.expiresAt,
      preparedCount: prepared.length,
      readyToPublishCount: prepared.filter((item) => item.publishReady).length,
      comments: prepared,
      reviewComments: prepared.map((item) => this.toDisplayComment(item)),
      globalWarnings
    };
  }

  private cleanupExpiredBatches(): void {
    const now = Date.now();
    for (const [batchId, batch] of this.preparedBatches.entries()) {
      if (Date.parse(batch.expiresAt) <= now) {
        this.preparedBatches.delete(batchId);
      }
    }
  }

  private extractPatchMap(patch: string): Map<string, Set<number>> {
    const map = new Map<string, Set<number>>();
    const normalized = patch.replace(/\r\n/g, "\n");
    const sections = normalized.split("\ndiff --git ");

    for (const [index, rawSection] of sections.entries()) {
      const section = index === 0 ? rawSection : `diff --git ${rawSection}`;
      if (!section.trim()) continue;

      const lines = section.split("\n");
      let filePath: string | undefined;
      let currentNewLine: number | undefined;
      let set: Set<number> | undefined;

      for (const line of lines) {
        if (line.startsWith("+++ ")) {
          const value = line.slice(4).trim();
          if (value !== "/dev/null") {
            filePath = value.replace(/^b\//, "");
            set = map.get(filePath) ?? new Set<number>();
            map.set(filePath, set);
          }
        } else if (line.startsWith("@@")) {
          const match = /@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
          if (match) {
            currentNewLine = Number(match[2]);
          }
        } else if (line.startsWith("+") && !line.startsWith("+++")) {
          if (filePath && set && typeof currentNewLine === "number") {
            set.add(currentNewLine);
            currentNewLine += 1;
          }
        } else if (line.startsWith("-") && !line.startsWith("---")) {
          continue;
        } else if (typeof currentNewLine === "number") {
          currentNewLine += 1;
        }
      }
    }

    return map;
  }

  private prepareInlineDraft(
    comment: CommentDraft,
    index: number,
    knownPaths: Set<string>,
    knownCommentIds: Set<number>,
    filePatches: Map<string, Set<number>>
  ): PreparedCommentDraft {
    const prepared = this.prepareDraft(comment, index, knownPaths, knownCommentIds);
    const warnings = [...prepared.warnings];

    if (!comment.filePath) {
      warnings.push("Inline review drafts should include a filePath.");
    }

    if (!comment.fromLine && !comment.toLine) {
      warnings.push("Inline review drafts should include a changed line number.");
    }

    if (comment.filePath && filePatches.has(comment.filePath)) {
      const allowedLines = filePatches.get(comment.filePath)!;
      const targetLine = comment.fromLine ?? comment.toLine;
      if (targetLine && !allowedLines.has(targetLine)) {
        warnings.push(
          `Line ${targetLine} is not present in the added-line patch map for ${comment.filePath}.`
        );
      }
    }

    return {
      ...prepared,
      kind: comment.parentCommentId ? "reply" : "inline",
      warnings,
      publishReady: warnings.length === 0
    };
  }

  private prepareDraft(
    comment: CommentDraft,
    index: number,
    knownPaths: Set<string>,
    knownCommentIds: Set<number>
  ): PreparedCommentDraft {
    const warnings: string[] = [];
    let kind: PreparedCommentDraft["kind"] = "general";

    if (comment.parentCommentId) {
      kind = "reply";
      if (!knownCommentIds.size) {
        warnings.push("Reply target could not be validated against existing PR comments.");
      } else if (!knownCommentIds.has(comment.parentCommentId)) {
        warnings.push(
          `Parent comment id ${comment.parentCommentId} was not found in the fetched PR comments.`
        );
      }
    } else if (comment.filePath || comment.fromLine || comment.toLine) {
      kind = "inline";
    }

    if (comment.filePath && knownPaths.size && !knownPaths.has(comment.filePath)) {
      warnings.push(`File path ${comment.filePath} was not found in the changed files list.`);
    }

    if (!comment.filePath && (comment.fromLine || comment.toLine || comment.startFromLine || comment.startToLine)) {
      warnings.push("Line numbers were provided without a filePath.");
    }

    if (comment.startFromLine && !comment.fromLine && !comment.toLine) {
      warnings.push("Multi-line start line was provided without an end line reference.");
    }

    if (comment.comment.trim().length < 8) {
      warnings.push("Comment text is very short and may not be helpful to reviewers.");
    }

    return {
      ...comment,
      draftId: `draft-${index + 1}`,
      kind,
      warnings,
      publishReady: warnings.length === 0
    };
  }

  private toDisplayComment(comment: PreparedCommentDraft): PreparedCommentDisplay {
    const locationParts: string[] = [];
    if (comment.filePath) {
      locationParts.push(comment.filePath);
    }
    if (comment.fromLine) {
      locationParts.push(`line ${comment.fromLine}`);
    } else if (comment.toLine) {
      locationParts.push(`line ${comment.toLine}`);
    }

    const location = locationParts.length ? locationParts.join(" • ") : "general";
    const warnings = comment.warnings.length ? comment.warnings.join(" | ") : "none";

    return {
      draftId: comment.draftId,
      kind: comment.kind,
      comment: comment.comment,
      filePath: comment.filePath,
      fromLine: comment.fromLine,
      toLine: comment.toLine,
      publishReady: comment.publishReady,
      warnings: comment.warnings,
      reviewBlock: [
        `${comment.draftId} (${comment.kind})`,
        `Location: ${location}`,
        `Publish ready: ${comment.publishReady ? "yes" : "no"}`,
        `Warnings: ${warnings}`,
        `Comment: ${comment.comment}`
      ].join("\n")
    };
  }
}
