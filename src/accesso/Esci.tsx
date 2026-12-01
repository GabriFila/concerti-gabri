/* "Esci" (PIANO §1.39): nel footer delle pagine e in #account, visibile
   solo a chi è entrato. Esce e ricarica la pagina per intero.
   Al suo posto, a chi non è entrato il footer offre «Entra»
   (/accedi?next=<questa pagina>, DECISIONI «Landing e accesso»): è
   l'unico modo di entrare da una pagina pubblica. */

import { useState } from "react";
import { useRouteContext, useRouterState } from "@tanstack/react-router";
import { esci } from "../lib/auth-client.ts";
import { useViewer } from "../lib/viewer.ts";

export function BottoneEsci({ verso, className = "acc-link" }: { verso?: string; className?: string }) {
  const [attesa, setAttesa] = useState(false);
  return (
    <button
      type="button"
      className={className}
      disabled={attesa}
      onClick={async () => {
        setAttesa(true);
        try {
          await esci(verso);
        } catch {
          setAttesa(false);
        }
      }}
    >
      Esci
    </button>
  );
}

/** La riga di accesso del footer: «Esci» per chi è entrato, «Entra» (che
    torna qui dopo il login) per i visitatori anonimi. Decide la sessione vista
    dall'SSR, così HTML e idratazione coincidono. */
export function AccessoFooter() {
  const autenticato = useRouteContext({ from: "__root__", select: c => !!c.auth?.autenticato });
  const qui = useRouterState({ select: s => s.location.pathname + s.location.searchStr });
  const viewer = useViewer();
  if (!autenticato) {
    return (
      <p className="acc-footer-accesso">
        <a className="acc-link" href={`/accedi?next=${encodeURIComponent(qui)}`}>Entra</a>
      </p>
    );
  }
  if (!viewer) return null;
  return (
    <p className="acc-footer-accesso">
      <BottoneEsci />
    </p>
  );
}
