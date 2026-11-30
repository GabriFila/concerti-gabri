import { useEffect, useState } from "react";
import { createFileRoute, useHydrated } from "@tanstack/react-router";
import { api } from "../../convex/_generated/api";
import { soprannomeSuggerito } from "../../shared/lib/nomi.ts";
import { REGOLA_SOPRANNOMI } from "../../shared/schema/campi.ts";
import { Errore, erroreDi, useConvexProprietario, useDatiProprietario, type ErroreUi } from "../import/comuni.tsx";

/* ──────────────────────────────────────────────────────────────
   /invito#<token>: accettare il collegamento con un amico (DECISIONI
   «Amici», convex/amici.ts).

   - Il token sta nell'hash, che non arriva al server: la pagina lo
     sposta subito in sessionStorage e toglie l'hash dall'indirizzo, così
     sopravvive al giro del login (`/accedi?next=/invito`, stessa scheda)
     senza finire in un `next`, in un log o nella cronologia.
   - Si legge solo dopo l'idratazione, da loggati con una pagina
     (amici.invito): chi invita (handle e nome pubblici, mai il soprannome
     che gli ha dato), le mie persone non ancora collegate. Accettando
     scelgo chi è lui tra le mie persone, o ne creo una.
   - Non si incornicia, nessun Referer verso altri siti.
   ────────────────────────────────────────────────────────────── */

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const CHIAVE = "concerti:invito";

export const Route = createFileRoute("/invito")({
  headers: () => ({
    "X-Frame-Options": "DENY",
    "Content-Security-Policy": "frame-ancestors 'none'",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "private, no-store",
  }),
  head: () => ({ meta: [{ title: "Invito · Concerti" }, { name: "robots", content: "noindex" }] }),
  component: Invito,
});

/** Il token dall'hash (poi tolto dall'indirizzo) o da sessionStorage; null se non c'è o non è valido. */
function leggiToken(): string | null {
  const dalLink = window.location.hash.slice(1);
  try {
    if (TOKEN_RE.test(dalLink)) {
      sessionStorage.setItem(CHIAVE, dalLink);
      window.history.replaceState(window.history.state, "", window.location.pathname);
      return dalLink;
    }
    const salvato = sessionStorage.getItem(CHIAVE);
    return salvato && TOKEN_RE.test(salvato) ? salvato : null;
  } catch {
    return TOKEN_RE.test(dalLink) ? dalLink : null;
  }
}

function dimentica() {
  try {
    sessionStorage.removeItem(CHIAVE);
  } catch {
    // niente da togliere
  }
}

function Invito() {
  const idratata = useHydrated();
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (idratata) setToken(leggiToken());
  }, [idratata]);
  let corpo;
  if (!idratata || token === undefined) corpo = <p className="ag-attesa" aria-busy="true">Carico…</p>;
  else if (window.top !== window.self) corpo = <p className="ag-errore">Questa pagina non si apre dentro un'altra: aprila da sola.</p>;
  else if (!token) corpo = <NonValido />;
  else corpo = <Richiesta token={token} />;
  return (
    <main className="ag-pagina">
      <div className="ag-carta">
        <p className="ag-sopra">Concerti · invito</p>
        {corpo}
      </div>
    </main>
  );
}

function NonValido() {
  return (
    <>
      <h1>Invito non valido</h1>
      <p>Il link è scaduto, è già stato usato o è stato annullato. Chiedi a chi te l'ha mandato di crearne uno nuovo.</p>
    </>
  );
}

type Esito = { handle: string; mio: string | null } | "rifiutato";

