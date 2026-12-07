import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { festive, giftOptionOn, showOrderBy } from './festive';
import { Plant, price, shopPlants, waBase, WhatsAppIcon } from './shared';

/**
 * The basket: lives across every page and is remembered on this device.
 * "Checkout" opens WhatsApp with the order written out for Danielle.
 */

const STORE = 'plantaseed-basket';

type Line = { plant: Plant; qty: number };

type Cart = {
  lines: Line[];
  count: number;
  total: number;
  qtyOf: (slug: string) => number;
  add: (plant: Plant) => void;
  change: (slug: string, delta: number) => void;
  open: boolean;
  setOpen: (open: boolean) => void;
};

const CartContext = createContext<Cart | null>(null);

export const useCart = () => {
  const cart = useContext(CartContext);
  if (!cart) throw new Error('useCart outside <CartProvider>');
  return cart;
};

function loadSaved(): Record<string, number> {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORE) || '{}');
    return saved && typeof saved === 'object' ? saved : {};
  } catch {
    return {};
  }
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [qty, setQty] = useState<Record<string, number>>(loadSaved);
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORE, JSON.stringify(qty));
    } catch {
      /* private mode: the basket just isn't remembered */
    }
  }, [qty]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const add = useCallback((plant: Plant) => {
    setQty((q) => ({ ...q, [plant.slug]: (q[plant.slug] || 0) + 1 }));
    setToast(`${plant.title} is in your basket`);
  }, []);

  const change = useCallback((slug: string, delta: number) => {
    setQty((q) => {
      const next = { ...q };
      const v = (next[slug] || 0) + delta;
      if (v <= 0) delete next[slug];
      else next[slug] = v;
      return next;
    });
  }, []);

  const value = useMemo<Cart>(() => {
    // plants no longer for sale drop out of the basket
    const lines = shopPlants.filter((p) => qty[p.slug]).map((plant) => ({ plant, qty: qty[plant.slug] }));
    return {
      lines,
      count: lines.reduce((n, l) => n + l.qty, 0),
      total: lines.reduce((n, l) => n + l.qty * l.plant.price, 0),
      qtyOf: (slug) => qty[slug] || 0,
      add,
      change,
      open,
      setOpen,
    };
  }, [qty, add, change, open]);

  return (
    <CartContext.Provider value={value}>
      {children}
      <CartDrawer />
      <div className={`ps-toast${toast ? ' is-on' : ''}`} role="status" aria-live="polite">
        {toast ? (
          <>
            <span>{toast}</span>
            <button type="button" onClick={() => { setToast(null); setOpen(true); }}>
              View basket
            </button>
          </>
        ) : null}
      </div>
    </CartContext.Provider>
  );
}

function CartDrawer() {
  const { lines, total, change, open, setOpen } = useCart();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, setOpen]);

  const [isGift, setIsGift] = useState(false);
  const [giftFor, setGiftFor] = useState('');
  const [giftNote, setGiftNote] = useState('');

  const currency = lines[0]?.plant.currency ?? 'Rs';
  const checkoutHref = useMemo(() => {
    const list = lines.map((l) => `• ${l.qty} × ${l.plant.title} (${price(l.plant)})`).join('\n');
    let msg = `Hi Danielle! I'd like to order these plants:\n\n${list}\n\nTotal: ${currency} ${total}`;
    if (giftOptionOn && isGift) {
      msg += `\n\n🎁 It's a gift${giftFor.trim() ? ` for ${giftFor.trim()}` : ''}.`;
      if (giftNote.trim()) msg += `\nCard message: "${giftNote.trim()}"`;
    }
    return `${waBase}?text=${encodeURIComponent(msg)}`;
  }, [lines, total, currency, isGift, giftFor, giftNote]);

  return (
    <>
      <div className={`ps-scrim${open ? ' is-on' : ''}`} onClick={() => setOpen(false)} aria-hidden="true" />
      <aside className={`ps-drawer${open ? ' is-open' : ''}`} role="dialog" aria-modal="true" aria-label="Your basket" aria-hidden={!open}>
        <div className="ps-drawer-head">
          <div>
            <h2>Your basket</h2>
            <p>Send it to Danielle on WhatsApp in one go. You pay on pickup.</p>
          </div>
          <button type="button" className="ps-icon-btn" onClick={() => setOpen(false)} aria-label="Close basket">
            ×
          </button>
        </div>

        {lines.length ? (
          <ul className="ps-drawer-list">
            {lines.map(({ plant, qty }) => (
              <li key={plant.slug}>
                <img src={plant.image} alt="" />
                <div className="ps-drawer-item">
                  <Link to={`/plants/${plant.slug}`} onClick={() => setOpen(false)}>
                    {plant.title}
                  </Link>
                  <span>{price(plant)} each</span>
                </div>
                <div className="ps-qty" aria-label={`${plant.title} quantity`}>
                  <button type="button" onClick={() => change(plant.slug, -1)} aria-label={`One less ${plant.title}`}>
                    −
                  </button>
                  <span>{qty}</span>
                  <button type="button" onClick={() => change(plant.slug, 1)} aria-label={`One more ${plant.title}`}>
                    +
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="ps-drawer-empty">
            <p>Your basket is empty.</p>
            <Link className="ps-btn ps-btn--ghost" to="/plants" onClick={() => setOpen(false)}>
              Browse the plants
            </Link>
          </div>
        )}

        {lines.length ? (
          <div className="ps-drawer-foot">
            <div className="ps-drawer-total">
              <span>Total</span>
              <strong>
                {currency} {total}
              </strong>
            </div>
            {giftOptionOn ? (
              <div className="ps-giftopt">
                <label className="ps-giftopt-check">
                  <input type="checkbox" checked={isGift} onChange={(e) => setIsGift(e.target.checked)} />
                  <span>🎁 This is a gift</span>
                </label>
                {isGift ? (
                  <div className="ps-giftopt-fields">
                    <label>
                      Who is it for?
                      <input type="text" value={giftFor} maxLength={60} onChange={(e) => setGiftFor(e.target.value)} placeholder="e.g. Mum" />
                    </label>
                    <label>
                      Message for the card (optional)
                      <textarea value={giftNote} maxLength={200} rows={2} onChange={(e) => setGiftNote(e.target.value)} placeholder="Merry Christmas! Love, …" />
                    </label>
                  </div>
                ) : null}
              </div>
            ) : null}
            {showOrderBy ? <p className="ps-drawer-xmas">{festive.bannerText}</p> : null}
            <a className="ps-btn ps-btn--wa ps-btn--block" href={checkoutHref} target="_blank" rel="noopener noreferrer">
              <WhatsAppIcon />
              Send order on WhatsApp
            </a>
            <p className="ps-drawer-note">Pay by Juice or cash when you pick up.</p>
          </div>
        ) : null}
      </aside>
    </>
  );
}
