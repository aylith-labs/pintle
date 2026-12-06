import { cloneElement, type HTMLAttributes, type ReactElement, type Ref, useMemo } from 'react';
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
};

/** A one-line tooltip on hover or keyboard focus. Never a `title=` attribute. */
export function Tip({ text, children, delay = 400 }: Props) {
	const { open, trigger, floatingProps } = useHoverFloat(delay);
	const own = children.props;
	const ownRef = own.ref;
	const anchorRef = trigger.ref;
	const ref = useMemo(() => mergeRefs(ownRef, anchorRef), [ownRef, anchorRef]);
	if (!text) return children;
	return (
		<>
			{cloneElement(children, {
				ref,
				onPointerEnter: chain(own.onPointerEnter, trigger.onPointerEnter),
				onPointerLeave: chain(own.onPointerLeave, trigger.onPointerLeave),
				onFocus: chain(own.onFocus, trigger.onFocus),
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
