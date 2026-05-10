export type GameSnapshot = {
  roundId: string;
  roundNumber: number;
  countdownEndsAt: string;
  remainingSeconds: number;
  potMicroUsdc: string;
  treasuryMicroUsdc: string;
  lastPresser: {
    fid: number;
    username: string;
    avatarUrl: string | null;
  } | null;
  recentPresses: Array<{
    id: string;
    fid: number;
    username: string;
    avatarUrl: string | null;
    pressedAt: string;
  }>;
};

export type PlayerContext = {
  fid: number;
  username: string;
  avatarUrl: string | null;
  custodyAddress?: string | null;
};
