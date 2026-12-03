import { getDb } from '$lib/db/index.js';
import type { Recipe } from '$lib/types/index.js';
import { buildSafeUpdate } from './utils.js';
import { getWeekKey, getWeekDates, MS_PER_DAY } from '$lib/utils/dates.js';
import { parseTags } from '$lib/utils/parseTags.js';
import { getWeekData } from './weekplan.js';

const RECIPE_COLS = 'id, name, description, tags, min_days, image_type, created_at, mealie_id, mealie_url, archived';
// Las mismas columnas con alias de tabla `r.`, para las consultas con JOIN
const R_COLS = RECIPE_COLS.split(', ').map(c => `r.${c}`).join(', ');
/** Campos que se pueden editar en menuplan en una receta de Mealie (el resto viene de Mealie). */
const MEALIE_EDITABLE = ['min_days'];
const DEFAULT_TOP_FOR_SLOT_LIMIT = 3;
const DEFAULT_TOP_OVERALL_LIMIT = 20;
const DEFAULT_RECENT_LIMIT = 20;
const DEFAULT_SEARCH_LIMIT = 50;

/** Recetas por nombre. Las archivadas (borradas de Mealie pero en uso) solo con `includeArchived`. */
export function getAllRecipes(includeArchived = false): Recipe[] {
	const db = getDb();
	const where = includeArchived ? '' : 'WHERE archived = 0';
	return db.prepare(`SELECT ${RECIPE_COLS} FROM recipes ${where} ORDER BY name ASC`).all() as Recipe[];
}

/** Las recetas de Mealie solo se pueden cambiar allí (salvo los días mínimos). */
export function isMealieRecipe(id: number): boolean {
	return !!getRecipeById(id)?.mealie_id;
}

export function getRecipeById(id: number): Recipe | undefined {
	const db = getDb();
	return db.prepare(`SELECT ${RECIPE_COLS} FROM recipes WHERE id = ?`).get(id) as Recipe | undefined;
}

export function getRecipeImageData(id: number): { data: Buffer; type: string } | null {
	const db = getDb();
	const row = db.prepare('SELECT image_data, image_type FROM recipes WHERE id = ?').get(id) as { image_data: Buffer | null; image_type: string | null } | undefined;
	if (!row?.image_data || !row.image_type) return null;
	return { data: row.image_data, type: row.image_type };
}

export function setRecipeImage(id: number, data: Buffer, type: string): void {
	const db = getDb();
	db.prepare('UPDATE recipes SET image_data = ?, image_type = ? WHERE id = ?').run(data, type, id);
}

export function clearRecipeImage(id: number): void {
	const db = getDb();
	db.prepare('UPDATE recipes SET image_data = NULL, image_type = NULL WHERE id = ?').run(id);
}

export function createRecipe(data: Omit<Recipe, 'id' | 'created_at' | 'image_type'>): Recipe {
	const db = getDb();
	const result = db.prepare(
		'INSERT INTO recipes (name, description, tags, min_days) VALUES (?, ?, ?, ?)'
	).run(data.name, data.description, data.tags, data.min_days);
	return getRecipeById(result.lastInsertRowid as number)!;
}

export function updateRecipe(id: number, data: Partial<Omit<Recipe, 'id' | 'created_at'>>): Recipe | undefined {
	const allowed = isMealieRecipe(id) ? MEALIE_EDITABLE : ['name', 'description', 'tags', 'min_days'];
	buildSafeUpdate('recipes', id, data as Record<string, unknown>, allowed);
	return getRecipeById(id);
}

export function deleteRecipe(id: number): void {
	const db = getDb();
	db.prepare('DELETE FROM recipes WHERE id = ?').run(id);
}

export function searchRecipes(q: string, mealType?: string): Recipe[] {
	const db = getDb();
	let query = `SELECT ${RECIPE_COLS} FROM recipes WHERE archived = 0`;
	const params: string[] = [];

	if (q) {
		query += ' AND (name LIKE ? OR tags LIKE ?)';
		const like = `%${q}%`;
		params.push(like, like);
	}

	if (mealType) {
		query += " AND (',' || REPLACE(LOWER(tags), ', ', ',') || ',' LIKE '%,' || LOWER(?) || ',%')";
		params.push(mealType);
	}

	query += ` ORDER BY name ASC LIMIT ${DEFAULT_SEARCH_LIMIT}`;
	return db.prepare(query).all(...params) as Recipe[];
}

export function getAllTags(): string[] {
	const db = getDb();
	const rows = db.prepare("SELECT tags FROM recipes WHERE tags != '' AND archived = 0").all() as { tags: string }[];
	const tagSet = new Set<string>();
	for (const row of rows) {
		parseTags(row.tags).forEach(t => tagSet.add(t));
	}
	return Array.from(tagSet).sort();
}

