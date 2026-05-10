import { recoverMessageAddress } from "viem";

export async function verifyWithdrawalSignature(message: string, signature: string, expectedAddress: string) {
  const recovered = await recoverMessageAddress({
    message,
    signature: signature as `0x${string}`
  });

  return recovered.toLowerCase() === expectedAddress.toLowerCase();
}
