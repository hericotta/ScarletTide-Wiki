<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, formatNumber, rarityLabel } from '#lib/format';
  import Provenance from '#lib/components/Provenance.svelte';
  import JsonBlock from '#lib/components/JsonBlock.svelte';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import RangeControl from '#lib/components/RangeControl.svelte';
  import StatChips from '#lib/components/StatChips.svelte';
  import TideTalent from '#lib/components/TideTalent.svelte';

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

<svelte:head><title>{name.text ?? `Tide Scar #${card.id}`} · {t(locale, 'tideScars.title')}</title></svelte:head>

<nav class="mb-3 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-500">
  <a href="/tide-scars" class="hover:text-ink-200">{t(locale, 'tideScars.title')}</a>
  <Icon name="chevron-right" size={11} />
  <span class="text-ink-300">{name.text ?? card.id}</span>
  <span class="ml-auto flex items-center gap-2">
    <a href="/database/SubCard" class="btn btn-ghost h-7 px-2 text-[10px]"><Icon name="table" size={12} /> SubCard</a>
    <span class="font-mono text-[10px] text-ink-600">ID {card.id}</span>
  </span>
</nav>

<section class="panel overflow-hidden">
  <div class="border-b border-ink-700/60 bg-gradient-to-r from-gold-500/10 via-ink-900 to-ink-900 p-5">
    <div class="flex flex-col gap-4 sm:flex-row sm:items-start">
      <div class="grid h-20 w-20 shrink-0 place-items-center rounded-xl border border-gold-500/30 bg-ink-950/60 text-3xl font-semibold text-gold-300 shadow-inner">
        {(name.text ?? '?').slice(0, 1)}
      </div>
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-2">
          <h1 class="text-2xl font-semibold text-ink-100">{name.text ?? `Tide Scar #${card.id}`}</h1>
          {#if name.fallback}<span class="chip chip-missing">ZH</span>{/if}
          <span class="chip chip-gold">{rarityLabel(card.rareLevel)}</span>
          <span class="chip">ID {card.id}</span>
          {#if card.dataName}<span class="chip font-mono">{card.dataName}</span>{/if}
        </div>
        <p class="mt-2 max-w-3xl text-[13px] leading-5 text-ink-300">
          {#if description.text}{description.text}{#if description.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}{:else}<span class="text-ink-500">{t(locale, 'common.noData')}</span>{/if}
        </p>
        <div class="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
          <span class="text-ink-500">{t(locale, 'tideScars.linkedCharacter')}:</span>
          {#if card.hero}
            <a href={card.hero.path} class="chip chip-ember hover:border-ember-400">{heroName.text ?? `Hero #${card.hero.id}`} · #{card.hero.id}</a>
          {:else}
            <span class="chip chip-missing">{t(locale, 'tideScars.noHero')}</span>
          {/if}
          <span class="chip">{formatNumber(card.counts.levels)} {t(locale, 'common.levels')}</span>
          <span class="chip">{card.counts.talents} {t(locale, 'tideScars.talents')}</span>
        </div>
      </div>
    </div>
  </div>

  <div class="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_300px]">
    <div class="space-y-4">
      <section>
        <h2 class="section-title mb-2">{t(locale, 'tideScars.equipEffect')}</h2>
        <p class="mb-2 text-[11px] text-ink-500">{t(locale, 'tideScars.equipEffectDesc')}</p>
        {#if card.equipDesc.length}
          <div class="grid gap-2 sm:grid-cols-[240px_minmax(0,1fr)]">
            <RangeControl id="equip-tier" label={t(locale, 'tideScars.equipEffect')} min={0} max={maxTier} bind:value={tier} />
            <div class="rounded-lg border border-ink-700/70 bg-ink-900/50 p-3 text-[12px] leading-6 text-ink-200">
              {#if tierValue.text}{tierValue.text}{#if tierValue.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}{:else}<span class="text-ink-500">{t(locale, 'tideScars.noDesc')}</span>{/if}
            </div>
          </div>
        {:else}
          <EmptyState icon="layers" title={t(locale, 'tideScars.noDesc')} />
        {/if}
      </section>

      <section>
        <h2 class="section-title mb-2">{t(locale, 'tideScars.levels')}</h2>
        {#if card.levels.length}
          <div class="grid gap-2 sm:grid-cols-[240px_minmax(0,1fr)]">
            <RangeControl id="tide-level" label={t(locale, 'common.level')} min={1} max={maxLevel} bind:value={level} hint={`ID ${selectedLevel?.ID ?? '—'}`} />
            <div class="rounded-lg border border-ink-700/70 bg-ink-900/50 p-2.5">
              <StatChips value={selectedLevel} columns={3} />
            </div>
          </div>
          <details class="mt-2 rounded-lg border border-ink-700/70 bg-ink-950/40">
            <summary class="px-3 py-2 text-[11px] text-ink-300">{t(locale, 'characters.levelTableToggle')} · {card.levels.length}</summary>
            <div class="max-h-[24rem] overflow-auto border-t border-ink-800/80">
              <table class="data-table">
                <thead><tr><th>Lv</th><th>ID</th><th>HP</th><th>ATK</th><th>DEF</th><th>HP‰</th></tr></thead>
                <tbody>
                  {#each card.levels as row}
                    <tr>
                      <td>{row.Level}</td>
                      <td class="font-mono text-[10px] text-ink-500">{row.ID}</td>
                      <td>{formatNumber(row.AttrTypeHp)}</td>
                      <td>{formatNumber(row.AttrTypeAtt)}</td>
                      <td>{formatNumber(row.AttrTypeDef)}</td>
                      <td>{formatNumber(row.AttrTypeHpPerMil)}</td>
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
        <h2 class="section-title mb-2">{t(locale, 'tideScars.breaks')}</h2>
        {#if card.breaks.length}
          <div class="grid gap-2 sm:grid-cols-[240px_minmax(0,1fr)]">
            <RangeControl id="tide-break" label={t(locale, 'tideScars.breakLevel')} min={0} max={maxBreak} bind:value={breakLevel} />
            <div class="rounded-lg border border-ink-700/70 bg-ink-900/50 p-2.5">
              <p class="mb-1 text-[11px] text-ink-400">{t(locale, 'tideScars.heroLevelLimit')}: <b class="text-ink-100">{selectedBreak?.HeroLevelUpLimit ?? '—'}</b></p>
              {#if breakDes.text}<p class="mb-2 text-[11px] leading-5 text-ink-300">{breakDes.text}{#if breakDes.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}</p>{/if}
              <StatChips value={selectedBreak} columns={3} skip={['HeroLevelUpLimit', 'DeductList', 'StarDes']} />
            </div>
          </div>
        {:else}
          <EmptyState icon="activity" />
        {/if}
      </section>

      <section>
        <h2 class="section-title mb-2">{t(locale, 'tideScars.talents')}</h2>
        {#if card.talents.length}
          <div class="space-y-2">
            {#each card.talents as talent}
              <TideTalent {talent} {locale} />
            {/each}
          </div>
        {:else}
          <EmptyState icon="sparkles" title={t(locale, 'tideScars.noTalents')} />
        {/if}
      </section>

      <section>
        <h2 class="section-title mb-2">{t(locale, 'common.rawData')}</h2>
        <JsonBlock value={card.raw} {locale} label={`${t(locale, 'tideScars.sourceCard')} #${card.id}`} />
      </section>
    </div>

    <aside class="space-y-3">
      <Provenance entity={card} {locale} />

      {#if story.text}
        <details class="panel-flat p-3" open>
          <summary class="text-[11px] font-medium text-ink-300">{t(locale, 'tideScars.story')}</summary>
          <div class="prose-data mt-2 max-h-[30rem] overflow-auto whitespace-pre-wrap text-[12px] leading-5 text-ink-300">{story.text}</div>
        </details>
      {/if}

      {#if baseinfo.text}
        <section class="panel-flat p-3">
          <h3 class="mb-1 text-[11px] font-medium uppercase tracking-wider text-ink-400">{t(locale, 'tideScars.baseinfo')}</h3>
          <p class="whitespace-pre-wrap text-[11px] leading-5 text-ink-400">{baseinfo.text}</p>
        </section>
      {/if}
    </aside>
  </div>
</section>
