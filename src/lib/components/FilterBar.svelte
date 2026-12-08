<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    action = '',
    children,
    className = ''
  }: { action?: string; children: Snippet; className?: string } = $props();
</script>

<form method="GET" {action} class="mb-3 flex flex-wrap items-end gap-2 rounded-lg border border-ink-700/70 bg-ink-900/50 p-2.5 {className}">
  {@render children()}
</form>
