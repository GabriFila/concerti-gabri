/* ──────────────────────────────────────────────────────────────
   Serata comune (DECISIONI «Serata comune»): due amici collegati
   (DECISIONI «Amici») che sono andati insieme a un concerto hanno vissuto
   la stessa serata, quindi i suoi fatti sono uno solo per tutti e due:
   posizione, tour, ospiti, giorno e artista di ogni concerto, e nome e
   data del festival quando tutti e due l'hanno come festival. Restano di
   ognuno voto, canzoni note, compagni, biglietto, partenza e km, commento,
   foto, aperture e quali concerti di un festival ha visto. La venue per
   ora resta di ognuno (ognuno ha le sue, col suo nome): se ne riparla
   quando le venue saranno condivise.

   - «Insieme» = profili collegati, stessa serata (giorno e artista,
     shared/lib/amici.ts `insieme`) e almeno uno dei due mette l'altro in
     compagnia. Il gruppo segue i collegamenti anche a catena (A–B e B–C:
     se A cambia, cambiano B e C).
   - Ogni scrittura di un concerto (inserisci e modificaEntry di
     entries.ts, l'import, Annulla) chiama `ereditaSerata` PRIMA di
     scrivere: posizione, tour e ospiti che mancano arrivano dai compagni,
     così «Aggiungi» di «Dagli amici» e un concerto scritto a mano nascono
     già allineati. Un campo appena tolto di proposito non si eredita.
   - DOPO la scrittura `propagaSerata` porta ai compagni i campi cambiati
     (anche tolti): vince l'ultima scrittura. Giorno e artista sono anche
     la chiave della serata, quindi i compagni si cercano con quelli di
     prima. Sugli altri profili scrive il sistema a nome di chi ha agito
     (`@handle`), voce del registro non annullabile; si rimedia cambiando di
     nuovo o annullando la modifica di partenza, che si propaga a sua volta.
     Un'apertura dell'altro non cambia giorno (è quello del suo headliner);
     un headliner dell'altro che cambia giorno si porta dietro le aperture.
   - Al collegamento (`allineaAlCollegamento`): dove uno solo dei due ha
     posizione, tour o ospiti, li prende anche l'altro; valori diversi
     restano come sono fino alla prossima modifica di uno dei due.
   ────────────────────────────────────────────────────────────── */

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { chiaveSerata, insieme } from "../../shared/lib/amici.ts";
import { istantanea, logActivity, nuovoBatch } from "./activity.ts";
import { collegamentiDi, entriesDi, latoVerso } from "./amici.ts";
import { allineaAperture, apertureDi, serataCambiata } from "./aperture.ts";
import type { Owner } from "./owner.ts";
import { tempoDi } from "./refs.ts";

/** I fatti facoltativi di un concerto, uguali per chi c'era insieme (si ereditano se mancano). */
const FACOLTATIVI = ["vicinanza", "tour", "ospiti"] as const;
type Facoltativo = (typeof FACOLTATIVI)[number];

const NOMI_CAMPI: Record<keyof Cambi | "name" | "dataEvento", string> = {
  artist: "artista", giorno: "giorno", vicinanza: "posizione", tour: "tour", ospiti: "ospiti", name: "nome del festival", dataEvento: "data del festival",
};

/** Quanto serve di un concerto, salvato o da salvare. */
interface DocConcerti {
  kind?: string;
  date: string;
  name?: string;
  artist?: string;
  tour?: string;
  ospiti?: string[];
  with?: readonly Id<"people">[];
  vicinanza?: number;
  aperturaDiId?: unknown;
  concerts?: readonly { cid?: string; artist: string; tour?: string; ospiti?: string[]; date?: string; with: readonly Id<"people">[]; vicinanza?: number }[];
}

/** Un concerto dentro un evento: `i` è l'indice in `concerts`, null per un concerto singolo. */
type Indice = number | null;

interface Fatti {
  date: string;
  artist: string;
  with: readonly Id<"people">[];
  vicinanza?: number;
  tour?: string;
  ospiti?: string[];
}

const indici = (e: DocConcerti): Indice[] => (e.concerts ? e.concerts.map((_, i) => i) : e.artist !== undefined ? [null] : []);

