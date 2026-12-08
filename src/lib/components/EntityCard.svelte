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
    meta = [],
    compact = false,
    imageFit = 'cover',
    imagePosition = 'center',
    mediaAspect = 'square'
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
    compact?: boolean;
    imageFit?: 'cover' | 'contain';
    imagePosition?: 'center' | 'top' | 'bottom';
    mediaAspect?: 'square' | 'portrait' | 'landscape' | 'wide';
  } = $props();

  let aspectClass = $derived(
    mediaAspect === 'portrait'
      ? 'aspect-[3/4]'
      : mediaAspect === 'landscape'
        ? 'aspect-[4/3]'
        : mediaAspect === 'wide'
          ? 'aspect-video'
          : 'aspect-square'
  );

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
  class="zr-card group flex min-w-0 flex-col focus-visible:border-ember-400"
>
  <div class="zr-card-media relative {aspectClass} overflow-hidden border-b border-ink-800/80 bg-ink-950/75">
    {#if showImage}
      <img
        src={resolvedImage ?? ''}
        alt={imageAlt || title}
        loading="lazy"
        decoding="async"
        class="h-full w-full {imageFit === 'contain' ? 'object-contain p-2' : 'object-cover'} {imagePosition === 'top'
          ? 'object-top'
          : imagePosition === 'bottom'
            ? 'object-bottom'
            : 'object-center'}"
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

  <div class="flex min-h-0 flex-1 flex-col {compact ? 'p-1.5' : 'p-3'}">
    <h3 class="zr-card-title truncate font-semibold {compact ? 'text-[11px] leading-tight' : 'text-[13px]'}">{title}</h3>
    {#if subtitle}
      <p class="mt-0.5 truncate text-ink-500 {compact ? 'text-[9px]' : 'text-[10px]'}">{subtitle}</p>
    {/if}
    {#if summary}
      <p class="text-ink-400 {compact ? 'mt-0.5 line-clamp-1 text-[9px] leading-3' : 'mt-1.5 line-clamp-2 text-[11px] leading-4'}">{summary}</p>
    {/if}
    {#if meta.length}
      <div class="mt-auto flex flex-wrap gap-1 {compact ? 'pt-1' : 'pt-2.5'}">
        {#each meta as item}
          <span class="chip {toneClass(item.tone)} px-1.5 py-0 text-[9px]">{item.label}</span>
        {/each}
      </div>
    {/if}
  </div>
</a>
