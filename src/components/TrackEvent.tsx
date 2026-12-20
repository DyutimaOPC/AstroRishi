'use client';

import { useEffect } from 'react';
import { track, trackCustom } from './Analytics';

/**
 * Fires one Meta event on mount. `eventId` must match what the server sends to
 * the Conversions API so the pair is deduplicated, not double-counted; an event
 * with an id also fires at most once per browser session, so a refresh of the
 * thank-you or result page does not count again. `custom` sends one of our own
 * events rather than a Meta standard one.
 */
export function TrackEvent({ name, params, eventId, custom = false }: {
  name: string; params?: Record<string, unknown>; eventId?: string; custom?: boolean;
}) {
  // Compare by value: a server re-render hands over a fresh params object with
  // the same contents, which must not fire the event again.
  const paramsKey = JSON.stringify(params ?? {});
  useEffect(() => {
    if (eventId) {
      const key = `astrorishi_ev:${name}:${eventId}`;
      try {
        if (sessionStorage.getItem(key)) return;
        sessionStorage.setItem(key, '1');
      } catch { /* private browsing: Meta's own eventID dedup still applies */ }
    }
    const p = JSON.parse(paramsKey) as Record<string, unknown>;
    if (custom) trackCustom(name, p);
    else track(name, p, eventId);
  }, [name, eventId, paramsKey, custom]);
  return null;
}
