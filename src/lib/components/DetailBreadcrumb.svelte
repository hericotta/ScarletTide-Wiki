<script lang="ts">
  import Icon from './Icon.svelte';

  let {
    items
  }: {
    items: Array<{ label: string; href?: string }>;
  } = $props();
</script>

<nav aria-label="Breadcrumb" class="mb-3 flex items-center gap-1.5 text-[11px] text-ink-500">
  {#each items as item, index (index)}
    {#if index > 0}<Icon name="chevron-right" size={11} />{/if}
    {#if item.href}
      <a href={item.href} class="hover:text-ink-200">{item.label}</a>
    {:else}
      <span
        class={index === items.length - 1 ? 'text-ink-300' : 'text-ink-500'}
        aria-current={index === items.length - 1 ? 'page' : undefined}>{item.label}</span
      >
    {/if}
  {/each}
</nav>
