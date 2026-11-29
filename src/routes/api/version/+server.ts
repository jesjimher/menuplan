import { json } from '@sveltejs/kit';
import { getVersion } from '$lib/server/changes.js';

// Consultado cada pocos segundos por cada pestaña visible: respuesta mínima y sin caché
export function GET() {
	return json({ version: getVersion() }, { headers: { 'Cache-Control': 'no-store' } });
}
