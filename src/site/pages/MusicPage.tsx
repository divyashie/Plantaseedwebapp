import React from 'react';
import { musicVideos, sections } from '../../lib/content';
import { PageHead, usePageSeo } from '../shared';

const { music } = sections;

export default function MusicPage() {
  usePageSeo('Music by Danielle', music.sectionSubtitle, '/music');
  const card = music.gratitudeCard;

  return (
    <>
      <PageHead eyebrow={music.sectionTitle} title="Songs from the same soil" lede={music.sectionSubtitle} />

      <section className="ps-section ps-section--top">
        <div className="ps-wrap ps-songs">
          {musicVideos.map((v, i) => {
            const href = v.videoId ? `https://www.youtube.com/watch?v=${v.videoId}` : v.embedUrl;
            return (
              <a className="ps-song ps-rv" key={v.title} href={href} target="_blank" rel="noopener noreferrer" style={{ transitionDelay: `${i * 70}ms` }}>
                <div className="ps-song-art">
                  {v.videoId ? <img src={`https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`} alt="" loading="lazy" /> : null}
                  <span className="ps-song-play" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="currentColor">
                      <path d="M8 5.5v13l11-6.5-11-6.5Z" />
                    </svg>
                  </span>
                </div>
                <div className="ps-song-body">
                  <span className="ps-song-n">Track {i + 1}</span>
                  <h2>{v.title}</h2>
                  {v.description ? <p>{v.description}</p> : null}
                  <span className="ps-more">Listen on YouTube</span>
                </div>
              </a>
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
