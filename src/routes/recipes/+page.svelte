<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, displayName, recipeKindLabel } from '#lib/format';
  import PageHeader from '#lib/components/PageHeader.svelte';
  import Pagination from '#lib/components/Pagination.svelte';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import Icon from '#lib/components/Icon.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
  let composeTab = $derived(data.filters.tab === 'compose');
</script>

<svelte:head><title>{t(locale, 'recipes.title')} · {t(locale, 'site.subtitle')}</title></svelte:head>

<PageHeader
  eyebrow={t(locale, 'module.recipes')}
  title={t(locale, 'recipes.title')}
  description={t(locale, 'recipes.desc')}
  count={data.totalAll}
  countLabel={t(locale, 'common.records')}
>
  <a href="/database/Recipe" class="btn btn-ghost text-[11px]"><Icon name="table" size={13} /> Recipe</a>
  <a href="/database/ItemCompose" class="btn btn-ghost text-[11px]"><Icon name="table" size={13} /> ItemCompose</a>
</PageHeader>

<div class="mb-3 flex flex-wrap gap-1 border-b border-ink-800/80 pb-2">
  <a href="/recipes" class="rounded-t border-b-2 px-3 py-1.5 text-[12px] {!composeTab ? 'border-ember-500 text-ember-300' : 'border-transparent text-ink-400 hover:text-ink-200'}">{t(locale, 'recipes.tab.recipes')} · {data.totalRecipes}</a>
  <a href="/recipes?tab=compose" class="rounded-t border-b-2 px-3 py-1.5 text-[12px] {composeTab ? 'border-gold-500 text-gold-300' : 'border-transparent text-ink-400 hover:text-ink-200'}">{t(locale, 'recipes.tab.compose')} · {data.totalCompose}</a>
</div>

<form method="GET" class="mb-3 flex flex-wrap items-end gap-2 rounded-lg border border-ink-700/70 bg-ink-900/50 p-2.5">
  <input type="hidden" name="tab" value={data.filters.tab} />
  <label class="min-w-[220px] flex-1">
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.search')}</span>
    <input class="input" name="q" value={data.filters.q} placeholder={t(locale, 'recipes.search')} />
  </label>
  {#if data.facets.rareLevels.length}
    <label>
      <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.rarity')}</span>
      <select class="select" name="rare">
        <option value="">{t(locale, 'common.all')}</option>
        {#each data.facets.rareLevels as rare}
          <option value={rare} selected={String(rare) === data.filters.rare}>{rare}★</option>
        {/each}
      </select>
    </label>
  {/if}
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.sort')}</span>
    <select class="select" name="sort">
      <option value="id" selected={data.filters.sort === 'id'}>ID</option>
      <option value="name" selected={data.filters.sort === 'name'}>{t(locale, 'common.name')}</option>
      <option value="rare" selected={data.filters.sort === 'rare'}>{t(locale, 'common.rarity')}</option>
      <option value="rewards" selected={data.filters.sort === 'rewards'}>{t(locale, 'recipes.rewards')}</option>
    </select>
  </label>
  <button class="btn btn-primary h-9" type="submit">{t(locale, 'common.apply')}</button>
  <a class="btn btn-ghost h-9" href={composeTab ? '/recipes?tab=compose' : '/recipes'}>{t(locale, 'common.reset')}</a>
</form>

{#if data.items.length}
  <div class="table-wrap">
    <table class="data-table">
      <thead>
        <tr>
          <th>ID</th>
          <th>{t(locale, 'common.name')}</th>
          <th>{t(locale, 'common.kind')}</th>
          <th>{t(locale, 'common.rarity')}</th>
          <th>{t(locale, 'recipes.rewards')}</th>
          <th>{t(locale, 'recipes.costs')}</th>
          <th>Icon / ID</th>
          <th>{t(locale, 'common.description')}</th>
        </tr>
      </thead>
      <tbody>
        {#each data.items as recipe}
          {@const name = displayName(recipe, locale)}
          {@const description = display(recipe.description, locale)}
          <tr>
            <td class="font-mono text-[11px] text-ink-500">{recipe.id}</td>
            <td>
              <a href={recipe.path} class="link font-medium">{name.text ?? recipe.comment ?? `#${recipe.id}`}</a>
              {#if name.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}
            </td>
            <td><span class:chip-ember={recipe.kind === 'recipe'} class:chip-gold={recipe.kind === 'compose'} class="chip">{recipeKindLabel(locale, recipe.kind)}</span></td>
            <td>{recipe.rareLevel !== null ? `${recipe.rareLevel}★` : '—'}</td>
            <td class="tabular-nums">{recipe.rewards.length}</td>
            <td class="tabular-nums">{recipe.costs?.length ?? recipe.deduct?.length ?? 0}</td>
            <td class="font-mono text-[10px] text-ink-500">{recipe.icon ?? recipe.itemId ?? '—'}</td>
            <td class="max-w-[360px] truncate text-[10px] text-ink-500">{description.text ?? recipe.comment ?? '—'}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <Pagination page={data.page} totalPages={data.totalPages} from={data.from} to={data.to} total={data.total} baseUrl={data.baseUrl} {locale} />
{:else}
  <EmptyState icon="flask" title={t(locale, 'common.noMatch')} />
{/if}
