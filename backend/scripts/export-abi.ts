import { mkdir, readFile, writeFile } from "node:fs/promises";

const output = new URL("../../frontend/lib/abi/", import.meta.url);
await mkdir(output, { recursive: true });

for (const name of ["LuckyToken", "ProofOfLuck", "ProofOfLuckV2"]) {
  const artifact = new URL(`../artifacts/contracts/${name}.sol/${name}.json`, import.meta.url);
  const { abi } = JSON.parse(await readFile(artifact, "utf8"));
  await writeFile(new URL(`${name}.json`, output), JSON.stringify(abi, null, 2) + "\n");
}
