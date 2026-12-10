import { error } from '@sveltejs/kit';
import { buildCalendarIcs, isValidCalendarToken } from '$lib/server/calendar.js';
import type { RequestHandler } from './$types';

// Calendario de la planificación para Google Calendar & co. Fuera de Authelia (ver Caddy):
// el token de la URL es lo único que lo protege.
export const GET: RequestHandler = ({ params, url }) => {
	if (!isValidCalendarToken(params.token)) error(404, 'No encontrado');
	return new Response(buildCalendarIcs(url.origin), {
		headers: {
			'Content-Type': 'text/calendar; charset=utf-8',
			'Content-Disposition': 'inline; filename="menu.ics"',
			'Cache-Control': 'no-cache'
		}
	});
};
