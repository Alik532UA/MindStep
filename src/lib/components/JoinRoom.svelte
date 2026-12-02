<script lang="ts">
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import FloatingBackButton from "#lib/components/FloatingBackButton.svelte";
  import EditableText from "#lib/components/ui/EditableText.svelte";
  import StyledButton from "#lib/components/ui/StyledButton.svelte";
  import { t } from "#lib/i18n/typedI18n.ts";
  import { PlayerNameSchema } from "#lib/schemas/onlineSchema.ts";
  import { logService } from "#lib/services/logService.svelte.ts";
  import { roomService } from "#lib/services/roomService.ts";
  import { storageService } from "#lib/services/storage.ts";
  import { generateRandomPlayerName } from "#lib/utils/nameGenerator.ts";
  import { classifyNetProblem } from "#lib/utils/netProblem.ts";

  let playerName = $state("");
  let roomInput = $state("");
  let errorMessage = $state<string | null>(null);
  let isJoining = $state(false);

  /** Extracts a bare room ID even if the user pasted a full lobby/join URL. */
  function extractRoomId(raw: string): string {
    const trimmed = raw.trim();
    if (!trimmed) return "";

    try {
      const parsed = new URL(trimmed);
      const queryRoom = parsed.searchParams.get("roomId");
      if (queryRoom?.trim()) return queryRoom.trim();

      const lobbyMatch = parsed.pathname.match(/\/online\/lobby\/([^/]+)/);
      if (lobbyMatch?.[1]) return lobbyMatch[1].trim();
    } catch {
      // Not a full URL; check relative path pattern or treat as direct ID.
    }

    const relativeMatch = trimmed.match(/\/online\/lobby\/([^/?#]+)/);
    return relativeMatch?.[1]?.trim() || trimmed;
  }

  onMount(() => {
    const storedName = storageService.get("online_playerName");
    if (storedName) {
      playerName = storedName;
    } else {
      playerName = generateRandomPlayerName();
      storageService.set("online_playerName", playerName);
    }

    const initialRoomId = page.url.searchParams.get("roomId");
    if (initialRoomId) {
      roomInput = initialRoomId;
    }
  });

  function handleUpdateName(newName: string) {
    const result = PlayerNameSchema.safeParse(newName);
    if (result.success) {
      playerName = result.data;
      storageService.set("online_playerName", playerName);
      logService.ui(`[JoinRoom] Player name updated to: ${playerName}`);
    } else {
      logService.error(`[JoinRoom] Invalid player name: ${newName}`);
    }
  }

  function handleRandomName(): string {
    const newName = generateRandomPlayerName();
    handleUpdateName(newName);
    return newName;
  }

  async function handleJoinSubmit(event: SubmitEvent) {
    event.preventDefault();
    const roomId = extractRoomId(roomInput);
    if (!roomId) {
      errorMessage = $t("joinRoom.missingRoomId");
      return;
    }

    errorMessage = null;
    isJoining = true;
    try {
      await roomService.joinRoom(
        roomId,
        playerName || generateRandomPlayerName(),
      );
      await goto(resolve("/online/lobby/[roomId]", { roomId }));
    } catch (error) {
      logService.error("[JoinRoom] Failed to join room:", error);
      errorMessage = $t(
        classifyNetProblem(error, {
          fallbackKey: "onlineMenu.errors.joinFailed",
        }).messageKey,
      );
    } finally {
      isJoining = false;
    }
  }
</script>

<div class="join-room-page" data-testid="join-room-container">
  <div class="header-container">
    <FloatingBackButton onclick={() => void goto(resolve('online'))} />
    <h1 data-testid="join-room-title">{$t("joinRoom.title")}</h1>
  </div>

  <div class="join-card">
    <p class="subtitle" data-testid="join-room-text">
      {$t("joinRoom.subtitle")}
    </p>

    <div class="field-group">
      <span class="field-label">{$t("onlineMenu.enterNameTitle")}</span>
      <div class="name-editor-wrapper">
        <EditableText
          bind:value={playerName}
          canEdit={true}
          onRandom={handleRandomName}
          onchange={handleUpdateName}
          placeholder={$t("onlineMenu.enterNamePlaceholder")}
          dataTestId="player-name-input"
        />
      </div>
    </div>

    <form
      class="join-form"
      data-testid="join-room-form"
      onsubmit={handleJoinSubmit}
    >
      <label class="field-label" for="join-room-id-input"
        >{$t("joinRoom.roomIdLabel")}</label
      >
      <input
        id="join-room-id-input"
        data-testid="join-room-id-input"
        class="room-input"
        type="text"
        bind:value={roomInput}
        placeholder={$t("joinRoom.roomIdPlaceholder")}
        autocomplete="off"
      />

      {#if errorMessage}
        <p class="error-banner" role="alert" data-testid="join-room-error">
          {errorMessage}
        </p>
      {/if}

      <div class="actions">
        <StyledButton
          type="submit"
          variant="primary"
          size="large"
          disabled={isJoining}
          dataTestId="join-room-submit-btn"
        >
          {isJoining ? $t("common.loading") : $t("onlineMenu.join")}
        </StyledButton>

        <StyledButton
          type="button"
          variant="menu"
          size="large"
          onclick={() => void goto(resolve('online'))}
          dataTestId="join-browse-rooms-btn"
        >
          {$t("joinRoom.browseRooms")}
        </StyledButton>
      </div>
    </form>
  </div>
</div>

<style>
  .join-room-page {
    width: 100%;
    max-width: 680px;
    margin: 0 auto;
    padding: 1rem;
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
  }

  .header-container {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    margin-bottom: 1.5rem;
    padding: 1rem 3.5rem 0;
  }

  h1 {
    text-align: center;
    color: var(--text-primary);
    margin: 0;
    font-size: clamp(1.5rem, 4vw, 2.25rem);
    font-weight: 800;
  }

  .join-card {
    background: var(--bg-secondary);
    border: 1px solid var(--border-color);
    border-radius: var(--unified-radius, 18px);
    padding: 1.5rem;
    box-shadow: 0 8px 24px var(--shadow-color);
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
    width: 100%;
    box-sizing: border-box;
  }

  .subtitle {
    margin: 0;
    color: var(--text-secondary);
    text-align: center;
    font-size: 1rem;
    line-height: 1.5;
  }

  .field-group,
  .join-form {
    display: flex;
    flex-direction: column;
    gap: 0.625rem;
    width: 100%;
  }

  .field-label {
    color: var(--text-primary);
    font-size: 0.9rem;
    font-weight: 700;
  }

  .name-editor-wrapper {
    background: var(--control-bg);
    border: 1px solid var(--border-color);
    border-radius: 12px;
    padding: 0.5rem 1rem;
    display: flex;
    justify-content: center;
    box-sizing: border-box;
    min-height: 44px;
  }

  .room-input {
    width: 100%;
    min-height: 48px;
    padding: 0.75rem 1rem;
    font-size: 1rem;
    color: var(--text-primary);
    background: var(--control-bg);
    border: 2px solid var(--border-color);
    border-radius: 12px;
    box-sizing: border-box;
    font-family: inherit;
  }

  .room-input:focus-visible {
    outline: 3px solid var(--text-accent);
    outline-offset: 2px;
  }

  .error-banner {
    margin: 0;
    padding: 0.75rem 1rem;
    border-radius: 10px;
    background: var(--error-color);
    color: #fff;
    font-weight: 600;
    font-size: 0.95rem;
  }

  .actions {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    margin-top: 0.5rem;
  }
</style>
