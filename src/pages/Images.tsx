import { useEffect, useMemo, useRef, useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { Copy, Download, Image as ImageIcon, ImageUp, PackagePlus, Palette, Search, SquareCheck, Undo2, X } from "lucide-react";
import { invoke, invokeGroup, useExternalEdits } from "../lib/edits";
import { filesToVpk, safeName } from "../lib/extract";
import { toast } from "../lib/toast";
import { heroCode, heroLabel, useHeroNames } from "../lib/heroes";
import { openMenu, type MenuItem } from "../components/ContextMenu";
import HeroFace from "../components/HeroFace";
import GameTest from "../components/GameTest";
import Thumb, { clearThumbs } from "../components/Thumb";

type ImageEntry = { path: string; size: number; origin: string; edited: boolean };
type TexturePreview = { width: number; height: number; source_width: number; source_height: number; data_url: string };
type Replaced = { width: number; height: number; png_width: number; png_height: number };

const ROOT = "panorama/images/";
// Which images each tab shows: folders under panorama/images/ ("-" leaves one out).
const TABS = [
  { id: "icons", label: "Heroes", in: ["heroes/"], hint: "Portraits, cards, minimap faces, backgrounds and guns of every hero" },
  { id: "abilities", label: "Abilities", in: ["hud/abilities/"], hint: "Ability icons, by hero" },
  { id: "items", label: "Shop items", in: ["items/", "upgrades/"], hint: "Item icons: weapon, vitality and spirit" },
  { id: "hud", label: "HUD", in: ["hud/", "-hud/abilities/", "textures/", "masks/", "chat_wheel/"], hint: "Crosshairs, health bars, ability frames, the top bar and everything else on screen in a match" },
  { id: "map", label: "Minimap", in: ["minimap/", "npcs/", "overviews/"], hint: "The minimap, its markers and the creatures on it" },
  { id: "menu", label: "Menus", in: ["main_menu/", "shop/", "tooltips/", "match_intro/", "post_game/", "global/", "buttons/", "control_icons/", "icons/", "hideout/"], hint: "Main menu, shop, tooltips and the screens before and after a match" },
  { id: "ranks", label: "Ranks", in: ["ranked/", "hero_badges/"], hint: "Rank medals and hero badges" },
  { id: "all", label: "Everything", in: [""], hint: "Every UI image in the game" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const base = (p: string) => p.slice(p.lastIndexOf("/") + 1).replace(/\.vtex_c$/, "");
const tidy = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const nice = (p: string) => tidy(base(p).replace(/_(psd|png|tga)(_[0-9a-f]{8})?$/, ""));
/** Hero images are named <hero>_<kind>_psd. */
const HERO = /^([a-z0-9]+?)_(card_critical|card_gloat|card|mm|sm|vertical|bg|gun)(?:_|$)/;
const KIND: Record<string, string> = { card: "Card", card_critical: "Card, low health", card_gloat: "Card, gloating", mm: "Minimap", sm: "Small portrait", vertical: "Tall portrait", bg: "Background", gun: "Gun" };
const heroImg = (p: string) => (p.startsWith(ROOT + "heroes/") ? HERO.exec(base(p)) : null);
const FOLDER: Record<string, string> = {
  "hud/core": "Ability frames and core",
  "hud/healthbar": "Health bar",
  "hud/crosshair": "Crosshairs",
  "hud/top_bar": "Top bar",
  "hud/world_space": "Over heads",
  "hud/modifiers": "Buffs and debuffs",
  "hud/hero_specific": "Only for one hero",
  hud: "General",
  textures: "Textures",
  masks: "Masks",
  "items/weapon": "Weapon items",
  "items/vitality": "Vitality items",
  "items/spirit": "Spirit items",
  "items/brawl": "Street brawl items",
  "items/seasonal": "Seasonal items",
  upgrades: "Stat icons",
  "upgrades/mods_armor": "Vitality (older icons)",
  "upgrades/mods_tech": "Spirit (older icons)",
  "upgrades/mods_utility": "Utility (older icons)",
  "upgrades/mods_weapon": "Weapon (older icons)",
};

const ORDER = Object.keys(FOLDER);
const rank = (g: { id: string }) => (ORDER.includes(g.id) ? ORDER.indexOf(g.id) : 99);
type Group = { id: string; hero?: string; name?: string };
/** Where an image belongs on a tab: a hero, or a folder. */
function groupOf(p: string, tab: TabId, names: Record<string, string>): Group {
  const rel = p.slice(ROOT.length);
  const hm = heroImg(p);
  const hero = (x: string) => ({ id: heroCode(x, names), hero: heroCode(x, names) });
  if (tab === "icons" && hm) return hero(hm[1]);
  const ab = /^hud\/abilities\/([^/]+)\//.exec(rel);
  if (ab) return hero(ab[1]);
  const dir = rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "";
  return { id: dir, name: FOLDER[dir] ?? (dir ? dir.split("/").map(tidy).join(" / ") : "Other") };
}

type Adj = { hue: number; sat: number; light: number; tint: string | null };
const NO_ADJ: Adj = { hue: 0, sat: 100, light: 100, tint: null };
const TINTS = ["#ff4d4d", "#ff9d3c", "#ffd84d", "#5ee07a", "#4dc9ff", "#6f7bff", "#b36bff", "#ff6bd0"];
const isAdj = (a: Adj) => a.hue !== 0 || a.sat !== 100 || a.light !== 100 || !!a.tint;

/** The image with its colors changed, transparency kept. */
async function adjusted(url: string, a: Adj): Promise<HTMLCanvasElement> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const g = c.getContext("2d")!;
  g.filter = `${a.tint ? "grayscale(1) " : ""}hue-rotate(${a.hue}deg) saturate(${a.sat}%) brightness(${a.light}%)`;
  g.drawImage(img, 0, 0);
  g.filter = "none";
  if (a.tint) {
    g.globalCompositeOperation = "multiply";
    g.fillStyle = a.tint;
    g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = "destination-in";
    g.drawImage(img, 0, 0);
  }
  return c;
}

export default function Images({ active, epoch }: { active: boolean; epoch: number }) {
  const [tab, setTab] = useState<TabId>("icons");
  const [list, setList] = useState<ImageEntry[] | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [group, setGroup] = useState<string | null>(null);
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [tile, setTile] = useState(() => Number(localStorage.getItem("df.images.tile")) || 116);
  const [sel, setSel] = useState<string[]>([]); // the last one is the one shown big
  const [big, setBig] = useState<TexturePreview | null>(null);
  const [orig, setOrig] = useState<string | null>(null);
  const [before, setBefore] = useState(false);
  const [adj, setAdj] = useState<Adj>(NO_ADJ);
  const [shot, setShot] = useState<string | null>(null); // the big image with `adj` on it
  const [busy, setBusy] = useState<string | null>(null);
  const [ver, setVer] = useState(0);
  const [limit, setLimit] = useState(300);
  const [dropOn, setDropOn] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const anchor = useRef<string | null>(null);
  const names = useHeroNames();
  const t = TABS.find((x) => x.id === tab)!;

  const load = () =>
    invoke<ImageEntry[]>("image_list", { prefix: ROOT })
      .then((l) => {
        setList(l);
        setErr("");
      })
      .catch((e) => setErr(String(e)));
  const fresh = () => {
    clearThumbs("img:");
    setVer((v) => v + 1);
    void load();
  };
  const seen = useRef<number | null>(null);
  useEffect(() => {
    if (!active || seen.current === epoch) return;
    seen.current = epoch;
    setList(null);
    setSel([]);
    fresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, epoch]);
  useExternalEdits(() => {
    if (active) fresh();
    else seen.current = null;
  });
  useEffect(() => {
    setLimit(300);
    scroller.current?.scrollTo(0, 0);
  }, [tab, group, q, onlyChanged]);

  const main = sel[sel.length - 1] ?? null;
  useEffect(() => {
    setBig(null);
    setOrig(null);
    setBefore(false);
    if (!main) return;
    let live = true;
    invoke<TexturePreview>("preview_texture", { path: main, maxDim: 512 })
      .then((p) => live && setBig(p))
      .catch((e) => live && toast(`Can't show it: ${e}`));
    invoke<string>("image_png", { path: main, original: true, max: 512 })
      .then((u) => live && setOrig(u))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [main, ver]);
  useEffect(() => {
    setShot(null);
    if (!big || !isAdj(adj)) return;
    let live = true;
    const h = setTimeout(
      () =>
        adjusted(big.data_url, adj).then(
          (c) => live && setShot(c.toDataURL()),
          () => {},
        ),
      30,
    );
    return () => {
      live = false;
      clearTimeout(h);
    };
  }, [big, adj]);

  const inTab = useMemo(() => {
    const yes = t.in.filter((x) => !x.startsWith("-")).map((x) => ROOT + x);
    const no = t.in.filter((x) => x.startsWith("-")).map((x) => ROOT + x.slice(1));
    return (list ?? []).filter((e) => yes.some((p) => e.path.startsWith(p)) && !no.some((p) => e.path.startsWith(p)));
  }, [list, t]);
  const label = (g: Group) => (g.hero ? (names[g.hero] ?? tidy(g.hero)) : g.name!);
  const found = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return inTab.filter((e) => {
      if (onlyChanged && !e.edited) return false;
      const g = groupOf(e.path, tab, names);
      const hay = `${e.path} ${nice(e.path)} ${g.hero ? heroLabel(g.hero, names) : g.name}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [inTab, q, names, onlyChanged, tab]);
  const groups = useMemo(() => {
    const m = new Map<string, Group & { list: ImageEntry[] }>();
    for (const e of found) {
      const g = groupOf(e.path, tab, names);
      if (!m.has(g.id)) m.set(g.id, { ...g, list: [] });
      m.get(g.id)!.list.push(e);
    }
    return [...m.values()].sort((a, b) => Number(!a.hero) - Number(!b.hero) || rank(a) - rank(b) || label(a).localeCompare(label(b)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found, tab, names]);
  const shownGroups = group && groups.some((g) => g.id === group) ? groups.filter((g) => g.id === group) : groups;
  const flat = shownGroups.flatMap((g) => g.list);
  const edited = useMemo(() => new Set((list ?? []).filter((e) => e.edited).map((e) => e.path)), [list]);
  const selSet = new Set(sel);
  const entry = list?.find((e) => e.path === main) ?? null;

  const pick = (e: React.MouseEvent, path: string) => {
    if (e.shiftKey && anchor.current) {
      const a = flat.findIndex((x) => x.path === anchor.current);
      const b = flat.findIndex((x) => x.path === path);
      if (a >= 0 && b >= 0) {
        const run = flat.slice(Math.min(a, b), Math.max(a, b) + 1).map((x) => x.path);
        return setSel([...run.filter((p) => p !== path), path]);
      }
    }
    anchor.current = path;
    if (e.ctrlKey || e.metaKey) setSel((s) => (s.includes(path) ? s.filter((x) => x !== path) : [...s, path]));
    else setSel([path]);
  };

  const stage = (data: ArrayBuffer, ext: string) => invoke<string>("voice_stage_file", data, { headers: { "x-ext": ext } });

  async function replace(paths: string[], file?: string) {
    const img =
      file ?? (await open({ multiple: false, title: "New image (it is resized to fit)", filters: [{ name: "Image", extensions: ["png", "jpg", "jpeg", "webp", "bmp", "tga"] }] }));
    if (typeof img !== "string") return;
    setBusy("Rebuilding…");
    try {
      const out: Replaced[] = [];
      await invokeGroup("replace image", async (call) => {
        for (const path of paths) out.push(await call<Replaced>("texture_image", { path, pngPath: img }));
      });
      const x = out[0];
      const resized = x.png_width !== x.width || x.png_height !== x.height;
      toast(paths.length > 1 ? `Replaced ${paths.length} images.` : `Replaced ${nice(paths[0])}${resized ? `, resized from ${x.png_width}×${x.png_height} to ${x.width}×${x.height}` : ""}.`);
    } catch (e) {
      toast(`Could not replace it: ${e}`);
    } finally {
      setBusy(null);
      fresh();
    }
  }
  /** Put the new colors on every picked image. */
  async function applyColors() {
    const paths = [...sel];
    let done = 0;
    try {
      await invokeGroup("recolor images", async (call) => {
        for (const path of paths) {
          setBusy(`Recoloring ${done + 1} of ${paths.length}…`);
          const c = await adjusted(await call<string>("image_png", { path, original: false }), adj);
          const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/png"));
          const file = await stage(await blob!.arrayBuffer(), "png");
          await call("texture_image", { path, pngPath: file });
          done++;
        }
      });
      toast(`Recolored ${done} image${done === 1 ? "" : "s"}.`);
      setAdj(NO_ADJ);
    } catch (e) {
      toast(`${done ? `Recolored ${done}, then stopped` : "Could not recolor"}: ${e}`);
    } finally {
      setBusy(null);
      fresh();
    }
  }
  async function revert(paths: string[]) {
    await invoke("texture_revert", { paths }).catch((e) => toast(String(e)));
    fresh();
  }
  async function savePng(paths: string[]) {
    try {
      if (paths.length === 1) {
        const out = await save({
          title: "Save the image",
          defaultPath: safeName(base(paths[0]).replace(/_(psd|png|tga)$/, "")) + ".png",
          filters: [{ name: "PNG", extensions: ["png"] }],
        });
        if (!out) return;
        await invoke("image_save", { path: paths[0], out });
        toast(`Saved ${out}`);
      } else {
        const dir = await open({ directory: true, title: `Where to save ${paths.length} images` });
        if (typeof dir !== "string") return;
        toast(`Saved ${await invoke<number>("images_save", { paths, dir })} images in ${dir}`);
      }
    } catch (e) {
      toast(`Could not save: ${e}`);
    }
  }
  const menu = (e: React.MouseEvent, path: string) => {
    const many = selSet.has(path) && sel.length > 1;
    const paths = many ? sel : [path];
    if (!many) setSel([path]);
    const edits = paths.filter((p) => edited.has(p));
    const items: MenuItem[] = [
      { title: many ? `${paths.length} images` : nice(path) },
      { label: "Replace…", icon: ImageUp, run: () => void replace(paths) },
      { label: "Back to the original", icon: Undo2, off: !edits.length, run: () => void revert(edits) },
      "line",
      { label: many ? "Save as PNG files…" : "Save as PNG…", icon: Download, run: () => void savePng(paths) },
      { label: "Extract to VPK…", icon: PackagePlus, run: () => void filesToVpk(many ? "images" : base(path), { paths }) },
      { label: "Pick the whole group", icon: SquareCheck, run: () => setSel(groups.find((g) => g.list.some((x) => x.path === path))?.list.map((x) => x.path) ?? []) },
      { label: "Copy path", icon: Copy, run: () => void navigator.clipboard?.writeText(paths.join("\n")).then(() => toast("Copied")) },
    ];
    openMenu(e, items);
  };

  // Image files dropped on a tile replace that image (or every picked one).
  const onDrop = async (e: React.DragEvent, path: string) => {
    e.preventDefault();
    setDropOn(null);
    const f = e.dataTransfer.files?.[0];
    if (!f) return;
    const ext = (/\.([a-z0-9]{1,5})$/i.exec(f.name)?.[1] ?? "png").toLowerCase();
    try {
      const many = selSet.has(path) && sel.length > 1;
      const file = await stage(await f.arrayBuffer(), ext);
      if (!many) setSel([path]);
      await replace(many ? sel : [path], file);
    } catch (er) {
      toast(`Could not use that file: ${er}`);
    }
  };
  const dropProps = (path: string, key = path) => ({
    onDragOver: (ev: React.DragEvent) => {
      if ([...ev.dataTransfer.types].includes("Files")) {
        ev.preventDefault();
        setDropOn(key);
      }
    },
    onDragLeave: () => setDropOn((d) => (d === key ? null : d)),
    onDrop: (ev: React.DragEvent) => void onDrop(ev, path),
  });

  const mainHero = main && tab === "icons" ? heroImg(main) : null;
  let left = limit;
  return (
    <div className="img-page ui-page">
      <nav className="ui-tabs">
        {TABS.map((x) => (
          <button
            key={x.id}
            className={x.id === tab ? "on" : ""}
            onClick={() => {
              setTab(x.id);
              setGroup(null);
            }}
            title={x.hint}
          >
            {x.label}
          </button>
        ))}
      </nav>
      <div className="ui-cols">
        {groups.length > 1 && (
          <aside className="ui-groups">
            <button className={"ui-group" + (group ? "" : " on")} onClick={() => setGroup(null)}>
              <ImageIcon size={16} /> <span>All</span> <i>{found.length.toLocaleString()}</i>
            </button>
            {groups.map((g) => (
              <button key={g.id} className={"ui-group" + (group === g.id ? " on" : "")} onClick={() => setGroup(group === g.id ? null : g.id)} title={g.id}>
                {g.hero && <HeroFace hero={g.hero} size={24} />}
                <span>{label(g)}</span>
                {g.list.some((x) => x.edited) && <b className="ui-dot" />}
                <i>{g.list.length}</i>
              </button>
            ))}
          </aside>
        )}
        <div className="ui-mid">
          <div className="ui-bar">
            <label className="img-search">
              <Search size={14} />
              <input placeholder={tab === "icons" || tab === "abilities" ? "Search a hero or image" : "Search"} value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
            <span className="muted small">{list ? `${flat.length.toLocaleString()} images` : "Loading…"}</span>
            {edited.size > 0 && (
              <button className={"chip" + (onlyChanged ? " on" : "")} onClick={() => setOnlyChanged(!onlyChanged)}>
                {edited.size} changed
              </button>
            )}
            <input
              className="ui-size"
              type="range"
              min={72}
              max={240}
              step={4}
              value={tile}
              title="Size"
              onChange={(e) => {
                setTile(+e.target.value);
                localStorage.setItem("df.images.tile", e.target.value);
              }}
            />
          </div>
          <div className="ui-grid-wrap" ref={scroller} style={{ "--tile": `${tile}px` } as React.CSSProperties}>
            {err && <p className="status small">{err}</p>}
            {list && !found.length && <p className="muted vo-msg">{onlyChanged ? "Nothing changed here." : "Nothing found."}</p>}
            {shownGroups.map((g) => {
              if (left <= 0) return null;
              const part = g.list.slice(0, left);
              left -= part.length;
              return (
                <section key={g.id}>
                  <h3 className="ui-head">
                    {g.hero && <HeroFace hero={g.hero} size={28} />}
                    {label(g)} <span className="muted">{g.list.length}</span>
                    <button className="ghost" onClick={() => setSel(g.list.map((x) => x.path))}>
                      Pick all
                    </button>
                  </h3>
                  <div className="img-grid">
                    {part.map((e) => {
                      const hm = heroImg(e.path);
                      return (
                        <div
                          key={e.path}
                          className={"img-tile" + (selSet.has(e.path) ? " sel" : "") + (e.edited ? " edited" : "") + (dropOn === e.path ? " drop" : "")}
                          onClick={(ev) => pick(ev, e.path)}
                          onDoubleClick={() => void replace([e.path])}
                          onContextMenu={(ev) => menu(ev, e.path)}
                          {...dropProps(e.path)}
                          title={e.path}
                        >
                          <Thumb
                            id={`img:${ver}:${e.path}`}
                            className="img-thumb"
                            load={() => invoke<TexturePreview>("preview_texture", { path: e.path, maxDim: 192 }).then((p) => p.data_url)}
                            fallback={<ImageIcon size={20} />}
                          />
                          <div className="img-name">{hm && tab === "icons" ? (KIND[hm[2]] ?? nice(e.path)) : nice(e.path)}</div>
                          {e.edited && <span className="tbadge ft-purple img-badge">changed</span>}
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
            {flat.length > limit && (
              <button className="ghost" onClick={() => setLimit((l) => l + 300)}>
                Show more ({(flat.length - limit).toLocaleString()} left)
              </button>
            )}
          </div>
        </div>
        <aside className="img-side">
          {entry && main ? (
            <>
              <div className={"img-big" + (dropOn === "big" ? " drop" : "")} {...dropProps(main, "big")}>
                {big ? <img src={before ? (orig ?? big.data_url) : (shot ?? big.data_url)} alt="" /> : <span className="muted small">Loading…</span>}
                {orig && (entry.edited || shot) && (
                  <span className="seg img-ba">
                    <button className={before ? "on" : ""} onClick={() => setBefore(true)}>
                      Before
                    </button>
                    <button className={before ? "" : "on"} onClick={() => setBefore(false)}>
                      After
                    </button>
                  </span>
                )}
              </div>
              <div className="fd-name" title={entry.path}>
                {sel.length > 1 ? `${sel.length} images picked` : mainHero ? `${heroLabel(heroCode(mainHero[1], names), names)}: ${KIND[mainHero[2]]}` : nice(main)}
              </div>
              {big && sel.length === 1 && (
                <div className="muted small">
                  {big.source_width}×{big.source_height}, {entry.origin === "mod" ? "in your mod" : "from the game"}
                </div>
              )}
              <div className="ui-acts">
                <button className="primary" disabled={!!busy} onClick={() => void replace(sel)}>
                  <ImageUp size={14} /> {busy ?? "Replace…"}
                </button>
                <button disabled={!!busy} onClick={() => void savePng(sel)} title="Save as PNG, to draw on it in another program">
                  <Download size={14} /> PNG
                </button>
                <button disabled={!!busy} onClick={() => void filesToVpk(sel.length > 1 ? "images" : base(main), { paths: sel })} title="Put it in a VPK of its own">
                  <PackagePlus size={14} /> VPK
                </button>
              </div>
              <div className="ui-color">
                <div className="sec-title">
                  <Palette size={13} /> Change its color
                </div>
                <div className="ui-tints">
                  <button className={"ui-tint none" + (adj.tint ? "" : " on")} title="Keep its own color" onClick={() => setAdj({ ...adj, tint: null })}>
                    <X size={12} />
                  </button>
                  {TINTS.map((c) => (
                    <button key={c} className={"ui-tint" + (adj.tint === c ? " on" : "")} style={{ background: c }} title={c} onClick={() => setAdj({ ...adj, tint: c })} />
                  ))}
                  <label className={"ui-tint any" + (adj.tint && !TINTS.includes(adj.tint) ? " on" : "")} title="Any color">
                    <input type="color" value={adj.tint ?? "#b36bff"} onChange={(e) => setAdj({ ...adj, tint: e.target.value })} />
                  </label>
                </div>
                {(
                  [
                    ["hue", "Hue", -180, 180, 0, "°"],
                    ["sat", "Saturation", 0, 250, 100, "%"],
                    ["light", "Brightness", 20, 220, 100, "%"],
                  ] as const
                ).map(([k, name, min, max, home, unit]) => (
                  <label key={k} className="ui-slide" title="Double click to reset" onDoubleClick={() => setAdj({ ...adj, [k]: home })}>
                    <span>{name}</span>
                    <input type="range" min={min} max={max} value={adj[k]} onChange={(e) => setAdj({ ...adj, [k]: +e.target.value })} />
                    <em>
                      {adj[k]}
                      {unit}
                    </em>
                  </label>
                ))}
                <div className="ui-acts">
                  <button className={isAdj(adj) ? "primary" : ""} disabled={!isAdj(adj) || !!busy} onClick={() => void applyColors()}>
                    {sel.length > 1 ? `Recolor ${sel.length} images` : "Recolor"}
                  </button>
                  <button className="ghost" disabled={!isAdj(adj)} onClick={() => setAdj(NO_ADJ)}>
                    Reset
                  </button>
                </div>
              </div>
              {sel.some((p) => edited.has(p)) && (
                <button className="ghost" disabled={!!busy} onClick={() => void revert(sel.filter((p) => edited.has(p)))}>
                  <Undo2 size={14} /> Back to the original
                </button>
              )}
              <p className="muted small">Pictures of any size fit, and transparency is kept. Ctrl+click or Shift+click picks several.</p>
            </>
          ) : (
            <div className="ui-none">
              <ImageUp size={28} />
              <p>{t.hint}.</p>
              <p className="muted small">Click an image to change it, or drop a picture on it.</p>
            </div>
          )}
          {edited.size > 0 && (
            <div className="fd-test">
              <div className="sec-title">Try it in game</div>
              <GameTest refresh={ver} bare />
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
