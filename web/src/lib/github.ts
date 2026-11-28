/**
 * Confirms a public GitHub repo before an audit is requested: that it exists, its default branch,
 * and how many Solidity files it has (outside dependencies). Uses the public GitHub API, no token,
 * so it can be rate limited; callers must never block on it.
 */
import { useEffect, useState } from "react";

export type RepoCheck =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "found"; fullName: string; description: string | null; branch: string; solFiles: number | null }
  | { state: "missing" }
  | { state: "unknown" }; // rate limited, offline, or GitHub failed

/** "org/repo" from "org/repo", "github.com/org/repo" or a full URL; null if it isn't one. */
export function parseRepo(input: string): string | null {
  const m = input.trim().replace(/\.git$/, "").replace(/\/$/, "").match(/^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([\w.-]+)\/([\w.-]+)$/);
  return m ? `${m[1]}/${m[2]}` : null;
}

const IGNORED = /(^|\/)(lib|node_modules|dependencies)\//;

async function check(repo: string, branch: string | null, signal: AbortSignal): Promise<RepoCheck> {
  const r = await fetch(`https://api.github.com/repos/${repo}`, { signal, headers: { Accept: "application/vnd.github+json" } });
  if (r.status === 404) return { state: "missing" };
  if (!r.ok) return { state: "unknown" };
  const info = await r.json();
  const ref = branch || info.default_branch;
  let solFiles: number | null = null;
  try {
    const t = await fetch(`https://api.github.com/repos/${repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`, { signal });
    if (t.status === 404) return { state: "found", fullName: info.full_name, description: info.description, branch: ref, solFiles: -1 };
    if (t.ok) {
      const tree = await t.json();
      solFiles = (tree.tree as { path: string; type: string }[]).filter((e) => e.type === "blob" && e.path.endsWith(".sol") && !IGNORED.test(e.path)).length;
    }
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
  }
  return { state: "found", fullName: info.full_name, description: info.description, branch: ref, solFiles };
}

/**
 * Looks the repo up once the input has settled. `branch` empty means the default branch.
 * solFiles is -1 when the branch does not exist, null when it could not be counted.
 */
export function useRepoCheck(input: string, branch: string): RepoCheck {
  const repo = parseRepo(input);
  const [result, setResult] = useState<RepoCheck>({ state: "idle" });
  useEffect(() => {
    if (!repo) {
      setResult({ state: "idle" });
      return;
    }
    const ctl = new AbortController();
    const t = setTimeout(() => {
      setResult({ state: "checking" });
      check(repo, branch.trim() || null, ctl.signal)
        .then(setResult)
        .catch((e) => (e as Error).name !== "AbortError" && setResult({ state: "unknown" }));
    }, 450);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [repo, branch]);
  return result;
}
