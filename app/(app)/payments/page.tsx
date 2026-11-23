import type { Metadata } from "next";
import Link from "next/link";
import { Landmark } from "lucide-react";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Payments" };

const naira = (value: number) => `₦${value.toLocaleString("en-NG", { minimumFractionDigits: value % 1 === 0 ? 0 : 2 })}`;
const day = (date: Date) => date.toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" });
const TYPE_LABEL: Record<string, string> = { FUNDING: "Funding", CHAT_PAYMENT: "Chat unlock", AWE_SUBSCRIPTION: "Awé subscription" };

export default async function PaymentsPage() {
  const session = await auth();
  if (!session) return null;
  const userId = session.user.id;

  const [user, payouts, payments] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { linkedBankName: true, linkedAccountNumber: true, linkedAccountName: true } }),
    prisma.payoutRequest.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.transaction.findMany({
      where: { userId, type: { in: ["FUNDING", "CHAT_PAYMENT", "AWE_SUBSCRIPTION"] }, status: "SUCCESS" },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);
  const hasBank = !!(user?.linkedBankName && user.linkedAccountNumber);
  const waiting = payouts.filter((payout) => payout.status === "PENDING").reduce((sum, payout) => sum + Number(payout.amount), 0);

  return (
    <div className="max-w-3xl space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Payments</h1>
        <p className="text-sm text-muted-foreground">
          What you&apos;ve paid, and what&apos;s being sent to your bank account. Facilit8 holds event payments safely until the work is
          done.
        </p>
      </header>

      <Card size="lg" className="shadow-sm">
        <CardContent className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <Landmark aria-hidden="true" className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Payout account</p>
              {hasBank ? (
                <p className="truncate font-medium">
                  {user?.linkedBankName} · {user?.linkedAccountNumber}
                  {user?.linkedAccountName ? ` · ${user.linkedAccountName}` : ""}
                </p>
              ) : (
                <p className="font-medium text-destructive">None yet. Add one so you can be paid.</p>
              )}
            </div>
          </div>
          <Button variant={hasBank ? "outline" : "default"} render={<Link href="/settings/payout-account" />} nativeButton={false}>
            {hasBank ? "Change" : "Add payout account"}
          </Button>
        </CardContent>
      </Card>

      {payouts.length > 0 && (
        <Card size="lg" className="shadow-sm">
          <CardHeader>
            <CardTitle className="text-base">Sent to your bank</CardTitle>
            <CardDescription>{waiting > 0 ? `${naira(waiting)} is on its way to your bank account.` : "Everything due to you has been sent."}</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>For</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payouts.map((payout) => (
                  <TableRow key={payout.id}>
                    <TableCell className="whitespace-nowrap">{day(payout.createdAt)}</TableCell>
                    <TableCell>{payout.description}</TableCell>
                    <TableCell className="whitespace-nowrap">{naira(Number(payout.amount))}</TableCell>
                    <TableCell>
                      {payout.status === "PAID" ? (
                        <Badge variant="secondary">Sent{payout.paidAt ? ` ${day(payout.paidAt)}` : ""}</Badge>
                      ) : (
                        <Badge variant="outline">On its way</Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <Card size="lg" className="shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">What you&apos;ve paid</CardTitle>
        </CardHeader>
        <CardContent>
          {payments.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing yet. Payments for events, chats and subscriptions appear here.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>For</TableHead>
                  <TableHead>Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.map((payment) => (
                  <TableRow key={payment.id}>
                    <TableCell className="whitespace-nowrap">{day(payment.createdAt)}</TableCell>
                    <TableCell>{payment.description ?? TYPE_LABEL[payment.type] ?? payment.type}</TableCell>
                    <TableCell className="whitespace-nowrap">{naira(Number(payment.amount))}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
