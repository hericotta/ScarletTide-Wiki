<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, displayName } from '#lib/format';
  import Provenance from '#lib/components/Provenance.svelte';
  import JsonBlock from '#lib/components/JsonBlock.svelte';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import Icon from '#lib/components/Icon.svelte';

  let {
    item,
    locale,
    kind,
    linkedItems = []
  }: { item: any; locale: Locale; kind: 'itemdb' | 'source'; linkedItems?: any[] } = $props();

  let isSource = $derived(kind === 'source');
  let name = $derived(isSource ? display(item.names, locale) : displayName(item, locale));
  let description = $derived(isSource ? display(item.description, locale) : display(item.description, locale));
  let backHref = $derived(isSource ? '/items?tab=source' : '/items');
  let backLabel = $derived(isSource ? t(locale, 'items.tab.source') : t(locale, 'items.tab.itemdb'));
</script>

<nav class="mb-3 flex items-center gap-1.5 text-[11px] text-ink-500">
  <a href={backHref} class="hover:text-ink-200">{backLabel}</a>
  <Icon name="chevron-right" size={11} />
  <span class="text-ink-300">{name.text ?? item.id}</span>
</nav>

<div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
  <section class="panel p-5">
    <div class="flex flex-wrap items-center gap-2">
      <h1 class="text-2xl font-semibold text-ink-100">{name.text ?? `#${item.id}`}</h1>
      {#if name.fallback}<span class="chip chip-missing">ZH</span>{/if}
      {#if isSource}
        <span class="chip chip-gold">{item.sourceTable}</span>
        <span class="chip">ID {item.sourceId}</span>
      {:else}
        <span class="chip">{item.type}</span>
        <span class="chip">ID {item.id}</span>
      {/if}
      {#if item.name?.vi || item.names?.vi}<span class="chip chip-jade">VI</span>{/if}
    </div>

    <p class="mt-4 whitespace-pre-wrap text-[13px] leading-6 text-ink-300">
      {#if description.text}{description.text}{#if description.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}{:else}<span class="text-ink-500">{t(locale, 'common.noData')}</span>{/if}
    </p>

    <div class="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
      <div class="stat"><p class="stat-label">{t(locale, 'items.itemType')}</p><p class="stat-value text-base">{isSource ? (item.itemType ?? '—') : item.type}</p></div>
      <div class="stat"><p class="stat-label">Rare</p><p class="stat-value text-base">{isSource ? (item.rareLevel ?? '—') : '—'}</p></div>
      <div class="stat"><p class="stat-label">Icon</p><p class="stat-value truncate text-xs">{isSource ? (item.icon ?? '—') : '—'}</p></div>
      <div class="stat"><p class="stat-label">{t(locale, 'common.sourceKey')}</p><p class="stat-value truncate text-[10px]">{isSource ? (item.names?.key ?? '—') : '—'}</p></div>
    </div>

    {#if isSource}
      <section class="mt-5 border-t border-ink-800/80 pt-4">
        <h2 class="section-title mb-2">{t(locale, 'items.sourceMatches')} · item DB</h2>
        {#if linkedItems.length}
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>ID</th><th>{t(locale, 'common.name')}</th><th>{t(locale, 'common.type')}</th><th></th></tr></thead>
              <tbody>
                {#each linkedItems as linked}
                  <tr>
                    <td class="font-mono text-[11px] text-ink-500">{linked.id}</td>
                    <td><a href={linked.path} class="link">{displayName(linked, locale).text ?? '—'}</a></td>
                    <td><span class="chip">{linked.type}</span></td>
                    <td><a href={linked.path} class="text-[11px] text-gold-400">open →</a></td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {:else}
          <p class="text-[11px] text-ink-500">No item-DB record with this numeric ID.</p>
        {/if}
      </section>
    {:else}
      <section class="mt-5 border-t border-ink-800/80 pt-4">
        <h2 class="section-title mb-2">{t(locale, 'items.sourceMatches')}</h2>
        {#if item.sourceMatches.length}
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>{t(locale, 'common.table')}</th><th>ID</th><th>{t(locale, 'common.name')}</th><th>{t(locale, 'common.status')}</th><th></th></tr></thead>
              <tbody>
                {#each item.sourceMatches as match}
                  <tr>
                    <td><span class="chip">{match.table}</span></td>
                    <td class="font-mono text-[11px] text-ink-500">{match.id}</td>
                    <td>{locale === 'vi' && match.nameVi ? match.nameVi : match.name}</td>
                    <td><span class="chip chip-jade">{t(locale, 'items.idName')}</span></td>
                    <td><a href={match.path} class="text-[11px] text-gold-400">open →</a></td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {:else}
          <EmptyState icon="package" title={t(locale, 'items.itemdbOnly')} message={t(locale, 'items.noSourceMatch')} />
        {/if}

        {#if item.candidateMatches.length}
          <h3 class="mb-2 mt-4 text-[11px] font-medium uppercase tracking-wider text-ink-500">{t(locale, 'items.candidateMatches')}</h3>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>{t(locale, 'common.table')}</th><th>ID</th><th>{t(locale, 'common.name')}</th><th>{t(locale, 'common.status')}</th><th></th></tr></thead>
              <tbody>
                {#each item.candidateMatches as match}
                  <tr>
                    <td><span class="chip">{match.table}</span></td>
                    <td class="font-mono text-[11px] text-ink-500">{match.id}</td>
                    <td>{locale === 'vi' && match.nameVi ? match.nameVi : match.name}</td>
                    <td><span class="chip chip-missing">{t(locale, 'items.idOnly')}</span></td>
                    <td><a href={match.path} class="text-[11px] text-gold-400">open →</a></td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {/if}
      </section>
    {/if}

    <div class="mt-5">
      <JsonBlock value={item.raw} {locale} label={isSource ? `${item.sourceTable} #${item.sourceId} · raw JSON` : `Item #${item.id} · raw JSON`} />
    </div>
  </section>

  <aside class="space-y-3">
    <Provenance entity={item} {locale} />
    <section class="panel-flat p-3 text-[11px] text-ink-400">
      <h3 class="mb-2 text-[10px] font-semibold uppercase tracking-wider text-ink-500">Identity</h3>
      {#if isSource}
        <p>{t(locale, 'common.table')}: <span class="font-mono text-ink-300">{item.sourceTable}</span></p>
        <p class="mt-1">ID: <span class="font-mono text-ink-300">{item.sourceId}</span></p>
      {:else}
        <p>Composite key: <span class="font-mono text-ink-300">{item.key}</span></p>
        <p class="mt-1">Type: <span class="text-ink-300">{item.type}</span></p>
      {/if}
    </section>
  </aside>
</div>
