<script lang="ts">
  import { page } from '$app/state';
  import { t, type Locale } from '#lib/i18n';
  import { formatNumber } from '#lib/format';
  import Icon from './Icon.svelte';

  let {
    locale,
    collapsed = false,
    mobileOpen = false,
    tableCount = 0,
    recordCount = 0,
    ontoggle = () => {},
    onclose = () => {}
  }: {
    locale: Locale;
    collapsed?: boolean;
    mobileOpen?: boolean;
    tableCount?: number;
    recordCount?: number;
    ontoggle?: () => void;
    onclose?: () => void;
  } = $props();

  const explore = [
    { key: 'nav.home', href: '/', icon: 'home' },
    { key: 'nav.characters', href: '/characters', icon: 'users' },
    { key: 'nav.tidemarks', href: '/tide-scars', icon: 'layers' },
    { key: 'nav.equipment', href: '/equipment', icon: 'sword' },
    { key: 'nav.items', href: '/items', icon: 'package' },
    { key: 'nav.enemies', href: '/enemies', icon: 'skull' },
    { key: 'nav.buffs', href: '/buffs', icon: 'shield' },
    { key: 'nav.drops', href: '/drops', icon: 'gift' },
    { key: 'nav.recipes', href: '/recipes', icon: 'flask' },
    { key: 'nav.story', href: '/story', icon: 'book' }
  ] as const;

  const reference = [
    { key: 'nav.search', href: '/search', icon: 'search' },
    { key: 'nav.database', href: '/database', icon: 'database' },
    { key: 'nav.admin', href: '/admin', icon: 'activity' }
  ] as const;

  function active(href: string): boolean {
    if (href === '/') return page.url.pathname === '/';
    return page.url.pathname === href || page.url.pathname.startsWith(`${href}/`);
  }
</script>

{#if mobileOpen}
  <button
    class="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm lg:hidden"
    aria-label={t(locale, 'nav.close')}
    onclick={onclose}
  ></button>
{/if}

<aside
  id="app-sidebar"
  aria-label={t(locale, 'site.title')}
  class="fixed inset-y-0 left-0 z-40 flex w-[min(88vw,320px)] flex-col border-r border-ink-700/70 bg-ink-900/95 backdrop-blur transition-[width,transform,visibility] duration-200 lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0 lg:visible {mobileOpen
    ? 'visible translate-x-0'
    : 'invisible -translate-x-full'} {collapsed ? 'lg:w-[74px]' : 'lg:w-[260px]'}"
>
  <div class="flex h-16 items-center gap-3 border-b border-ink-700/60 px-4">
    <a href="/" class="flex min-w-0 items-center gap-3" aria-label={t(locale, 'home.title')}>
      <span class="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-ember-500/40 bg-ember-500/10">
        <svg viewBox="0 0 32 32" class="h-6 w-6" aria-hidden="true">
          <path d="M6 22c4-1 6.5-4 10-4s6 3 10 4v4H6z" fill="url(#sidebarTide)" />
          <path d="M10 10c2 2 3.5 3.5 6 3.5S20 12 22 10" fill="none" stroke="#e8bc68" stroke-width="2" stroke-linecap="round" />
          <defs>
            <linearGradient id="sidebarTide" x1="0" x2="1">
              <stop stop-color="#ff5a74" />
              <stop offset="1" stop-color="#c41d3b" />
            </linearGradient>
          </defs>
        </svg>
      </span>
      {#if !collapsed}
        <span class="min-w-0">
          <span class="font-display block truncate text-sm tracking-wide text-ink-100">{t(locale, 'site.title')}</span>
          <span class="block truncate text-[10px] uppercase tracking-[0.2em] text-ember-300">{t(locale, 'site.subtitle')}</span>
        </span>
      {/if}
    </a>
    <button class="ml-auto rounded p-1.5 text-ink-400 hover:bg-ink-800 hover:text-ink-100 lg:hidden" onclick={onclose} aria-label={t(locale, 'nav.close')}>
      <Icon name="x" size={18} />
    </button>
  </div>

  <nav class="flex-1 overflow-y-auto px-2 py-4" aria-label={t(locale, 'nav.section.explore')}>
    {#if !collapsed}
      <p class="px-2 pb-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-ink-500">{t(locale, 'nav.section.explore')}</p>
    {/if}
    <ul class="space-y-0.5">
      {#each explore as item}
        <li>
          <a
            href={item.href}
            onclick={onclose}
            title={collapsed ? t(locale, item.key) : undefined}
            aria-current={active(item.href) ? 'page' : undefined}
            class="group flex items-center gap-3 rounded-md px-2.5 py-2 text-[13px] font-medium transition {active(item.href)
              ? 'zr-nav-active'
              : 'text-ink-300 hover:bg-ink-800/80 hover:text-white'} {collapsed ? 'justify-center' : ''}"
          >
            <span class="relative">
              <Icon name={item.icon} size={17} />
              {#if active(item.href)}
                <span class="absolute -left-2.5 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-full bg-ember-400"></span>
              {/if}
            </span>
            {#if !collapsed}<span class="truncate">{t(locale, item.key)}</span>{/if}
          </a>
        </li>
      {/each}
    </ul>

    {#if !collapsed}
      <p class="px-2 pb-2 pt-6 text-[10px] font-semibold uppercase tracking-[0.22em] text-ink-500">{t(locale, 'nav.section.reference')}</p>
    {/if}
    <ul class="mt-2 space-y-0.5 lg:mt-0">
      {#each reference as item}
        <li>
          <a
            href={item.href}
            onclick={onclose}
            title={collapsed ? t(locale, item.key) : undefined}
            aria-current={active(item.href) ? 'page' : undefined}
            class="group flex items-center gap-3 rounded-md px-2.5 py-2 text-[13px] font-medium transition {active(item.href)
              ? 'bg-gold-500/10 text-gold-200'
              : 'text-ink-300 hover:bg-ink-800/80 hover:text-white'} {collapsed ? 'justify-center' : ''}"
          >
            <Icon name={item.icon} size={17} />
            {#if !collapsed}<span class="truncate">{t(locale, item.key)}</span>{/if}
          </a>
        </li>
      {/each}
    </ul>
  </nav>

  <div class="border-t border-ink-700/60 p-3">
    {#if !collapsed}
      <div class="mb-3 rounded-lg border border-ink-700/70 bg-ink-850/70 p-2.5">
        <div class="flex items-center gap-2 text-[11px] text-ink-300">
          <span class="h-1.5 w-1.5 rounded-full bg-jade-400"></span>
          <span>{formatNumber(tableCount)} {t(locale, 'database.tables')} · {formatNumber(recordCount)} {t(locale, 'database.records')}</span>
        </div>
        <div class="mt-1.5 flex items-center gap-2 text-[10px] text-ink-500">
          <Icon name="lock" size={11} />
          <span>{t(locale, 'common.verified')} · {t(locale, 'admin.readOnly')}</span>
        </div>
      </div>
    {/if}
    <button
      class="hidden w-full items-center gap-2 rounded-md px-2.5 py-2 text-[12px] text-ink-400 hover:bg-ink-800 hover:text-ink-100 lg:flex {collapsed ? 'justify-center' : ''}"
      onclick={ontoggle}
      title={collapsed ? t(locale, 'nav.expand') : t(locale, 'nav.collapse')}
    >
      <Icon name={collapsed ? 'chevron-right' : 'chevron-left'} size={16} />
      {#if !collapsed}<span>{t(locale, 'nav.collapse')}</span>{/if}
    </button>
  </div>
</aside>
