import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createBitbucketContextService } from "../services/bootstrap.js";
import {
  fileDiffToolSchema,
  getPullRequestContextToolSchema,
  prepareBatchToolSchema,
  publishBatchToolSchema
} from "./toolSchemas.js";

function asJsonContent(value: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(value, null, 2)
      }
    ]
  };
}

export async function startMcpServer() {
  const contextService = createBitbucketContextService();

  const server = new McpServer({
    name: "bitbucket-cursor-mcp",
    version: "0.2.0"
  });

  server.registerTool(
    "get_bitbucket_pr_context",
    {
      title: "Get Bitbucket Pull Request Context",
      description:
        "Fetch normalized Bitbucket Cloud pull request context for Cursor to reason over. Includes title, description, author, reviewers, branches, changed files, comments, pipelines, commit summaries, and last-updated metadata.",
      inputSchema: getPullRequestContextToolSchema
    },
    async ({ prUrl }) => {
      const result = await contextService.getPullRequestContext({ prUrl });

      return asJsonContent(result);
    }
  );

  server.registerTool(
    "get_bitbucket_file_diff",
    {
      title: "Get Bitbucket File Diff",
      description:
        "Return the raw patch for a specific changed file in a Bitbucket Cloud pull request, along with valid commentable changed lines for inline review.",
      inputSchema: fileDiffToolSchema
    },
    async (input) => {
      const result = await contextService.getFileDiff(input);

      return asJsonContent(result);
    }
  );

  server.registerTool(
    "get_bitbucket_commentable_lines",
    {
      title: "Get Bitbucket Commentable Lines",
      description:
        "Return the valid changed-line anchors for inline review comments on a specific file in a Bitbucket Cloud pull request.",
      inputSchema: fileDiffToolSchema
    },
    async (input) => {
      const result = await contextService.getCommentableLines(input);

      return asJsonContent(result);
    }
  );

  server.registerTool(
    "prepare_bitbucket_review_batch",
    {
      title: "Prepare Bitbucket Review Batch",
      description:
        "Validate and structure drafted review comments before publishing. This tool does not write anything to Bitbucket. Use it to assign draft ids, classify comment type, and surface file or reply-target warnings.",
      inputSchema: prepareBatchToolSchema
    },
    async (input) => {
      const result = await contextService.prepareReviewBatch(input);

      return asJsonContent(result);
    }
  );

  server.registerTool(
    "prepare_bitbucket_inline_review_batch",
    {
      title: "Prepare Bitbucket Inline Review Batch",
      description:
        "Validate and structure inline review comments against changed files and patch line data before publishing. This tool does not publish anything.",
      inputSchema: prepareBatchToolSchema
    },
    async (input) => {
      const result = await contextService.prepareInlineReviewBatch(input);

      return asJsonContent(result);
    }
  );

  server.registerTool(
    "publish_bitbucket_review_batch",
    {
      title: "Publish Bitbucket Review Batch",
      description:
        "Publish a batch of already-approved review comments to Bitbucket. Use this only after the user confirms which comments should be published.",
      inputSchema: publishBatchToolSchema
    },
    async (input) => {
      const result = await contextService.publishReviewBatch(input);

      return asJsonContent(result);
    }
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
}
