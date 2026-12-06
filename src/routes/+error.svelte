<script lang="ts">
  import { page } from '$app/state';
  import { t, type Locale } from '#lib/i18n';
  import Icon from '#lib/components/Icon.svelte';

  let locale = $derived((page.data.locale ?? 'vi') as Locale);
</script>

<svelte:head><title>{page.status === 404 ? t(locale, 'error.notFound') : `Error ${page.status}`} · {t(locale, 'site.subtitle')}</title></svelte:head>

<div class="mx-auto flex max-w-2xl flex-col items-center px-4 py-16 text-center">
  <span class="grid h-14 w-14 place-items-center rounded-xl border border-ember-500/30 bg-ember-500/5 text-ember-300">
    <Icon name="alert" size={24} />
  </span>
  <p class="mt-4 kicker">{page.status}</p>
  <h1 class="mt-1 text-2xl font-semibold text-ink-100">
    {page.status === 404 ? t(locale, 'error.notFound') : page.error?.message ?? `Error ${page.status}`}
  </h1>
  <p class="mt-2 max-w-lg text-[13px] leading-5 text-ink-400">
    {page.status === 404 ? t(locale, 'error.notFoundDesc') : t(locale, 'common.noData')}
  </p>
  <div class="mt-5 flex flex-wrap items-center justify-center gap-2">
    <a href="/" class="btn btn-primary"><Icon name="home" size={15} /> {t(locale, 'error.back')}</a>
    <a href="/search" class="btn btn-ghost"><Icon name="search" size={15} /> {t(locale, 'nav.search')}</a>
  </div>
</div>
