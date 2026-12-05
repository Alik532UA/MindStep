<script lang="ts">
    import { t } from "#lib/i18n/typedI18n.ts";
    import type { Room } from "#lib/types/online.ts";
    import Stepper from "#lib/components/ui/Stepper.svelte";

    import type { GameSettingsState } from "#lib/stores/gameSettingsTypes.ts";

    interface Props {
        room: Room;
        canEditSettings: boolean;
        onUpdateSetting: <K extends keyof GameSettingsState>(key: K, value: GameSettingsState[K]) => void;
    }

    let { room, canEditSettings, onUpdateSetting }: Props = $props();

    function updateBoardSize(increment: number) {
        if (!canEditSettings) return;
        const newSize = room.settings.boardSize + increment;
        if (newSize >= 2 && newSize <= 9) {
            onUpdateSetting("boardSize", newSize);
        }
    }

    function updateTurnDuration(increment: number) {
        if (!canEditSettings) return;
        const current = room.settings.turnDuration || 30;
        const newDuration = Math.max(5, Math.min(1000, current + increment));
        onUpdateSetting("turnDuration", newDuration);
    }

    // Обробник зміни через scrubbable (перетягування)
    function handleScrubChange(key: keyof GameSettingsState, val: number) {
        if (!canEditSettings) return;
        onUpdateSetting(key, val);
    }
</script>

<div class="group-box">
    <div class="setting-row">
        <span class="label">{$t("onlineMenu.boardSize")}</span>
        <!-- FIX: Використовуємо Stepper замість ручної розмітки -->
        <Stepper
            value={room.settings.boardSize}
            disabled={!canEditSettings}
            dataTestId="lobby-board-size-control"
            decreaseTestId="board-size-decrease-btn"
            increaseTestId="board-size-increase-btn"
            valueTestId="board-size-value"
            scrubConfig={{ min: 2, max: 9, step: 1 }}
            ondecrement={() => updateBoardSize(-1)}
            onincrement={() => updateBoardSize(1)}
            onchange={(val) => handleScrubChange("boardSize", val)}
        />
    </div>

    <div class="setting-row">
        <span class="label">{$t("onlineMenu.turnDuration")}</span>
        <Stepper
            value={room.settings.turnDuration || 30}
            disabled={!canEditSettings}
            dataTestId="lobby-turn-duration-control"
            decreaseTestId="turn-duration-decrease-btn"
            increaseTestId="turn-duration-increase-btn"
            valueTestId="turn-duration-value"
            scrubConfig={{ min: 5, max: 1000, step: 5 }}
            ondecrement={() => updateTurnDuration(-5)}
            onincrement={() => updateTurnDuration(5)}
            onchange={(val) => handleScrubChange("turnDuration", val)}
        />
    </div>
</div>

<style>
    .group-box {
        background: rgba(0, 0, 0, 0.1);
        border-radius: 12px;
        padding: 4px;
        display: flex;
        flex-direction: column;
        gap: 2px;
    }

    .setting-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 10px 12px;
        background: rgba(255, 255, 255, 0.02);
        border-radius: 8px;
    }

    .label {
        font-weight: 600;
        font-size: 0.9em;
        color: var(--text-secondary);
    }
</style>
