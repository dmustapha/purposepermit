import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { network } from "hardhat";
import { encodeAbiParameters, keccak256, parseAbiParameters, stringToHex, zeroHash } from "viem";

const schema = keccak256(stringToHex("purpose-permit/receipt/v1"));
const uid = keccak256(stringToHex("receipt/uid"));
const commitment = keccak256(stringToHex("receipt/commitment"));
const digest = keccak256(stringToHex("result/digest"));

describe("EASReceiptConsumer", () => {
  it("consumes only the exact issuer schema recipient and commitment once", async () => {
    const connection = await network.getOrCreate();
    const publicClient = await connection.viem.getPublicClient();
    const [issuer, recipient, outsider] = await connection.viem.getWalletClients();
    const eas = await connection.viem.deployContract("MockEAS", []);
    const consumer = await connection.viem.deployContract("EASReceiptConsumer", [eas.address, schema, issuer.account.address]);
    const data = encodeAbiParameters(parseAbiParameters("bytes32 receiptCommitment, bytes32 resultDigest, uint64 completedAt, uint8 outcome"), [commitment, digest, 1n, 1]);
    await publicClient.waitForTransactionReceipt({ hash: await eas.write.setAttestation([{ uid, schema, time: 1n, expirationTime: 0n, revocationTime: 0n, refUID: zeroHash, recipient: recipient.account.address, attester: issuer.account.address, revocable: false, data }]) });
    const recipientConsumer = await connection.viem.getContractAt("EASReceiptConsumer", consumer.address, { client: { wallet: recipient, public: publicClient } });
    await publicClient.waitForTransactionReceipt({ hash: await recipientConsumer.write.consume([uid, commitment]) });
    assert.equal(await consumer.read.consumedUid([uid]), true);
    await assert.rejects(recipientConsumer.write.consume([uid, commitment]));
    const outsiderConsumer = await connection.viem.getContractAt("EASReceiptConsumer", consumer.address, { client: { wallet: outsider, public: publicClient } });
    await assert.rejects(outsiderConsumer.write.consume([uid, commitment]));
  });
});
