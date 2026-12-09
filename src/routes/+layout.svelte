<script lang="ts">
  import '../app.css';
  import { onMount } from 'svelte';
  import type { Snippet } from 'svelte';
  import type { LayoutData } from './$types';
  import Sidebar from '#lib/components/Sidebar.svelte';
  import Topbar from '#lib/components/Topbar.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { t } from '#lib/i18n';

  let { data, children }: { data: LayoutData; children: Snippet } = $props();
  let collapsed = $state(false);
  let mobileOpen = $state(false);

  onMount(() => {
    collapsed = localStorage.getItem('st-sidebar-collapsed') === '1';
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      const input = document.getElementById('global-search') as HTMLInputElement | null;
      if (input) {
        event.preventDefault();
        input.focus();
      }
    };
    window.addEventListener('keydown', onKeydown);
    return () => window.removeEventListener('keydown', onKeydown);
  });

  $effect(() => {
    if (!mobileOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') mobileOpen = false;
    };
    window.addEventListener('keydown', onKeydown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeydown);
    };
  });

  function toggleSidebar() {
    collapsed = !collapsed;
    localStorage.setItem('st-sidebar-collapsed', collapsed ? '1' : '0');
  }
</script>

<svelte:head>
  <title>{t(data.locale, 'site.title')} · {t(data.locale, 'site.subtitle')}</title>
</svelte:head>

<a
  href="#main-content"
  class="sr-only z-50 rounded-md bg-gold-500 px-3 py-2 text-sm font-medium text-ink-950 focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
>
  {t(data.locale, 'nav.skipToContent')}
</a>

<div class="min-h-dvh lg:grid {collapsed ? 'lg:grid-cols-[74px_minmax(0,1fr)]' : 'lg:grid-cols-[260px_minmax(0,1fr)]'}">
  <Sidebar
    locale={data.locale}
    {collapsed}
    {mobileOpen}
    tableCount={data.meta.counts.tables}
    recordCount={data.meta.counts.tableRecords}
    ontoggle={toggleSidebar}
    onclose={() => (mobileOpen = false)}
  />

  <div class="flex min-w-0 flex-col">
    <Topbar locale={data.locale} languages={data.languages} {mobileOpen} onmenu={() => (mobileOpen = true)} />
    <main id="main-content" tabindex="-1" class="mx-auto w-full min-w-0 max-w-[1600px] flex-1 px-4 py-5 outline-none sm:px-6 lg:px-8">
      {@render children()}
    </main>
    <footer class="mt-8 border-t border-ink-800/80 px-4 py-6 text-[11px] text-ink-500 sm:px-6 lg:px-8">
      <div class="mx-auto flex max-w-[1600px] flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p>{t(data.locale, 'footer.note')}</p>
        <div class="flex items-center gap-2">
          <Icon name="database" size={12} />
          <span>{t(data.locale, 'footer.built')}</span>
        </div>
      </div>
    </footer>
  </div>
</div>
