<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, formatPermilleAsPercent } from '#lib/format';
  import Icon from './Icon.svelte';
  import EntityPlaceholder from './EntityPlaceholder.svelte';
  import RangeControl from './RangeControl.svelte';

  let {
    skill,
    locale,
    title,
    tone = 'chip-gold',
    note = ''
  }: {
    skill: any;
    locale: Locale;
    title: string;
    tone?: string;
    note?: string;
  } = $props();

  let name = $derived(display(skill?.name, locale));
  let description = $derived(display(skill?.description, locale));
  let scalingLevels = $derived(skill?.scaling?.levels ?? []);
  let maxLevel = $derived(Math.max(1, scalingLevels.length));
  let level = $state(1);
  let selected = $derived(scalingLevels.find((row: any) => row.level === level) ?? scalingLevels[0] ?? null);
  let hasLevelDescription = $derived(
    scalingLevels.some((row: any) =>
      ['description', 'desc', 'des', 'text'].some(
        (field) => typeof row?.[field] === 'string' && row[field].trim().length > 0
      )
    )
  );

  function rate(value: number | null | undefined): string {
    if (value === null || value === undefined) return '—';
    return formatPermilleAsPercent(value, locale);
  }
</script>

<div class="rounded-lg border border-ink-700/70 bg-ink-900/40 p-3">
  <div class="flex flex-wrap items-center gap-2">
    <span data-skill-icon aria-hidden="true" class="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-md border border-ink-700/80 bg-ink-950/60">
      {#if skill?.iconSrc}
        <img src={skill.iconSrc} alt="" loading="lazy" decoding="async" class="h-full w-full object-contain" />
      {:else}
        <EntityPlaceholder category="skill" compact className="h-full w-full rounded-none border-0" />
      {/if}
    </span>
    <span class="chip {tone}">{title}</span>
    <a href={skill?.skillPath} class="link min-w-0 truncate text-[12px] font-medium">{name.text ?? t(locale, 'common.noData')}</a>
    {#if name.fallback}<span class="chip chip-missing">ZH</span>{/if}
    <a href={skill?.skillPath} class="ml-auto text-gold-400 hover:text-gold-300" aria-label={t(locale, 'common.details')}><Icon name="arrow-right" size={12} /></a>
  </div>

  <p class="mt-1.5 whitespace-pre-wrap text-[11px] leading-5 text-ink-400">
    {#if description.text}{description.text}{#if description.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}{:else}<span class="text-ink-600">{t(locale, 'common.noData')}</span>{/if}
  </p>

  {#if note}<p class="mt-1 text-[10px] text-ink-600">{note}</p>{/if}

  {#if scalingLevels.length}
    {#if !hasLevelDescription}
      <p class="mt-1.5 text-[10px] leading-4 text-ink-500">{t(locale, 'characters.levelDescriptionUnavailable')}</p>
    {/if}
    <div class="mt-2 grid gap-2 sm:grid-cols-[220px_minmax(0,1fr)]">
      <RangeControl id={`skill-${skill?.skillId}`} label={t(locale, 'characters.skillLevel')} min={1} max={maxLevel} bind:value={level} />
      <div class="rounded border border-ink-800/80 bg-ink-950/40 p-2">
        <div class="grid grid-cols-2 gap-2">
          <div>
            <p class="text-[9px] uppercase tracking-wide text-ink-500">{t(locale, 'characters.mainRate')}</p>
            {#if selected?.skillRateMil === null || selected?.skillRateMil === undefined}
              <p class="chip chip-missing mt-1 text-[9px]">{t(locale, 'common.noData')}</p>
            {:else}
              <p class="font-mono text-[12px] text-ink-200">{rate(selected.skillRateMil)}</p>
            {/if}
          </div>
          <div>
            <p class="text-[9px] uppercase tracking-wide text-ink-500">{t(locale, 'characters.secondaryRate')}</p>
            {#if selected?.skillRate2Mil === null || selected?.skillRate2Mil === undefined}
              <p class="chip chip-missing mt-1 text-[9px]">{t(locale, 'common.noData')}</p>
            {:else}
              <p class="font-mono text-[12px] text-ink-200">{rate(selected.skillRate2Mil)}</p>
            {/if}
          </div>
        </div>
        <div class="mt-1.5 flex flex-wrap gap-1">
          {#each scalingLevels as row}
            <button
              type="button"
              class="rounded border px-1.5 py-0.5 font-mono text-[9px] {row.level === level ? 'border-gold-500/60 bg-gold-500/10 text-gold-300' : 'border-ink-700 text-ink-500 hover:text-ink-200'}"
              onclick={() => (level = row.level)}
            >L{row.level}</button>
          {/each}
        </div>
      </div>
    </div>
  {:else}
    <p class="mt-2 text-[10px] text-ink-600">{t(locale, 'characters.noScaling')}</p>
  {/if}
</div>
