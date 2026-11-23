"use client";

import { useActionState } from "react";

import { fundEventAction } from "@/lib/actions/event-funding.actions";
import type { ActionState } from "@/lib/actions/shared";
import { Button } from "@/components/ui/button";
import { CheckoutPriceNote, checkoutLabel } from "@/components/payments/checkout-price";
import type { CheckoutPrice } from "@/lib/paystack/checkout-fees";

const initialState: ActionState = {};

export function FundEventButton({ slug, eventId, price }: { slug: string; eventId: string; price: CheckoutPrice }) {
  const [state, formAction, pending] = useActionState(fundEventAction, initialState);

  return (
    <div className="space-y-1">
      <form action={formAction}>
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="eventId" value={eventId} />
        <Button type="submit" loading={pending}>
          {pending ? "Taking you to checkout…" : `Fund event · ${checkoutLabel(price)}`}
        </Button>
      </form>
      <CheckoutPriceNote price={price} />
      {state.error && <p className="text-sm text-destructive">{state.error}</p>}
    </div>
  );
}
