// Calendario iCalendar (.ics) de la planificación, para suscribirse desde Google Calendar u otros.
// Se sirve en /calendar/<token>.ics sin autenticación: el token secreto de la URL hace de contraseña.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { getDb } from '$lib/db/index.js';
import { getWeekData } from './weekplan.js';
import { getWeekKey, weekKeyToIndex, indexToWeekKey, weekdayDateKey } from '$lib/utils/dates.js';
import type { MealType, SlotData, WeekData } from '$lib/types/index.js';

const TOKEN_KEY = 'calendar_token';

/** Semanas que se publican alrededor de la actual. */
export const CALENDAR_WEEKS_BEFORE = 4;
export const CALENDAR_WEEKS_AFTER = 8;

/** Hora fija (local de Madrid) y duración de cada comida. */
const MEAL_HOURS: Record<MealType, number> = { comida: 14, cena: 21 };
const MEAL_DURATION = 'PT1H';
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
 * a la hora de esa comida. El título no dice si es comida o cena: lo dice la hora.
 */
function weekEvents(week: WeekData, origin: string, stamp: string): string[][] {
	const names = new Map(week.people.map(p => [p.id, p.name]));
	const url = `${origin}/week?weekKey=${week.week_key}`;
	const events: string[][] = [];
	for (let day = 1; day <= 7; day++) {
		const date = weekdayDateKey(week.week_key, day).replace(/-/g, '');
		for (const meal of ['comida', 'cena'] as MealType[]) {
			const cfg = week.configs[day][meal];
			if (cfg.disabled) continue;
			const start = `${date}T${String(MEAL_HOURS[meal]).padStart(2, '0')}0000`;
			// week.slots ya viene con los platos antes que los acompañamientos
			for (const slot of week.slots) {
				if (slot.weekday !== day || slot.meal_type !== meal || !slot.recipe) continue;
				const prefix = slot.is_accompaniment ? 'Acomp.: ' : '';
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

/** Calendario completo: desde CALENDAR_WEEKS_BEFORE semanas atrás hasta CALENDAR_WEEKS_AFTER por delante. */
export function buildCalendarIcs(origin: string, now: Date = new Date()): string {
	const stamp = utcStamp(now);
	const current = weekKeyToIndex(getWeekKey(now));
	const lines = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'PRODID:-//menuplan//ES',
		'CALSCALE:GREGORIAN',
		'METHOD:PUBLISH',
		'X-WR-CALNAME:Menú',
		`X-WR-TIMEZONE:${TZID}`,
		'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
		'X-PUBLISHED-TTL:PT1H',
		...VTIMEZONE_MADRID
	];
	for (let i = current - CALENDAR_WEEKS_BEFORE; i <= current + CALENDAR_WEEKS_AFTER; i++) {
		for (const ev of weekEvents(getWeekData(indexToWeekKey(i)), origin, stamp)) lines.push(...ev);
	}
	lines.push('END:VCALENDAR');
	return lines.map(foldLine).join('\r\n') + '\r\n';
}
