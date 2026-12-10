<script lang="ts">
	import { enhance } from '$app/forms';
	import { sidebarOpen } from '$lib/stores/ui.js';
	import { formatMealieResult } from '$lib/utils/mealieSummary.js';

	let { data, form } = $props();
	let saved = $state(false);

	let mealie = $derived(data.mealie);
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
		<div class="max-w-xl mx-auto sm:px-6 flex items-center gap-3">
			<button class="lg:hidden p-1.5 rounded-lg transition-colors shrink-0" aria-label="Abrir menú"
				style="color: var(--primary);"
				onclick={() => $sidebarOpen = true}>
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

	<div class="max-w-xl mx-auto px-4 sm:px-6 py-6 space-y-4">
		<form method="POST" action="?/save"
			use:enhance={() => {
				return async ({ update }) => {
					saved = true;
					setTimeout(() => saved = false, 2000);
					await update();
				};
			}}
			class="rounded-2xl shadow-sm overflow-hidden" style="background: var(--surface); border: 1px solid var(--border);">

			<div class="px-5 pt-4 pb-1">
				<h2 class="text-base font-semibold" style="font-family: 'Epilogue', sans-serif; color: var(--text);">General</h2>
			</div>
			<div class="px-5 py-2.5 flex items-center gap-4">
				<label for="default_min_days" class="flex-1 min-w-0">
					<span class="block text-sm font-medium" style="color: var(--text);">Días mínimos entre repeticiones</span>
					<span class="block text-xs" style="color: var(--text-muted);">Si la receta no tiene uno propio</span>
				</label>
				<input id="default_min_days" type="number" name="default_min_days" value={data.options.default_min_days} min="0"
					class="w-20 px-3 py-1.5 rounded-lg text-sm focus:outline-none shrink-0"
					style="border: 1px solid var(--border); color: var(--text);" />
			</div>
			<div class="px-5 py-2.5 pb-4">
				<label class="flex items-center gap-3 cursor-pointer">
					<input type="checkbox" name="sidebar_collapsed_by_default" checked={data.options.sidebar_collapsed_by_default}
						class="w-4 h-4 rounded accent-[var(--primary)]" />
					<span class="text-sm font-medium" style="color: var(--text);">Barra lateral colapsada por defecto</span>
				</label>
			</div>

			<div class="px-5 py-3 flex justify-end" style="background: var(--surface-container); border-top: 1px solid var(--border);">
				<button type="submit"
					class="px-4 py-2 font-medium rounded-lg text-sm transition-colors"
					style="{saved
						? 'background: var(--success); color: white;'
						: 'background: var(--primary); color: white;'}"
					onmouseenter={(e) => { if (!saved) e.currentTarget.style.background = 'var(--primary-hover)'; }}
					onmouseleave={(e) => { if (!saved) e.currentTarget.style.background = 'var(--primary)'; }}>
					{saved ? 'Guardado' : 'Guardar'}
				</button>
			</div>
		</form>

		<!-- Mealie -->
		<div class="rounded-2xl shadow-sm overflow-hidden" style="background: var(--surface); border: 1px solid var(--border);">
			<form method="POST" action="?/saveMealie" use:enhance={mealieEnhance}>
				<div class="px-5 py-4">
					<h2 class="text-base font-semibold mb-0.5" style="font-family: 'Epilogue', sans-serif; color: var(--text);">Recetas de Mealie</h2>
					<p class="text-xs mb-3" style="color: var(--text-muted);">
						Importa las recetas con tag comida, cena o acompañamiento cada 15 minutos; se editan en Mealie (aquí solo los días mínimos).
						URL vacía = desactivado.
					</p>
					<div class="grid grid-cols-1 sm:grid-cols-[3fr_2fr] gap-x-3 gap-y-2">
						<div>
							<label class="block text-xs font-medium mb-1" style="color: var(--text);" for="mealie_url">URL</label>
							<input id="mealie_url" type="url" name="mealie_url" value={data.mealie.url} placeholder="https://mealie.ejemplo.com"
								class="w-full px-3 py-1.5 rounded-lg text-sm focus:outline-none"
								style="border: 1px solid var(--border); color: var(--text);" />
						</div>
						<div>
							<label class="block text-xs font-medium mb-1" style="color: var(--text);" for="mealie_token"
								title="En Mealie: Perfil → Tokens de API">Token de API</label>
							<input id="mealie_token" type="password" name="mealie_token" bind:value={mealieToken} autocomplete="off"
								placeholder={mealie.hasToken ? '•••••••• (guardado)' : 'Perfil → Tokens de API'}
								class="w-full px-3 py-1.5 rounded-lg text-sm focus:outline-none"
								style="border: 1px solid var(--border); color: var(--text);" />
						</div>
					</div>
					{#if mealie.hasToken}
						<p class="text-xs mt-1" style="color: var(--text-muted);">Deja el token vacío para conservar el guardado.</p>
					{/if}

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
				<div class="px-5 py-3 flex justify-end gap-2" style="background: var(--surface-container); border-top: 1px solid var(--border);">
					<button type="submit" disabled={mealieBusy}
						class="order-2 px-4 py-2 font-medium rounded-lg text-sm transition-colors disabled:opacity-50"
						style="background: var(--primary); color: white;">
						{mealieBusy ? 'Sincronizando…' : 'Guardar y sincronizar'}
					</button>
					{#if mealie.url && mealie.hasToken}
						<button type="submit" formaction="?/syncMealie" disabled={mealieBusy}
							class="order-1 px-4 py-2 font-medium rounded-lg text-sm transition-colors disabled:opacity-50"
							style="border: 1px solid var(--border); color: var(--text);">
							Sincronizar ahora
						</button>
					{/if}
				</div>
			</form>
		</div>

		<!-- Calendario -->
		<div class="rounded-2xl shadow-sm overflow-hidden" style="background: var(--surface); border: 1px solid var(--border);">
			<div class="px-5 py-4">
				<h2 class="text-base font-semibold mb-0.5" style="font-family: 'Epilogue', sans-serif; color: var(--text);">Calendario</h2>
				<p class="text-xs mb-3" style="color: var(--text-secondary);">
					En Google Calendar: Otros calendarios → + → Desde URL. Las direcciones son secretas: quien las tenga ve el menú.
				</p>
				<form method="POST" action="?/setCalendarSplit" use:enhance={() => async ({ update }) => update({ reset: false })} class="mb-3">
					<label class="flex items-center gap-3 cursor-pointer">
						<input type="checkbox" name="calendar_split" checked={data.calendarSplit}
							onchange={(e) => e.currentTarget.form?.requestSubmit()}
							class="w-4 h-4 rounded accent-[var(--primary)]" />
						<span class="text-sm font-medium" style="color: var(--text);">Platos y acompañamientos en calendarios separados</span>
					</label>
				</form>
				<form method="POST" action="?/setCalendarTimes" use:enhance={() => async ({ update }) => update({ reset: false })} class="mb-3">
					<div class="grid grid-cols-[auto_1fr_1fr] gap-x-3 gap-y-2 items-center text-sm max-w-xs">
						<span></span>
						<span class="text-xs font-medium" style="color: var(--text);">Platos</span>
						<span class="text-xs font-medium" style="color: var(--text);">Acompañamientos</span>
						{#each [['comida', 'Comida'], ['cena', 'Cena']] as [meal, label] (meal)}
							<span class="font-medium" style="color: var(--text);">{label}</span>
							{#each [meal, `${meal}_acc`] as key (key)}
								<input type="time" name={key} required value={data.calendarTimes[key as keyof typeof data.calendarTimes]}
									aria-label="{label}: hora de {key.endsWith('_acc') ? 'acompañamientos' : 'platos'}"
									onchange={(e) => { if (e.currentTarget.value) e.currentTarget.form?.requestSubmit(); }}
									class="px-2 py-1 rounded-lg text-sm focus:outline-none"
									style="border: 1px solid var(--border); color: var(--text); background: var(--surface);" />
							{/each}
						{/each}
					</div>
					{#if form && 'calendarTimesError' in form}
						<p class="text-xs mt-2" style="color: var(--error);">{form.calendarTimesError}</p>
					{/if}
				</form>
				{#each data.calendarUrls as cal (cal.url)}
					<div class="mt-2">
						{#if data.calendarUrls.length > 1}
							<label class="block text-xs font-medium mb-1" style="color: var(--text);" for="cal-{cal.feed}">{cal.name}</label>
						{/if}
						<div class="flex gap-2">
							<input id="cal-{cal.feed}" type="text" readonly value={cal.url} aria-label="Dirección del calendario {cal.name}"
								onfocus={(e) => e.currentTarget.select()}
								class="flex-1 min-w-0 px-3 py-2 rounded-lg text-xs font-mono focus:outline-none"
								style="border: 1px solid var(--border); color: var(--text);" />
							<button type="button" onclick={() => copyCalendarUrl(cal.url)}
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
				class="px-5 py-3 flex justify-end" style="background: var(--surface-container); border-top: 1px solid var(--border);">
				<button type="submit" class="px-4 py-2 font-medium rounded-lg text-sm"
					style="border: 1px solid var(--border); color: var(--text);">
					Regenerar direcciones
				</button>
			</form>
		</div>
	</div>
</div>
