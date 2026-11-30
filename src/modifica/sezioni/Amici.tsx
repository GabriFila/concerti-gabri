/* ──────────────────────────────────────────────────────────────
   Amici in /modifica (DECISIONI «Amici», convex/amici.ts).

   - `BloccoAmico`, nel pannello di una persona (#persone): crea il link
     d'invito (si vede una volta sola, come una API key), lo copia o lo
     condivide; poi dice a chi è collegata e la scollega.
   - `ProposteAmici`, in cima a #concerti: le serate che un amico ha con
     me e che nel mio archivio non ci sono. «Aggiungi» le copia (artista,
     tour, ospiti, giorno, venue, città, con lui in compagnia) e apre il pannello
     del concerto nuovo per voto, posto, biglietto e partenza; «Scarta»
     le toglie per sempre. Un riquadro teal, separato da «Da completare».
   ────────────────────────────────────────────────────────────── */

import { useState } from "react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import { Copia, useOrigine } from "../../import/comuni.tsx";
import { useScrittura } from "../ui/Toast.tsx";
import { useVista } from "../useVista.ts";
import { Conferma, Errore, useConvex, useDati } from "./comuni.tsx";

export type StatoAmico = FunctionReturnType<typeof api.amici.stato>["persone"][number];
type Proposta = FunctionReturnType<typeof api.amici.proposte>["proposte"][number];

const giorno = (ms: number) => new Date(ms).toLocaleDateString("it-IT", { day: "numeric", month: "long", timeZone: "Europe/Rome" });

/** Il blocco «Collega la sua pagina» del pannello di una persona. */
export function BloccoAmico({ id, personId, nome, stato, sparita }: {
  /** Prefisso degli id del pannello. */
  id: string;
  personId: string;
  nome: string;
  stato: StatoAmico | undefined;
  sparita: boolean;
}) {
  const convex = useConvex();
  const op = useScrittura();
  const origine = useOrigine();
  const [link, setLink] = useState<{ url: string; scade: number } | null>(null);
  const [scollega, setScollega] = useState(false);
  const titolo = `${id}-amico`;

  if (stato?.amico) {
    const { handle } = stato.amico;
    return (
      <section className="mf-blocco" aria-labelledby={titolo}>
        <h3 id={titolo}>Pagina collegata</h3>
        <p className="mod-hint">
          {nome} è <a href={`/${handle}`}>@{handle}</a>. Sulla tua pagina il nome porta alla sua, dritto alla stessa serata quando c'è; le
          serate che segni con {nome} le trova tra le proposte nella sua dashboard.
        </p>
        <button type="button" className="mod-btn mod-pericolo-lieve" disabled={sparita} onClick={() => setScollega(true)}>Scollega</button>
        {scollega && (
          <Conferma
            titolo={`Scollegare ${nome} da @${handle}?`}
            etichetta="Scollega"
            onChiudi={() => setScollega(false)}
            inCorso={op.inCorso}
            errore={op.errore}
            onConferma={async () => {
              const r = await op.esegui(() => convex.mutation(api.amici.scollega, { personId }), { successo: `Collegamento tolto: ${nome} non porta più a @${handle}.` });
              if (r) setScollega(false);
            }}
          >
            <p>
              Il collegamento sparisce da tutte e due le parti: i nomi non portano più alle pagine e le proposte si fermano. I concerti restano
              come sono. Per ricollegarvi serve un nuovo invito.
            </p>
          </Conferma>
        )}
      </section>
    );
  }

  const crea = async () => {
    const r = await op.esegui(() => convex.mutation(api.amici.creaInvito, { personId }), {});
    if (r) setLink({ url: `${origine}/invito#${r.token}`, scade: r.scade });
  };
  const annulla = async () => {
    const r = await op.esegui(() => convex.mutation(api.amici.annullaInvito, { personId }), { successo: "Invito annullato." });
    if (r) setLink(null);
  };
  const condividi = typeof navigator !== "undefined" && "share" in navigator;
  return (
    <section className="mf-blocco" aria-labelledby={titolo}>
      <h3 id={titolo}>Collega la sua pagina</h3>
      <p className="mod-hint">
        Se anche {nome} ha una pagina di concerti su questo sito, potete collegarle: sulla tua pagina il suo nome porterà alla sua, e le
        serate che segni con {nome} arriveranno anche a {nome}, da aggiungere con un clic. Crea il link d'invito e mandalo a {nome}: vale
        una volta sola, per 7 giorni.
      </p>
      {link ? (
        <div className="mf-invito" role="status">
          <p className="mod-hint">
            <b>Copialo adesso: non lo vedrai più.</b> Scade il {giorno(link.scade)}.
          </p>
          <code className="mf-invito-link" data-testid="link-invito">{link.url}</code>
          <div className="mf-invito-azioni">
            <Copia testo={link.url} etichetta="Copia il link" />
            {condividi && (
              <button
                type="button"
                className="mod-btn"
                onClick={() => void navigator.share({ title: "Collega le nostre pagine di concerti", url: link.url }).catch(() => {})}
              >
                Condividi
              </button>
            )}
          </div>
        </div>
      ) : stato?.invito ? (
        <p className="mod-hint">Un invito aspetta fino al {giorno(stato.invito.scade)}. Il link si vede una volta sola: se l'hai perso, creane uno nuovo.</p>
      ) : null}
      <div className="mf-invito-azioni">
        <button type="button" className="mod-btn" disabled={sparita || op.inCorso} onClick={() => void crea()}>
          {stato?.invito || link ? "Crea un link nuovo" : "Crea il link d'invito"}
        </button>
        {(stato?.invito || link) && (
          <button type="button" className="mod-link" disabled={op.inCorso} onClick={() => void annulla()}>Annulla l'invito</button>
        )}
      </div>
      <Errore errore={op.errore} />
    </section>
  );
}

