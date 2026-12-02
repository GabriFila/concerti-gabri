/* ──────────────────────────────────────────────────────────────
   Amici (DECISIONI «Amici»): la «stessa serata» di due profili.

   Due concerti sono la stessa serata se hanno lo stesso giorno e lo stesso
   artista (chiaveNome): nessun abbinamento salvato, si confronta al volo.
   `ancoraSerata` è l'id della riga nell'Archivio di «I dati», così il link
   «c'era anche» dalla pagina di un amico arriva dritto alla riga.
   Puro e isomorfo (amici.test.ts).
   ────────────────────────────────────────────────────────────── */

import { chiaveNome } from "./nomi.ts";

/** La chiave di una serata: giorno (gg/mm/aaaa) e artista. */
export const chiaveSerata = (date: string, artist: string): string => `${date}|${chiaveNome(artist)}`;

/** L'id della riga dell'Archivio per un concerto: «serata-30-03-2017-2cellos». */
export function ancoraSerata(date: string, artist: string): string {
  const slug = chiaveNome(artist).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "x";
  return `serata-${date.replace(/[^0-9]+/g, "-")}-${slug}`;
}

/** Quanto serve di un evento (riga di `entries`, con gli id delle persone). */
export interface EventoSerate<P = string> {
  date: string;
  artist?: string;
  with?: readonly P[];
  concerts?: readonly { artist: string; date?: string; with: readonly P[] }[];
}

/** I concerti di un evento, ognuno col suo giorno (quello del concerto in un festival, se c'è). */
export function concertiDi<P>(e: EventoSerate<P>): { artist: string; date: string; with: readonly P[] }[] {
  if (e.concerts) return e.concerts.map(c => ({ artist: c.artist, date: c.date || e.date, with: c.with }));
  return e.artist !== undefined ? [{ artist: e.artist, date: e.date, with: e.with ?? [] }] : [];
}

/** Le chiavi di tutte le serate di un archivio. */
export function serateDi(entries: readonly EventoSerate<unknown>[]): Set<string> {
  const out = new Set<string>();
  for (const e of entries) for (const c of concertiDi(e)) out.add(chiaveSerata(c.date, c.artist));
  return out;
}

/**
 * Due concerti di due profili collegati sono la stessa serata **vissuta
 * insieme** (DECISIONI «Serata comune») se sono la stessa serata e almeno
 * uno dei due mette l'altro in compagnia: `personaB` è la persona con cui
 * A indica B, `personaA` quella con cui B indica A.
 */
export function insieme<P>(
  a: { date: string; artist: string; with: readonly P[] },
  personaB: P,
  b: { date: string; artist: string; with: readonly P[] },
  personaA: P,
): boolean {
  return chiaveSerata(a.date, a.artist) === chiaveSerata(b.date, b.artist) && (a.with.includes(personaB) || b.with.includes(personaA));
}
