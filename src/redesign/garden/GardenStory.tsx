import React, { useEffect, useRef, useState } from 'react';
import './garden.css';

/**
 * Scroll-driven 3D garden story: a bare plot grows into a full tropical
 * garden as you scroll. The section is tall; the canvas sticks while you
 * scroll through it. three.js is loaded lazily so it doesn't slow down
 * the first paint of the page.
 */

const STAGES = [
  { at: 0.0, eyebrow: '01 · Prepare', title: <>Every garden starts with <em>good ground</em></>, body: 'Mark out the paths, build the beds, turn over the soil.' },
  { at: 0.2, eyebrow: '02 · Plant', title: <>Then come the <em>plants</em></>, body: 'Palms for shade, agaves for the sunny corners, ferns where it stays cool.' },
  { at: 0.45, eyebrow: '03 · Grow', title: <>Give it a season to <em>grow</em></>, body: 'Water, sunshine and a little patience. Mauritius does the rest.' },
  { at: 0.72, eyebrow: '04 · Bloom', title: <>And it becomes <em>your garden</em></>, body: 'Every plant here is grown by hand in Cascavelle. Pick yours and we\'ll help you plant it.' },
];

function stageIndex(p: number) {
  let i = 0;
  STAGES.forEach((s, idx) => { if (p >= s.at) i = idx; });
  return i;
}

export default function SeedToPlant() {
  const sectionRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const section = sectionRef.current;
    if (!canvas || !section) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let api: { setProgress: (p: number) => void; setPointer: (x: number, y: number) => void; dispose: () => void } | null = null;
    let cancelled = false;

    const read = () => {
      const r = section.getBoundingClientRect();
      const total = r.height - window.innerHeight;
      const p = Math.min(1, Math.max(0, -r.top / total));
      setProgress(p);
      api?.setProgress(p);
    };

    const onPointer = (e: PointerEvent) => {
      api?.setPointer((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
    };

    import('./gardenScene')
      .then(({ createGardenScene }) => {
        if (cancelled) return;
        try {
          api = createGardenScene(canvas, { reducedMotion: reduced });
          read();
        } catch {
          setFailed(true); // no WebGL — show the photo fallback
        }
      })
      .catch(() => setFailed(true));

    window.addEventListener('scroll', read, { passive: true });
    window.addEventListener('resize', read);
    window.addEventListener('pointermove', onPointer, { passive: true });
    read();

    return () => {
      cancelled = true;
      window.removeEventListener('scroll', read);
      window.removeEventListener('resize', read);
      window.removeEventListener('pointermove', onPointer);
      api?.dispose();
    };
  }, []);

  const active = stageIndex(progress);

  return (
    <section className="ps-grow" ref={sectionRef} aria-label="From bare ground to a full garden">
      <div className="ps-grow-sticky">
        {failed ? (
          <img className="ps-grow-fallback" src="/images/hero/garden-landscape-overview.jpg" alt="A lush tropical garden" />
        ) : (
          <canvas ref={canvasRef} className="ps-grow-canvas" aria-hidden="true" />
        )}
        <div className="ps-grow-scrim" aria-hidden="true" />

        <div className="ps-grow-copy">
          {STAGES.map((s, i) => (
            <div key={i} className={`ps-grow-stage${i === active ? ' is-on' : ''}`} aria-hidden={i !== active}>
              <span className="ps-eyebrow">{s.eyebrow}</span>
              <h2 className="ps-h2">{s.title}</h2>
              <p className="ps-lede">{s.body}</p>
              {i === STAGES.length - 1 && (
                <a className="ps-btn" href="#plants">Browse the plants</a>
              )}
            </div>
          ))}
        </div>

        <div className="ps-grow-rail" aria-hidden="true">
          <div className="ps-grow-rail-fill" style={{ transform: `scaleY(${progress})` }} />
          {STAGES.map((s, i) => (
            <span key={i} className={`ps-grow-dot${progress >= s.at ? ' is-on' : ''}`} style={{ top: `${s.at * 100}%` }} />
          ))}
        </div>

        <div className={`ps-grow-hint${progress > 0.03 ? ' is-gone' : ''}`} aria-hidden="true">
          Scroll to grow the garden ↓
        </div>
      </div>
    </section>
  );
}
