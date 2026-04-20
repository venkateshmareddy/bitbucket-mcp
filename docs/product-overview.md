# Bitbucket Cursor MCP Overview

## Purpose

This project is a Cursor-first MCP server for Bitbucket Cloud.

It does not perform AI reasoning itself. Its job is to:

1. connect to Bitbucket-related data sources
2. fetch pull request context
3. normalize the data into a shape that Cursor can use
4. let Cursor’s own model do the analysis

This keeps the server small, focused, and easier to configure.

## Current architecture

Current transport:

- `stdio` only

Current usage model:

- local MCP server
- started by Cursor
- one user configures it in their own Cursor setup

Current data retrieval order:

1. Atlassian Rovo MCP / Bitbucket Cloud MCP
2. Bitbucket Cloud REST API fallback

## What the server does today

The server accepts a Bitbucket Cloud PR URL and returns structured context.

It currently helps Cursor answer questions like:

- What changed in this PR?
- Who approved this PR?
- What reviewer comments already exist?
- What does the actual patch in a changed file do?
- Which review comments should be drafted?
- Which approved comments should now be published?
- Which drafted comments are safe and properly structured for publishing?
- Which changed lines are valid anchors for inline code-review comments?

## Current MCP tools

### `get_bitbucket_pr_context`

What it does:

- fetches the full normalized pull request context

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

Typical Cursor usage:

- `Use get_bitbucket_pr_context and review this PR for regression risk.`
- `Use get_bitbucket_pr_context and tell me who approved it and what existing comments say.`

### `get_bitbucket_commentable_lines`

What it does:

- returns valid changed-line anchors for inline review comments on one file

Typical Cursor usage:

- `Use get_bitbucket_commentable_lines and only place inline comments on those lines.`

### `get_bitbucket_file_diff`

What it does:

- fetches the raw patch for one changed file
- returns commentable changed lines with that patch

Typical Cursor usage:

- `Use get_bitbucket_file_diff and review one changed file deeply before drafting comments.`
- `Use get_bitbucket_file_diff for each changed file and produce a full code review.`

### `prepare_bitbucket_review_batch`

What it does:

- validates and structures drafted comments before publish

Returns:

- batch id
- stable draft ids
- inferred comment kind
- display-friendly full comment text
- validation warnings
- publish-ready flag

Typical Cursor usage:

- `Take the drafted comments, run prepare_bitbucket_review_batch, and show me which ones are publish-ready.`

### `prepare_bitbucket_inline_review_batch`

What it does:

- validates inline code-review comments against patch-aware file and line information

Typical Cursor usage:

- `Take the inline drafts, run prepare_bitbucket_inline_review_batch, and show me only the publish-ready line-anchored comments.`

### `publish_bitbucket_review_batch`

What it does:

- publishes multiple already-approved comments in one call

Typical Cursor usage:

- `Publish only draft-1, draft-3, and draft-4 from the approved prepared batch.`

## What features we are using right now

At the MCP layer:

- MCP tools
- stdio transport
- Cursor local `mcp.json` integration

At the Bitbucket integration layer:

- Atlassian Rovo MCP endpoint at `/v1/mcp`
- Bitbucket Cloud REST fallback
- Bitbucket PR URL parsing
- normalized PR context shaping
- Bitbucket PR comment create/update/delete write-back

At the implementation layer:

- TypeScript
- `@modelcontextprotocol/sdk`
- `zod` for input validation
- `dotenv` for env loading

## What this project is not doing yet

Not implemented:

- remote MCP hosting
- Streamable HTTP transport
- SSE transport
- OAuth flow
- per-user remote auth
- multi-tenant access control
- rate limiting
- usage logging / audit trail
- caching
- persistence / database
- prompt templates as MCP prompts
- resources
- automated publish without confirmation

## Features we can add later

### Bitbucket read features

- fetch only failing pipeline details
- fetch linked issues in more detail
- fetch commits with author mapping
- fetch PR activity timeline
- fetch branch restrictions and merge checks
- fetch deployment or environment status if available

### Review workflow features

- repo explainer
- ownership hints by path
- risk heuristics from file churn
- release checklist generator
- reviewer digest
- hot spots summary
- PR-to-release-candidate aggregation

### Cursor-specific MCP features

- MCP prompts for standard workflows
- richer resources for reusable PR context
- prompts like:
  - `Review PR for security`
  - `Summarize reviewer concerns`
  - `Assess release readiness`

### Write-back features

Now supported:

- post general PR comments
- post inline PR comments
- reply to an existing PR comment
- fetch raw PR patch text
- fetch file-specific diff and commentable lines
- fetch commentable line anchors directly
- validate draft comments before publish
- validate inline review comments against changed lines
- update a published comment
- delete a published comment
- publish a batch of approved comments

Still later:

- posting release notes draft
- updating PR status labels
- creating a rollout checklist comment
- resolving / reopening comment threads
- approve / request-changes workflow actions

## Why the current design is good for now

For your current goal, local Cursor integration is the right scope because:

- setup is simple
- each user keeps their own credentials
- there is no shared-token security issue
- no hosting is required
- Cursor does the reasoning, so the server stays small
- publish actions remain explicit and user-controlled

## What remote hosting would mean

Remote hosting is possible, but it changes the system materially.

Today:

- Cursor launches the server locally using `stdio`

For remote hosting:

- the server should expose a network transport
- users would connect to a URL instead of a local command

Recommended remote transport:

- `Streamable HTTP`

Possible compatibility transport:

- `SSE`

## What we would need to do for remote hosting later

### 1. Add remote transport support

We would need to add:

- `Streamable HTTP` transport
- an HTTP server wrapper
- session handling for MCP clients

Likely endpoint:

- `/mcp`

### 2. Add authentication and authorization

This is the biggest missing piece for remote hosting.

Without it, all users would share the same upstream access.

We would need one of these models:

- per-user OAuth
- service-account-based shared access for a restricted workspace
- API gateway / proxy auth in front of the server

### 3. Define tenant boundaries

We would need to decide:

- who can access which Bitbucket workspaces
- whether all users share one service identity
- whether users bring their own credentials

### 4. Add security controls

For a remote deployment, we should add:

- HTTPS only
- rate limiting
- request logging
- audit logging
- secret management
- error redaction
- origin restrictions if needed

### 5. Add operational controls

We would also want:

- health endpoint
- deployment configuration
- environment separation
- observability
- timeouts and retry policy
- caching where useful

### 6. Decide deployment model

Potential hosting targets:

- Fly.io
- Render
- Railway
- container platform on your own cloud

### 7. Update client configuration

Cursor config would change from:

- local `command` + `args`

to something closer to:

- remote MCP URL
- remote auth

## Risks of remote hosting if done too early

If we host the current local design as-is:

- all users may share one token
- users may see data they should not see
- there is no tenant separation
- no remote auth story exists yet
- debugging becomes harder

That is why remote hosting should be a later phase, not the first phase.

## Recommended phased plan

### Phase 1

Keep it local in Cursor.

Focus on:

- stable tool outputs
- strong Bitbucket coverage
- clean Cursor workflow

### Phase 2

Add richer read-only tools.

Focus on:

- pipeline detail tools
- activity timeline tools
- better release context

### Phase 3

Add remote hosting support.

Focus on:

- Streamable HTTP
- auth
- access control
- security hardening

### Phase 4

Add write-back features.

Focus on:

- comment posting
- checklists
- review assistance actions

## Current recommendation

For now, keep the product as:

- local MCP server
- read-only
- Cursor-first

That is the cleanest, safest, and most understandable version of the project at this stage.
