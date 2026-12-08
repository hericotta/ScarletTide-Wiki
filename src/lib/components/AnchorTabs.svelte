<script lang="ts">
  let {
    items,
    label,
    active: initialActive = ''
  }: {
    items: Array<{ id: string; label: string }>;
    label: string;
    active?: string;
  } = $props();

  let selected = $state<string | null>(null);
  let active = $derived(selected ?? initialActive ?? items[0]?.id ?? '');
</script>

<nav
  aria-label={label}
  class="sticky top-14 z-10 -mx-4 mb-4 overflow-x-auto border-y border-ink-800/80 bg-ink-950/92 px-3 py-2 backdrop-blur-xl sm:top-16 sm:mx-0 sm:rounded-lg sm:border"
>
  <div class="flex min-w-max items-center gap-1">
    {#each items as item}
      <a
        href={`#${item.id}`}
        aria-current={active === item.id ? 'true' : undefined}
        onclick={() => (selected = item.id)}
        class="inline-flex min-h-11 items-center rounded-md px-3 py-2 text-[12px] font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400 {active === item.id
          ? 'bg-ember-500 text-white shadow-[0_0_14px_rgb(196_29_59/0.25)]'
          : 'text-ink-300 hover:bg-ink-800 hover:text-white'}"
      >
        {item.label}
      </a>
    {/each}
  </div>
</nav>
