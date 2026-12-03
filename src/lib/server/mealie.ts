// Sincronización de recetas desde Mealie (solo lectura: Mealie es la fuente de verdad).
// Las recetas de Mealie se guardan como recetas normales con `mealie_id`, para que el resto
// de la app (planificador, reglas, semanas, programaciones) siga usando `recipe_id` local y
// consultas síncronas. Nombre, descripción, tags e imagen vienen de Mealie; `min_days` es
// propio de menuplan (al crearlas se usa el valor por defecto, -1).
//
// - Solo se importan las recetas con algún tag de uso (comida, cena, acompañamiento).
// - Una receta local sin `mealie_id` con el mismo nombre se vincula (conserva su histórico).
// - Si una receta desaparece de Mealie (o pierde los tags de uso): se borra si no se usa en
//   ninguna semana ni programación; si se usa, se archiva. Si vuelve, se desarchiva.
import { getDb } from '$lib/db/index.js';
import { toStoredRecipeImage } from './recipeImage.js';
import { bumpVersion } from './changes.js';
import type { MealieSyncResult, MealieStatus } from '$lib/types/index.js';

export type { MealieSyncResult, MealieStatus };

const USAGE_TAGS = ['comida', 'cena', 'acompañamiento'];
const PER_PAGE = 100;
const FETCH_TIMEOUT_MS = 20_000;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const DETAIL_CONCURRENCY = 4;
const AUTO_SYNC_INTERVAL_MS = 15 * 60 * 1000;
const AUTO_SYNC_FIRST_DELAY_MS = 10_000;

export interface MealieConfig {
	url: string;
	token: string;
}

// ---- Configuración (en la tabla options; el token nunca sale hacia el cliente) ----

function getOpt(key: string): string | null {
	const row = getDb().prepare('SELECT value FROM options WHERE key = ?').get(key) as { value: string } | undefined;
	return row?.value ?? null;
}

function setOpt(key: string, value: string | null): void {
	const db = getDb();
	if (value === null) db.prepare('DELETE FROM options WHERE key = ?').run(key);
	else db.prepare('INSERT OR REPLACE INTO options (key, value) VALUES (?, ?)').run(key, value);
}

export function normalizeMealieUrl(url: string): string {
	return url.trim().replace(/\/+$/, '');
}

export function getMealieConfig(): MealieConfig | null {
	const url = getOpt('mealie_url');
	const token = getOpt('mealie_token');
	return url && token ? { url, token } : null;
}

