<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    children,
    columns = 'sm:grid-cols-2 xl:grid-cols-3',
    className = ''
  }: { children: Snippet; columns?: string; className?: string } = $props();
</script>

<div class="grid gap-2.5 {columns} {className}">
  {@render children()}
</div>
