import { parseEventLogs, type Address, type Hex } from "viem";
import { consumerAbi } from "./abi";

export function assertReceiptConsumption(logs: readonly { address: Address; topics: readonly Hex[]; data: Hex }[], consumer: Address, uid: Hex, commitment: Hex, recipient: Address) {
  const event = parseEventLogs({ abi: consumerAbi, logs: logs as any }).find((log) =>
    log.address.toLowerCase() === consumer.toLowerCase()
    && log.eventName === "ReceiptConsumed"
    && log.args.uid === uid
    && log.args.receiptCommitment === commitment
    && log.args.recipient?.toLowerCase() === recipient.toLowerCase(),
  );
  if (!event) throw new Error("receipt consumer transaction does not match the verified run");
}
