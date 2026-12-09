import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { Download, FolderOpen, ImagePlus, Package, Pencil, Play, RefreshCw, Sparkles, X } from "lucide-react";
import { fmtSize } from "../components/fileTypes";

type Pak = { id: string; enabled: boolean; name: string; bytes: number; modified: number };
type Info = { dir: string | null; paks: Pak[] };

/** What the user wrote about a mod. Kept on this computer, by file name. */
export type ModMeta = { title: string; author: string; license: string; thumb?: string; added: number };

const KEY = "dl.library";
function loadMeta(): Record<string, ModMeta> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}
function saveMeta(m: Record<string, ModMeta>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(m));
  } catch {
    /* a thumbnail too big for storage: the rest still works this session */
  }
}

/** The name a mod has in the library (by its file in addons, e.g. `pak05_dir.vpk`). */
export function modTitle(id: string): string | undefined {
  return loadMeta()[id]?.title;
}
/** Name a mod in the library (used when packing). */
export function setModTitle(id: string, title: string) {
  const m = loadMeta();
  m[id] = { ...{ author: "", license: "", added: Date.now() }, ...m[id], title };
  saveMeta(m);
}

const LICENSES = ["All rights reserved", "Free to use, credit me", "CC BY 4.0", "CC BY-NC 4.0", "CC BY-SA 4.0", "CC0 (public domain)", "MIT"];

function ago(t: number) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

/** Shrink a picked image to a 16:9 thumbnail (keeps storage small). */
function toThumb(file: File): Promise<string> {
  return new Promise((ok, fail) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const W = 480;
      const H = 270;
      const c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      const g = c.getContext("2d")!;
      const s = Math.max(W / img.width, H / img.height);
      g.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s);
      URL.revokeObjectURL(url);
      ok(c.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => fail(new Error("That file isn't an image Deadforge can read."));
    img.src = url;
  });
}

const defaultTitle = (name: string) => "Mod " + name.replace(/_dir\.vpk$/i, "");

