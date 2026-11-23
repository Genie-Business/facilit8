"use client";

import { useActionState } from "react";

import { subscribeToAweAction } from "@/lib/actions/awe.actions";
import type { ActionState } from "@/lib/actions/shared";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { CheckoutPriceNote, checkoutLabel } from "@/components/payments/checkout-price";
import type { CheckoutPrice } from "@/lib/paystack/checkout-fees";

const initialState: ActionState = {};

export function SubscribeToAweForm({ price }: { price: CheckoutPrice }) {
  const [state, formAction, pending] = useActionState(subscribeToAweAction, initialState);

  return (
    <form action={formAction}>
      {state.error && (
        <div style={{ marginBottom: 12 }}>
          <Alert variant="destructive">
            <AlertDescription>{state.error}</AlertDescription>
          </Alert>
        </div>
      )}
      <Button type="submit" loading={pending} style={{ width: "100%", justifyContent: "center" }}>
        {pending ? "Taking you to checkout…" : `Subscribe & unlock Awé · ${checkoutLabel(price)}`}
      </Button>
      <div style={{ marginTop: 8 }}>
        <CheckoutPriceNote price={price} />
      </div>
    </form>
  );
}
