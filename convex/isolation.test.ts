/* Isolamento (PIANO §4.7.5), generato dal registro: ogni funzione del
   proprietario che prende id viene chiamata come B con gli id di A e deve
   rispondere solo `not_found` o `unauthorized`; quelle senza id agiscono
   solo su B. Le `oracoloOnly` (la scheda dell'Oracolo) la sessione le
   chiama come Oracolo (`as: "oracolo"`); un agente riceve `solo_oracolo`.
   Alla fine i dati di A sono identici. */

import { afterEach, describe, expect, it, vi } from "vitest";
import { codiceDi } from "./lib/errors.ts";
import { trovaTutti } from "./lib/agentToken.ts";
import { registro } from "./test.registry.ts";
import { nuovaRichiestaConsenso, nuovoClientOAuth, nuovoTokenOAuth } from "./test.authFinto.ts";
import { conProfilo, setup, venue, type T } from "./test.setup";
import { api } from "./_generated/api";

/** Input delle funzioni admin (vista admin): tutte vanno chiamate, con dati di A. */
const INPUT_ADMIN: Record<string, unknown> = {
  "admin:profili": {},
  "admin:profilo": { handle: "utente-a" },
  "admin:registraAccesso": { vista: "profilo", handle: "utente-a" },
};

/** Input con gli id di A, per funzione. `null` = la funzione non prende id. */
function inputCon(ids: Record<string, string>): Record<string, unknown | null> {
  return {
    "profiles:get": null,
    "profiles:update": null,
    "profiles:setTheme": null,
    "profiles:setOnboardingStep": null,
    "people:list": null,
    "people:add": null,
    "people:rename": { id: ids.person, name: "Preso" },
    "people:merge": { from: ids.person, into: ids.person2 },
    "people:remove": { id: ids.person, confirm: true },
    "departures:list": null,
    "departures:add": null,
    "departures:rename": { id: ids.departure, name: "Presa" },
    "departures:remove": { id: ids.departure, confirm: true },
    "departures:confirmAddress": { departureId: ids.departure, indice: 0 },
    "gifters:list": null,
    "gifters:add": null,
    "gifters:update": { id: ids.gifter, label: "Preso" },
    "gifters:remove": { id: ids.gifter, confirm: true },
    "wishlist:list": null,
    "wishlist:set": null,
    "venues:createFromCandidate": null,
    "geo:searchVenue": null,
    "geo:cercaIndirizzoVenue": null,
    "geo:geocodeDeparture": { departureId: ids.departure, address: "Via dei Canarini 7, Genova" },
    "entries:list": null,
    "entries:get": { id: ids.entry },
    "entries:add": null,
    "entries:update": { id: ids.entry, patch: { artist: "Preso" } },
    "entries:updateMany": { updates: [{ id: ids.entry, patch: { artist: "Preso" } }] },
    "entries:salvaScheda": { proposta: { id: ids.entry, voto: 3 } },
    "entries:remove": { id: ids.entry, confirm: true },
    "activity:list": null,
    "activity:undo": { activityId: ids.activity },
    // traguardo 5
    "departures:addresses": null,
    "gifters:dettagli": null,
    "gifters:generateLogoUploadUrl": { id: ids.gifter },
    "gifters:setLogo": { id: ids.gifter, storageId: null },
    "gifters:setLogoFromUrl": { id: ids.gifter, url: null },
    "entries:venueCatalogo": null,
    "style:consumeThemeGeneration": null,
    "style:setExtra": null,
    "account:esporta": null,
    "account:elimina": null,
    "account:dettagli": null,
    // T7
    "agents:list": null,
    "agents:createApiKey": null,
    "agents:revokeApiKey": { id: ids.apikey },
    "agents:revokeOAuthClient": { clientId: ids.clientId },
    "agents:consenso": { consentCode: ids.consentCode },
    "agents:stats": null,
    "importer:preview": null,
    "importer:apply": null,
    // T6
    "chat:myThreads": null,
    "chat:myThread": { threadId: ids.thread },
    // foto dei concerti
    "foto:dellEvento": { entryId: ids.entry },
    "foto:conteggi": null,
    "foto:urlCaricamento": { entryId: ids.entry },
    "foto:aggiungi": { entryId: ids.entry, file: ids.file, miniatura: ids.miniatura },
    "foto:sposta": { id: ids.foto, verso: "dopo" },
    "foto:togli": { id: ids.foto, confirm: true },
    "foto:link": { id: ids.entry },
    // amici (DECISIONI «Amici»): B non è collegato ad A, e un token inventato non apre nessun invito
    "amici:stato": null,
    "amici:creaInvito": { personId: ids.person },
    "amici:annullaInvito": { personId: ids.person },
    "amici:scollega": { personId: ids.person },
    "amici:invito": { token: "x".repeat(43) },
    "amici:accettaInvito": { token: "x".repeat(43), nome: "Preso" },
    "amici:proposte": null,
    "amici:accettaProposta": { entryId: ids.entry },
    "amici:scartaProposte": { entryIds: [ids.entry] },
  };
}

