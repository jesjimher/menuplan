// Calendario iCalendar (.ics) de la planificación, para suscribirse desde Google Calendar u otros.
// Se sirve sin autenticación: el token secreto de la URL hace de contraseña.
//   /calendar/<token>.ics                  todo (los acompañamientos con prefijo «Acomp.: »)
//   /calendar/<token>/platos.ics           solo platos
//   /calendar/<token>/acompanamientos.ics  solo acompañamientos
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { getDb } from '$lib/db/index.js';
import { getWeekData } from './weekplan.js';
import { getWeekKey, weekKeyToIndex, indexToWeekKey, weekdayDateKey } from '$lib/utils/dates.js';
import type { MealType, SlotData, WeekData } from '$lib/types/index.js';

const TOKEN_KEY = 'calendar_token';
const SPLIT_KEY = 'calendar_split';
const TIMES_KEY = 'calendar_times';

export type CalendarFeed = 'todo' | 'platos' | 'acompanamientos';
export const SPLIT_FEEDS: CalendarFeed[] = ['platos', 'acompanamientos'];

const FEED_NAMES: Record<CalendarFeed, string> = {
	todo: 'Menú',
	platos: 'Menú · platos',
	acompanamientos: 'Menú · acompañamientos'
};

/** Semanas que se publican alrededor de la actual. */
export const CALENDAR_WEEKS_BEFORE = 4;
export const CALENDAR_WEEKS_AFTER = 8;

/** Hora (local de Madrid, «HH:MM») de los platos y de los acompañamientos de cada comida; configurable en Opciones. */
export type CalendarTimes = Record<'comida' | 'comida_acc' | 'cena' | 'cena_acc', string>;
export const DEFAULT_CALENDAR_TIMES: CalendarTimes = { comida: '14:00', comida_acc: '14:30', cena: '21:00', cena_acc: '21:30' };
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const MEAL_DURATION = 'PT30M';
const TZID = 'Europe/Madrid';

function getStoredToken(): string | null {
	const row = getDb().prepare('SELECT value FROM options WHERE key = ?').get(TOKEN_KEY) as { value: string } | undefined;
	return row?.value || null;
}

function storeNewToken(): string {
	const token = randomBytes(24).toString('base64url');
	getDb().prepare('INSERT OR REPLACE INTO options (key, value) VALUES (?, ?)').run(TOKEN_KEY, token);
	return token;
}

/** Token del calendario; lo crea la primera vez. */
export function getCalendarToken(): string {
	return getStoredToken() ?? storeNewToken();
}

/** Sustituye el token: la URL anterior deja de funcionar. */
export function regenerateCalendarToken(): string {
	return storeNewToken();
}

export function isValidCalendarToken(candidate: string): boolean {
	const token = getStoredToken();
	if (!token) return false;
	const a = Buffer.from(candidate);
	const b = Buffer.from(token);
	return a.length === b.length && timingSafeEqual(a, b);
}

/** Si en Opciones se ofrecen platos y acompañamientos en calendarios separados. */
export function getCalendarSplit(): boolean {
	const row = getDb().prepare('SELECT value FROM options WHERE key = ?').get(SPLIT_KEY) as { value: string } | undefined;
	return row?.value === '1';
}

export function setCalendarSplit(split: boolean): void {
	getDb().prepare('INSERT OR REPLACE INTO options (key, value) VALUES (?, ?)').run(SPLIT_KEY, split ? '1' : '0');
}

export function getCalendarTimes(): CalendarTimes {
	const row = getDb().prepare('SELECT value FROM options WHERE key = ?').get(TIMES_KEY) as { value: string } | undefined;
	let stored: Partial<CalendarTimes> = {};
	try { stored = row ? JSON.parse(row.value) : {}; } catch { /* valor corrupto: por defecto */ }
	const times = { ...DEFAULT_CALENDAR_TIMES };
	for (const k of Object.keys(times) as (keyof CalendarTimes)[]) {
		if (typeof stored[k] === 'string' && TIME_RE.test(stored[k]!)) times[k] = stored[k]!;
	}
	return times;
}

/** Guarda las horas; lanza un error si alguna no es «HH:MM». */
export function setCalendarTimes(times: CalendarTimes): void {
	for (const k of Object.keys(DEFAULT_CALENDAR_TIMES) as (keyof CalendarTimes)[]) {
		if (!TIME_RE.test(times[k] ?? '')) throw new Error('Hora no válida');
	}
	const clean = { comida: times.comida, comida_acc: times.comida_acc, cena: times.cena, cena_acc: times.cena_acc };
	getDb().prepare('INSERT OR REPLACE INTO options (key, value) VALUES (?, ?)').run(TIMES_KEY, JSON.stringify(clean));
}

/** Direcciones a las que suscribirse según la opción de separar o no. */
export function getCalendarUrls(origin: string): { feed: CalendarFeed; name: string; url: string }[] {
	const base = `${origin}/calendar/${getCalendarToken()}`;
	return getCalendarSplit()
		? SPLIT_FEEDS.map(feed => ({ feed, name: FEED_NAMES[feed], url: `${base}/${feed}.ics` }))
		: [{ feed: 'todo', name: FEED_NAMES.todo, url: `${base}.ics` }];
}

// --- Generación del .ics ---

