<script lang="ts">
    import { storageService } from "#lib/services/storage.ts";
    import { modalStateRune } from "#lib/stores/modalState.svelte.ts";
    import StyledButton from "#lib/components/ui/StyledButton.svelte";
    import EditableText from "#lib/components/ui/EditableText.svelte";
    import ToggleButton from "#lib/components/ToggleButton.svelte";
    import { t } from "#lib/i18n/typedI18n.ts";
    import { generateRandomPlayerName } from "#lib/utils/nameGenerator.ts";
    import { goto } from "$app/navigation";
    import { resolve } from "$app/paths";
    import { logService } from "#lib/services/logService.svelte.ts";

    import { roomService } from "#lib/services/roomService.ts";

    let roomName = $state("");
    let isPrivate = $state(false);
    let isCreating = $state(false);

    /**
     * Генерує випадкову назву для кімнати
     */
    function handleRandomRoomName() {
        const adjectives = ["Cool", "Epic", "Fast", "Smart", "Dark", "Neon"];
        const nouns = ["Room", "Battle", "Maze", "Arena", "Step", "Game"];
        const randomName = `${adjectives[Math.floor(Math.random() * adjectives.length)]} ${nouns[Math.floor(Math.random() * nouns.length)]} ${Math.floor(Math.random() * 100)}`;
        roomName = randomName;
        return randomName;
    }

    async function handleCreate() {
        if (!roomName.trim()) return;
        
        isCreating = true;
        
        const playerName = storageService.get("online_playerName") || generateRandomPlayerName();

        try {
            const roomId = await roomService.createRoom(playerName, isPrivate, roomName);
            modalStateRune.closeModal();
            goto(resolve(`online/lobby/${roomId}`));
        } catch(e) {
            logService.error("[CreateRoomModal] Failed to create room:", e);
        } finally {
            isCreating = false;
        }
    }
</script>

<div class="create-room-form">
    <h2>{$t("onlineMenu.createRoomTitle")}</h2>
    
    <div class="field">
        <label for="room-name">{$t("onlineMenu.roomName")}</label>
        <EditableText 
            bind:value={roomName} 
            onRandom={handleRandomRoomName}
            onchange={(v) => roomName = v}
            placeholder={$t("onlineMenu.roomNamePlaceholder")}
            dataTestId="room-name-input"
        />
    </div>

    <div class="field">
        <ToggleButton
            label={$t("onlineMenu.privateRoom")}
            bind:checked={isPrivate}
            ontoggle={() => (isPrivate = !isPrivate)}
            dataTestId="private-room-toggle"
        />
    </div>

    <div class="actions">
        <StyledButton 
            variant="primary" 
            onclick={handleCreate} 
            disabled={isCreating || !roomName}
            dataTestId="create-room-confirm-btn"
        >
            {isCreating ? $t("common.loading") : $t("onlineMenu.create")}
        </StyledButton>
    </div>
</div>

<style>
    .create-room-form {
        padding: 20px;
        display: flex;
        flex-direction: column;
        gap: 20px;
    }
    .field {
        display: flex;
        flex-direction: column;
        gap: 8px;
    }
    label {
        font-weight: bold;
        color: var(--text-secondary);
    }
    .actions {
        display: flex;
        justify-content: flex-end;
    }
</style>
