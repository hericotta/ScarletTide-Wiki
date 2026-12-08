<script lang="ts">
  type StatItem = {
    label: string;
    value: string | number | null | undefined;
    tone?: 'default' | 'accent' | 'muted';
  };

  let {
    items = [],
    className = ''
  }: {
    items?: StatItem[];
    className?: string;
  } = $props();

  function toneClass(tone: StatItem['tone']): string {
    if (tone === 'accent') return 'text-ember-300';
    if (tone === 'muted') return 'text-ink-400';
    return 'text-ink-100';
  }
</script>

{#if items.length}
  <dl class="divide-y divide-ink-800/80 overflow-hidden rounded-lg border border-ink-700/70 bg-ink-900/40 {className}">
    {#each items as item}
      <div class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2 text-[11px]">
        <dt class="min-w-0 text-ink-400">{item.label}</dt>
        <dd class="min-w-0 break-words text-right font-semibold tabular-nums {toneClass(item.tone)}">
          {item.value ?? '—'}
        </dd>
      </div>
    {/each}
  </dl>
{/if}
