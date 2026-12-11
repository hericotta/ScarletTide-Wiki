<script lang="ts">
  import { tick } from 'svelte';
  import { page } from '$app/state';
  import { t, type Locale } from '#lib/i18n';
  import type { LanguageOption } from '#lib/languages';
  import Icon from './Icon.svelte';

  let { locale, languages }: { locale: Locale; languages: LanguageOption[] } = $props();

  let open = $state(false);
  let loading = $state(false);
  let error: string | null = null;
  let root: HTMLDivElement | undefined = $state();
  let trigger: HTMLButtonElement | undefined = $state();

  let current = $derived(languages.find((item) => item.code === locale) ?? languages[0]);
  let currentUrl = $derived(`${page.url.pathname}${page.url.search}`);
  let configured = $derived(languages.filter((item) => item.kind === 'target').length);
  let ready = $derived(languages.filter((item) => item.kind === 'target' && item.selectable).length);

  /** Convert a 2-letter region code to a Unicode regional indicator emoji flag. */
  function flagEmoji(short: string | undefined): string {
    if (!short || short.length < 2) return '🏳';
    const base = 0x1f1e6;
    const a = short.charCodeAt(0) - 65;
    const b = short.charCodeAt(1) - 65;
    if (a < 0 || a > 25 || b < 0 || b > 25) return '🏳';
    return String.fromCodePoint(base + a, base + b);
  }

  function progressBarHtml(progress: number | null): string {
    if (progress === null) return '<span class="text-ink-500">—</span>';
    const pct = Math.min(100, Math.max(0, progress));
    const filled = Math.round(pct / 100 * 16);
    const empty = 16 - filled;
    const bar = '█'.repeat(filled) + '░'.repeat(empty);
    const colorClass = pct >= 100 ? 'text-ember-400' : pct >= 80 ? 'text-jade-400' : pct >= 50 ? 'text-amber-400' : pct >= 1 ? 'text-rose-400' : 'text-ink-500';
    return `<span class="font-mono text-[10px] ${colorClass}">${bar}</span> <span class="text-[10px] text-ink-500">${pct.toFixed(1)}%</span>`;
  }

  function hrefFor(option: LanguageOption): string {
    return `/api/locale/${encodeURIComponent(option.code)}?redirect=${encodeURIComponent(currentUrl)}`;
  }

  function selectableOptionLinks(): HTMLAnchorElement[] {
    if (!root) return [];
    return Array.from(root.querySelectorAll<HTMLAnchorElement>('[role="listbox"] a[role="option"]'));
  }

  function moveOptionFocus(delta: 1 | -1) {
    const links = selectableOptionLinks();
    if (links.length === 0) return;
    const index = links.indexOf(document.activeElement as HTMLAnchorElement);
    const next =
      index === -1
        ? delta === 1
          ? 0
          : links.length - 1
        : Math.min(links.length - 1, Math.max(0, index + delta));
    links[next].focus();
  }

  function onListboxKeydown(event: KeyboardEvent) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    moveOptionFocus(event.key === 'ArrowDown' ? 1 : -1);
  }

  async function onTriggerKeydown(event: KeyboardEvent) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const wasOpen = open;
    open = true;
    if (!wasOpen) await tick();
    const links = selectableOptionLinks();
    if (links.length === 0) return;
    (event.key === 'ArrowDown' ? links[0] : links[links.length - 1]).focus();
  }

  function onRootFocusout(event: FocusEvent) {
    const next = event.relatedTarget as Node | null;
    if (open && next && root && !root.contains(next)) open = false;
  }

  $effect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (root && target && !root.contains(target)) open = false;
    };
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      open = false;
      trigger?.focus();
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeydown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeydown);
    };
  });
</script>

