<script lang="ts">
  let {
    label,
    min = 1,
    max = 1,
    step = 1,
    value = $bindable(1),
    hint = '',
    id = 'range-control'
  }: {
    label: string;
    min?: number;
    max?: number;
    step?: number;
    value?: number;
    hint?: string;
    id?: string;
  } = $props();
</script>

<div class="rounded-lg border border-ink-700/70 bg-ink-850/70 p-2.5">
  <div class="flex items-center justify-between gap-2">
    <label class="text-[10px] font-semibold uppercase tracking-wider text-ink-400" for={id}>{label}</label>
    <span class="chip chip-gold font-mono text-[10px]">{value}</span>
  </div>
  <input
    {id}
    class="mt-2 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-ink-700 accent-gold-500"
    type="range"
    {min}
    {max}
    {step}
    bind:value
  />
  <div class="mt-1 flex justify-between text-[9px] text-ink-600">
    <span>{min}</span>
    {#if hint}<span class="truncate px-2 text-ink-500">{hint}</span>{/if}
    <span>{max}</span>
  </div>
</div>
