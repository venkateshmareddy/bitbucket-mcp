# Remote Hosting Plan

## Goal

This document describes what must change if the current local stdio MCP server is later turned into a remotely hosted MCP service.

Current state:

- local `stdio` MCP server
- single-user style setup through Cursor config
- local environment variables
- read-only tool behavior

Target future state:

- remote MCP server
- multi-user or team-accessible deployment
- secure authentication
- hosted over HTTPS

## Recommended transport

Preferred remote transport:

- `Streamable HTTP`

Compatibility option:

- `SSE`

Reason:

- Cursor supports remote MCP using HTTP transports
- the official TypeScript MCP SDK supports `Streamable HTTP`
- `stdio` is meant for local process-spawned integrations, not hosted services

## High-level work required

### 1. Add HTTP transport

We would need to:

- add an HTTP server wrapper
- expose an MCP endpoint such as `/mcp`
- wire the MCP server to `Streamable HTTP`
- manage sessions correctly for concurrent users

### 2. Add remote authentication

This is the most important missing capability.

Possible models:

- user-level OAuth
- shared service account access for a controlled workspace
- auth gateway in front of the MCP service

Recommendation:

- do not expose a shared remote service using one personal token

### 3. Add authorization boundaries

We must define:

- who can use the service
- which workspaces they can access
- whether they can only read data
- whether later write operations are allowed

### 4. Add secrets management

We would need:

- environment-based secret injection from hosting platform
- secret rotation process
- no credentials in code or client configs

### 5. Add production security controls

Minimum controls:

- HTTPS only
- request size limits
- rate limiting
- audit logging
- sanitized error responses
- structured request logs
- timeout controls

### 6. Add operational observability

Minimum observability:

- health checks
- startup logs
- request tracing
- MCP session logs
- upstream error logs for Atlassian and Bitbucket calls

### 7. Improve resilience

We should add:

- retries for transient upstream failures
- caching for repeated PR reads where appropriate
- upstream timeout handling
- fallback metrics to know when Atlassian MCP is failing and Bitbucket REST is taking over

## Suggested architecture for hosted version

```text
Cursor / MCP Client
        |
        v
Hosted MCP HTTP Endpoint
        |
        +--> Atlassian Rovo MCP
        |
        +--> Bitbucket REST fallback
```

Optional future additions:

- auth proxy
- metrics backend
- cache layer

## Deployment targets

Good candidates:

- Fly.io
- Render
- Railway
- container service in AWS/GCP/Azure

Recommendation:

- use a containerized deployment once remote hosting begins

## Deployment checklist

### App changes

- add Streamable HTTP transport
- expose `/mcp`
- implement session-safe server handling
- keep the existing tools unchanged where possible

### Security changes

- choose auth model
- move secrets into platform secret manager
- add rate limiting
- add logging policy

### Infrastructure changes

- add Dockerfile
- choose host
- configure HTTPS
- set environment variables
- define health checks

### Validation changes

- remote connection test from Cursor
- auth failure test
- session timeout test
- upstream outage test
- Bitbucket fallback test

## Questions to answer before hosting

1. Is this only for internal team use or external users?
2. Will every user bring their own credentials?
3. Should one service account access one workspace or many?
4. Do we need only read access, or later write access too?
5. Do we need auditability for who accessed which PR?

## Recommended future implementation order

### Step 1

Keep improving the local server first.

### Step 2

Add more read-only tools and stabilize output shapes.

### Step 3

Add Streamable HTTP support behind a feature branch.

### Step 4

Add auth and access control.

### Step 5

Deploy privately for internal testing.

### Step 6

Only after that, consider a broader shared rollout.

## Recommendation for now

Do not host yet.

The current best path is:

- local Cursor MCP
- read-only tools
- per-user credentials

That keeps the system simpler and avoids premature security mistakes.
