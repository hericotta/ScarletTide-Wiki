<script lang="ts">
  import { page } from '$app/state';
  import { t, type Locale } from '#lib/i18n';
  import type { LanguageOption } from '#lib/languages';
  import Icon from './Icon.svelte';

  let { locale, languages }: { locale: Locale; languages: LanguageOption[] } = $props();

  let open = $state(false);
  let root: HTMLDivElement | undefined = $state();

  let current = $derived(languages.find((item) => item.code === locale) ?? languages[0]);
  let currentUrl = $derived(`${page.url.pathname}${page.url.search}`);
  let configured = $derived(languages.filter((item) => item.kind === 'target').length);
  let ready = $derived(languages.filter((item) => item.kind === 'target' && item.selectable).length);

  function hrefFor(option: LanguageOption): string {
    return `/api/locale/${encodeURIComponent(option.code)}?redirect=${encodeURIComponent(currentUrl)}`;
  }

  $effect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (root && target && !root.contains(target)) open = false;
    };
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') open = false;
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeydown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeydown);
    };
  });
</script>

<div class="relative" bind:this={root}>
  <button
    type="button"
    class="flex h-8 items-center gap-1.5 rounded-md border border-ink-700 bg-ink-900 px-2 text-[11px] font-medium text-ink-200 transition hover:border-ink-600 hover:text-ink-100"
    aria-haspopup="listbox"
    aria-expanded={open}
    aria-label={t(locale, 'language.select')}
    onclick={() => (open = !open)}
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
      aria-label={t(locale, 'language.select')}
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
              <span class="block truncate">{option.label}</span>
              <span class="block truncate text-[10px] text-ink-500">
                {option.code}{option.kind === 'source' ? ` · ${t(locale, 'language.original')}` : ''}
              </span>
            </span>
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
              <span class="block truncate">{option.label}</span>
              <span class="block truncate text-[10px]">
                {option.code} · {t(locale, 'language.notReady')}
              </span>
            </span>
          </div>
        {/if}
      {/each}
    </div>
  {/if}
</div>
