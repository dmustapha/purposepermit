export type SafeRun = {
  runId: string;
  status: "reserved" | "submitted" | "running" | "validating" | "completed" | "failed" | "unresolved";
  settlementTxHash: `0x${string}`;
  result?: { value: number; unit: string };
  receiptUid?: `0x${string}`;
  receiptCommitment?: `0x${string}`;
  receiptConsumerAddress?: `0x${string}`;
  receiptConsumerTxHash?: `0x${string}`;
  observedAt: string;
};

export async function waitForRunTerminal(readRun: () => Promise<SafeRun>, options: { attempts?: number; delayMs?: number } = {}) {
  const attempts = options.attempts ?? 120;
  const delayMs = options.delayMs ?? 2_000;
  let run: SafeRun | undefined;
  for (let index = 0; index < attempts; index += 1) {
    run = await readRun();
    if (["completed", "failed", "unresolved"].includes(run.status)) return run;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  return run as SafeRun;
}
