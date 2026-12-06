import { type KeyboardEvent, type PointerEvent, useRef } from 'react';

export const PANE_MIN = 320;
export const PANE_DEFAULT = 440;
/** Width the list keeps beside the details pane. */
const LIST_MIN = 340;
const STEP = 16;

type Props = {
	/** Details pane width in px. */
	value: number;
	/** Called on drag end, each arrow key and double-click; persist it there. */
	onChange: (width: number) => void;
	label?: string;
};

/**
 * A vertical separator between a list and the details pane that follows it (its next sibling, which
 * reads its width from `--pt-dw`). Drag; ←/→ by 16 px, Shift ×4; double-click resets to 440.
 * While dragging it sets the pane's width directly and commits once on release.
 */
export function Splitter({ value, onChange, label = 'Resize details (arrows; double-click resets)' }: Props) {
	const ref = useRef<HTMLHRElement>(null);
	const pane = () => ref.current?.nextElementSibling as HTMLElement | null;
	const clamp = (width: number) => {
		const parentWidth = ref.current?.parentElement?.getBoundingClientRect().width ?? Number.POSITIVE_INFINITY;
		return Math.round(Math.max(PANE_MIN, Math.min(width, parentWidth - LIST_MIN)));
	};

	const onPointerDown = (event: PointerEvent<HTMLHRElement>) => {
		const target = pane();
		const splitter = ref.current;
		if (!target || !splitter) return;
		event.preventDefault();
		splitter.setPointerCapture(event.pointerId);
		splitter.classList.add('drag');
		const right = target.getBoundingClientRect().right;
		let width = value;
		const move = (moveEvent: globalThis.PointerEvent) => {
			width = clamp(right - moveEvent.clientX);
			target.style.setProperty('--pt-dw', `${width}px`);
			splitter.setAttribute('aria-valuenow', String(width));
		};
		const up = () => {
			splitter.removeEventListener('pointermove', move);
			splitter.removeEventListener('pointerup', up);
			splitter.removeEventListener('pointercancel', up);
			splitter.classList.remove('drag');
			onChange(width);
		};
		splitter.addEventListener('pointermove', move);
		splitter.addEventListener('pointerup', up);
		splitter.addEventListener('pointercancel', up);
	};

	const onKeyDown = (event: KeyboardEvent<HTMLHRElement>) => {
		const delta = event.key === 'ArrowLeft' ? STEP : event.key === 'ArrowRight' ? -STEP : 0;
		if (!delta) return;
		event.preventDefault();
		onChange(clamp(value + delta * (event.shiftKey ? 4 : 1)));
	};

	return (
		<hr
			ref={ref}
			className="pt-splitter"
			aria-orientation="vertical"
			aria-label={label}
			aria-valuenow={value}
			aria-valuemin={PANE_MIN}
			tabIndex={0}
			onPointerDown={onPointerDown}
			onKeyDown={onKeyDown}
			onDoubleClick={() => onChange(PANE_DEFAULT)}
		/>
	);
}
