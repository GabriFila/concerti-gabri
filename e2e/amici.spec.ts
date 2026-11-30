/* ──────────────────────────────────────────────────────────────
   Amici (DECISIONI «Amici»), dall'inizio alla fine con due proprietari:
   A crea il link d'invito dal pannello della persona, B lo apre (il token
   sparisce dall'indirizzo), accetta con il soprannome suggerito, trova la
   serata tra le proposte di #concerti e la aggiunge; sulla pagina di A il
   nome porta dritto alla stessa serata nell'Archivio di B.
   Serve il login: tag @sessione. Le schermate vanno in e2e-shots/amici/.
   ────────────────────────────────────────────────────────────── */

import { idratata, nuovoProprietario } from "./helpers/auth.ts";
import { convexRun } from "./helpers/convex.ts";
import { strumento } from "./helpers/mcp.ts";
import { expect, test } from "./helpers/test.ts";

test.beforeEach(({}, info) => {
  test.skip(info.project.name === "mobile", "basta una volta: due account e un giro completo");
});

const SHOTS = "e2e-shots/amici";

test("invito, collegamento, proposta aggiunta e link alla stessa serata", { tag: "@sessione" }, async ({ browser, baseURL }) => {
  test.setTimeout(180_000);
  const pa = await (await browser.newContext()).newPage();
  const pb = await (await browser.newContext()).newPage();
  const a = await nuovoProprietario(pa, { nome: "Anna Bianchi" });
  const b = await nuovoProprietario(pb, { nome: "Marco" });
  const chiaveA = convexRun<{ chiave: string }>("agents:chiaveDiProva", { handle: a.handle, nome: "A" }).chiave;
  await strumento(baseURL, chiaveA, "add_person", { name: "Marco R." });
  await strumento(baseURL, chiaveA, "add_concert", { kind: "concert", date: "2025-05-10", artist: "Verdena", venue: "Fabrique", city: "Milano", with: ["Marco R."], voto: 5 });
  const personaA = (await strumento(baseURL, chiaveA, "list_people", {})).dati.people[0].id as string;

  // A: il link dal pannello della persona
  await pa.goto(`/${a.handle}/modifica#persone?apri=${personaA}`);
  await idratata(pa);
  await pa.getByRole("button", { name: "Crea il link d'invito" }).click();
  const link = (await pa.getByTestId("link-invito").textContent())!;
  expect(link).toMatch(/\/invito#[A-Za-z0-9_-]{43}$/);
  await pa.screenshot({ path: `${SHOTS}/1-invito-creato.png` });

  // B: apre il link, il token esce dall'indirizzo, accetta col soprannome suggerito
  await pb.goto(link);
  await expect(pb.getByRole("heading", { name: "Collegare le vostre pagine?" })).toBeVisible();
  expect(new URL(pb.url()).hash).toBe("");
  await expect(pb.getByLabel("Come chiami Anna Bianchi tra le tue persone")).toHaveValue("Anna B.");
  await pb.screenshot({ path: `${SHOTS}/2-invito-ricevuto.png` });
  await pb.getByRole("button", { name: "Collega" }).click();
  await expect(pb.getByRole("heading", { name: "Fatto" })).toBeVisible();

  // A: la persona ora porta la pastiglia con l'handle di B
  await pa.reload();
  await idratata(pa);
  await expect(pa.locator(".mf-riga-persona").filter({ hasText: "Marco R." }).getByText(`@${b.handle}`)).toBeVisible();
  await expect(pa.getByRole("button", { name: "Scollega" })).toBeVisible();

  // B: la proposta in #concerti, aggiunta; si apre il suo pannello
  await pb.goto(`/${b.handle}/modifica#concerti`);
  await idratata(pb);
  const riquadro = pb.getByRole("region", { name: "Dagli amici" });
  await expect(riquadro).toContainText("Verdena");
  await expect(riquadro).toContainText(`@${a.handle}`);
  await pb.screenshot({ path: `${SHOTS}/3-proposta.png` });
  await riquadro.getByRole("button", { name: /^Aggiungi Verdena/ }).click();
  await expect(riquadro).toBeHidden();
  await expect(pb.getByRole("dialog").filter({ hasText: "Verdena" }).first()).toBeVisible();
  await pb.screenshot({ path: `${SHOTS}/4-aggiunto.png` });

  // la pagina pubblica di A: «Marco R.» porta alla stessa serata nell'Archivio di B
  await pa.goto(`/${a.handle}/dati`);
  const nome = pa.locator("a.camico", { hasText: "Marco R." });
  await expect(nome).toHaveAttribute("href", new RegExp(`^/${b.handle}/dati#serata-`));
  const href = (await nome.getAttribute("href"))!;
  await pa.goto(href);
  const riga = pa.locator(`tr${new URL(href, baseURL).hash}`);
  await expect(riga).toContainText("Verdena");
  await expect(riga).toContainText("Anna B.");
  await riga.scrollIntoViewIfNeeded();
  await pa.screenshot({ path: `${SHOTS}/5-stessa-serata.png` });
});
