<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { goto } from '$app/navigation';
  import { t, type Locale } from '#lib/i18n';
  import { typeLabel, typeTone } from '#lib/format';
  import { localizeEnumTokens, localizeSearchSubtitle } from '#lib/enum-display';
  import Icon from './Icon.svelte';

  type SearchItem = {
    type: string;
    title: string;
    titleVi: string;
    titleEn: string;
    subtitle: string;
    text: string;
    path: string;
  };
  type SearchGroup = { type: string; total: number; items: SearchItem[] };
  type Status = 'idle' | 'loading' | 'ready' | 'error';

  let { locale }: { locale: Locale } = $props();

  let open = $state(false);
  let query = $state('');
  let groups = $state<SearchGroup[]>([]);
  let total = $state(0);
  let status = $state<Status>('idle');
  let dialogEl = $state<HTMLDialogElement | null>(null);
  let inputEl = $state<HTMLInputElement | null>(null);
  let triggerEl = $state<HTMLAnchorElement | null>(null);
  let lastFocused: HTMLElement | null = null;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let controller: AbortController | null = null;

  let resultCountLabel = $derived(`${total} ${t(locale, 'search.results')}`);
  let hasQuery = $derived(query.trim().length > 0);

  const iconForType: Record<string, string> = {
    character: 'users',
    equipment: 'settings',
    enemy: 'skull',
    skill: 'sparkles',
    item: 'package',
    'source-item': 'package',
    tidemark: 'layers',
    recipe: 'flask',
    story: 'scroll',
    buff: 'activity',
    drop: 'gift'
  };

  function isEditable(target: EventTarget | null): boolean {
    const element = target as HTMLElement | null;
    if (!element) return false;
    return /^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName) || element.isContentEditable;
  }

  function onGlobalKeydown(event: KeyboardEvent) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (open) closeSearch();
      else void openSearch();
      return;
    }
    if (event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey && !isEditable(event.target)) {
      event.preventDefault();
      void openSearch();
    }
  }

  onMount(() => {
    window.addEventListener('keydown', onGlobalKeydown);
    return () => {
      window.removeEventListener('keydown', onGlobalKeydown);
      if (debounceTimer) clearTimeout(debounceTimer);
      controller?.abort();
    };
  });

  async function openSearch() {
    if (open) return;
    lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    open = true;
    await tick();
    dialogEl?.showModal();
    inputEl?.focus();
  }

  function closeSearch() {
    if (!open) return;
    dialogEl?.close();
  }

  function handleClose() {
    open = false;
    query = '';
    groups = [];
    total = 0;
    status = 'idle';
    controller?.abort();
    controller = null;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = null;
    lastFocused?.focus();
  }

  function onDialogClick(event: MouseEvent) {
    if (event.target === dialogEl) closeSearch();
  }

  function localizedTitle(item: SearchItem): string {
    if (locale === 'vi') return item.titleVi || item.title || item.titleEn;
    if (locale === 'en') return item.titleEn || item.titleVi || item.title;
    return item.title || item.titleVi || item.titleEn;
  }

  function scheduleSearch() {
    if (debounceTimer) clearTimeout(debounceTimer);
    controller?.abort();
    controller = null;
    const q = query.trim();
    if (!q) {
      groups = [];
      total = 0;
      status = 'idle';
      return;
    }
    status = 'loading';
    groups = [];
    total = 0;
    debounceTimer = setTimeout(() => void fetchResults(q), 250);
  }

  async function fetchResults(q: string) {
    const current = new AbortController();
    controller = current;
    try {
      const response = await fetch(`/api/search?q=${encodeURIComponent(q)}`, {
        signal: current.signal,
        headers: { accept: 'application/json' }
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      if (controller !== current) return;
      groups = Array.isArray(payload.groups) ? payload.groups : [];
      total = Number(payload.total) || 0;
      status = 'ready';
    } catch {
      if (current.signal.aborted) return;
      groups = [];
      total = 0;
      status = 'error';
    } finally {
      if (controller === current) controller = null;
    }
  }

  function clearQuery() {
    query = '';
    scheduleSearch();
    inputEl?.focus();
  }

  function retry() {
    if (!hasQuery) return;
    status = 'loading';
    void fetchResults(query.trim());
  }

  function onInputKeydown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      resultsEl?.querySelector<HTMLAnchorElement>('a[data-search-result]')?.focus();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (hasQuery) {
        closeSearch();
        void goto(`/search?q=${encodeURIComponent(query.trim())}`);
      }
    }
  }

  let resultsEl = $state<HTMLElement | null>(null);

  function onResultKeydown(event: KeyboardEvent, current: HTMLAnchorElement) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Home' && event.key !== 'End') return;
    const links = [...(resultsEl?.querySelectorAll<HTMLAnchorElement>('a[data-search-result]') ?? [])];
    const index = links.indexOf(current);
    if (index === -1) return;
    event.preventDefault();
    let next = index;
    if (event.key === 'ArrowDown') next = Math.min(links.length - 1, index + 1);
    else if (event.key === 'ArrowUp') next = index - 1;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = links.length - 1;
    if (next < 0) inputEl?.focus();
    else links[next]?.focus();
  }

  function onResultClick() {
    closeSearch();
  }
