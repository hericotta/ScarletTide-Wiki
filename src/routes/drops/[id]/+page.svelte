<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, formatNumber } from '#lib/format';
  import Provenance from '#lib/components/Provenance.svelte';
  import JsonBlock from '#lib/components/JsonBlock.svelte';
  import CandidateLinks from '#lib/components/CandidateLinks.svelte';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import Icon from '#lib/components/Icon.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
  let drop = $derived(data.drop);
</script>

<svelte:head><title>{drop.comment ?? `Drop #${drop.id}`} · {t(locale, 'drops.title')}</title></svelte:head>

<nav class="mb-3 flex items-center gap-1.5 text-[11px] text-ink-500">
  <a href="/drops" class="hover:text-ink-200">{t(locale, 'drops.title')}</a>
  <Icon name="chevron-right" size={11} />
  <span class="text-ink-300">{drop.comment ?? drop.id}</span>
</nav>

<div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
  <section class="space-y-4">
    <div class="panel p-5">
      <div class="flex flex-wrap items-center gap-2">
        <h1 class="text-2xl font-semibold text-ink-100">{drop.comment ?? `Drop #${drop.id}`}</h1>
        <span class="chip chip-ember">ID {drop.id}</span>
        <span class="chip">{drop.counts.pools} {t(locale, 'drops.pools')}</span>
        <span class="chip chip-jade">{drop.counts.rewards} {t(locale, 'drops.rewards')}</span>
      </div>
    </div>

    <section>
      <h2 class="section-title mb-2">{t(locale, 'drops.pools')}</h2>
      {#if drop.pools.length}
        <div class="space-y-3">
          {#each drop.pools as pool, index}
            <article class="panel-flat overflow-hidden">
              <header class="flex flex-wrap items-center gap-2 border-b border-ink-800/80 px-3 py-2.5">
                <span class="grid h-6 w-6 place-items-center rounded border border-ink-600 bg-ink-800 font-mono text-[10px] text-ink-400">{index + 1}</span>
                <span class="font-mono text-[12px] text-ink-200">DropPool #{pool.id}</span>
                {#if pool.found}
                  <span class="chip chip-jade">{t(locale, 'drops.found')}</span>
                {:else}
                  <span class="chip chip-missing">{t(locale, 'drops.missing')}</span>
                {/if}
                <span class="text-[11px] text-ink-400">{pool.comment ?? '—'}</span>
                {#if pool.dropRate !== null}
                  <span class="ml-auto text-[10px] text-ink-500">{t(locale, 'drops.rawRate')}: <span class="font-mono text-ink-300">{formatNumber(pool.dropRate)}</span></span>
                {/if}
              </header>

              {#if pool.found}
                {#if pool.rewards.length}
                  <div class="overflow-x-auto">
                    <table class="data-table">
                      <thead><tr><th>{t(locale, 'drops.rewardType')}</th><th>{t(locale, 'drops.rewardId')}</th><th>{t(locale, 'drops.num')}</th><th>{t(locale, 'drops.weight')}</th><th>{t(locale, 'drops.candidates')}</th></tr></thead>
                      <tbody>
                        {#each pool.rewards as reward}
                          <tr>
                            <td class="font-mono text-[11px] text-ink-500">{reward.type ?? '—'}</td>
                            <td class="font-mono text-[11px] text-ink-300">{reward.id ?? '—'}</td>
                            <td>{reward.num ?? '—'}</td>
                            <td>{reward.weight ?? '—'}</td>
                            <td><CandidateLinks candidates={reward.candidates} {locale} /></td>
                          </tr>
                        {/each}
                      </tbody>
                    </table>
                  </div>
                {:else}
                  <div class="p-3 text-[11px] text-ink-500">{t(locale, 'common.noData')}</div>
                {/if}
              {:else}
                <div class="p-3">
                  <p class="text-[12px] text-ink-400">{t(locale, 'drops.poolMissing')}</p>
                  <p class="mt-1 text-[10px] text-ink-600">DropPoolIds contains the raw ID; no DropPool row was found by exact ID.</p>
                </div>
              {/if}
            </article>
          {/each}
        </div>
      {:else}
        <EmptyState icon="gift" title={t(locale, 'drops.noPools')} />
      {/if}
    </section>

    <section>
      <h2 class="section-title mb-2">{t(locale, 'drops.stages')}</h2>
      {#if drop.stages.length}
        <div class="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {#each drop.stages as stage}
            {@const stageName = display(stage.name, locale)}
            <a href={stage.path} class="panel-flat flex items-center gap-3 p-3 transition hover:border-gold-500/40">
              <span class="grid h-9 w-9 place-items-center rounded-md border border-ink-600 bg-ink-800 text-gold-300"><Icon name="map" size={15} /></span>
              <div class="min-w-0">
                <p class="truncate text-[13px] text-ink-100">{stageName.text ?? `Stage #${stage.id}`}</p>
                <p class="text-[10px] text-ink-500">{stage.stageIndex ?? '—'} · ID {stage.id}</p>
              </div>
              {#if stageName.fallback}<span class="ml-auto text-[9px] text-ink-500">ZH</span>{/if}
            </a>
          {/each}
        </div>
      {:else}
        <p class="rounded-lg border border-dashed border-ink-600 bg-ink-900/40 p-3 text-[12px] text-ink-500">{t(locale, 'drops.noStageRefs')}</p>
      {/if}
    </section>

    <section>
      <h2 class="section-title mb-2">{t(locale, 'common.rawData')}</h2>
      <JsonBlock value={drop.raw} {locale} label={`Drop #${drop.id} · raw JSON`} />
      {#each drop.pools as pool}
        {#if pool.raw}
          <div class="mt-2"><JsonBlock value={pool.raw} {locale} label={`DropPool #${pool.id} · raw JSON`} /></div>
        {/if}
      {/each}
    </section>
  </section>

  <aside class="space-y-3">
    <Provenance entity={drop} {locale} />
    <section class="panel-flat p-3">
      <h3 class="mb-2 text-[10px] font-semibold uppercase tracking-wider text-ink-500">{t(locale, 'common.notes')}</h3>
      <ul class="space-y-2 text-[11px] leading-5 text-ink-400">
        <li>{t(locale, 'drops.rewardType')} / {t(locale, 'drops.rewardId')} are shown as raw source values. No Type semantics are inferred.</li>
        <li>{t(locale, 'common.candidate')}: {t(locale, 'items.candidateMatches')} only; a candidate is not a confirmed in-game reward mapping.</li>
      </ul>
    </section>
  </aside>
</div>
