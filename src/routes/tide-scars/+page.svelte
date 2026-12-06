<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, formatNumber, rarityLabel } from '#lib/format';
  import PageHeader from '#lib/components/PageHeader.svelte';
  import Pagination from '#lib/components/Pagination.svelte';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import Icon from '#lib/components/Icon.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
</script>

<svelte:head><title>{t(locale, 'tideScars.title')} · {t(locale, 'site.subtitle')}</title></svelte:head>

<PageHeader
  eyebrow={t(locale, 'module.tide-scars')}
  title={t(locale, 'tideScars.title')}
  description={t(locale, 'tideScars.desc')}
  count={data.totalAll}
  countLabel={t(locale, 'common.records')}
>
  <a href="/database/SubCard" class="btn btn-ghost text-[11px]"><Icon name="table" size={13} /> SubCard</a>
</PageHeader>

<form method="GET" class="mb-3 flex flex-wrap items-end gap-2 rounded-lg border border-ink-700/70 bg-ink-900/50 p-2.5">
  <label class="min-w-[220px] flex-1">
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.search')}</span>
    <input class="input" name="q" value={data.filters.q} placeholder={t(locale, 'tideScars.search')} />
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'tideScars.rare')}</span>
    <select class="select" name="rare">
      <option value="">{t(locale, 'common.all')}</option>
      {#each data.facets.rares as rare}
        <option value={rare} selected={String(rare) === data.filters.rare}>{rarityLabel(rare)}</option>
      {/each}
    </select>
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'tideScars.linkedCharacter')}</span>
    <select class="select max-w-[220px]" name="hero">
      <option value="">{t(locale, 'common.all')}</option>
      {#each data.facets.heroes as hero}
        <option value={hero.id} selected={String(hero.id) === data.filters.hero}>{display(hero.name, locale).text ?? `#${hero.id}`}</option>
      {/each}
    </select>
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.sort')}</span>
    <select class="select" name="sort">
      <option value="id" selected={data.filters.sort === 'id'}>ID</option>
      <option value="name" selected={data.filters.sort === 'name'}>{t(locale, 'common.name')}</option>
      <option value="rare" selected={data.filters.sort === 'rare'}>{t(locale, 'tideScars.rare')}</option>
      <option value="hero" selected={data.filters.sort === 'hero'}>{t(locale, 'tideScars.linkedCharacter')}</option>
    </select>
  </label>
  <button class="btn btn-primary h-9" type="submit">{t(locale, 'common.apply')}</button>
  <a class="btn btn-ghost h-9" href="/tide-scars">{t(locale, 'common.reset')}</a>
</form>

{#if data.items.length}
  <div class="table-wrap">
    <table class="data-table">
      <thead>
        <tr>
          <th>ID</th>
          <th>{t(locale, 'common.name')}</th>
          <th>DataName</th>
          <th>{t(locale, 'tideScars.rare')}</th>
          <th>{t(locale, 'tideScars.linkedCharacter')}</th>
          <th>{t(locale, 'tideScars.levels')}</th>
          <th>{t(locale, 'tideScars.breaks')}</th>
          <th>{t(locale, 'tideScars.talents')}</th>
        </tr>
      </thead>
      <tbody>
        {#each data.items as card}
          {@const name = display(card.name, locale)}
          {@const heroName = display(card.hero?.name, locale)}
          <tr>
            <td class="font-mono text-[11px] text-ink-500">{card.id}</td>
            <td>
              <a href={card.path} class="link font-medium">{name.text ?? `SubCard #${card.id}`}</a>
              {#if name.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}
            </td>
            <td class="font-mono text-[10px] text-ink-400">{card.dataName ?? '—'}</td>
            <td><span class="chip chip-gold">{rarityLabel(card.rareLevel)}</span></td>
            <td>{#if card.hero}<a href={card.hero.path} class="link text-[11px]">{heroName.text ?? `Hero #${card.hero.id}`}</a>{:else}<span class="text-[11px] text-ink-600">—</span>{/if}</td>
            <td class="tabular-nums">{formatNumber(card.counts.levels)}</td>
            <td class="tabular-nums">{formatNumber(card.counts.breaks)}</td>
            <td class="tabular-nums">{formatNumber(card.counts.talents)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <Pagination page={data.page} totalPages={data.totalPages} from={data.from} to={data.to} total={data.total} baseUrl={data.baseUrl} {locale} />
{:else}
  <EmptyState icon="layers" title={t(locale, 'common.noMatch')} message={t(locale, 'search.try')} />
{/if}
