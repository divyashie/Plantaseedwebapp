import React from 'react';
import { Link } from 'react-router-dom';
import { useCart } from './cart';
import { Plant, price } from './shared';

export default function PlantCard({ plant, index = 0 }: { plant: Plant; index?: number }) {
  const { add, qtyOf } = useCart();
  const n = qtyOf(plant.slug);
  const to = `/plants/${plant.slug}`;

  return (
    <article className="ps-card ps-rv" style={{ transitionDelay: `${(index % 4) * 60}ms` }}>
      <Link className="ps-card-media" to={to} tabIndex={-1} aria-hidden="true">
        <img src={plant.image} alt="" loading="lazy" />
        {plant.model ? <span className="ps-chip ps-chip--3d">3D view</span> : null}
      </Link>
      <div className="ps-card-body">
        <span className="ps-card-cat">{plant.category}</span>
        <h3 className="ps-card-title">
          <Link to={to}>{plant.title}</Link>
        </h3>
        <p className="ps-card-text">{plant.description}</p>
        <div className="ps-card-foot">
          <span className="ps-price">{price(plant)}</span>
          <button
            type="button"
            className={`ps-add${n ? ' is-in' : ''}`}
            onClick={() => add(plant)}
            aria-label={n ? `Add another ${plant.title} (${n} in basket)` : `Add ${plant.title} to basket`}
          >
            {n ? `${n} in basket · add` : 'Add to basket'}
          </button>
        </div>
      </div>
    </article>
  );
}
