# Bitbucket Cursor MCP

Local stdio MCP server for Bitbucket Cloud PR review. It is designed for Cursor-first usage: the server fetches and normalizes PR data, and Cursor uses its own model to inspect the PR, see who approved it, summarize existing discussion, draft review comments, and publish only the comments you explicitly approve.

## What this is

- MCP server: yes
- Web app: no
- Built for: Cursor, VS Code, and other stdio MCP clients
- AI model inside the server: no

Primary use cases:

- review a Bitbucket PR in Cursor
- see approvals and reviewer activity
- inspect existing PR comments
- inspect file-by-file diffs during review
- draft PR-level and inline code-review comments
- publish selected approved comments back to Bitbucket

## Why this design

For Agentic code editors usage, the cleanest architecture is:

1. MCP server fetches structured Bitbucket PR data.
2. Code editors uses its own model to analyze that data.
3. The MCP server handles validation and publish actions after explicit approval.

This keeps the package small, portable, and easy to configure.

## Current Bitbucket / Atlassian assumptions

- Atlassian announced Bitbucket Cloud support in the Atlassian Rovo MCP server on April 8, 2026.
- Atlassian’s current MCP endpoint is `https://mcp.atlassian.com/v1/mcp`.
- Atlassian docs currently indicate Bitbucket Cloud MCP access uses API-token-based auth.
- Bitbucket Cloud app passwords are deprecated and stop working on June 9, 2026. Use API tokens instead.

Sources:

