import { Button, IconButton } from '../../components/ui/Button';
import { Callout } from '../../components/ui/Callout';
import { CopyButton } from '../../components/ui/CopyButton';
import { Icon } from '../../components/ui/Icon';
import { KvGrid } from '../../components/ui/KvGrid';
import { abs, ago, fmtN } from '../../format';
import { statusClass } from '../../model';
import { navigate } from '../../state';
import type { ProxyRequest } from '../../types';
import { curlOf, statusMeaning } from './logic';

type Props = {
	request: ProxyRequest;
	now: number;
	/** The request has left the kept buffer since it was selected; these are its last-seen details. */
	dropped: boolean;
	onBack: () => void;
};

export function RequestDetail({ request, now, dropped, onBack }: Props) {
	const failed = request.status >= 500;
	return (
		<>
			<div className="dt-head">
				<div className="dt-title">
					<IconButton icon="back" label="Back to requests" className="back" onClick={onBack} />
					<h2 tabIndex={-1}>
						{request.method} <span className="mono">{request.path}</span>
					</h2>
				</div>
				<div className="dt-sub">
					<span className={statusClass(request.status)}>{request.status}</span>
					<span className="muted">{ago(request.timestamp, now)}</span>
				</div>
				<div className="dt-acts">
					<Button onClick={() => navigate('routes', { host: request.hostname })}>
						Open {request.hostname} in Routes
					</Button>
					<CopyButton text={curlOf(request)} label="Copy as curl" />
				</div>
			</div>
			{dropped && (
				<Callout className="rq-seen" tone="warn">
					<p>
						<b>No longer among the kept requests.</b>
					</p>
					<p>pintle dropped it to make room for newer ones; this is what the list showed when you last saw it.</p>
				</Callout>
			)}
			<div className="dt-sec">
				<KvGrid
					rows={[
						['Host', request.hostname],
						[
							'Path',
							<>
								<code>{request.path}</code> <span className="faint">query string not kept</span>
							</>,
						],
						['Sent to', <code key="to">{request.target}</code>],
						['Status', `${request.status}${statusMeaning(request.status)}`],
						['Duration', `${fmtN(Math.round(request.durationMs))} ms`, 'num'],
						['Size', request.bytes == null ? '—' : `${fmtN(request.bytes)} bytes`, 'num'],
						request.aborted && ['Ended early', 'The response stopped before it was complete'],
						['At', abs(request.timestamp)],
						failed && [
							'Why it failed',
							<>
								Not recorded (refused, timeout, reset) <span className="nb">needs backend</span>
							</>,
						],
					]}
				/>
			</div>
		</>
	);
}

type EmptyProps = { hasSelection: boolean; onClear: () => void };

/** The pane with nothing to show: no selection yet, or a selection that never reached this browser. */
export function DetailEmpty({ hasSelection, onClear }: EmptyProps) {
	return (
		<div className="pt-detail-empty">
			<Icon name="info" size={20} />
			<p>
				{hasSelection
					? 'That request is no longer among the kept ones.'
					: 'Select a request to see every field pintle recorded for it.'}
			</p>
			{hasSelection && (
				<Button variant="ghost" onClick={onClear}>
					Clear selection
				</Button>
			)}
		</div>
	);
}
