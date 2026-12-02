/* ──────────────────────────────────────────────────────────────
   Amici (DECISIONI «Amici»): collegare una persona a un profilo e le
   proposte di concerti che ne nascono. Tutte `dashboardOnly`.

   - Collegare: dal pannello della persona (#persone) il proprietario crea
     un link d'invito (`creaInvito`, monouso, 7 giorni; si vede una volta
     sola). Chi lo apre da loggato (/invito#<token>) vede chi lo invita
     (`invito`) e accetta (`accettaInvito`) scegliendo chi è, tra le sue
     persone, chi lo invita (o creandola). Nascono i due lati in
     `collegamenti`; `scollega` li toglie entrambi, da tutte e due le parti.
     Nel registro: op `collegamento`, non annullabile.
   - Proposte: le serate dell'amico con la persona collegata a me che nel
     mio archivio non ci sono (stesso giorno e artista, shared/lib/amici.ts),
     tolte quelle che ho scartato. Si calcolano al volo (`proposte`), anche
     per le serate di prima del collegamento. `accettaProposta` aggiunge al
     mio archivio artista, tour, ospiti, giorno, venue e città, con me in compagnia
     della persona che è l'amico, e la posizione (lib/serataComune.ts):
     niente voto, canzoni note, biglietto, partenza, commento o foto, che
     sono di ognuno. Una volta aggiunta, la proposta sparisce da sola; poi
     i fatti della serata (posizione, tour, ospiti, giorno, artista)
     restano allineati, il resto no (DECISIONI «Serata comune»).
   - Mai fuori da qui: email, partenze, persone dell'amico (oltre a me),
     biglietti, commenti. Un amico vede solo cosa è già pubblico.
   ────────────────────────────────────────────────────────────── */

import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { chiaveSerata, serateDi } from "../shared/lib/amici.ts";
import { chiaveNome } from "../shared/lib/nomi.ts";
import {
  accettaInvitoInput, accettaPropostaInput, annullaInvitoInput, creaInvitoInput, DURATA_INVITO_MS, leggiInvitoInput, scartaProposteInput, scollegaInput,
} from "../shared/schema/amici.ts";
import { nessunInput } from "../shared/schema/campi.ts";
import { entryInput } from "../shared/schema/entry.ts";
import { inserisci } from "./entries.ts";
import {
  collegamentiDi, collegamentoDiPersona, concertiConPersona, entriesDi, hashToken, latoVerso, nuovoToken, togliCollegamento,
} from "./lib/amici.ts";
import { istantanea, logActivity } from "./lib/activity.ts";
import { internalMutation, ownerMutation, ownerQuery } from "./lib/builders.ts";
import { errore, parseInput } from "./lib/errors.ts";
import { getOwned, type Owner } from "./lib/owner.ts";
import { allineaAlCollegamento } from "./lib/serataComune.ts";
import { caricaRefs, campiDaInput, peopleOf } from "./lib/refs.ts";

/** Registrato, non annullabile (activity.ts OP_SENZA_ANNULLA). */
export const OP_COLLEGAMENTO = "collegamento";

const MOTIVO = "collegare due account è un consenso tra persone, non un'operazione degli agenti";

const pubblico = (p: Doc<"profiles">) => ({ handle: p.handle!, displayName: p.displayName ?? p.handle! });
const attivo = (p: Doc<"profiles"> | null): p is Doc<"profiles"> => !!p && p.status === "active" && !!p.handle;

/** La voce del registro sull'altro profilo: scrive il sistema, a nome di chi ha agito. */
const dalSistema = (profile: Doc<"profiles">, chi: Owner) => ({ profile, actor: { via: "sistema" as const, label: `@${chi.profile.handle}` } });

/* ── collegare ─────────────────────────────────────────────────── */

export const stato = ownerQuery({
  dashboardOnly: MOTIVO,
  input: nessunInput,
  handler: async (ctx, owner) => {
    const out = new Map<string, { personId: string; amico?: { handle: string; displayName: string }; invito?: { scade: number } }>();
    for (const c of await collegamentiDi(ctx, owner.profile._id)) {
      const amico = await ctx.db.get(c.amicoId);
      if (amico?.handle) out.set(c.personId, { personId: c.personId, amico: pubblico(amico) });
    }
    const ora = Date.now();
    for (const i of await ctx.db.query("inviti").withIndex("by_profile", q => q.eq("profileId", owner.profile._id)).collect()) {
      if (i.expiresAt <= ora || out.has(i.personId)) continue;
      out.set(i.personId, { personId: i.personId, invito: { scade: i.expiresAt } });
    }
    return { persone: [...out.values()] };
  },
});

