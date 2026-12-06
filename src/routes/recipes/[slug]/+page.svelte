<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, displayName, formatNumber, recipeKindLabel } from '#lib/format';
  import Provenance from '#lib/components/Provenance.svelte';
  import JsonBlock from '#lib/components/JsonBlock.svelte';
  import CandidateLinks from '#lib/components/CandidateLinks.svelte';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import Icon from '#lib/components/Icon.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
  let recipe = $derived(data.recipe);
  let name = $derived(displayName(recipe, locale));
  let description = $derived(display(recipe.description, locale));
  let costs = $derived(recipe.costs ?? recipe.deduct ?? []);
  let unlockFields = $derived(
    recipe.unlock.length ? ([...new Set(recipe.unlock.flatMap((row: any) => Object.keys(row)))] as string[]) : []
  );
</script>

<svelte:head><title>{name.text ?? recipe.comment ?? `Recipe #${recipe.id}`} · {t(locale, 'recipes.title')}</title></svelte:head>

<nav class="mb-3 flex items-center gap-1.5 text-[11px] text-ink-500">
  <a href="/recipes" class="hover:text-ink-200">{t(locale, 'recipes.title')}</a>
  <Icon name="chevron-right" size={11} />
  <span class="text-ink-300">{name.text ?? recipe.id}</span>
</nav>

