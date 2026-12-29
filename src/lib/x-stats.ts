'use client';

import { useEffect, useState } from 'react';

/**
 * Original X post stats for imported X longform articles.
 * Source: /x-stats.json, written by scripts/x-longform/export-x-stats.mjs.
 * Values are a snapshot recorded when the post was crawled, not live numbers.
 */
export interface XStats {
  views: number;
  likes: number;
  retweets: number;
  bookmarks: number;
  url: string;
  recordedAt: string;
}

type Row = [number, number, number, number, string, string, string];
type StatsFile = { updated: string; items: Record<string, Row> };

let cache: Promise<Map<string, XStats>> | null = null;

function load(): Promise<Map<string, XStats>> {
  if (!cache) {
    cache = fetch('/x-stats.json')
      .then((r) => (r.ok ? (r.json() as Promise<StatsFile>) : { updated: '', items: {} }))
      .then((f) => {
        const m = new Map<string, XStats>();
        for (const [id, row] of Object.entries<Row>(f.items)) {
          const [views, likes, retweets, bookmarks, handle, tid, recordedAt] = row;
          m.set(id, { views, likes, retweets, bookmarks, url: `https://x.com/${handle}/status/${tid}`, recordedAt });
        }
        return m;
      })
      .catch(() => {
        cache = null; // allow a retry on the next mount
        return new Map<string, XStats>();
      });
  }
  return cache;
}

/** Only X longform docs have stats; other documents never trigger the fetch. */
export function isXLongform(fileUrl: string | null | undefined): boolean {
  return !!fileUrl && fileUrl.includes('/insights/X_Longform/');
}

/** The whole stats map (empty until loaded). Pass enabled=false to skip the fetch. */
export function useXStatsMap(enabled = true): Map<string, XStats> {
  const [map, setMap] = useState<Map<string, XStats>>(() => new Map());
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    load().then((m) => { if (alive) setMap(m); });
    return () => { alive = false; };
  }, [enabled]);
  return map;
}

export function useXStats(documentId: string, fileUrl: string | null | undefined): XStats | null {
  const [stats, setStats] = useState<XStats | null>(null);
  const enabled = isXLongform(fileUrl);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    load().then((m) => { if (alive) setStats(m.get(documentId) ?? null); });
    return () => { alive = false; };
  }, [documentId, enabled]);
  return enabled ? stats : null;
}

/** 1234 -> 1234, 12345 -> 1.2万, 123456789 -> 1.2亿 */
export function formatCount(n: number): string {
  if (n >= 1e8) return `${(n / 1e8).toFixed(n >= 1e9 ? 0 : 1).replace(/\.0$/, '')}亿`;
  if (n >= 1e4) return `${(n / 1e4).toFixed(n >= 1e5 ? 0 : 1).replace(/\.0$/, '')}万`;
  return String(n);
}
