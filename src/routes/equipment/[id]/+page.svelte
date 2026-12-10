<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { displayName, rarityLabel, rarityLevelsLabel } from '#lib/format';
  import DetailHeader from '#lib/components/DetailHeader.svelte';
  import { equipmentPositionLabel } from '#lib/enum-display';
  import { rarityLevels, suitEffects, suitName } from '#lib/equipment-display';
  import DetailBreadcrumb from '#lib/components/DetailBreadcrumb.svelte';
  import EntityPlaceholder from '#lib/components/EntityPlaceholder.svelte';
  import RarityStars from '#lib/components/RarityStars.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
  let setPieces = $derived(data.setPieces ?? []);
  let selectedId = $state<string | number | null>(null);
  let selected = $derived(setPieces.find((piece: any) => piece.id === selectedId) ?? data.equipment);
  let name = $derived(displayName(selected, locale));
  let suit = $derived(selected.suit);
  let setName = $derived(suitName(suit, locale, t(locale, 'equipment.suit')));
  let setLevels = $derived(rarityLevels(setPieces));
  let effects = $derived(suitEffects(suit, locale));

  function select(piece: any) {
    selectedId = piece.id;
    // Keep the URL shareable without a full navigation.
    if (typeof history !== 'undefined') history.replaceState(null, '', piece.path);
  }
</script>

<svelte:head><title>{setName} · {t(locale, 'equipment.title')}</title></svelte:head>

<DetailBreadcrumb
  items={[
    { label: t(locale, 'equipment.title'), href: '/equipment' },
    { label: setName },
    { label: name.text ?? t(locale, 'equipment.title') }
  ]}
/>

<section class="panel p-4 sm:p-5" data-equipment-set-detail={suit?.id ?? ''}>
  <div class="flex items-start gap-3 border-b border-ink-700/60 pb-4">
    <EntityPlaceholder category="equipment" compact className="h-14 w-14 shrink-0" />
    <DetailHeader
      className="min-w-0 flex-1"
      title={setName}
      chips={[
        ...(setLevels.length ? [{ label: rarityLevelsLabel(setLevels), tone: 'gold' as const }] : []),
        { label: `${setPieces.length} ${t(locale, 'equipment.pieces')}` }
      ]}
    />
  </div>

  <section class="mt-4">
    <h2 class="section-title mb-2">{t(locale, 'equipment.setEffects')}</h2>
    {#if effects.length}
      <div class="grid gap-2 sm:grid-cols-2">
        {#each effects as effect}
          <div class="rounded-lg border border-ink-700/70 bg-ink-950/40 p-3">
            <p class="mb-1 text-[10px] font-semibold uppercase tracking-wider text-gold-300">
              {t(locale, effect.required === 2 ? 'equipment.suit2pc' : 'equipment.suit4pc')}
            </p>
            {#each effect.items as item}
              <p class="text-[11px] leading-5 text-ink-400">{item.label}: <span class="text-ink-100">{item.value}</span></p>
            {/each}
          </div>
        {/each}
      </div>
    {:else}
      <p class="text-[11px] text-ink-600">{t(locale, 'common.noData')}</p>
    {/if}
  </section>

  <section class="mt-5">
    <h2 class="section-title mb-2">{t(locale, 'equipment.parts')}</h2>
    <div class="flex gap-2 overflow-x-auto pb-1" role="listbox" aria-label={t(locale, 'equipment.parts')}>
      {#each setPieces as piece}
        {@const pieceName = displayName(piece, locale)}
        <button
          type="button"
          role="option"
          aria-selected={piece.id === selectedId}
          data-equip-part={piece.id}
          class="flex min-h-11 min-w-[112px] shrink-0 items-center gap-1.5 rounded-lg border p-2 text-left transition {piece.id === selectedId
            ? 'border-ember-400 bg-ember-500/10'
            : 'border-ink-700/70 bg-ink-950/40 hover:border-ink-500'}"
          onclick={() => select(piece)}
        >
          <EntityPlaceholder category="equipment" compact className="h-7 w-7 shrink-0" />
          <span class="min-w-0">
          <span class="block text-[9px] text-ink-500">{equipmentPositionLabel(locale, piece.position)}</span>
          <span class="mt-0.5 block truncate text-[11px] text-ink-200">{pieceName.text ?? t(locale, 'equipment.title')}</span>
          <RarityStars levels={[piece.rare]} />
          </span>
        </button>
      {/each}
    </div>

    <div class="mt-3 rounded-lg border border-ink-700/70 bg-ink-950/40 p-3" data-equip-selected>
      <EntityPlaceholder category="equipment" className="mb-2 h-16 w-16" />
      <div class="flex flex-wrap items-center gap-2">
        <h3 class="min-w-0 break-words text-[13px] font-medium text-ink-100">{name.text ?? t(locale, 'equipment.title')}</h3>
        {#if name.fallback}<span class="chip chip-missing">ZH</span>{/if}
        <RarityStars levels={[selected.rare]} />
      </div>
      <div class="mt-2 flex flex-wrap gap-1.5">
        <span class="chip">{t(locale, 'equipment.position')}: {equipmentPositionLabel(locale, selected.position)}</span>
        <span class="chip">{t(locale, 'equipment.star')}: {selected.star ?? '—'}</span>
        <span class="chip">{t(locale, 'equipment.maxLevel')}: {selected.maxLevel ?? '—'}</span>
        <span class="chip chip-jade">{rarityLabel(selected.rare)}</span>
      </div>
      <a class="link mt-2 inline-block text-[11px]" href={selected.path}>{t(locale, 'common.details')}</a>
    </div>
  </section>
</section>
