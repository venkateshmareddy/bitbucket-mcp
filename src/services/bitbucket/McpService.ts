import { env } from "../../config/env.js";

interface JsonRpcResponse<T> {
  result?: T;
  error?: {
    code: number;
    message: string;
  };
}

export class McpService {
  private sessionId?: string;

  isConfigured(): boolean {
    if (env.ATLASSIAN_MCP_AUTH_MODE === "bearer") {
      return Boolean(env.ATLASSIAN_MCP_API_KEY);
    }

    return Boolean(env.ATLASSIAN_MCP_EMAIL && env.ATLASSIAN_MCP_API_TOKEN);
  }

  async listTools(): Promise<unknown> {
    return this.call("tools/list", {});
  }

  async callTool(name: string, argumentsPayload: Record<string, unknown>): Promise<unknown> {
    return this.call("tools/call", {
      name,
      arguments: argumentsPayload
    });
  }

  private buildHeaders(): HeadersInit {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream"
    };

    if (this.sessionId) {
      headers["mcp-session-id"] = this.sessionId;
    }

    if (env.ATLASSIAN_MCP_AUTH_MODE === "bearer" && env.ATLASSIAN_MCP_API_KEY) {
      headers.Authorization = `Bearer ${env.ATLASSIAN_MCP_API_KEY}`;
      return headers;
    }

    if (env.ATLASSIAN_MCP_EMAIL && env.ATLASSIAN_MCP_API_TOKEN) {
      const encoded = Buffer.from(
        `${env.ATLASSIAN_MCP_EMAIL}:${env.ATLASSIAN_MCP_API_TOKEN}`
      ).toString("base64");
      headers.Authorization = `Basic ${encoded}`;
    }

    return headers;
  }

  private async initializeIfNeeded(): Promise<void> {
    if (this.sessionId) {
      return;
    }

    await this.call("initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: {
        name: "ai-bitbucket-reviewer",
        version: "0.1.0"
      }
    });
  }

  private async call<T>(method: string, params: Record<string, unknown>): Promise<T> {
    if (method !== "initialize") {
      await this.initializeIfNeeded();
    }

    const response = await fetch(env.ATLASSIAN_MCP_URL, {
      method: "POST",
      headers: this.buildHeaders(),
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: crypto.randomUUID(),
        method,
        params
      })
    });

    const nextSessionId = response.headers.get("mcp-session-id");
    if (nextSessionId) {
      this.sessionId = nextSessionId;
    }

    if (!response.ok) {
      throw new Error(`MCP request failed with status ${response.status}`);
    }

    const payload = (await response.json()) as JsonRpcResponse<T>;

    if (payload.error) {
      throw new Error(`MCP error ${payload.error.code}: ${payload.error.message}`);
    }

    if (payload.result === undefined) {
      throw new Error(`MCP response for ${method} did not include a result`);
    }

    return payload.result;
  }
}

