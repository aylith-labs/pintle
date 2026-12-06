import { CopyButton } from '../../components/ui/CopyButton';

/** A code sample with its Copy button in a bar above it, so the button never covers a line. */
export function CodeBox({ text, label = 'Copy' }: { text: string; label?: string }) {
	return (
		<div className="codebox">
			<div className="codebar">
				<CopyButton variant="ghost" text={text} label={label} />
			</div>
			<pre className="code">{text}</pre>
		</div>
	);
}
