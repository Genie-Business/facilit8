"use client";

import { useActionState } from "react";

import { payMergedTrainingShareAction } from "@/lib/actions/merged-training.actions";
import type { ActionState } from "@/lib/actions/shared";
import { Button } from "@/components/ui/button";
import { CheckoutPriceNote, checkoutLabel } from "@/components/payments/checkout-price";
import type { CheckoutPrice } from "@/lib/paystack/checkout-fees";

const initialState: ActionState = {};

export function PayShareForm({
  slug,
  mergedTrainingEventId,
  price,
}: {
  slug: string;
  mergedTrainingEventId: string;
  price: CheckoutPrice;
}) {
  const [state, formAction, pending] = useActionState(payMergedTrainingShareAction, initialState);

  return (
    <div className="space-y-1">
      <form action={formAction}>
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="mergedTrainingEventId" value={mergedTrainingEventId} />
        <Button type="submit" loading={pending}>
          {pending ? "Taking you to checkout…" : `Pay your share · ${checkoutLabel(price)}`}
        </Button>
      </form>
      <CheckoutPriceNote price={price} />
      {state.error && <p className="text-sm text-destructive">{state.error}</p>}
    </div>
  );
}
