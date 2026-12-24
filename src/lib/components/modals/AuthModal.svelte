<script lang="ts">
    import { authService } from "#lib/services/authService.ts";
    import { userStore } from "#lib/stores/authState.svelte.ts";
    import { modalStateRune } from "#lib/stores/modalState.svelte.ts";
    import { t } from "#lib/i18n/typedI18n.ts";
    import { confirmProblemKey, signInProblemKey, signUpProblemKey } from "#lib/utils/authProblem.ts";
    import UserProfile from "#lib/components/auth/UserProfile.svelte";
    import AuthForms from "#lib/components/auth/AuthForms.svelte";
    import FriendsPanel from "#lib/components/social/FriendsPanel.svelte";
    import StyledButton from "#lib/components/ui/StyledButton.svelte";
    import { socialState } from "#lib/stores/socialState.svelte.ts";

    /*
     * Руни, а не legacy-режим (SVELTE-CORE-v8, анти-патерни).
     *
     * Цей компонент був ЄДИНИМ у проєкті, що лишався в режимі Svelte 4: голі
     * `let` як стан і `$:` як похідне. Доки `userStore` був `writable`, це
     * працювало; після переведення його на `$state` legacy-режим перестав би
     * бачити зміни, бо `$:` перераховується лише від legacy-залежностей.
     *
     * Тобто перехід тут не «заодно», а умова: або обидва в рунах, або обидва в
     * Svelte 4. Змішувати не можна — і саме таке змішування дало б наймовчазніший
     * дефект: вікно входу, яке не оновлюється після входу.
     */
    // Modes: 'auth' (вхід+реєстрація в одному вікні) | 'forgot' (відновлення пароля)
    let authMode = $state<"auth" | "forgot">("auth");
    let isLoading = $state(false);
    let authError = $state("");
    let authInfo = $state("");

    let deletePassword = $state("");
    let newPassword = $state("");
    /** Поточний пароль: без нього Firebase не дає змінити пароль на старій сесії. */
    let currentPassword = $state("");

    let isDeleteMode = $state(false);
    /** Нагороди не збереглися: наступне натискання виходить уже без них. */
    let isLogoutUnsaved = $state(false);
    let isChangePasswordMode = $state(false);
    /**
     * Чи відкритий екран друзів.
     *
     * Стан ЕКРАННИЙ і живе тут, а не в сторі: сховати панель — це не факт про
     * дані, а вибір людини на цю мить. У сторі він означав би, що після
     * перезавантаження модалка «пам'ятає» вкладку, якої ніхто не просив.
     *
     * Панель не показується одразу: профіль, підписки й приватність — це три
     * запити до бази, і робити їх тому, хто відкрив вікно заради виходу з
     * акаунта, не треба.
     */
    let showFriends = $state(false);

    const isAuthorized = $derived(userStore.user && !userStore.user.isAnonymous);
    /** Firebase дописує новий спосіб входу в той самий об'єкт, і руни цього не бачать. */
    let isPasswordCreated = $state(false);
    /** Хто входив лише через Google, пароля не має — питати його нема про що. */
    const hasPassword = $derived(
        isPasswordCreated ||
        !!userStore.user?.providerData.some((p) => p.providerId === "password"),
    );

    async function handleLogin(email: string, password: string) {
        if (!email || !password) return;
        isLoading = true;
        authError = "";
        authInfo = "";
        const success = await authService.loginEmailPassword(email, password);
        isLoading = false;
        if (success) modalStateRune.closeModal();
        else authError = $t(signInProblemKey(authService.lastError));
    }

    async function handleRegister(email: string, password: string) {
        if (!email || !password) return;
        isLoading = true;
        authError = "";
        authInfo = "";
        // У MindStep реєстрація = лінкування анонімного акаунта (збереження прогресу)
        const success = await authService.linkEmailPassword(email, password);
        isLoading = false;
        if (success) modalStateRune.closeModal();
        else authError = $t(signUpProblemKey(authService.lastError));
    }

    /**
     * Вхід через Google.
     *
     * `loginWithGoogle` прив'язує акаунт до наявного анонімного входу, тож
     * рекорд і нагороди не гинуть (див. `authService`). Окремий текст на
     * `auth/operation-not-allowed`: це не поломка, а вимкнений провайдер у
     * консолі Firebase, і «не вдалося» тут відправило б шукати проблему в себе.
     */
    async function handleGoogle() {
        isLoading = true;
        authError = "";
        authInfo = "";
        const success = await authService.loginWithGoogle();
        isLoading = false;
        if (success) {
            modalStateRune.closeModal();
        } else {
            authError =
                authService.lastError === "auth/operation-not-allowed"
                    ? $t("ui.auth.googleOff")
                    : $t(signInProblemKey(authService.lastError));
        }
    }

    async function handleForgot(email: string) {
        if (!email) return;
        isLoading = true;
        authError = "";
        authInfo = "";
        await authService.resetPassword(email);
        isLoading = false;
        // Анти-enumeration (§4): однакове повідомлення незалежно від існування акаунта.
        // Мережа про акаунт нічого не каже, тож про неї можна.
        const problem = signInProblemKey(authService.lastError);
        if (problem === "ui.auth.authFailed") authInfo = $t("ui.auth.resetSent");
        else authError = $t(problem);
    }

    function setAuthMode(m: "auth" | "forgot") {
        authMode = m;
        authError = "";
        authInfo = "";
    }

    async function handleLogout() {
        isLoading = true;
        const done = await authService.logout(isLogoutUnsaved);
        isLoading = false;
        if (!done) {
            isLogoutUnsaved = true;
            return;
        }
        // Соціальна половина екрана більше не наша: профіль і підписки належали
        // тому акаунту, з якого щойно вийшли.
        socialState.reset();
        showFriends = false;
        modalStateRune.closeModal();
    }

    async function handleDeleteAccount() {
        if (hasPassword && !deletePassword) return;
        isLoading = true;
        authError = "";
        const success = await authService.deleteAccount(
            hasPassword ? deletePassword : undefined,
        );
        isLoading = false;
        if (success) {
            modalStateRune.closeModal();
        } else {
            authError = $t(
                confirmProblemKey(authService.lastError, "ui.auth.deleteFailed"),
            );
        }
    }

    async function handleChangePassword() {
        if (!newPassword || (hasPassword && !currentPassword)) return;
        if (newPassword.length < 6) {
            authError = $t("ui.auth.weakPassword");
            return;
        }
        isLoading = true;
        authError = "";
        const success = await authService.changePassword(
            newPassword,
            hasPassword ? currentPassword : undefined,
        );
        isLoading = false;
        if (success) {
            isPasswordCreated = true;
            isChangePasswordMode = false;
            newPassword = "";
            currentPassword = "";
        } else {
            // Найчастіша причина — не той поточний пароль. Мовчазна невдача тут
            // виглядала б як кнопка, що нічого не робить.
            authError = $t(
                confirmProblemKey(
                    authService.lastError,
                    hasPassword ? "ui.auth.authFailed" : "ui.auth.setPasswordFailed",
                ),
            );
        }
    }
