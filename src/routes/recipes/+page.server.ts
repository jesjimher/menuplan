import { fail } from '@sveltejs/kit';
import type { Actions } from './$types.js';
import { getDb } from '$lib/db/index.js';
import { getAllRecipes, getAllTags, createRecipe, updateRecipe, deleteRecipe, importPlantoeatRecipes, isMealieRecipe } from '$lib/server/recipes.js';
import { getMealieStatus, runMealieSync } from '$lib/server/mealie.js';
import { parseTags } from '$lib/utils/parseTags.js';

export function load() {
	return {
		recipes: getAllRecipes(true),
		allTags: getAllTags(),
		mealieEnabled: !!getMealieStatus().url
	};
}

export const actions: Actions = {
	create: async ({ request }) => {
		const fd = await request.formData();
		const name = fd.get('name')?.toString().trim();
		if (!name) return fail(400, { error: 'El nombre es obligatorio' });
		const recipe = createRecipe({
			name,
			description: fd.get('description')?.toString() ?? '',
			tags: fd.get('tags')?.toString() ?? '',
			min_days: parseInt(fd.get('min_days')?.toString() ?? '-1')
		});
		return { createdId: recipe.id };
	},
	update: async ({ request }) => {
		const fd = await request.formData();
		const id = parseInt(fd.get('id')?.toString() ?? '');
		const name = fd.get('name')?.toString().trim();
		if (!id || !name) return fail(400, { error: 'Datos incompletos' });
		updateRecipe(id, {
			name,
			description: fd.get('description')?.toString() ?? '',
			tags: fd.get('tags')?.toString() ?? '',
			min_days: parseInt(fd.get('min_days')?.toString() ?? '-1')
		});
		return { updatedId: id };
	},
	delete: async ({ request }) => {
		const fd = await request.formData();
		const id = parseInt(fd.get('id')?.toString() ?? '');
		if (!id) return fail(400, { error: 'ID inválido' });
		if (isMealieRecipe(id)) return fail(409, { error: 'Esta receta se gestiona en Mealie: bórrala allí' });
		deleteRecipe(id);
	},
	import: async ({ request }) => {
		const fd = await request.formData();
		const text = fd.get('import_text')?.toString();
		if (!text) return fail(400, { error: 'No hay texto para importar' });
		const imported = importPlantoeatRecipes(text);
		return { importedCount: imported.length };
	},
	mealieSync: async () => {
		try {
			return { mealieResult: await runMealieSync() };
		} catch (e) {
			return fail(502, { error: e instanceof Error ? e.message : 'Error al sincronizar con Mealie' });
		}
	},
	bulkTag: async ({ request }) => {
		const fd = await request.formData();
		const tag = fd.get('tag')?.toString().trim().toLowerCase();
		const ids = fd.get('ids')?.toString().split(',').map(Number).filter(Boolean);
		if (!tag || !ids?.length) return fail(400, { error: 'Datos incompletos' });

		const allRecipes = getAllRecipes();
		getDb().transaction(() => {
			for (const id of ids) {
				const recipe = allRecipes.find(r => r.id === id);
				if (!recipe) continue;
				const current = parseTags(recipe.tags);
				if (current.includes(tag)) continue;
				updateRecipe(id, { tags: [...current, tag].join(',') });
			}
		})();
	},
	bulkDelete: async ({ request }) => {
		const fd = await request.formData();
		const ids = fd.get('ids')?.toString().split(',').map(Number).filter(Boolean);
		if (!ids?.length) return fail(400, { error: 'Datos incompletos' });
		getDb().transaction(() => {
			// Las de Mealie se borran allí (si no, volverían en la siguiente sincronización)
			for (const id of ids) if (!isMealieRecipe(id)) deleteRecipe(id);
		})();
	}
};
