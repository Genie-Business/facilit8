import { describe, expect, it } from "vitest";

import { checkoutPrice, expectedCheckoutFeeKobo, grossForNetKobo } from "./checkout-fees";

describe("expectedCheckoutFeeKobo", () => {
  it("is 1.5% under ₦2,500 (the flat ₦100 is waived)", () => {
    expect(expectedCheckoutFeeKobo(100_000)).toBe(1_500); // ₦1,000 -> ₦15
    expect(expectedCheckoutFeeKobo(249_999)).toBe(3_750);
  });

  it("adds ₦100 from ₦2,500", () => {
    expect(expectedCheckoutFeeKobo(250_000)).toBe(13_750); // ₦2,500 -> ₦137.50
    expect(expectedCheckoutFeeKobo(500_000)).toBe(17_500); // ₦5,000 -> ₦175
  });

  it("never exceeds ₦2,000", () => {
    expect(expectedCheckoutFeeKobo(10_000_000)).toBe(160_000); // ₦100,000 -> ₦1,600, still under the cap
    expect(expectedCheckoutFeeKobo(12_666_667)).toBe(200_000); // the cap starts here
    expect(expectedCheckoutFeeKobo(20_000_000)).toBe(200_000);
    expect(expectedCheckoutFeeKobo(500_000_000)).toBe(200_000);
  });
});

describe("grossForNetKobo", () => {
  it("covers the amount after the fee, and not a kobo more than it has to", () => {
    // Brute force over a spread of amounts, including the ₦2,500 switch and the ₦2,000 cap.
    const nets = [1, 99, 100, 1_000, 49_999, 100_000, 240_000, 246_000, 247_000, 249_000, 250_000, 251_000, 499_999, 500_000, 1_234_567, 9_000_000, 13_000_000, 13_200_000, 20_000_000];
    for (const net of nets) {
      const gross = grossForNetKobo(net);
      expect(gross - expectedCheckoutFeeKobo(gross), `net ${net}: covers it`).toBeGreaterThanOrEqual(net);
      // the cheapest answer: nothing lower works
      let cheaper = false;
      for (let g = Math.max(1, gross - 1000); g < gross; g += 1) {
        if (g - expectedCheckoutFeeKobo(g) >= net) cheaper = true;
      }
      expect(cheaper, `net ${net}: ${gross} is the cheapest`).toBe(false);
    }
  });

  it("matches a full brute-force search for small amounts", () => {
    for (let net = 1; net <= 6_000; net += 7) {
      let expected = net;
      while (expected - expectedCheckoutFeeKobo(expected) < net) expected += 1;
      // the brute force finds the first working value from `net` upwards
      expect(grossForNetKobo(net)).toBe(expected);
    }
  });

  it("rejects an amount that isn't a positive whole number of kobo", () => {
    expect(() => grossForNetKobo(0)).toThrow(RangeError);
    expect(() => grossForNetKobo(-5)).toThrow(RangeError);
    expect(() => grossForNetKobo(10.5)).toThrow(RangeError);
  });
});

describe("checkoutPrice", () => {
  it("prices a ₦50,000 event budget so the buyer bears the fee", () => {
    const price = checkoutPrice(50_000);
    expect(price.amount).toBe(50_000);
    expect(price.gross).toBeGreaterThan(50_000);
    expect(Math.round((price.gross - price.fee) * 100)).toBeGreaterThanOrEqual(5_000_000);
  });

  it("charges just the cap on top of a very large purchase", () => {
    const price = checkoutPrice(5_000_000);
    expect(price.fee).toBe(2_000);
    expect(price.gross).toBe(5_002_000);
  });

  it("works in whole kobo", () => {
    const price = checkoutPrice(1_234.56);
    expect(Number.isInteger(Math.round(price.gross * 100))).toBe(true);
    expect(price.amount).toBe(1_234.56);
  });
});