/** Guarda la URL y, si no viene vacío, el token. URL vacía = desactivar la integración. */
export function setMealieConfig(url: string, token: string | null): void {
	const u = normalizeMealieUrl(url);
	if (u && !/^https?:\/\//i.test(u)) throw new Error('La URL de Mealie debe empezar por http:// o https://');
	setOpt('mealie_url', u || null);
	if (!u) setOpt('mealie_token', null);
	else if (token?.trim()) setOpt('mealie_token', token.trim());
}

export function getMealieStatus(): MealieStatus {
	const raw = getOpt('mealie_last_result');
	let lastResult: MealieSyncResult | null = null;
	try { lastResult = raw ? JSON.parse(raw) : null; } catch { /* resultado antiguo ilegible */ }
	return {
		url: getOpt('mealie_url') ?? '',
		hasToken: !!getOpt('mealie_token'),
		lastSync: getOpt('mealie_last_sync'),
		lastResult,
		lastError: getOpt('mealie_last_error'),
		running: !!state.running
	};
}

// ---- Cliente de la API de Mealie ----

interface MealieTag { name: string }
interface MealieSummary {
	id: string;
	slug: string;
	name: string;
	description?: string | null;
	image?: string | null;
	tags?: MealieTag[] | null;
	recipeCategory?: MealieTag[] | null;
	updatedAt?: string | null;
	dateUpdated?: string | null;
}
interface MealieIngredient {
	title?: string | null;
	display?: string | null;
	originalText?: string | null;
	note?: string | null;
	quantity?: number | null;
	unit?: { name?: string } | null;
	food?: { name?: string } | null;
}
interface MealieInstruction { title?: string | null; text?: string | null }
interface MealieDetail extends MealieSummary {
	recipeIngredient?: MealieIngredient[] | null;
	recipeInstructions?: MealieInstruction[] | null;
}

type FetchFn = typeof fetch;

async function mealieFetch(cfg: MealieConfig, path: string, fetchFn: FetchFn): Promise<Response> {
	let res: Response;
	try {
		res = await fetchFn(`${cfg.url}${path}`, {
			headers: { Authorization: `Bearer ${cfg.token}`, Accept: 'application/json' },
			signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
		});
	} catch (e) {
		throw new Error(`No se pudo conectar con Mealie (${path}): ${e instanceof Error ? e.message : e}`);
	}
	if (res.status === 401 || res.status === 403) throw new Error('Mealie rechazó el token (401/403)');
	if (!res.ok) throw new Error(`Mealie respondió ${res.status} en ${path}`);
	return res;
}

async function mealieJson<T>(cfg: MealieConfig, path: string, fetchFn: FetchFn): Promise<T> {
	return (await mealieFetch(cfg, path, fetchFn)).json() as Promise<T>;
}

async function listAllRecipes(cfg: MealieConfig, fetchFn: FetchFn): Promise<MealieSummary[]> {
	const all: MealieSummary[] = [];
	for (let page = 1; ; page++) {
		const data = await mealieJson<{ items?: MealieSummary[]; total_pages?: number; totalPages?: number }>(
			cfg, `/api/recipes?page=${page}&perPage=${PER_PAGE}&orderBy=name&orderDirection=asc`, fetchFn
		);
		const items = data.items ?? [];
		all.push(...items);
		const totalPages = data.total_pages ?? data.totalPages ?? 1;
		if (items.length === 0 || page >= totalPages) break;
	}
	return all;
}

async function getGroupSlug(cfg: MealieConfig, fetchFn: FetchFn): Promise<string | null> {
	try {
		const me = await mealieJson<{ groupSlug?: string }>(cfg, '/api/users/self', fetchFn);
		return me.groupSlug ?? null;
	} catch {
		return null; // solo sirve para el enlace; sin él se usa la ruta antigua
	}
}

async function downloadImage(cfg: MealieConfig, recipeId: string, fetchFn: FetchFn): Promise<Buffer> {
	const res = await mealieFetch(cfg, `/api/media/recipes/${encodeURIComponent(recipeId)}/images/original.webp`, fetchFn);
	const buf = Buffer.from(await res.arrayBuffer());
	if (buf.length > MAX_IMAGE_BYTES) throw new Error('imagen demasiado grande');
	return toStoredRecipeImage(buf);
}

// ---- Conversión ----

/** Tags de Mealie (tags + categorías) en el formato de menuplan: minúsculas, sin comas, sin repetir. */
export function mealieTags(r: MealieSummary): string[] {
	const names = [...(r.tags ?? []), ...(r.recipeCategory ?? [])].map(t => (t?.name ?? '').replace(/,/g, ' ').trim().toLowerCase());
	return [...new Set(names.filter(Boolean))];
}

function ingredientText(i: MealieIngredient): string {
	const display = (i.display ?? '').trim();
	if (display) return display;
	const original = (i.originalText ?? '').trim();
	if (original) return original;
	return [i.quantity || '', i.unit?.name, i.food?.name, i.note].filter(Boolean).join(' ').trim();
}

/** Descripción de menuplan: descripción de Mealie + ingredientes + pasos. */
export function mealieDescription(r: MealieDetail): string {
	const parts: string[] = [];
	if (r.description?.trim()) parts.push(r.description.trim());

	const ingLines: string[] = [];
	for (const ing of r.recipeIngredient ?? []) {
		if (ing.title?.trim()) ingLines.push(`${ingLines.length ? '\n' : ''}${ing.title.trim()}:`);
		const text = ingredientText(ing);
		if (text) ingLines.push(`- ${text}`);
	}
	if (ingLines.length) parts.push(`Ingredientes:\n${ingLines.join('\n')}`);

	const stepLines: string[] = [];
	let n = 0;
	for (const step of r.recipeInstructions ?? []) {
		if (step.title?.trim()) stepLines.push(`${stepLines.length ? '\n' : ''}${step.title.trim()}:`);
		const text = (step.text ?? '').trim();
		if (text) stepLines.push(`${++n}. ${text}`);
	}
	if (stepLines.length) parts.push(`Preparación:\n${stepLines.join('\n')}`);

	return parts.join('\n\n');
}

function recipeLink(cfg: MealieConfig, groupSlug: string | null, slug: string): string {
	return groupSlug ? `${cfg.url}/g/${encodeURIComponent(groupSlug)}/r/${encodeURIComponent(slug)}` : `${cfg.url}/recipe/${encodeURIComponent(slug)}`;
}

const normName = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
	const out: R[] = new Array(items.length);
	let next = 0;
	const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
		while (next < items.length) {
			const i = next++;
			out[i] = await fn(items[i]);
		}
	});
	await Promise.all(workers);
	return out;
}

