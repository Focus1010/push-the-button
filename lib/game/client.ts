"use client";

import { createContext, useContext } from "react";
import type { PlayerContext } from "@/lib/game/types";

export const PlayerContextValue = createContext<PlayerContext | null>(null);

export function usePlayer() {
  return useContext(PlayerContextValue);
}
