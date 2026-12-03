import type { Handle, HandleServerError, ServerInit } from '@sveltejs/kit';
import { consolidateSchedules } from '$lib/server/scheduleFreeze.js';
import { bumpVersion, VERSION_HEADER } from '$lib/server/changes.js';
import { startMealieAutoSync } from '$lib/server/mealie.js';

// Sincronización periódica de recetas desde Mealie (no hace nada si no está configurado)
export const init: ServerInit = () => {
	startMealieAutoSync();
};

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export const handle: Handle = async ({ event, resolve }) => {
	// Guardar en week_plans lo programado para los días ya pasados (no hace nada si ya está al día)
	try {
		consolidateSchedules();
	} catch (e) {
		console.error(`[${new Date().toISOString()}] Error al consolidar programaciones:`, e);
	}
	const response = await resolve(event);
	// Subir la versión de datos tras cada escritura con éxito (API o form actions) para que
	// las pestañas abiertas lo detecten al sondear /api/version. La nueva versión va en una
	// cabecera para que la pestaña que hizo el cambio sepa que es suyo y no recargue.
	if (!READ_METHODS.has(event.request.method) && response.status < 400) {
		const version = bumpVersion();
		try {
			response.headers.set(VERSION_HEADER, version);
		} catch {
			// Cabeceras inmutables (p. ej. Response.redirect): copiar la respuesta
			const copy = new Response(response.body, response);
			copy.headers.set(VERSION_HEADER, version);
			return copy;
		}
	}
	return response;
};

export const handleError: HandleServerError = ({ error, event }) => {
	const reqId = crypto.randomUUID().slice(0, 8);
	console.error(`[${new Date().toISOString()}] [${reqId}] Error en ${event.request.method} ${event.url.pathname}:`, error);
	return { message: 'Error interno del servidor', status: 500 };
};
