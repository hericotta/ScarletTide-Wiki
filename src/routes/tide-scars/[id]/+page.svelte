<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, formatNumber, formatPermilleAsPercent, rarityLabel } from '#lib/format';
  import { activeBreak, breakBonusStats } from '#lib/ascension';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import Breadcrumbs from '#lib/components/Breadcrumbs.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import SplashArt from '#lib/components/SplashArt.svelte';
  import RangeControl from '#lib/components/RangeControl.svelte';
  import StatList from '#lib/components/StatList.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
  let card = $derived(data.card);
  let name = $derived(display(card.name, locale));
  let description = $derived(display(card.description, locale));
  let story = $derived(display(card.story, locale));
  let baseinfo = $derived(display(card.baseinfo, locale));
  let heroName = $derived(display(card.hero?.name, locale));

  let maxLevel = $derived(Math.max(1, card.levels.length));
  let level = $state(1);
  let selectedLevel = $derived(card.levels.find((row: any) => row.Level === level) ?? card.levels[0] ?? null);

  // Ascension milestone for the selected level (cap semantics, see ascension.ts).
  // It is shown as a clearly separated bonus block - never as a base stat and
  // without a separate ascension slider.
  let activeBreakRow = $derived(activeBreak(card.breaks, level));
  let breakStats = $derived(breakBonusStats(card.breaks, level, locale));

  // Base stats at the selected level. HP% is a percentage modifier from the
  // level row itself, so it is kept in its own labelled block, not mixed into
  // HP/ATK/DEF. No final-stat formula exists in the data, so none is invented.
  let baseStats = $derived([
    { label: 'HP', value: formatNumber(selectedLevel?.AttrTypeHp, locale) },
    { label: 'ATK', value: formatNumber(selectedLevel?.AttrTypeAtt, locale) },
    { label: 'DEF', value: formatNumber(selectedLevel?.AttrTypeDef, locale) }
  ]);
  let hpPercent = $derived(
    selectedLevel?.AttrTypeHpPerMil === null || selectedLevel?.AttrTypeHpPerMil === undefined
      ? null
      : formatPermilleAsPercent(selectedLevel.AttrTypeHpPerMil, locale)
  );

  let maxTier = $derived(Math.max(0, card.equipDesc.length - 1));
  let tier = $state(0);
  let selectedTier = $derived(card.equipDesc.find((row: any) => row.tier === tier) ?? card.equipDesc[0] ?? null);
  let tierValue = $derived(display(selectedTier?.value, locale));
</script>

<svelte:head><title>{name.text ?? t(locale, 'tidemarks.title')} · {t(locale, 'tidemarks.title')}</title></svelte:head>

<Breadcrumbs
  {locale}
  items={[
    { label: t(locale, 'tidemarks.title'), href: '/tide-scars' },
    { label: name.text ?? t(locale, 'tidemarks.title') }
  ]}
/>

