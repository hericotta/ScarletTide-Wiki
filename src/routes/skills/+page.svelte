<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, displayName } from '#lib/format';
  import { skillTypeLabel } from '#lib/enum-display';
  import PageHeader from '#lib/components/PageHeader.svelte';
  import Pagination from '#lib/components/Pagination.svelte';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import EntityCard from '#lib/components/EntityCard.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
</script>

<svelte:head><title>{t(locale, 'skills.title')} · {t(locale, 'site.subtitle')}</title></svelte:head>

<PageHeader eyebrow={t(locale, 'module.skills')} title={t(locale, 'skills.title')} description={t(locale, 'skills.desc')} count={data.totalAll} countLabel={t(locale, 'common.records')} />

<form method="GET" class="mb-4 flex flex-wrap items-end gap-2 rounded-lg border border-ink-700/70 bg-ink-900/50 p-2.5">
  <label class="min-w-[200px] flex-1">
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.search')}</span>
    <input class="input" name="q" value={data.filters.q} placeholder={t(locale, 'skills.search')} />
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'skills.type')}</span>
    <select class="select" name="type">
      <option value="">{t(locale, 'common.all')}</option>
      {#each data.facets.types as type}
        <option value={type} selected={type === data.filters.type}>{skillTypeLabel(locale, type)}</option>
      {/each}
    </select>
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'skills.ultimate')}</span>
    <select class="select" name="ultimate">
      <option value="">{t(locale, 'common.all')}</option>
      <option value="1" selected={data.filters.ultimate === '1'}>{t(locale, 'common.yes')}</option>
      <option value="0" selected={data.filters.ultimate === '0'}>{t(locale, 'common.no')}</option>
    </select>
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.sort')}</span>
    <select class="select" name="sort">
      <option value="id" selected={data.filters.sort === 'id'}>{t(locale, 'skills.sort.id')}</option>
      <option value="name" selected={data.filters.sort === 'name'}>{t(locale, 'skills.sort.name')}</option>
      <option value="cd" selected={data.filters.sort === 'cd'}>{t(locale, 'skills.sort.cd')}</option>
    </select>
  </label>
  <button class="btn btn-primary h-9" type="submit">{t(locale, 'common.apply')}</button>
  <a class="btn btn-ghost h-9" href="/skills">{t(locale, 'common.reset')}</a>
</form>

{#if data.items.length}
  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
    {#each data.items as skill}
      {@const name = displayName(skill, locale)}
      {@const heroNames = skill.heroes.map((hero: any) => displayName(hero, locale).text).filter(Boolean)}
      <EntityCard
        href={skill.path}
        title={name.text ?? t(locale, 'skills.title')}
        subtitle={[skill.type ? skillTypeLabel(locale, skill.type) : null, skill.cd ? `CD ${skill.cd}` : null].filter(Boolean).join(' · ') || t(locale, 'skills.title')}
        summary={display(skill.description, locale).text ?? t(locale, 'common.noData')}
        category="skill"
        badge={skill.isUltimate ? t(locale, 'skills.ultimate') : ''}
        meta={[
          ...heroNames.slice(0, 2).map((hero: string) => ({ label: hero, tone: 'gold' as const })),
          ...(heroNames.length > 2 ? [{ label: `+${heroNames.length - 2}` }] : [])
        ]}
      />
    {/each}
  </div>
  <Pagination page={data.page} totalPages={data.totalPages} from={data.from} to={data.to} total={data.total} baseUrl={data.baseUrl} {locale} />
{:else}
  <EmptyState icon="sparkles" title={t(locale, 'common.noMatch')} />
{/if}