async function datiDi(t: T, profileId: string) {
  return await t.run(async ctx => {
    const out: Record<string, unknown[]> = {};
    for (const tab of ["people", "departures", "gifters", "entries", "wishlist", "activity", "foto"] as const) {
      out[tab] = (await ctx.db.query(tab).collect()).filter(d => (d as { profileId: string }).profileId === profileId);
    }
    out.profile = [await ctx.db.get(profileId as never)];
    return out;
  });
}

/** Le chiavi e i token di A nel componente Better Auth (non devono cambiare). */
const authDi = (t: T) => t.run(async ctx => [
  ...(await trovaTutti(ctx, "apikey", [{ field: "referenceId", value: "u-a" }])),
  ...(await trovaTutti(ctx, "oauthAccessToken", [{ field: "userId", value: "u-a" }])),
]);

describe("isolamento tra profili", () => {
  it("B (sessione, API key o token OAuth) con gli id di A ottiene solo not_found/unauthorized (solo_dashboard o solo_oracolo per un agente) e A resta invariata", async () => {
    const t = setup();
      const a = await conProfilo(t, "u-a", "utente-a");
    const b = await conProfilo(t, "u-b", "utente-b");
    await venue(t, "Fabrique", "Milano", 9.25, 45.45);
    const person = (await a.as.mutation(api.people.add, { input: { name: "Marco R." } })).id;
    const person2 = (await a.as.mutation(api.people.add, { input: { name: "Lu" } })).id;
    const departure = (await a.as.mutation(api.departures.add, { input: { name: "Casa" } })).id;
    const gifter = (await a.as.mutation(api.gifters.add, { input: { label: "Amici" } })).id;
    const entry = (await a.as.mutation(api.entries.add, { input: { kind: "concert", date: "01/01/2026", artist: "X", venue: "Fabrique", city: "Milano", with: ["Lu"], from: "Casa" } })).id;
    const activity = (await a.as.query(api.activity.list, {})).voci[0].id;
    const apikey = (await a.as.mutation(api.agents.createApiKey, { input: { nome: "A" } })).id;
    await nuovoClientOAuth(t, "client-a");
    await nuovoTokenOAuth(t, "u-a", "client-a");
    const consentCode = await nuovaRichiestaConsenso(t, "u-a", "client-a");
    const thread = "privato-di-a";
    await t.run(async ctx => {
      await ctx.db.insert("chatThreads", { profileId: a.profileId, threadId: thread, visibility: "proprietario", title: "Chat", messages: [{ role: "user", content: "ciao" }], updatedAt: Date.now(), expiresAt: Date.now() + 86_400_000 });
    });
    const { foto, file, miniatura } = await t.run(async ctx => {
      const blob = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], { type: "image/jpeg" });
      const [f, m] = [await ctx.storage.store(blob()), await ctx.storage.store(blob())];
      const id = await ctx.db.insert("foto", { profileId: a.profileId, entryId: entry as never, file: f, miniatura: m, larghezza: 10, altezza: 10, ordine: 0, createdAt: Date.now() });
      return { foto: id as string, file: f as string, miniatura: m as string };
    });
    const ids = { person, person2, departure, gifter, entry, activity, apikey, clientId: "client-a", consentCode, thread, foto, file, miniatura };
    const prima = await datiDi(t, a.profileId);
    const authPrima = await authDi(t);
    // B come agente: una sua API key e un suo token OAuth
    const chiaveB = (await b.as.mutation(api.agents.createApiKey, { input: { nome: "B" } })).chiave;
    await nuovoClientOAuth(t, "client-b");
    const tokenB = await nuovoTokenOAuth(t, "u-b", "client-b");

    const tabella = inputCon(ids);
    const owner = registro().filter(f => f.meta?.kind === "owner");
    // ogni funzione del proprietario è classificata qui (una nuova va aggiunta)
    expect(owner.map(f => f.path).filter(p => !(p in tabella))).toEqual([]);

    const attori = [
      { nome: "sessione", chi: b.as, extra: {}, ammessi: ["not_found", "unauthorized"] },
      { nome: "API key", chi: t, extra: { agentToken: chiaveB }, ammessi: ["not_found", "unauthorized", "solo_dashboard", "solo_oracolo"] },
      { nome: "OAuth", chi: t, extra: { agentToken: tokenB }, ammessi: ["not_found", "unauthorized", "solo_dashboard", "solo_oracolo"] },
    ];
    for (const { nome, chi, extra, ammessi } of attori) {
      for (const f of owner) {
        const input = tabella[f.path];
        if (input === null) continue;
        const fn = f.fn as never;
        // la sessione arriva alle funzioni dell'Oracolo come Oracolo, così prova davvero gli id di A
        const args = { ...extra, ...(nome === "sessione" && f.meta?.oracoloOnly ? { as: "oracolo" } : {}), input };
        let codice = "ok";
        try {
          if (f.fn.isQuery) await chi.query(fn, args);
          else if (f.fn.isMutation) await chi.mutation(fn, args);
          else await chi.action(fn, args);
        } catch (e) {
          codice = codiceDi(e) ?? "altro";
        }
        expect(ammessi, `${nome}: ${f.path} → ${codice}`).toContain(codice);
      }
    }
    expect(await datiDi(t, a.profileId)).toEqual(prima);
    expect(await authDi(t)).toEqual(authPrima);
  });
});

