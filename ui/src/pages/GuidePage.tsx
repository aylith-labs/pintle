import { setView, useView } from '../state';
import { isTopic, TOPICS, TopicBody, type TopicId } from './guide/Topics';
import type { GuidePageProps } from './types';
import './guide/guide.css';

/** Seven topics, the chosen one in the URL. Renders with no data, so it still works when pintle is down. */
export function GuidePage(props: GuidePageProps) {
	const [view] = useView();
	const topic: TopicId = isTopic(view.topic) ? view.topic : 'add';
	return (
		<div className="guide">
			<nav aria-label="Guide topics">
				{TOPICS.map(([id, label]) => (
					<button key={id} type="button" aria-current={id === topic} onClick={() => setView({ topic: id })}>
						{label}
					</button>
				))}
				<label className="navpick">
					<span className="sr">Topic</span>
					<select value={topic} onChange={(event) => setView({ topic: event.target.value })}>
						{TOPICS.map(([id, label]) => (
							<option key={id} value={id}>
								{label}
							</option>
						))}
					</select>
				</label>
			</nav>
			<article>
				<div>
					<TopicBody topic={topic} props={props} />
				</div>
			</article>
		</div>
	);
}