- [Atlassian blog: Bitbucket Cloud support in Rovo MCP](https://www.atlassian.com/blog/bitbucket/the-atlassian-rovo-mcp-server-now-supports-bitbucket-cloud)
- [Atlassian Support: Supported tools](https://support.atlassian.com/atlassian-rovo-mcp-server/docs/supported-tools/)
- [Atlassian Support: Configuring authentication via API token](https://support.atlassian.com/atlassian-rovo-mcp-server/docs/configuring-authentication-via-api-token/)
- [Atlassian Community: Bitbucket app password deprecation](https://community.atlassian.com/forums/Bitbucket-articles/Deprecation-notice-Bitbucket-Cloud-shifts-to-API-tokens-from-app/ba-p/3040975)

## Project structure

```text
Hackathon/
  src/
  docs/
  .cursor/
  .env.example
  package.json
  tsconfig.json
  README.md
```

Important files:

- MCP entrypoint: [src/index.ts](/Users/venkat/Desktop/Hackathon/src/index.ts)
- MCP tool registration: [src/mcp/server.ts](/Users/venkat/Desktop/Hackathon/src/mcp/server.ts)
- tool schemas: [src/mcp/toolSchemas.ts](/Users/venkat/Desktop/Hackathon/src/mcp/toolSchemas.ts)
- Bitbucket context service: [src/services/bitbucket/BitbucketContextService.ts](/Users/venkat/Desktop/Hackathon/src/services/bitbucket/BitbucketContextService.ts)
- Atlassian MCP client: [src/services/bitbucket/McpService.ts](/Users/venkat/Desktop/Hackathon/src/services/bitbucket/McpService.ts)
- Bitbucket REST fallback: [src/services/bitbucket/BitbucketApiService.ts](/Users/venkat/Desktop/Hackathon/src/services/bitbucket/BitbucketApiService.ts)

## Available MCP tools

### `get_bitbucket_pr_context`

Returns the full normalized pull request context.

Input:

```json
{
  "prUrl": "https://bitbucket.org/workspace/repo/pull-requests/123"
}
```

Returns:

- workspace
- repository
- pull request id
- title
- description
- author
- reviewers
- source branch
- destination branch
- approvals
- changed files
- comments
- pipelines
- diff summary
- commit summaries
- failing checks
- linked work items
- last updated

Use this as the main review tool when you want Cursor to tell you:

- who approved the PR
- what comments already exist
- what changed
- what looks risky

### `get_bitbucket_commentable_lines`

Returns the valid changed-line anchors for inline review comments on one file.

Input:

```json
{
  "prUrl": "https://bitbucket.org/workspace/repo/pull-requests/123",
  "filePath": "src/payments/retryPolicy.ts"
}
```

Use this when Cursor should draft true inline code-review comments tied to changed lines only.

### `get_bitbucket_file_diff`

Returns the raw patch for one changed file plus the valid changed-line anchors for inline comments.

Input:

```json
{
  "prUrl": "https://bitbucket.org/workspace/repo/pull-requests/123",
  "filePath": "src/payments/retryPolicy.ts"
}
```

Use this when Cursor should do deeper file-by-file code review across the PR instead of only reading the high-level PR context.

### `prepare_bitbucket_review_batch`

Validates and structures drafted PR-level comments before publishing.

Returns:

- `batchId`
- stable `draftId`s
- inferred comment kind
- warnings
- `publishReady` per draft
- `reviewComments` for full display-friendly review text

This tool does not publish anything.

### `prepare_bitbucket_inline_review_batch`

Validates drafted inline review comments against changed files and valid changed-line anchors before publishing.

This is the preferred preparation tool for code-review comments tied to specific files and lines.

### `publish_bitbucket_review_batch`

Publishes selected approved review comments from a prepared batch.

This is the main write path for the review workflow.

## How data retrieval works

The server fetches PR data in this order:

1. Atlassian Rovo MCP
2. Bitbucket Cloud REST API fallback

This keeps the integration aligned with Atlassian’s official MCP path while remaining usable if the upstream MCP output is incomplete.

## Environment variables

Copy `.env.example` to `.env`.

Required for Atlassian MCP:

- `ATLASSIAN_MCP_URL`
- `ATLASSIAN_MCP_AUTH_MODE`
- `ATLASSIAN_MCP_EMAIL`
- `ATLASSIAN_MCP_API_TOKEN`

Optional alternative:

- `ATLASSIAN_MCP_API_KEY` when using bearer auth

For Bitbucket REST fallback and publishing:

- `BITBUCKET_EMAIL`
- `BITBUCKET_API_TOKEN`

If you want to publish PR comments, the Bitbucket token should be able to read PRs and write PR comments.

## Local setup

### 1. Install dependencies

```bash
npm install
```

### 2. Build

```bash
npm run build
```

### 3. Run the MCP server directly

```bash
node /Users/venkat/Desktop/Hackathon/dist/index.js
```

For local development:

```bash
npm run dev
```

## Cursor setup

See [docs/mcp-clients.md](/Users/venkat/Desktop/Hackathon/docs/mcp-clients.md).

Product and roadmap notes:

- [docs/product-overview.md](/Users/venkat/Desktop/Hackathon/docs/product-overview.md)
- [docs/hosting-plan.md](/Users/venkat/Desktop/Hackathon/docs/hosting-plan.md)

Minimal Cursor config:

```json
{
  "mcpServers": {
    "bitbucket-cursor-mcp": {
      "command": "node",
      "args": [
        "/Users/venkat/Desktop/Hackathon/dist/index.js"
      ],
      "env": {
        "ATLASSIAN_MCP_URL": "https://mcp.atlassian.com/v1/mcp",
        "ATLASSIAN_MCP_AUTH_MODE": "basic",
        "ATLASSIAN_MCP_EMAIL": "you@example.com",
        "ATLASSIAN_MCP_API_TOKEN": "YOUR_ATLASSIAN_API_TOKEN",
        "BITBUCKET_EMAIL": "you@example.com",
        "BITBUCKET_API_TOKEN": "YOUR_BITBUCKET_API_TOKEN"
      }
    }
  }
}
```

## How to use it in Cursor

Example prompts:

- `Use get_bitbucket_pr_context for https://bitbucket.org/workspace/repo/pull-requests/123 and tell me who approved it, what comments already exist, and what looks risky.`
- `Use get_bitbucket_pr_context for https://bitbucket.org/workspace/repo/pull-requests/123 and draft PR-level review comments, but do not publish anything.`
- `Use get_bitbucket_file_diff for src/payments/retryPolicy.ts and review the patch for logic, test, and regression risks.`
- `Use get_bitbucket_commentable_lines for src/payments/retryPolicy.ts and draft inline review comments only on those exact lines.`
- `Use prepare_bitbucket_review_batch on the drafted PR-level comments and show me the reviewComments array verbatim.`
- `Use prepare_bitbucket_inline_review_batch on the drafted inline comments and show me only the publish-ready drafts.`
- `Use publish_bitbucket_review_batch with the approved draftIds only after I confirm them.`
- `Use get_bitbucket_commentable_lines for models/messages.js and only draft inline comments for those exact lines.`
- `Use get_bitbucket_file_diff for each changed file in this PR and give me a full code review before drafting comments.`
- `Use get_bitbucket_pr_context for https://bitbucket.org/workspace/repo/pull-requests/123, draft 4 review comments, then pass them to prepare_bitbucket_review_batch and wait for my approval before publishing anything.`
- `Use get_bitbucket_file_diff and get_bitbucket_commentable_lines together for inline code-review comments, then wait for my approval before publishing.`
- `Use the batchId from prepare_bitbucket_review_batch and publish only draft-1 and draft-3 with publish_bitbucket_review_batch after I confirm the final list.`

## Verification

Current verified state:

- TypeScript build passes
- MCP server compiles with the official TypeScript MCP SDK

## Notes

- This server does not perform AI analysis itself.
- Cursor is expected to do the reasoning.
- That is why this project no longer needs `OPENAI_API_KEY`.
- Comment publishing is intentionally explicit. Cursor should draft first, run `prepare_bitbucket_review_batch`, and publish only selected approved `draftIds` after user confirmation.
- For deeper code review, use `get_bitbucket_file_diff` to inspect each changed patch and `get_bitbucket_commentable_lines` to constrain inline comment anchors before `prepare_bitbucket_inline_review_batch`.
