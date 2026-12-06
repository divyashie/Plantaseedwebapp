import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { products, settings } from '../lib/content';
import { applySeo } from '../lib/seo';

/* ------------------------------------------------------------------ */
/* Contact links                                                       */
/* ------------------------------------------------------------------ */

export const { contact, general } = settings;
export const waBase = `https://wa.me/${contact.whatsapp}`;
export const waLink = (message: string) => `${waBase}?text=${encodeURIComponent(message)}`;

export type Plant = (typeof products)[number];

/** plants that are for sale right now, in the CMS order */
export const shopPlants: Plant[] = products.filter((p) => p.available);
export const findPlant = (slug?: string) => shopPlants.find((p) => p.slug === slug);

export const plantWaMessage = (plant: { title: string; whatsappMessage?: string }) =>
  plant.whatsappMessage || `Hi Danielle! I'd like to ask about the ${plant.title}.`;

export const price = (p: { currency: string; price: number }) => `${p.currency} ${p.price}`;

/* ------------------------------------------------------------------ */
/* Page bits                                                           */
/* ------------------------------------------------------------------ */

/** sets the tab title, description and share preview for a page */
export function usePageSeo(title: string, description: string, path: string, image?: string) {
  useEffect(() => {
    applySeo({ title, description, path, image });
  }, [title, description, path, image]);
}

/** the heading band at the top of every inner page */
export function PageHead({
  eyebrow,
  title,
  lede,
  children,
}: {
  eyebrow: string;
  title: React.ReactNode;
  lede?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <header className="ps-pagehead">
      <div className="ps-wrap">
        <span className="ps-eyebrow">{eyebrow}</span>
        <h1 className="ps-h1">{title}</h1>
        {lede ? <p className="ps-lede">{lede}</p> : null}
        {children}
      </div>
    </header>
  );
}

export function WhatsAppIcon() {
  return (
    <svg className="ps-ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2a10 10 0 0 0-8.5 15.3L2 22l4.9-1.4A10 10 0 1 0 12 2Zm5.2 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.3.4c-.1.2-.2.3 0 .6.2.3.9 1.5 2 2.4 1.4 1.2 2.5 1.6 2.8 1.7.3.1.5.1.7-.1l1-1.2c.2-.3.4-.2.7-.1l2 1c.3.1.5.2.6.3 0 .2 0 .8-.2 1.4Z" />
    </svg>
  );
}

export function BasketIcon() {
  return (
    <svg className="ps-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 9h16l-1.6 9.2a2 2 0 0 1-2 1.8H7.6a2 2 0 0 1-2-1.8L4 9Z" />
      <path d="M8.5 9 12 4l3.5 5" />
      <path d="M9.5 13v3M14.5 13v3" />
    </svg>
  );
}

export function ArrowIcon() {
  return (
    <svg className="ps-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

/** "See all →" style text link */
export function MoreLink({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <Link className="ps-more" to={to}>
      {children}
      <ArrowIcon />
    </Link>
  );
}
