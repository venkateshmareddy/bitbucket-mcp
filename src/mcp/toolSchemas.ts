import { z } from "zod";

export const pullRequestToolSchema = {
  prUrl: z
    .string()
    .url()
    .describe(
      "Bitbucket Cloud PR URL in the format https://bitbucket.org/{workspace}/{repo}/pull-requests/{id}"
    )
};

export const getPullRequestContextToolSchema = pullRequestToolSchema;
export const fileDiffToolSchema = {
  prUrl: z
    .string()
    .url()
    .describe(
      "Bitbucket Cloud PR URL in the format https://bitbucket.org/{workspace}/{repo}/pull-requests/{id}"
    ),
  filePath: z
    .string()
    .describe("Repository-relative file path for which to fetch the diff patch.")
};

export const publishBatchToolSchema = {
  prUrl: z
    .string()
    .url()
    .describe(
      "Bitbucket Cloud PR URL in the format https://bitbucket.org/{workspace}/{repo}/pull-requests/{id}"
    ),
  batchId: z
    .string()
    .describe("Prepared batch id returned by prepare_bitbucket_review_batch."),
  draftIds: z
    .array(z.string())
    .min(1)
    .max(20)
    .describe("Approved draft ids from the prepared batch to publish.")
};

export const prepareBatchToolSchema = {
  prUrl: z
    .string()
    .url()
    .describe(
      "Bitbucket Cloud PR URL in the format https://bitbucket.org/{workspace}/{repo}/pull-requests/{id}"
    ),
  comments: z
    .array(
      z.object({
        comment: z.string(),
        filePath: z.string().optional(),
        fromLine: z.number().int().positive().optional(),
        toLine: z.number().int().positive().optional(),
        startFromLine: z.number().int().positive().optional(),
        startToLine: z.number().int().positive().optional(),
        parentCommentId: z.number().int().positive().optional()
      })
    )
    .min(1)
    .max(20)
    .describe(
      "Draft comments to validate and structure before publishing. This tool does not publish anything."
    )
};
