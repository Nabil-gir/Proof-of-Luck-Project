const connectButton = document.querySelector("#connect");
const signButton = document.querySelector("#sign");
const walletText = document.querySelector("#wallet");
const count = document.querySelector("#count");
const title = document.querySelector("#title");
const detail = document.querySelector("#detail");
const status = document.querySelector("#status");
const proofs = document.querySelector("#proofs");
const signingWallet = window.ethereum;
const pendingKey = "proof-of-luck-signed-transaction";
const labels = {
  subscription: "Abonnement VRF",
  fund: "Financement VRF",
  token: "Déploiement du jeton",
  game: "Déploiement du jeu",
  reserve: "Transfert de la réserve",
  consumer: "Inscription du consommateur",
  retire: "Retrait de l’ancien consommateur",
};

let state;
let signing = false;
let refreshing = false;
let connected = false;
let notice = "";

function render() {
  if (!state) return;
  const completed = Object.keys(state.done).length;
  count.textContent = `${completed} / ${state.total} transactions confirmées`;
  walletText.textContent = `Adresse attendue : ${state.wallet}`;
  title.textContent = state.next?.title ?? "Déploiement confirmé";
  detail.textContent = state.next?.detail ?? `Jeton : ${state.token} · Jeu : ${state.game}`;
  signButton.disabled = !connected || !state.next || !!state.pending || signing || !!localStorage.getItem(pendingKey);
  signButton.hidden = !state.next;
  connectButton.disabled = signing;
  status.textContent = state.pending
    ? "Transaction envoyée. Deux confirmations Sepolia attendues."
    : state.error || notice || (connected ? "MetaMask connecté au compte Sepolia attendu." : "");

  proofs.replaceChildren();
  for (const [step, hash] of Object.entries(state.done)) {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.textContent = labels[step];
    link.href = `https://sepolia.etherscan.io/tx/${hash}`;
    link.target = "_blank";
    link.rel = "noreferrer";
    item.append(link);
    proofs.append(item);
  }
}

async function updateWallet() {
  if (!state || !signingWallet) return false;
  const accounts = await signingWallet.request({ method: "eth_accounts" });
  const chain = await signingWallet.request({ method: "eth_chainId" });
  connected = accounts[0]?.toLowerCase() === state.wallet.toLowerCase() && BigInt(chain) === BigInt(state.chain);
  return connected;
}

async function reportSavedHash() {
  const saved = localStorage.getItem(pendingKey);
  if (!saved) return;
  const response = await fetch("/api/submitted", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: saved,
  });
  if (!response.ok) throw new Error("Transmission du hash en attente.");
  localStorage.removeItem(pendingKey);
}

async function refresh() {
  if (refreshing) return;
  refreshing = true;
  try {
    await reportSavedHash();
    const response = await fetch("/api/state");
    if (!response.ok) throw new Error();
    state = await response.json();
    if (!signing) await updateWallet();
    render();
  } catch {
    status.textContent = "Suivi momentanément indisponible. Garde cette page ouverte, la vérification reprendra.";
    signButton.disabled = true;
  } finally {
    refreshing = false;
  }
}

connectButton.addEventListener("click", async () => {
  if (!signingWallet) {
    notice = "Ouvre cette adresse dans le navigateur où l’extension MetaMask est installée.";
    render();
    return;
  }
  if (!state) return;
  try {
    await signingWallet.request({ method: "eth_requestAccounts" });
    const chain = await signingWallet.request({ method: "eth_chainId" });
    if (BigInt(chain) !== BigInt(state.chain)) {
      await signingWallet.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0xaa36a7" }] });
    }
    notice = await updateWallet()
      ? ""
      : "Sélectionne le compte de déploiement indiqué dans MetaMask.";
  } catch (error) {
    notice = error?.code === 4001 ? "Connexion refusée." : "Active le réseau de test Ethereum Sepolia et reconnecte MetaMask.";
  }
  render();
});

signButton.addEventListener("click", async () => {
  if (!state?.next || state.pending || signing || localStorage.getItem(pendingKey)) return;
  const next = state.next;
  signing = true;
  notice = "Vérifie la transaction et confirme-la dans MetaMask.";
  render();
  try {
    if (!await updateWallet()) {
      notice = "Sélectionne le compte et le réseau Ethereum Sepolia attendus.";
      return;
    }
    const hash = await signingWallet.request({ method: "eth_sendTransaction", params: [next.transaction] });
    localStorage.setItem(pendingKey, JSON.stringify({ step: next.step, hash }));
    notice = "Transaction envoyée. Vérification du reçu en cours.";
    await reportSavedHash();
    state.pending = { step: next.step, hash };
  } catch (error) {
    notice = localStorage.getItem(pendingKey)
      ? "Hash conservé dans ce navigateur. Transmission au suivi en cours."
      : error?.code === 4001
        ? "Signature refusée. Tu peux reprendre cette étape."
        : "Envoi interrompu. Vérifie l’activité de MetaMask avant de relancer.";
  } finally {
    signing = false;
    render();
    await refresh();
  }
});

void refresh();
setInterval(() => void refresh(), 4_000);
