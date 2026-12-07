<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import Icon from './Icon.svelte';

  let {
    items,
    locale
  }: {
    items: Array<{ label: string; href?: string }>;
    locale: Locale;
  } = $props();
</script>

<nav aria-label={t(locale, 'nav.breadcrumb')} class="mb-3">
  <ol class="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-500">
    {#each items as item, index}
      <li class="min-w-0">
        {#if item.href && index < items.length - 1}
          <a href={item.href} class="hover:text-ink-200">{item.label}</a>
        {:else}
          <span class="block max-w-[min(70vw,42rem)] truncate text-ink-300" aria-current={index === items.length - 1 ? 'page' : undefined}>
            {item.label}
          </span>
        {/if}
      </li>
      {#if index < items.length - 1}
        <li aria-hidden="true"><Icon name="chevron-right" size={11} /></li>
      {/if}
    {/each}
  </ol>
</nav>
