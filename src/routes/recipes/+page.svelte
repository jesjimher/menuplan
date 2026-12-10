<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { enhance } from '$app/forms';
	import { SvelteSet } from 'svelte/reactivity';
	import type { Recipe } from '$lib/types/index.js';
	import TagInput from '$lib/components/TagInput.svelte';
	import RecipeEditModal from '$lib/components/RecipeEditModal.svelte';
	import { sidebarOpen } from '$lib/stores/ui.js';
	import { parseTags } from '$lib/utils/parseTags.js';
	import { formatMealieResult } from '$lib/utils/mealieSummary.js';

	let { data } = $props();
	let mealieSyncing = $state(false);
	let mealieMessage = $state<{ ok: boolean; text: string } | null>(null);
	let recipes = $derived(data.recipes);
	let allTags = $derived(data.allTags);

	let showForm = $state(false);
	let showImport = $state(false);
	let editingRecipe: Recipe | null = $state(null);
	let importText = $state('');
	let importing = $state(false);
	let searchQ = $state('');
	let selectedTags: string[] = $state([]);
	let showMealie = $state(true);
	let showLocal = $state(true);
	let hasMealieRecipes = $derived(recipes.some(r => r.mealie_id));

	let checkedIds = new SvelteSet<number>();
	let bulkTag = $state('');
	let bulkAdding = $state(false);
	let bulkImaging = $state(false);
	let bulkImageProgress = $state({ done: 0, total: 0 });

	let filteredRecipes = $derived(recipes.filter(r => {
		const matchesText = !searchQ ||
			r.name.toLowerCase().includes(searchQ.toLowerCase()) ||
			r.tags.toLowerCase().includes(searchQ.toLowerCase());

		const recipeTags = parseTags(r.tags);
		const matchesTags = selectedTags.every(t => recipeTags.includes(t));
		const matchesSource = r.mealie_id ? showMealie : showLocal;
		return matchesText && matchesTags && matchesSource;
	}));

	let allVisibleSelected = $derived(filteredRecipes.length > 0 && filteredRecipes.every(r => checkedIds.has(r.id)));

	function toggleSelectAll() {
		if (allVisibleSelected) {
			filteredRecipes.forEach(r => checkedIds.delete(r.id));
		} else {
			filteredRecipes.forEach(r => checkedIds.add(r.id));
		}
	}

	onMount(() => {
		const params = new URLSearchParams(window.location.search);
		const editId = params.get('edit');
		if (editId) {
			const r = recipes.find(r => r.id === parseInt(editId));
			if (r) startEdit(r);
		}
	});

	function toggleTag(tag: string) {
		const t = tag.trim().toLowerCase();
		if (selectedTags.includes(t)) {
			selectedTags = selectedTags.filter(x => x !== t);
		} else {
			selectedTags = [...selectedTags, t];
		}
	}

	function startEdit(r: Recipe) {
		editingRecipe = r;
		showForm = true;
	}

	async function bulkFetchImages() {
		// Solo las seleccionadas que NO tienen imagen
		const targets = recipes.filter(r => checkedIds.has(r.id) && !r.image_type);
		if (targets.length === 0) {
			checkedIds.clear();
			return;
		}
		bulkImaging = true;
		bulkImageProgress = { done: 0, total: targets.length };
		for (const r of targets) {
			try {
				const res = await fetch(`/api/image-search?q=${encodeURIComponent(r.name)}`);
				const results = await res.json();
				const url = results?.[0]?.thumbnail;
				if (url) {
					await fetch(`/api/recipes/${r.id}/image`, {
						method: 'POST',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify({ url }),
					});
				}
			} catch (e) {
				// continuar con la siguiente receta aunque una falle
			}
			bulkImageProgress = { ...bulkImageProgress, done: bulkImageProgress.done + 1 };
		}
		bulkImaging = false;
		checkedIds.clear();
		await invalidateAll();
	}

	function startNew() {
		editingRecipe = null;
		showForm = true;
	}
</script>

