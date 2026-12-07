<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { displayName } from '#lib/format';
  import PageHeader from '#lib/components/PageHeader.svelte';
  import Pagination from '#lib/components/Pagination.svelte';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import EntityCard from '#lib/components/EntityCard.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
</script>

<svelte:head><title>{t(locale, 'enemies.title')} · {t(locale, 'site.subtitle')}</title></svelte:head>

<PageHeader eyebrow={t(locale, 'module.enemies')} title={t(locale, 'enemies.title')} description={t(locale, 'enemies.desc')} count={data.totalAll} countLabel={t(locale, 'common.records')} />

<form method="GET" class="mb-4 flex flex-wrap items-end gap-2 rounded-lg border border-ink-700/70 bg-ink-900/50 p-2.5">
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
  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
    {#each data.items as enemy}
      {@const name = displayName(enemy, locale)}
      <EntityCard
        href={enemy.path}
        title={name.text ?? t(locale, 'enemies.title')}
        subtitle={[enemy.rating, enemy.career].filter(Boolean).join(' · ') || t(locale, 'common.noData')}
        imageAlt={name.text ?? ''}
        category="enemy"
        badge={enemy.rating ? String(enemy.rating) : ''}
        meta={[
          { label: `${enemy.counts.skills} ${t(locale, 'enemies.skills')}`, tone: 'ember' },
          { label: `${enemy.counts.levels} ${t(locale, 'enemies.levels')}` },
          { label: `${enemy.counts.stages} ${t(locale, 'enemies.stages')}`, tone: 'gold' }
        ]}
      />
    {/each}
  </div>
  <Pagination page={data.page} totalPages={data.totalPages} from={data.from} to={data.to} total={data.total} baseUrl={data.baseUrl} {locale} />
{:else}
  <EmptyState icon="skull" title={t(locale, 'common.noMatch')} />
{/if}
