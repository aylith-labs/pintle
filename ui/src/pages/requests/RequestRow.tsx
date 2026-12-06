// biome-ignore-all lint/a11y/useSemanticElements: a windowed list positions its rows absolutely, which a <table> cannot; ARIA grid roles carry the semantics instead
// biome-ignore-all lint/a11y/useFocusableInteractive: the row is the focusable part; its cells are not
import { memo } from 'react';
import { Icon } from '../../components/ui/Icon';
import { abs } from '../../format';
import { type RequestColumn, RQCOLS, statusClass } from '../../model';
import type { ProxyRequest } from '../../types';
import { msText } from './logic';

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
	/** Phone width: the Host cell carries the path under the host. */
	stacked: boolean;
};

const ENDED_EARLY = 'Ended early: the response stopped before it was complete';

function cell(request: ProxyRequest, key: RequestColumn, when: string, stacked: boolean) {
	switch (key) {
		case 'host':
			return stacked ? (
				<>
					<span className="rq-h">{request.hostname}</span>
					<span className="rq-p mono">{request.path}</span>
				</>
			) : (
				request.hostname
			);
		case 'path':
			return <span className="mono">{request.path}</span>;
		case 'status':
			return request.aborted ? (
				<span className={`rq-ab ${statusClass(request.status)}`} data-tip={ENDED_EARLY}>
					{request.status}
					<Icon name="warn" size={12} />
					<span className="sr">, ended early</span>
				</span>
			) : (
				<span className={statusClass(request.status)}>{request.status}</span>
			);
		case 'ms':
			return msText(request.durationMs, (value) => NUMBER.format(value));
		case 'when':
			return (
				<time dateTime={isoOf(request.timestamp)} data-tip={abs(request.timestamp)}>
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

/** One row (34 px; 44 px stacked on a phone). Memoised: scrolling and the clock re-render only the rows whose props changed. */
export const RequestRow = memo(function RequestRow({
	request,
	id,
	index,
	y,
	cols,
	selected,
	tabStop,
	when,
	stacked,
}: Props) {
	return (
		<div
			className={`rq-row${stacked ? ' rq-stack' : ''}`}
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
					{cell(request, key, when, stacked)}
				</div>
			))}
		</div>
	);
});
