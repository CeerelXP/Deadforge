// Edits, undo and save.
//
// Pages import `invoke` from here instead of "@tauri-apps/api/core". Commands that change the
// mod's edits first ask the backend to remember the edits as they are (one undo step), and
// tell the rest of the app that something changed.
import { invoke as coreInvoke, type InvokeArgs, type InvokeOptions } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";

const EDIT_LABELS: Record<string, string> = {
  voice_replace: "replace voiceline",
  voice_revert: "undo voiceline",
  voice_mute_clips: "mute voicelines",
  voice_mute_matching: "mute voicelines",
  voice_revert_matching: "reset voicelines",
  voice_replace_spread: "replace voicelines",
  vfx_apply: "recolor",
  vfx_revert: "undo recolor",
  vfx_hide: "hide effect",
  texture_alpha: "add transparency",
  texture_image: "replace image",
  texture_revert: "undo texture",
  anim_swap: "swap animation",
  anim_revert: "undo animations",
  anim_soften: "soften neck",
  anim_loop: "change looping",
  model_replace: "replace model",
  model_revert: "undo model",
};

export type EditState = { edits: number; dirty: boolean; undo: string | null; saved: boolean };

/** The app's edits changed (an edit, undo, save, restore). `external` = not by the page itself. */
export function notifyEdits(external = false) {
  window.dispatchEvent(new CustomEvent("df-edits", { detail: { external } }));
}

export async function invoke<T>(cmd: string, args?: InvokeArgs, options?: InvokeOptions): Promise<T> {
  const label = EDIT_LABELS[cmd];
  if (cmd === "pack_vpk" || cmd === "test_in_game") {
    const s = await coreInvoke<EditState>("edit_state").catch(() => null);
    if (s?.dirty) throw "Save your changes first (the Save button at the top, or Ctrl+S).";
  }
  if (!label) return coreInvoke<T>(cmd, args, options);
  await coreInvoke("undo_checkpoint", { label }).catch(() => {});
  try {
    const r = await coreInvoke<T>(cmd, args, options);
    notifyEdits();
    return r;
  } catch (e) {
    await coreInvoke("undo_discard").catch(() => {});
    throw e;
  }
}

export async function undoLast(): Promise<string | null> {
  const r = await coreInvoke<string | null>("undo");
  if (r) notifyEdits(true);
  return r;
}

export async function saveEdits(): Promise<EditState> {
  const r = await coreInvoke<EditState>("edits_save");
  notifyEdits();
  return r;
}

export async function restoreEdits(): Promise<EditState> {
  const r = await coreInvoke<EditState>("edits_load");
  notifyEdits(true);
  return r;
}

/** Run `f` when an undo or a restore changed the edits behind the page's back. */
export function useExternalEdits(f: () => void) {
  useEffect(() => {
    const h = (e: Event) => {
      if ((e as CustomEvent).detail?.external) f();
    };
    window.addEventListener("df-edits", h);
    return () => window.removeEventListener("df-edits", h);
  });
}

/** Edit count, unsaved flag and undo label, kept current. `epoch` = the opened VPK changed. */
export function useEditState(epoch = 0): EditState | null {
  const [s, setS] = useState<EditState | null>(null);
  useEffect(() => {
    let live = true;
    const load = () =>
      coreInvoke<EditState>("edit_state")
        .then((x) => live && setS(x))
        .catch(() => {});
    void load();
    window.addEventListener("df-edits", load);
    return () => {
      live = false;
      window.removeEventListener("df-edits", load);
    };
  }, [epoch]);
  return s;
}
