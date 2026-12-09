<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, displayName } from '#lib/format';
  import DetailBreadcrumb from '#lib/components/DetailBreadcrumb.svelte';
  import DetailHeader from '#lib/components/DetailHeader.svelte';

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
  <DetailHeader
    title={name.text ?? t(locale, 'buffs.title')}
    fallback={name.fallback}
    description={description.text ?? t(locale, 'common.noData')}
  />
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
