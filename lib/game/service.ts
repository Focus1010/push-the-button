import crypto from "node:crypto";
import type { Server as SocketIOServer } from "socket.io";
import { db, one, withTransaction } from "../db";
import { applyBps, GAME_CONFIG } from "./config";
import type { GameSnapshot, PlayerContext } from "./types";

type RoundRow = {
  id: string;
  round_number: number;
  status: "active" | "ended";
  started_at: Date;
  countdown_ends_at: Date;
  ended_at: Date | null;
  pot_micro_usdc: string;
  winner_payout_micro_usdc: string;
  treasury_from_round_micro_usdc: string;
  last_presser_fid: number | null;
};

type RecentPressRow = {
  id: string;
  fid: number;
  username: string;
  avatar_url: string | null;
  pressed_at: Date;
};

type UserRow = {
  fid: number;
  username: string;
  avatar_url: string | null;
  balance_micro_usdc: string;
  total_deposited_micro_usdc: string;
  total_withdrawn_micro_usdc: string;
  last_press_at: Date | null;
};

export class GameService {
  private io?: SocketIOServer;
  private resolutionTimer?: NodeJS.Timeout;
  private initialized = false;

  constructor(io?: SocketIOServer) {
    this.io = io;
  }

  attachIo(io: SocketIOServer) {
    this.io = io;
  }

  async initialize() {
    if (this.initialized) {
      return;
    }

    await this.ensureActiveRound();
    this.startResolutionLoop();
    this.initialized = true;
  }

  async getSnapshot(): Promise<GameSnapshot> {
    const activeRound = await db.query<RoundRow>(
      `
        select *
        from game_rounds
        where status = 'active'
        order by round_number desc
        limit 1
      `
    );

    if ((activeRound.rowCount ?? 0) !== 1) {
      throw new Error("No active round found");
    }

    const round = activeRound.rows[0];
    const treasury = await db.query<{ treasury_micro_usdc: string }>(
      "select treasury_micro_usdc from treasury_balances where id = 1"
    );
    const lastPresser = round.last_presser_fid
      ? await db.query<Pick<UserRow, "fid" | "username" | "avatar_url">>(
          `
            select fid, username, avatar_url
            from users
            where fid = $1
          `,
          [round.last_presser_fid]
        )
      : null;

    const recentPresses = await db.query<RecentPressRow>(
      `
        select p.id, p.fid, u.username, u.avatar_url, p.pressed_at
        from button_presses p
        join users u on u.fid = p.fid
        where p.round_id = $1
        order by p.pressed_at desc, p.id desc
        limit 20
      `,
      [round.id]
    );

    const remainingSeconds = Math.max(
      0,
      Math.ceil((round.countdown_ends_at.getTime() - Date.now()) / 1000)
    );

    return {
      roundId: round.id,
      roundNumber: round.round_number,
      countdownEndsAt: round.countdown_ends_at.toISOString(),
      remainingSeconds,
      potMicroUsdc: round.pot_micro_usdc,
      treasuryMicroUsdc: treasury.rows[0]?.treasury_micro_usdc ?? "0",
      lastPresser:
        lastPresser && (lastPresser.rowCount ?? 0) === 1
          ? {
              fid: lastPresser.rows[0].fid,
              username: lastPresser.rows[0].username,
              avatarUrl: lastPresser.rows[0].avatar_url
            }
          : null,
      recentPresses: recentPresses.rows.map((press) => ({
        id: press.id,
        fid: press.fid,
        username: press.username,
        avatarUrl: press.avatar_url,
        pressedAt: press.pressed_at.toISOString()
      }))
    };
  }

  async getUserBalance(fid: number) {
    const result = await db.query<UserRow>(
      `
        select fid, username, avatar_url, balance_micro_usdc, total_deposited_micro_usdc,
               total_withdrawn_micro_usdc, last_press_at
        from users
        where fid = $1
      `,
      [fid]
    );

    return result.rows[0] ?? null;
  }

  async upsertPlayer(player: PlayerContext) {
    await db.query(
      `
        insert into users (fid, username, avatar_url)
        values ($1, $2, $3)
        on conflict (fid) do update
        set username = excluded.username,
            avatar_url = excluded.avatar_url,
            updated_at = now()
      `,
      [player.fid, player.username, player.avatarUrl]
    );
  }

