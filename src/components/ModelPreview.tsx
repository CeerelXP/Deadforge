import { lazy, Suspense, useEffect, useState } from "react";
import { Box, Loader2 } from "lucide-react";

// three.js is big: only load it once a model preview is on screen.
const ModelViewer = lazy(() => import("./ModelViewer"));

/** An inline, lit 3D view of one model. `load` fetches its .glb; `id` says when to fetch again. */
export default function ModelPreview({ id, load, height = 320 }: { id: string; load: () => Promise<ArrayBuffer>; height?: number }) {
  const [glb, setGlb] = useState<ArrayBuffer | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    setErr("");
    setBusy(true);
    load()
      .then((b) => live && setGlb(b))
      .catch((e) => live && (setErr(String(e)), setGlb(null)))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  return (
    <div className="mp" style={{ height }}>
      {glb && (
        <Suspense fallback={null}>
          <ModelViewer glb={glb} />
        </Suspense>
      )}
      {busy && (
        <div className="mp-busy">
          <Loader2 size={22} className="spin" />
          <span>Building the model…</span>
        </div>
      )}
      {!busy && err && (
        <div className="mp-busy bad">
          <Box size={22} />
          <span>{err}</span>
        </div>
      )}
    </div>
  );
}
