<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { displayName } from '#lib/format';
  import PageHeader from '#lib/components/PageHeader.svelte';
  import Pagination from '#lib/components/Pagination.svelte';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import Icon from '#lib/components/Icon.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
</script>

<svelte:head><title>{t(locale, 'enemies.title')} · {t(locale, 'site.subtitle')}</title></svelte:head>

<PageHeader eyebrow={t(locale, 'module.enemies')} title={t(locale, 'enemies.title')} description={t(locale, 'enemies.desc')} count={data.totalAll} countLabel={t(locale, 'common.records')}>
  <a href="/database/Monster" class="btn btn-ghost text-[11px]"><Icon name="table" size={13} /> Monster</a>
</PageHeader>

<form method="GET" class="mb-3 flex flex-wrap items-end gap-2 rounded-lg border border-ink-700/70 bg-ink-900/50 p-2.5">
  <label class="min-w-[200px] flex-1">
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.search')}</span>
    <input class="input" name="q" value={data.filters.q} placeholder={t(locale, 'enemies.search')} />
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'enemies.rating')}</span>
    <select class="select" name="rating">
      <option value="">{t(locale, 'common.all')}</option>
      {#each data.facets.ratings as rating}<option value={rating} selected={String(rating) === data.filters.rating}>{rating}</option>{/each}
    </select>
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'enemies.career')}</span>
    <select class="select" name="career">
      <option value="">{t(locale, 'common.all')}</option>
      {#each data.facets.careers as career}<option value={career} selected={String(career) === data.filters.career}>{career}</option>{/each}
    </select>
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.sort')}</span>
    <select class="select" name="sort">
      <option value="id" selected={data.filters.sort === 'id'}>{t(locale, 'enemies.sort.id')}</option>
      <option value="name" selected={data.filters.sort === 'name'}>{t(locale, 'enemies.sort.name')}</option>
      <option value="rating" selected={data.filters.sort === 'rating'}>{t(locale, 'enemies.sort.rating')}</option>
    </select>
  </label>
  <button class="btn btn-primary h-9" type="submit">{t(locale, 'common.apply')}</button>
  <a class="btn btn-ghost h-9" href="/enemies">{t(locale, 'common.reset')}</a>
</form>

{#if data.items.length}
  <div class="table-wrap">
    <table class="data-table">
      <thead><tr><th>ID</th><th>{t(locale, 'common.name')}</th><th>DataName</th><th>{t(locale, 'enemies.rating')}</th><th>{t(locale, 'enemies.career')}</th><th>{t(locale, 'enemies.skills')}</th><th>{t(locale, 'enemies.levels')}</th><th>{t(locale, 'enemies.stages')}</th><th>{t(locale, 'enemies.drops')}</th></tr></thead>
      <tbody>
        {#each data.items as enemy}
          {@const name = displayName(enemy, locale)}
          <tr>
            <td class="font-mono text-[11px] text-ink-500">{enemy.id}</td>
            <td><a href={enemy.path} class="link font-medium">{name.text ?? `Monster #${enemy.id}`}</a>{#if name.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}</td>
            <td class="font-mono text-[10px] text-ink-400">{enemy.dataName ?? '—'}</td>
            <td><span class="chip chip-ember">{enemy.rating ?? '—'}</span></td>
            <td>{enemy.career ?? '—'}</td>
            <td class="tabular-nums">{enemy.counts.skills}</td>
            <td class="tabular-nums">{enemy.counts.levels}</td>
            <td class="tabular-nums">{enemy.counts.stages}</td>
            <td class="tabular-nums">{enemy.counts.drops}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <Pagination page={data.page} totalPages={data.totalPages} from={data.from} to={data.to} total={data.total} baseUrl={data.baseUrl} {locale} />
{:else}
  <EmptyState icon="skull" title={t(locale, 'common.noMatch')} />
{/if}
