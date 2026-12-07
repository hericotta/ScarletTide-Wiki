<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, displayName } from '#lib/format';
  import PageHeader from '#lib/components/PageHeader.svelte';
  import Pagination from '#lib/components/Pagination.svelte';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import EntityCard from '#lib/components/EntityCard.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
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

<form method="GET" class="mb-4 flex flex-wrap items-end gap-2 rounded-lg border border-ink-700/70 bg-ink-900/50 p-2.5">
  <label class="min-w-[200px] flex-1">
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.search')}</span>
    <input class="input" name="q" value={data.filters.q} placeholder={t(locale, 'characters.search')} />
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'characters.rarity')}</span>
    <select class="select" name="rarity">
      <option value="">{t(locale, 'common.all')}</option>
      {#each data.facets.rarities as rarity}
        <option value={rarity} selected={String(rarity) === data.filters.rarity}>{rarity}★</option>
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
</form>

{#if data.items.length}
  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
    {#each data.items as character}
      {@const name = displayName(character, locale)}
      {@const description = display(character.description, locale)}
      <EntityCard
        href={character.path}
        title={name.text ?? t(locale, 'characters.title')}
        subtitle={`${character.rareLevel ?? '—'}★ · ${t(locale, 'characters.skills')} ${character.counts.skills}`}
        summary={description.text ?? t(locale, 'common.noData')}
        imageSrc={character.assets?.staticSrc ?? character.assets?.animatedSrc ?? null}
        imageAlt={name.text ?? ''}
        category="character"
        badge={`${character.rareLevel ?? '—'}★`}
        meta={[
          { label: `${character.counts.skills} ${t(locale, 'characters.skills')}` },
          { label: `${character.counts.subcards} ${t(locale, 'characters.subcards')}`, tone: 'gold' },
          { label: `${character.counts.levels} ${t(locale, 'characters.levels')}` }
        ]}
      />
    {/each}
  </div>
  <Pagination page={data.page} totalPages={data.totalPages} from={data.from} to={data.to} total={data.total} baseUrl={data.baseUrl} {locale} />
{:else}
  <EmptyState icon="users" title={t(locale, 'common.noMatch')} message={t(locale, 'search.try')} />
{/if}
