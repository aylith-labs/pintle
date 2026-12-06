import { Icon } from '../../components/ui/Icon';
import { Popover } from '../../components/ui/Popover';
import type { ModelHost } from '../../model';
import { nounFor } from './helpers';

/** "3 replicas" / "2 paths": opens every path, target and container of the host. */
export function PathsButton({ host, tabbable = true }: { host: ModelHost; tabbable?: boolean }) {
	const noun = nounFor(host.paths);
	const heading = `${host.host}: ${host.paths.length} ${noun}`;
	return (
		<Popover
			label={heading}
			trigger={({ onClick, ...rest }) => (
				<button
					type="button"
					className="paths"
					tabIndex={tabbable ? 0 : -1}
					{...rest}
					onClick={(event) => {
						event.stopPropagation();
						onClick();
					}}
				>
					{host.paths.length} {noun} <Icon name="chev" size={12} />
				</button>
			)}
		>
			<h4>{heading}</h4>
			<div className="pathlist">
				<span className="h">Path</span>
				<span className="h">Target</span>
				<span className="h">Container</span>
				{host.paths.map((path, index) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: paths have no id; the list is static while open
					<PathRow key={index} path={path.path} target={path.target} container={path.container} />
				))}
			</div>
		</Popover>
	);
}

function PathRow({ path, target, container }: { path: string; target: string; container?: string }) {
	return (
		<>
			<code>{path}</code>
			<code>{target}</code>
			<span className="mono muted">{container ?? '—'}</span>
		</>
	);
}
