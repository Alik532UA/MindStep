<script lang="ts">
    /**
     * @file Глобальний Error Boundary для перехоплення клієнтських помилок.
     * @description Обгортає контент і показує дебаг-сторінку при падінні.
     * Працює ТІЛЬКИ в dev-режимі.
     *
     * Архітектура:
     * - SoC: Компонент відповідає лише за перехоплення та відображення помилок.
     * - Композиція: Використовується як обгортка для інших компонентів.
     */

    import "#lib/css/components/error-boundary.css";
    import { resolve } from "$app/paths";
    import { browser } from '$app/env';
    import { logService } from "#lib/services/logService.svelte.ts";
    import type { Snippet } from "svelte";

    interface Props {
        children: Snippet;
        /** Чи показувати компактну версію помилки (для віджетів) */
        compact?: boolean;
    }

    let { children, compact = false }: Props = $props();

    /** Чи знаходимося ми в режимі розробки */
    const isDev = import.meta.env.DEV;

    /** Стан кнопки копіювання */
    let copyButtonText = $state("📋 Копіювати");
    let copySuccess = $state(false);

    /**
     * Формує текст помилки для копіювання.
     */
    function getErrorText(error: unknown): string {
        const url = browser ? window.location.href : "";
        const timestamp = new Date().toISOString();
        const message = error instanceof Error ? error.message : String(error);
        const stack = error instanceof Error ? error.stack : undefined;

        return `=== MindStep Error Report ===
Timestamp: ${timestamp}
URL: ${url}
Message: ${message}
${stack ? `\nStack:\n${stack}` : ""}
=============================`;
    }

    /**
     * Копіює текст помилки в буфер обміну.
     */
    async function copyError(error: unknown) {
        try {
            await navigator.clipboard.writeText(getErrorText(error));
            copyButtonText = "✅ Скопійовано!";
            copySuccess = true;

            setTimeout(() => {
                copyButtonText = "📋 Копіювати";
                copySuccess = false;
            }, 2000);
        } catch {
            copyButtonText = "❌ Помилка копіювання";
            setTimeout(() => {
                copyButtonText = "📋 Копіювати";
            }, 2000);
        }
    }

    /**
     * Перезавантажує сторінку.
     */
    function reload() {
        if (browser) {
            window.location.reload();
        }
    }

    /**
     * Переходить на головну сторінку.
     */
    function goHome() {
        if (browser) {
            window.location.href = resolve('/');
        }
    }

    /**
     * Обробник помилки — логування.
     */
    function handleError(error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        const stack = error instanceof Error ? error.stack : undefined;

        // Те саме, що й у `hooks.client.ts`: помилка мусить дійти до буфера
        // звіту, а не лишитися в консолі того, хто дивиться на неї зараз.
        logService.error(`[ErrorBoundary] ${message}`, stack ? { stack } : undefined);
    }
</script>

