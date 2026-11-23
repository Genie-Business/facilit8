"use client";

import { useActionState } from "react";

import { markPayoutPaidAction, refundUnappliedCheckoutAction } from "@/lib/actions/admin-payout.actions";
import type { ActionState } from "@/lib/actions/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";

const initialState: ActionState = {};

/** Record the bank transfer an admin has just sent. */
export function MarkPaidForm({ payoutId }: { payoutId: string }) {
  const [state, formAction, pending] = useActionState(markPayoutPaidAction, initialState);

  if (state.success) {
    return (
      <Alert>
        <AlertDescription>{state.success}</AlertDescription>
      </Alert>
    );
  }

  return (
    <form action={formAction} className="space-y-2">
      <input type="hidden" name="payoutId" value={payoutId} />
      {state.error && (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}
      <Label htmlFor={`ref-${payoutId}`}>Bank reference for the transfer you sent</Label>
      <div className="flex flex-wrap gap-2">
        <Input id={`ref-${payoutId}`} name="bankReference" placeholder="e.g. the transfer's session ID" required className="min-w-56 flex-1" />
        <Button type="submit" loading={pending}>
          {pending ? "Saving…" : "Mark as paid"}
        </Button>
      </div>
      {state.fieldErrors?.bankReference && <p className="text-sm text-destructive">{state.fieldErrors.bankReference}</p>}
    </form>
  );
}

export function RefundUnappliedForm({ paymentId }: { paymentId: string }) {
  const [state, formAction, pending] = useActionState(refundUnappliedCheckoutAction, initialState);

  if (state.success) {
    return (
      <Alert>
        <AlertDescription>{state.success}</AlertDescription>
      </Alert>
    );
  }

  return (
    <form action={formAction} className="space-y-2">
      <input type="hidden" name="paymentId" value={paymentId} />
      {state.error && (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" variant="outline" size="sm" loading={pending}>
        {pending ? "Queuing…" : "Refund to the buyer"}
      </Button>
    </form>
  );
}
