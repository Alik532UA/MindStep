<script lang="ts">
    interface ButtonOption {
        value?: string | number;
        label: string;
        active?: boolean;
        dataTestId?: string;
        onClick?: () => void;
    }

    interface Props {
        options?: ButtonOption[];
        className?: string;
        /*
         * Обовʼязковий і БЕЗ типового значення: цей проп цілком стає
         * локатором. Типовий `""` давав у DOM `data-testid=""` — назву,
         * що не називає нічого й однакова для кожного місця, де проп
         * забули. Без типового значення забути його не можна:
         * `svelte-check` червоніє на місці виклику.
         */
        dataTestId: string;
    }

    let {
        options = [],
        className = "",
        dataTestId
    }: Props = $props();
</script>

<div class="button-group-container {className}" data-testid={dataTestId}>
    {#each options as option, i (option.dataTestId ?? i)}
        <button
            type="button"
            class="group-btn"
            class:active={option.active}
            data-testid={option.dataTestId}
            onclick={option.onClick}
        >
            {option.label}
        </button>
    {/each}
</div>

<style>
    .button-group-container {
        display: flex;
        flex-wrap: wrap; /* Дозволяємо перенос (для швидкості x1..x2) */
        background: rgba(0, 0, 0, 0.2); /* Темний фон контейнера (як в лобі) */
        padding: 4px;
        border-radius: 12px; /* Загальне скруглення контейнера */
        gap: 4px; /* Відступ між кнопками */
        width: 100%;
        box-sizing: border-box;
        container-type: inline-size;
    }

    .group-btn {
        flex: 1 0 auto; /* Кнопки розтягуються, але можуть переноситись */
        min-width: 40px; /* Мінімальна ширина для зручності */

        background: transparent; /* За замовчуванням прозорі */
        color: var(--text-secondary, #aaa);
        border: none;
        border-radius: 8px; /* Скруглення самих кнопок */

        padding: 8px 12px;
        font-size: 0.95em;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.2s ease;
        text-align: center;
        line-height: 1.2;
    }

    .group-btn:hover {
        background: rgba(255, 255, 255, 0.05);
        color: var(--text-primary, #fff);
    }

    .group-btn.active {
        background: var(--control-selected, #4caf50); /* Активний колір */
        color: var(--control-selected-text, #fff);
        box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
        font-weight: 700;
    }

    /* Адаптивність для дуже малих екранів */
    @container (max-width: 340px) {
        .group-btn {
            padding: 6px 8px;
            font-size: 0.9em;
        }
    }
</style>
