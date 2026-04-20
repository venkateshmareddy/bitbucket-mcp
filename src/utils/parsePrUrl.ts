export interface ParsedPrUrl {
  workspace: string;
  repository: string;
  pullRequestId: string;
}

const prUrlPattern =
  /^https:\/\/bitbucket\.org\/([^/]+)\/([^/]+)\/pull-requests\/(\d+)(?:\/.*)?$/i;

export function parsePrUrl(prUrl: string): ParsedPrUrl {
  const match = prUrlPattern.exec(prUrl.trim());

  if (!match) {
    throw new Error(
      "Invalid Bitbucket Cloud pull request URL. Expected https://bitbucket.org/{workspace}/{repo}/pull-requests/{id}"
    );
  }

  return {
    workspace: match[1],
    repository: match[2],
    pullRequestId: match[3]
  };
}

