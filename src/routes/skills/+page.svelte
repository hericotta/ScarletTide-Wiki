<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, displayName } from '#lib/format';
  import PageHeader from '#lib/components/PageHeader.svelte';
  import Pagination from '#lib/components/Pagination.svelte';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import Icon from '#lib/components/Icon.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
</script>

<svelte:head><title>{t(locale, 'skills.title')} · {t(locale, 'site.subtitle')}</title></svelte:head>

<PageHeader eyebrow={t(locale, 'module.skills')} title={t(locale, 'skills.title')} description={t(locale, 'skills.desc')} count={data.totalAll} countLabel={t(locale, 'common.records')}>
  <a href="/database/Skill" class="btn btn-ghost text-[11px]"><Icon name="table" size={13} /> Skill</a>
</PageHeader>

<form method="GET" class="mb-3 flex flex-wrap items-end gap-2 rounded-lg border border-ink-700/70 bg-ink-900/50 p-2.5">
  <label class="min-w-[200px] flex-1">
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.search')}</span>
    <input class="input" name="q" value={data.filters.q} placeholder={t(locale, 'skills.search')} />
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'skills.type')}</span>
    <select class="select" name="type">
      <option value="">{t(locale, 'common.all')}</option>
      {#each data.facets.types as type}
        <option value={type} selected={type === data.filters.type}>{type}</option>
      {/each}
    </select>
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'skills.ultimate')}</span>
    <select class="select" name="ultimate">
      <option value="">{t(locale, 'common.all')}</option>
      <option value="1" selected={data.filters.ultimate === '1'}>Yes</option>
      <option value="0" selected={data.filters.ultimate === '0'}>No</option>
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
  <div class="table-wrap">
    <table class="data-table">
      <thead><tr><th>ID</th><th>{t(locale, 'common.name')}</th><th>{t(locale, 'skills.type')}</th><th>{t(locale, 'skills.cd')}</th><th>Ultimate</th><th>{t(locale, 'skills.owners')}</th><th>DataName</th></tr></thead>
      <tbody>
        {#each data.items as skill}
          {@const name = displayName(skill, locale)}
          {@const description = display(skill.description, locale)}
          <tr>
            <td class="font-mono text-[11px] text-ink-500">{skill.id}</td>
            <td>
              <a href={skill.path} class="link font-medium">{name.text ?? `Skill #${skill.id}`}</a>
              {#if name.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}
              <div class="mt-0.5 max-w-[420px] truncate text-[10px] text-ink-500">{description.text ?? '—'}{#if description.fallback}<span class="ml-1 text-[9px] text-ink-600">ZH</span>{/if}</div>
            </td>
            <td><span class="chip">{skill.type ?? '—'}</span></td>
            <td class="tabular-nums">{skill.cd ?? '—'}</td>
            <td>{#if skill.isUltimate}<span class="chip chip-gold">ultimate</span>{:else}<span class="text-ink-600">—</span>{/if}</td>
            <td>
              <div class="flex flex-wrap gap-1">
                {#each skill.heroes as hero}
                  {@const heroName = displayName(hero, locale)}
                  <a href={hero.path} class="chip hover:border-gold-500/40">{heroName.text ?? `#${hero.id}`}</a>
                {:else}
                  <span class="text-[11px] text-ink-600">—</span>
                {/each}
              </div>
            </td>
            <td class="font-mono text-[10px] text-ink-400">{skill.dataName ?? '—'}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <Pagination page={data.page} totalPages={data.totalPages} from={data.from} to={data.to} total={data.total} baseUrl={data.baseUrl} {locale} />
{:else}
  <EmptyState icon="sparkles" title={t(locale, 'common.noMatch')} />
{/if}
