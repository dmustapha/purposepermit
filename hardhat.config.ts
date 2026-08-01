import hardhatToolboxViemPlugin from "@nomicfoundation/hardhat-toolbox-viem";
import noxPlugin from "@iexec-nox/nox-hardhat-plugin";
import { defineConfig } from "hardhat/config";

const sepoliaKey = process.env.SEPOLIA_PRIVATE_KEY;

export default defineConfig({
  plugins: [hardhatToolboxViemPlugin, noxPlugin],
  solidity: { version: "0.8.35", settings: { optimizer: { enabled: true }, viaIR: true } },
  networks: {
    default: { type: "edr-simulated", chainId: 31337 },
    sepolia: {
      type: "http",
      url: process.env.SEPOLIA_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com",
      chainId: 11155111,
      accounts: sepoliaKey ? [sepoliaKey] : [],
    },
  },
});
