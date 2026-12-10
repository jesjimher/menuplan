import { fail } from '@sveltejs/kit';
import { getOptions, setOptions } from '$lib/server/options.js';
import { getMealieStatus, setMealieConfig, runMealieSync } from '$lib/server/mealie.js';
import { getCalendarSplit, getCalendarTimes, getCalendarUrls, regenerateCalendarToken, setCalendarSplit, setCalendarTimes } from '$lib/server/calendar.js';

export function load({ url }) {
	return {
		options: getOptions(),
		mealie: getMealieStatus(),
		calendarSplit: getCalendarSplit(),
		calendarTimes: getCalendarTimes(),
		calendarUrls: getCalendarUrls(url.origin)
	};
}

export const actions = {
	save: async ({ request }) => {
		const fd = await request.formData();
		const values = {
			default_min_days: parseInt(fd.get('default_min_days')?.toString() ?? ''),
			sidebar_collapsed_by_default: fd.get('sidebar_collapsed_by_default') === 'on'
		};
		if (Object.values(values).filter(v => typeof v === 'number').some(v => isNaN(v))) {
			return fail(400, { error: 'Todos los campos deben ser números válidos' });
		}
		setOptions(values);
		return { saved: true };
	},
	saveMealie: async ({ request }) => {
		const fd = await request.formData();
		try {
			setMealieConfig(fd.get('mealie_url')?.toString() ?? '', fd.get('mealie_token')?.toString() ?? null);
		} catch (e) {
			return fail(400, { mealieError: e instanceof Error ? e.message : 'Configuración no válida' });
		}
		if (!getMealieStatus().url) return { mealieSaved: true };
		// Probar la conexión sincronizando ya
		try {
			const result = await runMealieSync();
			return { mealieSaved: true, mealieResult: result };
		} catch (e) {
			return fail(502, { mealieError: e instanceof Error ? e.message : 'Error al sincronizar con Mealie' });
		}
	},
	setCalendarSplit: async ({ request }) => {
		const fd = await request.formData();
		setCalendarSplit(fd.get('calendar_split') === 'on');
		return { calendarSplitSaved: true };
	},
	setCalendarTimes: async ({ request }) => {
		const fd = await request.formData();
		const t = (k: string) => fd.get(k)?.toString() ?? '';
		try {
			setCalendarTimes({ comida: t('comida'), comida_acc: t('comida_acc'), cena: t('cena'), cena_acc: t('cena_acc') });
		} catch {
			return fail(400, { calendarTimesError: 'Hora no válida' });
		}
		return { calendarTimesSaved: true };
	},
	regenerateCalendar: async () => {
		regenerateCalendarToken();
		return { calendarRegenerated: true };
	},
	syncMealie: async () => {
		try {
			return { mealieResult: await runMealieSync() };
		} catch (e) {
			return fail(502, { mealieError: e instanceof Error ? e.message : 'Error al sincronizar con Mealie' });
		}
	}
};
