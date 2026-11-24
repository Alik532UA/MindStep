/**
 * Санітизація HTML-рядка для безпечного виведення розмітки (SECURITY-v10 § 5.2).
 */
export function sanitizeHtml(dirty: string): string {
	if (!dirty) return '';
	return dirty
		.replace(/<\s*(script|iframe|object|embed|svg|style|link|meta|form|base)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
		.replace(/<\s*(script|iframe|object|embed|svg|style|link|meta|form|base)\b[^>]*\/?>/gi, '')
		.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|`[^`]*`|[^\s>]+)/gi, '')
		.replace(/\s+(href|src|xlink:href|action|formaction)\s*=\s*(?:"\s*(?:javascript|vbscript|data\s*:\s*text\/html):[^"]*"|'\s*(?:javascript|vbscript|data\s*:\s*text\/html):[^']*'|`?\s*(?:javascript|vbscript|data\s*:\s*text\/html):[^\s>]*`?)/gi, '');
}
