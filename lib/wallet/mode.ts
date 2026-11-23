/**
 * Wallets (a personal virtual account, deposits into it, and withdrawals out of it) need Paystack features
 * that only a registered business gets. Until Facilit8 has one, money comes in through checkout and goes
 * out through the admin's payout queue, and the wallet screens and setup steps stay switched off. Set
 * WALLETS_ENABLED=true to bring them back; the code for them is all still here.
 */
export function walletsEnabled(): boolean {
  return process.env.WALLETS_ENABLED === "true";
}
