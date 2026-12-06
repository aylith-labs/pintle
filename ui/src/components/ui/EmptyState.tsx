import type { ReactNode } from 'react';

type Props = {
	title: string;
	/** What hid or emptied the list, naming the filters. */
	children?: ReactNode;
	/** The way out: Clear search, Clear filters, … */
	actions?: ReactNode;
};

export function EmptyState({ title, children, actions }: Props) {
	return (
		<div className="pt-empty">
			<h3>{title}</h3>
			{children && <p>{children}</p>}
			{actions && <div className="acts">{actions}</div>}
		</div>
	);
}
