import { prisma } from "@/lib/db";
import { createNotification } from "@/lib/services/notification.service";
import { getActiveAwePricing } from "@/lib/services/awe-pricing.service";

const FAILURE_THRESHOLD = 3;

interface BillingResult {
  charged: number;
  failed: number;
}

async function recordFailedCharge(
  subscription: { id: string; userId: string; failedPaymentCount: number },
  errorMessage?: string
): Promise<void> {
  const failedPaymentCount = subscription.failedPaymentCount + 1;
  const escalateToPastDue = failedPaymentCount >= FAILURE_THRESHOLD;

  await prisma.aweSubscription.update({
    where: { id: subscription.id },
    data: {
      failedPaymentCount,
      lastPaymentFailedAt: new Date(),
      ...(escalateToPastDue ? { status: "PAST_DUE" } : {}),
    },
  });

  const message = escalateToPastDue
    ? "Your Awé subscription has run out and access has been paused. Renew it any time to resume."
    : `Your Awé subscription is due for renewal${errorMessage ? `: ${errorMessage}` : ""}. Renew with a quick payment to keep your access.`;

  await createNotification({
    userId: subscription.userId,
    notificationType: "AWE_SUBSCRIPTION_PAYMENT_FAILED",
    message,
    link: "/awe/subscribe",
    email: { subject: "Your Awé subscription is due for renewal", html: `<p>${message}</p>` },
  });
}

/**
 * Cron entry point: finds every subscription due for renewal and reminds its owner to renew. One
 * subscriber's failure never blocks the rest of the batch (each is caught individually),
 * matching lib/services/webhook-reconciliation.service.ts's pattern. A subscription that
 * fails keeps its nextBillingAt in the past, so the next daily run retries it
 * automatically — no separate backoff/dunning schedule.
 */
export async function processDueAweBilling(): Promise<BillingResult> {
  const pricing = await getActiveAwePricing();
  if (pricing.isFree) return { charged: 0, failed: 0 };

  const dueSubscriptions = await prisma.aweSubscription.findMany({
    where: {
      nextBillingAt: { lte: new Date() },
      cancelAtPeriodEnd: false,
      status: { in: ["ACTIVE", "PAST_DUE"] },
    },
  });

  const charged = 0; // nothing is charged here any more; subscribers pay through checkout
  let failed = 0;

  // Payments are made by the subscriber through checkout, so there is nothing to charge here: a due
  // subscription gets a reminder with the link to renew. `failed` counts the reminders sent, and after
  // FAILURE_THRESHOLD of them (one a day) the subscription is paused.
  for (const subscription of dueSubscriptions) {
    try {
      failed += 1;
      await recordFailedCharge(subscription);
    } catch (err) {
      console.error(`Couldn't send the Awé renewal reminder to ${subscription.userId}:`, err);
    }
  }

  return { charged, failed };
}
