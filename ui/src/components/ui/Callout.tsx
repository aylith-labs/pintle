import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

type Props = {
	tone?: 'default' | 'err' | 'warn';
	/** Defaults to `warn` for err/warn tones, `info` otherwise. */
	icon?: IconName;
	/** Paragraphs (`<p>`); the first is usually a bold statement. */
	children: ReactNode;
	className?: string;
};

export function Callout({ tone = 'default', icon, children, className }: Props) {
	return (
		<div className={`callout${tone === 'default' ? '' : ` ${tone}`}${className ? ` ${className}` : ''}`}>
			<Icon name={icon ?? (tone === 'default' ? 'info' : 'warn')} />
			<div>{children}</div>
		</div>
	);
}
