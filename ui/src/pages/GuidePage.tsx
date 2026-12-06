import { useEffect } from 'react';
import { setView, useView } from '../state';
import { isTopic, TOPICS, TopicBody, type TopicId } from './guide/Topics';
import type { GuidePageProps } from './types';
import './guide/guide.css';

/** Seven topics, the chosen one in the URL. Renders with no data, so it still works when pintle is down. */
export function GuidePage(props: GuidePageProps) {
	const [view] = useView();
	const known = isTopic(view.topic);
	const topic: TopicId = known ? (view.topic as TopicId) : TOPICS[0][0];
	// An unknown topic in a link opens the first one, and the URL says so (in place, so Back still works).
	useEffect(() => {
		if (!known) setView({ topic: TOPICS[0][0] });
	}, [known]);
	const pick = (id: string) => {
		if (id !== topic) setView({ topic: id }, { push: true });
	};
	return (
		<div className="guide">
			<nav aria-label="Guide topics">
				{TOPICS.map(([id, label]) => (
					<button key={id} type="button" aria-current={id === topic} onClick={() => pick(id)}>
						{label}
					</button>
				))}
				<label className="navpick">
					<span className="sr">Topic</span>
					<select value={topic} onChange={(event) => pick(event.target.value)}>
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
