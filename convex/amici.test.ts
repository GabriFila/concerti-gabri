/* Amici (DECISIONI «Amici»): invito, collegamento a due lati, proposte
   calcolate al volo, pagina pubblica, scollegare, persone collegate
   protette, account eliminato. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { chiaveSerata } from "../shared/lib/amici.ts";
import { codiceDi } from "./lib/errors.ts";
import { conProfilo, setup, venue, type T } from "./test.setup";

const codice = async (p: Promise<unknown>) => {
  try {
    await p;
    return "ok";
  } catch (e) {
    return codiceDi(e);
  }
};

/** A (utente-a) ha «Marco R.», che sarà B (utente-b); tre serate con lui, una senza. */
async function base(t: T) {
  const a = await conProfilo(t, "u-a", "utente-a", { displayName: "Gabri Rossi" });
  const b = await conProfilo(t, "u-b", "utente-b", { displayName: "Marco" });
  await venue(t, "Fabrique", "Milano", 9.25, 45.45);
  const marco = (await a.as.mutation(api.people.add, { input: { name: "Marco R." } })).id;
  await a.as.mutation(api.people.add, { input: { name: "Lu" } });
  const add = (input: Record<string, unknown>) => a.as.mutation(api.entries.add, { input: { venue: "Fabrique", city: "Milano", ...input } as never });
  const vasco = (await add({ kind: "concert", date: "03/06/2025", artist: "Vasco Rossi", tour: "Vasco Live", with: ["Marco R.", "Lu"], cost: 80, voto: 5 })).id;
  await add({ kind: "concert", date: "10/10/2025", artist: "Verdena", with: ["Lu"] });
  const fest = (await add({
    kind: "festival", name: "MI AMI", date: "23/05/2025",
    concerts: [{ artist: "Calcutta", with: ["Marco R."] }, { artist: "Coez", date: "24/05/2025", with: ["Marco R."] }, { artist: "Altri", with: ["Lu"] }],
  })).id;
  const unoSolo = (await add({
    kind: "festival", name: "Rock in Roma", date: "01/07/2025",
    concerts: [{ artist: "Muse", with: ["Marco R."] }, { artist: "Placebo", with: ["Lu"] }],
  })).id;
  const invita = async () => (await a.as.mutation(api.amici.creaInvito, { input: { personId: marco } })).token;
  return { a, b, marco, vasco, fest, unoSolo, invita };
}

async function collegati(t: T) {
  const x = await base(t);
  const token = await x.invita();
  await x.b.as.mutation(api.amici.accettaInvito, { input: { token, nome: "Gabri R." } });
  return x;
}

