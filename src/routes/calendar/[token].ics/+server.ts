import { error } from '@sveltejs/kit';
import { calendarResponse, isValidCalendarToken } from '$lib/server/calendar.js';
import type { RequestHandler } from './$types';

// Calendario de la planificación para Google Calendar & co. Fuera de la autenticación del proxy:
// el token de la URL es lo único que lo protege.
export const GET: RequestHandler = ({ params, url }) => {
	if (!isValidCalendarToken(params.token)) error(404, 'No encontrado');
	return calendarResponse(url.origin, 'todo');
};
