export type Paginated<T> = {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  from: number;
  to: number;
};

export function paginate<T>(items: T[], rawPage: number | string | null | undefined, pageSize = 24): Paginated<T> {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const parsed = Number(rawPage);
  const page = Number.isFinite(parsed) ? Math.min(Math.max(1, Math.trunc(parsed)), totalPages) : 1;
  const start = (page - 1) * pageSize;
  const pageItems = items.slice(start, start + pageSize);
  return {
    items: pageItems,
    page,
    pageSize,
    total,
    totalPages,
    from: total === 0 ? 0 : start + 1,
    to: Math.min(start + pageSize, total)
  };
}

export function pageHref(url: URL, page: number): string {
  const next = new URL(url);
  next.searchParams.set('page', String(page));
  return `${next.pathname}?${next.searchParams.toString()}`;
}

export function buildQuery(
  url: { searchParams: { toString(): string } },
  updates: Record<string, string | number | null | undefined>
): string {
  const params = new URLSearchParams(url.searchParams.toString());
  for (const [key, value] of Object.entries(updates)) {
    if (value === null || value === undefined || value === '') params.delete(key);
    else params.set(key, String(value));
  }
  const query = params.toString();
  return query ? `?${query}` : '';
}
