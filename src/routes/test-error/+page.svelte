<script lang="ts">
    import { dev } from "$app/environment";
    import { goto } from "$app/navigation";
    import { resolve } from "$app/paths";
    import { onMount } from "svelte";

    // Синхронна помилка для тестування Error Boundary
    // Викликається під час рендерингу, тому svelte:boundary її перехопить
    function triggerError(): never {
        throw new Error(
            "🧪 Це тестова помилка для перевірки Error Boundary! Все працює коректно.",
        );
    }

    onMount(() => {
        if (!dev) {
            void goto(resolve("/"), { replaceState: true });
        }
    });

    if (dev) {
        // Викликаємо помилку під час ініціалізації скрипта лише у dev
        triggerError();
    }
</script>

{#if dev}
    <h1>Ця сторінка ніколи не відобразиться</h1>
{/if}
