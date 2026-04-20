# MCP Client Configuration

This package is a local stdio MCP server.

Use the built entrypoint:

- `/Users/venkat/Desktop/Hackathon/dist/index.js`

## Available tools

### `get_bitbucket_pr_context`

```json
{
  "prUrl": "https://bitbucket.org/workspace/repo/pull-requests/123"
}
```

### `get_bitbucket_file_diff`

```json
{
  "prUrl": "https://bitbucket.org/workspace/repo/pull-requests/123",
  "filePath": "src/payments/retryPolicy.ts"
}
```

### `get_bitbucket_commentable_lines`

```json
{
  "prUrl": "https://bitbucket.org/workspace/repo/pull-requests/123",
  "filePath": "src/payments/retryPolicy.ts"
}
```

### `prepare_bitbucket_review_batch`

```json
{
  "prUrl": "https://bitbucket.org/workspace/repo/pull-requests/123",
  "comments": [
    {
      "comment": "Please confirm hotfix branches are not blocked by this gate."
    },
    {
      "comment": "Can we add coverage for this retry classifier branch?",
      "filePath": "src/payments/retryPolicy.ts",
      "fromLine": 42
    }
  ]
}
```

The response includes:

- `comments` for machine-friendly structured handling
- `reviewComments` for display-friendly full comment text review

If Cursor compresses the draft list, ask it to print the `reviewComments` array verbatim.

### `prepare_bitbucket_inline_review_batch`

Use the same input shape as `prepare_bitbucket_review_batch`, but with file-anchored drafts.

Example:

```json
{
  "prUrl": "https://bitbucket.org/workspace/repo/pull-requests/123",
  "comments": [
    {
      "comment": "Can we add a test for the NULL path here?",
      "filePath": "src/payments/retryPolicy.ts",
      "fromLine": 42
    }
  ]
}
```

This tool validates:

- file path exists in the PR patch
- line is present in the changed-line map
- draft is suitable for inline publish

### `publish_bitbucket_review_batch`

```json
{
  "prUrl": "https://bitbucket.org/workspace/repo/pull-requests/123",
  "batchId": "batch-123",
  "draftIds": ["draft-1", "draft-2"]
}
```

## Cursor

Create `.cursor/mcp.json` in your workspace or `~/.cursor/mcp.json`.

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

After saving:

1. Restart Cursor.
2. Open the MCP tools panel.
3. Confirm the five PR review tools appear.

## VS Code

Create `.vscode/mcp.json`.

```json
{
  "servers": {
    "bitbucket-cursor-mcp": {
      "type": "stdio",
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

## Generic stdio clients

```json
{
  "name": "bitbucket-cursor-mcp",
  "transport": {
    "type": "stdio",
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
```

## Recommended Cursor prompt patterns

- `Use get_bitbucket_pr_context and tell me who approved this PR, what existing comments say, and what needs attention.`
- `Use get_bitbucket_pr_context and draft PR-level review comments, but do not publish anything.`
- `Use get_bitbucket_file_diff for src/payments/retryPolicy.ts and review the patch before drafting any comments.`
- `Use get_bitbucket_commentable_lines for src/payments/retryPolicy.ts and restrict inline comments to those line numbers only.`
- `Use get_bitbucket_pr_context, draft review comments, pass them to prepare_bitbucket_review_batch, and do not publish anything until I approve them.`
- `Use get_bitbucket_file_diff plus get_bitbucket_commentable_lines plus prepare_bitbucket_inline_review_batch for real code-review comments tied to specific files and lines.`
- `Use publish_bitbucket_review_batch with the batchId from the prepared batch after I approve the selected draftIds.`

## Human-in-the-loop rule

Recommended usage:

1. Cursor reads PR context.
2. Cursor drafts suggested comments in chat.
3. Cursor runs `prepare_bitbucket_review_batch` for general comments or `prepare_bitbucket_inline_review_batch` for code-review comments.
4. User accepts, edits, or removes drafts.
5. Cursor publishes only the approved draft ids from that prepared batch.
