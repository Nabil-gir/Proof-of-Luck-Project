"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Blocks,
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
  Timer,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import { SepoliaGuide } from "./sepolia-guide";
import { GameHistory } from "./game-history";
import { WalletControl } from "./wallet-control";
import { useGame } from "./game-provider";
import { useLuckWallet } from "./wallet-provider";
import { Button } from "./ui/button";
import { gameAddress, gameNetworkLabel, isLocalGame, transactionLink } from "@/lib/game-config";
import { formatLuck, luckUnit } from "@/lib/game";
import { payouts, roundStatus } from "@/lib/round";

type View = "game" | "journal" | "history" | "rules" | "sepolia";
const links = [
  { view: "game", href: "/", name: "Salle de jeu", icon: Gamepad2 },
  { view: "journal", href: "/journal", name: "Journal", icon: History },
  { view: "history", href: "/historique", name: "Historique", icon: ListOrdered },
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

function Elapsed({ start, sent }: { start: number; sent: boolean }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(interval);
  }, []);
  const elapsed = Math.max(0, Math.floor((now - start) / 1000));
  const minutes = Math.floor(elapsed / 60);
  const twoDigits = (n: number) => String(n).padStart(2, "0");
  return (
    <span className="draw-time" role="timer" aria-live="off">
      <Timer size={14} aria-hidden="true" />
      {minutes >= 60 && Math.floor(minutes / 60) + " h "}{twoDigits(minutes % 60)}:{twoDigits(elapsed % 60)}
      {sent ? " depuis l’envoi" : " depuis l’inclusion"}
    </span>
  );
}

function BetProgress({ hash, requestId, message }: { hash?: string; requestId?: bigint; message: string }) {
  const { progress } = useGame();
  const { count, target, head, sentAt, minedAt, unavailable } = progress;
  const included = requestId !== undefined || !!count;
  const waiting = isLocalGame ? included : !!target && count === target;
  const filled = isLocalGame && included ? 1 : count ?? 0;
  const start = sentAt ?? minedAt;
  const Icon = waiting ? RadioTower : Blocks;
  const title = waiting ? (isLocalGame ? "Tirage en cours" : "En attente du tirage Chainlink")
    : included ? "Mise incluse dans un bloc" : "Confirmation de la mise en cours";
  return (
    <div className="game-status" data-pending="true">
      <div className="draw-orbit" aria-hidden="true"><Icon size={15} /></div>
      <div id="round-status" className="game-status-copy">
        <div role="status" aria-atomic="true">
          <strong>{title}</strong>
          {unavailable ? "Lecture du réseau interrompue. Nouvelle tentative en cours."
            : isLocalGame ? message
            : !included ? "En attente d’inclusion sur Sepolia."
            : !hash ? "Requête VRF enregistrée. Résultat en attente."
            : count === undefined ? "Vérification des confirmations…"
            : <>{count}/{target} confirmations sur Sepolia</>}
        </div>
        {hash && <TransactionProof hash={hash} label="Mise sur Etherscan" className="round-proof" />}
      </div>
      <Link href="/journal" className="draw-link">
        Suivre dans le journal <ArrowUpRight size={14} aria-hidden="true" />
      </Link>
      <div className="bet-track" aria-hidden="true">
        <span className="bet-blocks">
          {Array.from({ length: target ?? 1 }, (_, index) => (
            <span key={index} data-state={
              index < filled ? "done"
                : !included && index === 0 ? "active" : undefined
            } />
          ))}
        </span>
        <span data-state={waiting ? "active" : undefined} />
      </div>
      <div className="draw-details">
        {start && <Elapsed start={start} sent={!!sentAt} />}
        {head !== undefined && <span>Bloc n° {number.format(head)}</span>}
        {!isLocalGame && requestId !== undefined && (
          <details>
            <summary>Requête VRF</summary>
            <code>{requestId.toString()}</code>
          </details>
        )}
      </div>
    </div>
  );
}

function Roulette() {
  const {
    round, roundHash, activity, canPlay, playBlock, player, options,
    selectedStake, canSelectStake, setStakeChoice, execute,
  } = useGame();
  const transaction = activity?.action === "play" ? activity : undefined;
  const confirming = transaction?.phase === "broadcast";
  const active = transaction?.phase === "signature" || confirming;
  const drawing = round.phase === "awaitingVrf" && !active;
  const settled = round.phase === "settled" && !active ? round : undefined;
  const status = roundStatus(round, isLocalGame);
  const transactionMessage = active || transaction?.phase === "rejected" || transaction?.phase === "failed";
  const blockMessage = (round.phase === "idle" || settled) ? playBlock : undefined;
  const resultProof = settled && !transactionMessage && !!roundHash;
  const message = (transactionMessage ? transaction?.message : undefined)
    ?? (resultProof ? status.text : blockMessage ?? status.text);
  const proofHash = transactionMessage ? transaction?.hash : roundHash;
  const proofLabel = resultProof ? "Versement sur Etherscan" : "Voir sur Etherscan";
  const showMessage = !settled || message !== status.text || resultProof;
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
      </div>
      <div className="bet-row">
        <label className="stake-label muted small" htmlFor="stake">Montant de la mise</label>
        <span className="icon-tile orange stake-icon" aria-hidden="true"><Ticket /></span>
        <select
          id="stake"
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
        <div className="bet-result" role="status">
          {settled && (
            <div className="wheel-result light-outline" data-highlight="true" key={settled.requestId.toString()}>
              <span className="wheel-multiplier">×{number.format(Number(settled.multiplierTenths) / 10)}</span>
              <span className="wheel-payout">{settled.payoutLuck} LUCK<span className="payout-suffix"> versés</span></span>
            </div>
          )}
        </div>
        <Button className="bet-button" disabled={!canPlay} onClick={() => void execute("play")} aria-describedby="round-status">
          <Ticket size={15} />
          {`Miser ${number.format(selectedStake)} LUCK`}
        </Button>
      </div>
      {confirming || drawing ? (
        <BetProgress
          hash={confirming ? transaction.hash : roundHash}
          requestId={drawing ? round.requestId : undefined}
          message={confirming ? transaction.message : status.text}
        />
      ) : (
        <div className="game-status" data-empty={!showMessage}>
          {showMessage && <Info size={15} aria-hidden="true" />}
          <div id="round-status" className="game-status-copy" role="status">
            {showMessage && (
              <div>
                {message}
                {proofHash && <TransactionProof hash={proofHash} label={proofLabel} className="round-proof" />}
              </div>
            )}
            {resultProof && blockMessage && <div>{blockMessage}</div>}
          </div>
        </div>
      )}
    </section>
  );
}

