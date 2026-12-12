"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getAddress, ZeroAddress } from "ethers";
import { ArrowUpRight, Search, Wallet, RefreshCw } from "lucide-react";
import { gameAddress, gameChain, transactionLink } from "@/lib/game-config";
import { formatLuck } from "@/lib/game";
import { readHistory } from "@/lib/history";
import { useLuckWallet } from "./wallet-provider";
import { Button } from "./ui/button";

const pageSize = 10;
const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" });

function Proof({ hash, label }: { hash: string; label: string }) {
  const url = transactionLink(hash);
  return url ? (
    <a href={url} target="_blank" rel="noopener noreferrer" aria-label={label + " sur Etherscan"}>
      {label} <ArrowUpRight size={14} />
    </a>
  ) : null;
}

export function GameHistory() {
  const { address } = useLuckWallet();
  const [input, setInput] = useState<string>();
  const [selected, setSelected] = useState<string>();
  const [invalid, setInvalid] = useState(false);
  const player = selected ?? address;
  const history = useQuery({
    queryKey: ["history", gameChain.id, gameAddress, player],
    enabled: !!player && !!gameAddress,
    queryFn: ({ signal }) => readHistory(player!, signal),
    retry: false,
    refetchOnWindowFocus: false,
  });

  function search(value: string) {
    try {
      const account = getAddress(value.trim());
      if (account === ZeroAddress) throw new Error();
      setInvalid(false);
      setInput(account);
      setSelected(account);
      if (player === account) void history.refetch();
    } catch {
      setInvalid(true);
    }
  }

  return (
    <section className="card panel light-outline archive" data-busy={history.isFetching}>
      <form onSubmit={event => { event.preventDefault(); search(input ?? address ?? ""); }}>
        <div className="panel-head">
          <label htmlFor="player-address">Adresse du joueur</label>
          {address && (
            <button type="button" className="text-link" onClick={() => search(address)}>
              <Wallet size={15} /> Mon wallet
            </button>
          )}
        </div>
        <div className="archive-search">
          <input id="player-address" placeholder="0x…" autoComplete="off" spellCheck={false}
            value={input ?? address ?? ""} aria-invalid={invalid}
            onChange={event => { setInput(event.target.value); setInvalid(false); }} />
          <Button disabled={!gameAddress} type="submit"><Search size={17} /> Rechercher</Button>
        </div>
        {invalid && <p role="alert">Saisis une adresse Ethereum valide de 42 caractères, commençant par 0x.</p>}
      </form>
      <div role="status">
        {!gameAddress ? "Contrat de jeu non raccordé."
          : !player ? "Entre une adresse publique ou connecte ton wallet. Aucune signature requise."
          : history.isFetching ? "Lecture des événements du contrat…"
          : history.isError ? "Lecture impossible. Réessaie dans un instant."
          : history.data && !history.data.rows.length ? "Aucune mise enregistrée pour cette adresse."
          : null}
      </div>
      {player && gameAddress && (
        <div className="archive-summary">
          <div>
            <strong>{history.data ? history.data.rows.length + (history.data.rows.length === 1 ? " partie" : " parties") : "Recherche"}</strong>
            {history.data && <span> · jusqu’au bloc {history.data.end.toLocaleString("fr-FR")}</span>}
            <code>{player}</code>
          </div>
          <button type="button" className="text-link" aria-label="Actualiser l’historique"
            disabled={history.isFetching} onClick={() => void history.refetch()}>
            <RefreshCw size={17} />
          </button>
        </div>
      )}
      {history.data && history.data.rows.length > 0 && (
        <Results key={player} rows={history.data.rows} />
      )}
    </section>
  );
}

function Results({ rows }: { rows: Awaited<ReturnType<typeof readHistory>>["rows"] }) {
  const [index, setIndex] = useState(0);
  const pages = Math.ceil(rows.length / pageSize);
  const page = Math.min(index, pages - 1);
  return (
    <>
      <div className="archive-row archive-head" aria-hidden="true">
        <span>Partie</span><span>Mise</span><span>Multiplicateur</span><span>Versement</span><span>Transactions</span>
      </div>
      {rows.slice(page * pageSize, (page + 1) * pageSize).map(row => (
        <article className="archive-row" key={row.id.toString()}>
          <div>
            <strong>Partie n° {String(row.id)}</strong>
            <small>{row.timestamp ? date.format(row.timestamp) : "Bloc " + row.block.toLocaleString("fr-FR")}</small>
          </div>
          <div><small>Mise</small>{String(row.stake)} LUCK</div>
          <div>
            {row.result ? <b>×{(Number(row.result.multiplier) / 10).toLocaleString("fr-FR")}</b>
              : <span>Non réglée</span>}
          </div>
          <div><small>Versement</small>{row.result ? formatLuck(row.result.payout) + " LUCK" : "—"}</div>
          <div className="archive-links">
            <Proof hash={row.hash} label="Mise" />
            {row.result && <Proof hash={row.result.hash} label="Résultat" />}
          </div>
        </article>
      ))}
      {pages > 1 && (
        <div className="archive-pages">
          <Button variant="ghost" size="sm" disabled={!page} onClick={() => setIndex(page - 1)}>Précédent</Button>
          <span>{page + 1} / {pages}</span>
          <Button variant="ghost" size="sm" disabled={page + 1 === pages} onClick={() => setIndex(page + 1)}>Suivant</Button>
        </div>
      )}
    </>
  );
}