// ---- Sincronización ----

interface LocalRow {
	id: number;
	name: string;
	mealie_id: string | null;
	mealie_url: string | null;
	mealie_updated_at: string | null;
	mealie_image: string | null;
	archived: number;
}

interface Pending {
	summary: MealieSummary;
	local: LocalRow | null;
	link: boolean;
	detail?: MealieDetail;
	image?: Buffer | null; // undefined = no tocar, null = sin imagen nueva
	error?: string;
}

/**
 * Trae las recetas de Mealie y actualiza la caché local. Primero descarga todo lo que ha
 * cambiado y luego escribe en una sola transacción; si falla la lista no se toca nada.
 */
export async function syncMealie(fetchFn: FetchFn = fetch): Promise<MealieSyncResult> {
	const cfg = getMealieConfig();
	if (!cfg) throw new Error('Mealie no está configurado');
	const db = getDb();

	const summaries = await listAllRecipes(cfg, fetchFn);
	const groupSlug = await getGroupSlug(cfg, fetchFn);
	const usable = summaries.filter(s => s.id && mealieTags(s).some(t => USAGE_TAGS.includes(t)));

	const locals = db.prepare(`
		SELECT id, name, mealie_id, mealie_url, mealie_updated_at, mealie_image, archived FROM recipes
	`).all() as LocalRow[];
	const byMealieId = new Map(locals.filter(l => l.mealie_id).map(l => [l.mealie_id!, l]));

	// Si Mealie devuelve una lista vacía y teníamos recetas suyas, lo más probable es un error
	// (otro usuario, otro grupo...): no archivar ni borrar nada.
	if (summaries.length === 0 && byMealieId.size > 0) {
		throw new Error('Mealie no devolvió ninguna receta; no se cambia nada');
	}

	// Recetas locales (no de Mealie) por nombre, para vincular
	const localByName = new Map<string, LocalRow>();
	for (const l of [...locals].sort((a, b) => a.id - b.id)) {
		if (!l.mealie_id && !localByName.has(normName(l.name))) localByName.set(normName(l.name), l);
	}

	const pending: Pending[] = [];
	for (const s of usable) {
		let local = byMealieId.get(s.id) ?? null;
		let link = false;
		if (!local) {
			local = localByName.get(normName(s.name)) ?? null;
			if (local) {
				localByName.delete(normName(s.name));
				link = true;
			}
		}
		const updatedAt = s.updatedAt ?? s.dateUpdated ?? '';
		const unchanged = local && !link
			&& local.mealie_updated_at === updatedAt
			&& local.mealie_url === recipeLink(cfg, groupSlug, s.slug)
			&& !local.archived;
		if (!unchanged) pending.push({ summary: s, local, link });
	}

	await mapLimit(pending, DETAIL_CONCURRENCY, async p => {
		try {
			p.detail = await mealieJson<MealieDetail>(cfg, `/api/recipes/${encodeURIComponent(p.summary.slug)}`, fetchFn);
		} catch (e) {
			p.error = `${p.summary.name}: ${e instanceof Error ? e.message : e}`;
			return;
		}
		const img = p.summary.image || null;
		if (img && img !== p.local?.mealie_image) {
			try {
				p.image = await downloadImage(cfg, p.summary.id, fetchFn);
			} catch (e) {
				// Se reintenta en la siguiente sincronización (mealie_image no cambia)
				p.image = null;
				p.error = `${p.summary.name} (imagen): ${e instanceof Error ? e.message : e}`;
			}
		}
	});

	const result: MealieSyncResult = { added: 0, updated: 0, linked: [], archived: [], deleted: 0, unarchived: 0, errors: [] };
	const usableIds = new Set(usable.map(s => s.id));

	const insert = db.prepare(`
		INSERT INTO recipes (name, description, tags, min_days, mealie_id, mealie_url, mealie_updated_at, archived)
		VALUES (?, ?, ?, -1, ?, ?, ?, 0)
	`);
	const update = db.prepare(`
		UPDATE recipes SET name = ?, description = ?, tags = ?, mealie_id = ?, mealie_url = ?, mealie_updated_at = ?, archived = 0
		WHERE id = ?
	`);
	const setImage = db.prepare('UPDATE recipes SET image_data = ?, image_type = ?, mealie_image = ? WHERE id = ?');
	const isUsed = db.prepare(`
		SELECT EXISTS(SELECT 1 FROM week_plans WHERE recipe_id = ?) OR EXISTS(SELECT 1 FROM schedules WHERE recipe_id = ?) AS used
	`);

	db.transaction(() => {
		for (const p of pending) {
			if (p.error && !p.detail) {
				result.errors.push(p.error);
				continue;
			}
			if (p.error) result.errors.push(p.error);
			const s = p.detail!;
			const name = (s.name || p.summary.name).trim();
			const description = mealieDescription(s);
			const tags = mealieTags({ ...p.summary, ...s }).join(',');
			const url = recipeLink(cfg, groupSlug, p.summary.slug);
			// Si falló la imagen, no se guarda la marca de actualización: así se reintenta
			const updatedAt = p.image === null ? null : (p.summary.updatedAt ?? p.summary.dateUpdated ?? '');

			let id: number;
			if (p.local) {
				id = p.local.id;
				update.run(name, description, tags, p.summary.id, url, updatedAt, id);
				if (p.link) result.linked.push(name);
				else if (p.local.archived) result.unarchived++;
				else result.updated++;
			} else {
				id = insert.run(name, description, tags, p.summary.id, url, updatedAt).lastInsertRowid as number;
				result.added++;
			}
			if (p.image) setImage.run(p.image, 'image/webp', p.summary.image, id);
		}

		// Recetas que ya no están en Mealie (o perdieron los tags de uso)
		for (const l of locals) {
			if (!l.mealie_id || usableIds.has(l.mealie_id)) continue;
			const { used } = isUsed.get(l.id, l.id) as { used: number };
			if (used) {
				if (!l.archived) {
					db.prepare('UPDATE recipes SET archived = 1 WHERE id = ?').run(l.id);
					result.archived.push(l.name);
				}
			} else {
				db.prepare('DELETE FROM recipes WHERE id = ?').run(l.id);
				result.deleted++;
			}
		}
	})();

	return result;
}

