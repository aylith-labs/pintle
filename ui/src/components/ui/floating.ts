import type { Ref, RefObject } from 'react';

/** The one fixed layer every popover, hover card and tooltip is portalled into. */
export function getLayer(): HTMLElement {
	let layer = document.getElementById('pt-layer');
	if (!layer) {
		layer = document.createElement('div');
		layer.id = 'pt-layer';
		layer.className = 'pt-layer';
		document.body.appendChild(layer);
	}
	return layer;
}

const GAP = 4;
const EDGE = 8;

/**
 * Places a fixed-position element beside its anchor: below unless above has more room, aligned to the
 * anchor edge on the side of the viewport the anchor sits in, clamped inside the viewport, and capped
 * in height to the room it has. Call it while the element is still `visibility: hidden`.
 */
export function place(el: HTMLElement, anchor: DOMRect) {
	el.style.maxHeight = '';
	const width = el.offsetWidth;
	const height = el.offsetHeight;
	const viewW = window.innerWidth;
	const viewH = window.innerHeight;
	const below = viewH - anchor.bottom - GAP - EDGE;
	const above = anchor.top - GAP - EDGE;
	const up = height > below && above > below;
	const room = Math.max(140, up ? above : below);
	if (height > room) el.style.maxHeight = `${room}px`;
	const placedHeight = Math.min(height, room);
	const preferred = anchor.left + anchor.width / 2 > viewW / 2 ? anchor.right - width : anchor.left;
	const left = Math.max(EDGE, Math.min(preferred, viewW - EDGE - width));
	el.style.left = `${left}px`;
	el.style.top = `${up ? anchor.top - GAP - placedHeight : anchor.bottom + GAP}px`;
}

/** Places `el` now (still hidden), reveals it, and re-places it when it or its anchor resizes. */
export function placeAndFollow(el: HTMLElement, anchorEl: HTMLElement): () => void {
	el.classList.remove('shown');
	place(el, anchorEl.getBoundingClientRect());
	el.classList.add('shown');
	if (typeof ResizeObserver === 'undefined') return () => {};
	const observer = new ResizeObserver(() => {
		if (anchorEl.isConnected) place(el, anchorEl.getBoundingClientRect());
	});
	observer.observe(el);
	observer.observe(anchorEl);
	return () => observer.disconnect();
}

/** True when a scroll event moved the anchor: the document or a scroller holding it scrolled. */
export function scrollMovesAnchor(event: Event, anchor: HTMLElement | null): boolean {
	const target = event.target;
	if (target === document || target === document.documentElement) return true;
	return target instanceof Node && !!anchor && target.contains(anchor);
}

const FOCUSABLE = 'input:not([type=checkbox]),[role=menuitemradio],button:not([disabled]),input,select,a[href]';

export function focusFirst(el: HTMLElement) {
	const checked = el.querySelector<HTMLElement>('[role=menuitemradio][aria-checked=true]:not([aria-disabled=true])');
	const target = checked ?? el.querySelector<HTMLElement>(FOCUSABLE) ?? el;
	target.focus({ preventScroll: true });
}

let liveRegion: HTMLElement | null = null;

/** Speaks a short status to screen readers through one polite live region. */
export function announce(message: string) {
	if (typeof document === 'undefined') return;
	if (!liveRegion?.isConnected) {
		liveRegion = document.createElement('div');
		liveRegion.className = 'sr';
		liveRegion.setAttribute('aria-live', 'polite');
		document.body.appendChild(liveRegion);
	}
	liveRegion.textContent = message;
}

/** Calls each handler in turn; for merging a child's own handler with ours. */
export function chain<Args extends unknown[]>(...handlers: (((...args: Args) => void) | undefined)[]) {
	return (...args: Args) => {
		for (const handler of handlers) handler?.(...args);
	};
}

/** Assigns one node to several refs (callback or object). */
export function mergeRefs<T>(...refs: (Ref<T> | undefined)[]) {
	return (node: T | null) => {
		for (const ref of refs) {
			if (typeof ref === 'function') ref(node);
			else if (ref) (ref as RefObject<T | null>).current = node;
		}
	};
}
