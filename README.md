# PurposePermit: a one-use right for private research compute

PurposePermit turns an owner-approved analysis into a one-use capability. A browser encrypts the fixed purpose, a confidential policy returns a bounded decision, and an approved request can settle exactly once on Ethereum Sepolia.

It is deliberately narrow: no raw data download, no free-form query surface, and no result bundle in the browser.

[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Next.js](https://img.shields.io/badge/Next.js-15-black?logo=next.js)](https://nextjs.org/)
[![Solidity](https://img.shields.io/badge/Solidity-0.8-363636?logo=solidity)](https://soliditylang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

## What It Is

PurposePermit is a privacy-preserving authorization layer for a fixed research computation. The requester may ask only for the approved aggregate, while encrypted policy data remains private and the final on-chain action is replay-safe.

## Features

- **Fixed analysis:** `biomarker.mean.v1` is versioned and bounded.
- **Opaque session:** a signed, short-lived session authenticates the requester.
- **Private policy:** Nox evaluates encrypted authorization state.
- **Public finality:** a bounded public decision gates a one-use settlement.
- **Fail-closed execution:** a denied decision creates no settlement or run.
- **Replay protection:** nonce commitments bind each settled permit to one use.

## How It Works

```text
Requester wallet
  │ connect + sign session
  ▼
PurposePermit web app
  │ encrypt fixed purpose
  ▼
PurposePermitGate (Sepolia) ── Nox confidential policy
  │ public terminal decision
  ├─ denied: stop, no settlement
  └─ approved: one-use settlement → controlled run → proof reference
```

## Tech Stack

| Layer | Technology |
|---|---|
| Web app | Next.js, React, TypeScript |
| Contracts | Solidity, Hardhat, Viem |
| Confidential policy | iExec Nox |
| Attestation | Ethereum Attestation Service |
| Network | Ethereum Sepolia |

## Testing

```bash
npm test
# 27 passing, 1 integration test skipped without live settlement inputs
```

The suite covers session authentication, fixed request validation, Nox policy decisions, one-use settlement, EAS receipt checks, bounded result validation, and replay protection.

## Smart Contracts (Ethereum Sepolia, chainId `11155111`)

| Contract | Address | Purpose |
|---|---|---|
| PurposePermitGate | [`0x08eA69fd70F5C57C64a607C2D05bA7Fd972e1380`](https://sepolia.etherscan.io/address/0x08eA69fd70F5C57C64a607C2D05bA7Fd972e1380) | Encrypted policy evaluation and one-use settlement |
| EASReceiptConsumer | [`0x2c1a75c30662121f4a5146550e01574d3688e46d`](https://sepolia.etherscan.io/address/0x2c1a75c30662121f4a5146550e01574d3688e46d) | Independent receipt-consumption verification |

## Run Locally

```bash
git clone https://github.com/dmustapha/purposepermit.git
cd purposepermit
npm install
npm run dev
```

Copy `.env.example` to `.env` and provide the required Sepolia, Nox, EAS, and Ocean configuration. Never expose a private key in client-side variables.

Built for the [WTF Hackathon Summer Edition](https://dorahacks.io/hackathon/wtf-hackathon/detail) (iExec Nox).

## License

MIT
