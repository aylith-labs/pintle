import {
	type KeyboardEvent as ReactKeyboardEvent,
	type ReactNode,
	type RefCallback,
	useCallback,
	useEffect,
	useLayoutEffect,
	useState,
} from 'react';
import { createPortal } from 'react-dom';
import { focusFirst, getLayer, placeAndFollow, scrollMovesAnchor } from './floating';

export type PopoverTriggerProps = {
	ref: RefCallback<HTMLElement>;
	onClick: () => void;
	'aria-haspopup': 'dialog';
	'aria-expanded': boolean;
};

type Props = {
	/** Accessible name of the dialog. */
	label: string;
	/** Renders the trigger; spread the props onto one focusable element. */
	trigger: (props: PopoverTriggerProps) => ReactNode;
	/** Live-apply content; `close` returns focus to the trigger. No Done button: changes apply as made. */
	children: ReactNode | ((close: () => void) => ReactNode);
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
	className?: string;
};

/**
 * A click-opened dialog, portalled and placed (flipped, clamped, edge-aligned) before its first paint.
 * Focus moves in without scrolling; Escape and an outside click close it (Escape from inside an
 * element marked `data-escape-local` is left to that element). Its trigger may re-render or be
 * replaced (a live-apply re-render) and the popover re-anchors to the new node.
 */
export function Popover({ label, trigger, children, open: controlled, onOpenChange, className }: Props) {
	const [uncontrolled, setUncontrolled] = useState(false);
	const open = controlled ?? uncontrolled;
	const [anchor, setAnchor] = useState<HTMLElement | null>(null);
	const [panel, setPanel] = useState<HTMLElement | null>(null);

	const setOpen = useCallback(
		(next: boolean) => {
			if (controlled === undefined) setUncontrolled(next);
			onOpenChange?.(next);
		},
		[controlled, onOpenChange],
	);
	const close = useCallback(
		(returnFocus = true) => {
			setOpen(false);
			if (returnFocus) anchor?.focus({ preventScroll: true });
		},
		[anchor, setOpen],
	);

	useLayoutEffect(() => {
		if (!open || !anchor || !panel) return;
		return placeAndFollow(panel, anchor);
	}, [open, anchor, panel]);

	useEffect(() => {
		if (open && panel) focusFirst(panel);
	}, [open, panel]);

	useEffect(() => {
		if (!open) return;
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== 'Escape') return;
			if (event.target instanceof Element && event.target.closest('[data-escape-local]')) return;
			event.stopPropagation();
			close(true);
		};
		const onDown = (event: PointerEvent) => {
			const target = event.target as Node;
			if (panel?.contains(target) || anchor?.contains(target)) return;
			close(false);
		};
		const onScroll = (event: Event) => {
			if (scrollMovesAnchor(event, anchor)) close(false);
		};
		const onResize = () => close(false);
		document.addEventListener('keydown', onKey, true);
		document.addEventListener('pointerdown', onDown, true);
		document.addEventListener('scroll', onScroll, true);
		window.addEventListener('resize', onResize);
		return () => {
			window.removeEventListener('resize', onResize);
			document.removeEventListener('keydown', onKey, true);
			document.removeEventListener('pointerdown', onDown, true);
			document.removeEventListener('scroll', onScroll, true);
		};
	}, [open, panel, anchor, close]);

	return (
		<>
			{trigger({
				ref: setAnchor,
				onClick: () => setOpen(!open),
				'aria-haspopup': 'dialog',
				'aria-expanded': open,
			})}
			{open &&
				createPortal(
					<div
						ref={setPanel}
						className={`pop${className ? ` ${className}` : ''}`}
						role="dialog"
						aria-label={label}
						tabIndex={-1}
						onKeyDown={moveInMenu}
					>
						{typeof children === 'function' ? children(() => close(true)) : children}
					</div>,
					getLayer(),
				)}
		</>
	);
}

/** Up/Down (and Home/End) move between the items of a `role=menu` inside the panel. */
function moveInMenu(event: ReactKeyboardEvent<HTMLDivElement>) {
	const from = event.target as HTMLElement;
	const menu = from.closest('[role=menu]');
	if (!menu) return;
	const items = [...menu.querySelectorAll<HTMLElement>('[role^=menuitem]:not([aria-disabled=true]):not([disabled])')];
	const at = items.indexOf(from);
	const next =
		event.key === 'ArrowDown'
			? items[(at + 1) % items.length]
			: event.key === 'ArrowUp'
				? items[(at - 1 + items.length) % items.length]
				: event.key === 'Home'
					? items[0]
					: event.key === 'End'
						? items[items.length - 1]
						: null;
	if (!next) return;
	event.preventDefault();
	next.focus();
}
