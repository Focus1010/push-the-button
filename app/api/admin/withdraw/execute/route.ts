import { NextResponse } from "next/server";
import { z } from "zod";
import { withTransaction } from "@/lib/db";

const bodySchema = z.object({
  withdrawalId: z.string().uuid()
});

export async function POST(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.ADMIN_API_KEY}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = bodySchema.parse(await request.json());
    const result = await withTransaction(async (client) => {
      const update = await client.query(
        `
          update withdrawal_requests
          set status = 'processing',
              processed_at = now()
          where id = $1
            and status = 'pending'
          returning id, fid, destination_address, amount_micro_usdc
        `,
        [body.withdrawalId]
      );

      return update;
    });

    if ((result.rowCount ?? 0) !== 1) {
      return NextResponse.json(
        { error: "Withdrawal not found or already handled" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ok: true,
      withdrawal: result.rows[0],
      note: "Execute the matching Base USDC payout from the operator wallet or escrow contract."
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Execution failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
