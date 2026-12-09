import { useEffect, useRef, useState } from "react";

const WORD = "ritoshark";

/** Easter egg: type "ritoshark" anywhere and the app mourns custom skins. */
export default function Ritoshark() {
  const [on, setOn] = useState(false);
  const typed = useRef("");

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOn(false);
        return;
      }
      if (e.key.length !== 1) return;
      typed.current = (typed.current + e.key.toLowerCase()).slice(-WORD.length);
      if (typed.current === WORD) {
        typed.current = "";
        setOn(true);
      }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("rip", on);
  }, [on]);

  if (!on) return null;
  return (
    <div className="rip-screen" onClick={() => setOn(false)} role="dialog" aria-label="RIP custom skins">
      <div className="rip-rain" aria-hidden>
        {Array.from({ length: 60 }, (_, i) => (
          <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i * 0.13) % 1.2}s`, animationDuration: `${0.7 + ((i * 7) % 5) / 10}s` }} />
        ))}
      </div>
      <div className="rip-card" onClick={(e) => e.stopPropagation()}>
        <svg viewBox="0 0 120 150" className="rip-stone" aria-hidden>
          <path d="M14 146V60a46 46 0 0 1 92 0v86z" fill="#3a3d44" stroke="#5b5f68" strokeWidth="3" />
          <text x="60" y="78" textAnchor="middle" fontSize="22" fontWeight="700" fill="#b9bdc6">RIP</text>
          <path d="M40 98h40M44 110h32" stroke="#6b707a" strokeWidth="3" strokeLinecap="round" />
          <path d="M0 146h120" stroke="#2c3a2a" strokeWidth="6" />
          <path d="M24 146c4-8 8-8 10 0M84 146c4-10 9-10 11 0" stroke="#3f6b3a" strokeWidth="3" fill="none" />
        </svg>
        <div className="rip-face" aria-hidden>
          :(
        </div>
        <h1>RIP custom skins</h1>
        <p>Gone, but never forgotten.</p>
        <button onClick={() => setOn(false)}>Wipe tears</button>
      </div>
    </div>
  );
}
