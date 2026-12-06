<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, displayName } from '#lib/format';
  import PageHeader from '#lib/components/PageHeader.svelte';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import Icon from '#lib/components/Icon.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
</script>

<svelte:head><title>{t(locale, 'buffs.title')} · {t(locale, 'site.subtitle')}</title></svelte:head>

<PageHeader eyebrow={t(locale, 'module.buffs')} title={t(locale, 'buffs.title')} description={t(locale, 'buffs.desc')} count={data.totalAll} countLabel={t(locale, 'common.records')}>
  <a href="/database/Buff" class="btn btn-ghost text-[11px]"><Icon name="table" size={13} /> Buff</a>
</PageHeader>

<form method="GET" class="mb-3 flex flex-wrap items-end gap-2 rounded-lg border border-ink-700/70 bg-ink-900/50 p-2.5">
  <label class="min-w-[220px] flex-1">
    <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'common.search')}</span>
    <input class="input" name="q" value={data.filters.q} placeholder={t(locale, 'buffs.search')} />
  </label>
  <button class="btn btn-primary h-9" type="submit">{t(locale, 'common.apply')}</button>
  <a class="btn btn-ghost h-9" href="/buffs">{t(locale, 'common.reset')}</a>
</form>

{#if data.items.length}
  <div class="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
    {#each data.items as buff}
      {@const name = displayName(buff, locale)}
      {@const desc = display(buff.description, locale)}
      {@const effect = display(buff.effect, locale)}
      {@const cond = display(buff.cond, locale)}
      <a href={buff.path} class="panel-flat group p-3.5 transition hover:border-gold-500/40">
        <div class="flex items-start gap-3">
          <span class="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-gold-500/30 bg-gold-500/5 text-gold-300"><Icon name="shield" size={17} /></span>
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <p class="truncate text-sm font-medium text-ink-100">{name.text ?? `Buff #${buff.id}`}</p>
              {#if name.fallback}<span class="text-[9px] text-ink-500">ZH</span>{/if}
            </div>
            <p class="mt-0.5 font-mono text-[10px] text-ink-500">{buff.dataName ?? `#${buff.id}`}</p>
            <p class="mt-1.5 line-clamp-2 text-[11px] leading-4 text-ink-400">{desc.text ?? t(locale, 'common.noData')}</p>
            <div class="mt-2 flex flex-wrap gap-1">
              {#if effect.text}<span class="chip">{effect.text}</span>{/if}
              {#if cond.text}<span class="chip chip-gold">{cond.text}</span>{/if}
            </div>
          </div>
        </div>
      </a>
    {/each}
  </div>
{:else}
  <EmptyState icon="shield" title={t(locale, 'common.noMatch')} />
{/if}
