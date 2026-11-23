"use client";

import { useActionState } from "react";

import { payForChatAction } from "@/lib/actions/chat.actions";
import type { ActionState } from "@/lib/actions/shared";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { CardFooter } from "@/components/ui/card";
import { CheckoutPriceNote, checkoutLabel } from "@/components/payments/checkout-price";
import type { CheckoutPrice } from "@/lib/paystack/checkout-fees";

const initialState: ActionState = {};

export function PayForChatForm({ conversationSlug, price }: { conversationSlug: string; price: CheckoutPrice }) {
  const [state, formAction, pending] = useActionState(payForChatAction, initialState);

  return (
    <form action={formAction}>
      <input type="hidden" name="conversationSlug" value={conversationSlug} />
      {state.error && (
        <div className="px-(--card-spacing) pb-(--card-spacing)">
          <Alert variant="destructive">
            <AlertDescription>{state.error}</AlertDescription>
          </Alert>
        </div>
      )}
      <CardFooter className="flex-col items-end gap-2">
        <Button type="submit" loading={pending}>
          {pending ? "Taking you to checkout…" : `Unlock chat · ${checkoutLabel(price)}`}
        </Button>
        <CheckoutPriceNote price={price} />
      </CardFooter>
    </form>
  );
}
