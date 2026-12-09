<script lang="ts">
  let {
    items,
    label,
    active = $bindable('')
  }: {
    items: Array<{ id: string; label: string }>;
    label: string;
    active?: string;
  } = $props();

  function select(id: string) {
    active = id;
  }

  function onkeydown(event: KeyboardEvent, index: number) {
    const keys = ['ArrowRight', 'ArrowLeft', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % items.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + items.length) % items.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = items.length - 1;
    const id = items[next]?.id;
    if (!id) return;
    active = id;
    const tablist = (event.currentTarget as HTMLElement).closest('[role="tablist"]');
    const button = tablist?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next];
    button?.focus();
  }
</script>

<div
  data-section-tabs
  role="tablist"
  aria-label={label}
  aria-orientation="horizontal"
  class="sticky top-14 z-10 -mx-4 mb-4 overflow-x-auto border-y border-ink-800/80 bg-ink-950/92 px-3 py-2 backdrop-blur-xl sm:top-16 sm:mx-0 sm:rounded-lg sm:border"
>
  <div class="flex min-w-max items-center gap-1">
    {#each items as item, index (item.id)}
      <button
        type="button"
        role="tab"
        id={`tab-${item.id}`}
        aria-selected={active === item.id}
        aria-controls={`panel-${item.id}`}
        tabindex={active === item.id ? 0 : -1}
        onclick={() => select(item.id)}
        onkeydown={(event) => onkeydown(event, index)}
        class="inline-flex min-h-11 items-center rounded-md px-3 py-2 text-[12px] font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-400 {active === item.id
          ? 'bg-ember-500 text-white shadow-[0_0_14px_rgb(196_29_59/0.25)]'
          : 'text-ink-300 hover:bg-ink-800 hover:text-white'}"
      >
        {item.label}
      </button>
    {/each}
  </div>
</div>
