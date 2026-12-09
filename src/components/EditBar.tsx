import { useEffect, useState } from "react";
import { RotateCcw, Save, Undo2 } from "lucide-react";
import { restoreEdits, saveEdits, undoLast, useEditState } from "../lib/edits";

/**
 * Pending changes of the opened mod: Save (Ctrl+S) and Undo (Ctrl+Z), and Restore when a save
 * exists for this mod. Nothing goes into a pak until it is saved.
 */
export default function EditBar({ epoch, opened }: { epoch: number; opened: boolean }) {
  const st = useEditState(epoch);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const say = (t: string) => {
    setToast(t);
    window.setTimeout(() => setToast((cur) => (cur === t ? null : cur)), 2600);
  };
  const save = async () => {
    setBusy(true);
    try {
      await saveEdits();
      say("Changes saved");
    } catch (e) {
      say(String(e));
    } finally {
      setBusy(false);
    }
  };
  const undo = async () => {
    try {
      const l = await undoLast();
      say(l ? `Undid: ${l}` : "Nothing to undo");
    } catch (e) {
      say(String(e));
    }
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || !opened) return;
      const t = e.target as HTMLElement | null;
      const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey && !typing) {
        e.preventDefault();
        void undo();
      } else if (k === "s") {
        e.preventDefault();
        void save();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  if (!opened || !st) return toast ? <div className="edit-toast">{toast}</div> : null;
  const restoreOffer = st.saved && st.edits === 0 && !st.dirty;
  if (!st.edits && !st.dirty && !restoreOffer) return toast ? <div className="edit-toast">{toast}</div> : null;
  return (
    <>
      <div className={"edit-bar" + (st.dirty ? " dirty" : "")}>
        {restoreOffer ? (
          <>
            <span>You saved changes for this mod before.</span>
            <button className="small-btn primary" disabled={busy} onClick={() => restoreEdits().then(() => say("Saved changes restored")).catch((e) => say(String(e)))}>
              <RotateCcw size={13} /> Restore
            </button>
          </>
        ) : (
          <>
            <span className="edit-dot" />
            <span>
              {st.edits} change{st.edits === 1 ? "" : "s"}
              {st.dirty ? " · not saved" : " · saved"}
            </span>
            <button className="small-btn ghost" disabled={!st.undo} title={st.undo ? `Undo ${st.undo} (Ctrl+Z)` : "Nothing to undo"} onClick={undo}>
              <Undo2 size={13} /> Undo
            </button>
            <button className={"small-btn" + (st.dirty ? " primary" : " ghost")} disabled={busy || !st.dirty} title="Save your changes (Ctrl+S). Needed before installing into the game." onClick={save}>
              <Save size={13} /> {st.dirty ? "Save" : "Saved"}
            </button>
          </>
        )}
      </div>
      {toast && <div className="edit-toast">{toast}</div>}
    </>
  );
}
