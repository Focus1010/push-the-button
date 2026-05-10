import { NextResponse } from "next/server";
import { z } from "zod";
import { withTransaction } from "@/lib/db";

const bodySchema = z.object({
  withdrawalId: z.string().uuid(),
  payoutTxHash: z.string().regex(/^0x[a-fA-F0-9]{64}$/)
});

export async function POST(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.ADMIN_API_KEY}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = bodySchema.parse(await request.json());

    const result = await withTransaction(async (client) => {
      const withdrawal = await client.query(
        `
          update withdrawal_requests
          set status = 'completed',
              payout_tx_hash = $2,
              processed_at = now()
          where id = $1
            and status = 'processing'
          returning id, fid, amount_micro_usdc
        `,
        [body.withdrawalId, body.payoutTxHash]
      );

      if ((withdrawal.rowCount ?? 0) !== 1) {
        return withdrawal;
      }

      await client.query(
        `
          update users
          set total_withdrawn_micro_usdc = total_withdrawn_micro_usdc + $2::bigint,
              updated_at = now()
          where fid = $1
        `,
        [withdrawal.rows[0].fid, withdrawal.rows[0].amount_micro_usdc]
      );

      return withdrawal;
    });

    if ((result.rowCount ?? 0) !== 1) {
      return NextResponse.json(
        { error: "Withdrawal not found or not ready for completion" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ok: true,
      payoutTxHash: body.payoutTxHash
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Completion failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
