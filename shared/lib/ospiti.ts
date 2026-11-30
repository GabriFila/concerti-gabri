/* ──────────────────────────────────────────────────────────────
   Gli ospiti di un concerto (DECISIONI «Ospiti»): gli artisti saliti sul
   palco durante il set (special guest, duetti). Sono per concerto, come il
   tour, quindi anche su ogni concerto di un festival; solo informativi:
   non contano tra gli artisti visti.

   - `ospitiPuliti`: l'elenco come si salva (senza spazi, senza doppioni
     per `chiaveNome`, nell'ordine scritto); vuoto = undefined, così un
     concerto senza ospiti non ha il campo.
   - `ospitiVisti`: la card «Gli ospiti sul palco» (sec-ospiti): ogni
     ospite una voce, dal più recente, con le serate in cui è salito.
   Puro e isomorfo.
   ────────────────────────────────────────────────────────────── */

import { chiaveNome } from "./nomi.ts";
import { sortKey } from "./dates.ts";
import { concertsOf, isFestival, type Entry, type FlatConcert } from "../model/concert.ts";

/** Gli ospiti da salvare: trim, niente vuoti né doppioni (maiuscole e accenti a parte); nessuno = undefined. */
export function ospitiPuliti(nomi: readonly string[] | null | undefined): string[] | undefined {
  const out: string[] = [];
  const visti = new Set<string>();
  for (const n of nomi ?? []) {
    const t = n.trim().replace(/\s+/g, " ");
    const k = chiaveNome(t);
    if (!k || visti.has(k)) continue;
    visti.add(k);
    out.push(t);
  }
  return out.length ? out : undefined;
}

/** Due elenchi di ospiti uguali una volta puliti (stesso ordine e stessa grafia: correggere una maiuscola è una modifica). */
export const stessiOspiti = (a?: readonly string[], b?: readonly string[]): boolean => {
  const x = ospitiPuliti(a) ?? [];
  const y = ospitiPuliti(b) ?? [];
  return x.length === y.length && x.every((n, i) => n === y[i]);
};

/** Un concerto (anche di un festival) di questa riga ha ospiti. */
export const haOspiti = (e: Entry): boolean => concertsOf(e).some(c => !!c.ospiti?.length);

/** Una serata in cui l'ospite è salito sul palco. */
export interface SerataOspite {
  /** L'artista del concerto (sul cui palco è salito). */
  artist: string;
  date: string;
  venue: string;
  city: string;
  /** Il nome del festival, se era un concerto di un festival. */
  festival?: string;
}

export interface OspiteVisto {
  nome: string;
  /** Dalla più recente. */
  serate: SerataOspite[];
}

/** Gli ospiti visti, dal più recente (per l'ultima serata); le serate di ognuno dalla più recente. */
export function ospitiVisti(concerti: readonly FlatConcert[]): OspiteVisto[] {
  const perChiave = new Map<string, { o: OspiteVisto; k: number[] }>();
  for (const c of concerti) {
    for (const nome of c.ospiti ?? []) {
      const chiave = chiaveNome(nome);
      if (!chiave) continue;
      let x = perChiave.get(chiave);
      if (!x) {
        x = { o: { nome: nome.trim(), serate: [] }, k: [] };
        perChiave.set(chiave, x);
      }
      x.o.serate.push({ artist: c.artist, date: c.date, venue: c.venue, city: c.city, ...(isFestival(c.ev) ? { festival: c.ev.name } : {}) });
      x.k.push(sortKey({ date: c.date }));
    }
  }
  const tutti = [...perChiave.values()].map(({ o, k }) => {
    const ordine = o.serate.map((s, i) => ({ s, k: k[i] })).sort((a, b) => b.k - a.k);
    return { o: { ...o, serate: ordine.map(x => x.s) }, ultima: ordine[0].k };
  });
  return tutti.sort((a, b) => b.ultima - a.ultima || a.o.nome.localeCompare(b.o.nome, "it")).map(x => x.o);
}