async function invitiDellaPersona(ctx: MutationCtx, personId: Id<"people">) {
  return await ctx.db.query("inviti").withIndex("by_person", q => q.eq("personId", personId)).collect();
}

export const creaInvito = ownerMutation({
  dashboardOnly: MOTIVO,
  input: creaInvitoInput,
  handler: async (ctx, owner, { personId }) => {
    const p = await getOwned(ctx, owner, "people", personId);
    if (await collegamentoDiPersona(ctx, p._id)) throw errore("conflitto", "la persona è già collegata a un profilo: scollegala prima");
    // un link alla volta per persona: quello nuovo sostituisce il vecchio
    for (const i of await invitiDellaPersona(ctx, p._id)) await ctx.db.delete(i._id);
    const token = nuovoToken();
    const scade = Date.now() + DURATA_INVITO_MS;
    await ctx.db.insert("inviti", { profileId: owner.profile._id, personId: p._id, tokenHash: await hashToken(token), expiresAt: scade, createdAt: Date.now() });
    return { token, scade };
  },
});

export const annullaInvito = ownerMutation({
  dashboardOnly: MOTIVO,
  input: annullaInvitoInput,
  handler: async (ctx, owner, { personId }) => {
    const p = await getOwned(ctx, owner, "people", personId);
    for (const i of await invitiDellaPersona(ctx, p._id)) await ctx.db.delete(i._id);
    return { ok: true as const };
  },
});

/** L'invito valido di questo token, con chi lo manda; `not_found` se non c'è, è scaduto o è già servito. */
async function invitoDi(ctx: QueryCtx | MutationCtx, token: string) {
  const h = await hashToken(token);
  const invito = await ctx.db.query("inviti").withIndex("by_tokenHash", q => q.eq("tokenHash", h)).first();
  const da = invito && invito.expiresAt > Date.now() ? await ctx.db.get(invito.profileId) : null;
  const persona = invito ? await ctx.db.get(invito.personId) : null;
  if (!invito || !attivo(da) || !persona || (await collegamentoDiPersona(ctx, persona._id))) {
    throw errore("not_found", "invito scaduto, già usato o annullato: chiedine uno nuovo");
  }
  return { invito, da, persona };
}

export const invito = ownerQuery({
  dashboardOnly: MOTIVO,
  input: leggiInvitoInput,
  handler: async (ctx, owner, { token }) => {
    const { invito, da } = await invitoDi(ctx, token);
    const stato = da._id === owner.profile._id ? ("tuo" as const) : (await latoVerso(ctx, owner.profile._id, da._id)) ? ("gia_collegati" as const) : ("valido" as const);
    const collegate = new Set((await collegamentiDi(ctx, owner.profile._id)).map(c => c.personId as string));
    const persone = (await peopleOf(ctx, owner.profile._id)).filter(p => !collegate.has(p._id)).map(p => ({ id: p._id as string, name: p.name }));
    return { stato, da: pubblico(da), persone, scade: invito.expiresAt, mio: owner.profile.handle ?? null };
  },
});

