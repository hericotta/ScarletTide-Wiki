<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, formatNumber } from '#lib/format';
  import { stageConsumeTypeLabel, stageHardLabel, stageTypeLabel } from '#lib/enum-display';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import DetailBreadcrumb from '#lib/components/DetailBreadcrumb.svelte';
  import DetailHeader from '#lib/components/DetailHeader.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
  let stage = $derived(data.stage);
  let name = $derived(display(stage.name, locale));
  let description = $derived(display(stage.description, locale));
  let unlockFields = $derived(
    stage.unlock.length ? ([...new Set(stage.unlock.flatMap((row: any) => Object.keys(row)))] as string[]) : []
  );
</script>

<svelte:head><title>{name.text ?? stage.stageIndex ?? `Stage #${stage.id}`} · {t(locale, 'stage.title')}</title></svelte:head>

<DetailBreadcrumb items={[{ label: t(locale, 'stage.title') }, { label: stage.stageIndex ?? t(locale, 'stage.title') }]} />

<div class="space-y-4">
  <section class="space-y-4">
    <div class="panel p-5">
      <DetailHeader
        title={name.text ?? t(locale, 'stage.title')}
        fallback={name.fallback}
        chips={[
          { label: stage.stageIndex ?? '—', tone: 'gold' },
          ...(stage.chapter ? [{ label: `${t(locale, 'stage.chapter')} ${stage.chapter.label ?? ''}`.trim() }] : [])
        ]}
      />
      <p class="mt-2 max-w-3xl text-[13px] leading-5 text-ink-300">
        {#if description.text}{description.text}{#if description.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}{:else}<span class="text-ink-500">{t(locale, 'common.noData')}</span>{/if}
      </p>
      <div class="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div class="stat"><p class="stat-label">{t(locale, 'stage.type')}</p><p class="stat-value">{stageTypeLabel(locale, stage.stageType)}</p></div>
        <div class="stat"><p class="stat-label">{t(locale, 'stage.hard')}</p><p class="stat-value">{stageHardLabel(locale, stage.stageHard)}</p></div>
        <div class="stat"><p class="stat-label">{t(locale, 'stage.level')}</p><p class="stat-value">{stage.commentLevel ?? '—'}</p></div>
        <div class="stat"><p class="stat-label">{t(locale, 'stage.time')}</p><p class="stat-value">{formatNumber(stage.maxTime, locale)}</p></div>
        <div class="stat"><p class="stat-label">{t(locale, 'stage.consume')}</p><p class="stat-value">{stageConsumeTypeLabel(locale, stage.consumeType)} × {stage.consumeAmount ?? '—'}</p></div>
        <div class="stat"><p class="stat-label">{t(locale, 'enemies.dropCoin')}</p><p class="stat-value">{formatNumber(stage.dropCoin, locale)}</p></div>
        <div class="stat"><p class="stat-label">{t(locale, 'stage.playerExp')}</p><p class="stat-value">{formatNumber(stage.playerExp, locale)}</p></div>
        <div class="stat"><p class="stat-label">{t(locale, 'stage.rebornTime')}</p><p class="stat-value">{stage.rebornTime ?? '—'}</p></div>
      </div>
    </div>

    <section>
      <h2 class="section-title mb-2">{t(locale, 'stage.monsters')}</h2>
      {#if stage.monsters.length}
        <div class="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {#each stage.monsters as preview}
            {#if preview.resolved}
              {@const enemyName = display(preview.name, locale)}
              <a href={preview.path} class="panel-flat flex items-center gap-3 p-3 transition hover:border-ember-500/40">
                <span class="grid h-9 w-9 place-items-center rounded-md border border-ember-500/30 bg-ember-500/5 text-ember-300"><Icon name="skull" size={15} /></span>
                <div class="min-w-0">
                  <p class="truncate text-[13px] text-ink-100">{enemyName.text ?? `Monster #${preview.id}`}</p>
                  <p class="text-[10px] text-ink-500">Monster #{preview.id}</p>
                </div>
              </a>
            {:else}
              <div class="panel-flat flex items-center gap-3 border-dashed p-3">
                <span class="grid h-9 w-9 place-items-center rounded-md border border-ink-600 bg-ink-800 text-ink-500"><Icon name="alert" size={15} /></span>
                <div class="min-w-0">
                  <p class="text-[13px] text-ink-300">{t(locale, 'common.unresolved')}</p>
                </div>
              </div>
            {/if}
          {/each}
        </div>
        {#if stage.counts.unresolvedMonsters}
          <p class="mt-2 text-[11px] text-gold-400">{t(locale, 'stage.unresolved')}: {stage.counts.unresolvedMonsters}</p>
        {/if}
      {:else}
        <EmptyState icon="skull" title={t(locale, 'stage.noMonsters')} />
      {/if}
    </section>

    <section>
      <h2 class="section-title mb-2">{t(locale, 'stage.drops')}</h2>
      {#if stage.drops.length}
        <div class="grid gap-2 sm:grid-cols-2">
          {#each stage.drops as drop}
            {#if drop.resolved}
              <a href={drop.path} class="panel-flat flex items-center gap-3 p-3 transition hover:border-gold-500/40">
                <span class="grid h-9 w-9 place-items-center rounded-md border border-gold-500/30 bg-gold-500/5 text-gold-300"><Icon name="gift" size={15} /></span>
                <div class="min-w-0">
                  <p class="truncate text-[13px] text-ink-100">Drop #{drop.id}</p>
                  <p class="truncate text-[10px] text-ink-500">{drop.comment ?? '—'}</p>
                </div>
              </a>
            {:else}
              <div class="panel-flat border-dashed p-3">
                <p class="text-[13px] text-ink-300">Drop #{drop.id} · {t(locale, 'common.unresolved')}</p>
              </div>
            {/if}
          {/each}
        </div>
      {:else}
        <p class="text-[12px] text-ink-500">{t(locale, 'common.noData')}</p>
      {/if}
    </section>

    <section>
      <h2 class="section-title mb-2">{t(locale, 'stage.unlock')}</h2>
      {#if stage.unlock.length}
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                {#each unlockFields as field}<th>{field}</th>{/each}
              </tr>
            </thead>
            <tbody>
              {#each stage.unlock as unlock}
                <tr>
                  {#each unlockFields as field}
                    <td class="font-mono text-[11px] text-ink-300">{unlock[field] ?? '—'}</td>
                  {/each}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {:else}
        <p class="text-[12px] text-ink-500">{t(locale, 'common.noData')}</p>
      {/if}
    </section>
  </section>
</div>
