/* ──────────────────────────────────────────────────────────────
   Il guard di /<handle>/modifica (PIANO §6, traguardo 3): il visitatore
   anonimo va ad /accedi (con `next` = la pagina) e in fondo alle pagine
   pubbliche trova «Entra»; un altro utente torna a /<handle>; il proprietario vede le
   9 sezioni con le loro ancore, nell'ordine del contratto
   (src/modifica/sezioni.ts), una vista alla volta: senza hash Concerti.
   Il guard è solo UX: le scritture le controlla requireOwner
   (convex/isolation.test.ts).
   ────────────────────────────────────────────────────────────── */

import { accediComeGabrifila, nuovoProprietario } from "./helpers/auth.ts";
import { convexRun } from "./helpers/convex.ts";
import { http } from "./helpers/http.ts";
import { expect, onPreview, test } from "./helpers/test.ts";
import { START_URL } from "./helpers/urls.ts";

const ANCORE = ["concerti", "wishlist", "persone", "partenze", "regali", "stile", "agenti", "attivita", "account"];

test.beforeEach(({}, info) => test.skip(onPreview(info.project.name), "solo in locale (OTP di sviluppo)"));
test.afterAll(({}, info) => {
  if (!onPreview(info.project.name)) convexRun("devtools:cleanupE2E");
});

test("visitatore anonimo: 307 ad /accedi e «Entra» in fondo alle pagine", async ({ page }) => {
  const r = await http(`${START_URL}/gabrifila/modifica`);
  expect(r.status()).toBe(307);
  expect(r.headers().location).toMatch(/\/accedi\?next=%2Fgabrifila%2Fmodifica$/);
  await page.goto("/gabrifila/modifica");
  await expect(page).toHaveURL(/\/accedi\?next=%2Fgabrifila%2Fmodifica$/);
  await expect(page.getByRole("heading", { name: "Entra" })).toBeVisible();
  await expect(page.locator("section#account")).toHaveCount(0);
  // l'unico ingresso da una pagina pubblica: «Entra» in fondo, che torna lì
  for (const [percorso, contenitore] of [["/gabrifila", ".rt-oracoloact"], ["/gabrifila/dati", ".sitefooter"]] as const) {
    const html = await (await http(`${START_URL}${percorso}`)).text();
    expect(html).toContain(`href="/accedi?next=${encodeURIComponent(percorso)}"`);
    await page.goto(percorso);
    const entra = page.locator(contenitore).getByRole("link", { name: "Entra", exact: true });
    await expect(entra).toHaveAttribute("href", `/accedi?next=${encodeURIComponent(percorso)}`);
    await expect(page.getByRole("button", { name: "Esci" })).toHaveCount(0);
  }
});

test("un altro utente torna alla pagina, il proprietario vede le 9 ancore", { tag: "@sessione" }, async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  const b = await nuovoProprietario(page);

  // B su /gabrifila/modifica: rimandato a /gabrifila
  await page.goto("/gabrifila/modifica");
  await expect(page).toHaveURL(/\/gabrifila$/);
  await expect(page.locator("section#account")).toHaveCount(0);

  // B sulla sua: le 9 sezioni, in ordine, con l'indice; senza hash si vede solo Concerti
  await page.goto(`/${b.handle}/modifica`);
  await expect(page).toHaveURL(new RegExp(`/${b.handle}/modifica$`));
  await expect(page.locator("section.modifica-sezione")).toHaveCount(9);
  expect(await page.locator("section.modifica-sezione").evaluateAll(s => s.map(x => x.id))).toEqual(ANCORE);
  for (const id of ANCORE) await expect(page.locator(`nav.modifica-indice a[href$="#${id}"]`)).toHaveCount(1);
  await expect(page.locator("section#concerti")).toBeVisible();
  for (const id of ANCORE.slice(1)) await expect(page.locator(`section#${id}`)).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/${b.handle}/modifica$`));
  await page.goto(`/${b.handle}/modifica#account`);
  await expect(page.locator("section#account").getByRole("button", { name: "Esci" })).toBeVisible();
});

test("il proprietario di gabrifila entra in /gabrifila/modifica", { tag: "@sessione" }, async ({ page }) => {
  await page.goto("/");
  await accediComeGabrifila(page);
  await page.goto("/gabrifila/modifica");
  await expect(page).toHaveURL(/\/gabrifila\/modifica$/);
  await expect(page.locator("section.modifica-sezione")).toHaveCount(9);
  // e "Esci" nel footer delle pagine, solo da loggati
  await page.goto("/gabrifila/dati");
  await expect(page.locator(".sitefooter").getByRole("button", { name: "Esci" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Entra", exact: true })).toHaveCount(0);
});
