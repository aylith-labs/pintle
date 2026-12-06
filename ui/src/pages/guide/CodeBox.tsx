import { CopyButton } from '../../components/ui/CopyButton';

/** A code sample with its Copy button inside the box. */
export function CodeBox({ text }: { text: string }) {
	return (
		<div className="codebox">
			<pre className="code">{text}</pre>
			<CopyButton text={text} />
		</div>
	);
}
