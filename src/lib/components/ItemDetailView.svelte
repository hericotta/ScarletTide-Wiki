<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, displayName, rarityLabel } from '#lib/format';
  import { itemTypeLabel } from '#lib/enum-display';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import DetailHeader from '#lib/components/DetailHeader.svelte';
  import Icon from '#lib/components/Icon.svelte';

  let {
    item,
    locale,
    kind,
    linkedItems = []
  }: { item: any; locale: Locale; kind: 'itemdb' | 'source'; linkedItems?: any[] } = $props();

  let isSource = $derived(kind === 'source');
  let name = $derived(isSource ? display(item.names, locale) : displayName(item, locale));
  let description = $derived(display(item.description, locale));
  let backHref = $derived(isSource ? '/items?tab=source' : '/items');
  let backLabel = $derived(isSource ? t(locale, 'items.tab.source') : t(locale, 'items.tab.itemdb'));
</script>

<nav class="mb-3 flex items-center gap-1.5 text-[11px] text-ink-500">
  <a href={backHref} class="hover:text-ink-200">{backLabel}</a>
  <Icon name="chevron-right" size={11} />
  <span class="text-ink-300">{name.text ?? backLabel}</span>
</nav>

<section class="panel p-5">
  <DetailHeader
    title={name.text ?? t(locale, 'items.title')}
    fallback={name.fallback}
    chips={[{ label: isSource ? itemTypeLabel(locale, item.itemType ? String(item.itemType) : null) : itemTypeLabel(locale, item.type) }]}
  />

  <p class="mt-4 whitespace-pre-wrap text-[13px] leading-6 text-ink-300">
    {#if description.text}{description.text}{#if description.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}{:else}<span class="text-ink-500">{t(locale, 'common.noData')}</span>{/if}
  </p>

  <div class="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
    <div class="stat"><p class="stat-label">{t(locale, 'items.itemType')}</p><p class="stat-value text-base">{isSource ? itemTypeLabel(locale, item.itemType ? String(item.itemType) : null) : itemTypeLabel(locale, item.type)}</p></div>
    <div class="stat"><p class="stat-label">{t(locale, 'characters.rarity')}</p><p class="stat-value text-base">{isSource ? rarityLabel(item.rareLevel) : '—'}</p></div>
    <div class="stat"><p class="stat-label">{t(locale, 'common.status')}</p><p class="stat-value text-base">{isSource ? t(locale, 'items.tab.source') : t(locale, 'items.tab.itemdb')}</p></div>
  </div>

  {#if isSource}
    <section class="mt-5 border-t border-ink-800/80 pt-4">
      <h2 class="section-title mb-2">{t(locale, 'items.sourceMatches')}</h2>
      {#if linkedItems.length}
        <div class="grid gap-2 sm:grid-cols-2">
          {#each linkedItems as linked}
            <a href={linked.path} class="panel-flat flex items-center gap-3 p-3 transition hover:border-gold-500/40">
              <span class="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-ink-600 bg-ink-800 text-gold-300"><Icon name="package" size={15} /></span>
              <div class="min-w-0">
                <p class="truncate text-[13px] text-ink-100">{displayName(linked, locale).text ?? t(locale, 'items.title')}</p>
                <p class="text-[10px] text-ink-500">{itemTypeLabel(locale, linked.type)}</p>
              </div>
              <Icon name="arrow-right" size={13} className="ml-auto text-ink-600" />
            </a>
          {/each}
        </div>
      {:else}
        <EmptyState icon="package" title={t(locale, 'items.itemdbOnly')} message={t(locale, 'items.noSourceMatch')} />
      {/if}
    </section>
  {:else}
    <section class="mt-5 border-t border-ink-800/80 pt-4">
      <h2 class="section-title mb-2">{t(locale, 'items.sourceMatches')}</h2>
      {#if item.sourceMatches.length}
        <div class="grid gap-2 sm:grid-cols-2">
          {#each item.sourceMatches as match}
            <a href={match.path} class="panel-flat flex items-center gap-3 p-3 transition hover:border-gold-500/40">
              <span class="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-ink-600 bg-ink-800 text-jade-400"><Icon name="database" size={15} /></span>
              <div class="min-w-0">
                <p class="truncate text-[13px] text-ink-100">{locale === 'vi' && match.nameVi ? match.nameVi : match.name}</p>
                <p class="text-[10px] text-ink-500">{t(locale, 'items.idName')}</p>
              </div>
              <Icon name="arrow-right" size={13} className="ml-auto text-ink-600" />
            </a>
          {/each}
        </div>
      {:else}
        <EmptyState icon="package" title={t(locale, 'items.itemdbOnly')} message={t(locale, 'items.noSourceMatch')} />
      {/if}

      {#if item.candidateMatches.length}
        <h3 class="mb-2 mt-4 text-[11px] font-medium uppercase tracking-wider text-ink-500">{t(locale, 'items.candidateMatches')}</h3>
        <div class="grid gap-2 sm:grid-cols-2">
          {#each item.candidateMatches as match}
            <a href={match.path} class="panel-flat flex items-center gap-3 p-3 transition hover:border-ink-500">
              <span class="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-ink-600 bg-ink-800 text-ink-400"><Icon name="search" size={15} /></span>
              <div class="min-w-0">
                <p class="truncate text-[13px] text-ink-100">{locale === 'vi' && match.nameVi ? match.nameVi : match.name}</p>
                <p class="text-[10px] text-ink-500">{t(locale, 'items.idOnly')}</p>
              </div>
              <Icon name="arrow-right" size={13} className="ml-auto text-ink-600" />
            </a>
          {/each}
        </div>
      {/if}
    </section>
  {/if}
</section>
