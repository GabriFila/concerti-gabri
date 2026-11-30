import { describe, expect, it } from "vitest";
import { flatConcerts, type Entry } from "../model/concert.ts";
import { haOspiti, ospitiPuliti, ospitiVisti, stessiOspiti } from "./ospiti.ts";

const C = (x: Partial<Entry> & { artist: string; date: string }): Entry =>
  ({ y: Number(x.date.slice(-4)), venue: "Alcatraz", city: "Milano", with: [], ...x }) as Entry;

const DATI: Entry[] = [
  C({ artist: "Verdena", date: "18/10/2025", ospiti: ["Iosonouncane"] }),
  C({ artist: "Calcutta", date: "01/02/2024" }),
  C({ artist: "Daniela Pes", date: "02/03/2025", ospiti: ["iosonouncane", "Paolo Angeli"], venue: "Fabrique" }),
  {
    y: 2026, date: "30–31/05/2026", venue: "Magnolia", city: "Segrate", name: "MI AMI 2026",
    concerts: [{ artist: "Gazzelle", with: [], ospiti: ["Fulminacci"], date: "30/05/2026" }, { artist: "Rares", with: [] }],
  } as Entry,
];

describe("ospitiPuliti", () => {
  it("toglie spazi, vuoti e doppioni (maiuscole e accenti a parte); nessuno = undefined", () => {
    expect(ospitiPuliti(["  Max  Gazzè ", "max gazze", "", "Diodato"])).toEqual(["Max Gazzè", "Diodato"]);
    expect(ospitiPuliti([" ", ""])).toBeUndefined();
    expect(ospitiPuliti(undefined)).toBeUndefined();
    expect(ospitiPuliti(null)).toBeUndefined();
  });

  it("stessiOspiti confronta gli elenchi puliti, in ordine e con la stessa grafia", () => {
    expect(stessiOspiti([" A", "B"], ["A", "B "])).toBe(true);
    expect(stessiOspiti(["a"], ["A"])).toBe(false);
    expect(stessiOspiti(["A", "B"], ["B", "A"])).toBe(false);
    expect(stessiOspiti([], undefined)).toBe(true);
  });
});

describe("ospitiVisti", () => {
  it("un ospite è una voce sola (per nome), dal più recente; le serate dalla più recente, col palco di chi", () => {
    const o = ospitiVisti(flatConcerts(DATI));
    expect(o.map(x => x.nome)).toEqual(["Fulminacci", "Iosonouncane", "Paolo Angeli"]);
    expect(o[1].serate.map(s => `${s.date} ${s.artist}`)).toEqual(["18/10/2025 Verdena", "02/03/2025 Daniela Pes"]);
    expect(o[0].serate).toEqual([{ artist: "Gazzelle", date: "30/05/2026", venue: "Magnolia", city: "Segrate", festival: "MI AMI 2026" }]);
  });

  it("senza ospiti niente elenco; haOspiti guarda anche i concerti dei festival", () => {
    expect(ospitiVisti(flatConcerts([DATI[1]]))).toEqual([]);
    expect(DATI.map(haOspiti)).toEqual([true, false, true, true]);
  });
});
