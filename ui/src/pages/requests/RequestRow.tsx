// biome-ignore-all lint/a11y/useSemanticElements: a windowed list positions its rows absolutely, which a <table> cannot; ARIA grid roles carry the semantics instead
// biome-ignore-all lint/a11y/useFocusableInteractive: the row is the focusable part; its cells are not
import { memo } from 'react';
import { abs } from '../../format';
import { type RequestColumn, RQCOLS, statusClass } from '../../model';
import type { ProxyRequest } from '../../types';

const NUMBER = new Intl.NumberFormat('en-US');

function isoOf(timestamp: number): string | undefined {
	const date = new Date(timestamp);
	return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

type Props = {
	request: ProxyRequest;
	id: string;
	/** Position in the list: drives `aria-rowindex`, keyboard moves and the row's offset. */
	index: number;
	/** Offset from the top of the body, px. */
	y: number;
	cols: RequestColumn[];
	selected: boolean;
	/** The one row in the Tab order. */
	tabStop: boolean;
	/** The When cell's text; computed by the list so a row re-renders only when it changes. */
	when: string;
};

function cell(request: ProxyRequest, key: RequestColumn, when: string) {
	switch (key) {
		case 'host':
			return request.hostname;
		case 'path':
			return <span className="mono">{request.path}</span>;
		case 'status':
			return <span className={statusClass(request.status)}>{request.status}</span>;
		case 'ms':
			return NUMBER.format(Math.round(request.durationMs));
		case 'when':
			return (
				<time dateTime={isoOf(request.timestamp)} data-abs={abs(request.timestamp)}>
					{when}
				</time>
			);
		case 'method':
			return request.method;
		case 'size':
			return request.bytes == null ? '—' : NUMBER.format(request.bytes);
		case 'target':
			return <span className="mono muted">{request.target}</span>;
	}
}

/** One 34 px row. Memoised: scrolling and the clock re-render only the rows whose props changed. */
export const RequestRow = memo(function RequestRow({ request, id, index, y, cols, selected, tabStop, when }: Props) {
	return (
		<div
			className="rq-row"
			role="row"
			tabIndex={tabStop ? 0 : -1}
			data-req={id}
			data-index={index}
			aria-rowindex={index + 2}
			aria-selected={selected}
			style={{ transform: `translateY(${y}px)` }}
		>
			{cols.map((key) => (
				<div key={key} role="gridcell" className={RQCOLS[key].right ? 'r' : undefined}>
					{cell(request, key, when)}
				</div>
			))}
		</div>
	);
});