<div class="min-h-full" style="background: var(--bg);">

	<!-- Área sticky: cabecera + buscador + controles -->
	<div class="sticky top-0 z-10" style="background: rgba(255,248,243,0.9); backdrop-filter: blur(12px); border-bottom: 1px solid var(--surface-container-highest);">

		<!-- Fila de título -->
		<div class="max-w-4xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-3">
			<button class="lg:hidden p-1.5 rounded-lg transition-colors shrink-0"
				style="color: var(--primary);"
				on:click={() => $sidebarOpen = true}>
				<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16" />
				</svg>
			</button>
			<div class="flex-1 min-w-0">
				<h1 class="text-xl sm:text-2xl font-black tracking-tight leading-none" style="font-family: 'Epilogue', sans-serif; color: var(--primary);">Recetas</h1>
				<p class="text-xs mt-0.5" style="color: var(--text-secondary);">{recipes.length} recetas en tu colección</p>
			</div>
			<div class="flex gap-2 shrink-0">
				{#if data.mealieEnabled}
					<form method="POST" action="?/mealieSync" class="contents"
						use:enhance={() => {
							mealieSyncing = true;
							mealieMessage = null;
							return async ({ result, update }) => {
								mealieSyncing = false;
								if (result.type === 'success' && result.data?.mealieResult) {
									mealieMessage = { ok: true, text: formatMealieResult(result.data.mealieResult as never) };
								} else if (result.type === 'failure') {
									mealieMessage = { ok: false, text: String(result.data?.error ?? 'Error al sincronizar con Mealie') };
								}
								await update();
							};
						}}>
						<button type="submit" disabled={mealieSyncing}
							class="p-2 sm:px-4 sm:py-2 rounded-lg transition-colors disabled:opacity-50"
							style="color: var(--text); border: 1px solid var(--surface-container-highest);"
							title="Traer ahora los cambios de Mealie">
							<svg class="sm:hidden w-5 h-5 {mealieSyncing ? 'animate-spin' : ''}" fill="none" stroke="currentColor" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
							</svg>
							<span class="hidden sm:inline text-sm font-medium">{mealieSyncing ? 'Sincronizando…' : 'Mealie'}</span>
						</button>
					</form>
				{/if}
				<button on:click={() => showImport = !showImport}
					class="p-2 sm:px-4 sm:py-2 rounded-lg transition-colors"
					style="color: var(--text); border: 1px solid var(--surface-container-highest);"
					on:mouseenter={(e) => e.currentTarget.style.background = 'var(--surface-container)'}
					on:mouseleave={(e) => e.currentTarget.style.background = 'transparent'}
					title="Importar">
					<svg class="sm:hidden w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 9V5a2 2 0 00-2-2H5a2 2 0 00-2 2v4m16 8l-7 7-7-7m7 7V9" />
					</svg>
					<span class="hidden sm:inline text-sm font-medium">Importar</span>
				</button>
				<a href="/api/recipes/export" download data-sveltekit-reload
					class="p-2 sm:px-4 sm:py-2 rounded-lg transition-colors"
					style="color: var(--text); border: 1px solid var(--surface-container-highest);"
					on:mouseenter={(e) => e.currentTarget.style.background = 'var(--surface-container)'}
					on:mouseleave={(e) => e.currentTarget.style.background = 'transparent'}
					title="Exportar todas las recetas (formato Plantoeat)">
					<svg class="sm:hidden w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 15v4a2 2 0 002 2h14a2 2 0 002-2v-4M17 8l-5-5-5 5M12 3v12" />
					</svg>
					<span class="hidden sm:inline text-sm font-medium">Exportar</span>
				</a>
				<button on:click={startNew}
					class="p-2 sm:px-4 sm:py-2 rounded-lg transition-colors"
					style="background: var(--primary); color: white;"
					on:mouseenter={(e) => e.currentTarget.style.background = 'var(--primary-hover)'}
					on:mouseleave={(e) => e.currentTarget.style.background = 'var(--primary)'}
					title="Nueva receta">
					<svg class="sm:hidden w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 5v14M5 12h14" />
					</svg>
					<span class="hidden sm:inline text-sm font-medium">+ Nueva receta</span>
				</button>
			</div>
		</div>

		<!-- Buscador + tags activos + controles de lista -->
		<div class="max-w-4xl mx-auto px-4 sm:px-6 pb-3" style="border-top: 1px solid var(--surface-container-highest);">
			<div class="relative mt-3">
				<svg class="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none" style="color: var(--text-muted);" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
				</svg>
				<input type="text" placeholder="Buscar por nombre, descripción o tag..."
					bind:value={searchQ}
					class="w-full pl-10 pr-4 py-2.5 rounded-xl text-sm shadow-sm focus:outline-none transition-all"
					style="background: var(--surface); border: 1px solid var(--border); color: var(--text);" />
			</div>
			{#if selectedTags.length > 0}
				<div class="flex flex-wrap gap-1.5 mt-2">
					{#each selectedTags as tag}
						<button on:click={() => toggleTag(tag)}
							class="inline-flex items-center gap-1 text-xs px-3 py-1 rounded-full font-medium transition-colors"
							style="background: var(--primary); color: white;">
							{tag}
							<span class="opacity-70">&times;</span>
						</button>
					{/each}
				</div>
			{/if}
			<!-- Acciones de lista -->
			<div class="flex flex-wrap items-center gap-2 mt-2 min-h-[2rem]">
				<button on:click={toggleSelectAll}
					class="text-xs font-medium transition-colors shrink-0"
					style="color: var(--text-secondary);">
					{allVisibleSelected ? 'Deseleccionar todos' : 'Seleccionar todos'}
				</button>
				{#if hasMealieRecipes}
					<label class="inline-flex items-center gap-1.5 text-xs font-medium shrink-0 cursor-pointer" style="color: var(--text);">
						<input type="checkbox" bind:checked={showMealie} class="accent-[var(--primary)]" />
						En Mealie
					</label>
					<label class="inline-flex items-center gap-1.5 text-xs font-medium shrink-0 cursor-pointer" style="color: var(--text);">
						<input type="checkbox" bind:checked={showLocal} class="accent-[var(--primary)]" />
						Locales
					</label>
				{/if}
				{#if checkedIds.size > 0}
					<span class="text-sm font-medium shrink-0" style="color: var(--text);">{checkedIds.size} sel.</span>
					<form method="POST" action="?/bulkTag"
						use:enhance={() => {
							bulkAdding = true;
							return async ({ update }) => {
								bulkTag = '';
								checkedIds.clear();
								bulkAdding = false;
								await update();
							};
						}}
						class="contents">
						<input type="hidden" name="ids" value={[...checkedIds].join(',')} />
						<input type="hidden" name="tag" value={bulkTag} />
						<div class="relative flex-1 min-w-[120px]">
							<TagInput
								bind:value={bulkTag}
								tags={allTags}
								placeholder="Tag..."
								class="w-full px-3 py-1.5 rounded-lg text-sm focus:outline-none"
							/>
						</div>
						<button type="submit" disabled={!bulkTag.trim() || bulkAdding}
							class="px-3 py-1 rounded-lg text-sm font-medium disabled:opacity-50 shrink-0 transition-colors"
							title="Añadir tag"
							style="background: var(--primary); color: white;">
							{bulkAdding ? '...' : 'Añadir tag'}
						</button>
					</form>
					<form method="POST" action="?/bulkDelete"
						use:enhance={({ cancel }) => {
							if (!confirm(`¿Eliminar ${checkedIds.size} receta${checkedIds.size !== 1 ? 's' : ''}?`)) { cancel(); return; }
							return async ({ update }) => {
								checkedIds.clear();
								await update();
							};
						}}>
						<input type="hidden" name="ids" value={[...checkedIds].join(',')} />
						<button type="submit"
							class="px-3 py-1 rounded-lg text-sm font-medium shrink-0 transition-colors"
							style="background: var(--error, #dc2626); color: white;">
							Eliminar
						</button>
					</form>
					<button type="button" on:click={bulkFetchImages} disabled={bulkImaging}
						class="px-3 py-1 rounded-lg text-sm font-medium shrink-0 transition-colors disabled:opacity-50"
						title="Descargar imagen (primer resultado de búsqueda) para las seleccionadas que no tienen imagen"
						style="background: var(--surface-container); color: var(--text);">
						{bulkImaging ? `Imágenes ${bulkImageProgress.done}/${bulkImageProgress.total}` : 'Descargar imágenes'}
					</button>
				{:else}
					<p class="text-sm ml-auto" style="color: var(--text-secondary);">
						{filteredRecipes.length} resultado{filteredRecipes.length !== 1 ? 's' : ''}
					</p>
				{/if}
			</div>
		</div>
	</div>

	<!-- Modal de edición de receta -->
	<RecipeEditModal
		open={showForm}
		recipe={editingRecipe}
		{allTags}
		onSaved={async () => { showForm = false; await invalidateAll(); }}
		onClose={() => showForm = false}
	/>

	<div class="max-w-4xl mx-auto px-4 sm:px-6 py-4">

		{#if mealieMessage}
			<div class="mb-4 px-4 py-2.5 rounded-xl text-sm flex items-start gap-2"
				style="background: var(--surface); border: 1px solid var(--border); color: {mealieMessage.ok ? 'var(--text)' : 'var(--error)'};">
				<span class="flex-1">{mealieMessage.text}</span>
				<button type="button" on:click={() => mealieMessage = null} style="color: var(--text-muted);" aria-label="Cerrar">&times;</button>
			</div>
		{/if}

		<!-- Panel de importación -->
		{#if showImport}
			<form method="POST" action="?/import"
				use:enhance={() => {
					importing = true;
					return async ({ update }) => {
						importText = '';
						showImport = false;
						importing = false;
						await update();
					};
				}}
				class="mb-6 p-5 rounded-2xl shadow-sm" style="background: var(--surface); border: 1px solid var(--border);">
				<h3 class="text-lg font-semibold mb-3" style="font-family: 'Epilogue', sans-serif; color: var(--text);">Importar desde Plantoeat</h3>
				<textarea name="import_text" bind:value={importText}
					placeholder="Pega aquí el texto exportado de Plantoeat..."
					class="w-full h-40 px-3 py-2.5 rounded-lg text-sm font-mono resize-none focus:outline-none transition-all"
					style="border: 1px solid var(--border); color: var(--text);"></textarea>
				<div class="flex gap-2 mt-3">
					<button type="submit" disabled={importing || !importText}
						class="px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50 transition-colors"
						style="background: var(--primary); color: white;">
						{importing ? 'Importando...' : 'Importar'}
					</button>
					<button type="button" on:click={() => showImport = false}
						class="px-4 py-2 rounded-lg text-sm transition-colors"
						style="background: var(--surface-container); color: var(--text);">
						Cancelar
					</button>
				</div>
			</form>
		{/if}

		<!-- Lista de recetas -->
		<div class="space-y-2">
			{#each filteredRecipes as recipe}
				<div class="group flex items-start gap-3 p-4 rounded-2xl transition-all duration-150"
					style="background: var(--surface); border: 1px solid var(--border);">
					<input type="checkbox"
						checked={checkedIds.has(recipe.id)}
						on:change={() => {
							if (checkedIds.has(recipe.id)) checkedIds.delete(recipe.id);
							else checkedIds.add(recipe.id);
						}}
						class="mt-0.5 w-4 h-4 shrink-0" style="accent-color: var(--primary);" />
					{#if recipe.image_type}
						<button on:click={() => startEdit(recipe)} class="shrink-0 mt-0.5 p-0 border-0 bg-transparent cursor-pointer">
							<img src="/api/recipes/{recipe.id}/image" alt={recipe.name}
								class="w-14 h-10 object-cover rounded-lg hover:opacity-80 transition-opacity"
								style="border: 1px solid var(--border);"
								on:error={(e) => (e.currentTarget as HTMLImageElement).style.display = 'none'} />
						</button>
					{/if}
					<div class="flex-1 min-w-0">
						<button on:click={() => startEdit(recipe)}
							class="text-lg font-semibold leading-snug text-left hover:underline cursor-pointer bg-transparent p-0 border-0"
							style="font-family: 'Epilogue', sans-serif; color: {recipe.archived ? 'var(--text-muted)' : 'var(--text)'};">{recipe.name}</button>
						{#if recipe.mealie_id}
							<a href={recipe.mealie_url} target="_blank" rel="noopener noreferrer"
								class="ml-1 align-middle text-[10px] uppercase tracking-wide font-semibold px-1.5 py-0.5 rounded"
								style="background: var(--surface-container); color: var(--text-secondary);"
								title="Receta de Mealie: se edita allí">Mealie ↗</a>
						{/if}
						{#if recipe.archived}
							<span class="ml-1 align-middle text-[10px] uppercase tracking-wide font-semibold px-1.5 py-0.5 rounded"
								style="background: var(--surface-container); color: var(--error);"
								title="Ya no está en Mealie (o perdió el tag comida/cena/acompañamiento). Se conserva porque se usa en alguna semana o programación, pero no se ofrece para planificar.">Archivada</span>
						{/if}
						{#if recipe.description}
							<p class="text-sm mt-0.5 line-clamp-2 leading-relaxed" style="color: var(--text-secondary);">{recipe.description}</p>
						{/if}
						{#if recipe.tags}
							<div class="flex flex-wrap gap-1 mt-2">
								{#each recipe.tags.split(',') as tag}
									<button on:click={() => toggleTag(tag)}
										class="text-xs px-2 py-0.5 rounded-full font-medium transition-colors"
										style="{selectedTags.includes(tag.trim().toLowerCase())
											? 'background: var(--primary); color: white;'
											: 'background: var(--surface-container); color: var(--text);'}">
										{tag.trim()}
									</button>
								{/each}
							</div>
						{/if}
						{#if recipe.min_days !== -1}
							<p class="text-xs mt-1.5" style="color: var(--text-muted);">Mín. {recipe.min_days} días entre ocurrencias</p>
						{/if}
					</div>
					<div class="flex gap-1 shrink-0 opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity">
						{#if !recipe.mealie_id}
						<form method="POST" action="?/delete"
							use:enhance={({ cancel }) => {
								if (!confirm('¿Eliminar esta receta?')) { cancel(); return; }
								return async ({ update }) => { await update(); };
							}}
							class="contents">
							<input type="hidden" name="id" value={recipe.id} />
							<button type="submit"
								class="w-8 h-8 flex items-center justify-center rounded-lg transition-colors"
								style="color: var(--error);"
								title="Borrar">
								<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
									<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
								</svg>
							</button>
						</form>
						{/if}
					</div>
				</div>
			{:else}
				<div class="text-center py-16" style="color: var(--text-muted);">
					<p class="text-sm">
						{searchQ || selectedTags.length || !showMealie || !showLocal ? 'Sin resultados para esta búsqueda.' : 'No hay recetas. Añade una nueva o importa desde Plantoeat.'}
					</p>
				</div>
			{/each}
		</div>
	</div>
</div>
