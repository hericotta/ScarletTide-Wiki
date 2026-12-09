<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display } from '#lib/format';
  import RangeControl from './RangeControl.svelte';
  import StatChips from './StatChips.svelte';

  let { talent, locale }: { talent: any; locale: Locale } = $props();
  let maxLevel = $derived(Math.max(1, talent.levels.length));
  let level = $state(1);
  let selected = $derived(talent.levels.find((row: any) => row.level === level) ?? talent.levels[0] ?? null);
  let name = $derived(display(talent.name, locale));
  let description = $derived(display(talent.description, locale));
</script>

<div class="rounded-lg border border-ink-700/70 bg-ink-900/40 p-3">
  <div class="flex flex-wrap items-center gap-2">
    {#if name.text}<p class="text-[12px] font-medium text-ink-100">{name.text}</p>{/if}
    {#if name.fallback}<span class="text-[9px] text-ink-500">ZH</span>{/if}
    <span class="ml-auto text-[10px] text-ink-500">{talent.levels.length} {t(locale, 'common.levels')}</span>
  </div>
  {#if description.text}<p class="mt-1 text-[11px] leading-5 text-ink-400">{description.text}</p>{/if}
  {#if talent.levels.length}
    <div class="mt-2 grid gap-2 sm:grid-cols-[220px_minmax(0,1fr)]">
      <RangeControl id={`talent-${talent.id}`} label={t(locale, 'tidemarks.talentLevel')} min={1} max={maxLevel} bind:value={level} />
      <div>
        {#if selected}
          <StatChips value={selected.attrs?.reduce((acc: Record<string, unknown>, attr: any) => ({ ...acc, [`attrType:${attr.Type}`]: attr.Val }), {}) ?? {}} {locale} columns={2} />
        {:else}
          <p class="text-[11px] text-ink-600">—</p>
        {/if}
      </div>
    </div>
  {:else}
    <p class="mt-2 text-[11px] text-ink-600">—</p>
  {/if}
</div>
