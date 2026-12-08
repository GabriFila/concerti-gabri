/* ──────────────────────────────────────────────────────────────
   Gli ospiti (DECISIONI «Ospiti»), su un concerto di prova di gabrifila:
   - /modifica: nel pannello del concerto il campo «Ospiti» aggiunge e
     toglie chip (Invio o «Aggiungi»); il salvataggio li scrive;
   - pagina pubblica: gli ospiti sotto l'artista nell'archivio, uno per riga (anche
     cercando l'ospite) e la card «Gli ospiti sul palco» (sec-ospiti) con
     il palco di chi.
   Schermate in e2e-shots/ospiti/. Alla fine gabrifila torna com'era.
   ────────────────────────────────────────────────────────────── */

import { join } from "node:path";
import { accediComeGabrifila } from "./helpers/auth.ts";
import { convexRun } from "./helpers/convex.ts";
import { vaiA } from "./helpers/modifica.ts";
import { expect, test } from "./helpers/test.ts";

const PROVA = "Canarino con ospiti";
const SHOTS = join(process.cwd(), "e2e-shots", "ospiti");

/** Toglie il concerto di prova (anche rimasto da una run interrotta). */
function pulisci(): void {
  const page = convexRun<{ entries: { _id: string; artist?: string }[] } | null>("pages:byHandle", { handle: "gabrifila" });
  for (const e of page?.entries ?? []) if (e.artist === PROVA) convexRun("devtools:removeEntry", { handle: "gabrifila", entryId: e._id });
}

test.describe("ospiti", { tag: "@sessione" }, () => {
  test.describe.configure({ mode: "serial" });
  test.beforeAll(({}, info) => {
    test.skip(info.project.name !== "desktop", "una volta sola, in locale");
    pulisci();
    convexRun("devtools:addEntry", { handle: "gabrifila", entry: { kind: "concert", date: "2025-11-12", artist: PROVA, venue: "Alcatraz", city: "Milano", with: [], voto: 4 } });
  });
  test.afterAll(({}, info) => {
    if (info.project.name === "desktop") pulisci();
  });

  test("dal pannello del concerto alla pagina pubblica", async ({ page }) => {
    test.setTimeout(120_000);
    await accediComeGabrifila(page);
    await page.goto("/gabrifila/modifica");
    await vaiA(page, "concerti");
    const concerti = page.locator("section#concerti");
    await concerti.getByLabel("Cerca nei concerti").fill(PROVA);
    const riga = concerti.getByRole("list", { name: "Concerti e festival" }).getByRole("listitem").filter({ hasText: PROVA });
    await riga.getByRole("button", { name: /^Modifica/ }).click();
    const di = page.getByRole("dialog", { name: "Modifica concerto" });

    const ospiti = di.getByRole("group", { name: "Ospiti" });
    // un combobox: propone gli ospiti già scritti in archivio
    const nome = ospiti.getByRole("combobox", { name: "Aggiungi un ospite" });
    await nome.fill("Iosonouncane");
    await nome.press("Enter");
    await nome.fill("  Daniela   Pes ");
    await ospiti.getByRole("button", { name: "Aggiungi" }).click();
    // lo stesso nome con altre maiuscole non si aggiunge due volte
    await nome.fill("iosonouncane");
    await nome.press("Enter");
    await nome.fill("Da togliere");
    await nome.press("Enter");
    const chips = ospiti.getByRole("list", { name: "Ospiti" }).getByRole("listitem");
    await expect(chips).toHaveText(["Iosonouncane×", "Daniela Pes×", "Da togliere×"]);
    await ospiti.getByRole("button", { name: "Togli Da togliere" }).click();
    await expect(chips).toHaveText(["Iosonouncane×", "Daniela Pes×"]);
    await ospiti.scrollIntoViewIfNeeded();
    await di.screenshot({ path: `${SHOTS}/1-pannello.png` });
    await di.getByRole("button", { name: "Salva", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Concerto modificato" })).toBeVisible();

    // la pagina pubblica: archivio (anche cercando l'ospite) e la card
    await page.goto("/gabrifila/dati");
    const archivio = page.locator("#sec-archivio");
    await archivio.getByRole("textbox", { name: "Cerca" }).fill("Daniela Pes");
    const r = archivio.locator("tbody tr").filter({ hasText: PROVA });
    await expect(r.locator("td.artist .cospiti")).toHaveText(["Iosonouncane", "Daniela Pes"]);
    await r.screenshot({ path: `${SHOTS}/2-archivio.png` });

    const card = page.locator("#sec-ospiti");
    await expect(card.getByRole("heading", { name: "Gli ospiti sul palco" })).toBeVisible();
    const voce = card.locator(".touritem").filter({ hasText: "Iosonouncane" });
    await expect(voce).toContainText("12/11/2025");
    await expect(voce).toContainText(`sul palco di ${PROVA} · Alcatraz · Milano`);
    await card.scrollIntoViewIfNeeded();
    await card.screenshot({ path: `${SHOTS}/3-card.png` });
  });
});
