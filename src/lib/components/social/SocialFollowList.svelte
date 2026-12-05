<script lang="ts">
	import { t } from '#lib/i18n/typedI18n.ts';
	import StyledButton from '#lib/components/ui/StyledButton.svelte';
	import Avatar from './Avatar.svelte';
	import Flag from './Flag.svelte';
	import type { PublicProfile } from '#lib/services/social/profilesService.ts';

	interface FollowEntry {
		profile: PublicProfile;
		mutual: boolean;
	}

	interface Props {
		title: string;
		emptyHint: string;
		emptyTestId: string;
		listTestId: string;
		rowTestIdPrefix: string;
		actionTestIdPrefix: string;
		actionLabel: string;
		showMutualBadgeTestId?: boolean;
		entries: FollowEntry[];
		onAction: (targetUid: string) => void;
	}

	let {
		title,
		emptyHint,
		emptyTestId,
		listTestId,
		rowTestIdPrefix,
		actionTestIdPrefix,
		actionLabel,
		showMutualBadgeTestId = false,
		entries,
		onAction
	}: Props = $props();
</script>

<h4 class="follow-list__title">{title}</h4>
{#if entries.length === 0}
	<p class="follow-list__hint" data-testid={emptyTestId}>
		{emptyHint}
	</p>
{:else}
	<ul class="follow-list__items" data-testid={listTestId}>
		{#each entries as entry (entry.profile.uid)}
			<li class="follow-list__item" data-testid="{rowTestIdPrefix}-{entry.profile.uid}-row">
				<Avatar avatar={entry.profile.avatar} />
				<Flag code={entry.profile.country} />
				<span class="follow-list__who">{entry.profile.displayName}</span>
				{#if entry.mutual}
					<span
						class="follow-list__badge"
						data-testid={showMutualBadgeTestId ? `friends-mutual-${entry.profile.uid}-badge` : undefined}
					>
						{$t('social.mutual')}
					</span>
				{/if}
				<StyledButton
					variant="default"
					size="small"
					onclick={() => onAction(entry.profile.uid)}
					dataTestId="{actionTestIdPrefix}-{entry.profile.uid}-btn"
				>
					{actionLabel}
				</StyledButton>
			</li>
		{/each}
	</ul>
{/if}

<style>
	.follow-list__title {
		margin: 12px 0 0;
		font-size: 1.05em;
		color: var(--text-primary);
	}

	.follow-list__hint {
		margin: 0;
		font-size: 0.82em;
		color: var(--text-secondary);
	}

	.follow-list__items {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.follow-list__item {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 44px;
		padding: 4px 8px;
		border-radius: 10px;
		background: rgba(255, 255, 255, 0.05);
	}

	.follow-list__who {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.follow-list__badge {
		flex-shrink: 0;
		font-size: 0.78em;
		font-weight: bold;
		color: var(--text-accent);
	}
</style>
