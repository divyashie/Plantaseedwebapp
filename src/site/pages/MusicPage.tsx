import React, { useState } from 'react';
import { musicVideos, sections } from '../../lib/content';
import { PageHead, usePageSeo } from '../shared';

const { music } = sections;

const NOTES = ['♪', '♫', '♩', '♬', '♪', '♫', '♪', '♬', '♩'];

/** music notes drifting up from the song that is playing (decoration only) */
function FloatingNotes() {
  return (
    <div className="ps-notes" aria-hidden="true">
      {NOTES.map((n, i) => (
        <span
          key={i}
          style={
            {
              '--x': `${8 + ((i * 37) % 84)}%`,
              '--d': `${(i * 0.55) % 4.2}s`,
              '--t': `${3.6 + (i % 4) * 0.5}s`,
              '--s': `${0.9 + (i % 3) * 0.35}rem`,
              '--sway': `${i % 2 ? 14 : -14}px`,
            } as React.CSSProperties
          }
        >
          {n}
        </span>
      ))}
    </div>
  );
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M8 5.5v13l11-6.5-11-6.5Z" />
    </svg>
  );
}

export default function MusicPage() {
  usePageSeo('Music by Danielle', music.sectionSubtitle, '/music');
  const card = music.gratitudeCard;
  const [playing, setPlaying] = useState<string | null>(null); // one song at a time

  return (
    <>
      <PageHead eyebrow={music.sectionTitle} title="Songs from the same soil" lede={music.sectionSubtitle} />

      <section className="ps-section ps-section--top">
        <div className="ps-wrap ps-songs">
          {musicVideos.map((v, i) => {
            const id = v.videoId;
            const href = id ? `https://www.youtube.com/watch?v=${id}` : v.embedUrl;
            const on = !!id && playing === id;
            return (
              <div className={`ps-song-wrap${on ? ' is-playing' : ''}`} key={v.title}>
                {on ? <FloatingNotes /> : null}
                <article className="ps-song ps-rv" style={{ transitionDelay: `${i * 70}ms` }}>
                  <div className="ps-song-art">
                    {on ? (
                      <iframe
                        src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&modestbranding=1&playsinline=1`}
                        title={`${v.title} by Danielle`}
                        allow="autoplay; encrypted-media; picture-in-picture"
                        allowFullScreen
                      />
                    ) : (
                      <button
                        type="button"
                        className="ps-song-playbtn"
                        onClick={() => (id ? setPlaying(id) : href && window.open(href, '_blank', 'noopener'))}
                        aria-label={`Play ${v.title}`}
                      >
                        {id ? <img src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" loading="lazy" /> : null}
                        <span className="ps-song-play">
                          <PlayIcon />
                        </span>
                      </button>
                    )}
                  </div>
                  <div className="ps-song-body">
                    <span className="ps-song-n">
                      {on ? (
                        <>
                          <span className="ps-eq" aria-hidden="true">
                            <i />
                            <i />
                            <i />
                            <i />
                          </span>
                          Now playing
                        </>
                      ) : (
                        `Track ${i + 1}`
                      )}
                    </span>
                    <h2>{v.title}</h2>
                    {v.description ? <p>{v.description}</p> : null}
                    <div className="ps-song-actions">
                      {id ? (
                        <button type="button" className="ps-song-toggle" onClick={() => setPlaying(on ? null : id)}>
                          {on ? 'Stop' : 'Play here'}
                        </button>
                      ) : null}
                      <a className="ps-more" href={href} target="_blank" rel="noopener noreferrer">
                        Open on YouTube
                      </a>
                    </div>
                  </div>
                </article>
              </div>
            );
          })}
        </div>
      </section>

      {card ? (
        <section className="ps-section ps-section--dark">
          <div className="ps-wrap ps-letter ps-rv">
            <span className="ps-eyebrow ps-eyebrow--light">A note from Danielle</span>
            <h2 className="ps-h2">{card.title}</h2>
            <p>{card.paragraph1}</p>
            <p>{card.paragraph2}</p>
            {card.quote ? <blockquote>{card.quote}</blockquote> : null}
          </div>
        </section>
      ) : null}
    </>
  );
}
