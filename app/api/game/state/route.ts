import { NextResponse } from "next/server";
import { z } from "zod";
import { getGameService } from "@/lib/game/runtime";

const querySchema = z.object({
  fid: z.coerce.number().int().positive().optional()
});

export async function GET(request: Request) {
  const url = new URL(request.url);
  const parsed = querySchema.safeParse({ fid: url.searchParams.get("fid") ?? undefined });
  const gameService = getGameService();
  await gameService.initialize();

  const snapshot = await gameService.getSnapshot();
  const balance = parsed.success && parsed.data.fid
    ? await gameService.getUserBalance(parsed.data.fid)
    : null;

  return NextResponse.json({
    snapshot,
    balance: {
      balanceMicroUsdc: balance?.balance_micro_usdc ?? "0"
    }
  });
}
