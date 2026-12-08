<script lang="ts">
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
  class="relative aspect-square overflow-hidden rounded-lg border border-ink-700/80 bg-ink-950 {compact ? 'p-1' : 'p-2'} {className}"
  role="img"
  aria-label={accessibleLabel}
>
  <img
    src={config.placeholderPath}
    alt=""
    loading="lazy"
    decoding="async"
    class="h-full w-full object-contain"
  />
</div>