function fatti(e: DocConcerti, i: Indice): Fatti {
  if (i === null) return { date: e.date, artist: e.artist ?? "", with: e.with ?? [], vicinanza: e.vicinanza, tour: e.tour, ospiti: e.ospiti };
  const c = e.concerts![i];
  return { date: c.date || e.date, artist: c.artist, with: c.with, vicinanza: c.vicinanza, tour: c.tour, ospiti: c.ospiti };
}

const uguale = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** I cambi di un concerto: un valore lo scrive, null lo toglie. */
interface Cambi {
  artist?: string;
  giorno?: string;
  vicinanza?: number | null;
  tour?: string | null;
  ospiti?: string[] | null;
}

/** I cambi di un festival (solo verso un altro festival). */
interface CambiEvento {
  name?: string;
  /** La data del festival: si porta solo a chi aveva la stessa di prima. */
  date?: { prima: string; dopo: string };
}

/** Il documento con i cambi sul concerto `i` (e quelli del festival, se lo è). */
function applica<T extends DocConcerti>(e: T, i: Indice, cambi: Cambi, evento: CambiEvento = {}): T {
  const out = { ...e } as Record<string, unknown>;
  if (e.concerts) {
    if (evento.name !== undefined) out.name = evento.name;
    if (evento.date && e.date === evento.date.prima) Object.assign(out, { date: evento.date.dopo, ...tempoDi(evento.date.dopo) });
  }
  const metti = (o: Record<string, unknown>, k: string, v: unknown) => {
    if (v === undefined) return;
    if (v === null) delete o[k];
    else o[k] = v;
  };
  if (i === null) {
    metti(out, "artist", cambi.artist);
    if (cambi.giorno !== undefined && !e.aperturaDiId) Object.assign(out, { date: cambi.giorno, ...tempoDi(cambi.giorno) });
    for (const k of FACOLTATIVI) metti(out, k, cambi[k]);
  } else {
    const dataEvento = out.date as string;
    out.concerts = e.concerts!.map((c, k) => {
      if (k !== i) return c;
      const nuovo: Record<string, unknown> = { ...c };
      metti(nuovo, "artist", cambi.artist);
      if (cambi.giorno !== undefined) {
        if (cambi.giorno === dataEvento) delete nuovo.date;
        else nuovo.date = cambi.giorno;
      }
      for (const f of FACOLTATIVI) metti(nuovo, f, cambi[f]);
      return nuovo;
    });
  }
  return out as T;
}

/** Un concerto di un altro profilo nella stessa serata, vissuta insieme. */
interface Compagno {
  profilo: Doc<"profiles">;
  entry: Doc<"entries">;
  i: Indice;
}

const attivo = (p: Doc<"profiles"> | null): p is Doc<"profiles"> => !!p && p.status === "active" && !!p.handle;

/**
 * I concerti degli altri profili nella stessa serata vissuta insieme a
 * questo concerto di `profileId`, seguendo i collegamenti a catena.
 */
async function compagni(ctx: MutationCtx, profileId: Id<"profiles">, c: Pick<Fatti, "date" | "artist" | "with">): Promise<Compagno[]> {
  const visti = new Set<string>([profileId]);
  const coda: { profileId: Id<"profiles">; c: Pick<Fatti, "date" | "artist" | "with"> }[] = [{ profileId, c }];
  const out: Compagno[] = [];
  while (coda.length) {
    const cur = coda.shift()!;
    for (const lato of await collegamentiDi(ctx, cur.profileId)) {
      if (visti.has(lato.amicoId)) continue;
      const amico = await ctx.db.get(lato.amicoId);
      const suo = attivo(amico) ? await latoVerso(ctx, amico._id, cur.profileId) : null;
      if (!amico || !suo) continue;
      for (const e of await entriesDi(ctx, amico._id)) {
        for (const i of indici(e)) {
          const f = fatti(e, i);
          if (!insieme(cur.c, lato.personId, f, suo.personId)) continue;
          visti.add(amico._id);
          out.push({ profilo: amico, entry: e, i });
          coda.push({ profileId: amico._id, c: f });
        }
      }
    }
  }
  return out;
}

/** Lo stesso concerto prima della scrittura (per cid in un festival). */
function primaDi(prima: DocConcerti | null | undefined, dopo: DocConcerti, i: Indice): Fatti | null {
  if (!prima) return null;
  if (i === null) return prima.concerts || prima.artist === undefined ? null : fatti(prima, null);
  const cid = dopo.concerts![i].cid;
  const k = cid && prima.concerts ? prima.concerts.findIndex(x => x.cid === cid) : -1;
  return k >= 0 ? fatti(prima, k) : null;
}

