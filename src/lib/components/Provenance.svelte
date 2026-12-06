<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { translationSourceLabel } from '#lib/format';
  import Icon from './Icon.svelte';

  let { entity, locale }: { entity: any; locale: Locale } = $props();
  let provenance = $derived(entity?.provenance ?? {});
  let table = $derived(provenance.sourceTable ?? null);
  let rawTableHref = $derived(table ? `/database/${encodeURIComponent(table)}` : null);
  let translationSources = $derived(
    [...new Set([
      entity?.name?.viSource,
      entity?.names?.viSource,
      entity?.description?.viSource,
      entity?.titleValue?.viSource,
      entity?.textValue?.viSource
    ].filter(Boolean))]
  );
</script>

<div class="panel-flat p-3 text-[11px] text-ink-400">
  <div class="mb-2 flex items-center gap-2 text-ink-300">
    <Icon name="git" size={14} />
    <span class="font-medium uppercase tracking-wider">{t(locale, 'common.provenance')}</span>
  </div>
  <dl class="grid gap-x-4 gap-y-1 sm:grid-cols-2">
    <div class="flex justify-between gap-2 border-b border-ink-800/70 py-1">
      <dt>{t(locale, 'common.file')}</dt>
      <dd class="truncate text-right font-mono text-[10px] text-ink-300">{provenance.sourceFile ?? '—'}</dd>
    </div>
    <div class="flex justify-between gap-2 border-b border-ink-800/70 py-1">
      <dt>{t(locale, 'common.table')}</dt>
      <dd class="font-mono text-ink-300">{table ?? '—'}</dd>
    </div>
    <div class="flex justify-between gap-2 border-b border-ink-800/70 py-1">
      <dt>{t(locale, 'common.originalId')}</dt>
      <dd class="font-mono text-ink-300">{provenance.originalId ?? '—'}</dd>
    </div>
    <div class="flex justify-between gap-2 border-b border-ink-800/70 py-1">
      <dt>{t(locale, 'common.row')}</dt>
      <dd class="font-mono text-ink-300">{provenance.row !== undefined ? provenance.row + 1 : '—'}</dd>
    </div>
  </dl>
  {#if translationSources.length}
    <div class="mt-2 border-t border-ink-800/70 pt-2">
      <p class="mb-1 text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'admin.translation')}</p>
      <div class="flex flex-wrap gap-1">
        {#each translationSources as source}
          <span class="chip text-[9px]">{translationSourceLabel(locale, source)}</span>
        {/each}
      </div>
    </div>
  {/if}
  {#if rawTableHref}
    <a href={rawTableHref} class="mt-2 inline-flex items-center gap-1 text-[10px] text-gold-400 hover:text-gold-300">
      <Icon name="table" size={11} />
      {t(locale, 'common.viewRawTable')}
    </a>
  {/if}
</div>
