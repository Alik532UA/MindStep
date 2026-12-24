<script lang="ts">
    import { t } from "#lib/i18n/typedI18n.ts";
    import { authService } from "#lib/services/authService.ts";
    import { userStore } from "#lib/stores/authState.svelte.ts";
    import { userProfileStore } from "#lib/stores/authState.svelte.ts";
    import StyledButton from "#lib/components/ui/StyledButton.svelte";
    import PasswordInput from "#lib/components/ui/PasswordInput.svelte";
    import EditableText from "#lib/components/ui/EditableText.svelte";
    import { generateRandomPlayerName } from "#lib/utils/nameGenerator.ts";

    interface Props {
        isDeleteMode?: boolean;
        isChangePasswordMode?: boolean;
        isLoading?: boolean;
        /** `false` — вхід лише через Google: пароля ще немає, а дії підтверджує його вікно. */
        hasPassword?: boolean;
        deletePassword?: string;
        newPassword?: string;
        /**
         * Поточний пароль — для повторної автентифікації перед зміною.
         *
         * Firebase вимагає свіжого входу, і доти цього поля не було зовсім: на
         * сесії, старшій за кілька хвилин, зміна пароля просто відмовляла, а на
         * екрані це виглядало як «кнопка не працює».
         */
        currentPassword?: string;
        onlogout: () => void;
        ontoggleChangePassword: () => void;
        ontoggleDeleteAccount: () => void;
        ondeleteAccount: () => void;
        onchangePassword: () => void;
        oncancelMode: () => void;
    }

    let {
        isDeleteMode = false,
        isChangePasswordMode = false,
        isLoading = false,
        hasPassword = true,
        deletePassword = $bindable(""),
        newPassword = $bindable(""),
        currentPassword = $bindable(""),
        onlogout,
        ontoggleChangePassword,
        ontoggleDeleteAccount,
        ondeleteAccount,
        onchangePassword,
        oncancelMode,
    }: Props = $props();

    function handleNameChange(newName: string) {
        authService.updateNickname(newName);
    }
</script>

<h3 class="title">{$t("ui.auth.titleProfile")}</h3>

<div class="profile-info">
    <div class="info-row">
        <span class="label">{$t("ui.auth.emailLabel2")}</span>
        <span class="value">{userStore.user?.email}</span>
    </div>
    <div class="info-row">
        <span class="label">{$t("ui.auth.nicknameLabel")}</span>
        <EditableText
            value={userProfileStore.profile?.displayName || "Player"}
            canEdit={true}
            onRandom={generateRandomPlayerName}
            onchange={handleNameChange}
            dataTestId="profile-nickname-edit"
        />
    </div>
</div>

{#if !isDeleteMode && !isChangePasswordMode}
    <!-- MAIN PROFILE ACTIONS -->
    <div class="actions">
        <StyledButton
            variant="default"
            onclick={ontoggleChangePassword}
            dataTestId="profile-change-password-btn"
        >
            {$t(hasPassword ? "ui.auth.changePasswordBtn" : "ui.auth.setPasswordBtn")}
        </StyledButton>

        <StyledButton variant="default" onclick={onlogout}>
            {$t("ui.auth.logoutBtn")}
        </StyledButton>

        <StyledButton
            variant="danger"
            onclick={ontoggleDeleteAccount}
            style="margin-top: 10px;"
        >
            {$t("ui.auth.deleteAccountBtn")}
        </StyledButton>
    </div>
{:else if isChangePasswordMode}
    <!-- CHANGE PASSWORD VIEW -->
    <div class="change-password-zone">
        {#if hasPassword}
            <PasswordInput
                id="current-password"
                label={$t("ui.auth.currentPasswordLabel")}
                testId="profile-current-password"
                autocomplete="current-password"
                bind:value={currentPassword}
            />
        {:else}
            <p class="hint-text" data-testid="profile-set-password-hint">
                {$t("ui.auth.setPasswordHint")}
            </p>
        {/if}
        <PasswordInput
            id="new-password"
            label={$t("ui.auth.newPasswordLabel")}
            testId="profile-new-password"
            autocomplete="new-password"
            bind:value={newPassword}
        />
        <div class="actions">
            <StyledButton
                variant="primary"
                onclick={onchangePassword}
                disabled={isLoading || !newPassword || (hasPassword && !currentPassword)}
            >
                {isLoading
                    ? $t("common.loading")
                    : $t("ui.auth.savePasswordBtn")}
            </StyledButton>
            <button class="link-btn" onclick={oncancelMode}>
                {$t("ui.auth.cancelChangePasswordBtn")}
            </button>
        </div>
    </div>
{:else if isDeleteMode}
    <!-- DELETE ACCOUNT CONFIRMATION -->
    <div class="delete-zone">
        <p class="warning-text">
            {$t(hasPassword ? "ui.auth.deleteWarning" : "ui.auth.deleteWarningGoogle")}
        </p>
        {#if hasPassword}
            <PasswordInput
                id="delete-password"
                label={$t("ui.auth.passwordLabel")}
                testId="profile-delete-password"
                autocomplete="current-password"
                variant="danger"
                bind:value={deletePassword}
            />
        {/if}
        <div class="actions">
            <StyledButton
                variant="danger"
                onclick={ondeleteAccount}
                disabled={isLoading || (hasPassword && !deletePassword)}
                dataTestId="profile-delete-confirm"
            >
                {isLoading
                    ? $t("common.loading")
                    : $t(hasPassword ? "ui.auth.confirmDeleteBtn" : "ui.auth.confirmDeleteGoogleBtn")}
            </StyledButton>
            <button class="link-btn" onclick={oncancelMode}>
                {$t("ui.auth.cancelDeleteBtn")}
            </button>
        </div>
    </div>
{/if}

<style>
    .title {
        text-align: center;
        margin: 0;
        color: var(--text-primary);
        font-size: 1.4em;
    }
    .profile-info {
        background: rgba(255, 255, 255, 0.05);
        padding: 16px;
        border-radius: 12px;
        display: flex;
        flex-direction: column;
        gap: 12px;
        align-items: center;
        text-align: center;
    }
    .info-row {
        display: flex;
        flex-direction: column;
        gap: 4px;
        align-items: center;
        width: 100%;
    }
    .info-row .label {
        font-size: 0.8em;
        text-transform: uppercase;
        opacity: 0.7;
    }
    .info-row .value {
        font-weight: bold;
        font-size: 1.1em;
    }

    .actions {
        margin-top: 8px;
        display: flex;
        flex-direction: column;
        gap: 8px;
    }

    .change-password-zone {
        background: rgba(255, 255, 255, 0.05);
        padding: 16px;
        border-radius: 12px;
        margin-top: 10px;
        display: flex;
        flex-direction: column;
        gap: 12px;
    }

    .delete-zone {
        border: var(--global-border-width) solid var(--error-color);
        background: rgba(244, 67, 54, 0.1);
        padding: 16px;
        border-radius: 12px;
        margin-top: 10px;
    }
    .warning-text {
        color: var(--error-color);
        font-size: 0.9em;
        margin: 0 0 12px 0;
        text-align: center;
    }

    .hint-text {
        margin: 0;
        font-size: 0.9em;
        text-align: center;
    }

    .link-btn {
        background: none;
        border: none;
        color: var(--text-accent);
        cursor: pointer;
        font-size: 0.9em;
        text-decoration: underline;
        opacity: 0.8;
        transition: opacity 0.2s;
    }
    .link-btn:hover {
        opacity: 1;
    }
</style>
