import {
	type FocusEvent,
	type PointerEvent,
	type RefCallback,
	useCallback,
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from 'react';
import { placeAndFollow, scrollMovesAnchor } from './floating';

const CLOSE_DELAY_MS = 120;

type TriggerHandlers = {
	ref: RefCallback<HTMLElement>;
	onPointerEnter: (event: PointerEvent<HTMLElement>) => void;
	onPointerLeave: (event: PointerEvent<HTMLElement>) => void;
	onPointerDown: (event: PointerEvent<HTMLElement>) => void;
	onFocus: (event: FocusEvent<HTMLElement>) => void;
	onBlur: (event: FocusEvent<HTMLElement>) => void;
};

/**
 * Hover/focus-opened floating content: opens after `delay` ms of mouse hover, at once on keyboard
 * focus, and toggles on a touch tap (unless `touchToggle` is false: the trigger's own tap action wins). The floating element stays hoverable so a pointer can cross into it.
 * It is placed before it becomes visible, and follows its trigger and its own size.
 */
export function useHoverFloat(delay: number, touchToggle = true) {
	const [open, setOpen] = useState(false);
	const [anchor, setAnchor] = useState<HTMLElement | null>(null);
	const [floating, setFloating] = useState<HTMLElement | null>(null);
	const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	const id = useId();

	const clear = () => clearTimeout(timer.current);
	const show = useCallback((after: number) => {
		clearTimeout(timer.current);
		timer.current = setTimeout(() => setOpen(true), after);
	}, []);
	const hide = useCallback((after: number) => {
		clearTimeout(timer.current);
		timer.current = setTimeout(() => setOpen(false), after);
	}, []);

	useEffect(() => () => clearTimeout(timer.current), []);

	useEffect(() => {
		if (!open) return;
		const onKey = (event: KeyboardEvent) => {
			if (event.key === 'Escape') setOpen(false);
		};
		const onDown = (event: globalThis.PointerEvent) => {
			const target = event.target as Node;
			if (!anchor?.contains(target) && !floating?.contains(target)) setOpen(false);
		};
		const onScroll = (event: Event) => {
			if (scrollMovesAnchor(event, anchor)) setOpen(false);
		};
		const onResize = () => setOpen(false);
		document.addEventListener('keydown', onKey, true);
		document.addEventListener('pointerdown', onDown, true);
		document.addEventListener('scroll', onScroll, true);
		window.addEventListener('resize', onResize);
		return () => {
			document.removeEventListener('keydown', onKey, true);
			document.removeEventListener('pointerdown', onDown, true);
			document.removeEventListener('scroll', onScroll, true);
			window.removeEventListener('resize', onResize);
		};
	}, [open, anchor, floating]);

	useEffect(() => {
		if (open && anchor && !anchor.isConnected) setOpen(false);
	});

	useLayoutEffect(() => {
		if (!open || !anchor || !floating) return;
		return placeAndFollow(floating, anchor);
	}, [open, anchor, floating]);

	const trigger: TriggerHandlers = {
		ref: setAnchor,
		onPointerEnter: (event) => {
			if (event.pointerType !== 'touch') show(delay);
		},
		onPointerLeave: (event) => {
			if (event.pointerType !== 'touch') hide(CLOSE_DELAY_MS);
		},
		onPointerDown: (event) => {
			if (touchToggle && event.pointerType === 'touch') {
				clear();
				setOpen((value) => !value);
			}
		},
		onFocus: (event) => {
			if (event.currentTarget.matches(':focus-visible')) show(0);
		},
		onBlur: () => hide(0),
	};
	const floatingProps = {
		ref: setFloating,
		id,
		onPointerEnter: clear,
		onPointerLeave: () => hide(CLOSE_DELAY_MS),
	};
	return { open, setOpen, trigger, floatingProps, id };
}
