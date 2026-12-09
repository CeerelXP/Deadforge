import { useCallback, useEffect, useRef, useState } from "react";
import { invoke, useExternalEdits } from "../lib/edits";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import FolderTree, { folderLabel } from "../components/FolderTree";
import { useHeroNames } from "../lib/heroes";
import GameTest from "../components/GameTest";
import Preview from "../components/Preview";
import { fileKind, fmtSize, KIND_ORDER } from "../components/fileTypes";
import { Boxes, Check, ImageUp, ChevronRight, Copy, Download, Droplet, Undo2, Folder, FolderOpen, LayoutGrid, Link2, List, Package, Search, Unlink, X } from "lucide-react";
import Thumb from "../components/Thumb";
import VpkOverview from "../components/VpkOverview";
import type { LayerInfo } from "../types";

type EntryInfo = { path: string; size: number; ext: string; origin: "mod" | "game" };
type SearchResult = { total_files: number; matches: number; rows: EntryInfo[]; layers: LayerInfo };

const GAME_KEY = "dl.gameVpk";
const saved = () => {
  try {
    return localStorage.getItem(GAME_KEY);
  } catch {
    return null;
  }
};
const remember = (p: string | null) => {
  try {
    if (p) localStorage.setItem(GAME_KEY, p);
  } catch {
    /* storage is optional */
  }
};
type DirResult = { folders: { name: string; file_count: number }[]; files: EntryInfo[] };

const baseName = (p: string) => p.slice(p.lastIndexOf("/") + 1);
const fileName = (p: string) => p.split(/[\/]/).pop() ?? p;

/** What the app shell shows about the opened mod. */
export type Opened = { path: string; files: number; game: string | null };