  async creditDeposit(player: PlayerContext, amountMicroUsdc: bigint, txHash: string) {
    await this.upsertPlayer(player);

    await withTransaction(async (client) => {
      await client.query("select pg_advisory_xact_lock($1)", [GAME_CONFIG.lockKey]);

      const existingDeposit = await client.query(
        "select id from deposit_events where tx_hash = $1",
        [txHash]
      );

      if ((existingDeposit.rowCount ?? 0) > 0) {
        return;
      }

      await client.query(
        `
          insert into deposit_events (id, fid, tx_hash, amount_micro_usdc, observed_at)
          values ($1, $2, $3, $4, now())
        `,
        [crypto.randomUUID(), player.fid, txHash, amountMicroUsdc.toString()]
      );

      await client.query(
        `
          update users
          set balance_micro_usdc = balance_micro_usdc + $2::bigint,
              total_deposited_micro_usdc = total_deposited_micro_usdc + $2::bigint,
              updated_at = now()
          where fid = $1
        `,
        [player.fid, amountMicroUsdc.toString()]
      );
    });

    await this.broadcastSnapshot();
  }

  async press(player: PlayerContext) {
    await this.upsertPlayer(player);

    const result = await withTransaction(async (client) => {
      await client.query("select pg_advisory_xact_lock($1)", [GAME_CONFIG.lockKey]);

      const round = await one<RoundRow>(
        client,
        `
          select *
          from game_rounds
          where status = 'active'
          order by round_number desc
          limit 1
          for update
        `
      );

      const now = new Date();

      if (round.countdown_ends_at.getTime() <= now.getTime()) {
        throw new Error("Round already ended");
      }

      const user = await one<UserRow>(
        client,
        `
          select fid, username, avatar_url, balance_micro_usdc, total_deposited_micro_usdc,
                 total_withdrawn_micro_usdc, last_press_at
          from users
          where fid = $1
          for update
        `,
        [player.fid]
      );

      const currentBalance = BigInt(user.balance_micro_usdc);

      if (currentBalance < GAME_CONFIG.pressCostMicroUsdc) {
        throw new Error("Insufficient balance");
      }

      if (user.last_press_at) {
        const elapsedMs = now.getTime() - user.last_press_at.getTime();
        if (elapsedMs < GAME_CONFIG.userCooldownSeconds * 1000) {
          throw new Error("Cooldown active");
        }
      }

      const potShare = applyBps(GAME_CONFIG.pressCostMicroUsdc, GAME_CONFIG.potBps);
      const treasuryShare = GAME_CONFIG.pressCostMicroUsdc - potShare;
      const pressId = crypto.randomUUID();
      const nextCountdownEndsAt = new Date(
        now.getTime() + GAME_CONFIG.countdownSeconds * 1000
      );

      await client.query(
        `
          insert into button_presses (id, round_id, fid, cost_micro_usdc, pot_share_micro_usdc,
                                      treasury_share_micro_usdc, pressed_at)
          values ($1, $2, $3, $4, $5, $6, $7)
        `,
        [
          pressId,
          round.id,
          player.fid,
          GAME_CONFIG.pressCostMicroUsdc.toString(),
          potShare.toString(),
          treasuryShare.toString(),
          now
        ]
      );

      await client.query(
        `
          update users
          set balance_micro_usdc = balance_micro_usdc - $2::bigint,
              last_press_at = $3,
              updated_at = now()
          where fid = $1
        `,
        [player.fid, GAME_CONFIG.pressCostMicroUsdc.toString(), now]
      );

      await client.query(
        `
          update game_rounds
          set pot_micro_usdc = pot_micro_usdc + $2::bigint,
              countdown_ends_at = $3,
              last_presser_fid = $4
          where id = $1
        `,
        [round.id, potShare.toString(), nextCountdownEndsAt, player.fid]
      );

      await client.query(
        `
          update treasury_balances
          set treasury_micro_usdc = treasury_micro_usdc + $1::bigint,
              updated_at = now()
          where id = 1
        `,
        [treasuryShare.toString()]
      );

      return {
        pressId,
        countdownEndsAt: nextCountdownEndsAt.toISOString()
      };
    });

    await this.broadcastSnapshot();
    return result;
  }

