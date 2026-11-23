import type { CheckoutPrice } from "@/lib/paystack/checkout-fees";

const naira = (value: number) => `₦${value.toLocaleString("en-NG", { minimumFractionDigits: value % 1 === 0 ? 0 : 2 })}`;

/** What the buyer will be charged, and why it is a little more than the price: Paystack's fee is theirs to bear. */
export function checkoutLabel(price: CheckoutPrice): string {
  return `Pay ${naira(price.gross)}`;
}

export function CheckoutPriceNote({ price }: { price: CheckoutPrice }) {
  return (
    <p className="text-xs text-muted-foreground">
      {naira(price.amount)} plus {naira(price.fee)} payment-processing fee, paid securely through Paystack by card, bank
      transfer or USSD.
    </p>
  );
}
