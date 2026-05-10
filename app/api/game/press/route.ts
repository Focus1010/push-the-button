import { NextResponse } from "next/server";
import { z } from "zod";
import { getGameService } from "@/lib/game/runtime";

const playerSchema = z.object({
  fid: z.number().int().positive(),
  username: z.string().min(1).max(64),
  avatarUrl: z.string().url().nullable().optional(),
  custodyAddress: z.string().nullable().optional()
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const player = playerSchema.parse(body);
    const gameService = getGameService();
    await gameService.initialize();
    await gameService.press({
      fid: player.fid,
      username: player.username,
      avatarUrl: player.avatarUrl ?? null,
      custodyAddress: player.custodyAddress ?? null
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to press button";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