/** Escapa un texto según RFC 5545 (TEXT). */
function escapeText(s: string): string {
	return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Pliega una línea a 75 octetos (UTF-8) como exige RFC 5545, sin partir caracteres. */
function foldLine(line: string): string {
	const out: string[] = [];
	let current = '';
	let bytes = 0;
	for (const ch of line) {
		const len = Buffer.byteLength(ch);
		const limit = out.length === 0 ? 75 : 74; // las continuaciones empiezan con un espacio
		if (bytes + len > limit) {
			out.push(current);
			current = '';
			bytes = 0;
		}
		current += ch;
		bytes += len;
	}
	out.push(current);
	return out.join('\r\n ');
}

const VTIMEZONE_MADRID = [
	'BEGIN:VTIMEZONE',
	`TZID:${TZID}`,
	'BEGIN:DAYLIGHT',
	'TZOFFSETFROM:+0100',
	'TZOFFSETTO:+0200',
	'TZNAME:CEST',
	'DTSTART:19700329T020000',
	'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
	'END:DAYLIGHT',
	'BEGIN:STANDARD',
	'TZOFFSETFROM:+0200',
	'TZOFFSETTO:+0100',
	'TZNAME:CET',
	'DTSTART:19701025T030000',
	'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
	'END:STANDARD',
	'END:VTIMEZONE'
];

function utcStamp(d: Date): string {
	return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/** Para quién es, solo si es para personas concretas (para todos = sin sufijo). */
function peopleLabel(slot: SlotData, names: Map<number, string>): string {
	const people = slot.people.map(id => names.get(id)).filter(Boolean);
	return people.length ? ` (${people.join(', ')})` : '';
}

/**
 * Eventos de una semana: uno por receta (plato o acompañamiento) de cada comida no desactivada,
 * a la hora configurada para esa comida (platos y acompañamientos tienen la suya). El título no dice si es comida o cena: lo dice la hora.
 */
function weekEvents(week: WeekData, feed: CalendarFeed, origin: string, stamp: string, times: CalendarTimes): string[][] {
	const names = new Map(week.people.map(p => [p.id, p.name]));
	const url = `${origin}/week?weekKey=${week.week_key}`;
	const events: string[][] = [];
	for (let day = 1; day <= 7; day++) {
		const date = weekdayDateKey(week.week_key, day).replace(/-/g, '');
		for (const meal of ['comida', 'cena'] as MealType[]) {
			const cfg = week.configs[day][meal];
			if (cfg.disabled) continue;
			// week.slots ya viene con los platos antes que los acompañamientos
			for (const slot of week.slots) {
				if (slot.weekday !== day || slot.meal_type !== meal || !slot.recipe) continue;
				if (feed === 'platos' && slot.is_accompaniment) continue;
				if (feed === 'acompanamientos' && !slot.is_accompaniment) continue;
				// En su propio calendario los acompañamientos no necesitan prefijo
				const prefix = feed === 'todo' && slot.is_accompaniment ? 'Acomp.: ' : '';
				const time = times[slot.is_accompaniment ? `${meal}_acc` : meal];
				const start = `${date}T${time.replace(':', '')}00`;
				const desc: string[] = [];
				if (slot.is_leftover) desc.push('Sobras');
				if (cfg.note) desc.push(`Nota: ${cfg.note}`);
				desc.push(url);
				events.push([
					'BEGIN:VEVENT',
					`UID:${week.week_key}-${day}-${meal}-${slot.slot_id}@menuplan`,
					`DTSTAMP:${stamp}`,
					`DTSTART;TZID=${TZID}:${start}`,
					`DURATION:${MEAL_DURATION}`,
					`SUMMARY:${escapeText(prefix + slot.recipe.name + peopleLabel(slot, names))}`,
					`DESCRIPTION:${escapeText(desc.join('\n'))}`,
					`URL:${url}`,
					'TRANSP:TRANSPARENT',
					'END:VEVENT'
				]);
			}
		}
	}
	return events;
}

/** Calendario desde CALENDAR_WEEKS_BEFORE semanas atrás hasta CALENDAR_WEEKS_AFTER por delante. */
export function buildCalendarIcs(origin: string, feed: CalendarFeed = 'todo', now: Date = new Date()): string {
	const stamp = utcStamp(now);
	const current = weekKeyToIndex(getWeekKey(now));
	const lines = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'PRODID:-//menuplan//ES',
		'CALSCALE:GREGORIAN',
		'METHOD:PUBLISH',
		`X-WR-CALNAME:${escapeText(FEED_NAMES[feed])}`,
		`X-WR-TIMEZONE:${TZID}`,
		'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
		'X-PUBLISHED-TTL:PT1H',
		...VTIMEZONE_MADRID
	];
	const times = getCalendarTimes();
	for (let i = current - CALENDAR_WEEKS_BEFORE; i <= current + CALENDAR_WEEKS_AFTER; i++) {
		for (const ev of weekEvents(getWeekData(indexToWeekKey(i)), feed, origin, stamp, times)) lines.push(...ev);
	}
	lines.push('END:VCALENDAR');
	return lines.map(foldLine).join('\r\n') + '\r\n';
}

export function calendarResponse(origin: string, feed: CalendarFeed): Response {
	return new Response(buildCalendarIcs(origin, feed), {
		headers: {
			'Content-Type': 'text/calendar; charset=utf-8',
			'Content-Disposition': `inline; filename="menu-${feed}.ics"`,
			'Cache-Control': 'no-cache'
		}
	});
}