<div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
  <section class="space-y-4">
    <div class="panel p-5">
      <div class="flex flex-wrap items-center gap-2">
        <h1 class="text-2xl font-semibold text-ink-100">{name.text ?? recipe.comment ?? `Recipe #${recipe.id}`}</h1>
        {#if name.fallback}<span class="chip chip-missing">ZH</span>{/if}
        <span class="chip chip-gold">{recipeKindLabel(locale, recipe.kind)}</span>
        <span class="chip chip-ember">ID {recipe.id}</span>
        {#if recipe.rareLevel !== null}<span class="chip">{recipe.rareLevel}★</span>{/if}
        {#if recipe.icon}<span class="chip font-mono">{recipe.icon}</span>{/if}
      </div>
      <p class="mt-2 max-w-3xl text-[13px] leading-5 text-ink-300">
        {#if description.text}{description.text}{#if description.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}{:else}<span class="text-ink-500">{t(locale, 'common.noData')}</span>{/if}
      </p>

      <div class="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {#if recipe.kind === 'recipe'}
          <div class="stat"><p class="stat-label">{t(locale, 'common.rarity')}</p><p class="stat-value">{recipe.rareLevel ?? '—'}</p></div>
          <div class="stat"><p class="stat-label">{t(locale, 'recipes.lifeSkill')}</p><p class="stat-value">{recipe.lifeSkillType ?? '—'}</p></div>
          <div class="stat"><p class="stat-label">{t(locale, 'recipes.building')}</p><p class="stat-value">{recipe.building ?? '—'}</p></div>
          <div class="stat"><p class="stat-label">{t(locale, 'recipes.time')}</p><p class="stat-value">{formatNumber(recipe.timeCost)}</p></div>
          <div class="stat"><p class="stat-label">{t(locale, 'recipes.coin')}</p><p class="stat-value">{formatNumber(recipe.coinCost)}</p></div>
          <div class="stat"><p class="stat-label">{t(locale, 'recipes.exp')}</p><p class="stat-value">{formatNumber(recipe.exp)}</p></div>
        {:else}
          <div class="stat"><p class="stat-label">{t(locale, 'recipes.category')}</p><p class="stat-value">{recipe.category ?? '—'}</p></div>
          <div class="stat"><p class="stat-label">{t(locale, 'recipes.mode')}</p><p class="stat-value">{recipe.mode ?? '—'}</p></div>
          <div class="stat"><p class="stat-label">{t(locale, 'recipes.item')}</p><p class="stat-value">{recipe.itemId ?? '—'}</p></div>
          <div class="stat"><p class="stat-label">ItemCompose ID</p><p class="stat-value">{recipe.id}</p></div>
        {/if}
      </div>
    </div>

    {#if recipe.targetCandidates?.length}
      <section class="panel-flat p-3">
        <h2 class="mb-2 text-[10px] font-semibold uppercase tracking-wider text-ink-500">{t(locale, 'recipes.item')}</h2>
        <CandidateLinks candidates={recipe.targetCandidates} {locale} />
      </section>
    {/if}

    <section>
      <h2 class="section-title mb-2">{t(locale, 'recipes.costs')}</h2>
      {#if costs.length}
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>{t(locale, 'common.type')}</th><th>ID</th><th>{t(locale, 'drops.num')}</th><th>{t(locale, 'items.candidateMatches')}</th></tr></thead>
            <tbody>
              {#each costs as cost}
                <tr>
                  <td class="font-mono text-[11px] text-ink-500">{cost.type ?? '—'}</td>
                  <td class="font-mono text-[11px] text-ink-300">{cost.id ?? '—'}</td>
                  <td>{cost.num ?? '—'}</td>
                  <td><CandidateLinks candidates={cost.candidates} {locale} /></td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {:else}
        <EmptyState icon="package" title={t(locale, 'recipes.noCosts')} />
      {/if}
    </section>

    <section>
      <h2 class="section-title mb-2">{t(locale, 'recipes.rewards')}</h2>
      {#if recipe.rewards.length}
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>{t(locale, 'common.type')}</th><th>ID</th><th>{t(locale, 'drops.num')}</th><th>{t(locale, 'items.candidateMatches')}</th></tr></thead>
            <tbody>
              {#each recipe.rewards as reward}
                <tr>
                  <td class="font-mono text-[11px] text-ink-500">{reward.type ?? '—'}</td>
                  <td class="font-mono text-[11px] text-ink-300">{reward.id ?? '—'}</td>
                  <td>{reward.num ?? '—'}</td>
                  <td><CandidateLinks candidates={reward.candidates} {locale} /></td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {:else}
        <EmptyState icon="package" />
      {/if}
    </section>

    <section>
      <h2 class="section-title mb-2">{t(locale, 'recipes.unlock')}</h2>
      {#if recipe.unlock.length}
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                {#each unlockFields as field}
                  <th>{field}</th>
                {/each}
              </tr>
            </thead>
            <tbody>
              {#each recipe.unlock as unlock}
                <tr>
                  {#each unlockFields as field}
                    <td class="font-mono text-[11px] text-ink-300">{unlock[field] ?? '—'}</td>
                  {/each}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        <p class="mt-2 text-[10px] text-ink-500">{t(locale, 'recipes.unlockNote')}</p>
      {:else}
        <p class="text-[12px] text-ink-500">{t(locale, 'common.noData')}</p>
      {/if}
    </section>

    <section>
      <h2 class="section-title mb-2">{t(locale, 'common.rawData')}</h2>
      <JsonBlock value={recipe.raw} {locale} label={`${recipe.kind} #${recipe.id} · raw JSON`} />
    </section>
  </section>

  <aside class="space-y-3">
    <Provenance entity={recipe} {locale} />
    <section class="panel-flat p-3">
      <h3 class="mb-2 text-[10px] font-semibold uppercase tracking-wider text-ink-500">{t(locale, 'common.notes')}</h3>
      <ul class="space-y-2 text-[11px] leading-5 text-ink-400">
        <li>{t(locale, 'recipes.rewardList')}: {recipe.rewards.length} · {t(locale, 'recipes.deductList')}: {costs.length}</li>
        <li>{t(locale, 'common.candidate')} links are ID/name matches, not confirmed material relationships.</li>
        <li>{t(locale, 'common.originalKey')}: <span class="font-mono">{recipe.name?.key ?? '—'}</span></li>
      </ul>
    </section>
  </aside>
</div>
