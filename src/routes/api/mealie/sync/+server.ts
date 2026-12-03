import { error, json } from '@sveltejs/kit';
import { getMealieConfig, runMealieSync } from '$lib/server/mealie.js';

/** Sincroniza ahora las recetas desde Mealie y devuelve el resumen. */
export async function POST() {
	if (!getMealieConfig()) throw error(400, 'Mealie no está configurado');
	try {
		return json(await runMealieSync());
	} catch (e) {
		throw error(502, e instanceof Error ? e.message : 'Error al sincronizar con Mealie');
	}
}