/** Il profilo ha almeno un collegamento (se no non c'è niente da allineare). */
const haAmici = async (ctx: MutationCtx, profileId: Id<"profiles">) => (await collegamentiDi(ctx, profileId)).length > 0;

/**
 * Prima di scrivere `doc` (nuovo, o la versione dopo una modifica di
 * `prima`): posizione, tour e ospiti che mancano a un concerto vissuto
 * insieme arrivano dai compagni. Non un campo appena tolto.
 */
export async function ereditaSerata<T extends DocConcerti>(ctx: MutationCtx, profileId: Id<"profiles">, doc: T, prima?: DocConcerti | null): Promise<T> {
  if (!(await haAmici(ctx, profileId))) return doc;
  let out = doc;
  for (const i of indici(doc)) {
    const f = fatti(doc, i);
    const p = primaDi(prima, doc, i);
    const mancano = FACOLTATIVI.filter(k => f[k] === undefined && p?.[k] === undefined);
    if (!mancano.length) continue;
    const altri = await compagni(ctx, profileId, f);
    const cambi: Cambi = {};
    for (const k of mancano) {
      const v = altri.map(x => fatti(x.entry, x.i)[k]).find(x => x !== undefined);
      if (v !== undefined) (cambi as Record<Facoltativo, unknown>)[k] = v;
    }
    if (Object.keys(cambi).length) out = applica(out, i, cambi);
  }
  return out;
}

/** Scrive i cambi sul concerto di un altro profilo, con la voce del sistema nel suo registro. */
async function scriviSuAltro(ctx: MutationCtx, x: Compagno, cambi: Cambi, evento: CambiEvento, chi: string) {
  const e = await ctx.db.get(x.entry._id);
  if (!e) return;
  const prima = fatti(e, x.i);
  const { _id, _creationTime, ...doc } = applica(e, x.i, cambi, evento);
  void _creationTime;
  const dopo = fatti(doc, x.i);
  const cambiati = [
    ...(prima.artist !== dopo.artist ? ["artist" as const] : []),
    ...(prima.date !== dopo.date ? ["giorno" as const] : []),
    ...FACOLTATIVI.filter(k => !uguale(prima[k], dopo[k])),
    ...(e.name !== doc.name ? ["name" as const] : []),
    ...(e.date !== doc.date && e.concerts ? ["dataEvento" as const] : []),
  ];
  if (!cambiati.length) return;
  await ctx.db.replace(_id, { ...doc, updatedAt: Date.now() });
  const nuovo = (await ctx.db.get(_id))!;
  const sistema = { profile: x.profilo, actor: { via: "sistema" as const, label: chi, userId: "" } };
  // un headliner che cambia giorno si porta dietro le sue aperture, come sempre
  if (nuovo.kind === "concert" && !nuovo.aperturaDiId && serataCambiata(e, nuovo) && (await apertureDi(ctx, _id)).length) {
    await allineaAperture(ctx, sistema as Owner, nuovo, nuovoBatch());
  }
  await logActivity(ctx, sistema, {
    op: "update", table: "entries", docId: _id,
    summary: `serata allineata da ${chi} (${cambiati.map(k => NOMI_CAMPI[k]).join(", ")}): ${dopo.artist} (${dopo.date})`,
    before: istantanea(e), after: istantanea(nuovo),
  });
}

/** I cambi di un concerto tra prima e dopo la scrittura (null = tolto). */
function cambiTra(p: Fatti, f: Fatti): Cambi {
  const cambi: Cambi = {};
  if (p.artist !== f.artist) cambi.artist = f.artist;
  if (p.date !== f.date) cambi.giorno = f.date;
  for (const k of FACOLTATIVI) if (!uguale(p[k], f[k])) (cambi as Record<Facoltativo, unknown>)[k] = f[k] ?? null;
  return cambi;
}

/** I fatti facoltativi che il concerto ha (per un concerto nuovo, o appena diventato «insieme»). */
function presenti(f: Fatti): Cambi {
  const cambi: Cambi = {};
  for (const k of FACOLTATIVI) if (f[k] !== undefined) (cambi as Record<Facoltativo, unknown>)[k] = f[k];
  return cambi;
}

