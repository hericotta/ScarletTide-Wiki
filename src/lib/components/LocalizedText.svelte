<script lang="ts">
  import { display, translationSourceLabel, type Localized } from '#lib/format';
  import { t, type Locale } from '#lib/i18n';

  let {
    value,
    locale,
    class: className = '',
    missing = '—'
  }: { value: Localized | null | undefined; locale: Locale; class?: string; missing?: string } = $props();

  let rendered = $derived(display(value, locale));
  let badge = $derived((rendered.resolvedLocale ?? 'zh').split('-')[0].toUpperCase());
  let source = $derived(
    value?.translationSources?.[locale] ??
      (locale === 'vi' ? value?.viSource : locale === 'en' ? value?.enSource : null)
  );
  let sourceLabel = $derived(translationSourceLabel(locale, source));
</script>

{#if rendered.text}
  <span class={className} title={sourceLabel || undefined}>{rendered.text}</span>
  {#if rendered.fallback}
    <span class="ml-1.5 inline-block rounded border border-dashed border-ink-500 px-1 py-0 align-middle text-[9px] uppercase tracking-wide text-ink-500" title={t(locale, 'common.fallback')}>{badge}</span>
  {/if}
{:else}
  <span class="text-ink-500" title={missing}>{missing}</span>
{/if}
