import React from 'react';
import { Link } from 'react-router-dom';
import { faqs, plantingSteps, sections } from '../../lib/content';
import SeedToPlant from '../seed/SeedToPlant';
import { PageHead, usePageSeo, waLink } from '../shared';

const { ebook } = sections;

export default function Learn() {
  usePageSeo(
    'Grow guide',
    'A free six-step guide to growing from seed in Mauritius, answers to common questions, and Danielle’s eBook “Tiny Seed, Big Dreams”.',
    '/learn',
  );

  return (
    <>
      <PageHead
        eyebrow="Learn to grow"
        title="From seed to sprout, the island way"
        lede="Danielle’s free guide for growing in Mauritius: six steps, the questions people ask most, and her eBook for going further."
      >
        <div className="ps-actions">
          <a className="ps-btn ps-btn--ghost" href="#steps">
            The six steps
          </a>
          <a className="ps-btn ps-btn--ghost" href="#faq">
            Questions
          </a>
          <a className="ps-btn ps-btn--ghost" href="#ebook">
            The eBook
          </a>
        </div>
      </PageHead>

      <SeedToPlant />

      <section className="ps-section" id="steps">
        <div className="ps-wrap">
          <h2 className="ps-h2">Six steps</h2>
          <ol className="ps-guide">
            {plantingSteps.map((s, i) => (
              <li className="ps-guide-step ps-rv" key={s.step} style={{ transitionDelay: `${(i % 3) * 70}ms` }}>
                <span className="ps-step-n">{s.step}</span>
                <h3>{s.title}</h3>
                <p>{s.description}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {faqs.length ? (
        <section className="ps-section ps-section--tint" id="faq">
          <div className="ps-wrap ps-faq-wrap">
            <div>
              <span className="ps-eyebrow">Good questions</span>
              <h2 className="ps-h2">What people ask Danielle</h2>
              <p className="ps-lede">
                Still stuck?{' '}
                <a href={waLink('Hi Danielle! I have a gardening question:')} target="_blank" rel="noopener noreferrer">
                  Ask her on WhatsApp
                </a>
                .
              </p>
            </div>
            <div className="ps-faq">
              {faqs.map((f) => (
                <details key={f.question}>
                  <summary>{f.question}</summary>
                  <p>{f.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      <section className="ps-section" id="ebook">
        <div className="ps-wrap ps-ebook">
          <img className="ps-ebook-cover ps-rv" src={ebook.coverImage} alt={`${ebook.ebookTitle} cover`} loading="lazy" />
          <div className="ps-rv">
            <span className="ps-eyebrow">The eBook · {ebook.price}</span>
            <h2 className="ps-h2">{ebook.ebookTitle}</h2>
            <p className="ps-lede">{ebook.ebookDescription}</p>
            <ul className="ps-features">
              {ebook.features.map((f) => (
                <li key={f.title || f.text}>
                  {f.title ? <strong>{f.title}</strong> : null}
                  <span>{f.text}</span>
                </li>
              ))}
            </ul>
            <div className="ps-actions">
              <a className="ps-btn" href={ebook.gumroadUrl} target="_blank" rel="noopener noreferrer">
                {ebook.buttonText}
              </a>
              <Link className="ps-btn ps-btn--ghost" to="/plants">
                Or start with a plant
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
