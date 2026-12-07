<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    eyebrow = '',
    title,
    description = '',
    count = null,
    countLabel = '',
    children
  }: {
    eyebrow?: string;
    title: string;
    description?: string;
    count?: number | string | null;
    countLabel?: string;
    children?: Snippet;
  } = $props();
</script>

<div class="zr-enter mb-5 flex flex-col gap-3 border-b border-ink-800/80 pb-4 sm:flex-row sm:items-end sm:justify-between">
  <div class="min-w-0">
    {#if eyebrow}<p class="kicker mb-1">{eyebrow}</p>{/if}
    <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h1 class="break-words font-display text-[clamp(1.5rem,2.8vw,2rem)] leading-[1.1] tracking-tight text-ink-100">{title}</h1>
      {#if count !== null && count !== undefined}
        <span class="text-xs text-ink-400">{count} {countLabel}</span>
      {/if}
    </div>
    {#if description}<p class="mt-1 max-w-3xl text-[13px] leading-5 text-ink-400">{description}</p>{/if}
  </div>
  {#if children}
    <div class="flex shrink-0 flex-wrap items-center gap-2">{@render children()}</div>
  {/if}
</div>
