"use client";

import Link from "next/link";
import {
  Activity,
  ArrowDownToLine,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronRight,
  CircleHelp,
  Clover,
  Coins,
  Diamond,
  Droplets,
  Gamepad2,
  Hexagon,
  History,
  Info,
  Layers3,
  ListOrdered,
  RadioTower,
  ShieldCheck,
  Ticket,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import { WalletControl } from "./wallet-control";
import { useGame } from "./game-provider";
import { useLuckWallet } from "./wallet-provider";
import { Button } from "./ui/button";
import { gameNetworkLabel, isLocalGame, transactionLink } from "@/lib/game-config";
import { formatLuck, luckUnit } from "@/lib/game";
import { payouts, roundStatus } from "@/lib/round";

type View = "game" | "journal" | "rules";
const links = [
  { view: "game", href: "/", name: "Salle de jeu", icon: Gamepad2 },
  { view: "journal", href: "/journal", name: "Journal", icon: History },
  { view: "rules", href: "/regles", name: "Règles", icon: BookOpen },
] as const;
const number = new Intl.NumberFormat("fr-FR");
const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" });

function Header({ view }: { view: View }) {
  const { busy } = useLuckWallet();
  return (
    <header className="top">
      <div className="top-inner">
        <Link href="/" className="brand" aria-label="Proof of Luck, accueil">
          <span className="brand-mark">
            <Clover />
          </span>
          Proof of Luck
        </Link>
        <nav aria-label="Navigation principale">
          {links.map(({ view: name, href, icon: Icon, name: label }) => (
            <Link
              key={href}
              href={href}
              aria-current={view === name ? "page" : undefined}
            >
              <Icon size={16} />
              {label}
            </Link>
          ))}
        </nav>
        <div className="top-actions">
          <span className="network" title="Réseau prévu pour le jeu">
            <Diamond size={14} /> {gameNetworkLabel}
          </span>
          <div className="wallet-wrap light-outline" data-busy={busy}>
            <WalletControl />
          </div>
        </div>
      </div>
    </header>
  );
}

function Roulette() {
  const {
    round, activity, canPlay, playAction, playBlock, player, direct, options,
    selectedStake, canSelectStake, setStakeChoice, execute,
  } = useGame();
  const transaction = activity?.action === "play" || activity?.action === "approve" ? activity : undefined;
  const active = transaction?.phase === "signature" || transaction?.phase === "broadcast";
  const status = roundStatus(round, isLocalGame, direct);
  const message =
    transaction && (active || transaction.phase === "rejected" || transaction.phase === "failed")
      ? transaction.message
      : (round.phase === "idle" || round.phase === "settled") && playBlock
        ? playBlock
        : status.text;
  return (
    <section
      className="game-card card light-outline"
      data-busy={active || status.busy}
      aria-labelledby="roulette-title"
    >
      <div className="scene">
        <div className="scene-copy">
          <span className="vrf-tag">
            <Hexagon size={14} strokeWidth={2.5} />
            {isLocalGame ? "VRF simulé · Hardhat" : "Chainlink VRF"}
          </span>
          <h2 id="roulette-title">
            Roulette<span>LUCK</span>
          </h2>
          <span className="scene-caption">9 multiplicateurs · Jusqu’à ×36</span>
        </div>
        {round.phase === "settled" && !active && (
          <output className="wheel-result" key={round.requestId.toString()}>
            ×{number.format(Number(round.multiplierTenths) / 10)} · {round.payoutLuck} LUCK
          </output>
        )}
      </div>
      <div className="bet-row" data-variable={direct}>
        <div className="bet-info">
          <span className="icon-tile orange">
            <Ticket />
          </span>
          {direct ? (
            <label className="stake-choice">
              <span className="muted small">Montant de la mise</span>
              <select
                className="stake-select"
                value={selectedStake.toString()}
                onChange={(event) => setStakeChoice(BigInt(event.target.value))}
                disabled={!canSelectStake}
              >
                {options.map((amount) => (
                  <option
                    key={amount.toString()}
                    value={amount.toString()}
                    disabled={!!player && (
                      amount * luckUnit > player.balance || amount * luckUnit * 35n > player.freeReserve
                    )}
                  >
                    {number.format(amount)} LUCK
                  </option>
                ))}
              </select>
            </label>
          ) : <div>
            <p className="muted small">Mise fixe</p>
            <p className="bet-value">
              10 <span>LUCK</span>
            </p>
          </div>}
        </div>
        <Button className="bet-button" disabled={!canPlay} onClick={() => void execute(playAction)} aria-describedby="round-status">
          <Ticket size={15} />
          {player && playAction === "approve"
            ? "Approuver 10 LUCK"
            : `Miser ${number.format(selectedStake)} LUCK`}
        </Button>
      </div>
      <div id="round-status" className="game-status" role="status">
        <Info size={15} />
        <span>{message}</span>
      </div>
    </section>
  );
}

function Balance() {
  const { connected } = useLuckWallet();
  const { player, activity, availability, round, canWithdraw, direct, execute } = useGame();
  const withdrawal = activity?.action === "withdraw" ? activity : undefined;
  const message = withdrawal?.message ?? (round.phase === "unavailable"
    ? connected ? "Lecture LUCK indisponible" : "Wallet déconnecté"
    : availability ?? `Solde lu sur ${gameNetworkLabel}`);
  return (
    <section className="card balance side-card light-outline" data-busy={withdrawal?.phase === "signature" || withdrawal?.phase === "broadcast"}>
      <div className="section-title">
        <span className="icon-tile violet">
          <Wallet />
        </span>
        <h2>Mon portefeuille</h2>
      </div>
      <div className="balance-line">
        <div>
          <p className="muted small">Solde disponible</p>
          <p className="amount">
            {formatLuck(player?.balance)} <span>LUCK</span>
          </p>
        </div>
        <span className="luck-coin" aria-hidden="true">
          <Clover />
        </span>
      </div>
      <div className="balance-status" role="status">
        <span className="status-dot" />
        {message}
      </div>
      {!direct && (
        <div className="credit">
          <span>Gains à retirer</span>
          <strong>{formatLuck(player?.credit)} LUCK</strong>
          <button
            type="button"
            disabled={!canWithdraw}
            aria-label="Retirer les gains"
            title="Retirer les gains crédités"
            onClick={() => void execute("withdraw")}
          >
            <ArrowDownToLine size={15} />
          </button>
        </div>
      )}
    </section>
  );
}

function Faucet() {
  const { player, activity, availability, round, canClaim, faucetEmpty, execute } = useGame();
  const claim = activity?.action === "claim" ? activity : undefined;
  const message = claim?.message ?? (round.phase === "unavailable" ? "Faucet non raccordé." : availability) ?? (faucetEmpty
    ? "Le plafond de jetons a été atteint."
    : player && player.timestamp < player.nextClaimAt
      ? `Prochaine réclamation le ${date.format(Number(player.nextClaimAt) * 1000)}.`
      : "Réclamation disponible.");
  return (
    <section className="card faucet side-card light-outline" data-busy={claim?.phase === "signature" || claim?.phase === "broadcast"}>
      <div className="section-title">
        <span className="icon-tile cyan">
          <Droplets />
        </span>
        <h2>Faucet quotidien</h2>
      </div>
      <p className="faucet-description">
        Réclame <strong>100 LUCK</strong> par adresse toutes les 24 heures.
      </p>
      <Button
        className="faucet-button"
        disabled={!canClaim}
        onClick={() => void execute("claim")}
        aria-describedby="faucet-status"
      >
        <Droplets size={16} />
        Réclamer 100 LUCK
      </Button>
      <p id="faucet-status" className="fine" role="status">
        {message}
      </p>
    </section>
  );
}

function Journal({ full = false }: { full?: boolean }) {
  const { entries, busy } = useLuckWallet();
  const shown = full ? entries : entries.slice(0, 3);
  return (
    <section
      className="card panel light-outline"
      data-busy={busy}
      aria-labelledby="journal-title"
    >
      <div className="panel-head">
        <div className="section-title">
          <span className="icon-tile pink">
            <Activity />
          </span>
          <h2 id="journal-title">Journal blockchain</h2>
        </div>
        {!full && (
          <Link className="text-link" href="/journal">
            Ouvrir <ArrowUpRight size={15} />
          </Link>
        )}
      </div>
      <div aria-live="polite" aria-relevant="additions text">
        {shown.length ? (
          <ol className="events">
            {shown.map((entry) => (
              <li key={entry.id} data-tone={entry.tone}>
                {entry.tone === "success" ? (
                  <Check size={16} />
                ) : entry.tone === "error" ? (
                  <TriangleAlert size={16} />
                ) : (
                  <Activity size={16} />
                )}
                <span>
                  {entry.message}
                  {entry.transactionHash && (
                    transactionLink(entry.transactionHash) ? (
                      <a className="entry-proof" href={transactionLink(entry.transactionHash)} target="_blank" rel="noreferrer">
                        Transaction <ArrowUpRight size={13} />
                      </a>
                    ) : (
                      <code className="entry-proof" title={entry.transactionHash}>
                        {entry.transactionHash.slice(0, 10)}…{entry.transactionHash.slice(-6)}
                      </code>
                    )
                  )}
                </span>
                <small>{entry.time}</small>
              </li>
            ))}
          </ol>
        ) : (
          <div className="empty-log">
            <span className="log-icon">
              <Layers3 size={24} />
            </span>
            <div>
              <h3>Aucune activité</h3>
              <p>Les étapes de ta session apparaîtront ici.</p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function Odds({ full = false }: { full?: boolean }) {
  return (
    <section className="card panel odds">
      <div className="panel-head">
        <div className="section-title">
          <span className="icon-tile orange">
            <ListOrdered />
          </span>
          <h2>Table des gains</h2>
        </div>
        {!full && (
          <Link
            href="/regles"
            className="icon-link"
            aria-label="Consulter les probabilités et les gains"
          >
            <ArrowUpRight size={18} />
          </Link>
        )}
      </div>
      {full ? (
        <div className="table-scroll">
          <table>
            <caption>
              Distribution pour une mise de 10 LUCK, mise comprise
            </caption>
            <thead>
              <tr>
                <th>Multiplicateur</th>
                <th>Probabilité</th>
                <th>Gain brut</th>
              </tr>
            </thead>
            <tbody>
              {payouts.map((p) => (
                <tr key={p.gross}>
                  <td>×{number.format(p.gross / 10)}</td>
                  <td>{number.format(p.weight / 100)} %</td>
                  <td>{p.gross} LUCK</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="multipliers">
          {payouts.map((p, index) => (
            <span key={p.gross} className={index > 5 ? "warm" : ""}>
              ×{number.format(p.gross / 10)}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

function Rules() {
  const { direct } = useGame();
  const rules = [
    {
      icon: Coins,
      title: "Miser",
      text: direct
        ? "Choisis une mise de 10 à 1 000 LUCK et confirme-la dans ton wallet. Une partie peut être en attente par adresse, sur dix au total."
        : "Une partie coûte 10 LUCK. Une seule partie peut être en attente par adresse, dans une limite de dix au total.",
    },
    {
      icon: RadioTower,
      title: "Attendre le tirage",
      text: "Chaque mise acceptée déclenche sa propre requête Chainlink VRF. La réponse arrive sur la chaîne, sans délai garanti.",
    },
    {
      icon: ShieldCheck,
      title: direct ? "Recevoir son gain" : "Retirer son gain",
      text: direct
        ? "Au règlement du tirage, le contrat verse le gain LUCK directement dans le solde de ton wallet."
        : "Le contrat crédite le gain au joueur. Une fois la partie réglée, il peut retirer ses LUCK ou rejouer.",
    },
  ];
  return (
    <div className="rules-grid">
      <Odds full />
      <section className="card panel">
        <div className="section-title">
          <span className="icon-tile violet">
            <CircleHelp />
          </span>
          <h2>Comment jouer</h2>
        </div>
        <div className="rules-list">
          {rules.map(({ icon: Icon, title, text }) => (
            <article key={title}>
              <Icon size={19} />
              <div>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            </article>
          ))}
        </div>
        <p className="rule-note">
          Retour théorique de 97,6 % selon la table des gains. Chaque tirage est
          individuel.
        </p>
      </section>
    </div>
  );
}

export function Arcade({ view }: { view: View }) {
  const title =
    view === "game"
      ? "Salle de jeu"
      : view === "journal"
        ? "Journal de session"
        : "Règles du jeu";
  const description =
    view === "game"
      ? isLocalGame
        ? "Démonstration sur Hardhat avec VRF simulé."
        : "La roulette à multiplicateurs sur Ethereum Sepolia."
      : view === "journal"
        ? "Retrouve les actions observées depuis l’ouverture de cette session."
        : "Les mises, les probabilités et les gains de Proof of Luck.";
  return (
    <>
      <a href="#contenu" className="skip">
        Aller au contenu
      </a>
      <Header view={view} />
      <main id="contenu">
        <div className="page-heading">
          <div>
            <h1>
              {title}
              <span className="heading-dot" aria-hidden="true">
                .
              </span>
            </h1>
            <p>{description}</p>
          </div>
          {view === "game" && (
            <Link className="rules-link" href="/regles">
              <BookOpen size={16} />
              Règles du jeu
              <ChevronRight size={14} />
            </Link>
          )}
        </div>
        {view === "game" ? (
          <>
            <div className="upper-grid">
              <Roulette />
              <aside>
                <Balance />
                <Faucet />
              </aside>
            </div>
            <div className="lower-grid">
              <Journal />
              <Odds />
            </div>
          </>
        ) : view === "journal" ? (
          <Journal full />
        ) : (
          <Rules />
        )}
      </main>
      <footer>
        <span>
          <Clover size={15} /> Proof of Luck
        </span>
        <span>
          Projet Alyra <span aria-hidden="true">·</span> LUCK fictif, sans
          valeur réelle
        </span>
      </footer>
    </>
  );
}
