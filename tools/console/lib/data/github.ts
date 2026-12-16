// Minimal GitHub REST client for the console. Server-side only: the token comes from the
// user's own `gh` login (or GITHUB_TOKEN) and never leaves this process.
import { execFileSync } from "node:child_process";
import { unzipSync, strFromU8 } from "fflate";

let token: string | undefined;

function getToken(): string {
  if (token) return token;
  const fromEnv = process.env.GITHUB_TOKEN;
  if (fromEnv) return (token = fromEnv);
  try {
    token = execFileSync("gh", ["auth", "token"], { encoding: "utf8" }).trim();
  } catch {
    throw new Error("No GitHub token: log in with `gh auth login` or set GITHUB_TOKEN.");
  }
  if (!token) throw new Error("`gh auth token` returned nothing; log in with `gh auth login`.");
  return token;
}

const API = "https://api.github.com";

export async function gh<T>(path: string): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    headers: {
      Authorization: `Bearer ${getToken()}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "factory-console",
    },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`GitHub ${res.status} for ${path}: ${(await res.text()).slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

// Artifacts never change once uploaded, so their contents are cached for the life of the process.
const artifactCache = new Map<number, Record<string, string>>();

/** Downloads an artifact zip and returns its text files by name. */
export async function artifactFiles(repo: string, artifactId: number): Promise<Record<string, string>> {
  const hit = artifactCache.get(artifactId);
  if (hit) return hit;
  const res = await fetch(`${API}/repos/${repo}/actions/artifacts/${artifactId}/zip`, {
    headers: { Authorization: `Bearer ${getToken()}`, "User-Agent": "factory-console" },
    cache: "no-store",
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`GitHub ${res.status} downloading artifact ${artifactId}`);
  const entries = unzipSync(new Uint8Array(await res.arrayBuffer()));
  const files: Record<string, string> = {};
  for (const [name, data] of Object.entries(entries)) files[name] = strFromU8(data);
  artifactCache.set(artifactId, files);
  return files;
}

/** Fetches a file's text from a branch (returns undefined when it doesn't exist). */
export async function fileAt(repo: string, path: string, ref: string): Promise<string | undefined> {
  try {
    const f = await gh<{ content?: string; encoding?: string }>(
      `/repos/${repo}/contents/${encodeURIComponent(path).replace(/%2F/g, "/")}?ref=${encodeURIComponent(ref)}`,
    );
    if (!f.content) return undefined;
    return Buffer.from(f.content, (f.encoding as BufferEncoding) ?? "base64").toString("utf8");
  } catch {
    return undefined;
  }
}
