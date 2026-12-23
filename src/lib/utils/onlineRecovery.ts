export function bindOnlineRecovery(onRecover: () => void): () => void {
	if (typeof window === 'undefined') return () => {};
	const handle = () => {
		if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
		onRecover();
	};
	window.addEventListener('online', handle);
	if (typeof document !== 'undefined') document.addEventListener('visibilitychange', handle);
	return () => {
		window.removeEventListener('online', handle);
		if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', handle);
	};
}
