import { useMemo, useState } from "react";
import { flatConcerts } from "../../shared/model/concert.ts";
import { ospitiVisti } from "../../shared/lib/ospiti.ts";
import { useData } from "../filters/FilterContext.tsx";
import { usePlanned } from "../profile/ProfileContext.tsx";
import { Icon } from "../ui/Icon.tsx";
import { ENT_OSPITE, ShowAllBtn } from "../ui/ShowAllBtn.tsx";
import { useTitoloSezione } from "./sezioni.tsx";

/* "Gli ospiti sul palco" — the artists who joined an act on stage (special
   guests, duets), newest first by the latest evening. A guest seen more than
   once stays one item with all its evenings, each saying whose stage it was.
   Guests are only informative: they never count among the artists seen. Per
   CONCERT, so festival sets can have guests too. Starts on PAGE items and
   grows a page at a time; the whole section is hidden when no concert in the
   current filters has guests (see FullDashboard). Same look as TourCard. */
const PAGE = 6;
export function OspitiCard() {
  const DATA = useData();
  const isPlanned = usePlanned();
  const [limit, setLimit] = useState(PAGE);
  const titolo = useTitoloSezione("Gli ospiti sul palco");
  const ospiti = useMemo(() => ospitiVisti(flatConcerts(DATA)), [DATA]);
  if (!ospiti.length) return null;
  const shown = ospiti.slice(0, limit);
  const rest = ospiti.length - shown.length;
  const allShown = rest === 0;
  return (
    <section className="panel">
      <h2><Icon name="ospiti" size={22} className="h2ic" />{titolo}</h2>
      <ul className="tourlist">
        {shown.map(o => (
          <li className="touritem" key={o.nome}>
            <div className="notehead">
              <span className="n-art">{o.nome}</span>
            </div>
            {o.serate.map(s => (
              <div className="notehead t-data" key={s.date + s.venue + s.artist}>
                <span className={"n-date " + (isPlanned(s) ? "d-planned" : "d-past")}>{s.date}</span>
                <span className="n-meta">
                  sul palco di <span className="t-sul">{s.artist}</span> · {s.venue} · {s.city}{s.festival && <> · al {s.festival}</>}
                </span>
              </div>
            ))}
          </li>
        ))}
      </ul>
      {ospiti.length > PAGE && (
        <ShowAllBtn expanded={allShown} count={Math.min(PAGE, rest)} entity={ENT_OSPITE}
          onClick={() => setLimit(l => (allShown ? PAGE : l + PAGE))} />
      )}
    </section>
  );
}
