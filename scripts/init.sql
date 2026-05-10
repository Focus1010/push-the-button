create extension if not exists "pgcrypto";

create table if not exists users (
  fid bigint primary key,
  username text not null,
  avatar_url text,
  balance_micro_usdc bigint not null default 0,
  total_deposited_micro_usdc bigint not null default 0,
  total_withdrawn_micro_usdc bigint not null default 0,
  last_press_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists treasury_balances (
  id integer primary key,
  treasury_micro_usdc bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into treasury_balances (id, treasury_micro_usdc)
values (1, 0)
on conflict (id) do nothing;

create table if not exists game_rounds (
  id uuid primary key,
  round_number integer not null unique,
  status text not null check (status in ('active', 'ended')),
  started_at timestamptz not null,
  countdown_ends_at timestamptz not null,
  ended_at timestamptz,
  pot_micro_usdc bigint not null default 0,
  winner_payout_micro_usdc bigint not null default 0,
  treasury_from_round_micro_usdc bigint not null default 0,
  last_presser_fid bigint references users (fid)
);

create unique index if not exists game_rounds_active_only
  on game_rounds ((status))
  where status = 'active';

create table if not exists button_presses (
  id uuid primary key,
  round_id uuid not null references game_rounds (id),
  fid bigint not null references users (fid),
  cost_micro_usdc bigint not null,
  pot_share_micro_usdc bigint not null,
  treasury_share_micro_usdc bigint not null,
  pressed_at timestamptz not null default now()
);

create index if not exists button_presses_round_pressed_at_idx
  on button_presses (round_id, pressed_at desc);

create table if not exists deposit_events (
  id uuid primary key,
  fid bigint not null references users (fid),
  tx_hash text not null unique,
  amount_micro_usdc bigint not null,
  observed_at timestamptz not null default now()
);

create table if not exists withdrawal_requests (
  id uuid primary key,
  fid bigint not null references users (fid),
  destination_address text not null,
  amount_micro_usdc bigint not null,
  signature text not null,
  signed_message text not null,
  status text not null check (status in ('pending', 'processing', 'completed', 'failed')),
  payout_tx_hash text,
  processed_at timestamptz,
  created_at timestamptz not null default now()
);
