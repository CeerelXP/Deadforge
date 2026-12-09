import { invoke } from "@tauri-apps/api/core";
import { Heart } from "lucide-react";

/** Always in the bottom right corner: the author's Ko-fi. */
export default function KofiButton() {
  return (
    <button className="kofi-btn" onClick={() => invoke("open_kofi").catch(() => {})} title="ko-fi.com/ceerel: Deadforge is made by ceerel">
      <Heart size={14} className="kofi-heart" /> Help pay for my guitar
    </button>
  );
}
