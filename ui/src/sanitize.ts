import { GROUPINGS, RCOLS, RQCOLS } from './model';
import { CLASSES, DURATION_OPTIONS, RANGE_OPTIONS } from './pages/requests/logic';
import { FILTER_LABELS } from './pages/routes/helpers';
import { DEF, type View, type ViewPatch } from './state';

const ONE: Partial<Record<keyof View, string[]>> = {
	grp: Object.keys(GROUPINGS),
	sort: Object.keys(RCOLS),
	dir: ['asc', 'desc'],
	rsort: Object.keys(RQCOLS),
	rdir: ['asc', 'desc'],
	dur: DURATION_OPTIONS.map((option) => option.value),
	range: RANGE_OPTIONS.map((option) => option.value),
};
const MANY: Partial<Record<keyof View, string[]>> = {
	src: Object.keys(FILTER_LABELS.src),
	kind: Object.keys(FILTER_LABELS.kind),
	stf: Object.keys(FILTER_LABELS.stf),
	scls: CLASSES,
	cols: Object.keys(RCOLS),
	rcols: Object.keys(RQCOLS),
};

/** Values a pasted or hand-edited URL carries that no control can produce, replaced by what a control would show. */
export function cleanView(view: View): ViewPatch {
	const patch: Record<string, string> = {};
	for (const [key, allowed] of Object.entries(ONE) as [keyof View, string[]][]) {
		const value = String(view[key]);
		if (!allowed.includes(value)) patch[key] = String(DEF[key]);
	}
	for (const [key, allowed] of Object.entries(MANY) as [keyof View, string[]][]) {
		const value = String(view[key]);
		if (!value) continue;
		const kept = value.split(',').filter((item) => allowed.includes(item));
		const columns = key === 'cols' || key === 'rcols';
		const withHost = columns && kept.length > 0 && !kept.includes('host') ? ['host', ...kept] : kept;
		const next = columns && kept.length === 0 ? String(DEF[key]) : withHost.join(',');
		if (next !== value) patch[key] = next;
	}
	return patch as ViewPatch;
}
