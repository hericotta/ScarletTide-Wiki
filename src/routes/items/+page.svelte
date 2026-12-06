<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, displayName } from '#lib/format';
  import PageHeader from '#lib/components/PageHeader.svelte';
  import Pagination from '#lib/components/Pagination.svelte';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import Icon from '#lib/components/Icon.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
  let sourceTab = $derived(data.tab === 'source');
</script>

<svelte:head><title>{t(locale, 'items.title')} · {t(locale, 'site.subtitle')}</title></svelte:head>

<PageHeader eyebrow={t(locale, 'module.items')} title={t(locale, 'items.title')} description={t(locale, 'items.desc')} count={data.itemCount} countLabel="item DB">
  <a href="/database/Goods" class="btn btn-ghost text-[11px]"><Icon name="table" size={13} /> Goods</a>
</PageHeader>

<div class="mb-3 flex flex-wrap gap-1 border-b border-ink-800/80 pb-2">
  <a href="/items" class="rounded-t border-b-2 px-3 py-1.5 text-[12px] {!sourceTab ? 'border-ember-500 text-ember-300' : 'border-transparent text-ink-400 hover:text-ink-200'}">{t(locale, 'items.tab.itemdb')}</a>
  <a href="/items?tab=source" class="rounded-t border-b-2 px-3 py-1.5 text-[12px] {sourceTab ? 'border-gold-500 text-gold-300' : 'border-transparent text-ink-400 hover:text-ink-200'}">{t(locale, 'items.tab.source')}</a>
</div>

<form method="GET" class="mb-3 flex flex-wrap items-end gap-2 rounded-lg border border-ink-700/70 bg-ink-900/50 p-2.5">
  <input type="hidden" name="tab" value={data.tab} />
  <label class="min-w-[200px] flex-1">
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.search')}</span>
    <input class="input" name="q" value={data.filters.q} placeholder={t(locale, 'items.search')} />
  </label>
  {#if sourceTab}
    <label>
      <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'items.sourceTable')}</span>
      <select class="select" name="table">
        <option value="">{t(locale, 'common.all')}</option>
        {#each data.facets.tables as table}
          <option value={table} selected={table === data.filters.table}>{table}</option>
        {/each}
      </select>
    </label>
    <label>
      <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.sort')}</span>
      <select class="select" name="sort">
        <option value="id" selected={data.filters.sort === 'id'}>ID</option>
        <option value="name" selected={data.filters.sort === 'name'}>{t(locale, 'items.sort.name')}</option>
        <option value="table" selected={data.filters.sort === 'table'}>{t(locale, 'items.sourceTable')}</option>
      </select>
    </label>
  {:else}
    <label>
      <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'items.itemType')}</span>
      <select class="select" name="type">
        <option value="">{t(locale, 'common.all')}</option>
        {#each data.facets.types as type}
          <option value={type} selected={type === data.filters.type}>{type}</option>
        {/each}
      </select>
    </label>
    <label>
      <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.sort')}</span>
      <select class="select" name="sort">
        <option value="id" selected={data.filters.sort === 'id'}>{t(locale, 'items.sort.id')}</option>
        <option value="name" selected={data.filters.sort === 'name'}>{t(locale, 'items.sort.name')}</option>
        <option value="type" selected={data.filters.sort === 'type'}>{t(locale, 'items.sort.type')}</option>
      </select>
    </label>
  {/if}
  <button class="btn btn-primary h-9" type="submit">{t(locale, 'common.apply')}</button>
  <a class="btn btn-ghost h-9" href={sourceTab ? '/items?tab=source' : '/items'}>{t(locale, 'common.reset')}</a>
</form>

{#if data.items.length}
  <div class="table-wrap">
    <table class="data-table">
      {#if sourceTab}
        <thead><tr><th>{t(locale, 'common.table')}</th><th>ID</th><th>{t(locale, 'common.name')}</th><th>{t(locale, 'items.itemType')}</th><th>{t(locale, 'common.sourceKey')}</th><th>Icon</th><th>Rare</th></tr></thead>
        <tbody>
          {#each data.items as item}
            <tr>
              <td><span class="chip">{item.sourceTable}</span></td>
              <td class="font-mono text-[11px] text-ink-500">{item.sourceId}</td>
              <td>
                <a href={item.path} class="link font-medium">{item.name}</a>
                {#if item.names?.vi}<span class="ml-1 text-[9px] text-jade-400">VI</span>{/if}
                {#if !item.hasLocalizedName}<span class="ml-1 text-[9px] text-ink-500">comment only</span>{/if}
                <div class="mt-0.5 max-w-[420px] truncate text-[10px] text-ink-500">{item.comment ?? '—'}</div>
              </td>
              <td class="text-[11px] text-ink-400">{item.itemType ?? '—'}</td>
              <td class="font-mono text-[10px] text-ink-400">{item.names?.key ?? '—'}</td>
              <td class="font-mono text-[10px] text-ink-500">{item.icon ?? '—'}</td>
              <td>{item.rareLevel ?? '—'}</td>
            </tr>
          {/each}
        </tbody>
      {:else}
        <thead><tr><th>ID</th><th>{t(locale, 'common.name')}</th><th>{t(locale, 'items.itemType')}</th><th>VI</th><th>{t(locale, 'items.sourceMatches')}</th><th>ID-only</th></tr></thead>
        <tbody>
          {#each data.items as item}
            {@const name = displayName(item, locale)}
            {@const description = display(item.description, locale)}
            <tr>
              <td class="font-mono text-[11px] text-ink-500">{item.id}</td>
              <td>
                <a href={item.path} class="link font-medium">{name.text ?? `Item #${item.id}`}</a>
                {#if name.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}
                <div class="mt-0.5 max-w-[420px] truncate text-[10px] text-ink-500">{description.text ?? '—'}{#if description.fallback}<span class="ml-1 text-[9px] text-ink-600">ZH</span>{/if}</div>
              </td>
              <td><span class="chip">{item.type}</span></td>
              <td>{#if item.name?.vi}<span class="chip chip-jade">VI</span>{:else}<span class="text-[10px] text-ink-600">—</span>{/if}</td>
              <td>{item.sourceMatches.length}</td>
              <td>{item.candidateMatches.length}</td>
            </tr>
          {/each}
        </tbody>
      {/if}
    </table>
  </div>
  <Pagination page={data.page} totalPages={data.totalPages} from={data.from} to={data.to} total={data.total} baseUrl={data.baseUrl} {locale} />
{:else}
  <EmptyState icon="package" title={t(locale, 'common.noMatch')} />
{/if}
