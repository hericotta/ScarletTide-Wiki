<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { formatBytes, formatNumber, shortJson } from '#lib/format';
  import Pagination from '#lib/components/Pagination.svelte';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import Icon from '#lib/components/Icon.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);

  function cell(value: any): string {
    if (value === null || value === undefined) return '—';
    if (typeof value === 'object') return shortJson(value, 220);
    return String(value);
  }
</script>

<svelte:head><title>{data.table.name} · {t(locale, 'database.title')}</title></svelte:head>

<nav class="mb-3 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-500">
  <a href="/database" class="hover:text-ink-200">{t(locale, 'database.title')}</a>
  <Icon name="chevron-right" size={11} />
  <span class="text-ink-300">{data.table.name}</span>
  <span class="ml-auto flex items-center gap-2">
    <a href={`/api/raw/${encodeURIComponent(data.table.name)}`} class="btn btn-ghost h-7 px-2 text-[10px]"><Icon name="file" size={12} /> JSON</a>
    <span class="font-mono text-[10px] text-ink-600">{formatBytes(data.table.bytes)}</span>
  </span>
</nav>

<div class="mb-4 flex flex-col gap-3 border-b border-ink-800/80 pb-4 sm:flex-row sm:items-end sm:justify-between">
  <div>
    <p class="kicker mb-1">{t(locale, 'database.rawRows')}</p>
    <div class="flex flex-wrap items-baseline gap-3">
      <h1 class="text-2xl font-semibold text-ink-100">{data.table.name}</h1>
      <span class="text-xs text-ink-400">{formatNumber(data.totalRows)} {t(locale, 'database.records')}</span>
      {#if data.table.empty}<span class="chip chip-missing">{t(locale, 'database.empty')}</span>{/if}
      {#if data.table.duplicateIds}<span class="chip chip-ember">{data.table.duplicateIds} {t(locale, 'database.duplicateIds')}</span>{/if}
    </div>
    <p class="mt-1 text-[11px] text-ink-500">{t(locale, 'database.rawNotice')}</p>
  </div>
  <div class="flex flex-wrap gap-2 text-[10px] text-ink-500">
    <span class="chip font-mono">{data.table.file}</span>
    <span class="chip">{data.table.fields} {t(locale, 'database.fields')}</span>
    <span class="chip font-mono">sha256 {data.table.sha256.slice(0, 12)}…</span>
  </div>
</div>

<form method="GET" class="mb-3 flex flex-wrap items-end gap-2 rounded-lg border border-ink-700/70 bg-ink-900/50 p-2.5">
  <label class="min-w-[240px] flex-1">
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'database.filterRows')}</span>
    <input class="input font-mono text-[12px]" name="q" value={data.filters.q} placeholder={t(locale, 'database.rowFilter')} />
  </label>
  <button class="btn btn-primary h-9" type="submit">{t(locale, 'common.apply')}</button>
  <a class="btn btn-ghost h-9" href={`/database/${encodeURIComponent(data.table.name)}`}>{t(locale, 'common.reset')}</a>
</form>

{#if data.items.length}
  <p class="mb-2 text-[11px] text-ink-500">{t(locale, 'common.showing')} {data.from}–{data.to} / {data.matchedRows} {t(locale, 'database.records')}</p>
  <div class="table-wrap">
    <table class="data-table">
      <thead>
        <tr>
          <th>#</th>
          {#each data.fields as field}<th>{field}</th>{/each}
        </tr>
      </thead>
      <tbody>
        {#each data.items as entry}
          <tr>
            <td class="font-mono text-[10px] text-ink-600">{entry.index + 1}</td>
            {#each data.fields as field}
              <td class="max-w-[320px] font-mono text-[10px] leading-4 text-ink-300">
                <span class="line-clamp-4 break-words">{cell(entry.row[field])}</span>
              </td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <Pagination page={data.page} totalPages={data.totalPages} from={data.from} to={data.to} total={data.matchedRows} baseUrl={data.baseUrl} {locale} />
{:else}
  <EmptyState icon="table" title={t(locale, 'database.noRows')} />
{/if}
