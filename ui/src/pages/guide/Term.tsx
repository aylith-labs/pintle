import { HoverCard } from '../../components/ui/HoverCard';
import { glossary } from '../../data/glossary';

/** A glossary term underlined with dots; hover or focus shows its meaning. Unknown terms stay plain text. */
export function Term({ name }: { name: string }) {
	const entry = glossary[name];
	if (!entry) return <>{name}</>;
	return (
		<HoverCard
			title={entry.term}
			rows={[['Means', entry.description]]}
			trigger={
				// biome-ignore lint/a11y/noNoninteractiveTabindex: the term must be reachable by keyboard to show its meaning
				<dfn className="term" tabIndex={0}>
					{name}
				</dfn>
			}
		/>
	);
}
