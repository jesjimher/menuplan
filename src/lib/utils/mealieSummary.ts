import type { MealieSyncResult } from '$lib/types/index.js';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Resumen legible del resultado de una sincronización con Mealie. */
export function formatMealieResult(r: MealieSyncResult): string {
	const parts: string[] = [];
	if (r.added) parts.push(plural(r.added, 'nueva', 'nuevas'));
	if (r.updated) parts.push(plural(r.updated, 'actualizada', 'actualizadas'));
	if (r.linked.length) parts.push(`${plural(r.linked.length, 'vinculada', 'vinculadas')} por nombre (${r.linked.join(', ')})`);
	if (r.unarchived) parts.push(plural(r.unarchived, 'recuperada', 'recuperadas'));
	if (r.archived.length) parts.push(`${plural(r.archived.length, 'archivada', 'archivadas')} (${r.archived.join(', ')})`);
	if (r.deleted) parts.push(plural(r.deleted, 'borrada', 'borradas'));
	let text = parts.length ? `Recetas: ${parts.join(', ')}.` : 'Sin cambios.';
	if (r.errors.length) text += ` Errores: ${r.errors.join('; ')}`;
	return text;
}
