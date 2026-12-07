import React, { Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { settings } from '../lib/content';
import { useCart } from './cart';
import { BasketIcon, contact, general, waBase, WhatsAppIcon } from './shared';
import { useReveal } from './useReveal';
import { festive, huntOn, showOrderBy } from './festive';

/* CMS menu values (content/settings/navigation.json) -> pages */
const ROUTES: Record<string, string> = {
  shop: '/plants',
  products: '/plants',
  garden: '/garden',
  guide: '/learn',
  ebook: '/learn#ebook',
  digital: '/learn#ebook',
  music: '/music',
  gallery: '/gallery',
  about: '/about',
  contact: '/contact',
};

export const NAV = settings.navigation.menuItems
  .filter((m) => m.visible && ROUTES[m.value])
  .sort((a, b) => (a.order || 0) - (b.order || 0))
  .map((m) => ({ to: ROUTES[m.value], label: m.label }))
  .filter((m, i, all) => all.findIndex((o) => o.to === m.to) === i);

/* links people already shared to the old one-page site (/#plants, /#music, ...) */
const LEGACY_HASHES: Record<string, string> = {
  '#plants': '/plants',
  '#planner': '/plants#finder',
  '#garden': '/garden',
  '#story': '/about',
  '#guide': '/learn',
  '#ebook': '/learn#ebook',
  '#music': '/music',
  '#gallery': '/gallery',
  '#contact': '/contact',
};

function useScrollManagement() {
  const { pathname, hash } = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (pathname === '/' && LEGACY_HASHES[hash]) {
      navigate(LEGACY_HASHES[hash], { replace: true });
      return;
    }
    if (!hash) {
      window.scrollTo(0, 0);
      return;
    }
    // pages load lazily: wait a moment for the anchor to exist
    let tries = 0;
    let raf = 0;
    const seek = () => {
      const el = document.getElementById(decodeURIComponent(hash.slice(1)));
      if (el) el.scrollIntoView({ block: 'start' });
      else if (tries++ < 60) raf = requestAnimationFrame(seek);
    };
    seek();
    return () => cancelAnimationFrame(raf);
  }, [pathname, hash, navigate]);
}

function Header() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { count, setOpen } = useCart();
  const { pathname } = useLocation();

  useEffect(() => setMenuOpen(false), [pathname]);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  // the original Plant a Seed bar; the basket and the phone menu button are the only additions
  return (
    <nav className={`ps-nav${menuOpen ? ' is-open' : ''}`} aria-label="Main">
      <div className="ps-nav-in">
        <Link className="ps-brand" to="/">
          <img src="/images/logo.jpeg" alt="Plant A Seed" />
          {general.siteName}
        </Link>
        <div className="ps-nav-links" id="ps-nav-links">
          {NAV.map((l) => (
            <NavLink key={l.to} to={l.to} className={({ isActive }) => (isActive ? 'is-active' : undefined)}>
              {l.label}
            </NavLink>
          ))}
          <a className="ps-nav-cta ps-nav-cta--menu" href={waBase} target="_blank" rel="noopener noreferrer">
            Order on WhatsApp
          </a>
        </div>
        <button
          type="button"
          className="ps-nav-basket"
          onClick={() => setOpen(true)}
          aria-label={count ? `Basket, ${count} ${count === 1 ? 'plant' : 'plants'}` : 'Basket, empty'}
        >
          <BasketIcon />
          {count ? <span className="ps-badge">{count}</span> : null}
        </button>
        <a className="ps-nav-cta" href={waBase} target="_blank" rel="noopener noreferrer">
          Order on WhatsApp
        </a>
        <button
          type="button"
          className="ps-nav-toggle"
          aria-expanded={menuOpen}
          aria-controls="ps-nav-links"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          onClick={() => setMenuOpen((o) => !o)}
        >
          <span />
          <span />
        </button>
      </div>
    </nav>
  );
}

function FestiveBanner() {
  const KEY = `plantaseed-banner-${festive.startDate}`;
  const [hidden, setHidden] = useState(() => {
    try {
      return window.sessionStorage.getItem(KEY) === '1';
    } catch {
      return false;
    }
  });
  if (hidden) return null;
  const close = () => {
    setHidden(true);
    try {
      window.sessionStorage.setItem(KEY, '1');
    } catch {
      /* fine: it just comes back next visit */
    }
  };
  return (
    <div className="ps-xmas-banner" role="region" aria-label="Christmas orders">
      <p>
        <span aria-hidden="true">🎄</span> {festive.bannerText}
        {huntOn ? (
          <>
            {' '}
            <Link to="/garden">Find the hidden presents →</Link>
          </>
        ) : null}
      </p>
      <button type="button" onClick={close} aria-label="Hide this message">
        ×
      </button>
    </div>
  );
}

function Footer() {
  return (
    <footer className="ps-footer">
      <div className="ps-wrap ps-footer-grid">
        <div className="ps-footer-brand">
          <Link className="ps-brand" to="/">
            <img src="/images/logo.jpeg" alt="" width="40" height="40" />
            <span>{general.siteName}</span>
          </Link>
          <p>{general.footerText}</p>
          <a className="ps-btn ps-btn--wa" href={waBase} target="_blank" rel="noopener noreferrer">
            <WhatsAppIcon />
            WhatsApp Danielle
          </a>
        </div>
        <div>
          <h2 className="ps-footer-h">Explore</h2>
          <ul>
            {NAV.map((l) => (
              <li key={l.to}>
                <Link to={l.to}>{l.label}</Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="ps-footer-h">Get in touch</h2>
          <ul>
            <li>
              <a href={waBase} target="_blank" rel="noopener noreferrer">
                {contact.whatsappDisplay}
              </a>
            </li>
            <li>
              <a href={`mailto:${contact.email}`}>{contact.email}</a>
            </li>
            <li>
              <a href={contact.facebook} target="_blank" rel="noopener noreferrer">
                {contact.facebookDisplay} on Facebook
              </a>
            </li>
          </ul>
        </div>
        <div>
          <h2 className="ps-footer-h">Pickup</h2>
          <ul>
            <li>{contact.pickupLocation}, Mauritius</li>
            <li>
              <a href={contact.pickupMapUrl} target="_blank" rel="noopener noreferrer">
                Get directions
              </a>
            </li>
          </ul>
        </div>
      </div>
      <div className="ps-wrap ps-footer-base">
        <span>© {general.copyright}</span>
        <span>Grown with love in Mauritius</span>
      </div>
    </footer>
  );
}

export default function Layout() {
  const ref = useReveal<HTMLDivElement>();
  useScrollManagement();

  return (
    <div className="ps-root" ref={ref}>
      <a className="ps-skip" href="#main">
        Skip to content
      </a>
      {showOrderBy ? <FestiveBanner /> : null}
      <Header />
      <main id="main" tabIndex={-1}>
        <Suspense fallback={<div className="ps-page-loading" aria-label="Loading" />}>
          <Outlet />
        </Suspense>
      </main>
      <Footer />
    </div>
  );
}