</script>

<!-- FIX: Додано data-testid -->
<div class="auth-modal-content" data-testid="auth-modal-panel">
    {#if isAuthorized}
        <UserProfile
            {isDeleteMode}
            {isChangePasswordMode}
            {hasPassword}
            bind:deletePassword
            bind:newPassword
            bind:currentPassword
            {isLoading}
            onlogout={handleLogout}
            ondeleteAccount={handleDeleteAccount}
            onchangePassword={handleChangePassword}
            ontoggleChangePassword={() =>
                (isChangePasswordMode = !isChangePasswordMode)}
            ontoggleDeleteAccount={() => (isDeleteMode = !isDeleteMode)}
            oncancelMode={() => {
                isDeleteMode = false;
                isChangePasswordMode = false;
                deletePassword = "";
                newPassword = "";
                authError = "";
            }}
        />

        {#if authError}
            <p class="action-error" role="alert" data-testid="profile-action-error">
                {authError}
            </p>
        {/if}

        {#if isLogoutUnsaved}
            <p class="logout-unsaved" role="alert" data-testid="logout-unsaved-text">
                {$t("ui.auth.logoutUnsaved")}
            </p>
        {/if}

        {#if !isDeleteMode && !isChangePasswordMode}
            {#if showFriends}
                <FriendsPanel
                    uid={userStore.user?.uid ?? ""}
                    email={userStore.user?.email ?? null}
                />
            {:else}
                <StyledButton
                    variant="default"
                    onclick={() => (showFriends = true)}
                    dataTestId="auth-friends-btn"
                >
                    {$t("social.title")}
                </StyledButton>
            {/if}
        {/if}
    {:else}
        <AuthForms
            mode={authMode}
            loading={isLoading}
            error={authError}
            info={authInfo}
            onlogin={handleLogin}
            onregister={handleRegister}
            onforgot={handleForgot}
            ongoogle={handleGoogle}
            onmode={setAuthMode}
        />
    {/if}
</div>

<style>
    .logout-unsaved {
        margin: 0;
        text-align: center;
    }

    .action-error {
        margin: 0;
        text-align: center;
        color: var(--error-color);
    }

    .auth-modal-content {
        display: flex;
        flex-direction: column;
        gap: 16px;
        width: 100%;
        margin: 0 auto;
        background: transparent;
        box-shadow: none;
        border: none;
        backdrop-filter: none;
        padding: 0;
    }

    /* §2: розширюємо саме auth-модалку до 440px, не чіпаючи інші модалки */
    :global(.base-modal-container[data-testid="auth-modal"]) {
        --responsive-max-width: min(440px, 95vw);
    }
</style>