describe("amici: inviti e collegamenti", () => {
  it("B legge l'invito (chi invita, mai il soprannome) e lo accetta: due lati, registro su entrambi, invito consumato", async () => {
    const t = setup();
    const { a, b, marco, invita } = await base(t);
    const token = await invita();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect((await a.as.query(api.amici.stato, {})).persone).toEqual([{ personId: marco, invito: { scade: expect.any(Number) } }]);

    const letto = await b.as.query(api.amici.invito, { input: { token } });
    expect(letto).toMatchObject({ stato: "valido", da: { handle: "utente-a", displayName: "Gabri Rossi" }, persone: [], mio: "utente-b" });
    expect(JSON.stringify(letto)).not.toContain("Marco R.");

    expect(await b.as.mutation(api.amici.accettaInvito, { input: { token, nome: "Gabri R." } })).toEqual({ amico: { handle: "utente-a", displayName: "Gabri Rossi" } });
    expect((await a.as.query(api.amici.stato, {})).persone).toEqual([{ personId: marco, amico: { handle: "utente-b", displayName: "Marco" } }]);
    const sueB = (await b.as.query(api.people.list, {})).people;
    expect(sueB.map(p => p.name)).toEqual(["Gabri R."]);
    expect((await b.as.query(api.amici.stato, {})).persone).toEqual([{ personId: sueB[0].id, amico: { handle: "utente-a", displayName: "Gabri Rossi" } }]);

    // nel registro di tutti e due, non annullabile
    const vociA = (await a.as.query(api.activity.list, {})).voci;
    expect(vociA[0]).toMatchObject({ op: "collegamento", via: "sistema", annullabile: false });
    expect(await codice(a.as.mutation(api.activity.undo, { input: { activityId: vociA[0].id } }))).toBe("conflitto");
    const vociB = (await b.as.query(api.activity.list, {})).voci;
    expect(vociB[0]).toMatchObject({ op: "collegamento", via: "dashboard", annullabile: false });

    // monouso
    expect(await codice(b.as.query(api.amici.invito, { input: { token } }))).toBe("not_found");
    expect(await codice(b.as.mutation(api.amici.accettaInvito, { input: { token, nome: "Altro" } }))).toBe("not_found");
    // una persona collegata non riceve altri inviti
    expect(await codice(a.as.mutation(api.amici.creaInvito, { input: { personId: marco } }))).toBe("conflitto");
  });

  it("B sceglie una persona che ha già; il proprio invito, uno scaduto o uno sostituito non vanno", async () => {
    const t = setup();
    const { a, b, marco, invita } = await base(t);
    const gabri = (await b.as.mutation(api.people.add, { input: { name: "Gabri" } })).id;
    const vecchio = await invita();
    const token = await invita();
    expect(await codice(b.as.query(api.amici.invito, { input: { token: vecchio } }))).toBe("not_found");

    expect((await a.as.query(api.amici.invito, { input: { token } })).stato).toBe("tuo");
    expect(await codice(a.as.mutation(api.amici.accettaInvito, { input: { token, nome: "Io" } }))).toBe("conflitto");
    // il nome nuovo non può essere uno che c'è già
    expect(await codice(b.as.mutation(api.amici.accettaInvito, { input: { token, nome: "gabri" } }))).toBe("conflitto");
    // una persona di un altro profilo
    expect(await codice(b.as.mutation(api.amici.accettaInvito, { input: { token, personId: marco } }))).toBe("not_found");

    await b.as.mutation(api.amici.accettaInvito, { input: { token, personId: gabri } });
    expect((await b.as.query(api.amici.stato, {})).persone[0].personId).toBe(gabri);

    // scaduto
    const t2 = setup();
    const x = await base(t2);
    const tok = await x.invita();
    await t2.run(async ctx => {
      for (const i of await ctx.db.query("inviti").collect()) await ctx.db.patch(i._id, { expiresAt: Date.now() - 1 });
    });
    expect(await codice(x.b.as.query(api.amici.invito, { input: { token: tok } }))).toBe("not_found");
    // annullato
    const tok2 = await x.invita();
    await x.a.as.mutation(api.amici.annullaInvito, { input: { personId: x.marco } });
    expect(await codice(x.b.as.query(api.amici.invito, { input: { token: tok2 } }))).toBe("not_found");
    expect((await x.a.as.query(api.amici.stato, {})).persone).toEqual([]);
  });

  it("già collegati: un secondo invito dallo stesso profilo dice gia_collegati e non si accetta", async () => {
    const t = setup();
    const { a, b } = await collegati(t);
    const lu = (await a.as.query(api.people.list, {})).people.find(p => p.name === "Lu")!.id;
    const token = (await a.as.mutation(api.amici.creaInvito, { input: { personId: lu } })).token;
    expect((await b.as.query(api.amici.invito, { input: { token } })).stato).toBe("gia_collegati");
    expect(await codice(b.as.mutation(api.amici.accettaInvito, { input: { token, nome: "Altro" } }))).toBe("conflitto");
  });

  it("una persona collegata non si cancella né si unisce, nemmeno annullandone la creazione; scollegata sì", async () => {
    const t = setup();
    const { a, b, marco } = await collegati(t);
    const lu = (await a.as.query(api.people.list, {})).people.find(p => p.name === "Lu")!.id;
    expect(await codice(a.as.mutation(api.people.merge, { input: { from: marco, into: lu } }))).toBe("in_uso");
    const gabri = (await b.as.query(api.people.list, {})).people[0].id;
    expect(await codice(b.as.mutation(api.people.remove, { input: { id: gabri, confirm: true } }))).toBe("in_uso");
    const creata = (await b.as.query(api.activity.list, {})).voci.find(v => v.op === "create" && v.tabella === "people")!;
    expect(await codice(b.as.mutation(api.activity.undo, { input: { activityId: creata.id } }))).toBe("in_uso");

    // B scollega: spariscono entrambi i lati
    await b.as.mutation(api.amici.scollega, { input: { personId: gabri } });
    expect((await a.as.query(api.amici.stato, {})).persone).toEqual([]);
    expect((await b.as.query(api.amici.stato, {})).persone).toEqual([]);
    expect(await t.run(ctx => ctx.db.query("collegamenti").collect())).toEqual([]);
    expect(await codice(b.as.mutation(api.amici.scollega, { input: { personId: gabri } }))).toBe("not_found");
    await b.as.mutation(api.people.remove, { input: { id: gabri, confirm: true } });
  });
});