const titoloProposta = (p: Proposta) =>
  p.festival ? `${p.festival}: ${p.concerti.map(c => c.artist).join(", ")}` : p.concerti.map(c => c.artist).join(", ");

const PRIME = 3;

/** Le proposte degli amici, in cima a #concerti; niente se non ce ne sono. */
export function ProposteAmici() {
  const q = useDati(api.amici.proposte);
  const convex = useConvex();
  const op = useScrittura();
  const { apriPannello } = useVista();
  const [tutte, setTutte] = useState(false);
  const [scartaTutte, setScartaTutte] = useState(false);
  const proposte = q.data?.proposte ?? [];
  if (!proposte.length) return null;
  const n = proposte.length;

  const aggiungi = async (p: Proposta) => {
    const r = await op.esegui(() => convex.mutation(api.amici.accettaProposta, { entryId: p.entryId }), {
      successo: "Aggiunto al tuo archivio: completa voto, posto, biglietto e partenza.",
      annullabile: true,
      tabelle: ["entries"],
    });
    if (r) void apriPannello({ apri: r.id }, "concerti");
  };
  const scarta = (ids: string[]) =>
    op.esegui(() => convex.mutation(api.amici.scartaProposte, { entryIds: ids }), { successo: ids.length === 1 ? "Proposta scartata." : `${ids.length} proposte scartate.` });

  const mostrate = tutte ? proposte : proposte.slice(0, PRIME);
  return (
    <section className="mf-proposte" aria-label="Dagli amici">
      <div className="mf-dacompletare-testa">
        <h2>Dagli amici <span className="mod-conta">{n}</span></h2>
      </div>
      <p className="mod-hint">
        Serate che un amico ha segnato con te e che nel tuo archivio non ci sono. «Aggiungi» copia artista, data e venue; voto, posto,
        biglietto e partenza li metti tu.
      </p>
      <ul>
        {mostrate.map(p => {
          const t = titoloProposta(p);
          return (
            <li key={p.entryId}>
              <span>
                <b>{t}</b> <span className="mod-evento-data">{p.date}</span>
              </span>
              <span className="mod-mancano">{p.venue}, {p.city} · da <a href={`/${p.da.handle}`}>@{p.da.handle}</a></span>
              <span className="mf-proposte-azioni">
                <button type="button" className="mod-btn" disabled={op.inCorso} onClick={() => void aggiungi(p)} aria-label={`Aggiungi ${t} del ${p.date}`}>Aggiungi</button>
                <button type="button" className="mod-link" disabled={op.inCorso} onClick={() => void scarta([p.entryId])} aria-label={`Scarta ${t} del ${p.date}`}>Scarta</button>
              </span>
            </li>
          );
        })}
      </ul>
      <Errore errore={op.errore} />
      {n > 1 && (
        <div className="mf-dacompletare-piedi">
          {n > PRIME && <button type="button" className="mod-link" onClick={() => setTutte(x => !x)}>{tutte ? "Mostra meno" : `Mostra tutte (${n})`}</button>}
          <button type="button" className="mod-link" disabled={op.inCorso} onClick={() => setScartaTutte(true)}>Scartale tutte</button>
        </div>
      )}
      {scartaTutte && (
        <Conferma
          titolo={`Scartare tutte le ${n} proposte?`}
          etichetta="Scartale tutte"
          onChiudi={() => setScartaTutte(false)}
          inCorso={op.inCorso}
          errore={op.errore}
          onConferma={async () => {
            if (await scarta(proposte.map(p => p.entryId))) setScartaTutte(false);
          }}
        >
          <p>Non torneranno più: se una serata ti serve dopo, la aggiungi a mano.</p>
        </Conferma>
      )}
    </section>
  );
}
