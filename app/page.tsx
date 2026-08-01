"use client";

import { useState } from "react";
import { createPublicClient, http, keccak256, stringToHex } from "viem";
import { sepolia } from "viem/chains";
import { gateWriteAbi } from "../lib/abi";
import { browserWallet, encryptFixedPurpose } from "../lib/nox";
import type { Address, Hex } from "../lib/types";

type FlowState = "idle" | "connecting" | "signing" | "evaluating" | "settling" | "running" | "complete" | "denied" | "error";

const analysisCommitment = keccak256(stringToHex("biomarker.mean.v1/1"));
const client = createPublicClient({ chain: sepolia, transport: http() });
const publicConfig = {
  NEXT_PUBLIC_PURPOSE_PERMIT_GATE_ADDRESS: process.env.NEXT_PUBLIC_PURPOSE_PERMIT_GATE_ADDRESS,
  NEXT_PUBLIC_PURPOSE_PERMIT_ID: process.env.NEXT_PUBLIC_PURPOSE_PERMIT_ID,
};

function requiredPublicValue(name: "NEXT_PUBLIC_PURPOSE_PERMIT_GATE_ADDRESS" | "NEXT_PUBLIC_PURPOSE_PERMIT_ID") {
  const value = publicConfig[name];
  if (!value || value.startsWith("DEPLOY_")) throw new Error(`${name} is not configured`);
  return value as Hex;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const payload = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(payload.error ?? "Request failed");
  return payload;
}

function statusCopy(state: FlowState) {
  return {
    idle: "Connect your Sepolia wallet to request the fixed approved analysis.",
    connecting: "Checking the connected account and Sepolia network…",
    signing: "Sign the short-lived session challenge in your wallet.",
    evaluating: "Encrypting and evaluating the fixed purpose request…",
    settling: "Submitting the one-use Sepolia settlement…",
    running: "Verifying settlement and starting the controlled run…",
    complete: "Observed run recorded. Inspect the privacy-safe proof.",
    denied: "The private policy denied this request. No settlement or run was created.",
    error: "The live flow stopped safely. Review the observed error below.",
  }[state];
}

export default function Home() {
  const [state, setState] = useState<FlowState>("idle");
  const [error, setError] = useState("");
  const [proofHref, setProofHref] = useState("");

  async function requestAnalysis() {
    try {
      setError("");
      setProofHref("");
      setState("connecting");
      const wallet = browserWallet();
      const [address] = await wallet.requestAddresses();
      if (!address) throw new Error("No wallet account is selected");
      if (await wallet.getChainId() !== sepolia.id) throw new Error("Switch the selected wallet to Ethereum Sepolia");
      const gate = requiredPublicValue("NEXT_PUBLIC_PURPOSE_PERMIT_GATE_ADDRESS") as Address;
      const permitId = requiredPublicValue("NEXT_PUBLIC_PURPOSE_PERMIT_ID");
      const nonce = keccak256(stringToHex(`purpose-permit/ui/${crypto.randomUUID()}`));

      setState("signing");
      const challenge = await postJson<{ message: string }>("/api/session/challenge", { address });
      const signature = await wallet.signMessage({ account: address, message: challenge.message });
      await postJson("/api/session/verify", { address, message: challenge.message, signature });
      await postJson("/api/requests", { analysisId: "biomarker.mean.v1", analysisVersion: "1", permitId, nonceCommitment: nonce });

      setState("evaluating");
      const { client: nox, encryptedPurpose } = await encryptFixedPurpose(wallet, gate);
      const evaluation = await wallet.writeContract({ account: address, address: gate, abi: gateWriteAbi, functionName: "evaluate", args: [permitId, nonce, analysisCommitment, encryptedPurpose.handle, encryptedPurpose.handleProof] });
      await client.waitForTransactionReceipt({ hash: evaluation });
      const handle = await client.readContract({ address: gate, abi: gateWriteAbi, functionName: "evaluationHandle", args: [permitId, nonce] });
      const verdict = await nox.publicDecrypt<"bool">(handle);
      if (!verdict.value) return setState("denied");

      setState("settling");
      const settlement = await wallet.writeContract({ account: address, address: gate, abi: gateWriteAbi, functionName: "finalizePermit", args: [permitId, nonce, analysisCommitment, verdict.decryptionProof] });
      await client.waitForTransactionReceipt({ hash: settlement });
      setState("running");
      const run = await postJson<{ runId: string }>("/api/runs", { settlementTxHash: settlement });
      setProofHref(`/proof?runRef=${encodeURIComponent(run.runId)}`);
      setState("complete");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unexpected live-flow error");
      setState("error");
    }
  }

  return <main className="shell">
    <section className="masthead">
      <nav className="nav"><a className="brand" href="/"><i className="brand-mark" />PurposePermit</a><a href="/proof">Public proof</a></nav>
      <div className="hero"><div><p className="eyebrow">Owner-approved research compute</p><h1>One approved question. One bounded result.</h1><p className="hero-copy">A private capability for a fixed research analysis. <strong>No data download. No free-form query.</strong></p></div><p className="run-rule"><b>Capability rule</b><br />Private policy decides the right. A one-use settlement records the outcome.</p></div>
    </section>
    <section className="content">
      <article className="capability"><div><span className="card-label">Calibrated analysis · 01</span><h2>Mean biomarker score</h2><p><code>biomarker.mean.v1</code> is an owner-approved bounded aggregate. The browser never receives underlying records, a result bundle, or an unrestricted query surface.</p><div className="instrument" aria-label="Bounded aggregate instrument"><div className="instrument-ring"><span>Bounded<br />aggregate</span></div><div className="instrument-scale"><i /><i /><i /><i /><i /><i /><i /></div></div><div className="facts"><div className="fact"><b>Output</b><span>One normalized aggregate</span></div><div className="fact"><b>Policy</b><span>Private and non-diagnostic</span></div><div className="fact"><b>Finality</b><span>One settlement per nonce</span></div></div></div>
        <aside className="action-panel"><div><span className="card-label">Approved flow</span><p>{statusCopy(state)}</p>{error && <p role="alert">{error}</p>}</div><button className="action" disabled={!['idle', 'error', 'denied'].includes(state)} onClick={requestAnalysis}>{state === "idle" ? "Connect wallet" : "Request approved analysis"}</button>{proofHref && <a className="proof-link" href={proofHref}>Inspect observed proof <span aria-hidden="true">↗</span></a>}</aside>
      </article>
      <p className="status">Live actions use only the selected Sepolia wallet, the fixed approved analysis, and observed server state.</p>
      <a className="proof-link" href="/proof">Inspect privacy-safe proof references</a>
    </section>
  </main>;
}