/**
 * Dopo la scrittura di un concerto (`prima` null se è nuovo): porta ai
 * compagni i fatti della serata che sono cambiati. I compagni si cercano
 * con giorno e artista di prima e, se sono cambiati, anche con quelli nuovi.
 */
export async function propagaSerata(ctx: MutationCtx, profilo: Doc<"profiles">, prima: DocConcerti | null, dopo: DocConcerti) {
  if (!(await haAmici(ctx, profilo._id))) return;
  const chi = `@${profilo.handle ?? "?"}`;
  const evento: CambiEvento = {};
  if (dopo.concerts && prima?.concerts) {
    if (dopo.name !== undefined && dopo.name !== prima.name) evento.name = dopo.name;
    if (dopo.date !== prima.date) evento.date = { prima: prima.date, dopo: dopo.date };
  }
  for (const i of indici(dopo)) {
    const f = fatti(dopo, i);
    const p = primaDi(prima, dopo, i);
    const chiaveCambiata = !!p && chiaveSerata(p.date, p.artist) !== chiaveSerata(f.date, f.artist);
    const conCambiato = !!p && p.with.join() !== f.with.join();
    // nuovo, o appena diventato «insieme» (nuovi compagni, o una serata nuova): porta anche quello che ha
    const cambi: Cambi = !p ? presenti(f) : { ...(conCambiato || chiaveCambiata ? presenti(f) : {}), ...cambiTra(p, f) };
    if (!Object.keys(cambi).length && !evento.name && !evento.date) continue;
    const trovati = new Map<string, Compagno>();
    for (const x of await compagni(ctx, profilo._id, { ...(p ?? f), with: f.with })) trovati.set(`${x.entry._id}:${x.i}`, x);
    if (chiaveCambiata) for (const x of await compagni(ctx, profilo._id, f)) trovati.set(`${x.entry._id}:${x.i}`, x);
    for (const x of trovati.values()) await scriviSuAltro(ctx, x, cambi, x.entry.concerts ? evento : {}, chi);
  }
}

/**
 * Appena collegati `a` e `b`: sulle serate vissute insieme, dove uno solo
 * dei due ha posizione, tour o ospiti li prende anche l'altro (voce del
 * sistema a nome di chi ce li aveva). Valori diversi restano come sono.
 */
export async function allineaAlCollegamento(ctx: MutationCtx, a: Doc<"profiles">, b: Doc<"profiles">) {
  const latoA = await latoVerso(ctx, a._id, b._id);
  const latoB = await latoVerso(ctx, b._id, a._id);
  if (!latoA || !latoB) return;
  const diB = new Map<string, { e: Doc<"entries">; i: Indice }[]>();
  for (const e of await entriesDi(ctx, b._id)) {
    for (const i of indici(e)) {
      const f = fatti(e, i);
      const k = chiaveSerata(f.date, f.artist);
      diB.set(k, [...(diB.get(k) ?? []), { e, i }]);
    }
  }
  for (const ea of await entriesDi(ctx, a._id)) {
    for (const ia of indici(ea)) {
      const { date, artist } = fatti(ea, ia);
      for (const { e: eb, i: ib } of diB.get(chiaveSerata(date, artist)) ?? []) {
        // rilette: un festival può avere più concerti allineati di fila
        const fa = fatti((await ctx.db.get(ea._id)) ?? ea, ia);
        const fb = fatti((await ctx.db.get(eb._id)) ?? eb, ib);
        if (!insieme(fa, latoA.personId, fb, latoB.personId)) continue;
        const aB: Cambi = {};
        const bA: Cambi = {};
        for (const k of FACOLTATIVI) {
          if (fa[k] !== undefined && fb[k] === undefined) (aB as Record<Facoltativo, unknown>)[k] = fa[k];
          else if (fb[k] !== undefined && fa[k] === undefined) (bA as Record<Facoltativo, unknown>)[k] = fb[k];
        }
        if (Object.keys(aB).length) await scriviSuAltro(ctx, { profilo: b, entry: eb, i: ib }, aB, {}, `@${a.handle}`);
        if (Object.keys(bA).length) await scriviSuAltro(ctx, { profilo: a, entry: ea, i: ia }, bA, {}, `@${b.handle}`);
      }
    }
  }
}
