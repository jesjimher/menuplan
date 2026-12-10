import { fail } from '@sveltejs/kit';
import { getOptions, setOptions } from '$lib/server/options.js';
import { getMealieStatus, setMealieConfig, runMealieSync } from '$lib/server/mealie.js';
import { getCalendarToken, regenerateCalendarToken } from '$lib/server/calendar.js';

export function load({ url }) {
	return {
		options: getOptions(),
		mealie: getMealieStatus(),
		calendarUrl: `${url.origin}/calendar/${getCalendarToken()}.ics`
	};
}

export const actions = {
	save: async ({ request }) => {
		const fd = await request.formData();
		const values = {
			default_min_days: parseInt(fd.get('default_min_days')?.toString() ?? ''),
			meals_per_day: parseInt(fd.get('meals_per_day')?.toString() ?? ''),
			dinners_per_day: parseInt(fd.get('dinners_per_day')?.toString() ?? ''),
			side_dishes_per_recipe: parseInt(fd.get('side_dishes_per_recipe')?.toString() ?? ''),
			side_dishes_per_slot: parseInt(fd.get('side_dishes_per_slot')?.toString() ?? ''),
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