export default function Library({ active, openVpk }: { active: boolean; openVpk: (path: string) => void }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [meta, setMeta] = useState<Record<string, ModMeta>>(loadMeta);
  const [editing, setEditing] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const scan = () => {
    let game: string | null = null;
    try {
      game = localStorage.getItem("dl.gameVpk");
    } catch {
      /* none */
    }
    invoke<Info>("library_scan", { gameVpk: game })
      .then((i) => {
        setInfo(i);
        // New VPKs join the library on their own.
        setMeta((m) => {
          const next = { ...m };
          let changed = false;
          for (const p of i.paks) {
            if (!next[p.id]) {
              next[p.id] = { title: defaultTitle(p.name), author: "", license: "", added: Date.now() };
              changed = true;
            }
          }
          if (changed) saveMeta(next);
          return changed ? next : m;
        });
      })
      .catch((e) => setErr(String(e)));
  };
  useEffect(() => {
    if (active) {
      setMeta(loadMeta());
      scan();
    }
  }, [active]);

  const [busy, setBusy] = useState<string | null>(null);

  async function exportZip(p: Pak, title: string) {
    const base = (title || p.name.replace(/_dir\.vpk$/i, "")).replace(/[\\/:*?"<>|]+/g, "_");
    const out = await saveDialog({ title: "Export for Deadlock Mod Manager", defaultPath: `${base}.zip`, filters: [{ name: "Zip", extensions: ["zip"] }] });
    if (!out || !info?.dir) return;
    setBusy(p.id);
    setErr(null);
    try {
      const bytes = await invoke<number>("library_export", { dir: info.dir, id: p.id, output: out });
      setNote(`Exported ${out} (${fmtSize(bytes)}). In Deadlock Mod Manager: Add Local Mod and drop it in.`);
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(null);
    }
  }
  const toggle = async (p: Pak) => {
    setBusy(p.id);
    setErr(null);
    try {
      const id = await invoke<string>("library_toggle", { dir: info?.dir, id: p.id, enable: !p.enabled });
      // The file moved: its name and thumbnail move with it.
      setMeta((m) => {
        const next = { ...m };
        if (next[p.id]) {
          next[id] = next[p.id];
          delete next[p.id];
        }
        saveMeta(next);
        return next;
      });
      scan();
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(null);
    }
  };

  const update = (name: string, patch: Partial<ModMeta>) =>
    setMeta((m) => {
      const next = { ...m, [name]: { ...m[name], ...patch } };
      saveMeta(next);
      return next;
    });

  const paks = info?.paks ?? [];
  const newest = paks.find((p) => p.enabled);
  const pathOf = (p: Pak) => `${info?.dir}\\${p.id.replace("/", "\\")}`;
  const on = paks.filter((p) => p.enabled).length;

  return (
    <div className="library">
      <div className="lib-head">
        <div>
          <h1>Mod Library</h1>
          <p className="muted">
            Every mod in your game's addons folder, newest first. The switch turns a mod on or off for the game. Names, thumbnails, authors
            and licenses are only shown here: the files keep their names.
          </p>
        </div>
        <div className="lib-head-actions">
          <button onClick={scan}>
            <RefreshCw size={14} /> Refresh
          </button>
          <button
            className="primary"
            disabled={starting}
            title="Starts Deadlock through Steam with the mods that are on"
            onClick={async () => {
              setStarting(true);
              setErr(null);
              try {
                const started = await invoke<boolean>("start_game");
                setNote(started ? "Starting Deadlock through Steam…" : "Deadlock is already running. Mods that changed load the next time it starts.");
              } catch (e) {
                setErr(String(e));
              } finally {
                setTimeout(() => setStarting(false), 4000);
              }
            }}
          >
            <Play size={14} /> {starting ? "Starting…" : "Start Deadlock"}
          </button>
        </div>
      </div>
      {err && <div className="banner bad">{err}</div>}
      {note && <div className="banner">{note}</div>}
      {info && !info.dir && (
        <div className="banner">Deadforge couldn't find the game's addons folder. Open a mod in the VPK Browser once and link the game VPK there.</div>
      )}
      {info?.dir && (
        <div className="muted small">
          <span className="mono">{info.dir}</span> · {on} on, {paks.length - on} off. Turned-off mods wait in the <span className="mono">_disabled</span> folder
          inside addons, so the game skips them.
        </div>
      )}
      {info?.dir && paks.length === 0 && <p className="muted">No mods in the addons folder yet. Use Test in game on any page to add one.</p>}

      <div className="lib-grid">
        {paks.map((p) => {
          const m = meta[p.id] ?? { title: defaultTitle(p.name), author: "", license: "", added: 0 };
          return (
            <ModCard
              key={p.id}
              pak={p}
              meta={m}
              newest={p === newest}
              editing={editing === p.id}
              onEdit={() => setEditing(editing === p.id ? null : p.id)}
              onChange={(patch) => update(p.id, patch)}
              onToggle={() => toggle(p)}
              busy={busy === p.id}
              onOpen={() => openVpk(pathOf(p))}
              onExport={() => exportZip(p, m.title)}
              onError={setErr}
            />
          );
        })}
      </div>
    </div>
  );
}

function ModCard({
  pak,
  meta,
  newest,
  editing,
  onEdit,
  onChange,
  onOpen,
  onExport,
  onError,
  onToggle,
  busy,
}: {
  pak: Pak;
  meta: ModMeta;
  newest: boolean;
  editing: boolean;
  onEdit: () => void;
  onChange: (p: Partial<ModMeta>) => void;
  onOpen: () => void;
  onExport: () => void;
  onError: (e: string) => void;
  onToggle: () => void;
  busy: boolean;
}) {
  const file = useRef<HTMLInputElement>(null);
  const pick = () => file.current?.click();
  const custom = meta.license && !LICENSES.includes(meta.license);
  return (
    <div className={"mod-card" + (newest ? " newest" : "") + (pak.enabled ? "" : " off")}>
      <button className="mod-thumb" onClick={pick} title="Choose a thumbnail">
        {meta.thumb ? (
          <img src={meta.thumb} alt="" />
        ) : (
          <span className="mod-thumb-empty">
            <ImagePlus size={22} />
            Add thumbnail
          </span>
        )}
        {!pak.enabled && <span className="mod-badge off">Off</span>}
        {newest && (
          <span className="mod-badge">
            <Sparkles size={12} /> Newest
          </span>
        )}
      </button>
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) toThumb(f).then((thumb) => onChange({ thumb }), (er) => onError(String(er.message ?? er)));
        }}
      />
      <div className="mod-body">
        {editing ? (
          <div className="mod-form">
            <label>
              Name
              <input value={meta.title} onChange={(e) => onChange({ title: e.target.value })} autoFocus />
            </label>
            <label>
              Author
              <input value={meta.author} placeholder="Who made it" onChange={(e) => onChange({ author: e.target.value })} />
            </label>
            <label>
              License
              <select
                value={custom ? "__custom" : meta.license}
                onChange={(e) => onChange({ license: e.target.value === "__custom" ? " " : e.target.value })}
              >
                <option value="">None set</option>
                {LICENSES.map((l) => (
                  <option key={l}>{l}</option>
                ))}
                <option value="__custom">Other…</option>
              </select>
            </label>
            {custom && (
              <label>
                Your license
                <input value={meta.license.trim()} onChange={(e) => onChange({ license: e.target.value || " " })} />
              </label>
            )}
            <div className="mod-actions">
              {meta.thumb && (
                <button className="ghost" onClick={() => onChange({ thumb: undefined })}>
                  <X size={14} /> Remove thumbnail
                </button>
              )}
              <button className="primary" onClick={onEdit}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="mod-title-row">
              <div className="mod-title">{meta.title || pak.name}</div>
              <button
                className={"switch" + (pak.enabled ? " on" : "")}
                role="switch"
                aria-checked={pak.enabled}
                disabled={busy}
                title={pak.enabled ? "On: the game loads this mod. Click to turn it off." : "Off: the game skips this mod. Click to turn it on."}
                onClick={onToggle}
              />
            </div>
            <div className="mod-sub">
              {meta.author ? <>by {meta.author}</> : <span className="muted">No author</span>}
              {meta.license.trim() && <span className="tag">{meta.license.trim()}</span>}
            </div>
            <div className="mod-file muted small">
              <Package size={12} /> {pak.name} · {fmtSize(pak.bytes)} · {ago(pak.modified)}
            </div>
            <div className="mod-actions">
              <button onClick={onEdit}>
                <Pencil size={14} /> Edit
              </button>
              <button onClick={onOpen}>
                <FolderOpen size={14} /> Open
              </button>
              <button onClick={onExport} title="Save as a .zip for Deadlock Mod Manager (Add Local Mod) or to share">
                <Download size={14} /> Export
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
