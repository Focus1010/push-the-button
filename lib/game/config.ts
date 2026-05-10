export const MICRO_USDC = 1_000_000n;

function parseDecimalToMicro(value: string): bigint {
  const [whole, fraction = ""] = value.split(".");
  const paddedFraction = `${fraction}000000`.slice(0, 6);
  return BigInt(whole) * MICRO_USDC + BigInt(paddedFraction);
}

export const GAME_CONFIG = {
  countdownSeconds: Number.parseInt(process.env.GAME_COUNTDOWN_SECONDS ?? "180", 10),
  userCooldownSeconds: Number.parseInt(process.env.GAME_USER_COOLDOWN_SECONDS ?? "2", 10),
  pressCostMicroUsdc: parseDecimalToMicro(process.env.GAME_PRESS_COST_USDC ?? "0.25"),
  potBps: Number.parseInt(process.env.GAME_POT_BPS ?? "8500", 10),
  treasuryBps: Number.parseInt(process.env.GAME_TREASURY_BPS ?? "1500", 10),
  winnerBps: Number.parseInt(process.env.GAME_WINNER_BPS ?? "8500", 10),
  lockKey: Number.parseInt(process.env.GAME_LOCK_KEY ?? "424242", 10)
} as const;

export function applyBps(amount: bigint, bps: number): bigint {
  return (amount * BigInt(bps)) / 10_000n;
}

export function microUsdcToDisplay(amount: bigint): string {
  const sign = amount < 0n ? "-" : "";
  const absolute = amount < 0n ? -amount : amount;
  const whole = absolute / MICRO_USDC;
  const fraction = (absolute % MICRO_USDC).toString().padStart(6, "0").replace(/0+$/, "");
  return fraction ? `${sign}${whole}.${fraction}` : `${sign}${whole}`;
}
