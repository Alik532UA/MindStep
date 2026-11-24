<script lang="ts">
  import { dev } from "$app/environment";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import MainMenuV2 from "$lib/components/MainMenuV2.svelte";
  import { onMount } from "svelte";

  onMount(() => {
    if (!dev) {
      void goto(resolve("/"), { replaceState: true });
    }
  });
</script>

{#if dev}
  <MainMenuV2 />
{/if}
