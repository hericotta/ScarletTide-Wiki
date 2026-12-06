<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import Icon from './Icon.svelte';

  let {
    page,
    totalPages,
    from,
    to,
    total,
    baseUrl,
    locale
  }: {
    page: number;
    totalPages: number;
    from: number;
    to: number;
    total: number;
    baseUrl: string;
    locale: Locale;
  } = $props();

  function href(target: number): string {
    const url = new URL(baseUrl, 'https://local.invalid');
    url.searchParams.set('page', String(target));
    return `${url.pathname}?${url.searchParams.toString()}`;
  }

  let windowStart = $derived(Math.max(1, Math.min(page - 2, totalPages - 4)));
  let pages = $derived(Array.from({ length: Math.min(5, totalPages) }, (_, index) => windowStart + index));
</script>

{#if totalPages > 1}
  <div class="mt-4 flex flex-col gap-2 border-t border-ink-800/80 pt-3 sm:flex-row sm:items-center sm:justify-between">
    <p class="text-[11px] text-ink-500">
      {t(locale, 'common.showing')} {from}–{to} / {total}
    </p>
    <div class="flex items-center gap-1">
      <a
        href={href(page - 1)}
        class="btn btn-ghost h-8 px-2 text-xs {page <= 1 ? 'pointer-events-none opacity-40' : ''}"
        aria-label={t(locale, 'common.prev')}
        aria-disabled={page <= 1}
        tabindex={page <= 1 ? -1 : undefined}
        rel="prev"
      ><Icon name="chevron-left" size={14} /></a>
      {#each pages as number}
        <a
          href={href(number)}
          class="grid h-8 min-w-8 place-items-center rounded border px-2 text-xs {number === page
            ? 'border-gold-500/60 bg-gold-500/10 text-gold-300'
            : 'border-ink-700 bg-ink-900 text-ink-300 hover:border-ink-600'}"
          aria-current={number === page ? 'page' : undefined}
        >{number}</a>
      {/each}
      <a
        href={href(page + 1)}
        class="btn btn-ghost h-8 px-2 text-xs {page >= totalPages ? 'pointer-events-none opacity-40' : ''}"
        aria-label={t(locale, 'common.next')}
        aria-disabled={page >= totalPages}
        tabindex={page >= totalPages ? -1 : undefined}
        rel="next"
      ><Icon name="chevron-right" size={14} /></a>
    </div>
  </div>
{/if}
