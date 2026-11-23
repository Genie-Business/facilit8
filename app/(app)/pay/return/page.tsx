import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CircleAlert, Hourglass } from "lucide-react";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { checkoutDestination, confirmCheckout } from "@/lib/services/checkout.service";
import { AutoRefresh } from "@/components/payments/auto-refresh";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = { title: "Confirming your payment" };

export default async function PaymentReturnPage({ searchParams }: { searchParams: Promise<{ reference?: string; trxref?: string }> }) {
  const session = await auth();
  if (!session) return null;

  const params = await searchParams;
  const reference = params.reference ?? params.trxref;
  if (!reference) redirect("/dashboard");

  // Only the person who paid sees the result; anyone else is sent home without learning anything.
  const owner = await prisma.checkoutPayment.findUnique({ where: { reference }, select: { userId: true } });
  if (!owner || owner.userId !== session.user.id) redirect("/dashboard");

  const { outcome, payment } = await confirmCheckout(reference);
  const destination = payment ? await checkoutDestination(payment) : "/dashboard";

  // Done: back to what they were doing.
  if (outcome === "applied") redirect(destination);

  const pending = outcome === "pending";
  return (
    <div className="max-w-xl space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{pending ? "Confirming your payment" : outcome === "failed" ? "The payment didn't go through" : "We're looking into your payment"}</h1>
      <Card size="lg" className="shadow-sm">
        <CardContent className="space-y-4">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
              {pending ? <Hourglass aria-hidden="true" className="size-5" /> : <CircleAlert aria-hidden="true" className="size-5" />}
            </span>
            <div className="space-y-1 text-sm">
              {pending && (
                <>
                  <p className="font-medium">Waiting for Paystack to confirm it.</p>
                  <p className="text-muted-foreground">
                    This usually takes a few seconds. This page checks again on its own, and you can leave it: you&apos;ll
                    be told as soon as it&apos;s confirmed.
                  </p>
                  <AutoRefresh />
                </>
              )}
              {outcome === "failed" && (
                <>
                  <p className="font-medium">Nothing was charged.</p>
                  <p className="text-muted-foreground">You can go back and try again.</p>
                </>
              )}
              {outcome === "needs_attention" && (
                <>
                  <p className="font-medium">We received your payment but couldn&apos;t complete it automatically.</p>
                  <p className="text-muted-foreground">
                    Your money is safe. Our team has been alerted and will finish it or refund you. If you&apos;d like to
                    follow up, quote this reference: <span className="font-mono text-foreground">{reference}</span>.
                  </p>
                </>
              )}
            </div>
          </div>
          <Button variant="outline" render={<Link href={destination} />} nativeButton={false}>
            Go back
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
