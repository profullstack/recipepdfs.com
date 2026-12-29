/**
 * Whether a request asks for JSON rather than a page.
 *
 * True only when the Accept header names application/json and does not name
 * text/html. A browser navigation names text/html. A wildcard-only Accept
 * (what curl and fetch send by default), or no Accept header at all, names
 * neither and gets the page.
 *
 * Used by the proxy, so nothing here may import Node-only modules.
 */
export function asksForJson(accept: string | null | undefined): boolean {
  if (!accept) return false;
  const value = accept.toLowerCase();
  return value.includes('application/json') && !value.includes('text/html');
}
