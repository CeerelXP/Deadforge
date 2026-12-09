import { invoke } from "@tauri-apps/api/core";
import type { ClipInfo, TexturePreview } from "../types";

/**
 * One clip of the open model. The backend replies with
 * `u32 LE json_len`, the clip's info as JSON, then a skeleton-only .glb.
 */
export async function fetchClip(index: number): Promise<{ info: ClipInfo; glb: ArrayBuffer }> {
  const buf = await invoke<ArrayBuffer>("model_clip_glb", { index });
  const jsonLen = new DataView(buf).getUint32(0, true);
  const info = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, jsonLen))) as ClipInfo;
  return { info, glb: buf.slice(4 + jsonLen) };
}

// Texture previews are decoded in Rust; keep results so re-opening a panel is instant.
const textureCache = new Map<string, Promise<TexturePreview>>();

export function loadTexture(file: string, maxDim: number): Promise<TexturePreview> {
  const key = `${maxDim}:${file}`;
  let p = textureCache.get(key);
  if (!p) {
    p = invoke<TexturePreview>("preview_texture", { path: file, maxDim });
    p.catch(() => textureCache.delete(key)); // let a failed one be retried
    textureCache.set(key, p);
  }
  return p;
}

export function clearTextureCache() {
  textureCache.clear();
}
