import { HoverCard } from '../../components/ui/HoverCard';
import { glossary } from '../../data/glossary';

/** A glossary term underlined with dots; hover, focus or a tap shows its meaning. Unknown terms stay plain text. */
export function Term({ name, children }: { name: string; children?: string }) {
	const entry = glossary[name];
	const text = children ?? name;
	if (!entry) return <>{text}</>;
	return (
		<HoverCard
			title={entry.term === name ? name : `${name}: ${entry.term}`}
			lede={entry.description}
			trigger={
				// biome-ignore lint/a11y/noNoninteractiveTabindex: the term must be reachable by keyboard to show its meaning
				<dfn className="term" tabIndex={0}>
					{text}
				</dfn>
			}
		/>
	);
}
