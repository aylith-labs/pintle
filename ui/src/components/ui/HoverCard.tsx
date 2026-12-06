import {
	cloneElement,
	Fragment,
	type HTMLAttributes,
	type ReactElement,
	type ReactNode,
	type Ref,
	useMemo,
} from 'react';
import { createPortal } from 'react-dom';
import { chain, getLayer, mergeRefs } from './floating';
import { useHoverFloat } from './useHoverFloat';

/** A label (unique within the card) and its value. */
export type HoverRow = [label: string, value: ReactNode] | null | false | undefined;

type TriggerProps = HTMLAttributes<HTMLElement> & { ref?: Ref<HTMLElement> };

type Props = {
	title: ReactNode;
	/** One or two plain sentences under the title. */
	lede?: ReactNode;
	/** Label/value rows in one shared grid; falsy rows are skipped. */
	rows?: HoverRow[];
	/** Anything after the grid: a note, a snippet. */
	extra?: ReactNode;
	/**
	 * A custom focusable trigger (a `<button>`, a `Chip` with `onClick`). Its own click still runs: a
	 * navigating chip navigates on click and shows the card on hover or keyboard focus only.
	 */
	trigger?: ReactElement<TriggerProps>;
	/** Content of the default trigger, a chrome-less `<button>`. */
	children?: ReactNode;
	className?: string;
	'aria-label'?: string;
	/** Hover open delay in ms. */
	delay?: number;
};

/** A hover/focus card with a title, optional lede, a labelled grid and optional extra. A touch tap toggles it. */
export function HoverCard({ title, lede, rows, extra, trigger, children, className, delay = 250, ...rest }: Props) {
	const { open, trigger: handlers, floatingProps, id } = useHoverFloat(delay, !trigger?.props.onClick);
	const shown = rows?.filter((row): row is [string, ReactNode] => !!row) ?? [];
	const describedBy = open ? id : undefined;
	const ownRef = trigger?.props.ref;
	const anchorRef = handlers.ref;
	const triggerRef = useMemo(() => mergeRefs(ownRef, anchorRef), [ownRef, anchorRef]);
	let triggerNode: ReactElement;
	if (trigger) {
		const own = trigger.props;
		triggerNode = cloneElement(trigger, {
			ref: triggerRef,
			onPointerEnter: chain(own.onPointerEnter, handlers.onPointerEnter),
			onPointerLeave: chain(own.onPointerLeave, handlers.onPointerLeave),
			onPointerDown: chain(own.onPointerDown, handlers.onPointerDown),
			onFocus: chain(own.onFocus, handlers.onFocus),
			onBlur: chain(own.onBlur, handlers.onBlur),
			'aria-describedby': describedBy,
		});
	} else {
		triggerNode = (
			<button
				type="button"
				className={`hc-trigger${className ? ` ${className}` : ''}`}
				aria-label={rest['aria-label']}
				aria-describedby={describedBy}
				{...handlers}
			>
				{children}
			</button>
		);
	}
	return (
		<>
			{triggerNode}
			{open &&
				createPortal(
					<div className="pop hc" role="tooltip" {...floatingProps}>
						<div className="tiptitle">{title}</div>
						{lede && <p className="tiplede">{lede}</p>}
						{shown.length > 0 && (
							<dl className="tipgrid">
								{shown.map(([label, value]) => (
									<Fragment key={label}>
										<dt>{label}</dt>
										<dd>{value}</dd>
									</Fragment>
								))}
							</dl>
						)}
						{extra}
					</div>,
					getLayer(),
				)}
		</>
	);
}