<div class="relative" bind:this={root} onfocusout={onRootFocusout}>
  <button
    bind:this={trigger}
    type="button"
    class="flex h-8 items-center gap-1.5 rounded-md border border-ink-700 bg-ink-900 px-2 text-[11px] font-medium text-ink-200 transition hover:border-ink-600 hover:text-ink-100"
    aria-haspopup="listbox"
    aria-expanded={open}
    aria-label={t(locale, 'language.select')}
    onclick={() => (open = !open)}
    onkeydown={onTriggerKeydown}
  >
    <Icon name="globe" size={13} />
    <span class="hidden max-w-28 truncate sm:inline">{current?.label ?? locale}</span>
    <span class="sm:hidden">{current?.short ?? locale.toUpperCase()}</span>
    <span class="text-ink-500">{current?.code ?? locale}</span>
    <Icon name="chevron-down" size={12} className={open ? 'rotate-180 transition' : 'transition'} />
  </button>

  {#if open}
    <div
      class="absolute right-0 top-full z-40 mt-1 max-h-[min(70vh,26rem)] w-64 max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain rounded-md border border-ink-700 bg-ink-900 py-1 shadow-(--shadow-nav)"
      role="listbox"
      tabindex="-1"
      aria-label={t(locale, 'language.select')}
      onkeydown={onListboxKeydown}
    >
      <div class="flex items-center justify-between gap-2 border-b border-ink-800 px-3 py-2 text-[10px] uppercase tracking-wider text-ink-500">
        <span>{t(locale, 'common.language')}</span>
        <span class="normal-case tracking-normal">{configured} {t(locale, 'language.configured')} · {ready} {t(locale, 'language.ready')}</span>
      </div>
      {#each languages as option (option.code + option.kind)}
        {@const isCurrent = option.code === locale}
        {#if option.selectable}
          <a
            href={hrefFor(option)}
            role="option"
            aria-selected={isCurrent}
            class="flex items-center gap-2 px-3 py-2 text-[12px] transition {isCurrent
              ? 'bg-ember-500/10 text-ember-200'
              : 'text-ink-300 hover:bg-ink-800 hover:text-ink-100'}"
            onclick={() => (open = false)}
          >
            <span class="flex h-5 w-8 shrink-0 items-center justify-center rounded border border-ink-700 bg-ink-950 text-[9px] font-semibold tracking-wide text-ink-400">
              {option.short}
            </span>
            <span class="min-w-0 flex-1">
              <span class="block truncate">{flagEmoji(option.short)} {option.label}</span>
              <span class="block truncate text-[10px] text-ink-500">
                {option.code}{option.kind === 'source' ? ` · ${t(locale, 'language.original')}` : ''}{option.kind === 'target' && option.partial ? ` · ${option.coveragePercent ?? 0}% · ${t(locale, 'language.updating')}` : ''}
              </span>
            </span>
            <div class="shrink-0 w-[110px] text-left">
              <div class="flex items-center gap-1 text-[9px] leading-tight">
                <span class="text-ink-400">{t(locale, 'common.translated')}</span>
                <span class="text-ink-200">{option.translationProgress ?? 0}%</span>
              </div>
              <div class="h-[8px] w-full rounded overflow-hidden border border-ink-700 bg-ink-950 mt-0.5">
                <div
                  class="h-full bg-ember-500 transition-all duration-300"
                  style:width={Math.min(100, Math.max(0, option.translationProgress ?? 0)) + '%'}
                ></div>
              </div>
              {#if option.approvalProgress !== null && option.approvalProgress !== undefined}
                <div class="flex items-center gap-1 text-[9px] leading-tight mt-0.5">
                  <span class="text-ink-400">{t(locale, 'common.verified')}</span>
                  <span class="text-ink-200">{option.approvalProgress}%</span>
                </div>
              {/if}
              {#if option.websiteSyncProgress !== null}
                <div class="flex items-center gap-1 text-[9px] leading-tight mt-0.5">
                  <span class="text-ink-400">{t(locale, 'common.fallback')} sync</span>
                  <span class="text-ink-200">{option.websiteSyncProgress}%</span>
                </div>
              {/if}
              <span class="block text-[9px] text-ink-500 mt-0.5 uppercase tracking-wider">{option.statusBand}</span>
            </div>
            {#if isCurrent}
              <Icon name="check" size={14} className="shrink-0 text-ember-300" />
            {/if}
          </a>
        {:else}
          <div
            role="option"
            aria-selected="false"
            aria-disabled="true"
            class="flex items-center gap-2 px-3 py-2 text-[12px] text-ink-500 opacity-70"
          >
            <span class="flex h-5 w-8 shrink-0 items-center justify-center rounded border border-dashed border-ink-700 bg-ink-950 text-[9px] font-semibold tracking-wide">
              {option.short}
            </span>
            <span class="min-w-0 flex-1">
              <span class="block truncate">{flagEmoji(option.short)} {option.label}</span>
              <span class="block truncate text-[10px]">
                {option.code} · {t(locale, 'language.notReady')}
              </span>
            </span>
            <div class="shrink-0 w-[110px] text-left">
              <div class="flex items-center gap-1 text-[9px] leading-tight">
                <span class="text-ink-400">{t(locale, 'common.translated')}</span>
                <span class="text-ink-500">0%</span>
              </div>
              <div class="h-[8px] w-full rounded overflow-hidden border border-ink-700 bg-ink-950 mt-0.5">
                <div class="h-full bg-ink-700" style:width="0%"></div>
              </div>
              <span class="block text-[9px] text-ink-500 mt-0.5 uppercase tracking-wider">{option.statusBand}</span>
            </div>
          </div>
        {/if}
      {/each}
    </div>
  {/if}
</div>
