import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { network } from "hardhat";
import { createViemHandleClient } from "@iexec-nox/handle";
import { nox } from "@iexec-nox/nox-hardhat-plugin";
import { keccak256, stringToHex, type WalletClient } from "viem";

function singleAccountClient(client: WalletClient): WalletClient {
  const account = client.account;
  if (account === undefined) throw new Error("Researcher wallet has no selected account");
  return new Proxy(client, {
    get(target, property, receiver) {
      if (property === "getAddresses") return async () => [account.address];
      const value = Reflect.get(target, property, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  }) as WalletClient;
}

describe("PurposePermitGate", () => {
  it("denies without consumption, settles only the exact tuple, and rejects on-chain replay", { timeout: 180000 }, async () => {
    const connection = await network.getOrCreate();
    const { decrypt, encryptInput, publicDecrypt } = await nox.connect(connection);
    const publicClient = await connection.viem.getPublicClient();
    const [, researcher] = await connection.viem.getWalletClients();
    const gate = await connection.viem.deployContract("PurposePermitGate", []);
    const permitId = keccak256(stringToHex("purpose-permit/test"));
    const nonce = keccak256(stringToHex("purpose-permit/test/denied"));
    const settledNonce = keccak256(stringToHex("purpose-permit/test/settled"));
    const analysis = keccak256(stringToHex("biomarker.mean.v1/1"));
    const expiry = BigInt(Math.floor(Date.now() / 1000) + 3600);
    const [purpose, uses, expires] = await Promise.all([
      encryptInput(7n, "uint16", gate.address),
      encryptInput(1n, "uint256", gate.address),
      encryptInput(expiry, "uint256", gate.address),
    ]);
    await publicClient.waitForTransactionReceipt({ hash: await gate.write.createPermit([
      permitId, researcher.account.address, analysis, purpose.handle, purpose.handleProof,
      uses.handle, uses.handleProof, expires.handle, expires.handleProof,
    ]) });
    const researcherGate = await connection.viem.getContractAt("PurposePermitGate", gate.address, {
      client: { wallet: researcher, public: publicClient },
    });
    const researcherHandleWallet = await connection.viem.getWalletClient(researcher.account.address);
    const handleClient = await createViemHandleClient(singleAccountClient(researcherHandleWallet), {
      smartContractAddress: (await nox.connect(connection)).noxComputeAddress,
      gatewayUrl: (await nox.connect(connection)).handleGatewayUrl as `http://${string}` | `https://${string}`,
      subgraphUrl: "https://example.com/subgraphs/id/none",
    });
    const wrong = await handleClient.encryptInput(9n, "uint16", gate.address);
    await publicClient.waitForTransactionReceipt({ hash: await researcherGate.write.evaluate([
      permitId, nonce, analysis, wrong.handle, wrong.handleProof,
    ]) });
    const denied = await publicDecrypt((await gate.read.evaluationHandle([permitId, nonce])) as `0x${string}`);
    assert.equal(denied.value, false);
    assert.equal((await decrypt((await gate.read.remainingUsesHandle([permitId])) as `0x${string}`)).value, 1n);
    await assert.rejects(researcherGate.write.finalizePermit([
      permitId, nonce, analysis, denied.decryptionProof,
    ]));
    const matching = await handleClient.encryptInput(7n, "uint16", gate.address);
    await assert.rejects(researcherGate.write.evaluate([
      permitId, settledNonce, keccak256(stringToHex("wrong-analysis")), matching.handle, matching.handleProof,
    ]));
    await publicClient.waitForTransactionReceipt({ hash: await researcherGate.write.evaluate([
      permitId, settledNonce, analysis, matching.handle, matching.handleProof,
    ]) });
    const approved = await publicDecrypt((await gate.read.evaluationHandle([permitId, settledNonce])) as `0x${string}`);
    assert.equal(approved.value, true);
    await publicClient.waitForTransactionReceipt({ hash: await researcherGate.write.finalizePermit([
      permitId, settledNonce, analysis, approved.decryptionProof,
    ]) });
    assert.equal(await gate.read.settled([permitId, settledNonce]), true);
    await assert.rejects(researcherGate.write.finalizePermit([
      permitId, settledNonce, analysis, approved.decryptionProof,
    ]));
  });
});
