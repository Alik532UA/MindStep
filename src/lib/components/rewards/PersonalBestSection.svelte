<script lang="ts">
    import EditableText from "#lib/components/ui/EditableText.svelte";
    import { userProfileStore } from "#lib/stores/authState.svelte.ts";
    import { authService } from "#lib/services/authService.ts";
    import NotoEmoji from "#lib/components/NotoEmoji.svelte"; // Імпорт
    import { t } from "#lib/i18n/typedI18n.ts";

    function handleNameChange(newName: string) {
        authService.updateNickname(newName);
    }
</script>

<div class="personal-best-section">
    <div class="pb-card">
        <div class="pb-icon">
            <!-- Заміна SvgIcons на NotoEmoji -->
            <NotoEmoji name="stopwatch" size="60px" />
        </div>
        <div class="pb-info">
            <div class="pb-label">{$t("rewards.personalBestTitle")}</div>
            <div class="pb-value">
                {userProfileStore.profile?.bestTimeScore || 0}
            </div>
            <div class="pb-name">
                <span class="label">{$t("rewards.leaderboardName")}</span>
                <EditableText
                    value={userProfileStore.profile?.displayName || "Player"}
                    canEdit={true}
                    onRandom={() =>
                        `Player ${Math.floor(Math.random() * 1000)}`}
                    onchange={handleNameChange}
                    dataTestId="rewards-leaderboard-name"
                />
            </div>
        </div>
    </div>
</div>

<style>
    .personal-best-section {
        container-type: inline-size;
    }

    /* Стилі залишаються без змін */
    .pb-card {
        background: rgba(255, 255, 255, 0.03);
        border: var(--global-border-width) solid rgba(255, 255, 255, 0.1);
        border-radius: 16px;
        padding: 20px;
        display: flex;
        align-items: center;
        gap: 20px;
    }

    .pb-icon {
        width: 60px;
        height: 60px;
        /* color: gold; - NotoEmoji (color) має свої кольори */
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .pb-info {
        flex: 1;
    }

    .pb-label {
        font-size: 0.9em;
        color: var(--text-secondary);
        text-transform: uppercase;
        letter-spacing: 1px;
    }
    .pb-value {
        font-size: 2.5em;
        font-weight: 800;
        color: var(--text-primary);
        line-height: 1.1;
    }
    .pb-name {
        display: flex;
        align-items: center;
        gap: 10px;
        margin-top: 5px;
        font-size: 0.9em;
    }
    .pb-name .label {
        color: var(--text-secondary);
    }

    @container (max-width: 560px) {
        .pb-card {
            flex-direction: column;
            text-align: center;
        }
        .pb-name {
            justify-content: center;
            flex-direction: column;
            gap: 5px;
        }
    }
</style>
