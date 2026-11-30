import { describe, expect, it } from "vitest";
import { analizzaCsv, analizzaImport, analizzaJson, serveConferma, versoCsv } from "./import.ts";
import { COLONNE_CSV } from "./schema/importFormat.ts";
import { entryInput, type EntryInput } from "./schema/entry.ts";

const INTESTAZIONE = COLONNE_CSV.join(",");
const CANARINO = "Via dei Canarini 7, Genova";

/** Una riga CSV dalle colonne indicate (le altre vuote). */
const riga = (c: Partial<Record<(typeof COLONNE_CSV)[number], string>>) =>
  COLONNE_CSV.map(k => {
    const s = c[k] ?? "";
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(",");
const csv = (...righe: string[]) => [INTESTAZIONE, ...righe].join("\n");

const ENTRIES: EntryInput[] = [
  entryInput.parse({
    kind: "concert", date: "2026-07-24", artist: "Caparezza", tour: "Orbit Orbit Tour 2026", ospiti: ["Max Gazzè", "Diodato"], venue: "Arena del Mare", city: "Genova", with: ["Cami <3", "Lu"],
    voto: 5, vicinanza: 6, canzoniNote: "na", cost: 60.99, from: "Genova", comments: 'Serata "pazzesca", con virgole; e punti e virgola',
  }),
  entryInput.parse({
    kind: "festival", name: "MI AMI 2026", date: "21–24/05/2026", venue: "Idroscalo", city: "Milano", cost: 147.25, gift: true, giftFrom: "Amici",
    concerts: [{ artist: "Rares", date: "22/05/2026", with: [] }, { artist: "Patagarri", tour: "Estate 2026", with: ["Perla"], voto: 4, vicinanza: 3, canzoniNote: 2 }],
  }),
  entryInput.parse({ kind: "concert", date: "01/01/2027", artist: "Futuro", venue: "Fabrique", city: "Milano", accredito: true }),
];

describe("colonna tour", () => {
  it("un CSV senza la colonna tour (di prima del 2026-11-11) si importa ancora", () => {
    const vecchie = COLONNE_CSV.filter(c => c !== "tour");
    const testo = [vecchie.join(","), vecchie.map(c => ({ tipo: "concerto", data: "2025-03-01", artista: "Verdena", venue: "Alcatraz", citta: "Milano" })[c as "tipo"] ?? "").join(",")].join("\n");
    const a = analizzaCsv(testo);
    expect(a.errori).toEqual([]);
    expect(a.voci[0].entry).not.toHaveProperty("tour");
  });

  it("il tour va su ogni concerto, anche dentro un festival", () => {
    const a = analizzaCsv(csv(
      riga({ tipo: "concerto", data: "2025-03-01", artista: "Verdena", venue: "Alcatraz", citta: "Milano", tour: " Volevo magia tour " }),
      riga({ tipo: "festival", festival: "F", data: "2025-06-01", artista: "A", venue: "V", citta: "C", tour: "Tour A" }),
      riga({ tipo: "festival", festival: "F", data: "2025-06-01", artista: "B", venue: "V", citta: "C" }),
    ));
    expect(a.errori).toEqual([]);
    expect(a.voci[0].entry).toMatchObject({ tour: "Volevo magia tour" });
    const f = a.voci[1].entry as Extract<EntryInput, { kind: "festival" }>;
    expect(f.concerts.map(c => c.tour)).toEqual(["Tour A", undefined]);
  });
});

describe("colonna ospiti", () => {
  it("un CSV senza la colonna ospiti (di prima del 2026-11-30) si importa ancora", () => {
    const vecchie = COLONNE_CSV.filter(c => c !== "ospiti");
    const testo = [vecchie.join(","), vecchie.map(c => ({ tipo: "concerto", data: "2025-03-01", artista: "Verdena", venue: "Alcatraz", citta: "Milano" })[c as "tipo"] ?? "").join(",")].join("\n");
    const a = analizzaCsv(testo);
    expect(a.errori).toEqual([]);
    expect(a.voci[0].entry).not.toHaveProperty("ospiti");
  });

  it("nomi separati da ; su ogni concerto, anche dentro un festival", () => {
    const a = analizzaCsv(csv(
      riga({ tipo: "concerto", data: "2025-03-01", artista: "Verdena", venue: "Alcatraz", citta: "Milano", ospiti: " Iosonouncane ; Daniela Pes ;" }),
      riga({ tipo: "festival", festival: "F", data: "2025-06-01", artista: "A", venue: "V", citta: "C", ospiti: "Ospite A" }),
      riga({ tipo: "festival", festival: "F", data: "2025-06-01", artista: "B", venue: "V", citta: "C" }),
    ));
    expect(a.errori).toEqual([]);
    expect(a.voci[0].entry).toMatchObject({ ospiti: ["Iosonouncane", "Daniela Pes"] });
    const f = a.voci[1].entry as Extract<EntryInput, { kind: "festival" }>;
    expect(f.concerts.map(c => c.ospiti)).toEqual([["Ospite A"], undefined]);
  });
});

describe("colonna apertura_di", () => {
  it("un CSV di prima (senza tour né apertura_di) si importa ancora, senza aperture", () => {
    const vecchie = COLONNE_CSV.filter(c => c !== "tour" && c !== "apertura_di");
    const testo = [vecchie.join(","), vecchie.map(c => ({ tipo: "concerto", data: "2026-06-17", artista: "Temper City", venue: "Fiera Milano Live", citta: "Rho" })[c as "tipo"] ?? "").join(",")].join("\n");
    const a = analizzaCsv(testo);
    expect(a.errori).toEqual([]);
    expect(a.voci[0].entry).not.toHaveProperty("aperturaDi");
  });

  it("su un concerto è l'headliner; su un festival o verso sé stesso è un errore di riga", () => {
    const ok = analizzaCsv(csv(riga({ tipo: "concerto", data: "2026-06-17", artista: "Temper City", venue: "Fiera Milano Live", citta: "Rho", costo: "0", apertura_di: " Lewis Capaldi " })));
    expect(ok.errori).toEqual([]);
    expect(ok.voci[0].entry).toMatchObject({ kind: "concert", aperturaDi: "Lewis Capaldi", cost: 0 });
    const ko = analizzaCsv(csv(
      riga({ tipo: "festival", festival: "F", data: "2025-06-01", artista: "A", venue: "V", citta: "C", apertura_di: "B" }),
      riga({ tipo: "festival", festival: "F", data: "2025-06-01", artista: "B", venue: "V", citta: "C" }),
      riga({ tipo: "concerto", data: "2026-06-17", artista: "Lewis Capaldi", venue: "Fiera Milano Live", citta: "Rho", apertura_di: "lewis capaldi" }),
    ));
    expect(ko.errori.map(e => [e.riga, e.campo])).toEqual([[2, "apertura_di"], [4, "apertura_di"]]);
  });

  it("l'export la scrive in fondo e il reimport la ritrova", () => {
    const apre = entryInput.parse({ kind: "concert", date: "17/06/2026", artist: "Temper City", venue: "Fiera Milano Live", city: "Rho", cost: 0, aperturaDi: "Lewis Capaldi" });
    const testo = versoCsv([apre]);
    // apertura_di è la penultima colonna: dopo viene ospiti (vuota)
    expect(testo.split("\n")[1].endsWith(",Lewis Capaldi,")).toBe(true);
    expect(analizzaCsv(testo).voci.map(v => v.entry)).toEqual([apre]);
  });
});

describe("export reimportato", () => {
  it("CSV: stesso risultato", () => {
    const testo = versoCsv(ENTRIES);
    expect(testo.split("\n")[0]).toBe(INTESTAZIONE);
    const a = analizzaCsv(testo);
    expect(a.errori).toEqual([]);
    expect(a.righe).toBe(4); // il festival è una riga per concerto
    expect(a.voci.map(v => v.entry)).toEqual(ENTRIES);
    expect(a.voci.map(v => v.righe)).toEqual([[2], [3, 4], [5]]);
  });

  it("JSON: stesso risultato", () => {
    const a = analizzaJson(JSON.stringify(ENTRIES));
    expect(a.errori).toEqual([]);
    expect(a.voci.map(v => v.entry)).toEqual(ENTRIES);
  });

  it("CSV con ; come separatore (Excel italiano), colonne in un altro ordine e BOM", () => {
    const testo = "\uFEFFartista;tipo;data;venue;citta;con;costo\nX;concerto;01/02/2026;Fabrique;Milano;\"Lu;Cami\";39,50\n";
    const a = analizzaCsv(testo);
    expect(a.errori).toEqual([]);
    expect(a.voci[0].entry).toMatchObject({ kind: "concert", artist: "X", with: ["Lu", "Cami"], cost: 39.5 });
  });
});

describe("errori per riga", () => {
  it("riga, colonna e regola, mai il valore", () => {
    const a = analizzaCsv(
      csv(
        riga({ tipo: "concerto", data: "01/02/2026", artista: "Ok", venue: "V", citta: "C" }),
        riga({ tipo: "concerto", data: CANARINO, artista: "X", venue: "V", citta: "C" }),
        riga({ tipo: "concerto", data: "01/02/2026", artista: "X", venue: "V", citta: "C", voto: CANARINO, vicinanza: "9", costo: CANARINO }),
        riga({ tipo: CANARINO, data: "01/02/2026", artista: "X", venue: "V", citta: "C" }),
        riga({ tipo: "concerto", data: "01/02/2026", venue: "V", citta: "C" }),
      ),
    );
    expect(a.voci).toHaveLength(1);
    expect(a.errori.map(e => [e.riga, e.campo])).toEqual([
      [3, "data"],
      [4, "voto"],
      [4, "vicinanza"],
      [4, "costo"],
      [5, "tipo"],
      [6, "artista"],
    ]);
    expect(JSON.stringify(a.errori)).not.toContain("Canarini");
  });

  it("intestazione sbagliata o assente", () => {
    expect(analizzaCsv("a,b,c\n1,2,3").errori[0]).toMatchObject({ riga: 1 });
    expect(analizzaCsv("").errori).toHaveLength(1);
    expect(analizzaCsv(`${INTESTAZIONE},${CANARINO}`).errori[0].messaggio).not.toContain("Canarini");
  });

  it("JSON: non leggibile, non un array, elementi sbagliati con il loro indice", () => {
    expect(analizzaJson(`{${CANARINO}`).errori[0]).toMatchObject({ riga: 0 });
    expect(analizzaJson("{}").errori[0]).toMatchObject({ riga: 0 });
    const a = analizzaJson(JSON.stringify([ENTRIES[0], { kind: "concert", date: CANARINO }]));
    expect(a.voci).toHaveLength(1);
    expect(a.errori.every(e => e.riga === 2)).toBe(true);
    expect(JSON.stringify(a.errori)).not.toContain("Canarini");
  });
});

describe("festival raggruppati", () => {
  const f = (c: Partial<Record<(typeof COLONNE_CSV)[number], string>>) =>
    riga({ tipo: "festival", festival: "Rock in Roma", venue: "Ippodromo", citta: "Roma", data: "10–11/07/2026", ...c });

  it("stessi festival, venue e data = un festival, nell'ordine del file", () => {
    const a = analizzaCsv(
      csv(
        f({ artista: "A", data_concerto: "10/07/2026", costo: "80", con: "Lu;Cami <3" }),
        riga({ tipo: "concerto", data: "01/02/2026", artista: "Solo", venue: "V", citta: "C" }),
        f({ artista: "B", data_concerto: "11/07/2026" }),
        f({ artista: "C", festival: "Altro fest" }),
        f({ artista: "D", festival: "Altro fest" }),
      ),
    );
    expect(a.errori).toEqual([]);
    expect(a.voci.map(v => v.righe)).toEqual([[2, 4], [3], [5, 6]]);
    const rock = a.voci[0].entry;
    expect(rock).toMatchObject({ kind: "festival", name: "Rock in Roma", cost: 80, concerts: [{ artist: "A", with: ["Lu", "Cami <3"], date: "10/07/2026" }, { artist: "B" }] });
  });

  it("biglietto diverso nel gruppo, un festival di una riga sola, colonne da festival su un concerto", () => {
    const a = analizzaCsv(
      csv(
        f({ artista: "A", costo: "80" }),
        f({ artista: "B", costo: "90" }),
        f({ artista: "Solo", festival: "Uno solo" }),
        riga({ tipo: "concerto", data: "01/02/2026", artista: "X", venue: "V", citta: "C", festival: "Boh" }),
      ),
    );
    expect(a.voci).toEqual([]);
    expect(a.errori.map(e => [e.riga, e.campo])).toEqual([
      [2, "costo"],
      [4, "festival"],
      [5, "festival"],
    ]);
  });
});

describe("conferma sopra le 10 righe", () => {
  it("10 righe no, 11 sì (righe del file, non voci)", () => {
    expect(serveConferma(10)).toBe(false);
    expect(serveConferma(11)).toBe(true);
    const undici = csv(...Array.from({ length: 11 }, (_, i) => riga({ tipo: "concerto", data: `0${(i % 9) + 1}/03/2026`, artista: `A${i}`, venue: "V", citta: "C" })));
    const a = analizzaImport("csv", undici);
    expect(a.righe).toBe(11);
    expect(serveConferma(a.righe)).toBe(true);
  });
});
