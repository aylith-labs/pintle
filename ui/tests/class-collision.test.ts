import { expect, test } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Tailwind ships these as utilities: a component class of the same name inherits their declaration (`fixed` → position: fixed).
const UTILITIES = new Set([
	'fixed',
	'absolute',
	'relative',
	'sticky',
	'static',
	'hidden',
	'block',
	'inline',
	'flex',
	'grid',
	'table',
	'contents',
	'truncate',
	'container',
	'border',
	'rounded',
	'shadow',
	'invisible',
	'visible',
	'collapse',
	'isolate',
	'transition',
	'transform',
	'filter',
]);

function files(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		return statSync(path).isDirectory() ? files(path) : [path];
	});
}

test('no component class name doubles as a Tailwind utility', () => {
	const offenders: string[] = [];
	for (const path of files(join(import.meta.dir, '../src'))) {
		const source = readFileSync(path, 'utf8');
		if (path.endsWith('.css')) {
			for (const match of source.matchAll(/\.([a-z][a-z0-9-]*)(?![a-z0-9-])/g)) {
				if (UTILITIES.has(match[1])) offenders.push(`${path}: .${match[1]}`);
			}
		} else if (path.endsWith('.tsx')) {
			for (const match of source.matchAll(/className=\{?[`"']([^`"']*)/g)) {
				for (const token of match[1].split(/[\s${}]+/)) {
					if (UTILITIES.has(token)) offenders.push(`${path}: className ${token}`);
				}
			}
		}
	}
	expect(offenders).toEqual([]);
});
