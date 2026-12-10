<script lang="ts">
	import { enhance } from '$app/forms';
	import type { Options } from '$lib/types/index.js';
	import { sidebarOpen } from '$lib/stores/ui.js';
	import { formatMealieResult } from '$lib/utils/mealieSummary.js';

	let { data, form } = $props();
	let options: Options = $state({ ...data.options });
	let saved = $state(false);

	let mealie = $derived(data.mealie);
	let mealieUrl = $state(data.mealie.url);
	let mealieToken = $state('');
	let mealieBusy = $state(false);
	let mealieMessage = $derived(
		form && 'mealieError' in form && form.mealieError ? { ok: false, text: String(form.mealieError) }
		: form && 'mealieResult' in form && form.mealieResult ? { ok: true, text: formatMealieResult(form.mealieResult) }
		: form && 'mealieSaved' in form ? { ok: true, text: 'Integración con Mealie desactivada.' }
		: null
	);

	const fmtDate = (iso: string) => new Date(iso).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });

	let calendarCopied = $state<string | null>(null);
	async function copyCalendarUrl(url: string) {
		await navigator.clipboard.writeText(url);
		calendarCopied = url;
		setTimeout(() => { if (calendarCopied === url) calendarCopied = null; }, 2000);
	}

	const mealieEnhance = () => {
		mealieBusy = true;
		return async ({ update }: { update: (opts?: { reset?: boolean }) => Promise<void> }) => {
			mealieBusy = false;
			mealieToken = '';
			await update({ reset: false });
		};
	};
</script>

