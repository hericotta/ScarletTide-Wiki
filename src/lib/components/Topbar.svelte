<script lang="ts">
  import { page } from '$app/state';
  import { t, locales, type Locale } from '#lib/i18n';
  import Icon from './Icon.svelte';

  let {
    locale,
    mobileOpen = false,
    onmenu = () => {}
  }: { locale: Locale; mobileOpen?: boolean; onmenu?: () => void } = $props();

  let current = $derived(`${page.url.pathname}${page.url.search}`);
  let query = $derived(page.url.searchParams.get('q') ?? '');
</script>

<header class="sticky top-0 z-20 border-b border-ink-700/60 bg-ink-950/80 shadow-(--shadow-nav) backdrop-blur-xl">
  <div class="flex h-14 items-center gap-2 px-3 sm:h-16 sm:gap-3 sm:px-6 lg:px-8">
    <button
      class="rounded-md p-2 text-ink-300 hover:bg-ink-800 hover:text-ink-100 lg:hidden"
      onclick={onmenu}
      aria-label={t(locale, 'nav.menu')}
      aria-expanded={mobileOpen}
      aria-controls="app-sidebar"
    >
      <Icon name="menu" size={20} />
    </button>

    <form action="/search" method="GET" class="relative min-w-0 flex-1 lg:max-w-xl" role="search">
      <span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-500">
        <Icon name="search" size={16} />
      </span>
      <input
        id="global-search"
        class="input h-9 pl-9 pr-16"
        type="search"
        name="q"
        value={query}
        placeholder={t(locale, 'search.placeholder')}
        aria-label={t(locale, 'search.title')}
        autocomplete="off"
      />
      <kbd class="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-ink-600 bg-ink-800 px-1.5 py-0.5 text-[10px] text-ink-400 sm:block">/</kbd>
    </form>

      <div class="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
      <a href="/admin" class="hidden items-center gap-1.5 rounded-md border border-jade-500/30 bg-jade-500/5 px-2.5 py-1.5 text-[11px] text-jade-400 hover:border-jade-500/60 sm:flex">
        <span class="h-1.5 w-1.5 rounded-full bg-jade-400"></span>
        {t(locale, 'common.verified')}
      </a>
      <div class="flex items-center rounded-md border border-ink-700 bg-ink-900 p-0.5">
        {#each locales as item}
          <a
            href={`/api/locale/${item.code}?redirect=${encodeURIComponent(current)}`}
            class="rounded px-1.5 py-1 text-[10px] font-semibold tracking-wide transition {locale === item.code
              ? 'bg-ember-500 text-white shadow-[0_0_14px_rgb(196_29_59/0.35)]'
              : 'text-ink-400 hover:bg-ink-800 hover:text-white'}"
            title={item.label}
            aria-label={item.label}
            aria-current={locale === item.code ? 'true' : undefined}
          >{item.short}</a>
        {/each}
      </div>
    </div>
  </div>
</header>
