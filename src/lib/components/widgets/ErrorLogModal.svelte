<script lang="ts">
	import '#lib/css/components/error-log-modal.css';
	import { focusTrap } from '#lib/utils/focusTrap.ts';
	import { logService } from '#lib/services/logService.svelte.ts';
	import { Bug, Check, Copy, Trash2, X } from '@lucide/svelte';
	import { onDestroy } from 'svelte';
	import ErrorLogItem from './ErrorLogItem.svelte';

	interface Props {
		isOpen: boolean;
		onclose: () => void;
	}

	let { isOpen, onclose }: Props = $props();

	type FilterType = 'all' | 'error' | 'warn' | 'info';
	let activeFilter = $state<FilterType>('all');
	let copied = $state(false);
	let copyTimer: ReturnType<typeof setTimeout> | undefined;

	interface ParsedLog {
		timestamp: string;
		level: 'error' | 'warn' | 'info';
		category: string;
		message: string;
	}

	function parseLog(raw: string): ParsedLog {
		const m = raw.match(/^\[(.*?)\]\s*\[(.*?)\]\s*(.*)$/);
		if (!m) return { timestamp: '', level: 'info', category: 'APP', message: raw };
		const levelStr = m[2]?.toLowerCase() ?? 'info';
		const level = levelStr === 'error' ? 'error' : levelStr === 'warn' ? 'warn' : 'info';
		return {
			timestamp: m[1] ?? '',
			level,
			category: m[2] ?? 'APP',
			message: m[3] ?? ''
		};
	}

	const rawLogs = $derived(logService.logs);
	const parsedLogs = $derived(rawLogs.map(parseLog));
	const errorCount = $derived(parsedLogs.filter((e) => e.level === 'error').length);
	const warnCount = $derived(parsedLogs.filter((e) => e.level === 'warn').length);
	const infoCount = $derived(parsedLogs.filter((e) => e.level === 'info').length);

	const filteredList = $derived(
		(activeFilter === 'all' ? parsedLogs : parsedLogs.filter((e) => e.level === activeFilter))
			.slice()
			.reverse()
	);

	onDestroy(() => {
		if (copyTimer) clearTimeout(copyTimer);
	});

	async function handleCopy() {
		const report = logService.getReport();
		try {
			await navigator.clipboard.writeText(report);
			copied = true;
			if (copyTimer) clearTimeout(copyTimer);
			copyTimer = setTimeout(() => (copied = false), 1500);
		} catch (error) {
			logService.warn?.('[ErrorLogModal] не вдалося скопіювати звіт', error);
		}
	}

	function handleClear() {
		logService.clear();
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			event.preventDefault();
			onclose();
		}
	}
</script>

{#if isOpen}
	<div
		class="modal-backdrop error-log-modal"
		role="dialog"
		aria-modal="true"
		aria-labelledby="error-log-modal-title"
		data-testid="error-log-modal-overlay"
		tabindex="-1"
		onclick={(e) => {
			if (e.target === e.currentTarget) onclose();
		}}
		onkeydown={handleKeydown}
		use:focusTrap
	>
		<div class="modal-card" data-testid="error-log-modal-container">
			<div class="modal-header" data-testid="error-log-modal-header">
				<div class="header-left">
					<div class="icon-wrap">
						<Bug size={18} />
					</div>
					<div>
						<h2 id="error-log-modal-title" class="modal-title" data-testid="error-log-modal-title">
							Журнал помилок та подій
						</h2>
						<span class="version-badge">v{logService.version}</span>
					</div>
				</div>
				<button
					type="button"
					class="btn-close"
					onclick={onclose}
					aria-label="Закрити"
					data-testid="error-log-modal-close-btn"
				>
					<X size={18} />
				</button>
			</div>

			<div class="modal-toolbar">
				<div class="tabs" role="tablist" data-testid="error-log-modal-tabs">
					<button
						type="button"
						role="tab"
						aria-selected={activeFilter === 'all'}
						class="tab"
						class:tab--active={activeFilter === 'all'}
						onclick={() => (activeFilter = 'all')}
						data-testid="error-log-modal-all-tab"
					>
						Всі <span class="tab-badge tab-badge--all">{parsedLogs.length}</span>
					</button>
					<button
						type="button"
						role="tab"
						aria-selected={activeFilter === 'error'}
						class="tab"
						class:tab--active={activeFilter === 'error'}
						onclick={() => (activeFilter = 'error')}
						data-testid="error-log-modal-error-tab"
					>
						Помилки <span class="tab-badge tab-badge--error">{errorCount}</span>
					</button>
					<button
						type="button"
						role="tab"
						aria-selected={activeFilter === 'warn'}
						class="tab"
						class:tab--active={activeFilter === 'warn'}
						onclick={() => (activeFilter = 'warn')}
						data-testid="error-log-modal-warn-tab"
					>
						Увага <span class="tab-badge tab-badge--warn">{warnCount}</span>
					</button>
					<button
						type="button"
						role="tab"
						aria-selected={activeFilter === 'info'}
						class="tab"
						class:tab--active={activeFilter === 'info'}
						onclick={() => (activeFilter = 'info')}
						data-testid="error-log-modal-info-tab"
					>
						Інфо <span class="tab-badge tab-badge--info">{infoCount}</span>
					</button>
				</div>

				<div class="actions">
					<button
						type="button"
						class="btn-action"
						class:btn-action--copied={copied}
						onclick={handleCopy}
						data-testid="error-log-modal-copy-btn"
						aria-label="Скопіювати звіт"
					>
						{#if copied}
							<Check size={14} />
							<span>Скопійовано</span>
						{:else}
							<Copy size={14} />
							<span>Копіювати звіт</span>
						{/if}
					</button>
					<button
						type="button"
						class="btn-action btn-action--danger"
						onclick={handleClear}
						disabled={rawLogs.length === 0}
						data-testid="error-log-modal-clear-btn"
						aria-label="Очистити журнал"
					>
						<Trash2 size={14} />
						<span>Очистити</span>
					</button>
				</div>
			</div>

			<div class="modal-body" data-testid="error-log-modal-list">
				{#if filteredList.length === 0}
					<div class="empty-state" data-testid="error-log-modal-empty-message">
						<Check size={28} class="empty-icon" />
						<p class="empty-text">Журнал порожній. Жодної події не зафіксовано!</p>
					</div>
				{:else}
					<div class="event-list">
						{#each filteredList as item, idx (idx)}
							<ErrorLogItem {item} />
						{/each}
					</div>
				{/if}
			</div>
		</div>
	</div>
{/if}
