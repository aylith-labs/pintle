import {
	cloneElement,
	type HTMLAttributes,
	type ReactElement,
	type Ref,
	type SyntheticEvent,
	useMemo,
	useRef,
} from 'react';
import { createPortal } from 'react-dom';
import { chain, getLayer, mergeRefs } from './floating';
import { useHoverFloat } from './useHoverFloat';

type ChildProps = HTMLAttributes<HTMLElement> & { ref?: Ref<HTMLElement> };

type Props = {
	/** One line. Empty text renders the child alone. */
	text: string;
	/** A single focusable element; it keeps its own handlers and ref. */
	children: ReactElement<ChildProps>;
	delay?: number;
	/** Open only while the text is cut (the child, or a `.trunc` inside it, overflows). */
	whenCut?: boolean;
};

/** A one-line tooltip on hover or keyboard focus. Never a `title=` attribute. */
export function Tip({ text, children, delay = 400, whenCut = false }: Props) {
	const { open, trigger, floatingProps } = useHoverFloat(delay);
	const own = children.props;
	const ownRef = own.ref;
	const anchorRef = trigger.ref;
	const local = useRef<HTMLElement | null>(null);
	const ref = useMemo(() => mergeRefs(ownRef, anchorRef, local), [ownRef, anchorRef]);
	const cut = () => {
		const box = local.current?.querySelector<HTMLElement>('.trunc') ?? local.current;
		return !box || box.scrollWidth > box.clientWidth + 1;
	};
	const gate =
		<Event extends SyntheticEvent>(handler?: (event: Event) => void) =>
		(event: Event) => {
			if (!whenCut || cut()) handler?.(event);
		};
	if (!text) return children;
	return (
		<>
			{cloneElement(children, {
				ref,
				onPointerEnter: chain(own.onPointerEnter, gate(trigger.onPointerEnter)),
				onPointerLeave: chain(own.onPointerLeave, trigger.onPointerLeave),
				onFocus: chain(own.onFocus, gate(trigger.onFocus)),
				onBlur: chain(own.onBlur, trigger.onBlur),
			})}
			{open &&
				createPortal(
					<div className="tip" role="tooltip" {...floatingProps}>
						{text}
					</div>,
					getLayer(),
				)}
		</>
	);
}