function Richiesta({ token }: { token: string }) {
  const q = useDatiProprietario(api.amici.invito, { token });
  const convex = useConvexProprietario();
  const [scelta, setScelta] = useState<string>("");
  const [nome, setNome] = useState<string | null>(null);
  const [inCorso, setInCorso] = useState(false);
  const [errore, setErrore] = useState<ErroreUi | null>(null);
  const [esito, setEsito] = useState<Esito | null>(null);

  if (esito === "rifiutato") {
    return (
      <>
        <h1>Va bene</h1>
        <p role="status">Non vi siete collegati. Se cambi idea, chiedi un link nuovo.</p>
      </>
    );
  }
  if (esito) {
    return (
      <>
        <h1>Fatto</h1>
        <p role="status">
          Ora tu e <b>@{esito.handle}</b> siete collegati. Le serate che segna con te ti arrivano come proposte in{" "}
          {esito.mio ? <a href={`/${esito.mio}/modifica#concerti`}>#concerti</a> : "#concerti"}; le aggiungi tu, una per una.
        </p>
      </>
    );
  }
  if (q.error) {
    const e = erroreDi(q.error);
    if (e.code === "unauthorized") {
      return (
        <>
          <h1>Entra per continuare</h1>
          <p>Ti hanno invitato a collegare le vostre pagine di concerti. Per accettare devi aver fatto l'accesso.</p>
          <a className="ag-btn ag-primario" href={`/accedi?next=${encodeURIComponent("/invito")}`}>Entra</a>
        </>
      );
    }
    if (e.code === "no_profile") {
      return (
        <>
          <h1>Prima crea la tua pagina</h1>
          <p>Ci si collega tra due pagine: crea la tua, poi riapri il link dell'invito (vale 7 giorni).</p>
          <a className="ag-btn ag-primario" href="/benvenuto">Crea la tua pagina</a>
        </>
      );
    }
    if (e.code === "not_found" || e.code === "input_non_valido") return <NonValido />;
    return <Errore errore={e} />;
  }
  const r = q.data;
  if (!r) return <p className="ag-attesa" aria-busy="true">Carico…</p>;
  const { handle, displayName } = r.da;

  if (r.stato === "tuo") {
    return (
      <>
        <h1>È un tuo invito</h1>
        <p>Questo link l'hai creato tu: mandalo alla persona che vuoi collegare, è lei che deve aprirlo.</p>
      </>
    );
  }
  if (r.stato === "gia_collegati") {
    return (
      <>
        <h1>Siete già collegati</h1>
        <p>Tu e <b>@{handle}</b> siete già collegati: non serve altro.</p>
      </>
    );
  }

  // la persona scelta: una delle mie, oppure «nuova» con il nome da scrivere (suggerito dal nome pubblico, abbreviato)
  const nuova = scelta === "nuova" || r.persone.length === 0;
  const nomeNuovo = nome ?? soprannomeSuggerito(displayName) ?? displayName.slice(0, 40);
  const pronto = nuova ? nomeNuovo.trim().length > 0 : scelta !== "";

  async function accetta() {
    setInCorso(true);
    setErrore(null);
    try {
      const res = await convex.mutation(api.amici.accettaInvito, nuova ? { token, nome: nomeNuovo.trim() } : { token, personId: scelta as never });
      dimentica();
      setEsito({ handle: res.amico.handle, mio: r!.mio });
    } catch (e) {
      setErrore(erroreDi(e));
    } finally {
      setInCorso(false);
    }
  }

  return (
    <>
      <h1>Collegare le vostre pagine?</h1>
      <p>
        <b>{displayName}</b> (<a href={`/${handle}`}>@{handle}</a>) ti invita a collegare le vostre pagine di concerti.
      </p>
      <ul className="ag-istruzioni">
        <li>Sulla sua pagina il tuo nome porterà alla tua, e sulla tua il suo alla sua: dritto alla stessa serata, se l'avete tutti e due.</li>
        <li>Le serate che segna con te ti arrivano come proposte: le aggiungi tu, con voto, posto e biglietto tuoi.</li>
        <li>Nessuno dei due vede email, partenze o altro che non sia già sulla pagina pubblica. Vi scollegate quando volete da #persone.</li>
      </ul>
      {r.persone.length > 0 && (
        <div className="ag-campo inv-campo">
          <label className="ag-etichetta" htmlFor="inv-persona">Chi è tra le tue persone</label>
          <select id="inv-persona" value={scelta} onChange={e => setScelta(e.target.value)}>
            <option value="">Scegli…</option>
            {r.persone.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            <option value="nuova">Una persona nuova</option>
          </select>
        </div>
      )}
      {nuova && (
        <div className="ag-campo inv-campo">
          <label className="ag-etichetta" htmlFor="inv-nome">{r.persone.length > 0 ? "Nome della persona nuova" : `Come chiami ${displayName} tra le tue persone`}</label>
          <input id="inv-nome" value={nomeNuovo} maxLength={40} autoComplete="off" onChange={e => setNome(e.target.value)} />
          <span className="ag-hint">{REGOLA_SOPRANNOMI}.</span>
        </div>
      )}
      <div className="ag-riga">
        <button type="button" className="ag-btn ag-primario" onClick={() => void accetta()} disabled={inCorso || !pronto}>
          {inCorso ? "Un attimo…" : "Collega"}
        </button>
        <button
          type="button"
          className="ag-btn"
          disabled={inCorso}
          onClick={() => {
            dimentica();
            setEsito("rifiutato");
          }}
        >
          No, grazie
        </button>
      </div>
      <Errore errore={errore} />
    </>
  );
}
