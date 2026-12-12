<script lang="ts">
  import { rarityLabel } from '#lib/format';

  let {
    levels,
    className = ''
  }: { levels: Array<number | string | null | undefined>; className?: string } = $props();

  // Distinct, sorted rarity levels rendered as repeated star glyphs.
  let unique = $derived(
    [...new Set((levels ?? []).filter((value) => value !== null && value !== undefined && value !== '').map(Number))]
      .filter((value) => Number.isFinite(value))
      .sort((a, b) => a - b)
  );
</script>

{#if unique.length}
  <span
    class="inline-flex flex-wrap items-center gap-x-1 text-[10px] leading-4 text-gold-300 {className}"
    title={unique.join(', ')}
    data-rarity-stars={unique.join(',')}
  >
    {#each unique as level, index (level)}
      {#if index > 0}<span class="text-ink-600" aria-hidden="true">·</span>{/if}
      <span>{rarityLabel(level)}</span>
    {/each}
  </span>
{/if}