describe("isolamento delle funzioni admin", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("chi non è in ADMIN_USER_IDS (sessione, sessione come Oracolo, API key, token OAuth, anonimo) riceve solo not_found, anche un token dell'admin", async () => {
    const t = setup();
    vi.stubEnv("ADMIN_USER_IDS", "u-admin");
    const admin = await conProfilo(t, "u-admin", "utente-admin");
    const a = await conProfilo(t, "u-a", "utente-a");
    await a.as.mutation(api.people.add, { input: { name: "Lu" } });
    const prima = await datiDi(t, a.profileId);
    const chiaveA = (await a.as.mutation(api.agents.createApiKey, { input: { nome: "A" } })).chiave;
    const chiaveAdmin = (await admin.as.mutation(api.agents.createApiKey, { input: { nome: "Admin" } })).chiave;
    await nuovoClientOAuth(t, "client-admin");
    const tokenAdmin = await nuovoTokenOAuth(t, "u-admin", "client-admin");

    const fns = registro().filter(f => f.meta?.kind === "admin");
    expect(fns.map(f => f.path).filter(p => !(p in INPUT_ADMIN))).toEqual([]);
    const attori = [
      { nome: "sessione", chi: a.as, extra: {} },
      { nome: "sessione come Oracolo", chi: a.as, extra: { as: "oracolo" } },
      { nome: "API key", chi: t, extra: { agentToken: chiaveA } },
      { nome: "anonimo", chi: t, extra: {} },
      { nome: "admin come Oracolo", chi: admin.as, extra: { as: "oracolo" } },
      { nome: "API key dell'admin", chi: t, extra: { agentToken: chiaveAdmin } },
      { nome: "token OAuth dell'admin", chi: t, extra: { agentToken: tokenAdmin } },
      { nome: "sessione dell'admin con un token", chi: admin.as, extra: { agentToken: chiaveAdmin } },
    ];
    for (const { nome, chi, extra } of attori) {
      for (const f of fns) {
        const args = { ...extra, input: INPUT_ADMIN[f.path] };
        let codice = "ok";
        try {
          if (f.fn.isQuery) await chi.query(f.fn as never, args);
          else await chi.mutation(f.fn as never, args);
        } catch (e) {
          codice = codiceDi(e) ?? "altro";
        }
        expect(codice, `${nome}: ${f.path}`).toBe("not_found");
      }
    }
    // la sessione dell'admin, da sola, passa
    for (const f of fns) {
      const args = { input: INPUT_ADMIN[f.path] };
      if (f.fn.isQuery) await admin.as.query(f.fn as never, args);
      else await admin.as.mutation(f.fn as never, args);
    }
    expect(await datiDi(t, a.profileId)).toEqual(prima);
  });
});