/** Tag que debe tener una receta para un hueco: el de la comida o, en acompañamientos, «acompañamiento». */
export const slotRecipeTag = (mealType: string, isAcc: number) => isAcc ? 'acompañamiento' : mealType;

// Listas del selector de recetas. `isAcc` elige entre platos (is_accompaniment = 0) y acompañamientos
// (is_accompaniment = 1, y además con tag «acompañamiento» aunque antes se colara otra receta).
export function getTopRecipesForSlot(weekday: number, mealType: string, limit = DEFAULT_TOP_FOR_SLOT_LIMIT, isAcc = 0): Recipe[] {
	const db = getDb();
	return db.prepare(`
		SELECT ${R_COLS}, COUNT(*) as freq
		FROM week_plans wp
		JOIN recipes r ON r.id = wp.recipe_id
		WHERE wp.weekday = ? AND wp.meal_type = ? AND wp.is_accompaniment = ? AND r.archived = 0
			AND (? = 0 OR (',' || REPLACE(LOWER(r.tags), ', ', ',') || ',' LIKE '%,' || LOWER(?) || ',%'))
		GROUP BY r.id
		ORDER BY freq DESC
		LIMIT ?
	`).all(weekday, mealType, isAcc ? 1 : 0, isAcc ? 1 : 0, slotRecipeTag(mealType, isAcc), limit) as Recipe[];
}

export function getTopRecipesOverall(mealType: string, limit = DEFAULT_TOP_OVERALL_LIMIT, isAcc = 0): (Recipe & { freq: number })[] {
	const db = getDb();
	return db.prepare(`
		SELECT ${R_COLS}, COUNT(*) as freq
		FROM week_plans wp
		JOIN recipes r ON r.id = wp.recipe_id
		WHERE wp.meal_type = ? AND wp.is_accompaniment = ? AND r.archived = 0
			AND (? = 0 OR (',' || REPLACE(LOWER(r.tags), ', ', ',') || ',' LIKE '%,' || LOWER(?) || ',%'))
		GROUP BY r.id
		ORDER BY freq DESC
		LIMIT ?
	`).all(mealType, isAcc ? 1 : 0, isAcc ? 1 : 0, slotRecipeTag(mealType, isAcc), limit) as (Recipe & { freq: number })[];
}

export function getRecentRecipesForSlot(weekday: number, mealType: string, limit = DEFAULT_RECENT_LIMIT, isAcc = 0): (Recipe & { last_week: string | null })[] {
	const db = getDb();
	return db.prepare(`
		SELECT ${R_COLS}, MAX(wp.week_key) as last_week
		FROM recipes r
		LEFT JOIN week_plans wp ON wp.recipe_id = r.id
		                       AND wp.weekday = ?
		                       AND wp.meal_type = ?
		                       AND wp.is_accompaniment = ?
		WHERE r.archived = 0 AND (',' || REPLACE(LOWER(r.tags), ', ', ',') || ',' LIKE '%,' || LOWER(?) || ',%')
		GROUP BY r.id
		HAVING last_week IS NOT NULL
		ORDER BY last_week DESC
		LIMIT ?
	`).all(weekday, mealType, isAcc ? 1 : 0, slotRecipeTag(mealType, isAcc), limit) as (Recipe & { last_week: string | null })[];
}

export function getOldestPlannedRecipes(mealType: string, limit = DEFAULT_RECENT_LIMIT, isAcc = 0): (Recipe & { last_week: string | null })[] {
	const db = getDb();
	return db.prepare(`
		SELECT ${R_COLS}, MAX(wp.week_key) as last_week
		FROM recipes r
		LEFT JOIN week_plans wp ON wp.recipe_id = r.id AND wp.meal_type = ? AND wp.is_accompaniment = ?
		WHERE r.archived = 0 AND (',' || REPLACE(LOWER(r.tags), ', ', ',') || ',' LIKE '%,' || LOWER(?) || ',%')
		GROUP BY r.id
		ORDER BY last_week ASC NULLS FIRST
		LIMIT ?
	`).all(mealType, isAcc ? 1 : 0, slotRecipeTag(mealType, isAcc), limit) as (Recipe & { last_week: string | null })[];
}

/** Recetas de los `daysBack` días anteriores a `targetDate`. Si el destino es una cena,
 *  también la comida de ese mismo día (cenar las sobras del mediodía). */
