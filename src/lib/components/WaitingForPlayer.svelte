<script lang="ts">
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import FloatingBackButton from "#lib/components/FloatingBackButton.svelte";
  import StyledButton from "#lib/components/ui/StyledButton.svelte";
  import { t } from "#lib/i18n/typedI18n.ts";
  import { roomService } from "#lib/services/roomService.ts";
  import { logService } from "#lib/services/logService.svelte.ts";
  import type { Room } from "#lib/types/online.ts";

  let roomId = $state("");
  let room = $state<Room | null>(null);
  let isLoading = $state(false);
  let copied = $state(false);

  onMount(async () => {
    const queryRoom = page.url.searchParams.get("roomId")?.trim() || "";
    roomId = queryRoom;
    if (!queryRoom) return;

    isLoading = true;
    try {
      room = await roomService.getRoom(queryRoom);
    } catch (error) {
      logService.error("[WaitingForPlayer] Failed to load room:", error);
    } finally {
      isLoading = false;
    }
  });

  async function handleCopyId() {
    if (!roomId || typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(roomId);
      copied = true;
      setTimeout(() => {
        copied = false;
      }, 2000);
    } catch (error) {
      logService.error("[WaitingForPlayer] Failed to copy room ID:", error);
    }
  }
</script>

<div class="waiting-page" data-testid="waiting-room-container">
  <div class="header-container">
    <FloatingBackButton onclick={() => void goto(resolve('online'))} />
    <h1 data-testid="waiting-room-title">{$t("waitingForPlayer.title")}</h1>
  </div>

  <div class="waiting-card">
    {#if isLoading}
      <p class="status-text" data-testid="waiting-loading-status">{$t("common.loading")}</p>
    {:else if roomId}
      <p class="subtitle">{$t("waitingForPlayer.subtitle")}</p>
      {#if room}
        <p class="room-name" data-testid="waiting-room-status">
          {room.name} ({Object.keys(room.players).length}/2)
        </p>
      {/if}
      <div class="id-row">
        <code class="room-code" data-testid="waiting-room-id-value">{roomId}</code>
        <StyledButton
          type="button"
          variant="info"
          size="default"
          onclick={handleCopyId}
          dataTestId="waiting-copy-id-btn"
        >
          {copied ? $t("onlineMenu.lobby.linkCopied") : $t("onlineMenu.lobby.copyLink")}
        </StyledButton>
      </div>
      <div class="actions">
        <StyledButton
          type="button"
          variant="primary"
          size="large"
          onclick={() => void goto(resolve("/online/lobby/[roomId]", { roomId }))}
          dataTestId="waiting-open-room-btn"
        >
          {$t("waitingForPlayer.openRoom")}
        </StyledButton>
        <StyledButton
          type="button"
          variant="menu"
          size="large"
          onclick={() => void goto(resolve('online'))}
          dataTestId="waiting-room-lobby-btn"
        >
          {$t("waitingForPlayer.goToLobby")}
        </StyledButton>
      </div>
    {:else}
      <p class="subtitle" data-testid="waiting-empty-status">{$t("waitingForPlayer.noRoomSelected")}</p>
      <div class="actions">
        <StyledButton
          type="button"
          variant="primary"
          size="large"
          onclick={() => void goto(resolve('online'))}
          dataTestId="waiting-empty-lobby-btn"
        >
          {$t("waitingForPlayer.goToLobby")}
        </StyledButton>
      </div>
    {/if}
  </div>
</div>

<style>
  .waiting-page {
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

  .waiting-card {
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

  .subtitle,
  .status-text,
  .room-name {
    margin: 0;
    color: var(--text-primary);
    text-align: center;
    font-size: 1rem;
    line-height: 1.5;
  }

  .subtitle {
    color: var(--text-secondary);
  }

  .id-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 0.75rem;
  }

  .room-code {
    padding: 0.65rem 1rem;
    border-radius: 10px;
    background: var(--control-bg);
    border: 1px solid var(--border-color);
    color: var(--text-primary);
    font-family: var(--font-family-monospace, monospace);
    font-size: 1rem;
    word-break: break-all;
  }

  .actions {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
</style>
