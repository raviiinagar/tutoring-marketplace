/**
 * A same-site page to return to after sign-in, or undefined. Only a plain path on this site is
 * accepted, never another origin, a protocol-relative URL or the sign-in pages themselves.
 */
export function safeNext(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 512) return undefined;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return undefined;
  if ([...value].some((ch) => ch.charCodeAt(0) < 0x20)) return undefined;
  try {
    const url = new URL(value, "https://same.site");
    if (url.origin !== "https://same.site" || url.pathname.startsWith("/auth/")) return undefined;
    return url.pathname + url.search + url.hash;
  } catch {
    return undefined;
  }
}

/**
 * Sign-in, then back to the page the visitor is on (ADR0024). A page's own data can report a
 * missing session just after the guard already left for sign-in; the page first asked for is
 * then kept.
 */
export function signInHere() {
  const { pathname, search, hash } = window.location;
  const next = pathname.startsWith("/auth/")
    ? safeNext(new URLSearchParams(search).get("next"))
    : safeNext(pathname + search + hash);
  return { to: "/auth/signin" as const, search: next ? { next } : {}, replace: true };
}
