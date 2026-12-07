import React from 'react';
import { Link } from 'react-router-dom';
import { sections } from '../../lib/content';
import { PageHead, usePageSeo } from '../shared';

const { about } = sections;

export default function About() {
  usePageSeo('About Danielle', about.sectionSubtitle, '/about', about.mainPhoto);

  return (
    <>
      <PageHead eyebrow={about.eyebrow || 'The story'} title={about.sectionTitle} lede={about.sectionSubtitle} />

      <section className="ps-section ps-section--top">
        <div className="ps-wrap ps-story">
          <img className="ps-story-photo ps-rv" src={about.mainPhoto} alt={about.mainPhotoAlt} />
          <div className="ps-story-copy ps-rv">
            <h2 className="ps-h2">A garden named Plant a Seed</h2>
            <p>{about.paragraph1}</p>
            <p>{about.paragraph2}</p>
            {about.paragraph3 ? <p>{about.paragraph3}</p> : null}
            {about.pullQuote ? (
              <figure className="ps-pull">
                <blockquote>“{about.pullQuote}”</blockquote>
                {about.pullQuoteAuthor ? <figcaption>{about.pullQuoteAuthor}</figcaption> : null}
              </figure>
            ) : null}
          </div>
        </div>
      </section>

      {about.values?.length ? (
        <section className="ps-section ps-section--tint">
          <div className="ps-wrap">
            <h2 className="ps-h2">What Plant a Seed is about</h2>
            <ul className="ps-values">
              {about.values.map((v, i) => (
                <li key={v.title} className="ps-rv" style={{ transitionDelay: `${i * 70}ms` }}>
                  <h3>{v.title}</h3>
                  <p>{v.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {about.featureCards?.length ? (
        <section className="ps-section">
          <div className="ps-wrap ps-features-2">
            {about.featureCards.map((c) => (
              <figure key={c.title} className="ps-feature ps-rv">
                <img src={c.image} alt={c.imageAlt} loading="lazy" />
                <figcaption>
                  <h3>{c.title}</h3>
                  <p>{c.description}</p>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      ) : null}

      <section className="ps-section ps-section--flush-top">
        <div className="ps-wrap">
          <div className="ps-callout ps-rv">
            <div>
              <h2 className="ps-h2">Come and see what’s growing</h2>
              <p>Browse the plants that are ready now, or walk around the garden in 3D.</p>
            </div>
            <div className="ps-actions">
              <Link className="ps-btn" to="/plants">
                Shop the plants
              </Link>
              <Link className="ps-btn ps-btn--ghost" to="/contact">
                Say hello
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
