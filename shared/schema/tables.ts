/* ──────────────────────────────────────────────────────────────
   Tutte le tabelle dell'app (PIANO §5.1), in Zod puro: convex/schema.ts
   le traduce con convex/lib/zodConvex.ts. Da qui in poi i cambi sono solo
   additivi (campi opzionali, tabelle nuove: PIANO §1.17).
   ────────────────────────────────────────────────────────────── */

import { z } from "zod";
import { forma, handle, nomeCitta, nomePartenza, nomePersona, nomeVenue, nomeVisualizzato, urlHttps, etichettaRegalo, artista } from "./campi.ts";
import { entryDbFields } from "./entry.ts";
import { idDi } from "./ids.ts";
import { extra, layout, PASSI_ONBOARDING, STATI_PROFILO, tema } from "./profile.ts";

const ms = (d: string) => z.number().describe(d);

export const ATTORI = ["dashboard", "oracolo", "mcp", "apikey", "sistema"] as const;
/** Le due pagine della vista admin (registro degli accessi, convex/admin.ts). */
export const VISTE_ADMIN = ["elenco", "profilo"] as const;

export const tables = {
  profiles: {
    authUserId: z.string().optional().describe("Utente Better Auth (mai pubblico)"),
    handle: handle.optional(),
    displayName: nomeVisualizzato.optional(),
    forma: forma.optional(),
    status: z.enum(STATI_PROFILO).describe("onboarding finché non c'è l'handle"),
    onboardingStep: z.enum(PASSI_ONBOARDING).describe("Passo dell'onboarding (mai pubblico)"),
    theme: tema,
    layout,
    extra,
    createdAt: ms("Creazione (ms)"),
  },
  handleAliases: {
    handle,
    profileId: idDi("profiles").describe("Profilo che aveva l'handle"),
    createdAt: ms("Creazione (ms)"),
  },
  people: {
    profileId: idDi("profiles").describe("Proprietario"),
    name: nomePersona,
  },
  gifters: {
    profileId: idDi("profiles").describe("Proprietario"),
    label: etichettaRegalo,
    url: urlHttps.optional(),
    logo: z
      .union([
        z.object({ storageId: idDi("_storage").describe("File caricato") }),
        z.object({ url: urlHttps.describe("Logo esterno (solo seed)") }),
      ])
      .optional()
      .describe("Logo caricato o, solo per il seed, esterno"),
  },
  wishlist: {
    profileId: idDi("profiles").describe("Proprietario"),
    artist: artista,
    ordine: z.number().int().describe("Posizione nella lista"),
  },
  departures: {
    profileId: idDi("profiles").describe("Proprietario"),
    name: nomePartenza,
    hasAddress: z.boolean().describe("Se l'indirizzo è impostato"),
    legacy: z.boolean().describe("Partenza del seed con km già calcolati"),
    lastCorrectionAt: z.number().optional().describe("Ultima correzione dell'indirizzo (ms)"),
    createdAt: ms("Creazione (ms)"),
  },
  departureSecrets: {
    departureId: idDi("departures").describe("Partenza"),
    profileId: idDi("profiles").describe("Proprietario"),
    address: z.string().describe("Indirizzo (privato)"),
    lng: z.number().describe("Longitudine (privata)"),
    lat: z.number().describe("Latitudine (privata)"),
    geocodedAt: ms("Geocodifica (ms)"),
  },
  geocodeDrafts: {
    profileId: idDi("profiles").describe("Proprietario"),
    departureId: idDi("departures").describe("Partenza"),
    candidates: z
      .array(z.object({ label: z.string().describe("Etichetta"), lng: z.number().describe("Longitudine"), lat: z.number().describe("Latitudine") }))
      .describe("Candidati della geocodifica (privati)"),
    expiresAt: ms("Scadenza (ms)"),
  },
  kmPairs: {
    profileId: idDi("profiles").describe("Proprietario"),
    departureId: idDi("departures").describe("Partenza"),
    venueId: idDi("venues").describe("Venue"),
    km: z.number().describe("Km estratti una volta sola"),
    source: z.enum(["legacy", "calcolato"]).describe("legacy = dal seed; calcolato = dalla ricetta"),
    drawnAt: ms("Estrazione (ms)"),
  },
  venues: {
    profileId: idDi("profiles").optional().describe("Di chi è la venue (ogni profilo ha le sue; assente solo in una venue orfana)"),
    name: nomeVenue,
    city: nomeCitta,
    nameKey: z.string().describe("Nome normalizzato"),
    cityKey: z.string().describe("Città normalizzata"),
    lng: z.number().optional().describe("Longitudine (immutabile; assente finché una venue «utente» non ha la posizione)"),
    lat: z.number().optional().describe("Latitudine (immutabile; assente finché una venue «utente» non ha la posizione)"),
    osm: z.string().optional().describe("Id OpenStreetMap"),
    source: z
      .enum(["seed", "osm", "citta", "utente", "indirizzo"])
      .describe("Origine: utente = nome e città scritti dal proprietario, posizione cercata dal server; indirizzo = posizione dall'indirizzo dato dal proprietario"),
    posizione: z.enum(["attesa", "poi", "citta", "non_trovata"]).optional().describe("Solo venue «utente»: la ricerca della posizione"),
    createdBy: idDi("profiles").optional().describe("Chi l'ha aggiunta"),
  },
  cities: {
    name: nomeCitta,
    key: z.string().describe("Città normalizzata"),
    lng: z.number().describe("Longitudine"),
    lat: z.number().describe("Latitudine"),
  },
  venueSearchCache: {
    keyHash: z.string().describe("SHA-256 della ricerca normalizzata"),
    results: z
      .array(
        z.object({
          osm: z.string().optional().describe("Id OpenStreetMap"),
          name: z.string().describe("Nome"),
          city: z.string().describe("Città"),
          lng: z.number().describe("Longitudine"),
          lat: z.number().describe("Latitudine"),
          featureType: z.enum(["poi", "city", "indirizzo"]).describe("Tipo"),
          label: z.string().describe("Etichetta"),
        }),
      )
      .describe("Risultati POI (o città), oppure indirizzi cercati per una venue"),
    fetchedAt: ms("Richiesta (ms)"),
  },
  entries: entryDbFields,
  foto: {
    profileId: idDi("profiles").describe("Proprietario"),
    entryId: idDi("entries").describe("Il concerto o festival della foto"),
    file: idDi("_storage").describe("La foto (jpeg senza metadati)"),
    miniatura: idDi("_storage").describe("La miniatura (jpeg senza metadati)"),
    larghezza: z.number().int().describe("Larghezza della foto (px)"),
    altezza: z.number().int().describe("Altezza della foto (px)"),
    ordine: z.number().describe("Posizione nell'evento"),
    orfanaDal: z.number().optional().describe("Il concerto è stato cancellato (ms): la foto aspetta un Annulla, poi si cancella"),
    createdAt: ms("Caricamento (ms)"),
  },
  activity: {
    profileId: idDi("profiles").describe("Proprietario"),
    at: ms("Quando (ms)"),
    actor: z
      .object({ via: z.enum(ATTORI).describe("Da dove"), label: z.string().describe("Autore leggibile") })
      .describe("Chi ha scritto"),
    op: z.string().describe("Operazione"),
    table: z.string().describe("Tabella toccata"),
    docId: z.string().describe("Documento toccato"),
    batchId: z.string().optional().describe("Lotto (unioni, import, ricalcoli)"),
    summary: z.string().describe("Riassunto leggibile"),
    before: z.any().optional().describe("Istantanea prima (solo tabelle pubbliche)"),
    after: z.any().optional().describe("Istantanea dopo (solo tabelle pubbliche)"),
    undoneBy: idDi("activity").optional().describe("Attività che l'ha annullata"),
    undoOf: idDi("activity").optional().describe("Attività annullata da questa"),
  },
  chatThreads: {
    profileId: idDi("profiles").describe("Pagina"),
    threadId: z.string().describe("Id del thread"),
    visibility: z.enum(["pubblica", "proprietario"]).describe("Chi può leggerlo"),
    title: z.string().describe("Titolo"),
    author: z.string().optional().describe("Autore dichiarato"),
    writeKeyHash: z.string().optional().describe("SHA-256 della chiave di scrittura (mai pubblico)"),
    ipHmac: z.string().optional().describe("HMAC dell'IP (mai pubblico)"),
    messages: z.array(z.any()).describe("Messaggi"),
    updatedAt: ms("Ultimo messaggio (ms)"),
    expiresAt: ms("Scadenza (ms)"),
  },
  devOtpOutbox: {
    email: z.string().describe("Email"),
    otp: z.string().describe("Codice"),
    type: z.string().describe("Tipo"),
    createdAt: ms("Creazione (ms)"),
  },
  // Amici (DECISIONI «Amici»): una riga per lato. La persona `personId` del
  // profilo `profileId` è il profilo `amicoId`; il lato opposto c'è sempre.
  collegamenti: {
    profileId: idDi("profiles").describe("Proprietario di questo lato"),
    personId: idDi("people").describe("La persona del proprietario che è l'amico"),
    amicoId: idDi("profiles").describe("Il profilo dell'amico"),
    createdAt: ms("Creazione (ms)"),
  },
  // un link d'invito per collegare una persona a un profilo: monouso, 7 giorni
  inviti: {
    profileId: idDi("profiles").describe("Chi invita"),
    personId: idDi("people").describe("La persona da collegare"),
    tokenHash: z.string().describe("SHA-256 del token del link (il token non si salva)"),
    expiresAt: ms("Scadenza (ms)"),
    createdAt: ms("Creazione (ms)"),
  },
  // le proposte di un amico che il proprietario ha scartato (l'evento dell'amico)
  proposteScartate: {
    profileId: idDi("profiles").describe("Chi ha scartato"),
    entryId: idDi("entries").describe("L'evento dell'amico"),
    createdAt: ms("Quando (ms)"),
  },
  adminAccessi: {
    authUserId: z.string().describe("Admin che ha aperto la vista (mai pubblico)"),
    vista: z.enum(VISTE_ADMIN).describe("Elenco dei profili o dettaglio di uno"),
    profileId: idDi("profiles").optional().describe("Profilo guardato (solo nel dettaglio)"),
    at: ms("Quando (ms)"),
  },
} as const;

export type TableShapes = typeof tables;
