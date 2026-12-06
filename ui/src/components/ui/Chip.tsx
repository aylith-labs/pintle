import type { HTMLAttributes, ReactNode, Ref } from 'react';
import type { Tone } from '../../model';
import { Icon, type IconName } from './Icon';

type Props = HTMLAttributes<HTMLElement> & {
	tone?: 'default' | 'err' | 'warn';
	/** A state dot before the label. */
	dot?: Tone;
	icon?: IconName;
	/** Renders a `<button>` (navigating chip) instead of a `<span>`. */
	onClick?: () => void;
	ref?: Ref<HTMLElement>;
	children: ReactNode;
};

/** A compact status chip for the header and group rows. Bold text inside (`<b>`) is the figure. */
export function Chip({ tone = 'default', dot, icon, onClick, className, children, ref, ...rest }: Props) {
	const classes = `chip${tone === 'default' ? '' : ` chip-${tone}`}${className ? ` ${className}` : ''}`;
	const body = (
		<>
			{dot && <span className={`dot ${dot}`} />}
			{icon && <Icon name={icon} size={14} />}
			{children}
		</>
	);
	if (onClick)
		return (
			<button type="button" className={classes} onClick={onClick} ref={ref as Ref<HTMLButtonElement>} {...rest}>
				{body}
			</button>
		);
	return (
		<span className={classes} ref={ref as Ref<HTMLSpanElement>} {...rest}>
			{body}
		</span>
	);
}
