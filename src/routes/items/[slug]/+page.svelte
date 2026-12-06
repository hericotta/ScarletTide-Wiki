<script lang="ts">
  import { displayName } from '#lib/format';
  import type { Locale } from '#lib/i18n';
  import ItemDetailView from '#lib/components/ItemDetailView.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
  let name = $derived(displayName(data.item, locale));
</script>

<svelte:head><title>{name.text ?? data.item.id} · Items</title></svelte:head>
<ItemDetailView item={data.item} {locale} kind="itemdb" />
