<script lang="ts">
  import { page } from '$app/state';
  import { t, type Locale } from '#lib/i18n';
  import { display, displayName, rarityLabel } from '#lib/format';
  import { buildQuery } from '#lib/pagination';
  import PageHeader from '#lib/components/PageHeader.svelte';
  import Pagination from '#lib/components/Pagination.svelte';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import EntityCard from '#lib/components/EntityCard.svelte';
  import FilterBar from '#lib/components/FilterBar.svelte';
  import ActiveFilterChips from '#lib/components/ActiveFilterChips.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
  let sortLabels = $derived<Record<string, string>>({
    id: t(locale, 'characters.sort.id'),
    name: t(locale, 'characters.sort.name'),
    rarity: t(locale, 'characters.sort.rarity')
  });

  let activeFilters = $derived(
    [
      data.filters.q
        ? { label: t(locale, 'common.search'), value: data.filters.q, href: `${page.url.pathname}${buildQuery(page.url, { q: null, page: null })}` }
        : null,
      data.filters.rarity
        ? { label: t(locale, 'characters.rarity'), value: rarityLabel(data.filters.rarity), href: `${page.url.pathname}${buildQuery(page.url, { rarity: null, page: null })}` }
        : null,
      data.filters.sort !== 'id'
        ? { label: t(locale, 'common.sort'), value: sortLabels[data.filters.sort] ?? data.filters.sort, href: `${page.url.pathname}${buildQuery(page.url, { sort: null, page: null })}` }
        : null
    ].filter((item): item is { label: string; value: string; href: string } => Boolean(item))
  );
</script>

<svelte:head><title>{t(locale, 'characters.title')} · {t(locale, 'site.subtitle')}</title></svelte:head>

<PageHeader
  eyebrow={t(locale, 'module.characters')}
  title={t(locale, 'characters.title')}
  description={t(locale, 'characters.desc')}
  count={data.totalAll}
  countLabel={t(locale, 'common.records')}
>
  <a href="/search?type=character" class="btn btn-ghost text-[11px]"><Icon name="search" size={13} /> {t(locale, 'common.search')}</a>
</PageHeader>

<FilterBar>
  <label class="min-w-[200px] flex-1">
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.search')}</span>
    <input class="input" name="q" value={data.filters.q} placeholder={t(locale, 'characters.search')} />
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'characters.rarity')}</span>
    <select class="select" name="rarity">
      <option value="">{t(locale, 'common.all')}</option>
      {#each data.facets.rarities as rarity}
        <option value={rarity} selected={String(rarity) === data.filters.rarity}>{rarityLabel(rarity)}</option>
      {/each}
    </select>
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.sort')}</span>
    <select class="select" name="sort">
      <option value="id" selected={data.filters.sort === 'id'}>{t(locale, 'characters.sort.id')}</option>
      <option value="name" selected={data.filters.sort === 'name'}>{t(locale, 'characters.sort.name')}</option>
      <option value="rarity" selected={data.filters.sort === 'rarity'}>{t(locale, 'characters.sort.rarity')}</option>
    </select>
  </label>
  <button class="btn btn-primary h-9" type="submit">{t(locale, 'common.apply')}</button>
  <a class="btn btn-ghost h-9" href="/characters">{t(locale, 'common.reset')}</a>
</FilterBar>

<ActiveFilterChips filters={activeFilters} clearHref="/characters" clearLabel={t(locale, 'common.reset')} />

{#if data.items.length}
  <div class="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-7 2xl:grid-cols-9">
    {#each data.items as character}
      {@const name = displayName(character, locale)}
      {@const description = display(character.description, locale)}
      <EntityCard
        href={character.path}
        title={name.text ?? t(locale, 'characters.title')}
        summary={description.text ?? t(locale, 'common.noData')}
        imageSrc={character.assets?.staticSrc ?? character.assets?.animatedSrc ?? null}
        imageAlt={name.text ?? ''}
        imagePosition="top"
        mediaAspect="portrait"
        category="character"
        badge={rarityLabel(character.rareLevel)}
        compact
      />
    {/each}
  </div>
  <Pagination page={data.page} totalPages={data.totalPages} from={data.from} to={data.to} total={data.total} baseUrl={data.baseUrl} {locale} />
{:else}
  <EmptyState icon="users" title={t(locale, 'common.noMatch')} message={t(locale, 'search.try')} />
{/if}
