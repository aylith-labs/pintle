import { Fragment, type ReactNode } from 'react';
import { Button, IconButton } from '../../components/ui/Button';
import { Callout } from '../../components/ui/Callout';
import { CopyButton } from '../../components/ui/CopyButton';
import { Icon } from '../../components/ui/Icon';
import { KvGrid } from '../../components/ui/KvGrid';
import { abs, ago, fmtN } from '../../format';
import { isFailure, statusClass } from '../../model';
import { navigate } from '../../state';
import type { ProxyRequest } from '../../types';
import { curlOf, msText, statusMeaning } from './logic';

type Props = {
	request: ProxyRequest;
	now: number;
	/** The request has left the kept buffer since it was selected; these are its last-seen details. */
	dropped: boolean;
	/** The host has a route, so Routes can show it. */
	routed: boolean;
	onClose: () => void;
};

/** A path that may wrap after `/`, `?`, `&` and `=`, never inside a word. */
function Breakable({ text }: { text: string }) {
	const parts = text.split(/(?<=[/?&=])/);
	return (
		<>
			{parts.map((part, at) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: the parts of one fixed string, never reordered
				<Fragment key={at}>
					{part}
					{at < parts.length - 1 && <wbr />}
				</Fragment>
			))}
		</>
	);
}

/** Why a failed request failed, as far as pintle can say. */
function whyFailed(request: ProxyRequest): ReactNode {
	if (request.aborted)
		return 'It ended early: the response stopped before it was complete. Which side closed it is not recorded by pintle.';
	if (request.status >= 500)
		return `Status ${request.status}${statusMeaning(request.status)}. The cause (refused, timed out, reset) is not recorded by pintle.`;
	return `Status ${request.status}${statusMeaning(request.status)}. The reason is not recorded by pintle.`;
}

export function RequestDetail({ request, now, dropped, routed, onClose }: Props) {
	const failed = isFailure(request);
	return (
		<>
			<div className="dt-head rq-dt">
				<div className="dt-title">
					<IconButton icon="back" label="Back to requests" className="back" onClick={onClose} />
					<h2 tabIndex={-1}>
						{request.method}{' '}
						<span className="mono rq-path">
							<Breakable text={request.path} />
						</span>
					</h2>
					<IconButton icon="x" label="Close details" tip="Close details (Esc)" className="rq-close" onClick={onClose} />
				</div>
				<div className="dt-sub">
					<span className={statusClass(request.status)}>{request.status}</span>
					{request.aborted && <span className="rq-ab-sub">ended early</span>}
					<span className="muted">{ago(request.timestamp, now)}</span>
				</div>
				<div className="dt-acts">
					{routed && <Button onClick={() => navigate('routes', { host: request.hostname })}>Open in Routes</Button>}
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
			<div className="dt-sec rq-dt">
				<KvGrid
					rows={[
						['Host', request.hostname],
						[
							'Path',
							<>
								<code className="rq-path">
									<Breakable text={request.path} />
								</code>{' '}
								<span className="faint">query string not kept</span>
							</>,
						],
						['Target', <code key="to">{request.target}</code>],
						['Status', `${request.status}${statusMeaning(request.status)}`],
						['Duration', `${msText(request.durationMs, fmtN)} ms`, 'num'],
						['Size', request.bytes == null ? '—' : `${fmtN(request.bytes)} bytes`, 'num'],
						['At', abs(request.timestamp)],
						failed && ['Why it failed', whyFailed(request)],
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