<section class="panel overflow-hidden">
  <div class="border-b border-ink-700/60 bg-gradient-to-br from-gold-500/10 via-ink-900 to-ink-900 p-3 sm:p-5">
    <SplashArt
      assets={card.assets}
      kind="tidemark"
      title={name.text ?? ''}
      {locale}
      className="aspect-[4/3] w-full sm:aspect-[16/10]"
      fit="contain"
      showBadge={false}
      loading="eager"
    />

    <div class="mt-4 min-w-0">
      <div class="flex flex-wrap items-center gap-2">
        <h1 class="min-w-0 text-2xl font-semibold text-ink-100 sm:text-3xl">{name.text ?? t(locale, 'tidemarks.title')}</h1>
        {#if name.fallback}<span class="chip chip-missing">ZH</span>{/if}
        <span class="chip chip-gold">{rarityLabel(card.rareLevel)}</span>
      </div>
      <p class="mt-2 max-w-3xl text-[13px] leading-5 text-ink-300">
        {#if description.text}{description.text}{#if description.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}{:else}<span class="text-ink-500">{t(locale, 'common.noData')}</span>{/if}
      </p>
      <div class="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
        <span class="text-ink-500">{t(locale, 'tidemarks.linkedCharacter')}:</span>
        {#if card.hero}
          <a href={card.hero.path} data-tide-hero class="chip chip-ember hover:border-ember-400">{heroName.text ?? t(locale, 'characters.title')}</a>
        {:else}
          <span class="chip chip-missing">{t(locale, 'tidemarks.noHero')}</span>
        {/if}
      </div>
    </div>
  </div>

  {#if story.text}
    <div class="border-b border-ink-700/60 p-3 sm:p-4">
      <details class="group panel-flat p-3" data-tide-story>
        <summary class="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-[11px] font-medium uppercase tracking-wider text-ink-300 [&::-webkit-details-marker]:hidden">
          <span>{t(locale, 'tidemarks.story')}</span>
          <Icon name="chevron-down" size={14} className="shrink-0 transition group-open:rotate-180" />
        </summary>
        <div class="prose-data mt-2 max-h-[30rem] overflow-y-auto overscroll-contain whitespace-pre-wrap break-words text-[12px] leading-5 text-ink-300">{story.text}</div>
      </details>
    </div>
  {/if}

  <div class="space-y-5 p-4">
    <section>
      <h2 class="section-title mb-2">{t(locale, 'tidemarks.equipEffect')}</h2>
      <p class="mb-2 text-[11px] text-ink-500">{t(locale, 'tidemarks.equipEffectDesc')}</p>
      {#if card.equipDesc.length}
        <div class="grid gap-2 sm:grid-cols-[240px_minmax(0,1fr)]">
          <RangeControl id="equip-tier" label={t(locale, 'tidemarks.equipEffect')} min={0} max={maxTier} bind:value={tier} />
          <div class="rounded-lg border border-ink-700/70 bg-ink-900/50 p-3 text-[12px] leading-6 text-ink-200">
            {#if tierValue.text}{tierValue.text}{#if tierValue.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}{:else}<span class="text-ink-500">{t(locale, 'tidemarks.noDesc')}</span>{/if}
          </div>
        </div>
      {:else}
        <EmptyState icon="layers" title={t(locale, 'tidemarks.noDesc')} />
      {/if}
    </section>

    <section>
      <h2 class="section-title mb-2">{t(locale, 'tidemarks.levels')}</h2>
      {#if card.levels.length}
        <div class="grid gap-2 sm:grid-cols-[240px_minmax(0,1fr)]">
          <RangeControl id="tide-level" label={t(locale, 'common.level')} min={1} max={maxLevel} bind:value={level} />
          <div class="rounded-lg border border-ink-700/70 bg-ink-900/50 p-2.5" data-tide-stats>
            <div class="flex items-center justify-between gap-2">
              <p class="text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.level')} {level}</p>
              {#if activeBreakRow}
                <span class="chip chip-gold text-[9px]">{t(locale, 'characters.breakSection')} {activeBreakRow.BreakLevel}</span>
              {/if}
            </div>
            <StatList items={baseStats} />
            {#if hpPercent}
              <div class="mt-2 border-t border-ink-800/80 pt-2">
                <p class="mb-1 text-[9px] uppercase tracking-wide text-ink-500">HP %</p>
                <p class="font-mono text-[11px] text-ink-200">{hpPercent}</p>
              </div>
            {/if}
            {#if breakStats.length}
              <div class="mt-2 border-t border-ink-800/80 pt-2">
                <p class="mb-1 text-[9px] uppercase tracking-wide text-ink-500">{t(locale, 'characters.breakSection')} {activeBreakRow.BreakLevel}</p>
                <StatList items={breakStats.map((stat) => ({ ...stat, tone: 'accent' as const }))} />
              </div>
            {/if}
          </div>
        </div>
        <details class="mt-2 rounded-lg border border-ink-700/70 bg-ink-950/40">
          <summary class="px-3 py-2 text-[11px] text-ink-300">{t(locale, 'characters.levelTableToggle')} · {card.levels.length}</summary>
          <div class="max-h-[24rem] overflow-auto border-t border-ink-800/80">
            <table class="data-table">
              <thead><tr><th>{t(locale, 'common.level')}</th><th>{t(locale, 'attr.hp')}</th><th>{t(locale, 'attr.atk')}</th><th>{t(locale, 'attr.def')}</th><th>{t(locale, 'attr.hp')}%</th></tr></thead>
              <tbody>
                {#each card.levels as row}
                  <tr>
                    <td>{row.Level}</td>
                    <td>{formatNumber(row.AttrTypeHp)}</td>
                    <td>{formatNumber(row.AttrTypeAtt)}</td>
                    <td>{formatNumber(row.AttrTypeDef)}</td>
                    <td>{formatPermilleAsPercent(row.AttrTypeHpPerMil, locale)}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        </details>
      {:else}
        <EmptyState icon="activity" title={t(locale, 'characters.noLevels')} />
      {/if}
    </section>

    {#if baseinfo.text}
      <section class="panel-flat p-3" data-tide-profile>
        <h3 class="mb-1 text-[11px] font-medium uppercase tracking-wider text-ink-400">{t(locale, 'tidemarks.baseinfo')}</h3>
        <div class="max-h-[24rem] overflow-y-auto overscroll-contain whitespace-pre-wrap break-words text-[11px] leading-5 text-ink-400">{baseinfo.text}</div>
      </section>
    {/if}
  </div>
</section>
