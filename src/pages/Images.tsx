import { useEffect, useMemo, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { ImageUp, Search, Undo2 } from "lucide-react";
import { invoke, useExternalEdits } from "../lib/edits";
import { heroLabel, useHeroNames } from "../lib/heroes";
import GameTest from "../components/GameTest";

type ImageEntry = { path: string; size: number; origin: string; edited: boolean };
type TexturePreview = { width: number; height: number; source_width: number; source_height: number; data_url: string };

const TABS = [
  { id: "icons", label: "Hero icons", prefix: "panorama/images/heroes/", hint: "Portraits and cards shown in hero select, the scoreboard and the minimap" },
  { id: "hud", label: "HUD", prefix: "panorama/images/hud/", hint: "Health bars, crosshairs, ability frames, pings and the rest of the in-match HUD" },
  { id: "abilities", label: "Abilities", prefix: "panorama/images/hud/abilities/", hint: "Ability icons" },
  { id: "items", label: "Items", prefix: "panorama/images/upgrades/", hint: "Shop item (upgrade) icons" },
  { id: "all", label: "All UI images", prefix: "panorama/images/", hint: "Every UI image in the game" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const base = (p: string) => p.slice(p.lastIndexOf("/") + 1).replace(/\.vtex_c$/, "");
/** Hero icons are named <hero>_<kind>_psd: the hero part. */
const heroOf = (p: string) => /^([a-z0-9]+?)_(card|mm|sm|vertical)/.exec(base(p))?.[1] ?? null;
const KIND: Record<string, string> = { card: "card", card_critical: "card (low health)", card_gloat: "card (gloat)", mm: "minimap", sm: "small", vertical: "tall" };
const kindOf = (p: string) => {
  const m = /^[a-z0-9]+?_((card_critical|card_gloat|card|mm|sm|vertical))_psd/.exec(base(p));
  return m ? KIND[m[1]] ?? m[1] : null;
};

/** Thumbnail that loads once it is on screen. */
function Thumb({ path, ver }: { path: string; ver: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setSeen(true), { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!seen) return;
    let live = true;
    invoke<TexturePreview>("preview_texture", { path, maxDim: 160 })
      .then((p) => live && setUrl(p.data_url))
      .catch(() => live && setUrl(""));
    return () => {
      live = false;
    };
  }, [seen, path, ver]);
  return <div ref={ref} className="img-thumb">{url ? <img src={url} alt="" /> : url === "" ? <span className="muted small">?</span> : null}</div>;
}

export default function Images({ active, epoch }: { active: boolean; epoch: number }) {
  const [tab, setTab] = useState<TabId>("icons");
  const [list, setList] = useState<ImageEntry[] | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [big, setBig] = useState<TexturePreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [ver, setVer] = useState(0);
  const [limit, setLimit] = useState(240);
  const [dropOn, setDropOn] = useState<string | null>(null);
  const names = useHeroNames();
  const t = TABS.find((x) => x.id === tab)!;

  const load = () =>
    invoke<ImageEntry[]>("image_list", { prefix: t.prefix })
      .then((l) => {
        setList(l);
        setErr("");
      })
      .catch((e) => setErr(String(e)));
  useEffect(() => {
    if (!active) return;
    setList(null);
    setLimit(240);
    void load();
  }, [active, epoch, tab]);
  useExternalEdits(() => {
    void load();
    setVer((v) => v + 1);
  });

  useEffect(() => {
    setBig(null);
    if (!sel) return;
    let live = true;
    invoke<TexturePreview>("preview_texture", { path: sel, maxDim: 512 })
      .then((p) => live && setBig(p))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [sel, ver]);

  const shown = useMemo(() => {
    if (!list) return [];
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return list.filter((e) => {
      const hero = heroOf(e.path);
      const hay = (e.path + " " + (hero ? heroLabel(hero, names) : "")).toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [list, q, names]);

  async function replace(path: string, file?: string) {
    const img =
      file ??
      (await open({ multiple: false, title: "New image (it is resized to the original's size)", filters: [{ name: "Image", extensions: ["png", "jpg", "jpeg", "webp", "bmp", "tga"] }] }));
    if (typeof img !== "string") return;
    setBusy(true);
    setNote(null);
    try {
      const r = await invoke<{ width: number; height: number; png_width: number; png_height: number; png_alpha: boolean }>("texture_image", { path, pngPath: img });
      setNote({
        ok: true,
        text:
          `Replaced ${base(path)}` +
          (r.png_width !== r.width || r.png_height !== r.height ? `, resized from ${r.png_width}×${r.png_height} to ${r.width}×${r.height} to match the original.` : ` (${r.width}×${r.height}).`),
      });
      setVer((v) => v + 1);
      void load();
    } catch (e) {
      setNote({ ok: false, text: String(e) });
    } finally {
      setBusy(false);
    }
  }
  async function undo(path: string) {
    await invoke("texture_revert", { paths: [path] }).catch(() => {});
    setVer((v) => v + 1);
    void load();
  }

  // Image files dropped on a tile replace that image.
  const onDrop = async (e: React.DragEvent, path: string) => {
    e.preventDefault();
    setDropOn(null);
    const f = e.dataTransfer.files?.[0];
    if (!f) return;
    const ext = (/\.([a-z0-9]{1,5})$/i.exec(f.name)?.[1] ?? "png").toLowerCase();
    try {
      const staged = await invoke<string>("voice_stage_file", await f.arrayBuffer(), { headers: { "x-ext": ext } });
      setSel(path);
      await replace(path, staged);
    } catch (err) {
      setNote({ ok: false, text: String(err) });
    }
  };

  const selEntry = list?.find((e) => e.path === sel) ?? null;
  const edits = list?.filter((e) => e.edited).length ?? 0;

  return (
    <div className="img-page">
      <div className="img-main">
        <div className="img-top">
          <div className="seg">
            {TABS.map((x) => (
              <button key={x.id} className={x.id === tab ? "on" : ""} onClick={() => setTab(x.id)} title={x.hint}>
                {x.label}
              </button>
            ))}
          </div>
          <label className="img-search">
            <Search size={14} />
            <input placeholder={tab === "icons" ? "Search… (hero name works: holliday)" : "Search…"} value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <span className="muted small">
            {list ? `${shown.length.toLocaleString()} images` : "Loading…"}
            {edits ? ` · ${edits} changed` : ""}
          </span>
        </div>
        <p className="muted small img-hint">{t.hint}. Click one to change it, or drop an image file on it. Your image is resized to the original's size.</p>
        {err && <p className="status small">{err}</p>}
        <div className="img-grid">
          {shown.slice(0, limit).map((e) => {
            const hero = tab === "icons" ? heroOf(e.path) : null;
            const kind = tab === "icons" ? kindOf(e.path) : null;
            return (
              <div
                key={e.path}
                className={"img-tile" + (sel === e.path ? " sel" : "") + (e.edited ? " edited" : "") + (dropOn === e.path ? " drop" : "")}
                onClick={() => setSel(e.path)}
                onDragOver={(ev) => {
                  if ([...ev.dataTransfer.types].includes("Files")) {
                    ev.preventDefault();
                    setDropOn(e.path);
                  }
                }}
                onDragLeave={() => setDropOn((d) => (d === e.path ? null : d))}
                onDrop={(ev) => onDrop(ev, e.path)}
                title={e.path}
              >
                <Thumb path={e.path} ver={ver} />
                <div className="img-name">{hero ? heroLabel(hero, names) : base(e.path)}</div>
                {kind && <div className="img-kind muted">{kind}</div>}
                {e.edited && <span className="tbadge ft-purple img-badge">changed</span>}
              </div>
            );
          })}
        </div>
        {shown.length > limit && (
          <button className="ghost" onClick={() => setLimit((l) => l + 240)}>
            Show more ({shown.length - limit} left)
          </button>
        )}
      </div>
      <aside className="img-side">
        {selEntry ? (
          <>
            <div className="img-big">{big ? <img src={big.data_url} alt="" /> : <span className="muted small">Loading…</span>}</div>
            <div className="fd-name" title={selEntry.path}>
              {tab === "icons" && heroOf(selEntry.path) ? `${heroLabel(heroOf(selEntry.path), names)} · ${kindOf(selEntry.path) ?? ""}` : base(selEntry.path)}
            </div>
            <div className="muted small mono">{selEntry.path}</div>
            {big && (
              <div className="muted small">
                Size {big.source_width}×{big.source_height} · {selEntry.origin === "mod" ? "in your mod" : "from the game"}
              </div>
            )}
            <div className="alpha-actions">
              <button className="primary" disabled={busy} onClick={() => replace(selEntry.path)}>
                <ImageUp size={14} /> {busy ? "Rebuilding…" : selEntry.edited ? "Use another image…" : "Replace image…"}
              </button>
              {selEntry.edited && !busy && (
                <button className="ghost" onClick={() => undo(selEntry.path)}>
                  <Undo2 size={14} /> Undo
                </button>
              )}
            </div>
            <p className="muted small">Any size works: it is resized to {big ? `${big.source_width}×${big.source_height}` : "the original's size"}. Transparent PNGs keep their transparency.</p>
          </>
        ) : (
          <p className="muted small">Pick an image on the left.</p>
        )}
        {note && <p className={"small " + (note.ok ? "" : "status")}>{note.text}</p>}
        {edits > 0 && (
          <div className="fd-test">
            <div className="sec-title">Try it in game</div>
            <GameTest refresh={ver} bare />
          </div>
        )}
      </aside>
    </div>
  );
}
