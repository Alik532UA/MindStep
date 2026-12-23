<script lang="ts">
	import { t } from '#lib/i18n/typedI18n.ts';
	import StyledButton from '#lib/components/ui/StyledButton.svelte';
	import Avatar from './Avatar.svelte';
	import Flag from './Flag.svelte';
	import { socialState } from '#lib/stores/socialState.svelte.ts';

	interface Props {
		uid: string;
	}

	let { uid }: Props = $props();
	let queryEmail = $state('');
</script>

<h4 class="search-section__title">{$t('social.searchTitle')}</h4>
<p class="search-section__hint">{$t('social.searchHint')}</p>
<div class="search-section__row">
	<input
		class="search-section__input"
		type="email"
		bind:value={queryEmail}
		placeholder={$t('social.searchPlaceholder')}
		data-testid="friends-search-input"
	/>
	<StyledButton
		variant="default"
		onclick={() => void socialState.search(queryEmail)}
		dataTestId="friends-search-btn"
	>
		{$t('social.searchBtn')}
	</StyledButton>
</div>

{#if socialState.searchFailed}
	<p class="search-section__hint" role="alert" data-testid="friends-search-error">{$t('social.errorOther')}</p>
{:else if socialState.found.length === 0}
	<p class="search-section__hint" data-testid="friends-nobody-hint">{$t('social.nobody')}</p>
{:else}
	<ul class="search-section__list" data-testid="friends-found-list">
		{#each socialState.found as person (person.uid)}
			<li class="search-section__item" data-testid="friends-found-{person.uid}-row">
				<Avatar avatar={person.avatar} />
				<Flag code={person.country} />
				<span class="search-section__who">{person.displayName}</span>
				{#if person.uid !== uid}
					<StyledButton
						variant={socialState.follows(person.uid) ? 'default' : 'primary'}
						size="small"
						onclick={() =>
							socialState.follows(person.uid)
								? void socialState.remove(uid, person.uid)
								: void socialState.add(uid, person.uid)}
						dataTestId="friends-follow-{person.uid}-btn"
					>
						{socialState.follows(person.uid) ? $t('social.unfollow') : $t('social.follow')}
					</StyledButton>
				{/if}
			</li>
		{/each}
	</ul>
{/if}

{#if socialState.error}
	<p class="search-section__error" role="alert" data-testid="friends-error-text">
		{socialState.error === 'permission-denied'
			? $t('social.errorNotAllowed')
			: $t('social.errorOther')}
	</p>
{/if}

<style>
	.search-section__title {
		margin: 12px 0 0;
		font-size: 1.05em;
		color: var(--text-primary);
	}

	.search-section__hint {
		margin: 0;
		font-size: 0.82em;
		color: var(--text-secondary);
	}

	.search-section__row {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.search-section__input {
		min-height: 44px;
		padding: 0 10px;
		border: var(--global-border-width) solid color-mix(in srgb, var(--text-primary) 25%, transparent);
		border-radius: 10px;
		background: rgba(255, 255, 255, 0.05);
		color: var(--text-primary);
		font: inherit;
		flex: 1;
		min-width: 0;
	}

	.search-section__list {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.search-section__item {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 44px;
		padding: 4px 8px;
		border-radius: 10px;
		background: rgba(255, 255, 255, 0.05);
	}

	.search-section__who {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.search-section__error {
		margin: 0;
		font-size: 0.85em;
		color: var(--error-color);
	}
</style>
