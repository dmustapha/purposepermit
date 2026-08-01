import { network } from "hardhat";
import {
  createPublicClient,
  createWalletClient,
  encodePacked,
  http,
  keccak256,
  type Address,
  type Hex,
  zeroAddress,
  zeroHash,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

const registry = "0x0a7E2Ff54e76B8E6659aedc9103FB21c038050D0" as Address;
const registryAbi = [
  {
    type: "function",
    name: "register",
    stateMutability: "nonpayable",
    inputs: [
      { name: "schema", type: "string" },
      { name: "resolver", type: "address" },
      { name: "revocable", type: "bool" },
    ],
    outputs: [{ type: "bytes32" }],
  },
  {
    type: "function",
    name: "getSchema",
    stateMutability: "view",
    inputs: [{ name: "uid", type: "bytes32" }],
    outputs: [{ type: "tuple", components: [{ name: "uid", type: "bytes32" }, { name: "resolver", type: "address" }, { name: "revocable", type: "bool" }, { name: "schema", type: "string" }] }],
  },
] as const;

async function main() {
  const connection = await network.connect();
  const [deployer] = await connection.viem.getWalletClients();
  const rpc = http(process.env.SEPOLIA_RPC_URL);
  const publicClient = createPublicClient({ chain: sepolia, transport: rpc });
  const deployerKey = process.env.SEPOLIA_PRIVATE_KEY as Hex | undefined;
  if (!deployerKey) throw new Error("SEPOLIA_PRIVATE_KEY is required for Sepolia deployment");
  const signer = privateKeyToAccount(deployerKey);
  if (signer.address.toLowerCase() !== deployer.account.address.toLowerCase()) {
    throw new Error("Hardhat deployer and Sepolia signer do not match");
  }
  const recordedGate = process.env.PURPOSE_PERMIT_GATE_ADDRESS as Address | undefined;
  const gate = recordedGate && (await publicClient.getCode({ address: recordedGate })) !== "0x"
    ? { address: recordedGate }
    : await connection.viem.deployContract("PurposePermitGate", []);
  const wallet = createWalletClient({ account: signer, chain: sepolia, transport: rpc });
  const schemaText = "bytes32 receiptCommitment,bytes32 resultDigest,uint64 completedAt,uint8 outcome";
  const schema = keccak256(encodePacked(["string", "address", "bool"], [schemaText, zeroAddress, false]));
  const existingSchema = await publicClient.readContract({ address: registry, abi: registryAbi, functionName: "getSchema", args: [schema] });
  if (existingSchema.uid === zeroHash) {
    const registration = await wallet.writeContract({ address: registry, abi: registryAbi, functionName: "register", args: [schemaText, zeroAddress, false] });
    await publicClient.waitForTransactionReceipt({ hash: registration });
  }
  const recordedConsumer = process.env.EAS_RECEIPT_CONSUMER_ADDRESS as Address | undefined;
  const consumer = recordedConsumer && (await publicClient.getCode({ address: recordedConsumer })) !== "0x"
    ? { address: recordedConsumer }
    : await connection.viem.deployContract("EASReceiptConsumer", ["0xC2679fBD37d54388Ce493F1DB75320D236e1815e", schema, deployer.account.address]);
  console.log(JSON.stringify({ deployer: deployer.account.address, gate: gate.address, schema, consumer: consumer.address, network: "sepolia" }));
}

await main();
