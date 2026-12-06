/** True when keystrokes belong to a field, so a page shortcut like `/` must not fire. */
export function isEditableTarget(el: Element | null): boolean {
	if (!el) return false;
	const tag = el.tagName;
	return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (el as HTMLElement).isContentEditable;
}
