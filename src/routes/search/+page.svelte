<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { typeLabel, typeTone } from '#lib/format';
  import { localizeEnumTokens, localizeSearchSubtitle } from '#lib/enum-display';
  import PageHeader from '#lib/components/PageHeader.svelte';
  import Pagination from '#lib/components/Pagination.svelte';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import Icon from '#lib/components/Icon.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
</script>

<svelte:head><title>{t(locale, 'search.title')} · {t(locale, 'site.subtitle')}</title></svelte:head>

<PageHeader
  eyebrow={t(locale, 'module.search')}
  title={t(locale, 'search.title')}
  description={t(locale, 'search.desc')}
  count={data.filters.q ? data.total : data.totalIndex}
  countLabel={data.filters.q ? t(locale, 'search.results') : t(locale, 'common.records')}
/>

<form method="GET" action="/search" class="mb-3 flex flex-wrap items-end gap-2 rounded-lg border border-ink-700/70 bg-ink-900/50 p-2.5">
  <label class="min-w-[240px] flex-1">
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.search')}</span>
    <input class="input" name="q" value={data.filters.q} placeholder={t(locale, 'search.placeholder')} />
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'search.filterType')}</span>
    <select class="select" name="type">
      <option value="">{t(locale, 'search.allTypes')}</option>
      {#each data.types as type}
        <option value={type.value} selected={type.value === data.filters.type}>{typeLabel(locale, type.value)} ({type.count})</option>
      {/each}
    </select>
  </label>
  <button class="btn btn-primary h-9" type="submit">{t(locale, 'search.submit')}</button>
  <a class="btn btn-ghost h-9" href="/search">{t(locale, 'common.reset')}</a>
</form>

{#if !data.filters.q}
  <EmptyState icon="search" title={t(locale, 'search.noQuery')} message={t(locale, 'search.try')} />
{:else if data.items.length}
  <p class="mb-2 text-[11px] text-ink-500" aria-live="polite">
    {data.total} {t(locale, 'search.results')} · {t(locale, 'common.showing')} {data.from}–{data.to}
    {#if data.truncated}<span class="ml-2 text-gold-400">{t(locale, 'search.limitNotice')}</span>{/if}
  </p>
  <div class="space-y-2">
    {#each data.items as doc}
      <a href={doc.path} class="panel-flat block p-3 transition hover:border-gold-500/40">
        <div class="flex flex-wrap items-center gap-2">
          <span class="chip {typeTone(doc.type)}">{typeLabel(locale, doc.type)}</span>
          <span class="font-mono text-[10px] text-ink-500">{localizeSearchSubtitle(locale, doc.subtitle)}</span>
        </div>
        <div class="mt-1.5 flex flex-wrap items-baseline gap-2">
          <p class="text-[14px] font-medium text-ink-100">{doc.title ?? doc.key}</p>
          {#if doc.titleVi && doc.titleVi !== doc.title}<span class="text-[12px] text-jade-400">{doc.titleVi}</span>{/if}
          {#if doc.titleEn && doc.titleEn !== doc.title && doc.titleEn !== doc.titleVi}<span class="text-[12px] text-gold-300">{doc.titleEn}</span>{/if}
        </div>
        <p class="mt-1 line-clamp-2 text-[11px] leading-5 text-ink-400">{localizeEnumTokens(locale, doc.text)}</p>
      </a>
    {/each}
  </div>
  <Pagination page={data.page} totalPages={data.totalPages} from={data.from} to={data.to} total={data.total} baseUrl={data.baseUrl} {locale} />
{:else}
  <EmptyState icon="search" title={t(locale, 'search.noResults')} message={t(locale, 'search.try')} />
{/if}
