import { Fragment, type ReactNode } from 'react';

/** A label (unique within the grid), its value, and an optional class for the value (`num`). */
export type KvRow = [label: string, value: ReactNode, valueClass?: string] | null | false | undefined;

type Props = { rows: KvRow[]; className?: string };

/** A label/value grid: one shared grid so values line up. Falsy rows are skipped. */
export function KvGrid({ rows, className }: Props) {
	return (
		<dl className={`kv${className ? ` ${className}` : ''}`}>
			{rows.map((row) =>
				row ? (
					<Fragment key={row[0]}>
						<dt>{row[0]}</dt>
						<dd className={row[2]}>{row[1]}</dd>
					</Fragment>
				) : null,
			)}
		</dl>
	);
}