export const accettaInvito = ownerMutation({
  dashboardOnly: MOTIVO,
  input: accettaInvitoInput,
  handler: async (ctx, owner, { token, personId, nome }) => {
    const { da, persona } = await invitoDi(ctx, token);
    const io = owner.profile;
    if (da._id === io._id) throw errore("conflitto", "è un tuo invito: mandalo alla persona che vuoi collegare");
    if (await latoVerso(ctx, io._id, da._id)) throw errore("conflitto", "siete già collegati");
    let mia: Doc<"people">;
    if (personId) {
      mia = await getOwned(ctx, owner, "people", personId);
      if (await collegamentoDiPersona(ctx, mia._id)) throw errore("conflitto", "questa persona è già collegata a un altro profilo", { campo: "personId" });
    } else {
      const n = nome!;
      if ((await peopleOf(ctx, io._id)).some(p => chiaveNome(p.name) === chiaveNome(n))) {
        throw errore("conflitto", "esiste già una persona con questo nome: sceglila dall'elenco", { campo: "nome" });
      }
      const id = await ctx.db.insert("people", { profileId: io._id, name: n });
      mia = (await ctx.db.get(id))!;
      await logActivity(ctx, owner, { op: "create", table: "people", docId: id, summary: `persona aggiunta: ${n}`, after: istantanea(mia) });
    }
    const ora = Date.now();
    await ctx.db.insert("collegamenti", { profileId: io._id, personId: mia._id, amicoId: da._id, createdAt: ora });
    await ctx.db.insert("collegamenti", { profileId: da._id, personId: persona._id, amicoId: io._id, createdAt: ora });
    for (const i of await invitiDellaPersona(ctx, persona._id)) await ctx.db.delete(i._id);
    // le serate vissute insieme: dove solo uno ha posizione, tour o ospiti, li prende anche l'altro (lib/serataComune.ts)
    await allineaAlCollegamento(ctx, io, da);
    await logActivity(ctx, owner, { op: OP_COLLEGAMENTO, table: "people", docId: mia._id, summary: `collegamento: ${mia.name} è @${da.handle}` });
    await logActivity(ctx, dalSistema(da, owner), { op: OP_COLLEGAMENTO, table: "people", docId: persona._id, summary: `collegamento: ${persona.name} è @${io.handle}` });
    return { amico: pubblico(da) };
  },
});

export const scollega = ownerMutation({
  dashboardOnly: MOTIVO,
  input: scollegaInput,
  handler: async (ctx, owner, { personId }) => {
    const p = await getOwned(ctx, owner, "people", personId);
    const lato = await collegamentoDiPersona(ctx, p._id);
    if (!lato) throw errore("not_found", "la persona non è collegata a nessun profilo");
    const amico = await ctx.db.get(lato.amicoId);
    const altro = await togliCollegamento(ctx, lato);
    await logActivity(ctx, owner, { op: OP_COLLEGAMENTO, table: "people", docId: p._id, summary: `scollegato: ${p.name} da @${amico?.handle ?? "?"}` });
    if (amico && altro) {
      const sua = await ctx.db.get(altro.personId);
      await logActivity(ctx, dalSistema(amico, owner), { op: OP_COLLEGAMENTO, table: "people", docId: altro.personId, summary: `scollegato: ${sua?.name ?? "?"} da @${owner.profile.handle}` });
    }
    return { ok: true as const };
  },
});

/** Cron: gli inviti scaduti. */
export const cleanupInviti = internalMutation({
  args: {},
  returns: v.null(),
  handler: async ctx => {
    for (const i of await ctx.db.query("inviti").withIndex("by_expires", q => q.lt("expiresAt", Date.now())).take(500)) await ctx.db.delete(i._id);
    return null;
  },
});

/* ── proposte ──────────────────────────────────────────────────── */

interface Proposta {
  entryId: string;
  da: { handle: string; displayName: string };
  sortKey: number;
  date: string;
  venue: string;
  city: string;
  /** Il nome del festival, se la proposta è un festival (≥2 concerti con me). */
  festival?: string;
  concerti: { artist: string; tour?: string; ospiti?: string[]; date: string; giorno?: string }[];
}

/**
 * Le proposte per me: per ogni amico, i suoi eventi con la persona che sono
 * io, senza aperture, senza quelli che ho già (stesso giorno e artista) e
 * senza gli scartati. Dalla più recente.
 */
async function proposteDi(ctx: QueryCtx | MutationCtx, io: Doc<"profiles">): Promise<{ proposta: Proposta; e: Doc<"entries">; mia: Id<"people"> }[]> {
  const mie = serateDi(await entriesDi(ctx, io._id));
  const scartate = new Set(
    (await ctx.db.query("proposteScartate").withIndex("by_profile_entry", q => q.eq("profileId", io._id)).collect()).map(s => s.entryId as string),
  );
  const out: { proposta: Proposta; e: Doc<"entries">; mia: Id<"people"> }[] = [];
  for (const lato of await collegamentiDi(ctx, io._id)) {
    const amico = await ctx.db.get(lato.amicoId);
    const suo = attivo(amico) ? await latoVerso(ctx, amico._id, io._id) : null;
    if (!amico || !suo) continue;
    for (const e of await entriesDi(ctx, amico._id)) {
      if (scartate.has(e._id)) continue;
      const concerti = concertiConPersona(e, suo.personId);
      if (!concerti.length || concerti.some(c => mie.has(chiaveSerata(c.date, c.artist)))) continue;
      const venue = await ctx.db.get(e.venueId);
      if (!venue) continue;
      out.push({
        e,
        mia: lato.personId,
        proposta: {
          entryId: e._id,
          da: pubblico(amico),
          sortKey: e.sortKey,
          date: concerti.length === 1 ? concerti[0].date : e.date,
          venue: venue.name,
          city: venue.city,
          ...(concerti.length > 1 && e.name ? { festival: e.name } : {}),
          concerti: concerti.map(c => ({ artist: c.artist, date: c.date, ...(c.tour ? { tour: c.tour } : {}), ...(c.ospiti?.length ? { ospiti: c.ospiti } : {}), ...(c.giorno ? { giorno: c.giorno } : {}) })),
        },
      });
    }
  }
  return out.sort((a, b) => b.proposta.sortKey - a.proposta.sortKey);
}

