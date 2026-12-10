<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, displayName, rarityLabel } from '#lib/format';
  import { equipmentPositionLabel } from '#lib/enum-display';
  import PageHeader from '#lib/components/PageHeader.svelte';
  import Pagination from '#lib/components/Pagination.svelte';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import EntityCard from '#lib/components/EntityCard.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
</script>

<svelte:head><title>{t(locale, 'equipment.title')} · {t(locale, 'site.subtitle')}</title></svelte:head>

<PageHeader eyebrow={t(locale, 'module.equipment')} title={t(locale, 'equipment.title')} description={t(locale, 'equipment.desc')} count={data.totalAll} countLabel={t(locale, 'common.records')} />

<form method="GET" class="mb-4 flex flex-wrap items-end gap-2 rounded-lg border border-ink-700/70 bg-ink-900/50 p-2.5">
  <label class="min-w-[200px] flex-1">
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.search')}</span>
    <input class="input" name="q" value={data.filters.q} placeholder={t(locale, 'equipment.search')} />
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'equipment.position')}</span>
    <select class="select" name="position">
      <option value="">{t(locale, 'common.all')}</option>
      {#each data.facets.positions as position}
        <option value={position} selected={String(position) === data.filters.position}>{equipmentPositionLabel(locale, position)}</option>
      {/each}
    </select>
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'equipment.rare')}</span>
    <select class="select" name="rare">
      <option value="">{t(locale, 'common.all')}</option>
      {#each data.facets.rares as rare}
        <option value={rare} selected={String(rare) === data.filters.rare}>{rarityLabel(rare)}</option>
      {/each}
    </select>
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.sort')}</span>
    <select class="select" name="sort">
      <option value="id" selected={data.filters.sort === 'id'}>{t(locale, 'equipment.sort.id')}</option>
      <option value="name" selected={data.filters.sort === 'name'}>{t(locale, 'equipment.sort.name')}</option>
      <option value="rare" selected={data.filters.sort === 'rare'}>{t(locale, 'equipment.sort.rare')}</option>
    </select>
  </label>
  <button class="btn btn-primary h-9" type="submit">{t(locale, 'common.apply')}</button>
  <a class="btn btn-ghost h-9" href="/equipment">{t(locale, 'common.reset')}</a>
</form>

{#if data.items.length}
  <div class="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-7 2xl:grid-cols-9">
    {#each data.items as equip}
      {@const name = displayName(equip, locale)}
      {@const suitName = equip.suit ? display(equip.suit.name, locale) : null}
      <EntityCard
        href={equip.path}
        title={name.text ?? t(locale, 'equipment.title')}
        summary={suitName?.text ?? ''}
        imageAlt={name.text ?? ''}
        category="equipment"
        badge={rarityLabel(equip.rare)}
        compact
      />
    {/each}
  </div>
  <Pagination page={data.page} totalPages={data.totalPages} from={data.from} to={data.to} total={data.total} baseUrl={data.baseUrl} {locale} />
{:else}
  <EmptyState icon="sword" title={t(locale, 'common.noMatch')} />
{/if}
