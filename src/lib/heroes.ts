// Hero code names (astro) and their names in game (Holliday), from the game's own text files.
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";

let cache: Promise<Record<string, string>> | null = null;

export function heroNames(): Promise<Record<string, string>> {
  if (!cache)
    cache = invoke<Record<string, string>>("hero_names")
      .then((m) => {
        if (!Object.keys(m).length) cache = null; // game not found yet: try again later
        return m;
      })
      .catch(() => {
        cache = null;
        return {};
      });
  return cache;
}

export function useHeroNames(): Record<string, string> {
  const [m, setM] = useState<Record<string, string>>({});
  useEffect(() => {
    let live = true;
    void heroNames().then((x) => live && setM(x));
    return () => {
      live = false;
    };
  }, []);
  return m;
}

/** "Holliday (astro)", or the code alone when the game has no name for it. */
export function heroLabel(code: string | null | undefined, names: Record<string, string>): string {
  if (!code) return "–";
  const c = code.toLowerCase();
  const n = names[c];
  if (n) return n.toLowerCase() !== c ? `${n} (${code})` : n;
  // Given a name (a graph variation such as "holliday"): add its code.
  const back = Object.entries(names).find(([, v]) => v.toLowerCase().replace(/[^a-z0-9]/g, "") === c.replace(/[^a-z0-9]/g, ""));
  return back && back[0] !== c ? `${back[1]} (${back[0]})` : code;
}
