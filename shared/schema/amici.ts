/* Amici (DECISIONI «Amici»): gli input delle funzioni di convex/amici.ts.
   Sono tutte `dashboardOnly`: collegare due account è un consenso tra
   persone, non un'operazione degli agenti. */

import { z } from "zod";
import { nomePersona } from "./campi.ts";
import { idDi } from "./ids.ts";

/** Quanto vale un link d'invito. */
export const DURATA_INVITO_MS = 7 * 24 * 3600_000;

/** Il token del link d'invito: 32 byte casuali in base64url (43 caratteri). */
export const tokenInvito = z.string().regex(/^[A-Za-z0-9_-]{43}$/).describe("Token del link d'invito");

const persona = z.object({ personId: idDi("people").describe("La persona") });

export const creaInvitoInput = persona.describe("Persona da collegare a un profilo");
export const annullaInvitoInput = persona.describe("Persona di cui annullare l'invito");
export const scollegaInput = persona.describe("Persona da scollegare dal suo profilo");

export const leggiInvitoInput = z.object({ token: tokenInvito }).describe("Invito da leggere");

export const accettaInvitoInput = z
  .object({
    token: tokenInvito,
    personId: idDi("people").optional().describe("Una tua persona che è chi ti invita"),
    nome: nomePersona.optional().describe("Oppure il nome di una persona nuova per chi ti invita"),
  })
  .refine(i => (i.personId === undefined) !== (i.nome === undefined), { message: "una persona esistente oppure un nome nuovo", path: ["personId"] })
  .describe("Accetta un invito");

export const accettaPropostaInput = z.object({ entryId: idDi("entries").describe("L'evento dell'amico") }).describe("Proposta da aggiungere");

export const scartaProposteInput = z
  .object({ entryIds: z.array(idDi("entries")).min(1).max(500).describe("Gli eventi degli amici") })
  .describe("Proposte da scartare");
