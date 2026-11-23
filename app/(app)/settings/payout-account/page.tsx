import type { Metadata } from "next";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getBankOptions } from "@/lib/services/bank-list.service";
import { LinkBankAccountForm } from "@/components/wallet/link-bank-account-form";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = { title: "Payout account" };

export default async function PayoutAccountPage() {
  const session = await auth();
  if (!session) return null;

  const [user, banks] = await Promise.all([
    prisma.user.findUnique({ where: { id: session.user.id }, select: { linkedBankName: true, linkedAccountNumber: true, linkedAccountName: true } }),
    getBankOptions(),
  ]);
  const hasBank = !!(user?.linkedBankName && user.linkedAccountNumber);

  return (
    <div className="max-w-xl space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Payout account</h1>
        <p className="text-sm text-muted-foreground">
          The bank account Facilit8 sends your money to: facilitator payments and any refund you&apos;re owed. It must be in your own name.
        </p>
      </header>

      {hasBank && (
        <Card size="lg" className="shadow-sm">
          <CardContent className="space-y-1">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Current account</p>
            <p className="font-medium">
              {user?.linkedBankName} · {user?.linkedAccountNumber}
            </p>
            {user?.linkedAccountName && <p className="text-sm text-muted-foreground">{user.linkedAccountName}</p>}
          </CardContent>
        </Card>
      )}

      <Card size="lg" className="shadow-sm">
        <CardContent className="space-y-4">
          <p className="font-medium">{hasBank ? "Use a different account" : "Add your account"}</p>
          <LinkBankAccountForm banks={banks} />
        </CardContent>
      </Card>
    </div>
  );
}
