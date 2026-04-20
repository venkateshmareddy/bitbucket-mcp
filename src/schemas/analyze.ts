import { z } from "zod";

export const pullRequestSchema = z.object({
  prUrl: z.string().url()
});

export const commentDraftSchema = z.object({
  comment: z.string().min(1),
  filePath: z.string().optional(),
  fromLine: z.number().int().positive().optional(),
  toLine: z.number().int().positive().optional(),
  startFromLine: z.number().int().positive().optional(),
  startToLine: z.number().int().positive().optional(),
  parentCommentId: z.number().int().positive().optional()
});

export const publishBatchSchema = pullRequestSchema.extend({
  batchId: z.string().min(1),
  draftIds: z.array(z.string().min(1)).min(1).max(20)
});

export const prepareBatchSchema = pullRequestSchema.extend({
  comments: z.array(commentDraftSchema).min(1).max(20)
});

export const fileDiffSchema = pullRequestSchema.extend({
  filePath: z.string().min(1)
});

export type PullRequestRequest = z.infer<typeof pullRequestSchema>;
