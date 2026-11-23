import { describe, expect, it } from "vitest";

import {
  chargeLegs,
  checkoutReceiptLegs,
  depositLegs,
  fundingLegs,
  payoutLegs,
  payoutQueuedLegs,
  refundQueuedLegs,
  refundLegs,
  withdrawalHoldLegs,
  withdrawalReleaseLegs,
  withdrawalReversalLegs,
  withdrawalSettleLegs,
} from "./journals";

const sumKobo = (legs: { amount: number }[]) => legs.reduce((total, leg) => total + Math.round(leg.amount * 100), 0);
const amountOn = (legs: { account: string; amount: number }[], account: string) =>
  legs.filter((leg) => leg.account === account).reduce((total, leg) => total + leg.amount, 0);

describe("every journal balances to exactly zero", () => {
  it("deposit, with and without a Paystack fee", () => {
    expect(sumKobo(depositLegs({ userId: "u1", gross: 100_000, paystackFee: 300 }))).toBe(0);
    expect(sumKobo(depositLegs({ userId: "u1", gross: 5_000, paystackFee: 0 }))).toBe(0);
    expect(sumKobo(depositLegs({ userId: "u1", gross: 333.33, paystackFee: 3.33 }))).toBe(0);
  });

  it("funding, charge, refund", () => {
    expect(sumKobo(fundingLegs("u1", 250_000))).toBe(0);
    expect(sumKobo(chargeLegs("u1", 5_000))).toBe(0);
    expect(sumKobo(refundLegs("u1", 250_000))).toBe(0);
  });

  it("payout to one payee and to a split", () => {
    expect(sumKobo(payoutLegs({ payees: [{ userId: "f1", amount: 225_000 }], fee: 25_000 }))).toBe(0);
    expect(
      sumKobo(
        payoutLegs({
          payees: [
            { userId: "f1", amount: 33.34 },
            { userId: "f2", amount: 33.33 },
            { userId: "f3", amount: 33.33 },
          ],
          fee: 0.1,
        })
      )
    ).toBe(0);
    expect(sumKobo(payoutLegs({ payees: [{ userId: "f1", amount: 100 }], fee: 0 }))).toBe(0);
  });

  it("the full withdrawal lifecycle: hold, settle, release, reversal", () => {
    expect(sumKobo(withdrawalHoldLegs("u1", 10_075))).toBe(0);
    expect(sumKobo(withdrawalSettleLegs({ debit: 10_075, facilit8Fee: 100, transferred: 9_975 }))).toBe(0);
    expect(sumKobo(withdrawalReleaseLegs("u1", 10_075))).toBe(0);
    expect(sumKobo(withdrawalReversalLegs({ userId: "u1", debit: 10_075, facilit8Fee: 100, transferred: 9_975 }))).toBe(0);
  });
});

describe("who ends up with what", () => {
  it("a deposit credits the user with what reached Facilit8: what they sent, less Paystack's fee", () => {
    const legs = depositLegs({ userId: "u1", gross: 100_000, paystackFee: 300 });
    expect(amountOn(legs, "user:u1")).toBe(99_700);
    expect(amountOn(legs, "external")).toBe(-99_700); // exactly what reached Paystack's balance
    expect(amountOn(legs, "paystack_fees")).toBe(0); // Facilit8 carries no deposit cost
  });

  it("a deposit with no fee credits everything that was sent", () => {
    const legs = depositLegs({ userId: "u1", gross: 5_000, paystackFee: 0 });
    expect(amountOn(legs, "user:u1")).toBe(5_000);
    expect(amountOn(legs, "external")).toBe(-5_000);
  });

  it("a deposit credits to the kobo, with no floating-point drift", () => {
    const legs = depositLegs({ userId: "u1", gross: 333.33, paystackFee: 3.33 });
    expect(Math.round(amountOn(legs, "user:u1") * 100)).toBe(33_000);
  });

  it("a payout moves the gross out of escrow: net to the payee, the fee to revenue", () => {
    const legs = payoutLegs({ payees: [{ userId: "f1", amount: 225_000 }], fee: 25_000 });
    expect(amountOn(legs, "escrow")).toBe(-250_000);
    expect(amountOn(legs, "user:f1")).toBe(225_000);
    expect(amountOn(legs, "revenue")).toBe(25_000);
  });

  it("settling a withdrawal: the fee is revenue and the rest leaves through EXTERNAL", () => {
    const legs = withdrawalSettleLegs({ debit: 10_075, facilit8Fee: 100, transferred: 9_975 });
    expect(amountOn(legs, "transfers_pending")).toBe(-10_075);
    expect(amountOn(legs, "revenue")).toBe(100);
    expect(amountOn(legs, "external")).toBe(9_975);
  });

  it("releasing a withdrawal gives the user back everything that was held", () => {
    const legs = withdrawalReleaseLegs("u1", 10_075);
    expect(amountOn(legs, "user:u1")).toBe(10_075);
  });

  it("reversing a settled withdrawal undoes the settlement and refunds the user in full", () => {
    const settle = withdrawalSettleLegs({ debit: 10_075, facilit8Fee: 100, transferred: 9_975 });
    const reverse = withdrawalReversalLegs({ userId: "u1", debit: 10_075, facilit8Fee: 100, transferred: 9_975 });
    expect(amountOn(reverse, "external")).toBe(-amountOn(settle, "external"));
    expect(amountOn(reverse, "revenue")).toBe(-amountOn(settle, "revenue"));
    expect(amountOn(reverse, "user:u1")).toBe(10_075);
  });
});

