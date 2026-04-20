import { BitbucketApiService } from "./bitbucket/BitbucketApiService.js";
import { BitbucketContextService } from "./bitbucket/BitbucketContextService.js";
import { BitbucketService } from "./bitbucket/BitbucketService.js";
import { McpService } from "./bitbucket/McpService.js";

export function createBitbucketContextService() {
  const mcpService = new McpService();
  const apiService = new BitbucketApiService();
  const bitbucketService = new BitbucketService(mcpService, apiService);

  return new BitbucketContextService(bitbucketService, apiService);
}
