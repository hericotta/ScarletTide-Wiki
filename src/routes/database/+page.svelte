<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { formatBytes, formatNumber } from '#lib/format';
  import PageHeader from '#lib/components/PageHeader.svelte';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import Icon from '#lib/components/Icon.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
</script>

<svelte:head><title>{t(locale, 'database.title')} · {t(locale, 'site.subtitle')}</title></svelte:head>

<PageHeader
  eyebrow={t(locale, 'nav.section.reference')}
  title={t(locale, 'database.title')}
  description={t(locale, 'database.desc')}
  count={data.totalTables}
  countLabel={t(locale, 'database.tables')}
/>

<div class="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
  <div class="stat"><p class="stat-label">{t(locale, 'database.tables')}</p><p class="stat-value">{data.totalTables}</p></div>
  <div class="stat"><p class="stat-label">{t(locale, 'common.records')}</p><p class="stat-value">{formatNumber(data.totalRecords)}</p></div>
  <div class="stat"><p class="stat-label">{t(locale, 'database.fields')}</p><p class="stat-value">{formatNumber(data.totalFields)}</p></div>
  <div class="stat"><p class="stat-label">{t(locale, 'database.empty')} / {t(locale, 'database.duplicateIds')}</p><p class="stat-value">{data.emptyCount} / {data.duplicateTables}</p></div>
</div>

<form method="GET" class="mb-3 flex flex-wrap items-end gap-2 rounded-lg border border-ink-700/70 bg-ink-900/50 p-2.5">
  <label class="min-w-[220px] flex-1">
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.search')}</span>
    <input class="input" name="q" value={data.filters.q} placeholder={t(locale, 'database.search')} />
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.sort')}</span>
    <select class="select" name="sort">
      <option value="name" selected={data.filters.sort === 'name'}>{t(locale, 'common.name')}</option>
      <option value="records" selected={data.filters.sort === 'records'}>{t(locale, 'database.records')}</option>
      <option value="fields" selected={data.filters.sort === 'fields'}>{t(locale, 'database.fields')}</option>
      <option value="duplicates" selected={data.filters.sort === 'duplicates'}>{t(locale, 'database.duplicateIds')}</option>
    </select>
  </label>
  <button class="btn btn-primary h-9" type="submit">{t(locale, 'common.apply')}</button>
  <a class="btn btn-ghost h-9" href="/database">{t(locale, 'common.reset')}</a>
</form>

<p class="mb-2 flex items-center gap-1.5 text-[11px] text-ink-500"><Icon name="lock" size={12} /> {t(locale, 'database.immutable')} {t(locale, 'database.rawNotice')}</p>

{#if data.tables.length}
  <div class="table-wrap">
    <table class="data-table">
      <thead>
        <tr>
          <th>{t(locale, 'common.table')}</th>
          <th>{t(locale, 'common.file')}</th>
          <th>{t(locale, 'database.records')}</th>
          <th>{t(locale, 'database.fields')}</th>
          <th>{t(locale, 'database.duplicateIds')}</th>
          <th>{t(locale, 'admin.size')}</th>
          <th>SHA-256</th>
        </tr>
      </thead>
      <tbody>
        {#each data.tables as table}
          <tr>
            <td>
              <a href={`/database/${encodeURIComponent(table.name)}`} class="link font-medium">{table.name}</a>
              {#if table.empty}<span class="ml-1 chip chip-missing">{t(locale, 'database.empty')}</span>{/if}
              <div class="mt-0.5 max-w-[360px] truncate text-[10px] text-ink-500">{table.fieldNames.slice(0, 8).join(', ') || '—'}</div>
            </td>
            <td class="font-mono text-[10px] text-ink-400">{table.file}</td>
            <td class="tabular-nums">{formatNumber(table.records)}</td>
            <td class="tabular-nums">{table.fields}</td>
            <td>
              {#if table.duplicateIds}<span class="chip chip-ember">{table.duplicateIds}</span>{:else}<span class="text-ink-600">0</span>{/if}
            </td>
            <td class="text-[11px] text-ink-400">{formatBytes(table.bytes)}</td>
            <td class="font-mono text-[9px] text-ink-600">{table.sha256.slice(0, 12)}…</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{:else}
  <EmptyState icon="database" title={t(locale, 'common.noMatch')} />
{/if}