describe("bad input is refused, not posted", () => {
  it("rejects zero and negative amounts", () => {
    expect(() => fundingLegs("u1", 0)).toThrow(RangeError);
    expect(() => chargeLegs("u1", -5)).toThrow(RangeError);
    expect(() => withdrawalHoldLegs("u1", 0)).toThrow(RangeError);
  });

  it("rejects a Paystack fee that swallows the whole deposit", () => {
    expect(() => depositLegs({ userId: "u1", gross: 300, paystackFee: 300 })).toThrow(RangeError);
    expect(() => depositLegs({ userId: "u1", gross: 300, paystackFee: -1 })).toThrow(RangeError);
  });

  it("rejects a settlement whose pieces don't add up to the debit", () => {
    expect(() => withdrawalSettleLegs({ debit: 10_075, facilit8Fee: 100, transferred: 9_900 })).toThrow(RangeError);
  });

  it("rejects a payout with nobody to pay", () => {
    expect(() => payoutLegs({ payees: [], fee: 10 })).toThrow(RangeError);
  });
});

describe("checkoutReceiptLegs", () => {
  it("credits the buyer what they bought and records what arrived, balancing to zero", () => {
    const legs = checkoutReceiptLegs({ userId: "u1", received: 50_000, credited: 50_000 });
    expect(sumKobo(legs)).toBe(0);
    expect(amountOn(legs, "external")).toBe(-50_000);
    expect(amountOn(legs, "user:u1")).toBe(50_000);
    expect(legs.some((leg) => leg.account === "paystack_fees")).toBe(false);
  });

  it("books a fee that was higher than estimated as a cost Facilit8 absorbed", () => {
    const legs = checkoutReceiptLegs({ userId: "u1", received: 49_900, credited: 50_000 });
    expect(sumKobo(legs)).toBe(0);
    expect(amountOn(legs, "paystack_fees")).toBe(-100);
  });

  it("books a fee that was lower than estimated as a surplus", () => {
    const legs = checkoutReceiptLegs({ userId: "u1", received: 50_012.5, credited: 50_000 });
    expect(sumKobo(legs)).toBe(0);
    expect(amountOn(legs, "paystack_fees")).toBe(12.5);
  });

  it("refuses nothing-to-credit amounts", () => {
    expect(() => checkoutReceiptLegs({ userId: "u1", received: 0, credited: 100 })).toThrow(RangeError);
    expect(() => checkoutReceiptLegs({ userId: "u1", received: 100, credited: 0 })).toThrow(RangeError);
  });
});

describe("the payout queue", () => {
  it("moves a facilitator's pay from escrow into the queue, keeping the fee as revenue", () => {
    const legs = payoutQueuedLegs({ net: 45_000, fee: 5_000 });
    expect(sumKobo(legs)).toBe(0);
    expect(amountOn(legs, "escrow")).toBe(-50_000);
    expect(amountOn(legs, "transfers_pending")).toBe(45_000);
    expect(amountOn(legs, "revenue")).toBe(5_000);
  });

  it("books no revenue leg when there is no fee", () => {
    const legs = payoutQueuedLegs({ net: 10_000, fee: 0 });
    expect(sumKobo(legs)).toBe(0);
    expect(legs.some((leg) => leg.account === "revenue")).toBe(false);
  });

  it("is exact to the kobo", () => {
    expect(sumKobo(payoutQueuedLegs({ net: 33_333.33, fee: 1_666.67 }))).toBe(0);
  });

  it("queues a refund out of escrow", () => {
    const legs = refundQueuedLegs(25_000);
    expect(sumKobo(legs)).toBe(0);
    expect(amountOn(legs, "escrow")).toBe(-25_000);
    expect(amountOn(legs, "transfers_pending")).toBe(25_000);
  });

  it("sending it, the existing settlement entries take it out of the queue", () => {
    const legs = withdrawalSettleLegs({ debit: 45_000, facilit8Fee: 0, transferred: 45_000 });
    expect(sumKobo(legs)).toBe(0);
    expect(amountOn(legs, "transfers_pending")).toBe(-45_000);
    expect(amountOn(legs, "external")).toBe(45_000);
  });

  it("refuses an empty payout", () => {
    expect(() => payoutQueuedLegs({ net: 0, fee: 100 })).toThrow(RangeError);
    expect(() => refundQueuedLegs(0)).toThrow(RangeError);
    expect(() => payoutQueuedLegs({ net: 100, fee: -1 })).toThrow(RangeError);
  });
});
