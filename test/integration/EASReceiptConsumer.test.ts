import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { network } from "hardhat";
import { encodeAbiParameters, keccak256, parseAbiParameters, stringToHex, zeroHash } from "viem";

const schema = keccak256(stringToHex("purpose-permit/receipt/v1"));
const commitment = keccak256(stringToHex("commitment"));
const digest = keccak256(stringToHex("result"));
const uid = keccak256(stringToHex("uid"));

function receiptData(outcome: number) {
  return encodeAbiParameters(
    parseAbiParameters("bytes32 receiptCommitment, bytes32 resultDigest, uint64 completedAt, uint8 outcome"),
    [commitment, digest, 1n, outcome],
  );
}

describe("EAS receipt consumer", () => {
  it("consumes only the expected verified receipt once", async () => {
    const connection = await network.getOrCreate();
    const publicClient = await connection.viem.getPublicClient();
    const [issuer, recipient, outsider] = await connection.viem.getWalletClients();
    const eas = await connection.viem.deployContract("MockEAS", []);
    const consumer = await connection.viem.deployContract("EASReceiptConsumer", [eas.address, schema, issuer.account.address]);
    const receipt = {
      uid,
      schema,
      time: 1n,
      expirationTime: 0n,
      revocationTime: 0n,
      refUID: zeroHash,
      recipient: recipient.account.address,
      attester: issuer.account.address,
      revocable: false,
      data: receiptData(1),
    };
    await publicClient.waitForTransactionReceipt({ hash: await eas.write.setAttestation([receipt]) });
    const recipientConsumer = await connection.viem.getContractAt("EASReceiptConsumer", consumer.address, { client: { wallet: recipient, public: publicClient } });
    await publicClient.waitForTransactionReceipt({ hash: await recipientConsumer.write.consume([uid, commitment]) });
    assert.equal(await consumer.read.consumedUid([uid]), true);
    assert.equal(await consumer.read.consumedCommitment([commitment]), true);
    await assert.rejects(recipientConsumer.write.consume([uid, commitment]));
    const outsiderConsumer = await connection.viem.getContractAt("EASReceiptConsumer", consumer.address, { client: { wallet: outsider, public: publicClient } });
    await assert.rejects(outsiderConsumer.write.consume([uid, commitment]));
  });

  it("rejects an untrue outcome and mismatched commitments", async () => {
    const connection = await network.getOrCreate();
    const publicClient = await connection.viem.getPublicClient();
    const [issuer, recipient] = await connection.viem.getWalletClients();
    const eas = await connection.viem.deployContract("MockEAS", []);
    const consumer = await connection.viem.deployContract("EASReceiptConsumer", [eas.address, schema, issuer.account.address]);
    const receipt = { uid, schema, time: 1n, expirationTime: 0n, revocationTime: 0n, refUID: zeroHash, recipient: recipient.account.address, attester: issuer.account.address, revocable: false, data: receiptData(0) };
    await publicClient.waitForTransactionReceipt({ hash: await eas.write.setAttestation([receipt]) });
    const recipientConsumer = await connection.viem.getContractAt("EASReceiptConsumer", consumer.address, { client: { wallet: recipient, public: publicClient } });
    await assert.rejects(recipientConsumer.write.consume([uid, commitment]));
    await publicClient.waitForTransactionReceipt({ hash: await eas.write.setAttestation([{ ...receipt, data: receiptData(1) }]) });
    await assert.rejects(recipientConsumer.write.consume([uid, zeroHash]));
  });
});
