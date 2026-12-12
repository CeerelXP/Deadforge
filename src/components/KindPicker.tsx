import { KIND_CATS, KINDS, type KindPreset } from "./physPresets";

/** Ready-made physics, by kind of part. */
export default function KindPicker({ on, suggested, onPick, disabled }: { on: string | null; suggested: string | null; onPick: (p: KindPreset) => void; disabled?: boolean }) {
  return (
    <div className="kinds">
      {KIND_CATS.map((c) => (
        <div key={c} className="kinds-row">
          <span className="muted small">{c}</span>
          <div className="phys-presets">
            {KINDS.filter((p) => p.cat === c).map((p) => (
              <button
                key={p.id}
                disabled={disabled}
                className={"ghost small" + (on === p.id ? " on" : suggested === p.id ? " tip" : "")}
                title={p.hint + (suggested === p.id ? "\nSuggested, going by the bones' names" : "")}
                onClick={() => onPick(p)}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
