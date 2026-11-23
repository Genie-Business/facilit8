import type { Metadata } from "next";

import { prisma } from "@/lib/db";
import { listPendingPayoutRequests, listRecentPaidPayoutRequests } from "@/lib/services/payout-request.service";
import { MarkPaidForm, RefundUnappliedForm } from "@/components/admin/payout-forms";
import { CopyButton } from "@/components/ui/copy-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Payouts",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

const naira = (value: number) => `₦${value.toLocaleString("en-NG", { minimumFractionDigits: value % 1 === 0 ? 0 : 2 })}`;
const when = (date: Date) => date.toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" });
const KIND_LABEL = { FACILITATOR_PAYOUT: "Facilitator payout", REFUND: "Refund" } as const;
const PURPOSE_LABEL = { EVENT_FUNDING: "Event funding", MERGED_FUNDING: "Merged training share", CHAT_ACCESS: "Chat unlock", AWE_SUBSCRIPTION: "Awé subscription" } as const;

/** `display` is what is shown; `value` (when different) is what the copy button copies, e.g. a plain number for a banking app. */
function Detail({ label, value, display, copyLabel }: { label: string; value: string; display?: string; copyLabel?: string }) {
  return (
    <div className="flex items-center justify-between gap-2 py-1.5">
      <div className="min-w-0">
        <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</dt>
        <dd className="truncate font-medium">{display ?? value}</dd>
      </div>
      {copyLabel && <CopyButton value={value} label={copyLabel} iconOnly size="sm" variant="ghost" />}
    </div>
  );
}

export default async function AdminPayoutsPage() {
  const [pending, paid, needsAttention] = await Promise.all([
    listPendingPayoutRequests(),
    listRecentPaidPayoutRequests(),
    prisma.checkoutPayment.findMany({
      where: { status: "NEEDS_ATTENTION" },
      orderBy: { createdAt: "asc" },
      include: { user: { select: { firstName: true, lastName: true, email: true } } },
    }),
  ]);
  const pendingTotal = pending.reduce((sum, request) => sum + Number(request.amount), 0);

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Payouts</h1>
        <p className="text-muted-foreground">
          Facilit8 collects what buyers pay in its own bank account. When a facilitator is due their share, or a buyer is due a
          refund, it appears here: send the bank transfer from your bank, then record its reference to take it off the list.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Waiting to be paid</CardTitle>
          <CardDescription>
            {pending.length === 0 ? "Nothing waiting." : `${pending.length} waiting · ${naira(pendingTotal)} in total, oldest first`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {pending.length === 0 ? (
            <p className="text-sm text-muted-foreground">Payouts and refunds appear here as soon as they are due.</p>
          ) : (
            pending.map((request) => {
              // The account as it was when the payout was queued; falling back to what is on file now only
              // when there was none then (so it can be shown, with a warning).
              const hasSnapshot = !!(request.accountNumber && request.bankName);
              const bankName = hasSnapshot ? request.bankName : request.user.linkedBankName;
              const accountNumber = hasSnapshot ? request.accountNumber : request.user.linkedAccountNumber;
              const accountName = hasSnapshot ? request.accountName : request.user.linkedAccountName;
              return (
                <div key={request.id} className="space-y-3 rounded-lg border p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-medium">
                        {request.user.firstName} {request.user.lastName}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {request.description} · queued {when(request.createdAt)}
                      </p>
                    </div>
                    <Badge variant={request.kind === "REFUND" ? "destructive" : "secondary"}>{KIND_LABEL[request.kind]}</Badge>
                  </div>

                  <dl className="divide-y rounded-lg border bg-card px-3">
                    <Detail label="Amount to send" value={String(Number(request.amount))} display={naira(Number(request.amount))} copyLabel="Copy amount" />
                    {bankName && accountNumber ? (
                      <>
                        <Detail label="Bank" value={bankName} />
                        <Detail label="Account number" value={accountNumber} copyLabel="Copy account number" />
                        {accountName && <Detail label="Account name" value={accountName} copyLabel="Copy account name" />}
                      </>
                    ) : (
                      <p className="py-3 text-sm text-destructive">
                        No bank account on file. Ask {request.user.firstName} ({request.user.email}) to add one under Settings, then
                        reload this page.
                      </p>
                    )}
                  </dl>
                  {!hasSnapshot && bankName && (
                    <p className="text-xs text-muted-foreground">
                      They had no bank account when this was queued, so this is the one on file now. Check it with them first.
                    </p>
                  )}

                  <MarkPaidForm payoutId={request.id} />
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {needsAttention.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Payments that need attention</CardTitle>
            <CardDescription>
              These payments need a person to look at them. Where the money was received but what it was for couldn&apos;t be completed,
              it is safe in the ledger and can be refunded here (Paystack&apos;s own fee isn&apos;t returned).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {needsAttention.map((payment) => (
              <div key={payment.id} className="space-y-2 rounded-lg border p-4 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">
                      {payment.user.firstName} {payment.user.lastName} · {naira(Number(payment.amount))}
                    </p>
                    <p className="text-muted-foreground">
                      {PURPOSE_LABEL[payment.purpose]} · {payment.user.email} · <span className="font-mono">{payment.reference}</span>
                    </p>
                  </div>
                  <Badge variant="outline">Needs attention</Badge>
                </div>
                {payment.failureReason && <p className="text-destructive">{payment.failureReason}</p>}
                {payment.paidAt ? (
                  <RefundUnappliedForm paymentId={payment.id} />
                ) : (
                  <p className="text-muted-foreground">
                    Nothing was credited for this one. If the money did reach Paystack, return it from the Paystack dashboard, or
                    contact the buyer.
                  </p>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recently paid</CardTitle>
          <CardDescription>The last {paid.length || 25} you&apos;ve sent.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {paid.length === 0 ? (
            <p className="text-sm text-muted-foreground">None yet.</p>
          ) : (
            paid.map((request) => (
              <div key={request.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
                <div>
                  <p className="font-medium">
                    {request.user.firstName} {request.user.lastName} · {naira(Number(request.amount))}
                  </p>
                  <p className="text-muted-foreground">
                    {KIND_LABEL[request.kind]} · {request.paidAt ? when(request.paidAt) : ""} · ref{" "}
                    <span className="font-mono">{request.bankReference}</span>
                  </p>
                </div>
                <Badge variant="secondary">Paid</Badge>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
