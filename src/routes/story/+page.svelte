<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, storyKindLabel, translationSourceLabel } from '#lib/format';
  import PageHeader from '#lib/components/PageHeader.svelte';
  import Pagination from '#lib/components/Pagination.svelte';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import Icon from '#lib/components/Icon.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
</script>

<svelte:head><title>{t(locale, 'story.title')} · {t(locale, 'site.subtitle')}</title></svelte:head>

<PageHeader
  eyebrow={t(locale, 'module.story')}
  title={t(locale, 'story.title')}
  description={t(locale, 'story.desc')}
  count={data.totalAll}
  countLabel={t(locale, 'common.records')}
>
  <a href="/database/AvgConfig" class="btn btn-ghost text-[11px]"><Icon name="table" size={13} /> AvgConfig</a>
  <a href="/database/CrewTopic" class="btn btn-ghost text-[11px]"><Icon name="table" size={13} /> CrewTopic</a>
</PageHeader>

<div class="mb-3 grid gap-2 sm:grid-cols-3">
  <div class="stat"><p class="stat-label">{t(locale, 'story.lines')}</p><p class="stat-value">{data.totalLines}</p></div>
  <div class="stat"><p class="stat-label">{t(locale, 'story.kind')}</p><p class="stat-value">{data.kinds.length}</p></div>
  <div class="stat"><p class="stat-label">{t(locale, 'common.showing')}</p><p class="stat-value">{data.total}</p></div>
</div>

<form method="GET" class="mb-3 flex flex-wrap items-end gap-2 rounded-lg border border-ink-700/70 bg-ink-900/50 p-2.5">
  <label class="min-w-[220px] flex-1">
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.search')}</span>
    <input class="input" name="q" value={data.filters.q} placeholder={t(locale, 'story.search')} />
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'story.kind')}</span>
    <select class="select" name="kind">
      <option value="">{t(locale, 'common.all')}</option>
      {#each data.kinds as kind}
        <option value={kind.value} selected={kind.value === data.filters.kind}>{storyKindLabel(locale, kind.value)} ({kind.count})</option>
      {/each}
    </select>
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.sort')}</span>
    <select class="select" name="sort">
      <option value="id" selected={data.filters.sort === 'id'}>ID</option>
      <option value="title" selected={data.filters.sort === 'title'}>{t(locale, 'common.name')}</option>
      <option value="kind" selected={data.filters.sort === 'kind'}>{t(locale, 'story.kind')}</option>
    </select>
  </label>
  <button class="btn btn-primary h-9" type="submit">{t(locale, 'common.apply')}</button>
  <a class="btn btn-ghost h-9" href="/story">{t(locale, 'common.reset')}</a>
</form>

{#if data.items.length}
  <div class="space-y-2">
    {#each data.items as entry}
      {@const title = display(entry.titleValue, locale)}
      {@const body = display(entry.textValue, locale)}
      {@const translated = Boolean(entry.titleValue?.vi || entry.textValue?.vi || entry.lines.some((line: any) => line.textValue?.vi))}
      <a href={entry.path} class="panel-flat block p-3 transition hover:border-gold-500/40">
        <div class="flex flex-wrap items-center gap-2">
          <span class="chip chip-ember">{storyKindLabel(locale, entry.kind)}</span>
          <span class="font-mono text-[10px] text-ink-500">ID {entry.id}</span>
          {#if entry.subtitle}<span class="text-[10px] text-ink-500">{entry.subtitle}</span>{/if}
          {#if entry.heroes.length}
            <span class="text-[10px] text-ink-500">· {entry.heroes.map((hero: any) => display(hero.name, locale).text ?? hero.id).join(', ')}</span>
          {/if}
          <span class="ml-auto text-[9px] {translated ? 'text-jade-500' : 'text-ink-600'}" title={translationSourceLabel(locale, entry.titleValue?.viSource ?? entry.textValue?.viSource)}>
            {translated ? 'VI' : t(locale, 'common.missingVi')}
          </span>
        </div>
        <p class="mt-1.5 line-clamp-2 text-[13px] font-medium text-ink-100">{title.text || `Story #${entry.id}`}{#if title.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}</p>
        {#if body.text}
          <p class="mt-1 line-clamp-2 whitespace-pre-wrap text-[11px] leading-5 text-ink-400">{body.text}{#if body.fallback}<span class="ml-1 text-[9px] text-ink-600">ZH</span>{/if}</p>
        {:else if entry.lines.length}
          <p class="mt-1 line-clamp-2 text-[11px] leading-5 text-ink-400">{entry.lines.map((line: any) => display(line.textValue, locale).text).filter(Boolean).join(' / ')}</p>
        {:else}
          <p class="mt-1 text-[11px] text-ink-600">{t(locale, 'story.noLines')}</p>
        {/if}
        {#if entry.comment}
          <p class="mt-1 truncate text-[10px] text-ink-600">{t(locale, 'story.sourceComment')}: {entry.comment}</p>
        {/if}
      </a>
    {/each}
  </div>
  <Pagination page={data.page} totalPages={data.totalPages} from={data.from} to={data.to} total={data.total} baseUrl={data.baseUrl} {locale} />
{:else}
  <EmptyState icon="book" title={t(locale, 'common.noMatch')} />
{/if}