</script>

<a
  bind:this={triggerEl}
  href="/search"
  data-global-search-trigger
  aria-haspopup="dialog"
  aria-expanded={open}
  aria-label={t(locale, 'search.open')}
  onclick={(event) => {
    event.preventDefault();
    void openSearch();
  }}
  class="group flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md border border-ink-600 bg-ink-950/70 px-3 text-left transition hover:border-ink-500 hover:bg-ink-900 focus-visible:border-ember-400 sm:max-w-xl"
>
  <Icon name="search" size={16} className="shrink-0 text-ink-500 group-hover:text-ink-300" />
  <span class="hidden min-w-0 flex-1 truncate text-[12px] text-ink-500 sm:block">{t(locale, 'search.placeholder')}</span>
  <kbd class="ml-auto hidden shrink-0 rounded border border-ink-600 bg-ink-800 px-1.5 py-0.5 text-[10px] text-ink-400 sm:block">Ctrl K</kbd>
</a>

<dialog
  bind:this={dialogEl}
  data-global-search-dialog
  onclose={handleClose}
  onclick={onDialogClick}
  aria-label={t(locale, 'search.title')}
  class="m-auto w-[min(92vw,760px)] max-h-[82dvh] overflow-hidden rounded-xl border border-ink-700/80 bg-ink-900 p-0 text-ink-100 shadow-(--shadow-panel)"
