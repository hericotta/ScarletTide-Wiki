/**
 * Build the normalized, lowercase search text for a list of localized fields.
 *
 * Every list route filters on the same haystack shape (id, names, descriptions,
 * related records), so the normalization lives here instead of being repeated
 * in each +page.server.ts. Falsy values are skipped, never stringified.
 */
export function searchText(values: unknown[]): string {
  return values.filter(Boolean).join(' ').toLowerCase();
}
