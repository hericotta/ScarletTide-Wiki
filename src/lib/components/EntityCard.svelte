<script lang="ts">
  import EntityPlaceholder from './EntityPlaceholder.svelte';
  import type { EntityCategory } from '#lib/entity-display';
  import { resolveAssetUrl } from '#lib/assets';

  type MetaItem = { label: string; tone?: 'default' | 'ember' | 'gold' | 'jade' | 'missing' };

  let {
    href,
    title,
    subtitle = '',
    summary = '',
    imageSrc = null,
    imageAlt = '',
    category = 'item',
    badge = '',
    meta = []
  }: {
    href: string;
    title: string;
    subtitle?: string;
    summary?: string;
    imageSrc?: string | null;
    imageAlt?: string;
    category?: EntityCategory;
    badge?: string;
    meta?: MetaItem[];
  } = $props();

  let broken = $state(false);
  let resolvedImage = $derived(
    imageSrc && !broken
      ? resolveAssetUrl({
          category,
          filename: imageSrc.split('/').at(-1) ?? null,
          localUrl: imageSrc
        }).url
      : null
  );
  let showImage = $derived(Boolean(resolvedImage));

  function toneClass(tone: MetaItem['tone']): string {
    if (tone === 'ember') return 'chip-ember';
    if (tone === 'gold') return 'chip-gold';
    if (tone === 'jade') return 'chip-jade';
    if (tone === 'missing') return 'chip-missing';
    return '';
  }
</script>

<a
  {href}
  class="group flex min-w-0 flex-col overflow-hidden rounded-xl border border-ink-700/80 bg-ink-900/60 transition hover:-translate-y-0.5 hover:border-ink-500 hover:bg-ink-850 focus-visible:border-ember-400"
>
  <div class="relative aspect-square overflow-hidden border-b border-ink-800/80 bg-ink-950/75">
    {#if showImage}
      <img
        src={resolvedImage ?? ''}
        alt={imageAlt || title}
        loading="lazy"
        decoding="async"
        class="h-full w-full object-contain object-center p-2 transition duration-300 group-hover:scale-[1.03]"
        onerror={() => (broken = true)}
      />
    {:else}
      <EntityPlaceholder {category} label={title} className="h-full w-full rounded-none border-0" />
    {/if}
    {#if badge}
      <span class="absolute left-2 top-2 chip chip-gold border-ink-950/70 bg-ink-950/85 px-1.5 py-0 text-[9px]">
        {badge}
      </span>
    {/if}
  </div>

  <div class="flex min-h-0 flex-1 flex-col p-3">
    <h3 class="truncate text-[13px] font-semibold text-ink-100 group-hover:text-ember-200">{title}</h3>
    {#if subtitle}
      <p class="mt-0.5 truncate text-[10px] text-ink-500">{subtitle}</p>
    {/if}
    {#if summary}
      <p class="mt-1.5 line-clamp-2 text-[11px] leading-4 text-ink-400">{summary}</p>
    {/if}
    {#if meta.length}
      <div class="mt-auto flex flex-wrap gap-1 pt-2.5">
        {#each meta as item}
          <span class="chip {toneClass(item.tone)} px-1.5 py-0 text-[9px]">{item.label}</span>
        {/each}
      </div>
    {/if}
  </div>
</a>
