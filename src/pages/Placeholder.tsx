export default function Placeholder({ title, blurb }: { title: string; blurb: string }) {
  return (
    <div className="empty-page">
      <div className="empty-card">
        <h1>
          {title} <span className="tag">coming later</span>
        </h1>
        <p>{blurb}</p>
        <p className="muted">
          For now, the Voicelines and Recolor pages can already put your changes into the game with <b>Test in game</b>.
        </p>
      </div>
    </div>
  );
}
