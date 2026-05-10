# Push The Button

Minimal Farcaster Mini App for a real-time USDC elimination game.

## Stack

- Next.js App Router frontend
- Custom Node.js server with Socket.IO for server-authoritative real-time sync
- PostgreSQL for balances, rounds, press history, and treasury accounting
- Base USDC escrow contract for one-time deposits and operator-driven withdrawals

## How It Works

1. A round starts with a `180` second timer and `0` pot.
2. Every press costs `0.25` USDC from the player's internal balance.
3. `85%` of each press goes into the round pot and `15%` into treasury.
4. The server resets the timer and records the latest presser.
5. When the timer expires, the current last presser receives `85%` of the accumulated round pot and the remaining `15%` of that pot is swept into treasury.
6. A new round starts immediately.

## Important Assumptions

- The round pot stores the `85%` contribution from each press.
- On win, that pot is split again according to the final `85 / 15` payout rule because that is what the product brief specifies literally.
- Deposit crediting is implemented through a trusted backend path so you can wire it either to an onchain event indexer or to a webhook/worker that verifies Base escrow deposits.
- Withdrawal requests collect a user signature offchain, then the operator executes the payout from the escrow contract or treasury wallet.

## Setup

1. Copy `.env.example` to `.env`.
2. Create a PostgreSQL database.
3. Run the schema:

```sql
\i scripts/init.sql
```

4. Install dependencies:

```bash
npm install
```

5. Start the app:

```bash
npm run dev
```

## Endpoints

- `GET /api/game/state?fid=...` returns the live round snapshot plus player balance
- `POST /api/game/press` performs an atomic button press
- `POST /api/wallet/deposit` credits a verified escrow deposit to internal balance
- `POST /api/wallet/withdraw/request` queues a signed withdrawal request
- `POST /api/admin/withdraw/execute` marks a withdrawal as processing for operator payout
- `POST /api/admin/withdraw/complete` finalizes a processed withdrawal after Base payout succeeds

## Production Notes

- Verify Farcaster user context server-side before accepting deposits, presses, or withdrawals.
- Replace the demo deposit and withdraw flows in the UI with actual Base USDC approve/deposit and signed withdrawal flows.
- Run a single Socket.IO server process or ensure only one game worker is responsible for the timer loop.
- Put the deposit sync and payout execution behind authenticated workers.
