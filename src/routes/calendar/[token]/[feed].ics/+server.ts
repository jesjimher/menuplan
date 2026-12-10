import { error } from '@sveltejs/kit';
import { calendarResponse, isValidCalendarToken, SPLIT_FEEDS, type CalendarFeed } from '$lib/server/calendar.js';
import type { RequestHandler } from './$types';

// Calendarios separados de platos y acompañamientos. Igual que /calendar/<token>.ics,
// fuera de la autenticación del proxy: el token de la URL es lo único que lo protege.
export const GET: RequestHandler = ({ params, url }) => {
	const feed = params.feed as CalendarFeed;
	if (!SPLIT_FEEDS.includes(feed) || !isValidCalendarToken(params.token)) error(404, 'No encontrado');
	return calendarResponse(url.origin, feed);
};
