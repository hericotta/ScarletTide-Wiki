<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import PageHeader from '#lib/components/PageHeader.svelte';
  import Pagination from '#lib/components/Pagination.svelte';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import Icon from '#lib/components/Icon.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
</script>

<svelte:head><title>{t(locale, 'drops.title')} · {t(locale, 'site.subtitle')}</title></svelte:head>

<PageHeader
  eyebrow={t(locale, 'module.drops')}
  title={t(locale, 'drops.title')}
  description={t(locale, 'drops.desc')}
  count={data.totalAll}
  countLabel={t(locale, 'common.records')}
>
  <a href="/database/Drop" class="btn btn-ghost text-[11px]"><Icon name="table" size={13} /> Drop</a>
  <a href="/database/DropPool" class="btn btn-ghost text-[11px]"><Icon name="table" size={13} /> DropPool</a>
</PageHeader>

<div class="mb-3 grid gap-2 sm:grid-cols-3">
  <div class="stat"><p class="stat-label">{t(locale, 'drops.pools')}</p><p class="stat-value">{data.totalPools}</p></div>
  <div class="stat"><p class="stat-label">{t(locale, 'drops.rewards')}</p><p class="stat-value">{data.totalRewards}</p></div>
  <div class="stat"><p class="stat-label">{t(locale, 'common.showing')}</p><p class="stat-value">{data.total}</p></div>
</div>

<form method="GET" class="mb-3 flex flex-wrap items-end gap-2 rounded-lg border border-ink-700/70 bg-ink-900/50 p-2.5">
  <label class="min-w-[220px] flex-1">
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.search')}</span>
    <input class="input" name="q" value={data.filters.q} placeholder={t(locale, 'drops.search')} />
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.status')}</span>
    <select class="select" name="state">
      <option value="">{t(locale, 'common.all')}</option>
      <option value="found" selected={data.filters.state === 'found'}>{t(locale, 'drops.found')}</option>
      <option value="missing" selected={data.filters.state === 'missing'}>{t(locale, 'drops.missing')}</option>
      <option value="stages" selected={data.filters.state === 'stages'}>{t(locale, 'drops.stageLink')}</option>
      <option value="no-pools" selected={data.filters.state === 'no-pools'}>{t(locale, 'drops.noPools')}</option>
    </select>
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.sort')}</span>
    <select class="select" name="sort">
      <option value="id" selected={data.filters.sort === 'id'}>ID</option>
      <option value="pools" selected={data.filters.sort === 'pools'}>{t(locale, 'drops.pools')}</option>
      <option value="rewards" selected={data.filters.sort === 'rewards'}>{t(locale, 'drops.rewards')}</option>
      <option value="stages" selected={data.filters.sort === 'stages'}>{t(locale, 'drops.stages')}</option>
    </select>
  </label>
  <button class="btn btn-primary h-9" type="submit">{t(locale, 'common.apply')}</button>
  <a class="btn btn-ghost h-9" href="/drops">{t(locale, 'common.reset')}</a>
</form>

{#if data.items.length}
  <div class="table-wrap">
    <table class="data-table">
      <thead>
        <tr>
          <th>ID</th>
          <th>{t(locale, 'drops.comment')}</th>
          <th>{t(locale, 'drops.pools')}</th>
          <th>{t(locale, 'drops.rewards')}</th>
          <th>{t(locale, 'drops.stages')}</th>
          <th>{t(locale, 'common.status')}</th>
        </tr>
      </thead>
      <tbody>
        {#each data.items as drop}
          <tr>
            <td class="font-mono text-[11px] text-ink-500">{drop.id}</td>
            <td>
              <a href={drop.path} class="link font-medium">{drop.comment ?? `Drop #${drop.id}`}</a>
              <div class="mt-0.5 max-w-[520px] truncate text-[10px] text-ink-500">
                {drop.pools.map((pool: any) => pool.comment).filter(Boolean).join(' · ') || '—'}
              </div>
            </td>
            <td>
              <span class="chip">{drop.counts.pools}</span>
              {#if drop.pools.some((pool: any) => pool.found)}<span class="ml-1 chip chip-jade">DropPool</span>{/if}
              {#if drop.pools.some((pool: any) => !pool.found)}<span class="ml-1 chip chip-missing">missing</span>{/if}
            </td>
            <td class="tabular-nums">{drop.counts.rewards}</td>
            <td>
              {#if drop.stages.length}
                <div class="flex flex-wrap gap-1">
                  {#each drop.stages.slice(0, 3) as stage}
                    <a href={stage.path} class="chip chip-gold hover:border-gold-400">{stage.stageIndex ?? stage.id}</a>
                  {/each}
                  {#if drop.stages.length > 3}<span class="text-[10px] text-ink-500">+{drop.stages.length - 3}</span>{/if}
                </div>
              {:else}
                <span class="text-[11px] text-ink-600">—</span>
              {/if}
            </td>
            <td>
              {#if drop.counts.rewards}
                <span class="chip chip-jade">{t(locale, 'common.available')}</span>
              {:else}
                <span class="chip chip-missing">{t(locale, 'common.notAvailable')}</span>
              {/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <Pagination page={data.page} totalPages={data.totalPages} from={data.from} to={data.to} total={data.total} baseUrl={data.baseUrl} {locale} />
{:else}
  <EmptyState icon="gift" title={t(locale, 'common.noMatch')} />
{/if}
