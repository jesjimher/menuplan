import { describe, it, expect, beforeEach } from 'vitest';
import { buildCalendarIcs, getCalendarToken, isValidCalendarToken, regenerateCalendarToken } from './calendar.js';
import { assignRecipe, updateDayConfig } from './weekplan.js';
import { createPerson } from './people.js';
import { resetDb, seedRecipe, slotFor } from './test-helpers.js';
import { getWeekKey } from '$lib/utils/dates.js';

const NOW = new Date(2026, 11, 10, 12); // jueves 10 dic 2026
const WEEK = getWeekKey(NOW); // 2026-W50

/** Contenido desplegado (sin plegado de líneas) y separado en eventos. */
function events(ics: string): string[] {
	return ics.replace(/\r\n /g, '').split('BEGIN:VEVENT').slice(1);
}

beforeEach(() => resetDb());

describe('token del calendario', () => {
	it('se crea una vez y se puede regenerar', () => {
		const t = getCalendarToken();
		expect(t.length).toBeGreaterThan(20);
		expect(getCalendarToken()).toBe(t);
		expect(isValidCalendarToken(t)).toBe(true);
		expect(isValidCalendarToken(t + 'x')).toBe(false);
		const t2 = regenerateCalendarToken();
		expect(t2).not.toBe(t);
		expect(isValidCalendarToken(t)).toBe(false);
		expect(isValidCalendarToken(t2)).toBe(true);
	});
});

describe('buildCalendarIcs', () => {
	it('un evento por receta a la hora fija de su comida, con para quién es', () => {
		const ana = createPerson('Ana');
		createPerson('Luis');
		const lentejas = seedRecipe('Lentejas, con chorizo', 'comida');
		const macarrones = seedRecipe('Macarrones', 'comida');
		const ensalada = seedRecipe('Ensalada', 'acompañamiento');
		const tortilla = seedRecipe('Tortilla', 'cena');
		const lentejasSlot = slotFor(WEEK, 4, 'comida');
		assignRecipe(WEEK, lentejasSlot, lentejas.id);
		assignRecipe(WEEK, slotFor(WEEK, 4, 'comida', 1), macarrones.id, 0, [ana.id]);
		assignRecipe(WEEK, slotFor(WEEK, 4, 'comida', 0, 1), ensalada.id);
		assignRecipe(WEEK, slotFor(WEEK, 4, 'cena'), tortilla.id, 1);

		const ics = buildCalendarIcs('https://menu.example', NOW);
		expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
		expect(ics.trimEnd().endsWith('END:VCALENDAR')).toBe(true);
		for (const line of ics.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);

		const evs = events(ics);
		const summaries = evs.map(e => e.match(/SUMMARY:(.*)\r\n/)![1]);
		expect(summaries).toEqual([
			'Lentejas\\, con chorizo',
			'Macarrones (Ana)',
			'Acomp.: Ensalada',
			'Tortilla'
		]);
		expect(evs[0]).toContain(`UID:${WEEK}-4-comida-${lentejasSlot}@menuplan`);
		for (const e of evs.slice(0, 3)) expect(e).toContain('DTSTART;TZID=Europe/Madrid:20261210T140000');
		expect(evs[3]).toContain('DTSTART;TZID=Europe/Madrid:20261210T210000');
		expect(evs[3]).toContain('DESCRIPTION:Sobras');
	});

	it('omite las comidas desactivadas', () => {
		const r = seedRecipe('Tortilla', 'cena');
		assignRecipe(WEEK, slotFor(WEEK, 2, 'cena'), r.id);
		updateDayConfig(WEEK, 2, 'cena', { disabled: true });
		expect(events(buildCalendarIcs('https://menu.example', NOW))).toHaveLength(0);
	});
});