describe("amici: proposte", () => {
  it("B vede le serate di A con lui (un festival con due suoi concerti resta festival, con uno solo diventa un concerto), non le altre", async () => {
    const t = setup();
    const { b, vasco, fest, unoSolo } = await collegati(t);
    const { proposte } = await b.as.query(api.amici.proposte, {});
    expect(proposte.map(p => p.entryId)).toEqual([unoSolo, vasco, fest]);
    expect(proposte[1]).toEqual({
      entryId: vasco, da: { handle: "utente-a", displayName: "Gabri Rossi" }, sortKey: expect.any(Number), date: "03/06/2025",
      venue: "Fabrique", city: "Milano", concerti: [{ artist: "Vasco Rossi", tour: "Vasco Live", date: "03/06/2025" }],
    });
    expect(proposte[2]).toMatchObject({ festival: "MI AMI", concerti: [{ artist: "Calcutta" }, { artist: "Coez", giorno: "24/05/2025" }] });
    expect(proposte[0]).toMatchObject({ concerti: [{ artist: "Muse" }] });
    expect(proposte[0].festival).toBeUndefined();
    // niente biglietti, voti, compagni di A
    expect(JSON.stringify(proposte)).not.toMatch(/"Lu"|voto|cost/);
  });

  it("Aggiungi: il concerto arriva con lui in compagnia e senza i dati di A; la proposta sparisce; un festival resta festival", async () => {
    const t = setup();
    const { b, vasco, fest, unoSolo } = await collegati(t);
    const { id } = await b.as.mutation(api.amici.accettaProposta, { input: { entryId: vasco } });
    const mio = await b.as.query(api.entries.get, { input: { id } });
    expect(mio).toMatchObject({ kind: "concert", date: "03/06/2025", artist: "Vasco Rossi", tour: "Vasco Live", venue: "Fabrique", city: "Milano", with: ["Gabri R."] });
    expect(mio).not.toHaveProperty("cost");
    expect(mio).not.toHaveProperty("voto");
    expect(mio).not.toHaveProperty("from");
    // la serata ora c'è: un secondo Aggiungi lo dice
    expect(await codice(b.as.mutation(api.amici.accettaProposta, { input: { entryId: vasco } }))).toBe("conflitto");

    const f = await b.as.query(api.entries.get, { input: { id: (await b.as.mutation(api.amici.accettaProposta, { input: { entryId: fest } })).id } });
    expect(f).toMatchObject({ kind: "festival", name: "MI AMI", concerts: [{ artist: "Calcutta", with: ["Gabri R."] }, { artist: "Coez", date: "24/05/2025", with: ["Gabri R."] }] });
    const c = await b.as.query(api.entries.get, { input: { id: (await b.as.mutation(api.amici.accettaProposta, { input: { entryId: unoSolo } })).id } });
    expect(c).toMatchObject({ kind: "concert", artist: "Muse", date: "01/07/2025" });
    expect((await b.as.query(api.amici.proposte, {})).proposte).toEqual([]);

    // un Annulla toglie il concerto aggiunto, e la proposta torna
    const voce = (await b.as.query(api.activity.list, {})).voci.find(v => v.tabella === "entries" && v.riassunto.includes("Muse"))!;
    await b.as.mutation(api.activity.undo, { input: { activityId: voce.id } });
    expect((await b.as.query(api.amici.proposte, {})).proposte.map(p => p.entryId)).toEqual([unoSolo]);
  });

  it("una serata che B ha già (stesso giorno e artista) non si propone; Scarta le toglie per sempre", async () => {
    const t = setup();
    const { b, vasco, fest, unoSolo } = await collegati(t);
    await b.as.mutation(api.entries.add, { input: { kind: "concert", date: "03/06/2025", artist: "vasco rossi", venue: "Fabrique", city: "Milano" } });
    expect((await b.as.query(api.amici.proposte, {})).proposte.map(p => p.entryId)).toEqual([unoSolo, fest]);
    expect(await codice(b.as.mutation(api.amici.accettaProposta, { input: { entryId: vasco } }))).toBe("conflitto");

    expect(await b.as.mutation(api.amici.scartaProposte, { input: { entryIds: [fest, vasco] } })).toEqual({ scartate: 1 });
    expect((await b.as.query(api.amici.proposte, {})).proposte.map(p => p.entryId)).toEqual([unoSolo]);
    expect(await codice(b.as.mutation(api.amici.accettaProposta, { input: { entryId: fest } }))).toBe("not_found");
    expect(await codice(b.as.mutation(api.amici.scartaProposte, { input: { entryIds: [fest] } }))).toBe("not_found");
  });

  it("A non vede proposte di sé; senza collegamento niente proposte", async () => {
    const t = setup();
    const { a, b, vasco } = await base(t);
    expect((await b.as.query(api.amici.proposte, {})).proposte).toEqual([]);
    expect(await codice(b.as.mutation(api.amici.accettaProposta, { input: { entryId: vasco } }))).toBe("not_found");
    expect(await codice(a.as.mutation(api.amici.accettaProposta, { input: { entryId: vasco } }))).toBe("not_found");
  });
});

