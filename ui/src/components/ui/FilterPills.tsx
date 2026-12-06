import { Button } from './Button';
import { Icon } from './Icon';

export type Pill = { key: string; label: string };

type Props = {
	pills: Pill[];
	onRemove: (key: string) => void;
	onClearAll: () => void;
};

/** One removable pill per active filter, then "Clear filters". Renders nothing with no filters. */
export function FilterPills({ pills, onRemove, onClearAll }: Props) {
	if (!pills.length) return null;
	return (
		<>
			{pills.map((pill) => (
				<span className="pill" key={pill.key}>
					{pill.label}
					<button type="button" aria-label={`Remove ${pill.label} filter`} onClick={() => onRemove(pill.key)}>
						<Icon name="x" size={12} />
					</button>
				</span>
			))}
			<Button variant="ghost" onClick={onClearAll}>
				Clear filters
			</Button>
		</>
	);
}
