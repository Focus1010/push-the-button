import { NextResponse } from "next/server";
import { z } from "zod";
import { getGameService } from "@/lib/game/runtime";
import { verifyWithdrawalSignature } from "@/lib/wallet";

const bodySchema = z.object({
  player: z.object({
    fid: z.number().int().positive(),
    username: z.string().min(1).max(64),
    avatarUrl: z.string().url().nullable().optional(),
    custodyAddress: z.string().nullable().optional()
  }),
  amountUsdc: z.string().regex(/^\d+(\.\d{1,6})?$/),
  destinationAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  signature: z.string().min(4),
  message: z.string().min(4)
});

function parseUsdcToMicro(value: string) {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * 1_000_000n + BigInt(`${fraction}000000`.slice(0, 6));
}

export async function POST(request: Request) {
  try {
    const body = bodySchema.parse(await request.json());
    const isValidSignature = await verifyWithdrawalSignature(
      body.message,
      body.signature,
      body.destinationAddress
    );

    if (!isValidSignature) {
      return NextResponse.json({ error: "Invalid withdrawal signature" }, { status: 400 });
    }

    const gameService = getGameService();
    await gameService.initialize();

    const result = await gameService.createWithdrawalRequest(
      {
        fid: body.player.fid,
        username: body.player.username,
        avatarUrl: body.player.avatarUrl ?? null,
        custodyAddress: body.player.custodyAddress ?? null
      },
      parseUsdcToMicro(body.amountUsdc),
      body.destinationAddress,
      body.signature,
      body.message
    );

    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Withdrawal failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