/** VPKs opened before, newest first (kept in localStorage). */
export type Recent = { path: string; files: number; at: number };
const RECENT_KEY = "dl.recent";
export function recentVpks(): Recent[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
function addRecent(path: string, files: number) {
  try {
    const list = [{ path, files, at: Date.now() }, ...recentVpks().filter((r) => r.path !== path)].slice(0, 8);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    /* storage is optional */
  }
}

/** Ask the browser to open a VPK: `path` opens that file, none shows the file picker. `n` makes each ask new. */
export type OpenRequest = { n: number; path?: string };

export default function Browser({ onChanged, request }: { onChanged: (o: Opened) => void; request?: OpenRequest }) {
  const [vpkPath, setVpkPath] = useState<string | null>(null);
  const [, setTotalFiles] = useState(0);
  const [layers, setLayers] = useState<LayerInfo | null>(null);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState<SearchResult | null>(null);
  const [dir, setDir] = useState("");
  const [listing, setListing] = useState<DirResult | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [focused, setFocused] = useState<EntryInfo | null>(null);
  const [status, setStatus] = useState("");
  const [wide, setWide] = useState(false);
  const [kind, setKind] = useState<string | null>(null);
  const [view, setView] = useState<"list" | "grid">(() => (localStorage.getItem("df.browser.view") === "grid" ? "grid" : "list"));
  const setViewSaved = (v: "list" | "grid") => {
    setView(v);
    localStorage.setItem("df.browser.view", v);
  };
  // Textures given a new alpha (path -> share see-through), and material -> its patched texture.
  const [texEdits, setTexEdits] = useState<Map<string, number>>(new Map());
  const [matTex, setMatTex] = useState<Map<string, { texture: string; outline: string | null }>>(new Map());
  const [previewVer, setPreviewVer] = useState(0);
  const loadTexEdits = useCallback(async () => {
    try {
      const l = await invoke<{ path: string; transparent: number }[]>("texture_edits");
      setTexEdits(new Map(l.map((e) => [e.path, e.transparent])));
    } catch {
      /* nothing open yet */
    }
  }, []);
  const heroNames = useHeroNames();
  // Show the game's own files next to the mod's (to replace things the mod does not have yet).
  const [gameFiles, setGameFiles] = useState(() => localStorage.getItem("df.browser.game") === "1");
  const gameRef = useRef(gameFiles);
  gameRef.current = gameFiles;
  const reqId = useRef(0);
  // Bumped when an undo or a restore changed edits: the details card starts over.
  const [undoVer, setUndoVer] = useState(0);
  useExternalEdits(() => {
    void loadTexEdits();
    setPreviewVer((v) => v + 1);
    setUndoVer((v) => v + 1);
  });

  // The opened VPK was rewritten on disk (a Blender build, a pack): show the new files.
  const dirRef = useRef(dir);
  dirRef.current = dir;
  useEffect(() => {
    const un = listen("vpk-changed", () => {
      void loadDir(dirRef.current);
      setPreviewVer((v) => v + 1);
      setUndoVer((v) => v + 1);
      setStatus("The VPK changed on disk: reloaded.");
      window.setTimeout(() => setStatus((s) => (s === "The VPK changed on disk: reloaded." ? "" : s)), 3000);
    });
    return () => {
      void un.then((f) => f());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadDir = useCallback(async (d: string) => {
    try {
      setListing(await invoke<DirResult>("list_dir", { dir: d, game: gameRef.current }));
      setDir(d);
      setKind(null);
    } catch (e) {
      setStatus(`Error: ${e}`);
    }
  }, []);

  async function openVpk(path?: string) {
    const picked =
      path ??
      (await open({
        multiple: false,
        filters: [{ name: "VPK", extensions: ["vpk"] }],
      }));
    if (typeof picked !== "string") return;
    try {
      setStatus("Opening…");
      // Prefer the game VPK picked last time; fall back to the backend's own search.
      const prev = saved();
      let r: SearchResult;
      try {
        r = await invoke<SearchResult>("open_vpk", { path: picked, gamePath: prev });
      } catch (e) {
        if (!prev) throw e;
        r = await invoke<SearchResult>("open_vpk", { path: picked });
      }
      if (r.layers.game_path) remember(r.layers.game_path);
      setLayers(r.layers);
      setVpkPath(picked);
      setTotalFiles(r.total_files);
      setQuery("");
      setSearch(null);
      setSelected(new Set());
      setFocused(null);
      setTexEdits(new Map());
      setMatTex(new Map());
      await loadDir("");
      setStatus("");
      addRecent(picked, r.total_files);
      onChanged({ path: picked, files: r.total_files, game: r.layers.game_path });
    } catch (e) {
      setStatus(`Error: ${e}`);
    }
  }

  /** Pick (or with `null`, remove) the game VPK under the opened one. */
  async function changeGameVpk(remove: boolean) {
    let picked: string | null = null;
    if (!remove) {
      const p = await open({
        multiple: false,
        title: "Pick the game's pak01_dir.vpk (game/citadel)",
        filters: [{ name: "VPK", extensions: ["vpk"] }],
      });
      if (typeof p !== "string") return;
      picked = p;
    }
    try {
      setStatus("Updating…");
      const r = await invoke<SearchResult>("set_game_vpk", { path: picked });
      if (picked) remember(picked);
      setLayers(r.layers);
      setTotalFiles(r.total_files);
      setSearch(query.trim() ? await invoke<SearchResult>("search_vpk", { query, game: gameRef.current }) : null);
      setFocused(null);
      await loadDir(dir);
      setStatus("");
      if (vpkPath) onChanged({ path: vpkPath, files: r.total_files, game: r.layers.game_path });
    } catch (e) {
      setStatus(`Error: ${e}`);
    }
  }

  useEffect(() => {
    if (vpkPath) void loadTexEdits();
  }, [vpkPath, loadTexEdits]);

  // Open asked for from the Home page.
  const lastReq = useRef(0);
  useEffect(() => {
    if (!request || request.n === lastReq.current) return;
    lastReq.current = request.n;
    void openVpk(request.path);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  // Debounced global search. Empty query = back to folder view.
  useEffect(() => {
    if (!vpkPath) return;
    if (!query.trim()) {
      setSearch(null);
      return;
    }
    const id = ++reqId.current;
    const t = setTimeout(async () => {
      try {
        const r = await invoke<SearchResult>("search_vpk", { query, game: gameRef.current });
        if (id === reqId.current) setSearch(r);
      } catch (e) {
        setStatus(`Error: ${e}`);
      }
    }, 150);
    return () => clearTimeout(t);
  }, [query, vpkPath, gameFiles]);

  function toggle(path: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  async function extractPaths(paths: string[]) {
    const out = await open({ directory: true, multiple: false });
    if (typeof out !== "string") return;
    try {
      setStatus("Extracting…");
      const n = await invoke<number>("extract_entries", { paths, outDir: out });
      setStatus(`Extracted ${n} file(s) to ${out}`);
    } catch (e) {
      setStatus(`Error: ${e}`);
    }
  }

  const searching = query.trim() !== "";
  const allRows: EntryInfo[] = searching ? (search?.rows ?? []) : (listing?.files ?? []);
  // Types present here, for the filter chips.
  const kindCounts = new Map<string, number>();
  for (const r of allRows) {
    const k = fileKind(r.ext).id;
    kindCounts.set(k, (kindCounts.get(k) ?? 0) + 1);
  }
  const kinds = KIND_ORDER.filter((k) => kindCounts.has(k.id));
  const activeKind = kind && kindCounts.has(kind) ? kind : null;
  const rows = activeKind ? allRows.filter((r) => fileKind(r.ext).id === activeKind) : allRows;
  const crumbs = dir ? dir.split("/") : [];
  const folders = !searching && !activeKind ? (listing?.folders ?? []) : [];
  const allTicked = rows.length > 0 && rows.every((r) => selected.has(r.path));

  return (
    <div className="browser">
      <header className="toolbar">
        <button className={vpkPath ? "" : "primary"} onClick={() => openVpk()}>
          <FolderOpen size={15} /> {vpkPath ? "Open another…" : "Open VPK…"}
        </button>
        <label className="search-box">
          <Search size={15} />
          <input
            className="search"
            placeholder={vpkPath ? "Search every file path, e.g. vo/abrams or .vpcf_c" : "Open a VPK to search it"}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            disabled={!vpkPath}
          />
          {query && (
            <button className="search-clear" onClick={() => setQuery("")} title="Clear search">
              <X size={14} />
            </button>
          )}
        </label>
        {vpkPath && (
          <label className="small game-toggle" title="Also list the game's own files, so you can replace things your mod does not have yet (like models/abilities/astro_explosive)">
            <input
              type="checkbox"
              checked={gameFiles}
              onChange={(e) => {
                const on = e.target.checked;
                gameRef.current = on;
                setGameFiles(on);
                localStorage.setItem("df.browser.game", on ? "1" : "0");
                void loadDir(dir);
              }}
            />{" "}
            Show game files too
          </label>
        )}
        {selected.size > 0 && (
          <button className="ghost" onClick={() => setSelected(new Set())}>
            Clear {selected.size} ticked
          </button>
        )}
        <button
          className={selected.size ? "primary" : ""}
          onClick={() => extractPaths([...selected])}
          disabled={selected.size === 0}
          title="Copy the ticked files out to a folder"
        >
          <Download size={15} /> {selected.size ? `Extract ${selected.size}` : "Extract"}
        </button>
      </header>

      {status && <div className={"banner" + (status.startsWith("Error") ? " bad" : "")}>{status}</div>}

      {!vpkPath && (
        <div className="empty-page">
          <div className="empty-card">
            <h1>Open a VPK to start</h1>
            <p>A VPK is the file a Deadlock mod (or the game itself) keeps its files in.</p>
            <ol className="how">
              <li>
                <b>Open your mod's VPK</b>, for example a <code>pakNN_dir.vpk</code> from <code>game/citadel/addons</code>. To edit
                the game's own lines and effects, open <code>game/citadel/pak01_dir.vpk</code>.
              </li>
              <li>
                <b>Edit</b> on the <b>Voicelines</b> or <b>Recolor</b> page.
              </li>
              <li>
                <b>Test in game</b>: both pages can pack your changes into the game and start Deadlock.
              </li>
            </ol>
            <button className="primary" onClick={() => openVpk()}>
              Open VPK…
            </button>
          </div>
        </div>
      )}

      {vpkPath && layers && (
        <div className="infobar">
          <span className="chip" title={vpkPath}>
            <Package size={13} /> <b>{fileName(vpkPath)}</b>
            <span className="muted">{layers.mod_files.toLocaleString()} files</span>
          </span>
          {layers.game_path ? (
            <span
              className="chip ok"
              title={`${layers.game_path}
Used for your hero's voicelines, game effects and missing model textures. Only your mod's own files are listed here.`}
            >
              <Link2 size={13} /> Game files linked
            </span>
          ) : (
            <span className="chip warn" title="Needed to list your hero's voicelines and game effects when the VPK is a mod.">
              <Unlink size={13} /> No game VPK linked
            </span>
          )}
          <button className="small-btn" onClick={() => changeGameVpk(false)}>
            {layers.game_path ? "Change…" : "Link game VPK…"}
          </button>
          {layers.game_path && (
            <button className="small-btn ghost" onClick={() => changeGameVpk(true)}>
              Unlink
            </button>
          )}
        </div>
      )}

      {vpkPath && (
        <div className="panes">
          <aside className="tree">
            <FolderTree key={gameFiles ? "game" : "mod"} selected={dir} onSelect={loadDir} loadChildren={(d) => listDirFolders(d, gameFiles)} />
          </aside>

          <section className="files">
            <div className="crumbs">
              {searching ? (
                <span className="crumb-search">
                  <Search size={14} /> {search ? search.matches.toLocaleString() : "…"} result
                  {search?.matches === 1 ? "" : "s"} for <b>“{query.trim()}”</b>
                  {search && search.matches > search.rows.length && (
                    <span className="muted"> · first {search.rows.length.toLocaleString()} shown</span>
                  )}
                </span>
              ) : (
                <>
                  <button className="crumb crumb-root" onClick={() => loadDir("")} title="All files">
                    <Package size={14} />
                  </button>
                  {crumbs.map((c, i) => (
                    <span key={i} className="crumb-step">
                      <ChevronRight size={13} className="crumb-sep" />
                      <button className="crumb" onClick={() => loadDir(crumbs.slice(0, i + 1).join("/"))}>
                        {c}
                      </button>
                    </span>
                  ))}
                </>
              )}
              <span className="view-toggle">
                <button className={view === "list" ? "on" : ""} onClick={() => setViewSaved("list")} title="List">
                  <List size={14} />
                </button>
                <button className={view === "grid" ? "on" : ""} onClick={() => setViewSaved("grid")} title="Grid with thumbnails">
                  <LayoutGrid size={14} />
                </button>
              </span>
            </div>

            {kinds.length > 1 && (
              <div className="kind-chips">
                <button className={"kchip" + (!activeKind ? " on" : "")} onClick={() => setKind(null)}>
                  All <span>{allRows.length}</span>
                </button>
                {kinds.map((k) => (
                  <button
                    key={k.id}
                    className={`kchip ft-${k.tone}` + (activeKind === k.id ? " on" : "")}
                    onClick={() => setKind(activeKind === k.id ? null : k.id)}
                  >
                    <k.icon size={13} /> {k.label} <span>{kindCounts.get(k.id)}</span>
                  </button>
                ))}
              </div>
            )}

            {view === "list" && (
            <div className="list-head">
              <input
                type="checkbox"
                checked={allTicked}
                disabled={rows.length === 0}
                title={allTicked ? "Untick these files" : "Tick every file listed"}
                onChange={() =>
                  setSelected((prev) => {
                    const next = new Set(prev);
                    for (const r of rows) {
                      if (allTicked) next.delete(r.path);
                      else next.add(r.path);
                    }
                    return next;
                  })
                }
              />
              <span>Name</span>
              <span>Type</span>
              <span className="r">Size</span>
            </div>
            )}

            {view === "grid" ? (
              <div className="fgrid">
                {folders.map((f) => (
                  <button key={f.name} className="fcard folder" onClick={() => loadDir(dir ? `${dir}/${f.name}` : f.name)}>
                    <span className="fcard-art">
                      <Folder size={34} />
                    </span>
                    <span className="fcard-name">{folderLabel(dir ? `${dir}/${f.name}` : f.name, f.name, heroNames)}</span>
                    <span className="fcard-sub">{f.file_count.toLocaleString()} files</span>
                  </button>
                ))}
                {rows.map((r) => {
                  const k = fileKind(r.ext);
                  const pic = r.ext === "vtex_c" || r.ext === "vmat_c";
                  return (
                    <div
                      key={r.path}
                      className={"fcard" + (focused?.path === r.path ? " focused" : "") + (selected.has(r.path) ? " ticked" : "")}
                      onClick={() => setFocused(r)}
                      onDoubleClick={() => r.ext === "vmdl_c" && invoke("open_viewer_window", { path: r.path }).catch(() => {})}
                      title={r.path}
                    >
                      <input type="checkbox" checked={selected.has(r.path)} onClick={(e) => e.stopPropagation()} onChange={() => toggle(r.path)} />
                      {pic ? (
                        <Thumb
                          id={`b:${previewVer}:${r.path}`}
                          className={`fcard-art checker ft-${k.tone}`}
                          load={() => invoke<{ data_url: string }>("preview_texture", { path: r.path, maxDim: 160 }).then((d) => d.data_url)}
                          fallback={<k.icon size={30} />}
                        />
                      ) : (
                        <span className={`fcard-art ft-${k.tone}`}>
                          <k.icon size={30} />
                        </span>
                      )}
                      <span className="fcard-name">{baseName(r.path)}</span>
                      <span className="fcard-sub">
                        <span className={`tbadge ft-${k.tone}`}>{k.label}</span> {fmtSize(r.size)}
                        {texEdits.has(r.path) && <span className="tbadge ft-purple">edited</span>}
                      </span>
                    </div>
                  );
                })}
                {!searching && listing && folders.length === 0 && rows.length === 0 && <div className="empty muted">Empty folder.</div>}
                {searching && search && search.matches === 0 && <div className="empty muted">Nothing matches that.</div>}
              </div>
            ) : (
            <div className="list">
              {folders.map((f) => (
                <div key={f.name} className="row folder" onClick={() => loadDir(dir ? `${dir}/${f.name}` : f.name)}>
                  <span className="row-icon folder">
                    <Folder size={15} />
                  </span>
                  <span className="path">{folderLabel(dir ? `${dir}/${f.name}` : f.name, f.name, heroNames)}</span>
                  <span className="muted small">Folder</span>
                  <span className="size">{f.file_count.toLocaleString()} files</span>
                </div>
              ))}

              {rows.map((r) => {
                const k = fileKind(r.ext);
                return (
                  <div
                    key={r.path}
                    className={"row" + (focused?.path === r.path ? " focused" : "") + (selected.has(r.path) ? " ticked" : "")}
                    onClick={() => setFocused(r)}
                    onDoubleClick={() => r.ext === "vmdl_c" && invoke("open_viewer_window", { path: r.path }).catch(() => {})}
                  >
                    <input
                      type="checkbox"
                      checked={selected.has(r.path)}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => toggle(r.path)}
                    />
                    <span className="path" title={r.path}>
                      <span className={`row-icon ft-${k.tone}`}>
                        <k.icon size={14} />
                      </span>
                      {searching ? (
                        <span className="pname">
                          <span className="pdir">{r.path.slice(0, r.path.lastIndexOf("/") + 1)}</span>
                          {baseName(r.path)}
                        </span>
                      ) : (
                        <span className="pname">{baseName(r.path)}</span>
                      )}
                    </span>
                    <span className="tbadge-cell">
                      <span className={`tbadge ft-${k.tone}`}>{k.label}</span>
                      {texEdits.has(r.path) && (
                        <span className="tbadge ft-purple" title="Alpha added from your PNG, not packed yet">
                          edited
                        </span>
                      )}
                    </span>
                    <span className="size">{fmtSize(r.size)}</span>
                  </div>
                );
              })}

              {!searching && listing && folders.length === 0 && rows.length === 0 && (
                <div className="empty muted">Empty folder.</div>
              )}
              {searching && search && search.matches === 0 && <div className="empty muted">Nothing matches that.</div>}
            </div>
            )}
          </section>

          <aside className={"details" + (wide ? " wide" : "")}>
            {focused ? (
              <FileDetails
                key={focused.path + ":" + undoVer}
                file={focused}
                previewVer={previewVer}
                patched={(() => {
                  const m = focused.ext === "vmat_c" ? matTex.get(focused.path) : null;
                  const t = m ? m.texture : focused.path;
                  return texEdits.has(t) ? { texture: t, outline: m?.outline ?? null, transparent: texEdits.get(t)! } : null;
                })()}
                editCount={texEdits.size}
                onPatched={(texture, outline) => {
                  if (focused.ext === "vmat_c" && texture) setMatTex((m) => new Map(m).set(focused.path, { texture, outline }));
                  setPreviewVer((v) => v + 1);
                  void loadTexEdits();
                }}
                wide={wide}
                onToggleWide={() => setWide((w) => !w)}
                onExtract={() => extractPaths([focused.path])}
              />
            ) : (
              <VpkOverview key={previewVer + ":" + (vpkPath ?? "")} onOpenDir={(d) => void loadDir(d)} />
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

function FileDetails({
  file,
  wide,
  onToggleWide,
  onExtract,
  previewVer,
  patched,
  editCount,
  onPatched,
}: {
  file: EntryInfo;
  wide: boolean;
  onToggleWide: () => void;
  onExtract: () => void;
  previewVer: number;
  patched: { texture: string; outline: string | null; transparent: number } | null;
  editCount: number;
  onPatched: (texture: string, outline: string | null) => void;
}) {
  const k = fileKind(file.ext);
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [file.path]);
  const dirPart = file.path.slice(0, file.path.lastIndexOf("/"));
  return (
    <div className="fd">
      <div className="fd-head">
        <span className={`fd-icon ft-${k.tone}`}>
          <k.icon size={20} />
        </span>
        <div className="fd-title">
          <div className="fd-name" title={file.path}>
            {baseName(file.path)}
          </div>
          <div className="fd-sub">
            <span className={`tbadge ft-${k.tone}`}>{k.label}</span>
            <span className="muted">.{file.ext || "?"}</span>
            <span className="muted">·</span>
            <span className="muted">{fmtSize(file.size)}</span>
            {file.origin === "game" && <span className="tbadge ft-slate">from game</span>}
          </div>
        </div>
      </div>

      <div className="fd-preview">
        <Preview key={previewVer} path={file.path} ext={file.ext} wide={wide} onToggleWide={onToggleWide} />
      </div>

      {(file.ext === "vtex_c" || file.ext === "vmat_c") && (
        <>
          <ImageCard file={file} patched={!!patched} onPatched={onPatched} />
          <AlphaCard file={file} patched={patched} onPatched={onPatched} />
        </>
      )}
      {file.ext === "vmdl_c" && <ModelSwapCard file={file} onChanged={onPatched} />}
      {editCount > 0 && (file.ext === "vtex_c" || file.ext === "vmat_c") && (
        <div className="fd-test">
          <div className="sec-title">Try it in game</div>
          <GameTest refresh={editCount * 1000 + previewVer} bare />
        </div>
      )}

      <div className="fd-path">
        <span className="muted small">Folder</span>
        <span className="mono">{dirPart || "/"}</span>
      </div>

      <div className="fd-actions">
        <button onClick={onExtract}>
          <Download size={14} /> Extract…
        </button>
        <button
          className="ghost"
          onClick={() =>
            navigator.clipboard
              ?.writeText(file.path)
              .then(() => setCopied(true))
              .catch(() => {})
          }
        >
          {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy path"}
        </button>
      </div>
    </div>
  );
}

/** Swap a texture's picture (or a material's color texture) for a PNG/JPG. */
function ImageCard({ file, patched, onPatched }: { file: EntryInfo; patched: boolean; onPatched: (texture: string, outline: string | null) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<{ texture: string; also?: string[]; width: number; height: number; png_width: number; png_height: number; png_alpha: boolean } | null>(null);
  async function pick() {
    const img = await open({ multiple: false, title: "New image for this texture", filters: [{ name: "Image", extensions: ["png", "jpg", "jpeg", "tga", "bmp", "webp"] }] });
    if (typeof img !== "string") return;
    setBusy(true);
    setErr("");
    try {
      const r = await invoke<NonNullable<typeof done>>("texture_image", { path: file.path, pngPath: img });
      setDone(r);
      onPatched(r.texture, null);
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function undo() {
    if (!done) return;
    await invoke("texture_revert", { paths: [done.texture, ...(done.also ?? [])] }).catch(() => {});
    setDone(null);
    onPatched(done.texture, null);
  }
  return (
    <div className={"alpha-card" + (done ? " done" : "")}>
      <div className="alpha-head">
        <ImageUp size={15} />
        <b>Image</b>
        {done && <span className="tbadge ft-purple">replaced</span>}
      </div>
      <p className="muted small">
        {done
          ? `Your image is in, at the texture's size (${done.width}×${done.height}${done.png_width !== done.width || done.png_height !== done.height ? `, scaled from ${done.png_width}×${done.png_height}` : ""}). ${done.png_alpha ? "Its transparency came along." : "The texture kept its own transparency."} The viewer shows it now; it goes into the game when you test or save the mod.`
          : file.ext === "vmat_c"
            ? "Swap this material's main picture (its color texture) for your own PNG or JPG. Use the same layout as the original (same UVs)."
            : "Swap this texture's picture for your own PNG or JPG. It is scaled to the texture's size and kept in the same format."}
      </p>
      <div className="alpha-actions">
        <button className={done || patched ? "" : "primary"} onClick={pick} disabled={busy}>
          <ImageUp size={14} /> {busy ? "Rebuilding texture…" : done ? "Use another image…" : "Replace image…"}
        </button>
        {done && !busy && (
          <button className="ghost" onClick={undo}>
            <Undo2 size={14} /> Undo
          </button>
        )}
      </div>
      {err && <p className="status small">{err}</p>}
    </div>
  );
}

/** Put a PNG's transparency into a texture (or a material's color texture). */
function AlphaCard({
  file,
  patched,
  onPatched,
}: {
  file: EntryInfo;
  patched: { texture: string; outline: string | null; transparent: number } | null;
  onPatched: (texture: string, outline: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [outline, setOutline] = useState(true);
  const [err, setErr] = useState("");
  async function pick() {
    const png = await open({ multiple: false, title: "PNG with the transparency to use", filters: [{ name: "PNG", extensions: ["png"] }] });
    if (typeof png !== "string") return;
    setBusy(true);
    setErr("");
    try {
      const r = await invoke<{ texture: string; outline: string | null }>("texture_alpha", { path: file.path, pngPath: png, outline });
      onPatched(r.texture, r.outline);
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function undo() {
    if (!patched) return;
    await invoke("texture_revert", { paths: [patched.texture, ...(patched.outline ? [patched.outline] : [])] }).catch(() => {});
    onPatched(patched.texture, null);
  }
  return (
    <div className={"alpha-card" + (patched ? " done" : "")}>
      <div className="alpha-head">
        <Droplet size={15} />
        <b>Transparency</b>
        {patched && <span className="tbadge ft-purple">{Math.round(patched.transparent * 100)}% see-through</span>}
      </div>
      <p className="muted small">
        {patched
          ? "Alpha copied from your PNG. The model viewer shows it now; it goes into the game when you test or save the mod."
          : file.ext === "vmat_c"
            ? "Parts like hair cards showing up black? Copy the alpha of your original PNG into this material's color texture."
            : "Parts like hair cards showing up black? Copy the alpha of your original PNG into this texture. Its colors stay as they are."}
      </p>
      {file.ext === "vmat_c" && (
        <label className="alpha-opt" title="Deadlock draws a dark outline on every edge. On cut-out hair that is every strand, which makes the hair look like a black mass.">
          <input type="checkbox" checked={outline} onChange={(e) => setOutline(e.target.checked)} /> No dark outline on the cut-out parts
          {patched?.outline && <span className="tbadge ft-purple">on</span>}
        </label>
      )}
      <div className="alpha-actions">
        <button className={patched ? "" : "primary"} onClick={pick} disabled={busy}>
          <Droplet size={14} /> {busy ? "Rebuilding texture…" : patched ? "Use another PNG…" : "Add alpha from PNG…"}
        </button>
        {patched && !busy && (
          <button className="ghost" onClick={undo}>
            <Undo2 size={14} /> Undo
          </button>
        )}
      </div>
      {err && <p className="status small">{err}</p>}
    </div>
  );
}

type ModelEditInfo = { target: string; source: string; model: string; files: number; bytes: number; missing: string[] };

/** Put another model (from a VPK, or a compiled .vmdl_c on disk) in place of this one. */
function ModelSwapCard({ file, onChanged }: { file: EntryInfo; onChanged: (texture: string, outline: string | null) => void }) {
  const [edit, setEdit] = useState<ModelEditInfo | null>(null);
  const [choices, setChoices] = useState<{ source: string; models: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [showMissing, setShowMissing] = useState(false);
  useEffect(() => {
    invoke<ModelEditInfo[]>("model_edits")
      .then((l) => setEdit(l.find((e) => e.target === file.path) ?? null))
      .catch(() => {});
  }, [file.path]);
  async function replace(source: string, model?: string) {
    setBusy(true);
    setErr("");
    try {
      const r = await invoke<ModelEditInfo>("model_replace", { target: file.path, source, model: model ?? null });
      setEdit(r);
      setChoices(null);
      onChanged("", null);
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function pick() {
    const src = await open({
      multiple: false,
      title: "New model: a mod VPK or a compiled .vmdl_c",
      filters: [{ name: "Model or VPK", extensions: ["vpk", "vmdl_c"] }],
    });
    if (typeof src !== "string") return;
    setErr("");
    try {
      const models = await invoke<string[]>("model_sources", { source: src });
      const name = baseName(file.path);
      const auto = models.find((m) => m === file.path) ?? models.find((m) => baseName(m) === name) ?? (models.length === 1 ? models[0] : null);
      if (auto) await replace(src, auto);
      else setChoices({ source: src, models });
    } catch (e) {
      setErr(String(e));
    }
  }
  async function undo() {
    await invoke("model_revert", { targets: [file.path] }).catch(() => {});
    setEdit(null);
    onChanged("", null);
  }
  return (
    <div className={"alpha-card" + (edit ? " done" : "")}>
      <div className="alpha-head">
        <Boxes size={15} />
        <b>Replace model</b>
        {edit && <span className="tbadge ft-purple">replaced</span>}
      </div>
      {edit ? (
        <p className="muted small">
          Now <span className="mono">{baseName(edit.model)}</span> from <span className="mono">{baseName(edit.source)}</span>, with {edit.files} file
          {edit.files === 1 ? "" : "s"} ({fmtSize(edit.bytes)}). The viewer shows it now; it goes into the game when you test or save the mod.
        </p>
      ) : (
        <p className="muted small">
          Swap this model for another one: pick a mod VPK (like the one your Blender build makes) or a compiled .vmdl_c. Its meshes, materials and
          textures come along. Works best with a model made for the same hero, so the animations fit.
        </p>
      )}
      {edit && edit.missing.length > 0 && (
        <p className="status small">
          {edit.missing.length} file{edit.missing.length === 1 ? "" : "s"} it needs {edit.missing.length === 1 ? "was" : "were"} not found anywhere.{" "}
          <button className="small-btn ghost" onClick={() => setShowMissing((v) => !v)}>
            {showMissing ? "Hide" : "Show"}
          </button>
          {showMissing && (
            <span className="mono" style={{ display: "block", whiteSpace: "pre-wrap" }}>
              {edit.missing.join("\n")}
            </span>
          )}
        </p>
      )}
      {choices && (
        <div className="model-choices">
          <span className="muted small">That VPK has {choices.models.length} models. Which one?</span>
          {choices.models.map((m) => (
            <button key={m} className="small-btn ghost mono" disabled={busy} onClick={() => replace(choices.source, m)} title={m}>
              {m}
            </button>
          ))}
        </div>
      )}
      <div className="alpha-actions">
        <button className={edit ? "" : "primary"} onClick={pick} disabled={busy}>
          <Boxes size={14} /> {busy ? "Gathering files…" : edit ? "Use another model…" : "Replace with…"}
        </button>
        {edit && !busy && (
          <button className="ghost" onClick={undo}>
            <Undo2 size={14} /> Undo
          </button>
        )}
      </div>
      {edit && (
        <div className="fd-test">
          <GameTest refresh={edit.files + edit.bytes} bare />
        </div>
      )}
      {err && <p className="status small">{err}</p>}
    </div>
  );
}

async function listDirFolders(dir: string, game = false): Promise<{ name: string; file_count: number }[]> {
  const r = await invoke<DirResult>("list_dir", { dir, game });
  return r.folders;
}
