import { type PointerEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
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

/**
 * One tooltip for every `[data-abs]` element under a list. Rows mount no tooltip component of their
 * own: the list's pointer handlers find the hovered element, and only then does anything mount.
 */
export function useAbsTip() {
	const [shown, setShown] = useState<{ anchor: HTMLElement; text: string } | null>(null);
	const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	useEffect(() => () => clearTimeout(timer.current), []);

	const onPointerOver = useCallback((event: PointerEvent<HTMLElement>) => {
		if (event.pointerType === 'touch') return;
		const anchor = (event.target as Element).closest<HTMLElement>('[data-abs]');
		if (!anchor) return;
		clearTimeout(timer.current);
		timer.current = setTimeout(() => setShown({ anchor, text: anchor.dataset.abs ?? '' }), DELAY_MS);
	}, []);
	const onPointerOut = useCallback((event: PointerEvent<HTMLElement>) => {
		if (!(event.target as Element).closest('[data-abs]')) return;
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
	return { onPointerOver, onPointerOut, tip };
}
