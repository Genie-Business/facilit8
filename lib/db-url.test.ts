import { describe, expect, it } from "vitest";

import { withExplicitSslMode } from "./db-url";

const base = "postgresql://user:p%40ss@ep-example-pooler.eu-west-2.aws.neon.tech/neondb";

describe("withExplicitSslMode", () => {
  it("spells out verify-full for the modes pg warns about", () => {
    for (const mode of ["require", "prefer", "verify-ca"]) {
      expect(withExplicitSslMode(`${base}?sslmode=${mode}`)).toBe(`${base}?sslmode=verify-full`);
    }
  });

  it("keeps every other part of the URL exactly as it was", () => {
    expect(withExplicitSslMode(`${base}?sslmode=require&pgbouncer=true&connect_timeout=15`)).toBe(
      `${base}?sslmode=verify-full&pgbouncer=true&connect_timeout=15`
    );
    expect(withExplicitSslMode(`${base}?channel_binding=require&sslmode=require`)).toBe(
      `${base}?channel_binding=require&sslmode=verify-full`
    );
  });

  it("leaves a URL that is already explicit, or names another mode, alone", () => {
    expect(withExplicitSslMode(`${base}?sslmode=verify-full`)).toBe(`${base}?sslmode=verify-full`);
    expect(withExplicitSslMode(`${base}?sslmode=disable`)).toBe(`${base}?sslmode=disable`);
    expect(withExplicitSslMode(`${base}?sslmode=no-verify`)).toBe(`${base}?sslmode=no-verify`);
    expect(withExplicitSslMode(base)).toBe(base);
  });

  it("respects a URL that opts into libpq's rules", () => {
    const url = `${base}?sslmode=require&uselibpqcompat=true`;
    expect(withExplicitSslMode(url)).toBe(url);
  });

  it("does not mistake other parameters for sslmode", () => {
    const url = `${base}?mysslmode=require`;
    expect(withExplicitSslMode(url)).toBe(url);
  });

  it("passes a missing value straight through", () => {
    expect(withExplicitSslMode(undefined)).toBeUndefined();
    expect(withExplicitSslMode("")).toBe("");
  });
});
