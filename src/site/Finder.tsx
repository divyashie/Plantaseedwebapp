import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getPlantTag, LIGHT_OPTIONS, LightKey, REGIONS, RegionKey, SPACE_OPTIONS, SpaceKey } from './care';
import { price, shopPlants, waLink } from './shared';

/** "Help me choose": match plants to the visitor's space, light and part of Mauritius */
export default function Finder() {
  const [space, setSpace] = useState<SpaceKey | null>(null);
  const [light, setLight] = useState<LightKey | null>(null);
  const [region, setRegion] = useState<RegionKey | null>(null);

  const results = useMemo(() => {
    if (!space || !light) return [];
    return shopPlants
      .map((plant) => {
        const tag = getPlantTag(plant);
        const score = (tag.light.includes(light) ? 2 : 0) + (tag.space.includes(space) ? 2 : 0);
        return { plant, tag, score };
      })
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score);
  }, [space, light]);

  const top = results[0]?.score ?? 0;

  return (
    <section className="ps-finder" id="finder" aria-labelledby="ps-finder-title">
      <div className="ps-finder-head">
        <span className="ps-eyebrow">Help me choose</span>
        <h2 className="ps-h2" id="ps-finder-title">
          Which plant suits your space?
        </h2>
        <p className="ps-lede">Two quick questions, and a third if you want tips for your part of the island.</p>
      </div>

      <Question n={1} label="Where will it live?" options={SPACE_OPTIONS} value={space} onPick={setSpace} />
      <Question n={2} label="How much sun does it get?" options={LIGHT_OPTIONS} value={light} onPick={setLight} />
      <Question
        n={3}
        label="Where in Mauritius are you?"
        optional
        options={REGIONS.map((r) => ({ key: r.key, label: r.label, hint: r.blurb }))}
        value={region}
        onPick={(k) => setRegion(region === k ? null : k)}
      />

      <div className="ps-finder-results" aria-live="polite">
        {!space || !light ? (
          <p className="ps-finder-wait">Pick a space and a light level to see your matches.</p>
        ) : results.length === 0 ? (
          <p className="ps-finder-wait">
            Nothing in the garden is a strong match right now.{' '}
            <a href={waLink('Hi Danielle! Could you help me find a plant for my space?')} target="_blank" rel="noopener noreferrer">
              Ask Danielle on WhatsApp
            </a>{' '}
            and she’ll help.
          </p>
        ) : (
          <ul className="ps-finder-grid">
            {results.map(({ plant, tag, score }) => {
              const tip = region ? tag.regionTip?.[region] : undefined;
              return (
                <li key={plant.slug} className="ps-finder-card">
                  <img src={plant.image} alt="" loading="lazy" />
                  <div>
                    {score === top ? <span className="ps-chip ps-chip--sun">Best fit</span> : null}
                    <h3>
                      <Link to={`/plants/${plant.slug}`}>{plant.title}</Link>
                    </h3>
                    <p className="ps-finder-meta">
                      {price(plant)} · {tag.water} water · {tag.skill}
                    </p>
                    {tip ? <p className="ps-finder-tip">{tip}</p> : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

function Question<K extends string>({
  n,
  label,
  optional,
  options,
  value,
  onPick,
}: {
  n: number;
  label: string;
  optional?: boolean;
  options: { key: K; label: string; hint: string }[];
  value: K | null;
  onPick: (k: K) => void;
}) {
  return (
    <fieldset className="ps-finder-q">
      <legend>
        <span className="ps-finder-n">{n}</span>
        {label}
        {optional ? <em> (optional)</em> : null}
      </legend>
      <div className="ps-finder-opts">
        {options.map((o) => (
          <button
            key={o.key}
            type="button"
            className={`ps-opt${value === o.key ? ' is-on' : ''}`}
            aria-pressed={value === o.key}
            onClick={() => onPick(o.key)}
          >
            <strong>{o.label}</strong>
            <span>{o.hint}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}
