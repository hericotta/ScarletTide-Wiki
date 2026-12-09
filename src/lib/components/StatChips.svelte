<script lang="ts">
  import type { Locale } from '#lib/i18n';
  import { formatAttributeField, formatAttributeType } from '#lib/attribute-registry';

  let {
    value,
    locale,
    skip = [],
    nonzeroOnly = true,
    columns = 3
  }: {
    value: Record<string, unknown> | null | undefined;
    locale: Locale;
    skip?: string[];
    nonzeroOnly?: boolean;
    columns?: number;
  } = $props();

  const skipSet = $derived(new Set(['ID', 'Level', 'HeroID', 'SubCardID', 'Comment', 'BreakLevel', ...skip]));

  function formatEntry(field: string, item: unknown): { label: string; value: string } {
    const typeMatch = field.match(/^attrType:(\d+)$/) ?? field.match(/^Attr (\d+)$/);
    if (typeMatch) return formatAttributeType(Number(typeMatch[1]), item, locale);
    return formatAttributeField(field, item, locale);
  }

  let entries = $derived(
    Object.entries(value ?? {})
      .filter(([field, item]) => !skipSet.has(field) && (typeof item === 'number' || typeof item === 'boolean'))
      .filter(([, item]) => !nonzeroOnly || item !== 0)
      .map(([field, item]) => ({ field, ...formatEntry(field, item) }))
  );
</script>

{#if entries.length}
  <div class="grid gap-1.5" style={`grid-template-columns: repeat(auto-fit, minmax(min(${columns <= 2 ? '180px' : '150px'}, 100%), 1fr))`}>
    {#each entries as entry (entry.field)}
      <div class="rounded border border-ink-800/80 bg-ink-900/50 px-2 py-1">
        <p class="truncate text-[9px] uppercase tracking-wide text-ink-500">{entry.label}</p>
        <p class="font-mono text-[11px] text-ink-200">{entry.value}</p>
      </div>
    {/each}
  </div>
{:else}
  <p class="text-[11px] text-ink-600">—</p>
{/if}