<svelte:boundary onerror={handleError}>
    {@render children()}

    {#snippet failed(error, reset)}
        {#if compact}
            <div class="error-compact" data-testid="error-boundary-compact">
                <span class="compact-emoji">⚠️</span>
                <div class="compact-content">
                    <span class="compact-title">Віджет недоступний</span>
                    {#if isDev}
                        <span class="compact-message">{error instanceof Error ? error.message : String(error)}</span>
                    {/if}
                </div>
                <button
                    class="compact-reset"
                    onclick={() => reset()}
                    aria-label="Спробувати ще раз"
                    title="Спробувати ще раз">🔄</button
                >
            </div>
        {:else}
            <!-- Error Page -->
            <div class="error-page" data-testid="error-boundary-page">
                <div class="error-container">
                    <!-- Заголовок з емодзі -->
                    <div class="error-header">
                        <span class="error-emoji">💥</span>
                        <h1>Упс! Щось пішло не так</h1>
                    </div>

                    <!-- Статус код -->
                    <div class="error-status">
                        <span class="status-code">ERROR</span>
                    </div>

                    <!-- Dev Section -->
                    {#if isDev}
                        <div class="dev-section" data-testid="dev-error-section">
                            <div class="dev-badge">🛠️ DEV MODE</div>

                            <!-- Повідомлення помилки -->
                            <div class="error-details">
                                <h3>Повідомлення:</h3>
                                <pre class="error-message">{error instanceof Error
                                        ? error.message
                                        : String(error)}</pre>
                            </div>

                            <!-- Стек викликів -->
                            {#if error instanceof Error && error.stack}
                                <div class="error-details">
                                    <h3>Стек викликів:</h3>
                                    <pre class="error-stack">{error.stack}</pre>
                                </div>
                            {/if}
                        </div>
                    {:else}
                        <p class="user-message">
                            Сталася неочікувана помилка в інтерфейсі. Спробуйте натиснути кнопку нижче, щоб відновити роботу.
                        </p>
                    {/if}

                    <!--
                        ЗВІТ — ОДИН НА ОБИДВА РЕЖИМИ, і саме це тут головне.

                        Доти повідомлення, стек і кнопка копіювання жили всередині
                        `{#if isDev}`. У продакшні лишався один рядок «сталася
                        неочікувана помилка», тобто екран не казав НІ КОРИСТУВАЧЕВІ,
                        НІ РОЗРОБНИКОВІ нічого.

                        Ціна названа: вкладка голосу на пристроях Apple падала на
                        `each_key_duplicate`, і у зібраному застосунку Svelte кидає
                        його як `Error("https://svelte.dev/e/…")` — виняток без
                        тексту. Звіт про дефект прийшов як «на Apple видає помилку»,
                        і причину довелося відтворювати підстановкою списку голосів.
                        Один скопійований рядок замінив би весь той шлях.

                        Згорнуто у `<details>`: людині, яка просто хоче повернутися
                        до гри, стек не потрібен на очах.
                    -->
                    <details class="report" data-testid="error-report-panel">
                        <summary>Технічні деталі для звіту</summary>
                        <p class="report-hint">
                            Скопіюйте цей текст і надішліть разом зі скаргою — без
                            нього причину доведеться шукати навмання.
                        </p>
                        <button
                            class="copy-btn"
                            class:success={copySuccess}
                            onclick={() => copyError(error)}
                            data-testid="copy-error-btn"
                        >
                            {copyButtonText}
                        </button>
                        <!--
                            Поле ПОРУЧ, а не замість кнопки: відмова буфера обміну
                            не мусить зʼїдати звіт (BETA-CHECKLIST-v8
                            `BETA-REPORT-FALLBACK`). На iOS `navigator.clipboard`
                            відхиляє запис частіше за інші платформи — тобто саме
                            там, де цей екран і бачили.
                        -->
                        <textarea
                            class="report-text"
                            readonly
                            rows="8"
                            data-testid="error-report-textarea">{getErrorText(error)}</textarea
                        >
                    </details>

                    <!-- Кнопки навігації -->
                    <div class="action-buttons">
                        <button
                            class="action-btn tertiary"
                            onclick={() => reset()}
                        >
                            🔄 Спробувати ще раз
                        </button>
                        <button class="action-btn secondary" onclick={reload}>
                            🔃 Перезавантажити
                        </button>
                        <button class="action-btn primary" onclick={goHome}>
                            🏠 На головну
                        </button>
                    </div>
                </div>
            </div>
        {/if}
    {/snippet}
</svelte:boundary>

<style>
    /* Responsive */
    @media (max-width: 600px) {
        .error-container {
            padding: 1.5rem;
        }

        h1 {
            font-size: 1.4rem;
        }

        .status-code {
            font-size: 1.5rem;
        }

        .action-buttons {
            flex-direction: column;
        }

        .action-btn {
            width: 100%;
            justify-content: center;
        }
    }
</style>
