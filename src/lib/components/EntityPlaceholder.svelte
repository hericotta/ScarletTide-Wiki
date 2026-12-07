<script lang="ts">
  import Icon from './Icon.svelte';
  import { placeholderFor, type EntityCategory } from '#lib/entity-display';

  let {
    category = 'item',
    label = '',
    compact = false,
    className = ''
  }: {
    category?: EntityCategory;
    label?: string;
    compact?: boolean;
    className?: string;
  } = $props();

  let config = $derived(placeholderFor(category));
  let accessibleLabel = $derived(label || config.label);
</script>

<div
  class="relative flex aspect-square items-center justify-center overflow-hidden rounded-lg border border-ink-700/80 bg-ink-950 {className}"
  role="img"
  aria-label={accessibleLabel}
>
  <div class="absolute inset-0 bg-gradient-to-br {config.glow} via-ink-900/70 to-ink-950"></div>
  <div class="absolute inset-3 rounded-md border border-white/5"></div>
  <div class="relative flex min-w-0 flex-col items-center justify-center gap-2 p-3 text-center">
    <span class="grid {compact ? 'h-8 w-8' : 'h-11 w-11'} place-items-center rounded-lg border {config.accent}">
      <Icon name={config.icon} size={compact ? 15 : 20} />
    </span>
    {#if !compact && label}
      <span class="line-clamp-1 max-w-[90%] text-[9px] font-semibold uppercase tracking-[0.18em] text-ink-500">
        {label}
      </span>
    {/if}
  </div>
  <span class="absolute inset-x-4 bottom-3 h-px bg-gradient-to-r from-transparent via-ink-600/80 to-transparent"></span>
</div>
