<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, displayName, rarityLabel } from '#lib/format';
  import { formatAttributeType } from '#lib/attribute-registry';
  import { equipmentPositionLabel } from '#lib/enum-display';
  import DetailBreadcrumb from '#lib/components/DetailBreadcrumb.svelte';
  import DetailHeader from '#lib/components/DetailHeader.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
  let equip = $derived(data.equipment);
  let name = $derived(displayName(equip, locale));
</script>

<svelte:head><title>{name.text ?? t(locale, 'equipment.title')} · {t(locale, 'equipment.title')}</title></svelte:head>

<DetailBreadcrumb items={[{ label: t(locale, 'equipment.title'), href: '/equipment' }, { label: name.text ?? t(locale, 'equipment.title') }]} />

<section class="panel p-5">
  <DetailHeader
    title={name.text ?? t(locale, 'equipment.title')}
    fallback={name.fallback}
    chips={[
      { label: rarityLabel(equip.rare), tone: 'jade' },
      { label: `${t(locale, 'equipment.position')}: ${equipmentPositionLabel(locale, equip.position)}` },
      { label: `${t(locale, 'equipment.star')}: ${equip.star ?? '—'}` },
      { label: `${t(locale, 'equipment.maxLevel')}: ${equip.maxLevel ?? '—'}` }
    ]}
  />

  <div class="mt-5 panel-flat p-3">
    <h2 class="mb-2 text-[10px] font-semibold uppercase tracking-wider text-ink-500">{t(locale, 'equipment.suit')}</h2>
    {#if equip.suit}
      <p class="text-[13px] text-ink-100">{display(equip.suit.name, locale).text ?? t(locale, 'equipment.suit')}</p>
      {#if equip.suit.attr2?.length}
        <div class="mt-2 space-y-0.5 text-[10px] text-ink-400">
          <p class="font-medium text-ink-300">{t(locale, 'equipment.suit2pc')}</p>
          {#each equip.suit.attr2 as attr}
            {@const formatted = formatAttributeType(attr.Type, attr.Val, locale)}
            <p>{formatted.label}: <span class="text-ink-100">{formatted.value}</span></p>
          {/each}
        </div>
      {/if}
      {#if equip.suit.attr4?.length}
        <div class="mt-2 space-y-0.5 text-[10px] text-ink-400">
          <p class="font-medium text-ink-300">{t(locale, 'equipment.suit4pc')}</p>
          {#each equip.suit.attr4 as attr}
            {@const formatted = formatAttributeType(attr.Type, attr.Val, locale)}
            <p>{formatted.label}: <span class="text-ink-100">{formatted.value}</span></p>
          {/each}
        </div>
      {/if}
    {:else}
      <p class="text-[11px] text-ink-600">{t(locale, 'common.noData')}</p>
    {/if}
  </div>
</section>
