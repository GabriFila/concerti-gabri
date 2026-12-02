import { describe, expect, it } from "vitest";
import { ancoraSerata, chiaveSerata, concertiDi, insieme, serateDi } from "./amici.ts";
import { pageToDataset, type PaginaPubblica } from "./pageToDataset.ts";

describe("amici: la stessa serata", () => {
  it("chiave per giorno e artista, senza maiuscole e accenti", () => {
    expect(chiaveSerata("03/06/2025", "Vasco Rossi")).toBe(chiaveSerata("03/06/2025", "  vasco  rossi "));
    expect(chiaveSerata("03/06/2025", "Måneskin")).toBe(chiaveSerata("03/06/2025", "maneskin"));
    expect(chiaveSerata("03/06/2025", "Vasco Rossi")).not.toBe(chiaveSerata("04/06/2025", "Vasco Rossi"));
  });

  it("l'ancora della riga è un id HTML pulito, uguale sulle due pagine", () => {
    expect(ancoraSerata("30/03/2017", "2CELLOS")).toBe("serata-30-03-2017-2cellos");
    expect(ancoraSerata("01/07/2025", "Guns N' Roses")).toBe("serata-01-07-2025-guns-n-roses");
    expect(ancoraSerata("01/07/2025", "坂本龍一")).toBe("serata-01-07-2025-x");
  });

  it("le serate di un archivio: i concerti dei festival col loro giorno", () => {
    const entries = [
      { date: "03/06/2025", artist: "Vasco Rossi", with: ["p1"] },
      { date: "23/05/2025", concerts: [{ artist: "Calcutta", with: [] }, { artist: "Coez", date: "24/05/2025", with: ["p1"] }] },
    ];
    expect(concertiDi(entries[1])).toEqual([{ artist: "Calcutta", date: "23/05/2025", with: [] }, { artist: "Coez", date: "24/05/2025", with: ["p1"] }]);
    expect([...serateDi(entries)]).toEqual([
      chiaveSerata("03/06/2025", "Vasco Rossi"), chiaveSerata("23/05/2025", "Calcutta"), chiaveSerata("24/05/2025", "Coez"),
    ]);
  });

  it("insieme: stessa serata e almeno uno dei due mette l'altro in compagnia", () => {
    const a = { date: "03/06/2025", artist: "Vasco Rossi", with: ["marco"] };
    const b = { date: "03/06/2025", artist: "vasco rossi", with: [] as string[] };
    expect(insieme(a, "marco", b, "gabri")).toBe(true);
    expect(insieme({ ...a, with: [] }, "marco", { ...b, with: ["gabri"] }, "gabri")).toBe(true);
    expect(insieme({ ...a, with: ["lu"] }, "marco", b, "gabri")).toBe(false);
    expect(insieme(a, "marco", { ...b, date: "04/06/2025" }, "gabri")).toBe(false);
    expect(insieme(a, "marco", { ...b, artist: "Ligabue" }, "gabri")).toBe(false);
  });

  it("pageToDataset porta gli amici per nome della persona", () => {
    const page = {
      profile: { handle: "a", displayName: "A", forma: "n", theme: {}, layout: {}, extra: {} },
      entries: [], people: [{ _id: "p1", name: "Marco R." }], gifters: [], departures: [], venues: [], cities: [], wishlist: [],
      amici: [{ personId: "p1", handle: "marco", serate: ["k"] }, { personId: "sparita", handle: "x", serate: [] }],
    } as PaginaPubblica;
    expect(pageToDataset(page).amici).toEqual({ "Marco R.": { handle: "marco", serate: ["k"] } });
  });
});
