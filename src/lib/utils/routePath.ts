/**
 * Strips SvelteKit's resolved base prefix from `window.location.pathname`
 * so the remaining route path can safely be passed back into `resolve()`.
 */
export function stripBasePrefix(pathname: string, resolvedRoot: string): '/' {
	const root = resolvedRoot.replace(/\/$/, '');
	if (root && pathname.startsWith(root)) {
		return (pathname.slice(root.length) || '/') as '/';
	}
	return (pathname || '/') as '/';
}
