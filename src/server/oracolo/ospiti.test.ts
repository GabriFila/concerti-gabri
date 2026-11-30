/* query_concerts e gli ospiti (DECISIONI «Ospiti»): filtro `guest` e
   raggruppamento `groupBy: "guest"`, per concerto (anche nei festival). */

import { describe, expect, it } from "vitest";
import { buildDataset } from "../../../shared/lib/dataset.ts";
import type { Entry } from "../../../shared/model/concert.ts";
import { runConcertQuery } from "./query.ts";

const ds = buildDataset({
  entries: [
    { y: 2025, date: "18/10/2025", artist: "Verdena", venue: "Alcatraz", city: "Milano", with: [], ospiti: ["Iosonouncane"], voto: 5 },
    { y: 2025, date: "02/03/2025", artist: "Daniela Pes", venue: "Fabrique", city: "Milano", with: [], ospiti: ["Iosonouncane", "Paolo Angeli"], voto: 4 },
    { y: 2024, date: "01/02/2024", artist: "Calcutta", venue: "Forum", city: "Assago", with: [], voto: 3 },
    {
      y: 2026, date: "30–31/05/2026", venue: "Magnolia", city: "Segrate", name: "MI AMI 2026",
      concerts: [{ artist: "Gazzelle", with: [], ospiti: ["Fulminacci"] }, { artist: "Rares", with: [] }],
    },
  ] as Entry[],
});
const OGGI = 20261130;

describe("query_concerts: ospiti", () => {
  it("guest filtra per nome dell'ospite (sottostringa, senza maiuscole); i concerti senza ospiti non escono mai", () => {
    const r = runConcertQuery(ds, { guest: "iosono" }, OGGI);
    expect(r.count).toBe(2);
    expect(r.concerts.every(c => c.includes("ospiti: "))).toBe(true);
    expect(runConcertQuery(ds, { guest: "fulmin" }, OGGI).count).toBe(1);
    expect(runConcertQuery(ds, { guest: "nessuno" }, OGGI).count).toBe(0);
  });

  it("groupBy guest: una voce per ospite, i concerti senza ospiti fuori", () => {
    const r = runConcertQuery(ds, { groupBy: "guest" }, OGGI);
    const gruppi = Object.fromEntries((r.groups ?? []).map(g => [g.key, g.count]));
    expect(gruppi).toEqual({ Iosonouncane: 2, "Paolo Angeli": 1, Fulminacci: 1 });
  });
});