export const proposte = ownerQuery({
  dashboardOnly: MOTIVO,
  input: nessunInput,
  handler: async (ctx, owner) => ({ proposte: (await proposteDi(ctx, owner.profile)).map(p => p.proposta) }),
});

export const accettaProposta = ownerMutation({
  dashboardOnly: MOTIVO,
  input: accettaPropostaInput,
  handler: async (ctx, owner, { entryId }) => {
    const id = ctx.db.normalizeId("entries", entryId);
    const e = id ? await ctx.db.get(id) : null;
    const io = owner.profile;
    // l'evento di un amico, con me: altrimenti not_found (anche per un evento mio, che non si propone)
    const lato = e && e.profileId !== io._id ? await latoVerso(ctx, io._id, e.profileId) : null;
    const suo = e && lato ? await latoVerso(ctx, e.profileId, io._id) : null;
    const amico = e ? await ctx.db.get(e.profileId) : null;
    const concerti = e && suo ? concertiConPersona(e, suo.personId) : [];
    const scartata = e && (await ctx.db.query("proposteScartate").withIndex("by_profile_entry", q => q.eq("profileId", io._id).eq("entryId", e._id)).first());
    if (!e || !lato || !attivo(amico) || !concerti.length || scartata) throw errore("not_found", "proposta non trovata");
    const mie = serateDi(await entriesDi(ctx, io._id));
    if (concerti.some(c => mie.has(chiaveSerata(c.date, c.artist)))) throw errore("conflitto", "questa serata è già nel tuo archivio");
    const venue = await ctx.db.get(e.venueId);
    const persona = await ctx.db.get(lato.personId);
    if (!venue || !persona) throw errore("not_found", "proposta non trovata");
    const con = [persona.name];
    const input = parseInput(
      entryInput,
      concerti.length === 1
        ? { kind: "concert", date: concerti[0].date, artist: concerti[0].artist, ...(concerti[0].tour ? { tour: concerti[0].tour } : {}), ...(concerti[0].ospiti?.length ? { ospiti: concerti[0].ospiti } : {}), venue: venue.name, city: venue.city, with: con }
        : {
            kind: "festival",
            name: e.name ?? concerti[0].artist,
            date: e.date,
            venue: venue.name,
            city: venue.city,
            concerts: concerti.map(c => ({ artist: c.artist, ...(c.tour ? { tour: c.tour } : {}), ...(c.ospiti?.length ? { ospiti: c.ospiti } : {}), ...(c.giorno ? { date: c.giorno } : {}), with: con })),
          },
    );
    const refs = await caricaRefs(ctx, io._id);
    const campi = await campiDaInput(ctx, refs, input, owner);
    const { id: nuovo } = await inserisci(ctx, owner, campi);
    return { id: nuovo as string };
  },
});

export const scartaProposte = ownerMutation({
  dashboardOnly: MOTIVO,
  input: scartaProposteInput,
  handler: async (ctx, owner, { entryIds }) => {
    // solo le proposte che ci sono davvero: un id qualunque non lascia tracce
    const valide = new Set((await proposteDi(ctx, owner.profile)).map(p => p.proposta.entryId));
    let n = 0;
    for (const id of new Set(entryIds)) {
      if (!valide.has(id)) continue;
      await ctx.db.insert("proposteScartate", { profileId: owner.profile._id, entryId: id, createdAt: Date.now() });
      n++;
    }
    if (!n) throw errore("not_found", "proposta non trovata");
    return { scartate: n };
  },
});
