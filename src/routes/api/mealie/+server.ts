import { json } from '@sveltejs/kit';
import { getMealieStatus } from '$lib/server/mealie.js';

/** Estado de la integración con Mealie (sin el token). */
export async function GET() {
	return json(getMealieStatus());
}
