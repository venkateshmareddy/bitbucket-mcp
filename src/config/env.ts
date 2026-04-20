import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(currentDir, "../../../.env");

dotenv.config({ path: rootEnvPath });
dotenv.config();

const envSchema = z.object({
  ATLASSIAN_MCP_URL: z.string().url().default("https://mcp.atlassian.com/v1/mcp"),
  ATLASSIAN_MCP_AUTH_MODE: z.enum(["basic", "bearer"]).default("basic"),
  ATLASSIAN_MCP_EMAIL: z.string().optional(),
  ATLASSIAN_MCP_API_TOKEN: z.string().optional(),
  ATLASSIAN_MCP_API_KEY: z.string().optional(),
  BITBUCKET_API_BASE_URL: z.string().url().default("https://api.bitbucket.org/2.0"),
  BITBUCKET_EMAIL: z.string().optional(),
  BITBUCKET_API_TOKEN: z.string().optional()
});

export const env = envSchema.parse(process.env);
