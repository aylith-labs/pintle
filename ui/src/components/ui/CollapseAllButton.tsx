import { IconButton } from './Button';

type Props = {
	/** Any group open: the button collapses all; all closed: it expands all. */
	anyOpen: boolean;
	onToggle: () => void;
	/** Ungrouped: hidden with its space kept, so nothing beside it moves. */
	hidden?: boolean;
};

export function CollapseAllButton({ anyOpen, onToggle, hidden }: Props) {
	const label = anyOpen ? 'Collapse all groups' : 'Expand all groups';
	return (
		<IconButton
			icon={anyOpen ? 'collapse' : 'expand'}
			label={label}
			onClick={onToggle}
			style={hidden ? { visibility: 'hidden' } : undefined}
			aria-hidden={hidden || undefined}
			tabIndex={hidden ? -1 : undefined}
		/>
	);
}
