<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, formatPermilleAsPercent } from '#lib/format';
  import { formatAttributeType } from '#lib/attribute-registry';

  let { talent, locale }: { talent: any; locale: Locale } = $props();
  let name = $derived(display(talent.name, locale));
  let description = $derived(display(talent.description, locale));
  let levels = $derived(talent.levels ?? []);
  let hasRates = $derived(
    levels.some((row: any) => row.skillRateMil !== null && row.skillRateMil !== undefined) ||
      levels.some((row: any) => row.skillRate2Mil !== null && row.skillRate2Mil !== undefined)
  );
  let nodeLabel = $derived(
    talent.NodeType === 1
      ? t(locale, 'characters.talentCore')
      : talent.NodeType === 3
        ? t(locale, 'characters.talentMajor')
        : t(locale, 'characters.talentMinor')
  );
  let tone = $derived(talent.NodeType === 1 ? 'chip-ember' : talent.NodeType === 3 ? 'chip-gold' : 'chip-jade');

  function attrLabel(type: number): string {
    return formatAttributeType(type, 0, locale).label;
  }
  function attrValue(type: number, value: number): string {
    return formatAttributeType(type, value, locale).value;
  }
</script>

<div class="rounded-lg border border-ink-700/70 bg-ink-900/40 p-3">
  <div class="flex flex-wrap items-center gap-2">
    <span class="chip {tone}">{nodeLabel}</span>
    <p class="text-[12px] font-medium text-ink-100">{name.text ?? t(locale, 'characters.talents')}</p>
    {#if name.fallback}<span class="text-[9px] text-ink-500">ZH</span>{/if}
    {#if talent.MaxLevel > 1}<span class="ml-auto text-[10px] text-ink-500">Max {talent.MaxLevel}</span>{/if}
  </div>

  {#if description.text}
    <p class="mt-1.5 whitespace-pre-wrap text-[11px] leading-5 text-ink-400">{description.text}{#if description.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}</p>
  {/if}

  {#if talent.AttrList?.length}
    <div class="mt-2">
      <p class="mb-1 text-[9px] uppercase tracking-wider text-ink-500">{t(locale, 'characters.talentAttrs')}</p>
      <ul class="space-y-0.5">
        {#each talent.AttrList as attr}
          <li class="flex flex-wrap items-baseline gap-1.5 text-[11px]">
            <span class="text-ink-500">{attrLabel(attr.Type)}:</span>
            <span class="font-mono text-ink-200">+{attrValue(attr.Type, attr.Val)}</span>
          </li>
        {/each}
      </ul>
    </div>
  {/if}

  {#if hasRates}
    <div class="mt-2 rounded border border-ink-800/80 bg-ink-950/40 p-2">
      <div class="grid grid-cols-2 gap-2 text-[10px]">
        <div>
          <p class="text-[9px] uppercase tracking-wide text-ink-500">{t(locale, 'characters.mainRate')}</p>
          {#each levels as row}
            {#if row.skillRateMil !== null && row.skillRateMil !== undefined}
              <p class="font-mono text-[11px] text-ink-200">{levels.length > 1 ? `Lv ${row.level}: ` : ''}{formatPermilleAsPercent(row.skillRateMil, locale)}</p>
            {/if}
          {/each}
        </div>
        <div>
          <p class="text-[9px] uppercase tracking-wide text-ink-500">{t(locale, 'characters.secondaryRate')}</p>
          {#each levels as row}
            {#if row.skillRate2Mil !== null && row.skillRate2Mil !== undefined}
              <p class="font-mono text-[11px] text-ink-200">{levels.length > 1 ? `Lv ${row.level}: ` : ''}{formatPermilleAsPercent(row.skillRate2Mil, locale)}</p>
            {/if}
          {/each}
        </div>
      </div>
    </div>
  {/if}
</div>
