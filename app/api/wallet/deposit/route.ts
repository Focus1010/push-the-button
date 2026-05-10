import { NextResponse } from "next/server";
import { z } from "zod";
import { getGameService } from "@/lib/game/runtime";

const bodySchema = z.object({
  player: z.object({
    fid: z.number().int().positive(),
    username: z.string().min(1).max(64),
    avatarUrl: z.string().url().nullable().optional(),
    custodyAddress: z.string().nullable().optional()
  }),
  amountUsdc: z.string().regex(/^\d+(\.\d{1,6})?$/),
  txHash: z.string().regex(/^0x[a-fA-F0-9]{64}$/)
});

function parseUsdcToMicro(value: string) {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * 1_000_000n + BigInt(`${fraction}000000`.slice(0, 6));
}

export async function POST(request: Request) {
  try {
    const body = bodySchema.parse(await request.json());
    const gameService = getGameService();
    await gameService.initialize();
    await gameService.creditDeposit(
      {
        fid: body.player.fid,
        username: body.player.username,
        avatarUrl: body.player.avatarUrl ?? null,
        custodyAddress: body.player.custodyAddress ?? null
      },
      parseUsdcToMicro(body.amountUsdc),
      body.txHash
    );

    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Deposit failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
