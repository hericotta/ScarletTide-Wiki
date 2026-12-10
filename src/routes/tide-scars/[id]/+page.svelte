<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, formatNumber, formatPermilleAsPercent, rarityLabel } from '#lib/format';
  import { breakBonusStats } from '#lib/ascension';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import Breadcrumbs from '#lib/components/Breadcrumbs.svelte';
  import SplashArt from '#lib/components/SplashArt.svelte';
  import RangeControl from '#lib/components/RangeControl.svelte';
  import StatChips from '#lib/components/StatChips.svelte';
  import TidemarkTalent from '#lib/components/TidemarkTalent.svelte';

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

  let maxBreak = $derived(Math.max(0, card.breaks.length - 1));
  let breakLevel = $state(0);
  let selectedBreak = $derived(card.breaks.find((row: any) => row.BreakLevel === breakLevel) ?? card.breaks[0] ?? null);
  let breakDes = $derived(display(selectedBreak?.starDesValue, locale));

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
          <a href={card.hero.path} class="chip chip-ember hover:border-ember-400">{heroName.text ?? t(locale, 'characters.title')}</a>
        {:else}
          <span class="chip chip-missing">{t(locale, 'tidemarks.noHero')}</span>
        {/if}
        <span class="chip">{formatNumber(card.counts.levels)} {t(locale, 'common.levels')}</span>
        <span class="chip">{card.counts.talents} {t(locale, 'tidemarks.talents')}</span>
      </div>
    </div>
  </div>

  <div class="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_300px]">
    <div class="space-y-5">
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
            <div class="rounded-lg border border-ink-700/70 bg-ink-900/50 p-2.5">
              <StatChips value={selectedLevel} {locale} columns={3} />
              {#if breakBonusStats(card.breaks, level, locale).length}
                <div class="mt-2 flex flex-wrap gap-1.5 border-t border-ink-800/80 pt-2">
                  {#each breakBonusStats(card.breaks, level, locale) as bonus}
                    <span class="chip chip-gold text-[10px]">{bonus.label}: {bonus.value}</span>
                  {/each}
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

      <section>
        <h2 class="section-title mb-2">{t(locale, 'tidemarks.breaks')}</h2>
        {#if card.breaks.length}
          <div class="grid gap-2 sm:grid-cols-[240px_minmax(0,1fr)]">
            <RangeControl id="tide-break" label={t(locale, 'tidemarks.breakLevel')} min={0} max={maxBreak} bind:value={breakLevel} />
            <div class="rounded-lg border border-ink-700/70 bg-ink-900/50 p-2.5">
              <p class="mb-1 text-[11px] text-ink-400">{t(locale, 'tidemarks.heroLevelLimit')}: <b class="text-ink-100">{selectedBreak?.HeroLevelUpLimit ?? '—'}</b></p>
              {#if breakDes.text}<p class="mb-2 text-[11px] leading-5 text-ink-300">{breakDes.text}{#if breakDes.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}</p>{/if}
              <StatChips value={selectedBreak} {locale} columns={3} skip={['HeroLevelUpLimit', 'DeductList', 'StarDes']} />
            </div>
          </div>
        {:else}
          <EmptyState icon="activity" />
        {/if}
      </section>

      <section>
        <h2 class="section-title mb-2">{t(locale, 'tidemarks.talents')}</h2>
        {#if card.talents.length}
          <div class="space-y-2">
            {#each card.talents as talent}
              <TidemarkTalent {talent} {locale} />
            {/each}
          </div>
        {:else}
          <EmptyState icon="sparkles" title={t(locale, 'tidemarks.noTalents')} />
        {/if}
      </section>
    </div>

    <aside class="space-y-3">
      {#if story.text}
        <details class="panel-flat p-3" open>
          <summary class="text-[11px] font-medium text-ink-300">{t(locale, 'tidemarks.story')}</summary>
          <div class="prose-data mt-2 max-h-[30rem] overflow-auto whitespace-pre-wrap text-[12px] leading-5 text-ink-300">{story.text}</div>
        </details>
      {/if}

      {#if baseinfo.text}
        <section class="panel-flat p-3">
          <h3 class="mb-1 text-[11px] font-medium uppercase tracking-wider text-ink-400">{t(locale, 'tidemarks.baseinfo')}</h3>
          <p class="whitespace-pre-wrap text-[11px] leading-5 text-ink-400">{baseinfo.text}</p>
        </section>
      {/if}
    </aside>
  </div>
</section>