function Balance() {
  const { connected } = useLuckWallet();
  const { player, availability, round } = useGame();
  const message = round.phase === "unavailable"
    ? connected ? "Lecture LUCK indisponible" : "Wallet déconnecté"
    : availability ?? `Solde lu sur ${gameNetworkLabel}`;
  return (
    <section className="card balance side-card">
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
    </section>
  );
}

function Faucet() {
  const { player, noGas, activity, availability, round, canClaim, faucetEmpty, execute } = useGame();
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
        Réclame <strong>100 LUCK</strong> pour jouer avec ton wallet.
        {!isLocalGame && " Les frais réseau se paient en ETH Sepolia."}
      </p>
      {!isLocalGame && (
        <Link href="/sepolia" className="gas-guide-link">
          <Diamond size={15} aria-hidden="true" /> Obtenir des ETH Sepolia gratuits
          <ChevronRight size={16} aria-hidden="true" />
        </Link>
      )}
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
        {noGas ? "Solde de 0 ETH Sepolia. Suis le guide pour en obtenir." : message}
      </p>
    </section>
  );
}

function TransactionProof({ hash, label, className }: { hash: string; label: string; className?: string }) {
  const href = transactionLink(hash);
  const style = className ? `entry-proof ${className}` : "entry-proof";
  return href ? (
    <a className={style} href={href} target="_blank" rel="noopener noreferrer">
      {label} <ArrowUpRight size={13} aria-hidden="true" />
    </a>
  ) : (
    <code className={style} title={hash}>{hash.slice(0, 10)}…{hash.slice(-6)}</code>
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
                  {entry.transactionHash && <TransactionProof hash={entry.transactionHash} label="Transaction" />}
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
  const rules = [
    {
      icon: Coins,
      title: "Miser",
      text: "Choisis une mise de 10 à 1 000 LUCK et confirme-la dans ton wallet. Une partie peut être en attente par adresse, sur dix au total.",
    },
    {
      icon: RadioTower,
      title: "Attendre le tirage",
      text: "Chaque mise acceptée déclenche sa propre requête Chainlink VRF. La réponse arrive sur la chaîne, sans délai garanti.",
    },
    {
      icon: ShieldCheck,
      title: "Recevoir son gain",
      text: "Au règlement du tirage, le contrat verse le gain LUCK directement dans le solde de ton wallet.",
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
          Les LUCK V2 sont des crédits de test non transférables. Aucun achat ni retrait en argent réel. Chaque transaction nécessite des frais de réseau.
          Les soldes et les parties de la V1 restent sur l’ancien contrat. Une réponse manquante peut bloquer la partie sans remboursement automatique. Retour théorique de 97,6 % selon la table des gains. Chaque tirage est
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
        : view === "sepolia" ? "Obtenir des ETH Sepolia"
        : view === "history" ? "Historique des parties" : "Règles du jeu";
  const description =
    view === "game"
      ? isLocalGame
        ? "Démonstration sur Hardhat avec VRF simulé."
        : "Roulette de démonstration sur Sepolia."
      : view === "journal"
        ? "Retrouve les actions observées depuis l’ouverture de cette session."
        : view === "sepolia" ? "Les ETH de test couvrent les frais du réseau. Les LUCK servent uniquement à miser."
        : view === "history" ? "Retrouve les mises et les versements enregistrés par le contrat sur " + gameNetworkLabel + "."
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
        ) : view === "sepolia" ? (
          <SepoliaGuide />
        ) : view === "journal" ? (
          <Journal full />
        ) : view === "history" ? (
          <GameHistory />
        ) : (
          <Rules />
        )}
      </main>
      <footer>
        <span>
          <Clover size={15} /> Proof of Luck
        </span>
        {!isLocalGame && gameAddress && (
          <a className="draw-link" href={"https://sepolia.etherscan.io/address/" + gameAddress} target="_blank" rel="noopener noreferrer">
            Contrat V2 <ArrowUpRight size={13} />
          </a>
        )}
        <span>Projet Alyra <span aria-hidden="true">·</span> LUCK fictif, sans valeur réelle</span>
      </footer>
    </>
  );
}
