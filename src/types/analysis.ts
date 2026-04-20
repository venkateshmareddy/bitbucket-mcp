export interface ChangedFile {
  path: string;
  status: string;
  additions?: number;
  deletions?: number;
}

export interface PullRequestComment {
  id?: number;
  author: string;
  content: string;
  createdOn?: string;
  file?: string;
  fromLine?: number;
  toLine?: number;
  pending?: boolean;
  deleted?: boolean;
  parentId?: number;
}

export interface PipelineSummary {
  state: string;
  buildNumber?: number;
  url?: string;
}

export interface PullRequestContext {
  workspace: string;
  repository: string;
  pullRequestId: string;
  title: string;
  description: string;
  author: string;
  reviewers: string[];
  sourceBranch: string;
  destinationBranch: string;
  approvals: number;
  changedFiles: ChangedFile[];
  comments: PullRequestComment[];
  pipelines: PipelineSummary[];
  diffSummary?: string;
  commitSummaries?: string[];
  failingChecks?: string[];
  linkedWorkItems?: string[];
  lastUpdated: string;
  prUrl: string;
}

export interface CommentDraft {
  comment: string;
  filePath?: string;
  fromLine?: number;
  toLine?: number;
  startFromLine?: number;
  startToLine?: number;
  parentCommentId?: number;
}

export interface PreparedCommentDraft extends CommentDraft {
  draftId: string;
  kind: "general" | "inline" | "reply";
  warnings: string[];
  publishReady: boolean;
}

export interface PreparedCommentDisplay {
  draftId: string;
  kind: "general" | "inline" | "reply";
  comment: string;
  filePath?: string;
  fromLine?: number;
  toLine?: number;
  publishReady: boolean;
  warnings: string[];
  reviewBlock: string;
}

export interface FilePatchSummary {
  filePath: string;
  oldPath?: string;
  status: "added" | "modified" | "removed" | "renamed";
  patch: string;
  commentableLines: number[];
}

export interface PreparedDraftBatch {
  batchId: string;
  prUrl: string;
  createdAt: string;
  expiresAt: string;
  comments: PreparedCommentDraft[];
}

export interface PublishedCommentResult {
  commentId: number;
  prUrl: string;
  content: string;
  file?: string;
  fromLine?: number;
  toLine?: number;
  createdOn?: string;
  url?: string;
}
