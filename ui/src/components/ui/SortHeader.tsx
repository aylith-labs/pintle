import { Icon } from './Icon';

type Props = {
	label: string;
	active: boolean;
	dir: string;
	onSort: () => void;
	/** Right-align (numeric column). */
	right?: boolean;
};

/** A sortable `<th>`: dimmed ↕ unsorted, ↑/↓ on the active column, `aria-sort` on the active one only. */
export function SortHeader({ label, active, dir, onSort, right }: Props) {
	const sort = active ? (dir === 'asc' ? 'ascending' : 'descending') : undefined;
	return (
		<th className={right ? 'r' : undefined} aria-sort={sort}>
			<button type="button" className="th" onClick={onSort}>
				{label}
				<span className="si">
					<Icon name={active ? (dir === 'asc' ? 'sortUp' : 'sortDown') : 'sortNone'} size={12} />
				</span>
			</button>
		</th>
	);
}
