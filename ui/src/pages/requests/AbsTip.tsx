import { type FocusEvent, type PointerEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getLayer, placeAndFollow } from '../../components/ui/floating';

const DELAY_MS = 400;

function Bubble({ anchor, text }: { anchor: HTMLElement; text: string }) {
	const ref = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const node = ref.current;
		return node ? placeAndFollow(node, anchor) : undefined;
	}, [anchor]);
	return (
		<div className="tip" role="tooltip" ref={ref}>
			{text}
		</div>
	);
}

/** A cell whose text is cut by its ellipsis: the full text, else null. */
function cutText(cell: HTMLElement | null): string | null {
	if (!cell) return null;
	const box = cell.querySelector<HTMLElement>('.rq-p') ?? cell;
	if (box.scrollWidth <= box.clientWidth + 1) {
		const host = cell.querySelector<HTMLElement>('.rq-h');
		if (!host || host.scrollWidth <= host.clientWidth + 1) return null;
	}
	return cell.textContent?.trim() || null;
}

/** What a hovered element should say: its own `data-tip`, or the full text of a cut cell. */
function tipFor(target: Element): { anchor: HTMLElement; text: string } | null {
	const marked = target.closest<HTMLElement>('[data-tip]');
	if (marked) return { anchor: marked, text: marked.dataset.tip ?? '' };
	const cell = target.closest<HTMLElement>('[role="gridcell"]');
	const text = cutText(cell);
	return cell && text ? { anchor: cell, text } : null;
}

/**
 * One tooltip for a whole list. Rows mount no tooltip component of their own: the list's pointer and
 * focus handlers find what is hovered or focused, and only then does anything mount. It shows an
 * element's `data-tip` (the When cell's exact time, the ended-early mark), or the full text of a cell
 * its ellipsis cut; a row reached by keyboard shows its When time.
 */
export function useAbsTip() {
	const [shown, setShown] = useState<{ anchor: HTMLElement; text: string } | null>(null);
	const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	const current = useRef<HTMLElement | null>(null);
	current.current = shown?.anchor ?? null;
	useEffect(() => () => clearTimeout(timer.current), []);

	const onPointerOver = useCallback((event: PointerEvent<HTMLElement>) => {
		if (event.pointerType === 'touch') return;
		const next = tipFor(event.target as Element);
		if (next && next.anchor === current.current) return;
		clearTimeout(timer.current);
		if (!next) {
			setShown(null);
			return;
		}
		timer.current = setTimeout(() => setShown(next), DELAY_MS);
	}, []);
	const onPointerOut = useCallback((event: PointerEvent<HTMLElement>) => {
		const related = event.relatedTarget as Element | null;
		const from = tipFor(event.target as Element);
		if (from && related && from.anchor.contains(related)) return;
		clearTimeout(timer.current);
		setShown(null);
	}, []);
	// Keyboard: a focused row shows its exact time, as hovering the When cell would.
	const onFocus = useCallback((event: FocusEvent<HTMLElement>) => {
		const row = event.target as HTMLElement;
		clearTimeout(timer.current);
		const time = row.matches?.(':focus-visible') ? row.querySelector<HTMLElement>('time[data-tip]') : null;
		if (!time) {
			setShown(null);
			return;
		}
		timer.current = setTimeout(() => setShown({ anchor: time, text: time.dataset.tip ?? '' }), DELAY_MS);
	}, []);
	const onBlur = useCallback(() => {
		clearTimeout(timer.current);
		setShown(null);
	}, []);

	useEffect(() => {
		if (!shown) return;
		const hide = () => setShown(null);
		document.addEventListener('scroll', hide, true);
		window.addEventListener('resize', hide);
		return () => {
			document.removeEventListener('scroll', hide, true);
			window.removeEventListener('resize', hide);
		};
	}, [shown]);

	const tip = shown?.anchor.isConnected
		? createPortal(<Bubble anchor={shown.anchor} text={shown.text} />, getLayer())
		: null;
	return { onPointerOver, onPointerOut, onFocus, onBlur, tip };
}
