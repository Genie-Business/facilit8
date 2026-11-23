import { NextResponse } from "next/server";

import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import { reconcilePaystackWebhooks, reconcileFailedProvisioning } from "@/lib/services/webhook-reconciliation.service";
import { reconcilePendingKyc } from "@/lib/services/wallet-sync.service";
import { reconcileCheckouts } from "@/lib/services/checkout.service";
import { reconcileWithdrawals } from "@/lib/services/withdrawal-settlement.service";
import { recordCronRun } from "@/lib/services/cron-run.service";

export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Webhooks first: replaying a stored transfer.* event settles its withdrawal, so the withdrawal pass
  // after it only has the leftovers to look up with Paystack directly.
  const webhooks = await reconcilePaystackWebhooks();
  const provisioning = await reconcileFailedProvisioning();
  // Anyone who submitted identity verification but whose "virtual account assigned" event never arrived.
  const kyc = await reconcilePendingKyc();
  // Checkout payments whose buyer never came back or whose webhook was missed.
  const checkouts = await reconcileCheckouts();
  const withdrawals = await reconcileWithdrawals();

  await recordCronRun("webhook-reconciliation");

  return NextResponse.json({ status: "ok", ...webhooks, ...provisioning, ...kyc, ...checkouts, withdrawals });
}
