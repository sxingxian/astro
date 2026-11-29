import { describe, expect, it } from "vitest";
import { currencyFor, formatMoney, STRIPE_MAX_MINOR, STRIPE_MIN_MINOR } from "../src/paid/money";

describe("money", () => {
  it("charges SGD in Singapore and USD everywhere else, including when the country is unknown", () => {
    expect(currencyFor("SG")).toBe("sgd");
    expect(currencyFor("sg")).toBe("sgd");
    expect(currencyFor("US")).toBe("usd");
    expect(currencyFor("MY")).toBe("usd");
    expect(currencyFor(null)).toBe("usd");
    expect(currencyFor("XX")).toBe("usd");
  });
  it("formats amounts in minor units with the currency's own symbol", () => {
    expect(formatMoney(400, "sgd")).toBe("S$ 4.00");
    expect(formatMoney(305, "usd")).toBe("US$ 3.05");
    expect(formatMoney(123456, "usd")).toBe("US$ 1,234.56");
  });
  it("knows Stripe's limits", () => {
    expect(STRIPE_MIN_MINOR).toBe(50);
    expect(STRIPE_MAX_MINOR).toBe(99_999_999);
  });
});