describe("amici: pagina pubblica", () => {
  it("la persona collegata porta l'handle dell'amico e le serate in comune; scollegata no", async () => {
    const t = setup();
    const { a, b, marco, vasco } = await collegati(t);
    const pagina = async (h: string) => (await t.query(api.pages.byHandle, { handle: h })) as { amici: { personId: string; handle: string; serate: string[] }[] };
    expect((await pagina("utente-a")).amici).toEqual([{ personId: marco, handle: "utente-b", serate: [] }]);
    // B non ha ancora usato «Gabri R.» in un concerto: sulla sua pagina niente
    expect((await pagina("utente-b")).amici).toEqual([]);

    await b.as.mutation(api.amici.accettaProposta, { input: { entryId: vasco } });
    expect((await pagina("utente-a")).amici[0].serate).toEqual([chiaveSerata("03/06/2025", "Vasco Rossi")]);
    expect((await pagina("utente-b")).amici).toEqual([{ personId: expect.any(String), handle: "utente-a", serate: [chiaveSerata("03/06/2025", "Vasco Rossi")] }]);

    // un amico ancora in onboarding non compare
    await t.run(async ctx => ctx.db.patch(b.profileId, { status: "onboarding" }));
    expect((await pagina("utente-a")).amici).toEqual([]);
    await t.run(async ctx => ctx.db.patch(b.profileId, { status: "active" }));

    await a.as.mutation(api.amici.scollega, { input: { personId: marco } });
    expect((await pagina("utente-a")).amici).toEqual([]);
  });
});

describe("amici: account eliminato", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("i collegamenti se ne vanno da tutte e due le parti, con inviti e proposte scartate", async () => {
    const t = setup();
    const { a, b, marco, fest } = await collegati(t);
    await b.as.mutation(api.amici.scartaProposte, { input: { entryIds: [fest] } });
    await a.as.mutation(api.amici.creaInvito, { input: { personId: (await a.as.query(api.people.list, {})).people.find(p => p.name === "Lu")!.id } });
    expect(await t.mutation(internal.account.eliminaDatiUtente, { authUserId: "u-b" })).toBe(true);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await t.run(ctx => ctx.db.query("collegamenti").collect())).toEqual([]);
    expect(await t.run(ctx => ctx.db.query("proposteScartate").collect())).toEqual([]);
    // la persona di A resta, scollegata (l'invito per Lu è di A e resta)
    expect((await a.as.query(api.people.list, {})).people.map(p => p.id)).toContain(marco);
    expect((await a.as.query(api.amici.stato, {})).persone.map(p => p.personId)).not.toContain(marco);
  });
});
