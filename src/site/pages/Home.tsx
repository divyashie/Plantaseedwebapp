import React from 'react';
import { Link } from 'react-router-dom';
import { musicVideos, sections } from '../../lib/content';
import PlantCard from '../PlantCard';
import { contact, MoreLink, shopPlants, usePageSeo } from '../shared';

const { about, shop, ebook } = sections;

// featured plants first, then the rest of the catalog order
const FEATURED = [...shopPlants].sort((a, b) => Number(!!b.featured) - Number(!!a.featured)).slice(0, 4);

export default function Home() {
  usePageSeo(
    'Hand-grown plants from Mauritius',
    'Hand-grown plants from Danielle’s garden in Cascavelle, Mauritius. Browse in 3D, add to your basket and order on WhatsApp.',
    '/',
  );

  return (
    <>
      <section className="ps-hero">
        <div className="ps-wrap ps-hero-grid">
          <div className="ps-hero-copy">
            <span className="ps-eyebrow">Cascavelle · Mauritius</span>
            <h1 className="ps-display">
              Bring a little of Danielle’s <em>garden</em> home
            </h1>
            <p className="ps-lede">
              Plants grown by hand in Cascavelle, care tips that suit the island, and songs from the same soil.
            </p>
            <div className="ps-actions">
              <Link className="ps-btn" to="/plants">
                Shop the plants
              </Link>
              <Link className="ps-btn ps-btn--ghost" to="/garden">
                Walk through the garden
              </Link>
            </div>
            <ul className="ps-trust">
              <li>{shopPlants.length} plants ready now</li>
              <li>Pay by Juice or cash</li>
              <li>Pickup at {contact.pickupLocation}</li>
            </ul>
          </div>

          <div className="ps-hero-art" aria-hidden="true">
            <img className="ps-hero-main" src={about.mainPhoto} alt="" />
            <img className="ps-hero-side" src="/images/flowers/orchids/yellow-dancing-lady-orchid-closeup.jpg" alt="" />
            <div className="ps-hero-note">
              <strong>Grown by Danielle</strong>
              <span>in her Cascavelle garden</span>
            </div>
          </div>
        </div>
      </section>

      <section className="ps-section">
        <div className="ps-wrap">
          <div className="ps-section-head ps-rv">
            <div>
              <span className="ps-eyebrow">Fresh from the garden</span>
              <h2 className="ps-h2">Plants ready for a new home</h2>
            </div>
            <MoreLink to="/plants">See all {shopPlants.length} plants</MoreLink>
          </div>
          <div className="ps-grid">
            {FEATURED.map((p, i) => (
              <PlantCard key={p.slug} plant={p} index={i} />
            ))}
          </div>
        </div>
      </section>

      <section className="ps-section ps-section--flush">
        <Link className="ps-banner ps-rv" to="/garden">
          <picture>
            <source media="(max-width: 760px)" srcSet="/images/walk/walk-poster-tall.jpg" />
            <img src="/images/walk/walk-poster.jpg" alt="A stepping-stone path under a lantern-lit wooden arch, leading into Danielle’s misty evening garden" loading="lazy" />
          </picture>
          <div className="ps-banner-copy">
            <span className="ps-eyebrow ps-eyebrow--light">New · garden walk</span>
            <h2>Take a walk through Danielle’s garden</h2>
            <p>Follow the lantern-lit path past every plant she sells, all the way to her pool. Look around, walk on, tap a plant to see it up close.</p>
            <span className="ps-btn ps-btn--light">Start the walk</span>
          </div>
        </Link>
      </section>

      <section className="ps-section">
        <div className="ps-wrap">
          <div className="ps-section-head ps-rv">
            <div>
              <span className="ps-eyebrow">Simple as that</span>
              <h2 className="ps-h2">How ordering works</h2>
            </div>
          </div>
          <ol className="ps-steps">
            {shop.orderSteps.map((s, i) => (
              <li className="ps-step ps-rv" key={i} style={{ transitionDelay: `${i * 80}ms` }}>
                <span className="ps-step-n">{i + 1}</span>
                <p>{s.description}</p>
                {s.additionalInfo ? <small>{s.additionalInfo}</small> : null}
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="ps-section ps-section--tint">
        <div className="ps-wrap ps-tiles">
          <Link className="ps-tile ps-tile--learn ps-rv" to="/learn">
            <img src={ebook.coverImage} alt="" loading="lazy" />
            <div>
              <span className="ps-eyebrow">Learn to grow</span>
              <h2>From seed to sprout, the island way</h2>
              <p>A free six-step guide, answers to common questions, and Danielle’s eBook “{ebook.ebookTitle}”.</p>
              <span className="ps-more">
                Open the guide <span aria-hidden="true">→</span>
              </span>
            </div>
          </Link>
          <Link className="ps-tile ps-tile--music ps-rv" to="/music">
            <div className="ps-tile-disc" aria-hidden="true">
              <span />
            </div>
            <div>
              <span className="ps-eyebrow ps-eyebrow--light">Music by Danielle</span>
              <h2>Songs from the same soil</h2>
              <p>
                {musicVideos.length} heartfelt songs about nature, love and the Earth.
              </p>
              <span className="ps-more">
                Listen <span aria-hidden="true">→</span>
              </span>
            </div>
          </Link>
        </div>
      </section>

      <section className="ps-section">
        <div className="ps-wrap ps-quote ps-rv">
          <img src="/images/flowers/hibiscus/peach-pink-hibiscus-closeup.jpg" alt="" loading="lazy" />
          <figure>
            <blockquote>“{about.pullQuote}”</blockquote>
            <figcaption>
              {about.pullQuoteAuthor}, founder of Plant a Seed ·{' '}
              <Link to="/about">Read her story</Link>
            </figcaption>
          </figure>
        </div>
      </section>
    </>
  );
}
