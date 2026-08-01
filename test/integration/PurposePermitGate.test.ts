import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { network } from "hardhat";
import { createViemHandleClient } from "@iexec-nox/handle";
import { nox } from "@iexec-nox/nox-hardhat-plugin";
import { keccak256, stringToHex, type WalletClient } from "viem";

const PURPOSE = 7n;
const WRONG_PURPOSE = 9n;
const ANALYSIS = keccak256(stringToHex("biomarker.mean.v1/1"));

async function researcherEncryptor(
  researcher: WalletClient,
  noxComputeAddress: `0x${string}`,
  handleGatewayUrl: string,
) {
  return createViemHandleClient(researcher, {
    smartContractAddress: noxComputeAddress,
    gatewayUrl: handleGatewayUrl as `http://${string}` | `https://${string}`,
    subgraphUrl: "https://example.com/subgraphs/id/none",
  });
}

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

describe("PurposePermit Gate 1 — confidential policy to one-use settlement", () => {
  it(
    "keeps policy encrypted, settles only a proof-backed approved request, and rejects replay",
    { timeout: 180_000 },
    async () => {
      const connection = await network.getOrCreate();
      const { decrypt, encryptInput, publicDecrypt, noxComputeAddress, handleGatewayUrl } = await nox.connect(connection);
      const publicClient = await connection.viem.getPublicClient();
      const [owner, researcher] = await connection.viem.getWalletClients();
      const permit = await connection.viem.deployContract("PurposePermitGate", []);
      const permitId = keccak256(stringToHex("purpose-permit/local/happy"));
      const expiry = BigInt(Math.floor(Date.now() / 1000) + 3_600);

      const [purpose, uses, expires] = await Promise.all([
        encryptInput(PURPOSE, "uint16", permit.address),
        encryptInput(1n, "uint256", permit.address),
        encryptInput(expiry, "uint256", permit.address),
      ]);
      const createHash = await permit.write.createPermit([
        permitId,
        researcher.account.address,
        ANALYSIS,
        purpose.handle,
        purpose.handleProof,
        uses.handle,
        uses.handleProof,
        expires.handle,
        expires.handleProof,
      ]);
      await publicClient.waitForTransactionReceipt({ hash: createHash });

      const researcherPermit = await connection.viem.getContractAt(
        "PurposePermitGate",
        permit.address,
        { client: { wallet: researcher, public: publicClient } },
      );
      const researcherHandleWallet = await connection.viem.getWalletClient(researcher.account.address);
      const nonce = keccak256(stringToHex("purpose-permit/local/nonce-1"));
      const approvedRequest = await (await researcherEncryptor(singleAccountClient(researcherHandleWallet), noxComputeAddress, handleGatewayUrl))
        .encryptInput(PURPOSE, "uint16", permit.address);
      const evaluateHash = await researcherPermit.write.evaluate([
        permitId,
        nonce,
        ANALYSIS,
        approvedRequest.handle,
        approvedRequest.handleProof,
      ]);
      await publicClient.waitForTransactionReceipt({ hash: evaluateHash });

      const authorization = (await permit.read.evaluationHandle([permitId, nonce])) as `0x${string}`;
      const verdict = await publicDecrypt(authorization);
      assert.equal(verdict.value, true);
      const usesAfterApproval = (await permit.read.remainingUsesHandle([permitId])) as `0x${string}`;
      assert.equal((await decrypt(usesAfterApproval)).value, 0n);

      const settleHash = await researcherPermit.write.finalizePermit([permitId, nonce, ANALYSIS, verdict.decryptionProof]);
      await publicClient.waitForTransactionReceipt({ hash: settleHash });
      assert.equal(await permit.read.settled([permitId, nonce]), true);
      await assert.rejects(researcherPermit.write.finalizePermit([permitId, nonce, ANALYSIS, verdict.decryptionProof]));
    },
  );

  it(
    "returns only a false terminal decision for a wrong purpose and creates no settlement",
    { timeout: 180_000 },
    async () => {
      const connection = await network.getOrCreate();
      const { decrypt, encryptInput, publicDecrypt, noxComputeAddress, handleGatewayUrl } = await nox.connect(connection);
      const publicClient = await connection.viem.getPublicClient();
      const [, researcher] = await connection.viem.getWalletClients();
      const permit = await connection.viem.deployContract("PurposePermitGate", []);
      const permitId = keccak256(stringToHex("purpose-permit/local/denial"));
      const expiry = BigInt(Math.floor(Date.now() / 1000) + 3_600);
      const [purpose, uses, expires] = await Promise.all([
        encryptInput(PURPOSE, "uint16", permit.address),
        encryptInput(1n, "uint256", permit.address),
        encryptInput(expiry, "uint256", permit.address),
      ]);
      const createHash = await permit.write.createPermit([
        permitId,
        researcher.account.address,
        ANALYSIS,
        purpose.handle,
        purpose.handleProof,
        uses.handle,
        uses.handleProof,
        expires.handle,
        expires.handleProof,
      ]);
      await publicClient.waitForTransactionReceipt({ hash: createHash });

      const researcherPermit = await connection.viem.getContractAt(
        "PurposePermitGate",
        permit.address,
        { client: { wallet: researcher, public: publicClient } },
      );
      const researcherHandleWallet = await connection.viem.getWalletClient(researcher.account.address);
      const nonce = keccak256(stringToHex("purpose-permit/local/nonce-denied"));
      const request = await (await researcherEncryptor(singleAccountClient(researcherHandleWallet), noxComputeAddress, handleGatewayUrl))
        .encryptInput(WRONG_PURPOSE, "uint16", permit.address);
      const evaluateHash = await researcherPermit.write.evaluate([
        permitId,
        nonce,
        ANALYSIS,
        request.handle,
        request.handleProof,
      ]);
      await publicClient.waitForTransactionReceipt({ hash: evaluateHash });

      const authorization = (await permit.read.evaluationHandle([permitId, nonce])) as `0x${string}`;
      const verdict = await publicDecrypt(authorization);
      assert.equal(verdict.value, false);
      await assert.rejects(permit.write.finalizePermit([permitId, nonce, ANALYSIS, verdict.decryptionProof]));
      assert.equal(await permit.read.settled([permitId, nonce]), false);
      const remaining = (await permit.read.remainingUsesHandle([permitId])) as `0x${string}`;
      assert.equal((await decrypt(remaining)).value, 1n);
    },
  );
});
