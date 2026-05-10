"use client";

import { useEffect, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { FaArrowDown, FaArrowUp, FaClock, FaCoins } from "react-icons/fa6";
import { getMiniAppPlayer } from "@/lib/farcaster";
import { microUsdcToDisplay } from "@/lib/game/config";
import { PlayerContextValue } from "@/lib/game/client";
import type { GameSnapshot, PlayerContext } from "@/lib/game/types";
import { depositIntoEscrow, signWithdrawalRequest } from "@/lib/onchain";

type BalanceResponse = {
  balanceMicroUsdc: string;
};

let socket: Socket | null = null;

function formatCountdown(seconds: number) {
  const mins = Math.floor(seconds / 60)
    .toString()
    .padStart(2, "0");
  const secs = Math.max(0, seconds % 60)
    .toString()
    .padStart(2, "0");
  return `${mins}:${secs}`;
}

function Avatar({
  src,
  label
}: {
  src: string | null | undefined;
  label: string;
}) {
  if (src) {
    return <img src={src} alt={label} />;
  }

  return <span className="avatar-fallback">{label.slice(0, 2).toUpperCase()}</span>;
}

export function GameClient() {
  const [player, setPlayer] = useState<PlayerContext | null>(null);
  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const [balanceMicroUsdc, setBalanceMicroUsdc] = useState("0");
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [depositAmount, setDepositAmount] = useState("5");
  const [withdrawAmount, setWithdrawAmount] = useState("1");
  const [status, setStatus] = useState("Connecting...");
  const [submitting, setSubmitting] = useState(false);
  const [connectedAddress, setConnectedAddress] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const identity = await getMiniAppPlayer();
      if (identity) {
        setPlayer(identity);
      } else {
        setStatus("Open inside Farcaster to play with a real account.");
      }
    })();
  }, []);

  useEffect(() => {
    if (!socket) {
      socket = io({
        transports: ["websocket", "polling"]
      });
    }

    const activeSocket = socket;
    activeSocket.on("connect", () => setStatus("Live"));
    activeSocket.on("game:snapshot", (nextSnapshot: GameSnapshot) => {
      setSnapshot(nextSnapshot);
      setRemainingSeconds(nextSnapshot.remainingSeconds);
    });

    return () => {
      activeSocket.off("connect");
      activeSocket.off("game:snapshot");
    };
  }, []);

  useEffect(() => {
    if (!player) {
      return;
    }

    void (async () => {
      const response = await fetch(`/api/game/state?fid=${player.fid}`);
      if (!response.ok) {
        return;
      }

      const data = (await response.json()) as { snapshot: GameSnapshot; balance: BalanceResponse };
      setSnapshot(data.snapshot);
      setRemainingSeconds(data.snapshot.remainingSeconds);
      setBalanceMicroUsdc(data.balance.balanceMicroUsdc);
      setStatus("Live");
    })();
  }, [player]);

  useEffect(() => {
    if (!snapshot) {
      return;
    }

    const timer = window.setInterval(() => {
      const diff = Math.max(
        0,
        Math.ceil((new Date(snapshot.countdownEndsAt).getTime() - Date.now()) / 1000)
      );
      setRemainingSeconds(diff);
    }, 250);

    return () => window.clearInterval(timer);
  }, [snapshot]);

  const lastPresser = snapshot?.lastPresser ?? null;
  const pressCostLabel = "$0.25";

  async function refreshBalance() {
    if (!player) {
      return;
    }

    const response = await fetch(`/api/game/state?fid=${player.fid}`);
    if (!response.ok) {
      return;
    }
    const data = (await response.json()) as { balance: BalanceResponse };
    setBalanceMicroUsdc(data.balance.balanceMicroUsdc);
  }

  async function handlePress() {
    if (!player) {
      setStatus("Open inside Farcaster to press the button.");
      return;
    }

    setSubmitting(true);
    setStatus("Submitting press...");

    try {
      const response = await fetch("/api/game/press", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(player)
      });

      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error ?? "Press failed");
      }

      await refreshBalance();
      setStatus("Button pressed");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Press failed");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeposit() {
    if (!player) {
      setStatus("Open inside Farcaster to deposit.");
      return;
    }

    setSubmitting(true);
    setStatus("Awaiting approve transaction...");

    try {
      const { from, depositHash } = await depositIntoEscrow(depositAmount);
      setConnectedAddress(from);
      setStatus("Confirming deposit on Base...");

      const response = await fetch("/api/wallet/deposit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          player,
          amountUsdc: depositAmount,
          txHash: depositHash
        })
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error ?? "Deposit failed");
      }

      await refreshBalance();
      setStatus("Deposit credited");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Deposit failed");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleWithdraw() {
    if (!player) {
      setStatus("Open inside Farcaster to withdraw.");
      return;
    }

    setSubmitting(true);
    setStatus("Waiting for withdrawal signature...");

    try {
      const amount = withdrawAmount.trim();
      const message = `Push The Button withdrawal\nfid:${player.fid}\namount:${amount}\ndestination:${connectedAddress ?? player.custodyAddress ?? ""}`;
      const { from, signature } = await signWithdrawalRequest(message);
      setConnectedAddress(from);

      const response = await fetch("/api/wallet/withdraw/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          player,
          amountUsdc: amount,
          destinationAddress: from,
          signature,
          message
        })
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error ?? "Withdraw failed");
      }

      await refreshBalance();
      setStatus("Withdrawal queued");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Withdraw failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PlayerContextValue.Provider value={player}>
      <main className="shell">
        <div className="topline">
          <div className="brand">Push The Button</div>
          <div className="wallet">
            <span className="pill">
              <FaCoins style={{ marginRight: 8 }} />
              Balance ${microUsdcToDisplay(BigInt(balanceMicroUsdc))}
            </span>
            <button className="cta" onClick={handleDeposit} disabled={submitting}>
              <FaArrowDown style={{ marginRight: 8 }} />
              Deposit
            </button>
            <button className="cta ghost" onClick={handleWithdraw} disabled={submitting}>
              <FaArrowUp style={{ marginRight: 8 }} />
              Withdraw
            </button>
          </div>
        </div>

        <section className="arena">
          <div className="panel main">
            <div className="metrics">
              <article className="metric">
                <div className="label">Timer</div>
                <div className="timer">{formatCountdown(remainingSeconds)}</div>
              </article>
              <article className="metric">
                <div className="label">Pot</div>
                <div className="money">
                  ${snapshot ? microUsdcToDisplay(BigInt(snapshot.potMicroUsdc)) : "0"}
                </div>
              </article>
              <article className="metric">
                <div className="label">Last Presser</div>
                {lastPresser ? (
                  <div className="presser">
                    <Avatar src={lastPresser.avatarUrl} label={lastPresser.username} />
                    <div>
                      <div>{lastPresser.username}</div>
                      <div className="feed-time">Holding the line</div>
                    </div>
                  </div>
                ) : (
                  <div className="feed-time">Nobody yet</div>
                )}
              </article>
            </div>

            <div className="button-wrap">
              <button className="danger-button" onClick={handlePress} disabled={submitting}>
                PUSH
              </button>
            </div>

            <div className="notice">
              <FaClock style={{ marginRight: 8 }} />
              Each press costs {pressCostLabel}, resets the clock to 03:00, and starts a 2 second
              personal cooldown.
            </div>

            <div className="stack">
              <div className="field">
                <label htmlFor="deposit">Deposit Amount (USDC)</label>
                <input
                  id="deposit"
                  value={depositAmount}
                  onChange={(event) => setDepositAmount(event.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="withdraw">Withdraw Amount (USDC)</label>
                <input
                  id="withdraw"
                  value={withdrawAmount}
                  onChange={(event) => setWithdrawAmount(event.target.value)}
                />
              </div>
              <div className="status">{status}</div>
            </div>
          </div>

          <aside className="side">
            <section className="panel action-panel">
              <div className="label">Round</div>
              <div className="stack">
                <span className="pill">Round #{snapshot?.roundNumber ?? 1}</span>
                <span className="pill">
                  Treasury ${snapshot ? microUsdcToDisplay(BigInt(snapshot.treasuryMicroUsdc)) : "0"}
                </span>
              </div>
            </section>

            <section className="panel feed">
              <div className="label">Recent Presses</div>
              <div className="feed-list">
                {snapshot?.recentPresses.map((press) => (
                  <div className="feed-item" key={press.id}>
                    <Avatar src={press.avatarUrl} label={press.username} />
                    <div>
                      <div className="feed-name">{press.username}</div>
                      <div className="feed-time">
                        {new Date(press.pressedAt).toLocaleTimeString()}
                      </div>
                    </div>
                  </div>
                ))}
                {!snapshot?.recentPresses.length ? (
                  <div className="feed-time">No presses yet. Start the round.</div>
                ) : null}
              </div>
            </section>
          </aside>
        </section>
      </main>
    </PlayerContextValue.Provider>
  );
}
