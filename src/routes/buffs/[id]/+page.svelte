<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, displayName } from '#lib/format';
  import DetailBreadcrumb from '#lib/components/DetailBreadcrumb.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
  let buff = $derived(data.buff);
  let name = $derived(displayName(buff, locale));
  let description = $derived(display(buff.description, locale));
  let effect = $derived(display(buff.effect, locale));
  let cond = $derived(display(buff.cond, locale));
</script>

<svelte:head><title>{name.text ?? t(locale, 'buffs.title')} · {t(locale, 'buffs.title')}</title></svelte:head>

<DetailBreadcrumb items={[{ label: t(locale, 'buffs.title'), href: '/buffs' }, { label: name.text ?? t(locale, 'buffs.title') }]} />

<section class="panel p-5">
  <div class="flex flex-wrap items-center gap-2">
    <h1 class="text-2xl font-semibold text-ink-100">{name.text ?? t(locale, 'buffs.title')}</h1>
    {#if name.fallback}<span class="chip chip-missing">ZH</span>{/if}
  </div>
  <p class="mt-3 text-[13px] leading-6 text-ink-300">{description.text ?? t(locale, 'common.noData')}</p>
  <div class="mt-4 grid gap-3 sm:grid-cols-2">
    <div class="panel-flat p-3">
      <p class="stat-label">{t(locale, 'buffs.effect')}</p>
      <p class="mt-1 text-sm text-ink-100">{effect.text ?? '—'}</p>
    </div>
    <div class="panel-flat p-3">
      <p class="stat-label">{t(locale, 'buffs.condition')}</p>
      <p class="mt-1 text-sm text-ink-100">{cond.text ?? '—'}</p>
    </div>
  </div>
</section>
