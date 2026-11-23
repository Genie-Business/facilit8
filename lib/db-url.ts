/**
 * The Postgres driver (pg) prints a SECURITY WARNING on every start when a connection string says
 * sslmode=require, prefer or verify-ca: in its next major version those words will mean something
 * weaker than they do today. Today they behave exactly like verify-full (the certificate is checked),
 * so saying verify-full spells out what already happens: the same protection, and no warning.
 *
 * A URL that already opts into libpq's rules (uselibpqcompat=true) is left alone, as is anything that
 * names some other mode, and a missing value comes back unchanged.
 */
export function withExplicitSslMode(connectionString: string | undefined): string | undefined {
  if (!connectionString) return connectionString;
  if (/[?&]uselibpqcompat=true(?=&|$)/.test(connectionString)) return connectionString;
  return connectionString.replace(/([?&])sslmode=(?:require|prefer|verify-ca)(?=&|$|#)/, "$1sslmode=verify-full");
}