>
  <div class="flex max-h-[82dvh] min-h-0 flex-col">
    <div class="flex items-center gap-2 border-b border-ink-800/80 p-3">
      <Icon name="search" size={17} className="shrink-0 text-ink-500" />
      <label class="sr-only" for="global-search-input">{t(locale, 'search.title')}</label>
      <input
        bind:this={inputEl}
        id="global-search-input"
        class="h-9 min-w-0 flex-1 border-0 bg-transparent text-[14px] text-ink-100 placeholder:text-ink-500 focus:outline-none"
        type="search"
        value={query}
        placeholder={t(locale, 'search.placeholder')}
        autocomplete="off"
        spellcheck="false"
        aria-controls="global-search-results"
        aria-describedby="global-search-status"
        oninput={(event) => {
          query = (event.currentTarget as HTMLInputElement).value;
          scheduleSearch();
        }}
        onkeydown={onInputKeydown}
      />
      {#if hasQuery}
        <button
          type="button"
          class="rounded p-1 text-ink-500 transition hover:bg-ink-800 hover:text-ink-200"
          aria-label={t(locale, 'search.clear')}
          onclick={clearQuery}
        >
          <Icon name="x" size={14} />
        </button>
      {/if}
      <button
        type="button"
        class="hidden rounded p-1 text-ink-500 transition hover:bg-ink-800 hover:text-ink-200 sm:block"
        aria-label={t(locale, 'search.close')}
        onclick={closeSearch}
      >
        <kbd class="rounded border border-ink-600 bg-ink-800 px-1.5 py-0.5 text-[10px] text-ink-400">Esc</kbd>
      </button>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto p-2" bind:this={resultsEl} id="global-search-results">
      <p id="global-search-status" class="sr-only" role="status" aria-live="polite">
        {status === 'loading' ? t(locale, 'search.loading') : status === 'error' ? t(locale, 'search.error') : status === 'ready' ? resultCountLabel : ''}
      </p>

      {#if status === 'loading'}
        <div class="flex items-center gap-2 px-3 py-6 text-[12px] text-ink-400">
          <span class="h-3 w-3 animate-spin rounded-full border-2 border-ink-600 border-t-ember-300"></span>
          {t(locale, 'search.loading')}
        </div>
      {:else if status === 'error'}
        <div class="m-2 rounded-lg border border-ember-500/40 bg-ember-500/10 p-4 text-[12px] text-ember-300">
          <p>{t(locale, 'search.error')}</p>
          <button type="button" class="btn btn-ghost mt-3 h-8 text-[11px]" onclick={retry}>{t(locale, 'search.retry')}</button>
        </div>
      {:else if !hasQuery}
        <div class="px-3 py-6 text-center text-[12px] text-ink-500">
          <Icon name="search" size={22} className="mx-auto mb-2 text-ink-600" />
          <p>{t(locale, 'search.noQuery')}</p>
          <p class="mt-1 text-[11px] text-ink-600">{t(locale, 'search.try')}</p>
        </div>
      {:else if status === 'ready' && !groups.length}
        <div class="px-3 py-6 text-center text-[12px] text-ink-500">
          <p class="text-ink-300">{t(locale, 'search.noResults')}</p>
          <p class="mt-1 text-[11px] text-ink-600">{t(locale, 'search.try')}</p>
        </div>
      {:else if status === 'ready'}
        {#each groups as group (group.type)}
          <section class="mb-2" aria-labelledby={`search-group-${group.type}`}>
            <div class="flex items-center justify-between px-2 py-1.5">
              <h2 id={`search-group-${group.type}`} class="text-[10px] font-semibold uppercase tracking-wider text-ink-500">
                {typeLabel(locale, group.type)}
              </h2>
              <span class="text-[10px] text-ink-600">{group.total}</span>
            </div>
            <ul class="space-y-1">
              {#each group.items as item, index (item.path)}
                <li>
                  <a
                    data-search-result
                    data-result-index={index}
                    href={item.path}
                    onclick={onResultClick}
                    onkeydown={(event) => onResultKeydown(event, event.currentTarget)}
                    class="flex min-w-0 items-center gap-3 rounded-md border border-transparent px-2 py-2 transition hover:border-ink-600 hover:bg-ink-800/70 focus-visible:border-ember-400 focus-visible:bg-ink-800/70 focus-visible:outline-none"
                  >
                    <span class="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-ink-600 bg-ink-800 text-ink-300">
                      <Icon name={iconForType[group.type] ?? 'database'} size={15} />
                    </span>
                    <span class="min-w-0 flex-1">
                      <span class="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span class="truncate text-[13px] font-medium text-ink-100">{localizedTitle(item)}</span>
                        <span class="chip {typeTone(group.type)} px-1.5 py-0 text-[9px]">{typeLabel(locale, group.type)}</span>
                      </span>
                      {#if item.subtitle}
                        <span class="mt-0.5 block truncate text-[10px] text-ink-500">{localizeSearchSubtitle(locale, item.subtitle)}</span>
                      {/if}
                      {#if item.text}
                        <span class="mt-0.5 line-clamp-1 block text-[10px] leading-4 text-ink-500">{localizeEnumTokens(locale, item.text)}</span>
                      {/if}
                    </span>
                    <Icon name="arrow-right" size={12} className="shrink-0 text-ink-600" />
                  </a>
                </li>
              {/each}
            </ul>
          </section>
        {/each}
      {/if}
    </div>

    <div class="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-ink-800/80 px-3 py-2 text-[10px] text-ink-500">
      <span><kbd class="font-mono text-ink-400">↑↓</kbd> {t(locale, 'search.navigateHint')}</span>
      <span><kbd class="font-mono text-ink-400">Enter</kbd> {t(locale, 'search.openHint')}</span>
      <span><kbd class="font-mono text-ink-400">Esc</kbd> {t(locale, 'search.closeHint')}</span>
      {#if hasQuery}
        <a href={`/search?q=${encodeURIComponent(query.trim())}`} onclick={onResultClick} class="link ml-auto text-[10px]">{t(locale, 'search.viewAll')} →</a>
      {/if}
    </div>
  </div>
</dialog>

<style>
  dialog::backdrop {
    background: rgb(13 15 20 / 0.82);
    backdrop-filter: blur(4px);
  }

  @media (prefers-reduced-motion: reduce) {
    dialog,
    dialog::backdrop {
      transition: none;
    }
  }
</style>