  async createWithdrawalRequest(
    player: PlayerContext,
    amountMicroUsdc: bigint,
    destinationAddress: string,
    signature: string,
    message: string
  ) {
    await this.upsertPlayer(player);

    return withTransaction(async (client) => {
      await client.query("select pg_advisory_xact_lock($1)", [GAME_CONFIG.lockKey]);

      const user = await one<UserRow>(
        client,
        `
          select fid, username, avatar_url, balance_micro_usdc, total_deposited_micro_usdc,
                 total_withdrawn_micro_usdc, last_press_at
          from users
          where fid = $1
          for update
        `,
        [player.fid]
      );

      if (BigInt(user.balance_micro_usdc) < amountMicroUsdc) {
        throw new Error("Insufficient balance");
      }

      const withdrawalId = crypto.randomUUID();

      await client.query(
        `
          insert into withdrawal_requests (
            id, fid, destination_address, amount_micro_usdc, signature, signed_message, status
          )
          values ($1, $2, $3, $4, $5, $6, 'pending')
        `,
        [
          withdrawalId,
          player.fid,
          destinationAddress,
          amountMicroUsdc.toString(),
          signature,
          message
        ]
      );

      await client.query(
        `
          update users
          set balance_micro_usdc = balance_micro_usdc - $2::bigint,
              updated_at = now()
          where fid = $1
        `,
        [player.fid, amountMicroUsdc.toString()]
      );

      return { withdrawalId };
    });
  }

  async resolveExpiredRoundIfNeeded() {
    const changed = await withTransaction(async (client) => {
      await client.query("select pg_advisory_xact_lock($1)", [GAME_CONFIG.lockKey]);

      const activeRoundResult = await client.query<RoundRow>(
        `
          select *
          from game_rounds
          where status = 'active'
          order by round_number desc
          limit 1
          for update
        `
      );

      if ((activeRoundResult.rowCount ?? 0) !== 1) {
        await this.createRound(client, 1);
        return true;
      }

      const round = activeRoundResult.rows[0];
      const now = new Date();

      if (round.countdown_ends_at.getTime() > now.getTime()) {
        return false;
      }

      const pot = BigInt(round.pot_micro_usdc);
      const winnerPayout = applyBps(pot, GAME_CONFIG.winnerBps);
      const treasurySweep = pot - winnerPayout;

      if (round.last_presser_fid) {
        await client.query(
          `
            update users
            set balance_micro_usdc = balance_micro_usdc + $2::bigint,
                updated_at = now()
            where fid = $1
          `,
          [round.last_presser_fid, winnerPayout.toString()]
        );
      }

      await client.query(
        `
          update treasury_balances
          set treasury_micro_usdc = treasury_micro_usdc + $1::bigint,
              updated_at = now()
          where id = 1
        `,
        [treasurySweep.toString()]
      );

      await client.query(
        `
          update game_rounds
          set status = 'ended',
              ended_at = $2,
              winner_payout_micro_usdc = $3,
              treasury_from_round_micro_usdc = $4
          where id = $1
        `,
        [round.id, now, winnerPayout.toString(), treasurySweep.toString()]
      );

      await this.createRound(client, round.round_number + 1);
      return true;
    });

    if (changed) {
      await this.broadcastSnapshot();
    }
  }

  private startResolutionLoop() {
    if (this.resolutionTimer) {
      clearInterval(this.resolutionTimer);
    }

    this.resolutionTimer = setInterval(() => {
      void this.resolveExpiredRoundIfNeeded().catch((error) => {
        console.error("Failed to resolve round", error);
      });
    }, 250);
  }

  private async ensureActiveRound() {
    await withTransaction(async (client) => {
      await client.query("select pg_advisory_xact_lock($1)", [GAME_CONFIG.lockKey]);
      const activeRound = await client.query(
        `
          select id
          from game_rounds
          where status = 'active'
          order by round_number desc
          limit 1
          for update
        `
      );

      if ((activeRound.rowCount ?? 0) === 0) {
        await this.createRound(client, 1);
      }
    });

    await this.resolveExpiredRoundIfNeeded();
  }

  private async createRound(client: Parameters<typeof one>[0], roundNumber: number) {
    const now = new Date();
    const countdownEndsAt = new Date(now.getTime() + GAME_CONFIG.countdownSeconds * 1000);

    await client.query(
      `
        insert into game_rounds (
          id, round_number, status, started_at, countdown_ends_at, pot_micro_usdc
        )
        values ($1, $2, 'active', $3, $4, 0)
      `,
      [crypto.randomUUID(), roundNumber, now, countdownEndsAt]
    );
  }

  private async broadcastSnapshot() {
    if (!this.io) {
      return;
    }

    this.io.emit("game:snapshot", await this.getSnapshot());
  }
}