<div class="min-h-full" style="background: var(--bg);">

	<!-- Cabecera -->
	<header class="sticky top-0 z-10 px-4 sm:px-6 py-3 shrink-0" style="background: rgba(255,248,243,0.9); backdrop-filter: blur(12px); border-bottom: 1px solid var(--surface-container-highest);">
		<div class="max-w-lg mx-auto flex items-center gap-3">
			<button class="lg:hidden p-1.5 rounded-lg transition-colors shrink-0"
				style="color: var(--primary);"
				on:click={() => $sidebarOpen = true}>
				<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16" />
				</svg>
			</button>
			<div class="flex-1 min-w-0">
				<h1 class="text-xl sm:text-2xl font-black tracking-tight leading-none" style="font-family: 'Epilogue', sans-serif; color: var(--primary);">Opciones</h1>
				<p class="text-xs mt-0.5" style="color: var(--text-secondary);">Configuración global del planificador</p>
			</div>
		</div>
	</header>

	<div class="max-w-lg mx-auto px-6 py-6">
		<form method="POST" action="?/save"
			use:enhance={() => {
				return async ({ update }) => {
					saved = true;
					setTimeout(() => saved = false, 2000);
					await update();
				};
			}}
			class="rounded-2xl shadow-sm overflow-hidden" style="background: var(--surface); border: 1px solid var(--border);">

			<div class="divide-y" style="--tw-divide-opacity: 1; border-color: var(--border);">
				<div class="px-5 py-4" style="border-color: var(--border);">
					<label class="block text-sm font-medium mb-0.5" style="color: var(--text);">Días mínimos por defecto entre ocurrencias</label>
					<p class="text-xs mb-2" style="color: var(--text-muted);">Valor global si la receta no tiene uno propio</p>
					<input type="number" name="default_min_days" bind:value={options.default_min_days} min="0"
						class="w-28 px-3 py-2 rounded-lg text-sm focus:outline-none transition-all"
						style="border: 1px solid var(--border); color: var(--text);" />
				</div>

				<div class="px-5 py-4" style="border-color: var(--border);">
					<label class="block text-sm font-medium mb-2" style="color: var(--text);">Número de comidas al día</label>
					<input type="number" name="meals_per_day" bind:value={options.meals_per_day} min="1"
						class="w-28 px-3 py-2 rounded-lg text-sm focus:outline-none transition-all"
						style="border: 1px solid var(--border); color: var(--text);" />
				</div>

				<div class="px-5 py-4" style="border-color: var(--border);">
					<label class="block text-sm font-medium mb-2" style="color: var(--text);">Número de cenas al día</label>
					<input type="number" name="dinners_per_day" bind:value={options.dinners_per_day} min="1"
						class="w-28 px-3 py-2 rounded-lg text-sm focus:outline-none transition-all"
						style="border: 1px solid var(--border); color: var(--text);" />
				</div>

				<div class="px-5 py-4" style="border-color: var(--border);">
					<label class="block text-sm font-medium mb-0.5" style="color: var(--text);">Acompañamientos por receta</label>
					<p class="text-xs mb-2" style="color: var(--text-muted);">Cuántos acompañamientos planificar por cada receta</p>
					<input type="number" name="side_dishes_per_recipe" bind:value={options.side_dishes_per_recipe} min="0"
						class="w-28 px-3 py-2 rounded-lg text-sm focus:outline-none transition-all"
						style="border: 1px solid var(--border); color: var(--text);" />
				</div>

				<div class="px-5 py-4" style="border-color: var(--border);">
					<label class="block text-sm font-medium mb-2" style="color: var(--text);">Acompañamientos por franja horaria</label>
					<p class="text-xs mb-2" style="color: var(--text-muted);">Un acompañamiento fijo por franquicia, independiente del nº de recetas</p>
					<input type="number" name="side_dishes_per_slot" bind:value={options.side_dishes_per_slot} min="0"
						class="w-28 px-3 py-2 rounded-lg text-sm focus:outline-none transition-all"
						style="border: 1px solid var(--border); color: var(--text);" />
				</div>

				<div class="px-5 py-4" style="border-color: var(--border);">
					<label class="flex items-center gap-3 cursor-pointer">
						<input type="checkbox" name="sidebar_collapsed_by_default" bind:checked={options.sidebar_collapsed_by_default}
							class="w-4 h-4 rounded accent-[var(--primary)]" />
						<span class="text-sm font-medium" style="color: var(--text);">Barra lateral colapsada por defecto</span>
					</label>
				</div>
			</div>

			<div class="px-5 py-4" style="background: var(--surface-container); border-top: 1px solid var(--border);">
				<button type="submit"
					class="w-full px-4 py-2.5 font-medium rounded-lg text-sm transition-colors"
					style="{saved
						? 'background: var(--success); color: white;'
						: 'background: var(--primary); color: white;'}"
					on:mouseenter={(e) => { if (!saved) e.currentTarget.style.background = 'var(--primary-hover)'; }}
					on:mouseleave={(e) => { if (!saved) e.currentTarget.style.background = 'var(--primary)'; }}>
					{saved ? 'Guardado' : 'Guardar opciones'}
				</button>
			</div>
		</form>

		<!-- Mealie -->
		<div class="mt-6 rounded-2xl shadow-sm overflow-hidden" style="background: var(--surface); border: 1px solid var(--border);">
			<form method="POST" action="?/saveMealie" use:enhance={mealieEnhance}>
				<div class="px-5 py-4">
					<h2 class="text-base font-semibold mb-0.5" style="font-family: 'Epilogue', sans-serif; color: var(--text);">Recetas de Mealie</h2>
					<p class="text-xs mb-3" style="color: var(--text-muted);">
						Se importan las recetas de Mealie con tag comida, cena o acompañamiento, y se actualizan cada 15 minutos.
						Se editan en Mealie; aquí solo los días mínimos. Deja la URL vacía para desactivarlo.
					</p>
					<label class="block text-sm font-medium mb-1" style="color: var(--text);" for="mealie_url">URL de Mealie</label>
					<input id="mealie_url" type="url" name="mealie_url" bind:value={mealieUrl} placeholder="https://mealie.ejemplo.com"
						class="w-full px-3 py-2 rounded-lg text-sm focus:outline-none mb-3"
						style="border: 1px solid var(--border); color: var(--text);" />
					<label class="block text-sm font-medium mb-1" style="color: var(--text);" for="mealie_token">Token de API</label>
					<p class="text-xs mb-1.5" style="color: var(--text-muted);">
						En Mealie: Perfil → Tokens de API.
						{#if mealie.hasToken}Ya hay uno guardado; déjalo vacío para conservarlo.{/if}
					</p>
					<input id="mealie_token" type="password" name="mealie_token" bind:value={mealieToken} autocomplete="off"
						placeholder={mealie.hasToken ? '••••••••' : ''}
						class="w-full px-3 py-2 rounded-lg text-sm focus:outline-none"
						style="border: 1px solid var(--border); color: var(--text);" />

					{#if mealieMessage}
						<p class="text-xs mt-3" style="color: {mealieMessage.ok ? 'var(--success)' : 'var(--error)'};">{mealieMessage.text}</p>
					{:else if mealie.lastSync}
						<p class="text-xs mt-3" style="color: var(--text-muted);">
							Última sincronización: {fmtDate(mealie.lastSync)}{#if mealie.lastResult}. {formatMealieResult(mealie.lastResult)}{/if}
						</p>
					{/if}
					{#if !mealieMessage && mealie.lastError}
						<p class="text-xs mt-1" style="color: var(--error);">Último error: {mealie.lastError}</p>
					{/if}
				</div>
				<div class="px-5 py-4 flex gap-2" style="background: var(--surface-container); border-top: 1px solid var(--border);">
					<button type="submit" disabled={mealieBusy}
						class="flex-1 px-4 py-2.5 font-medium rounded-lg text-sm transition-colors disabled:opacity-50"
						style="background: var(--primary); color: white;">
						{mealieBusy ? 'Sincronizando…' : 'Guardar y sincronizar'}
					</button>
					{#if mealie.url && mealie.hasToken}
						<button type="submit" formaction="?/syncMealie" disabled={mealieBusy}
							class="px-4 py-2.5 font-medium rounded-lg text-sm transition-colors disabled:opacity-50"
							style="border: 1px solid var(--border); color: var(--text);">
							Sincronizar ahora
						</button>
					{/if}
				</div>
			</form>
		</div>

		<!-- Calendario -->
		<div class="mt-6 rounded-2xl shadow-sm overflow-hidden" style="background: var(--surface); border: 1px solid var(--border);">
			<div class="px-5 py-4">
				<h2 class="text-base font-semibold mb-0.5" style="font-family: 'Epilogue', sans-serif; color: var(--text);">Calendario</h2>
				<p class="text-xs mb-3" style="color: var(--text-secondary);">
					Para ver el menú en Google Calendar: Otros calendarios → + → Desde URL, y pega la dirección.
					Las direcciones son secretas: quien las tenga puede ver el menú.
				</p>
				<form method="POST" action="?/setCalendarSplit" use:enhance={() => async ({ update }) => update({ reset: false })} class="mb-3">
					<label class="flex items-center gap-3 cursor-pointer">
						<input type="checkbox" name="calendar_split" checked={data.calendarSplit}
							on:change={(e) => e.currentTarget.form?.requestSubmit()}
							class="w-4 h-4 rounded accent-[var(--primary)]" />
						<span class="text-sm font-medium" style="color: var(--text);">Platos y acompañamientos en calendarios separados</span>
					</label>
				</form>
				{#each data.calendarUrls as cal (cal.url)}
					<div class="mt-2">
						{#if data.calendarUrls.length > 1}
							<label class="block text-xs font-medium mb-1" style="color: var(--text);" for="cal-{cal.feed}">{cal.name}</label>
						{/if}
						<div class="flex gap-2">
							<input id="cal-{cal.feed}" type="text" readonly value={cal.url} aria-label="Dirección del calendario {cal.name}"
								on:focus={(e) => e.currentTarget.select()}
								class="flex-1 min-w-0 px-3 py-2 rounded-lg text-xs font-mono focus:outline-none"
								style="border: 1px solid var(--border); color: var(--text);" />
							<button type="button" on:click={() => copyCalendarUrl(cal.url)}
								class="px-3 py-2 font-medium rounded-lg text-sm shrink-0"
								style="background: var(--primary); color: white;">
								{calendarCopied === cal.url ? 'Copiada' : 'Copiar'}
							</button>
						</div>
					</div>
				{/each}
				{#if form && 'calendarRegenerated' in form}
					<p class="text-xs mt-3" style="color: var(--success);">Direcciones nuevas creadas. Las anteriores ya no funcionan: vuelve a suscribirte con estas.</p>
				{/if}
			</div>
			<form method="POST" action="?/regenerateCalendar"
				use:enhance={({ cancel }) => {
					if (!confirm('Las direcciones actuales dejarán de funcionar y tendrás que volver a suscribirte en Google Calendar. ¿Continuar?')) cancel();
					return async ({ update }) => update({ reset: false });
				}}
				class="px-5 py-3" style="background: var(--surface-container); border-top: 1px solid var(--border);">
				<button type="submit" class="px-4 py-2 font-medium rounded-lg text-sm"
					style="border: 1px solid var(--border); color: var(--text);">
					Regenerar direcciones
				</button>
			</form>
		</div>
	</div>
</div>
