<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, displayName, formatNumber, rarityLabel } from '#lib/format';
  import { equipmentPositionLabel } from '#lib/enum-display';
  import { suitEffects } from '#lib/equipment-display';
  import PageHeader from '#lib/components/PageHeader.svelte';
  import Pagination from '#lib/components/Pagination.svelte';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import EntityPlaceholder from '#lib/components/EntityPlaceholder.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import RarityStars from '#lib/components/RarityStars.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
</script>

<svelte:head><title>{t(locale, 'equipment.title')} · {t(locale, 'site.subtitle')}</title></svelte:head>

<PageHeader eyebrow={t(locale, 'module.equipment')} title={t(locale, 'equipment.title')} description={t(locale, 'equipment.desc')} count={data.totalSets} countLabel={t(locale, 'equipment.sets')}>
  <span class="chip">{formatNumber(data.totalAll)} {t(locale, 'equipment.pieces')}</span>
  {#if data.filters.q || data.filters.position || data.filters.rare}
    <span class="chip chip-gold">{formatNumber(data.matchedPieces)} {t(locale, 'common.records')}</span>
  {/if}
</PageHeader>

<form method="GET" class="mb-4 flex flex-wrap items-end gap-2 rounded-lg border border-ink-700/70 bg-ink-900/50 p-2.5">
  <label class="min-w-[200px] flex-1">
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.search')}</span>
    <input class="input" name="q" value={data.filters.q} placeholder={t(locale, 'equipment.search')} />
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'equipment.position')}</span>
    <select class="select" name="position">
      <option value="">{t(locale, 'common.all')}</option>
      {#each data.facets.positions as position}
        <option value={position} selected={String(position) === data.filters.position}>{equipmentPositionLabel(locale, position)}</option>
      {/each}
    </select>
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'equipment.rare')}</span>
    <select class="select" name="rare">
      <option value="">{t(locale, 'common.all')}</option>
      {#each data.facets.rares as rare}
        <option value={rare} selected={String(rare) === data.filters.rare}>{rarityLabel(rare)}</option>
      {/each}
    </select>
  </label>
  <label>
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.sort')}</span>
    <select class="select" name="sort">
      <option value="id" selected={data.filters.sort === 'id'}>{t(locale, 'equipment.sort.id')}</option>
      <option value="name" selected={data.filters.sort === 'name'}>{t(locale, 'equipment.sort.name')}</option>
      <option value="rare" selected={data.filters.sort === 'rare'}>{t(locale, 'equipment.sort.rare')}</option>
    </select>
  </label>
  <button class="btn btn-primary h-9" type="submit">{t(locale, 'common.apply')}</button>
  <a class="btn btn-ghost h-9" href="/equipment">{t(locale, 'common.reset')}</a>
</form>

{#if data.items.length}
  <div class="space-y-3">
    {#each data.items as set (set.id)}
      {@const effects = suitEffects(set.suit, locale)}
      <article class="panel p-4" data-equipment-set={set.id}>
        <div class="flex flex-wrap items-start gap-3">
          <EntityPlaceholder category="equipment" compact className="h-12 w-12 shrink-0" />
          <div class="min-w-0 flex-1">
            <h2 class="flex min-w-0 flex-wrap items-center gap-2 text-[15px] font-semibold text-ink-100">
              <span class="min-w-0 break-words">{display(set.name, locale).text ?? t(locale, 'equipment.suit')}</span>
              <RarityStars levels={set.rarityLevels} />
            </h2>
            <p class="mt-0.5 text-[11px] text-ink-500">{set.allPieceCount} {t(locale, 'equipment.pieces')} · {set.pieces.length} {t(locale, 'common.records')}</p>
          </div>
          <a href={set.path} class="btn btn-ghost h-8 text-[11px]">{t(locale, 'common.details')}<Icon name="arrow-right" size={12} /></a>
        </div>

        {#if effects.length}
          <div class="mt-3 grid gap-2 sm:grid-cols-2">
            {#each effects as effect}
              <div class="rounded-lg border border-ink-700/70 bg-ink-950/40 p-3">
                <p class="mb-1 text-[10px] font-semibold uppercase tracking-wider text-gold-300">{t(locale, effect.required === 2 ? 'equipment.suit2pc' : 'equipment.suit4pc')}</p>
                {#each effect.items as item}
                  <p class="text-[11px] leading-5 text-ink-400">{item.label}: <span class="text-ink-100">{item.value}</span></p>
                {/each}
              </div>
            {/each}
          </div>
        {:else}
          <p class="mt-3 text-[11px] text-ink-600">{t(locale, 'common.noData')}</p>
        {/if}

        <div class="mt-3 flex flex-wrap gap-1.5">
          {#each set.pieces as piece}
            {@const pieceName = displayName(piece, locale)}
            <a
              href={piece.path}
              data-equip-piece
              class="chip inline-flex items-center gap-1.5 hover:border-gold-500/50 hover:text-ink-100"
              title={`${pieceName.text ?? ''} · ${equipmentPositionLabel(locale, piece.position)}`}
            >
              <span class="text-[9px] text-ink-500">{equipmentPositionLabel(locale, piece.position)}</span>
              <span class="max-w-40 truncate">{pieceName.text ?? t(locale, 'equipment.title')}</span>
              <RarityStars levels={[piece.rare]} />
            </a>
          {/each}
        </div>
      </article>
    {/each}
  </div>
  <Pagination page={data.page} totalPages={data.totalPages} from={data.from} to={data.to} total={data.total} baseUrl={data.baseUrl} {locale} />
{:else}
  <EmptyState icon="sword" title={t(locale, 'common.noMatch')} />
{/if}
