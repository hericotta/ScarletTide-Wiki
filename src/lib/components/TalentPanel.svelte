<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, formatNumber } from '#lib/format';
  import RangeControl from './RangeControl.svelte';
  import StatChips from './StatChips.svelte';

  let { talent, locale }: { talent: any; locale: Locale } = $props();
  let name = $derived(display(talent.name, locale));
  let description = $derived(display(talent.description, locale));
  let levels = $derived(talent.levels ?? []);
  let maxLevel = $derived(Math.max(1, levels.length));
  let level = $state(1);
  let selected = $derived(levels.find((row: any) => row.level === level) ?? levels[0] ?? null);
  let nodeLabel = $derived(
    talent.NodeType === 1
      ? t(locale, 'characters.talentCore')
      : talent.NodeType === 3
        ? t(locale, 'characters.talentMajor')
        : t(locale, 'characters.talentMinor')
  );
  let tone = $derived(talent.NodeType === 1 ? 'chip-ember' : talent.NodeType === 3 ? 'chip-gold' : 'chip-jade');
</script>

<div class="rounded-lg border border-ink-700/70 bg-ink-900/40 p-3">
  <div class="flex flex-wrap items-center gap-2">
    <span class="chip {tone}">{nodeLabel}</span>
    <p class="text-[12px] font-medium text-ink-100">{name.text ?? `${t(locale, 'characters.talents')} #${talent.ID}`}</p>
    {#if name.fallback}<span class="text-[9px] text-ink-500">ZH</span>{/if}
    <span class="font-mono text-[9px] text-ink-600">ID {talent.ID} · Slot {talent.Slot ?? '—'}</span>
    {#if talent.MaxLevel}<span class="ml-auto text-[10px] text-ink-500">Max {talent.MaxLevel}</span>{/if}
  </div>

  {#if description.text}
    <p class="mt-1.5 whitespace-pre-wrap text-[11px] leading-5 text-ink-400">{description.text}{#if description.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}</p>
  {/if}

  {#if talent.AttrList?.length}
    <div class="mt-2">
      <p class="mb-1 text-[9px] uppercase tracking-wider text-ink-500">{t(locale, 'characters.talentAttrs')}</p>
      <StatChips
        value={talent.AttrList.reduce((acc: Record<string, unknown>, attr: any) => ({ ...acc, [`Attr ${attr.Type}`]: attr.Val }), {})}
        columns={3}
      />
    </div>
  {/if}

  {#if levels.length}
    <div class="mt-2 grid gap-2 sm:grid-cols-[220px_minmax(0,1fr)]">
      <RangeControl id={`talent-${talent.ID}`} label={t(locale, 'characters.talentLevel')} min={1} max={maxLevel} bind:value={level} />
      <div class="rounded border border-ink-800/80 bg-ink-950/40 p-2">
        <div class="grid grid-cols-2 gap-2">
          <div>
            <p class="text-[9px] uppercase tracking-wide text-ink-500">{t(locale, 'characters.mainRate')}</p>
            <p class="font-mono text-[12px] text-ink-200">
              {selected?.skillRateMil === null || selected?.skillRateMil === undefined ? '—' : `${(selected.skillRateMil / 10).toFixed(1)}%`}
              <span class="text-[9px] text-ink-600">({formatNumber(selected?.skillRateMil)}‰)</span>
            </p>
          </div>
          <div>
            <p class="text-[9px] uppercase tracking-wide text-ink-500">{t(locale, 'characters.secondaryRate')}</p>
            <p class="font-mono text-[12px] text-ink-200">
              {selected?.skillRate2Mil === null || selected?.skillRate2Mil === undefined ? '—' : `${(selected.skillRate2Mil / 10).toFixed(1)}%`}
              <span class="text-[9px] text-ink-600">({formatNumber(selected?.skillRate2Mil)}‰)</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  {/if}

  <div class="mt-2 flex flex-wrap gap-1.5 text-[10px]">
    {#if talent.UnlockList?.length}
      <span class="chip chip-missing">{t(locale, 'characters.talentUnlock')}: {talent.UnlockList.map((item: any) => `${item.EventType ?? '?'}:${item.Num ?? '?'}`).join(', ')}</span>
    {/if}
    {#if talent.PreNodes?.length}
      <span class="chip">{t(locale, 'characters.talentPre')}: {talent.PreNodes.join(', ')}</span>
    {/if}
    {#if talent.BuffName}
      <span class="chip font-mono">{t(locale, 'characters.talentBuff')}: {talent.BuffName}</span>
    {/if}
  </div>
</div>
