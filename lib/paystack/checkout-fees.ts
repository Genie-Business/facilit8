/**
 * What Paystack charges on a payment made through its checkout, and how much to charge a buyer so that
 * what reaches Facilit8 covers the purchase. Facilit8's rule is that the buyer bears the gateway's fee,
 * so the price shown at checkout is the cost plus that fee.
 *
 * Paystack's published local pricing: 1.5% of the amount, plus ₦100 that is waived for payments under
 * ₦2,500, with the whole fee capped at ₦2,000. International cards cost more (3.9% + ₦100); those aren't
 * estimated here, and whatever the estimate misses is recorded as a variance on the ledger rather than
 * quietly lost (see checkoutReceiptLegs).
 *
 * Everything is in whole kobo so nothing here ever touches floating-point money.
 */

const RATE = 0.015;
const FLAT_KOBO = 10_000;
const FLAT_WAIVED_BELOW_KOBO = 250_000;
const CAP_KOBO = 200_000;

/** Paystack's fee, in kobo, on a payment of `grossKobo`. */
export function expectedCheckoutFeeKobo(grossKobo: number): number {
  const raw = grossKobo * RATE + (grossKobo >= FLAT_WAIVED_BELOW_KOBO ? FLAT_KOBO : 0);
  return Math.min(CAP_KOBO, Math.ceil(raw));
}

const netOf = (grossKobo: number) => grossKobo - expectedCheckoutFeeKobo(grossKobo);

/**
 * The smallest amount to charge so that, after Paystack's fee, at least `netKobo` is left. The fee
 * isn't smooth (the ₦100 switches on at ₦2,500, and there is a cap), so each pricing zone is solved
 * on its own and the cheapest valid answer wins; a final nudge absorbs rounding.
 */
export function grossForNetKobo(netKobo: number): number {
  if (!Number.isInteger(netKobo) || netKobo <= 0) throw new RangeError("The amount must be a positive whole number of kobo.");

  const candidates = [
    Math.ceil(netKobo / (1 - RATE)), // below the ₦2,500 zone: percentage only
    Math.ceil((netKobo + FLAT_KOBO) / (1 - RATE)), // the usual zone: percentage plus ₦100
    netKobo + CAP_KOBO, // the capped zone
  ];

  let best = Infinity;
  for (let candidate of candidates) {
    // Rounding can leave a candidate a kobo short, or a kobo more than needed.
    while (netOf(candidate) < netKobo) candidate += 1;
    while (candidate > netKobo && netOf(candidate - 1) >= netKobo) candidate -= 1;
    if (netOf(candidate) >= netKobo) best = Math.min(best, candidate);
  }
  return best;
}

export interface CheckoutPrice {
  /** What the purchase costs, in naira. */
  amount: number;
  /** What the buyer is charged, in naira. */
  gross: number;
  /** Paystack's expected fee on that, in naira (the buyer bears it). */
  fee: number;
}

const toKobo = (naira: number) => Math.round(naira * 100);
const toNaira = (kobo: number) => kobo / 100;

/** The checkout price for a purchase that costs `amount` naira. */
export function checkoutPrice(amount: number): CheckoutPrice {
  const net = toKobo(amount);
  const gross = grossForNetKobo(net);
  return { amount: toNaira(net), gross: toNaira(gross), fee: toNaira(expectedCheckoutFeeKobo(gross)) };
}
