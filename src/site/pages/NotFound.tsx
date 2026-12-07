import React from 'react';
import { Link } from 'react-router-dom';
import { usePageSeo } from '../shared';

export default function NotFound({ what = 'page' }: { what?: 'page' | 'plant' }) {
  usePageSeo(what === 'plant' ? 'Plant not found' : 'Page not found', 'This page isn’t growing here.', '/');
  return (
    <section className="ps-section ps-notfound">
      <div className="ps-wrap">
        <span className="ps-eyebrow">404</span>
        <h1 className="ps-h1">{what === 'plant' ? 'That plant has found a new home' : 'Nothing growing here'}</h1>
        <p className="ps-lede">
          {what === 'plant'
            ? 'It may have sold out. Have a look at what’s ready now.'
            : 'The page you were looking for doesn’t exist.'}
        </p>
        <div className="ps-actions">
          <Link className="ps-btn" to="/plants">
            Browse the plants
          </Link>
          <Link className="ps-btn ps-btn--ghost" to="/">
            Go home
          </Link>
        </div>
      </div>
    </section>
  );
}
