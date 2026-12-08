<script lang="ts">
  let {
    filters = [],
    clearHref = '',
    clearLabel = 'Reset'
  }: {
    filters?: Array<{ label: string; value: string; href?: string }>;
    clearHref?: string;
    clearLabel?: string;
  } = $props();
</script>

{#if filters.length}
  <div class="mb-3 flex flex-wrap items-center gap-1.5">
    {#each filters as filter}
      {#if filter.href}
        <a href={filter.href} class="chip chip-gold hover:border-gold-400" title={`${filter.label}: ${filter.value}`}>
          <span class="text-ink-500">{filter.label}</span>
          <span>{filter.value}</span>
          <span class="text-ink-500">×</span>
        </a>
      {:else}
        <span class="chip chip-gold"><span class="text-ink-500">{filter.label}</span><span>{filter.value}</span></span>
      {/if}
    {/each}
    {#if clearHref}<a href={clearHref} class="text-[10px] text-ink-500 underline hover:text-ink-200">{clearLabel}</a>{/if}
  </div>
{/if}
