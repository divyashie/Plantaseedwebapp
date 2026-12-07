import { useCallback, useEffect, useState } from 'react';
import festiveSettings from '../../content/settings/festive.json';

/**
 * Christmas & New Year: everything is switched on and off from
 * content/settings/festive.json (editable in the CMS under Site Settings).
 * Outside startDate..endDate the site looks exactly as usual.
 */

export type Festive = {
  enabled: boolean;
  startDate: string;
  endDate: string;
  bannerText: string;
  orderByDate?: string;
  huntEnabled: boolean;
  huntTitle: string;
  huntPrize: string;
  giftOptionEnabled: boolean;
};

export const festive = festiveSettings as Festive;

const day = (iso: string, endOfDay = false) => new Date(`${iso}T${endOfDay ? '23:59:59' : '00:00:00'}`).getTime();

/** ?festive=1 previews it out of season, ?festive=0 hides it */
function override(): boolean | null {
  if (typeof window === 'undefined') return null;
  const v = new URLSearchParams(window.location.search).get('festive');
  return v === '1' ? true : v === '0' ? false : null;
}

export function isFestive(now = Date.now()): boolean {
  const o = override();
  if (o !== null) return o;
  if (!festive.enabled) return false;
  return now >= day(festive.startDate) && now <= day(festive.endDate, true);
}

export const festiveOn = isFestive();
export const huntOn = festiveOn && festive.huntEnabled;
export const giftOptionOn = festiveOn && festive.giftOptionEnabled;

/** the order-by line only shows until that date has passed */
export const showOrderBy = festiveOn && (!festive.orderByDate || Date.now() <= day(festive.orderByDate, true));

/* ---------- gift hunt progress, remembered on this device ---------- */

const HUNT_KEY = `plantaseed-hunt-${festive.startDate.slice(0, 4)}`;
const HUNT_EVENT = 'plantaseed-hunt';

function readFound(): string[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(HUNT_KEY) || '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function useHunt(total: number) {
  const [found, setFound] = useState<string[]>(readFound);

  useEffect(() => {
    const sync = () => setFound(readFound());
    window.addEventListener(HUNT_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(HUNT_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const mark = useCallback((id: string) => {
    const now = readFound();
    if (now.includes(id)) return false;
    const next = [...now, id];
    try {
      window.localStorage.setItem(HUNT_KEY, JSON.stringify(next));
    } catch {
      /* private mode: progress lasts for this visit only */
    }
    setFound(next);
    window.dispatchEvent(new Event(HUNT_EVENT));
    return true;
  }, []);

  return { found, mark, done: found.length >= total };
}

/** a short code Danielle can recognise, the same every time for this device */
export function huntCode(): string {
  const KEY = 'plantaseed-hunt-code';
  try {
    const saved = window.localStorage.getItem(KEY);
    if (saved) return saved;
    const code = `XMAS-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    window.localStorage.setItem(KEY, code);
    return code;
  } catch {
    return 'XMAS-GARDEN';
  }
}
