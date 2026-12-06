<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, displayName } from '#lib/format';
  import Provenance from '#lib/components/Provenance.svelte';
  import JsonBlock from '#lib/components/JsonBlock.svelte';
  import Icon from '#lib/components/Icon.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
  let buff = $derived(data.buff);
  let name = $derived(displayName(buff, locale));
  let description = $derived(display(buff.description, locale));
  let effect = $derived(display(buff.effect, locale));
  let cond = $derived(display(buff.cond, locale));
</script>

<svelte:head><title>{name.text ?? `Buff #${buff.id}`} · {t(locale, 'buffs.title')}</title></svelte:head>

<nav class="mb-3 flex items-center gap-1.5 text-[11px] text-ink-500">
  <a href="/buffs" class="hover:text-ink-200">{t(locale, 'buffs.title')}</a>
  <Icon name="chevron-right" size={11} />
  <span class="text-ink-300">{name.text ?? buff.id}</span>
</nav>

<div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
  <section class="panel p-5">
    <div class="flex flex-wrap items-center gap-2">
      <h1 class="text-2xl font-semibold text-ink-100">{name.text ?? `Buff #${buff.id}`}</h1>
      {#if name.fallback}<span class="chip chip-missing">ZH</span>{/if}
      <span class="chip chip-gold">ID {buff.id}</span>
      {#if buff.dataName}<span class="chip font-mono">{buff.dataName}</span>{/if}
    </div>
    <p class="mt-3 text-[13px] leading-6 text-ink-300">{description.text ?? t(locale, 'common.noData')}</p>
    <div class="mt-4 grid gap-3 sm:grid-cols-2">
      <div class="panel-flat p-3">
        <p class="stat-label">{t(locale, 'buffs.effect')}</p>
        <p class="mt-1 text-sm text-ink-100">{effect.text ?? '—'}</p>
        <p class="mt-1 font-mono text-[10px] text-ink-500">{buff.effect?.key ?? '—'}</p>
      </div>
      <div class="panel-flat p-3">
        <p class="stat-label">{t(locale, 'buffs.condition')}</p>
        <p class="mt-1 text-sm text-ink-100">{cond.text ?? '—'}</p>
        <p class="mt-1 font-mono text-[10px] text-ink-500">{buff.cond?.key ?? '—'}</p>
      </div>
    </div>
    <div class="mt-4">
      <JsonBlock value={buff.raw} {locale} label={`Buff #${buff.id} · raw JSON`} />
    </div>
  </section>
  <aside class="space-y-3">
    <Provenance entity={buff} {locale} />
    <section class="panel-flat p-3">
      <h3 class="mb-2 text-[10px] font-semibold uppercase tracking-wider text-ink-500">Icon</h3>
      <p class="break-all font-mono text-[10px] text-ink-300">{buff.icon ?? '—'}</p>
      <p class="mt-1 text-[10px] text-ink-500">No verified asset mapping. Placeholder only.</p>
    </section>
  </aside>
</div>
