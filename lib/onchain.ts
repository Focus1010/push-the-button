"use client";

import { base } from "viem/chains";
import { createPublicClient, encodeFunctionData, http } from "viem";

declare global {
  interface Window {
    ethereum?: {
      request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
    };
  }
}

const USDC_ABI = [
  {
    type: "function",
    name: "approve",
    stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "value", type: "uint256" }
    ],
    outputs: [{ name: "", type: "bool" }]
  }
] as const;

const ESCROW_ABI = [
  {
    type: "function",
    name: "deposit",
    stateMutability: "nonpayable",
    inputs: [{ name: "amount", type: "uint256" }],
    outputs: []
  }
] as const;

const publicClient = createPublicClient({
  chain: base,
  transport: http(process.env.NEXT_PUBLIC_BASE_RPC_URL ?? "https://mainnet.base.org")
});

export function parseUsdcToMicro(value: string) {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * 1_000_000n + BigInt(`${fraction}000000`.slice(0, 6));
}

async function requireWalletAddress() {
  if (!window.ethereum) {
    throw new Error("No injected wallet available");
  }

  await window.ethereum.request({
    method: "wallet_switchEthereumChain",
    params: [{ chainId: `0x${base.id.toString(16)}` }]
  });

  const accounts = (await window.ethereum.request({
    method: "eth_requestAccounts"
  })) as string[];

  if (!accounts[0]) {
    throw new Error("Wallet connection failed");
  }

  return accounts[0];
}

async function sendTransaction(tx: { from: string; to: string; data: `0x${string}` }) {
  if (!window.ethereum) {
    throw new Error("No injected wallet available");
  }

  const hash = (await window.ethereum.request({
    method: "eth_sendTransaction",
    params: [tx]
  })) as `0x${string}`;

  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}

export async function depositIntoEscrow(amountUsdc: string) {
  const escrowAddress = process.env.NEXT_PUBLIC_ESCROW_ADDRESS;
  const usdcAddress = process.env.NEXT_PUBLIC_USDC_ADDRESS;

  if (!escrowAddress || /^0x0{40}$/i.test(escrowAddress)) {
    throw new Error("Escrow address is not configured");
  }

  if (!usdcAddress || /^0x0{40}$/i.test(usdcAddress)) {
    throw new Error("USDC address is not configured");
  }

  const from = await requireWalletAddress();
  const amount = parseUsdcToMicro(amountUsdc);

  const approveHash = await sendTransaction({
    from,
    to: usdcAddress,
    data: encodeFunctionData({
      abi: USDC_ABI,
      functionName: "approve",
      args: [escrowAddress as `0x${string}`, amount]
    })
  });

  const depositHash = await sendTransaction({
    from,
    to: escrowAddress,
    data: encodeFunctionData({
      abi: ESCROW_ABI,
      functionName: "deposit",
      args: [amount]
    })
  });

  return { from, approveHash, depositHash };
}

export async function signWithdrawalRequest(message: string) {
  const from = await requireWalletAddress();

  if (!window.ethereum) {
    throw new Error("No injected wallet available");
  }

  const signature = (await window.ethereum.request({
    method: "personal_sign",
    params: [message, from]
  })) as string;

  return { from, signature };
}
