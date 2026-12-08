<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, rarityLabel } from '#lib/format';
  import PageHeader from '#lib/components/PageHeader.svelte';
  import Pagination from '#lib/components/Pagination.svelte';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import EntityCard from '#lib/components/EntityCard.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
</script>

<svelte:head><title>{t(locale, 'tidemarks.title')} · {t(locale, 'site.subtitle')}</title></svelte:head>

<PageHeader
  eyebrow={t(locale, 'module.tidemarks')}
  title={t(locale, 'tidemarks.title')}
  description={t(locale, 'tidemarks.desc')}
  count={data.totalAll}
  countLabel={t(locale, 'common.records')}
/>

<form method="GET" class="mb-4 flex flex-wrap items-end gap-2 rounded-lg border border-ink-700/70 bg-ink-900/50 p-2.5">
  <label class="min-w-[220px] flex-1">
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.search')}</span>
    <input class="input" name="q" value={data.filters.q} placeholder={t(locale, 'tidemarks.search')} />
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'tidemarks.rare')}</span>
    <select class="select" name="rare">
      <option value="">{t(locale, 'common.all')}</option>
      {#each data.facets.rares as rare}
        <option value={rare} selected={String(rare) === data.filters.rare}>{rarityLabel(rare)}</option>
      {/each}
    </select>
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'tidemarks.linkedCharacter')}</span>
    <select class="select max-w-[220px]" name="hero">
      <option value="">{t(locale, 'common.all')}</option>
      {#each data.facets.heroes as hero}
        <option value={hero.id} selected={String(hero.id) === data.filters.hero}>{display(hero.name, locale).text ?? t(locale, 'characters.title')}</option>
      {/each}
    </select>
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.sort')}</span>
    <select class="select" name="sort">
      <option value="id" selected={data.filters.sort === 'id'}>{t(locale, 'characters.sort.id')}</option>
      <option value="name" selected={data.filters.sort === 'name'}>{t(locale, 'common.name')}</option>
      <option value="rare" selected={data.filters.sort === 'rare'}>{t(locale, 'tidemarks.rare')}</option>
      <option value="hero" selected={data.filters.sort === 'hero'}>{t(locale, 'tidemarks.linkedCharacter')}</option>
    </select>
  </label>
  <button class="btn btn-primary h-9" type="submit">{t(locale, 'common.apply')}</button>
  <a class="btn btn-ghost h-9" href="/tide-scars">{t(locale, 'common.reset')}</a>
</form>

{#if data.items.length}
  <div class="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-7 2xl:grid-cols-9">
    {#each data.items as card}
      {@const name = display(card.name, locale)}
      {@const description = display(card.description, locale)}
      <EntityCard
        href={card.path}
        title={name.text ?? t(locale, 'tidemarks.title')}
        summary={description.text ?? t(locale, 'common.noData')}
        imageSrc={card.assets?.subStaticSrc ?? card.assets?.subAnimatedSrc ?? null}
        imageAlt={name.text ?? ''}
        imagePosition="top"
        category="tidemark"
        compact
      />
    {/each}
  </div>
  <Pagination page={data.page} totalPages={data.totalPages} from={data.from} to={data.to} total={data.total} baseUrl={data.baseUrl} {locale} />
{:else}
  <EmptyState icon="layers" title={t(locale, 'common.noMatch')} message={t(locale, 'search.try')} />
{/if}
