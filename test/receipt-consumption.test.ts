import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { encodeEventTopics, keccak256, stringToHex } from "viem";
import { consumerAbi } from "../lib/abi";
import { assertReceiptConsumption } from "../lib/receipt-consumption";

const uid = keccak256(stringToHex("receipt/uid"));
const commitment = keccak256(stringToHex("receipt/commitment"));
const recipient = "0x00000000000000000000000000000000000000a1" as const;
const consumer = "0x00000000000000000000000000000000000000c1" as const;

describe("receipt consumption verification", () => {
  it("accepts only the configured consumer event for the run recipient and commitment", () => {
    const topics = encodeEventTopics({ abi: consumerAbi, eventName: "ReceiptConsumed", args: { uid, receiptCommitment: commitment, recipient } });
    assert.doesNotThrow(() => assertReceiptConsumption([{ address: consumer, topics: topics.filter((topic): topic is `0x${string}` => typeof topic === "string"), data: "0x" }], consumer, uid, commitment, recipient));
  });

  it("rejects a receipt-consumed event from a different consumer", () => {
    const topics = encodeEventTopics({ abi: consumerAbi, eventName: "ReceiptConsumed", args: { uid, receiptCommitment: commitment, recipient } });
    assert.throws(() => assertReceiptConsumption([{ address: "0x00000000000000000000000000000000000000c2", topics: topics.filter((topic): topic is `0x${string}` => typeof topic === "string"), data: "0x" }], consumer, uid, commitment, recipient));
  });
});
