<script lang="ts">
  import { formatNumber } from '#lib/format';

  let {
    value,
    skip = [],
    nonzeroOnly = true,
    columns = 3
  }: {
    value: Record<string, unknown> | null | undefined;
    skip?: string[];
    nonzeroOnly?: boolean;
    columns?: number;
  } = $props();

  const skipSet = $derived(new Set(['ID', 'Level', 'HeroID', 'SubCardID', 'Comment', 'BreakLevel', ...skip]));

  function label(field: string): string {
    return field
      .replace(/^AttrType/, '')
      .replace(/^Base/, 'Base ')
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/\bMil\b/g, '‰')
      .trim();
  }

  let entries = $derived(
    Object.entries(value ?? {})
      .filter(([field, item]) => !skipSet.has(field) && (typeof item === 'number' || typeof item === 'boolean'))
      .filter(([, item]) => !nonzeroOnly || item !== 0)
  );
</script>

{#if entries.length}
  <div class="grid gap-1.5" style={`grid-template-columns: repeat(auto-fit, minmax(min(${columns <= 2 ? '180px' : '150px'}, 100%), 1fr))`}>
    {#each entries as [field, item]}
      <div class="rounded border border-ink-800/80 bg-ink-900/50 px-2 py-1">
        <p class="truncate text-[9px] uppercase tracking-wide text-ink-500" title={field}>{label(field)}</p>
        <p class="font-mono text-[11px] text-ink-200">{typeof item === 'number' ? formatNumber(item) : String(item)}</p>
      </div>
    {/each}
  </div>
{:else}
  <p class="text-[11px] text-ink-600">—</p>
{/if}
