<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, displayName, formatNumber, rarityLabel } from '#lib/format';
  import Provenance from '#lib/components/Provenance.svelte';
  import JsonBlock from '#lib/components/JsonBlock.svelte';
  import Icon from '#lib/components/Icon.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
  let equip = $derived(data.equipment);
  let name = $derived(displayName(equip, locale));
</script>

<svelte:head><title>{name.text ?? `Equip #${equip.id}`} · {t(locale, 'equipment.title')}</title></svelte:head>

<nav class="mb-3 flex items-center gap-1.5 text-[11px] text-ink-500">
  <a href="/equipment" class="hover:text-ink-200">{t(locale, 'equipment.title')}</a>
  <Icon name="chevron-right" size={11} />
  <span class="text-ink-300">{name.text ?? equip.id}</span>
</nav>

<div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
  <section class="panel p-5">
    <div class="flex flex-wrap items-center gap-2">
      <h1 class="text-2xl font-semibold text-ink-100">{name.text ?? `Equip #${equip.id}`}</h1>
      {#if name.fallback}<span class="chip chip-missing">ZH</span>{/if}
      <span class="chip chip-jade">{rarityLabel(equip.rare)}</span>
      <span class="chip">ID {equip.id}</span>
    </div>
    <div class="mt-2 flex flex-wrap gap-2 text-[11px]">
      <span class="chip">Position {equip.position ?? '—'}</span>
      <span class="chip">Star {equip.star ?? '—'}</span>
      <span class="chip">Group {equip.group ?? '—'}</span>
      <span class="chip">Max Lv {equip.maxLevel ?? '—'}</span>
      <span class="chip font-mono">{equip.icon ?? '—'}</span>
    </div>

    <div class="mt-5 grid gap-3 sm:grid-cols-2">
      <div class="panel-flat p-3">
        <h2 class="mb-2 text-[10px] font-semibold uppercase tracking-wider text-ink-500">{t(locale, 'equipment.mainAttrs')}</h2>
        {#if equip.mainAttrs.length}
          <div class="flex flex-wrap gap-1.5">
            {#each equip.mainAttrs as attr}
              <span class="chip font-mono">ID {attr.id}</span>
            {/each}
          </div>
          <p class="mt-2 text-[10px] text-ink-500">Raw references from `Equip.MainAttrs`. Attribute semantics are not inferred.</p>
        {:else}
          <p class="text-[11px] text-ink-600">{t(locale, 'common.noData')}</p>
        {/if}
      </div>

      <div class="panel-flat p-3">
        <h2 class="mb-2 text-[10px] font-semibold uppercase tracking-wider text-ink-500">{t(locale, 'equipment.suit')}</h2>
        {#if equip.suit}
          <p class="text-[13px] text-ink-100">{display(equip.suit.name, locale).text ?? `Suit #${equip.suit.id}`}</p>
          <p class="mt-1 text-[10px] text-ink-500">ID {equip.suit.id} · {equip.suit.icon ?? '—'}</p>
          {#if equip.suit.attr2?.length}
            <div class="mt-2 text-[10px] text-ink-400">2-piece: {JSON.stringify(equip.suit.attr2)}</div>
          {/if}
          {#if equip.suit.attr4?.length}
            <div class="mt-1 text-[10px] text-ink-400">4-piece: {JSON.stringify(equip.suit.attr4)}</div>
          {/if}
        {:else}
          <p class="text-[11px] text-ink-600">{t(locale, 'common.noData')}</p>
        {/if}
      </div>
    </div>

    <div class="mt-4">
      <h2 class="section-title mb-2">Equip raw fields</h2>
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div class="stat"><p class="stat-label">BaseExp</p><p class="stat-value">{formatNumber(equip.raw.BaseExp)}</p></div>
        <div class="stat"><p class="stat-label">CoinCost</p><p class="stat-value">{formatNumber(equip.raw.CoinCost)}</p></div>
        <div class="stat"><p class="stat-label">Rare</p><p class="stat-value">{equip.raw.Rare ?? '—'}</p></div>
        <div class="stat"><p class="stat-label">Suit</p><p class="stat-value">{equip.raw.Suit ?? '—'}</p></div>
      </div>
    </div>

    <div class="mt-4">
      <JsonBlock value={equip.raw} {locale} label={`Equip #${equip.id} · raw JSON`} />
    </div>
  </section>

  <aside class="space-y-3">
    <Provenance entity={equip} {locale} />
    <section class="panel-flat p-3">
      <h3 class="mb-2 text-[10px] font-semibold uppercase tracking-wider text-ink-500">Localization</h3>
      <p class="text-[11px] text-ink-400">{t(locale, 'common.sourceKey')}: <span class="font-mono text-ink-300">{equip.name.key ?? '—'}</span></p>
      <p class="mt-1 text-[11px] text-ink-400">VI: {#if equip.name.vi}<span class="text-jade-400">translated</span>{:else}<span class="text-ink-600">missing</span>{/if}</p>
    </section>
  </aside>
</div>
