"use client";

import sdk from "@farcaster/frame-sdk";
import type { PlayerContext } from "./game/types";

export async function getMiniAppPlayer(): Promise<PlayerContext | null> {
  try {
    await sdk.actions.ready();
    const context = await sdk.context;

    if (!context?.user) {
      return null;
    }

    return {
      fid: context.user.fid,
      username:
        context.user.username ??
        context.user.displayName ??
        `fid-${context.user.fid}`,
      avatarUrl: context.user.pfpUrl ?? null,
      custodyAddress: null
    };
  } catch {
    return null;
  }
}
