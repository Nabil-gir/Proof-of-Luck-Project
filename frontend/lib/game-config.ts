import { getAddress, isAddress } from "viem";
import { hardhat, sepolia } from "wagmi/chains";

export const isLocalGame =
  process.env.NODE_ENV === "development" &&
  process.env.NEXT_PUBLIC_PROOF_OF_LUCK_NETWORK === "local";
export const gameChain = isLocalGame ? hardhat : sepolia;
export const gameNetworkLabel = isLocalGame ? "Hardhat local" : "Sepolia";
export const localRpc = "http://127.0.0.1:8545";
export const sepoliaRpc = "https://ethereum-sepolia-rpc.publicnode.com";
export const gameRpc = isLocalGame ? localRpc : sepoliaRpc;
export const confirmations = isLocalGame ? 1 : 2;
export const sepoliaCoordinator = "0x9ddfaca8183c41ad55329bdeed9f6a8d53168b1b";

function configuredAddress(value: string | undefined) {
  const address = value?.trim();
  return address && isAddress(address) && !/^0x0+$/.test(address)
    ? getAddress(address)
    : undefined;
}

// La V1 reste sur Sepolia. Une ancienne variable de production ne doit pas la réactiver.
const sepoliaV2 = "0x4066A273C3cebbfb2e66d565A11A70Bed67cf582";
const address = process.env.NEXT_PUBLIC_PROOF_OF_LUCK_ADDRESS;
const legacy = address?.toLowerCase() === "0x569c40de03c05d6b90bd53844efa1d6fd2b3ee77";
export const gameAddress = configuredAddress(
  !isLocalGame && (address === undefined || legacy) ? sepoliaV2 : address,
);

export function transactionLink(hash?: string) {
  if (isLocalGame || !hash || !/^0x[0-9a-f]{64}$/i.test(hash)) return undefined;
  return `https://sepolia.etherscan.io/tx/${hash}`;
}