export function hasChanges(r: MealieSyncResult): boolean {
	return r.added + r.updated + r.deleted + r.unarchived + r.linked.length + r.archived.length > 0;
}

// ---- Ejecución (manual y periódica) ----

// En globalThis para sobrevivir al hot reload de Vite en desarrollo.
const g = globalThis as typeof globalThis & { __menuplanMealie?: { running: Promise<MealieSyncResult> | null; timer: ReturnType<typeof setInterval> | null } };
const state = g.__menuplanMealie ??= { running: null, timer: null };

/** Sincroniza (o se une a la sincronización en curso) y guarda el resultado en options. */
export function runMealieSync(): Promise<MealieSyncResult> {
	if (state.running) return state.running;
	state.running = (async () => {
		try {
			const result = await syncMealie();
			setOpt('mealie_last_sync', new Date().toISOString());
			setOpt('mealie_last_result', JSON.stringify(result));
			setOpt('mealie_last_error', null);
			if (hasChanges(result)) bumpVersion();
			return result;
		} catch (e) {
			setOpt('mealie_last_error', `${new Date().toISOString()} ${e instanceof Error ? e.message : e}`);
			throw e;
		} finally {
			state.running = null;
		}
	})();
	return state.running;
}

/** Arranca la sincronización periódica (no hace nada si ya está en marcha o sin configurar). */
export function startMealieAutoSync(): void {
	if (state.timer) return;
	const tick = () => {
		if (!getMealieConfig()) return;
		runMealieSync().catch(e => console.error(`[${new Date().toISOString()}] Error al sincronizar con Mealie:`, e));
	};
	setTimeout(tick, AUTO_SYNC_FIRST_DELAY_MS).unref?.();
	state.timer = setInterval(tick, AUTO_SYNC_INTERVAL_MS);
	state.timer.unref?.();
}
