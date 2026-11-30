/* ──────────────────────────────────────────────────────────────
   Amici (DECISIONI «Amici»): i pezzi comuni a convex/amici.ts, alla
   pagina pubblica (pages.ts), alle persone (people.ts), ad Annulla
   (lib/activity.ts) e all'eliminazione dell'account (account.ts).

   - Un collegamento sono DUE righe di `collegamenti`, una per lato: la
     persona `personId` di `profileId` è il profilo `amicoId`. Nascono e
     se ne vanno sempre insieme.
   - Il token di un invito non si salva: solo il suo SHA-256.
   ────────────────────────────────────────────────────────────── */

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

type Ctx = QueryCtx | MutationCtx;

/** Il lato di un collegamento di questa persona, se è collegata. */
export async function collegamentoDiPersona(ctx: Ctx, personId: Id<"people">): Promise<Doc<"collegamenti"> | null> {
  return await ctx.db.query("collegamenti").withIndex("by_person", q => q.eq("personId", personId)).first();
}

/** I lati dei collegamenti di un profilo (una riga per amico). */
export async function collegamentiDi(ctx: Ctx, profileId: Id<"profiles">): Promise<Doc<"collegamenti">[]> {
  return await ctx.db.query("collegamenti").withIndex("by_profile_amico", q => q.eq("profileId", profileId)).collect();
}

/** Il lato di `profileId` verso `amicoId`, se i due sono collegati. */
export async function latoVerso(ctx: Ctx, profileId: Id<"profiles">, amicoId: Id<"profiles">): Promise<Doc<"collegamenti"> | null> {
  return await ctx.db.query("collegamenti").withIndex("by_profile_amico", q => q.eq("profileId", profileId).eq("amicoId", amicoId)).first();
}

/** Toglie i due lati del collegamento di cui `lato` è uno. Restituisce l'altro lato (se c'era). */
export async function togliCollegamento(ctx: MutationCtx, lato: Doc<"collegamenti">): Promise<Doc<"collegamenti"> | null> {
  const altro = await latoVerso(ctx, lato.amicoId, lato.profileId);
  await ctx.db.delete(lato._id);
  if (altro) await ctx.db.delete(altro._id);
  return altro;
}

/** Account eliminato: i suoi collegamenti (entrambi i lati), i suoi inviti e le sue proposte scartate. */
export async function cancellaAmiciDelProfilo(ctx: MutationCtx, profileId: Id<"profiles">) {
  for (const c of await collegamentiDi(ctx, profileId)) await ctx.db.delete(c._id);
  for (const c of await ctx.db.query("collegamenti").withIndex("by_amico", q => q.eq("amicoId", profileId)).collect()) await ctx.db.delete(c._id);
  for (const i of await ctx.db.query("inviti").withIndex("by_profile", q => q.eq("profileId", profileId)).collect()) await ctx.db.delete(i._id);
  for (const s of await ctx.db.query("proposteScartate").withIndex("by_profile_entry", q => q.eq("profileId", profileId)).collect()) await ctx.db.delete(s._id);
}

/** SHA-256 del token, in esadecimale. */
export async function hashToken(token: string): Promise<string> {
  const buf = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  return [...buf].map(b => b.toString(16).padStart(2, "0")).join("");
}

/** Un token nuovo: 32 byte casuali in base64url (43 caratteri, come `tokenInvito`). */
export function nuovoToken(): string {
  const buf = new Uint8Array(32);
  crypto.getRandomValues(buf);
  let bin = "";
  for (const b of buf) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Le entries di un profilo. */
export async function entriesDi(ctx: Ctx, profileId: Id<"profiles">): Promise<Doc<"entries">[]> {
  return await ctx.db.query("entries").withIndex("by_profile_sortKey", q => q.eq("profileId", profileId)).collect();
}

/**
 * I concerti di un evento a cui c'era la persona `personId`: artista, tour, ospiti,
 * giorno della serata (`date`) e, in un festival, il giorno proprio del
 * concerto se c'è (`giorno`). Un'apertura non si propone (data e venue sono
 * dell'headliner, che si propone per conto suo): [].
 */
export function concertiConPersona(e: Doc<"entries">, personId: Id<"people">) {
  if (e.aperturaDiId) return [];
  if (e.concerts) {
    return e.concerts.filter(c => c.with.includes(personId)).map(c => ({ artist: c.artist, tour: c.tour, ospiti: c.ospiti, date: c.date || e.date, giorno: c.date }));
  }
  return e.artist !== undefined && (e.with ?? []).includes(personId) ? [{ artist: e.artist, tour: e.tour, ospiti: e.ospiti, date: e.date, giorno: undefined }] : [];
}