export function getRecipesPlannedNearDate(targetDate: Date, daysBack = 7, targetMealType: string = 'comida'): Recipe[] {
	const startDate = new Date(targetDate.getTime() - daysBack * MS_PER_DAY);
	const includeSameDayLunch = targetMealType === 'cena';

	const weekKeys = new Set<string>();
	const cur = new Date(startDate);
	while (cur.getTime() < targetDate.getTime()) {
		weekKeys.add(getWeekKey(cur));
		cur.setUTCDate(cur.getUTCDate() + 1);
	}
	if (includeSameDayLunch) weekKeys.add(getWeekKey(targetDate));
	if (weekKeys.size === 0) return [];

	const targetTime = targetDate.getTime();
	const startTime = startDate.getTime();

	// Usamos getWeekData (en vez de consultar week_plans directamente) porque también
	// incluye las recetas colocadas por programaciones (schedules), que son slots
	// virtuales que nunca se escriben en week_plans.
	const seen = new Map<number, { recipe: Recipe; date: number }>();
	for (const weekKey of weekKeys) {
		const dates = getWeekDates(weekKey);
		for (const slot of getWeekData(weekKey).slots) {
			if (!slot.recipe || slot.is_accompaniment !== 0 || slot.is_leftover !== 0) continue;
			const rowDate = dates[slot.weekday - 1];
			if (!rowDate) continue;
			// La comida va medio día antes que la cena, para ordenar por cercanía.
			const rowTime = rowDate.getTime() + (slot.meal_type === 'cena' ? MS_PER_DAY / 2 : 0);
			const sameDayLunch = includeSameDayLunch && rowDate.getTime() === targetTime && slot.meal_type === 'comida';
			if ((rowTime >= startTime && rowDate.getTime() < targetTime) || sameDayLunch) {
				const existing = seen.get(slot.recipe.id);
				if (!existing || rowTime > existing.date) {
					seen.set(slot.recipe.id, { recipe: slot.recipe, date: rowTime });
				}
			}
		}
	}

	return Array.from(seen.values())
		.sort((a, b) => b.date - a.date)
		.map(v => v.recipe);
}

// Claves reconocidas en el formato de exportación de Plantoeat (más «min days», propia).
// Cualquier otra línea «Algo: …» se trata como continuación del campo actual, para no
// truncar instrucciones que contengan cosas como «Nota: sin sal».
const PLANTOEAT_KEYS = new Set([
	'title', 'description', 'source', 'original_url', 'url', 'yield', 'servings',
	'prep_time', 'cook_time', 'total_time', 'course', 'cuisine', 'main_ingredient',
	'tags', 'ingredients', 'directions', 'notes', 'nutrition', 'rating', 'photo_url',
	'image_url', 'min_days'
]);

export function importPlantoeatRecipes(text: string): Recipe[] {
	const blocks = text.replace(/\r\n/g, '\n').split(/\n-{5,}\n/).filter(b => b.trim());
	const created: Recipe[] = [];

	for (const block of blocks) {
		const lines = block.trim().split('\n');
		const data: Record<string, string> = {};
		let currentKey = '';

		for (const line of lines) {
			const match = line.match(/^([A-Za-z ]+):\s*(.*)$/);
			const key = match?.[1].trim().toLowerCase().replace(/ +/g, '_');
			if (match && key && PLANTOEAT_KEYS.has(key)) {
				currentKey = key;
				data[currentKey] = match[2].trimStart();
			} else if (currentKey) {
				data[currentKey] = (data[currentKey] || '') + '\n' + line;
			}
		}

		for (const k of Object.keys(data)) if (k !== 'directions' && k !== 'description') data[k] = data[k].trim();
		if (!data.title) continue;

		const tags: string[] = [];
		if (data.course) tags.push(data.course.toLowerCase().trim());
		if (data.tags) {
			// Plantoeat uses " ^ " as tag separator, also support comma
			const sep = data.tags.includes('^') ? /\s*\^\s*/ : /,/;
			for (const t of data.tags.split(sep).map(t => t.trim().toLowerCase()).filter(Boolean)) {
				if (!tags.includes(t)) tags.push(t);
			}
		}

		const minDays = parseInt(data.min_days ?? '');

		const recipe = createRecipe({
			name: data.title,
			description: (data.directions || data.description || '').trim(),
			tags: tags.join(','),
			min_days: Number.isNaN(minDays) ? -1 : minDays
		});
		created.push(recipe);
	}

	return created;
}

/** Exporta todas las recetas en formato Plantoeat, reimportable con importPlantoeatRecipes. */
export function exportPlantoeatRecipes(): string {
	return getAllRecipes(true).map(r => {
		const lines = [`Title: ${r.name.replace(/\s*\n\s*/g, ' ').trim()}`];
		const tags = parseTags(r.tags);
		if (tags.length) lines.push(`Tags: ${tags.join(' ^ ')}`);
		if (r.min_days !== -1) lines.push(`Min Days: ${r.min_days}`);
		const directions = (r.description || '')
			.replace(/\r\n/g, '\n')
			.split('\n')
			.map(l => (/^-{5,}$/.test(l.trim()) ? '----' : l))
			.join('\n')
			.trim();
		if (directions) lines.push(`Directions: ${directions}`);
		return lines.join('\n');
	}).join('\n\n-----\n\n') + '\n';
}
