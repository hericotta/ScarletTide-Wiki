<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, displayName, rarityLabel } from '#lib/format';
  import Icon from '#lib/components/Icon.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
  let equip = $derived(data.equipment);
  let name = $derived(displayName(equip, locale));
</script>

<svelte:head><title>{name.text ?? t(locale, 'equipment.title')} · {t(locale, 'equipment.title')}</title></svelte:head>

<nav class="mb-3 flex items-center gap-1.5 text-[11px] text-ink-500">
  <a href="/equipment" class="hover:text-ink-200">{t(locale, 'equipment.title')}</a>
  <Icon name="chevron-right" size={11} />
  <span class="text-ink-300">{name.text ?? t(locale, 'equipment.title')}</span>
</nav>

<section class="panel p-5">
  <div class="flex flex-wrap items-center gap-2">
    <h1 class="text-2xl font-semibold text-ink-100">{name.text ?? t(locale, 'equipment.title')}</h1>
    {#if name.fallback}<span class="chip chip-missing">ZH</span>{/if}
    <span class="chip chip-jade">{rarityLabel(equip.rare)}</span>
  </div>
  <div class="mt-2 flex flex-wrap gap-2 text-[11px]">
    <span class="chip">Position {equip.position ?? '—'}</span>
    <span class="chip">Star {equip.star ?? '—'}</span>
    <span class="chip">Max Lv {equip.maxLevel ?? '—'}</span>
  </div>

  <div class="mt-5 panel-flat p-3">
    <h2 class="mb-2 text-[10px] font-semibold uppercase tracking-wider text-ink-500">{t(locale, 'equipment.suit')}</h2>
    {#if equip.suit}
      <p class="text-[13px] text-ink-100">{display(equip.suit.name, locale).text ?? t(locale, 'equipment.suit')}</p>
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
</section>
