<script lang="ts">
	import type { SlotData, MealConfig, ScheduleWithRecipe, Person } from '$lib/types/index.js';
	import TagInput from '$lib/components/TagInput.svelte';
	import PeopleAvatars from '$lib/components/people/PeopleAvatars.svelte';
	import { weekdayDateFromWeekKey, formatShortDate, computeNextOccurrenceWeekKey } from '$lib/utils/dates.js';

	let {
		weekday,
		mealType,
		slotId,
		isAcc = 0,
		slot,
		slotKeyStr,
		cfg,
		allTags,
		// Busy / drag state
		isBusy = false,
		isDragSource = false,
		isDragOver = false,
		isMoveMode = false,
		isTouchDevice = false,
		// Tag editing
		editingTagKey,
		slotTags = [],
		slotTagEditKey = '',
		// Callbacks
		onSelectRecipe,
		onRemove,
		onRandom,
		onAddTag,
		onRemoveTag,
		onSetEditingTag,
		onDragStart,
		onDragEnd,
		onDragOver,
		onDragLeave,
		onDrop,
		onMoveClick,
		onTouchStart,
		onTouchEnd,
		onTouchMove,
		onDeleteSlot,
		schedule,
		slotSchedules = [],
		onSchedule,
		onEdit,
		// Personas
		people = [],
		slotPeople = [],
		onOpenPeople,
		ruleWarning = null,
	}: {
		weekday: number;
		mealType: string;
		/** slot_id del hueco (negativo = hueco virtual de una programación). */
		slotId: number;
		isAcc?: number;
		slot: SlotData | undefined;
		slotKeyStr: string;
		cfg: MealConfig;
		allTags: string[];
		isBusy?: boolean;
		isDragSource?: boolean;
		isDragOver?: boolean;
		isMoveMode?: boolean;
		isTouchDevice?: boolean;
		editingTagKey: string | null;
		slotTags?: string[];
		slotTagEditKey?: string;
		onSelectRecipe: (recipeId: number) => void;
		onRemove: () => void;
		onRandom: () => void;
		onAddTag: (tag: string) => void;
		onRemoveTag: (tag: string) => void;
		onSetEditingTag: (key: string | null) => void;
		onDragStart: (e: DragEvent) => void;
		onDragEnd: () => void;
		onDragOver: (e: DragEvent) => void;
		onDragLeave: (e: Event) => void;
		onDrop: (e: DragEvent) => void;
		onMoveClick: () => void;
		onTouchStart: () => void;
		onTouchEnd: () => void;
		onTouchMove: () => void;
		/** Quitar el hueco (no solo su receta). */
		onDeleteSlot?: () => void;
		schedule?: ScheduleWithRecipe | null;
		slotSchedules?: ScheduleWithRecipe[];
		onSchedule?: () => void;
		onEdit?: () => void;
		/** Personas activas. */
		people?: Person[];
		/** Para quién es la receta (vacío = para todos). */
		slotPeople?: number[];
		onOpenPeople?: () => void;
		/** Texto del aviso si este plato supera el límite de alguna regla (null = ninguno). */
		ruleWarning?: string | null;
	} = $props();

	let hasScheduleBadge = $derived(!!(slot?.recipe && schedule && onSchedule) || slotSchedules.length > 1);

	let canSetPeople = $derived(!!slot?.recipe && people.length > 0 && !!onOpenPeople);

	function squareLimit(node: HTMLElement) {
		function update() {
			node.style.maxHeight = (node.offsetWidth * 3 / 4) + 'px';
		}
		const ro = new ResizeObserver(update);
		ro.observe(node);
		update();
		return { destroy() { ro.disconnect(); } };
	}

	let mainCount = $derived(cfg.slots.filter(s => s.kind === 'main').length);
	let imgH = $derived(
		isAcc ? '' :
		mainCount <= 1 ? 'min-h-[70px]' :
		mainCount === 2 ? 'min-h-[52px]' : 'min-h-[40px]'
	);
	let emptyH = $derived(
		isAcc ? '' :
		mainCount <= 1 ? 'min-h-[3rem]' :
		mainCount === 2 ? 'min-h-[2rem]' : 'min-h-[1.5rem]'
	);

	let scheduleTooltip = $derived.by(() => {
		if (slotSchedules.length === 0) return '';
		return slotSchedules.map(s => {
			const nextWk = computeNextOccurrenceWeekKey(s.anchor_week_key, s.every_n_weeks, s.exceptions);
			const nextDate = nextWk ? formatShortDate(weekdayDateFromWeekKey(nextWk, s.weekday)) : null;
			const freq = s.every_n_weeks === 1 ? 'cada semana' : `cada ${s.every_n_weeks} semanas`;
			return nextDate
				? `${s.recipe.name}, ${freq}, próxima el ${nextDate}`
				: `${s.recipe.name}, ${freq}`;
		}).join('\n');
	});

	let menuOpen = $state(false);
	let closeTimer: ReturnType<typeof setTimeout>;

	function openMenu() { clearTimeout(closeTimer); menuOpen = true; }
	function closeMenu() { menuOpen = false; }
	const MENU_AUTOCLOSE_MS = 2000;
	function closeMenuDelayed() { closeTimer = setTimeout(() => { menuOpen = false; }, MENU_AUTOCLOSE_MS); }

	const menuButtons = $derived.by(() => {
		const items: { type: string }[] = [];
		if (editingTagKey !== slotTagEditKey) items.push({ type: 'tag' });
		items.push({ type: 'random' });
		if (slot?.recipe && onSchedule) items.push({ type: 'schedule' });
		if (canSetPeople) items.push({ type: 'people' });
		if (slot?.recipe) items.push({ type: 'edit' });
		if (slot?.recipe) items.push({ type: 'remove' });
		const r = 44;
		const n = items.length;
		return items.map((item, i) => {
			const angle = n === 1 ? Math.PI : Math.PI / 2 + Math.PI * i / (n - 1);
			return { type: item.type, tx: Math.cos(angle) * r, ty: Math.sin(angle) * r };
		});
	});
</script>

{#snippet usersIcon(cls: string)}
	<svg class={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
{/snippet}

{#snippet scheduleBadge(pos = 'top-1.5 left-1.5')}
	{#if slot?.recipe && schedule && onSchedule}
		<button
			on:click|stopPropagation={onSchedule}
			class="absolute {pos} z-10 flex items-center justify-center rounded-full transition-opacity hover:opacity-100 {slotSchedules.length > 1 ? 'px-1.5 h-5 gap-0.5' : 'w-5 h-5'}"
			style="background: var(--primary); color: white; opacity: 0.85;"
			title={scheduleTooltip}
			aria-label="Editar programación"
		>
			<svg class="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
				<rect x="3" y="4" width="18" height="18" rx="2"/>
				<line x1="16" y1="2" x2="16" y2="6"/>
				<line x1="8" y1="2" x2="8" y2="6"/>
				<line x1="3" y1="10" x2="21" y2="10"/>
			</svg>
			{#if slotSchedules.length > 1}
				<span class="text-[9px] font-black leading-none">{slotSchedules.length}</span>
			{/if}
		</button>
	{:else if slotSchedules.length > 1}
		<div
			class="absolute {pos} z-10 px-1.5 h-5 flex items-center justify-center gap-0.5 rounded-full"
			style="background: var(--surface-container-highest); color: var(--text-muted); opacity: 0.8;"
			title={scheduleTooltip}
		>
			<svg class="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
				<rect x="3" y="4" width="18" height="18" rx="2"/>
				<line x1="16" y1="2" x2="16" y2="6"/>
				<line x1="8" y1="2" x2="8" y2="6"/>
				<line x1="3" y1="10" x2="21" y2="10"/>
			</svg>
			<span class="text-[9px] font-black leading-none">{slotSchedules.length}</span>
		</div>
	{/if}
{/snippet}

{#snippet slotMenu()}
	<!-- Backdrop para cerrar el menú al tocar fuera (solo en móvil vía CSS) -->
	{#if menuOpen}
		<button
			class="menu-backdrop fixed inset-0 z-[98] cursor-default"
			on:click|stopPropagation={closeMenu}
			tabindex="-1"
			aria-hidden="true"
		></button>
	{/if}

	<!-- Contenedor del trigger + menú -->
	<div
		class="absolute right-1.5 top-1/2 -translate-y-1/2 z-[99]"
		on:mouseenter={() => { if (!isTouchDevice) openMenu(); }}
		on:mouseleave={() => { if (!isTouchDevice) closeMenuDelayed(); }}
	>
		<!-- Móvil: columna vertical a la izquierda del trigger -->
		{#if menuOpen}
			<div class="vert-menu">
				{#each menuButtons as btn}
					{#if btn.type === 'tag'}
						<button
							on:click|stopPropagation={() => { onSetEditingTag(slotTagEditKey); closeMenu(); }}
							class="vert-btn slot-action-btn"
							aria-label="Añadir tag requerido"
						><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" class="w-3.5 h-3.5 shrink-0"><path fill-rule="evenodd" d="M5.5 3A2.5 2.5 0 003 5.5v2.879a2.5 2.5 0 00.732 1.767l6.5 6.5a2.5 2.5 0 003.536 0l2.878-2.878a2.5 2.5 0 000-3.536l-6.5-6.5A2.5 2.5 0 008.38 3H5.5zM6 7a1 1 0 100-2 1 1 0 000 2z" clip-rule="evenodd"/></svg><span>Añadir tag</span></button>

					{:else if btn.type === 'random'}
						<button
							on:click|stopPropagation={() => { onRandom(); closeMenu(); }}
							disabled={isBusy}
							class="vert-btn slot-action-btn disabled:opacity-40 disabled:cursor-wait"
							aria-label="Receta aleatoria"
						><span class="shrink-0 text-sm">{isBusy ? '...' : '↻'}</span><span>Aleatoria</span></button>

					{:else if btn.type === 'schedule'}
						<button
							on:click|stopPropagation={() => { onSchedule?.(); closeMenu(); }}
							class="vert-btn slot-action-btn"
							class:schedule-active={!!schedule}
							aria-label="Programar receta periódica"
						>
							<svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
								<rect x="3" y="4" width="18" height="18" rx="2"/>
								<line x1="16" y1="2" x2="16" y2="6"/>
								<line x1="8" y1="2" x2="8" y2="6"/>
								<line x1="3" y1="10" x2="21" y2="10"/>
							</svg>
							<span>{schedule ? `Cada ${schedule.every_n_weeks} sem.` : 'Programar'}</span>
						</button>

					{:else if btn.type === 'people'}
						<button
							on:click|stopPropagation={() => { onOpenPeople?.(); closeMenu(); }}
							class="vert-btn slot-action-btn"
							aria-label="Para quién"
						>{@render usersIcon('w-3.5 h-3.5 shrink-0')}<span>Para quién</span></button>

					{:else if btn.type === 'edit'}
						<button
							on:click|stopPropagation={() => { onEdit?.(); closeMenu(); }}
							class="vert-btn slot-action-btn"
							aria-label="Editar receta"
						><svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg><span>Editar</span></button>

					{:else if btn.type === 'remove'}
						<button
							on:click|stopPropagation={() => { onRemove(); closeMenu(); }}
							class="vert-btn slot-action-btn-danger"
							aria-label="Quitar receta"
						><span class="shrink-0 text-sm font-bold">&times;</span><span>Quitar</span></button>
					{/if}
				{/each}
			</div>
		{/if}

		<!-- Escritorio: botones circulares -->
		{#each menuButtons as btn, i}
				{#if btn.type === 'tag'}
					<button
						on:click|stopPropagation={() => { onSetEditingTag(slotTagEditKey); closeMenu(); }}
						on:mouseenter={() => clearTimeout(closeTimer)}
						class="circ-btn slot-action-btn"
						class:circ-open={menuOpen}
						style="--tx: {btn.tx}px; --ty: {btn.ty}px; --i: {i}"
						aria-label="Añadir tag requerido"
					><span class="btn-label">Añadir tag</span><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" class="w-3.5 h-3.5"><path fill-rule="evenodd" d="M5.5 3A2.5 2.5 0 003 5.5v2.879a2.5 2.5 0 00.732 1.767l6.5 6.5a2.5 2.5 0 003.536 0l2.878-2.878a2.5 2.5 0 000-3.536l-6.5-6.5A2.5 2.5 0 008.38 3H5.5zM6 7a1 1 0 100-2 1 1 0 000 2z" clip-rule="evenodd"/></svg></button>

				{:else if btn.type === 'random'}
					<button
						on:click|stopPropagation={() => { onRandom(); closeMenu(); }}
						on:mouseenter={() => clearTimeout(closeTimer)}
						disabled={isBusy}
						class="circ-btn slot-action-btn disabled:opacity-40 disabled:cursor-wait"
						class:circ-open={menuOpen}
						style="--tx: {btn.tx}px; --ty: {btn.ty}px; --i: {i}"
						aria-label="Receta aleatoria"
					><span class="btn-label">Aleatoria</span><span>{isBusy ? '...' : '↻'}</span></button>

				{:else if btn.type === 'schedule'}
					<button
						on:click|stopPropagation={() => { onSchedule?.(); closeMenu(); }}
						on:mouseenter={() => clearTimeout(closeTimer)}
						class="circ-btn slot-action-btn"
						class:circ-open={menuOpen}
						class:schedule-active={!!schedule}
						style="--tx: {btn.tx}px; --ty: {btn.ty}px; --i: {i}"
						aria-label="Programar receta periódica"
					>
						<span class="btn-label">{schedule ? `Cada ${schedule.every_n_weeks} sem.` : 'Programar'}</span>
						<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
							<rect x="3" y="4" width="18" height="18" rx="2"/>
							<line x1="16" y1="2" x2="16" y2="6"/>
							<line x1="8" y1="2" x2="8" y2="6"/>
							<line x1="3" y1="10" x2="21" y2="10"/>
						</svg>
					</button>

				{:else if btn.type === 'people'}
					<button
						on:click|stopPropagation={() => { onOpenPeople?.(); closeMenu(); }}
						on:mouseenter={() => clearTimeout(closeTimer)}
						class="circ-btn slot-action-btn"
						class:circ-open={menuOpen}
						style="--tx: {btn.tx}px; --ty: {btn.ty}px; --i: {i}"
						aria-label="Para quién"
					><span class="btn-label">Para quién</span>{@render usersIcon('w-3.5 h-3.5')}</button>

				{:else if btn.type === 'edit'}
					<button
						on:click|stopPropagation={() => { onEdit?.(); closeMenu(); }}
						on:mouseenter={() => clearTimeout(closeTimer)}
						class="circ-btn slot-action-btn"
						class:circ-open={menuOpen}
						style="--tx: {btn.tx}px; --ty: {btn.ty}px; --i: {i}"
						aria-label="Editar receta"
					><span class="btn-label">Editar</span><svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg></button>

				{:else if btn.type === 'remove'}
					<button
						on:click|stopPropagation={() => { onRemove(); closeMenu(); }}
						on:mouseenter={() => clearTimeout(closeTimer)}
						class="circ-btn slot-action-btn-danger"
						class:circ-open={menuOpen}
						style="--tx: {btn.tx}px; --ty: {btn.ty}px; --i: {i}"
						aria-label="Quitar receta"
					><span class="btn-label">Quitar</span><span>&times;</span></button>
				{/if}
			{/each}

		<!-- Trigger: tres puntos, visible al hover del slot -->
		<button
			on:click|stopPropagation={() => { menuOpen = !menuOpen; }}
			class="trigger-btn slot-action-btn w-7 h-7 flex items-center justify-center rounded-full opacity-0 group-hover/slot:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity text-base font-bold leading-none"
			class:trigger-active={menuOpen}
			aria-label="Opciones"
			title="Opciones"
		>⋮</button>
	</div>
{/snippet}

{#snippet tagsBlock()}
	<!-- Tags requeridos del slot -->
	{#if slotTags.length > 0 || editingTagKey === slotTagEditKey}
		<div class="mt-1.5 flex flex-wrap gap-1 items-center">
			{#each slotTags as tag}
				<span class="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-sm"
					style="background: var(--secondary-container); color: var(--secondary);">
					{tag}
					<button
						on:click|stopPropagation={() => onRemoveTag(tag)}
						class="hover:opacity-60 transition-opacity font-bold"
						aria-label="Quitar tag {tag}"
						title="Quitar"
					>&times;</button>
				</span>
			{/each}
			{#if editingTagKey === slotTagEditKey}
				<TagInput
					autofocus
					value=""
					tags={allTags}
					placeholder="tag requerido..."
					class="text-xs"
					onchange={(v) => onAddTag(v)}
					onkeydown={(e) => {
						if (e.key === 'Escape') onSetEditingTag(null);
						if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
					}}
				/>
			{/if}
		</div>
	{/if}
{/snippet}

{#if isAcc}
	<!-- Acompañamiento: tarjeta horizontal compacta (miniatura + nombre), con las mismas acciones que un plato -->
	<!-- @container: en tarjetas estrechas (< 11rem) miniatura más pequeña y textos cortos -->
	<div class="relative shrink-0 @container">
		{#if onDeleteSlot}
			<button
				on:click|stopPropagation={onDeleteSlot}
				class="absolute -top-1.5 -right-1.5 w-4 h-4 flex items-center justify-center rounded-full z-20 transition-opacity opacity-30 hover:opacity-100"
				style="background: var(--error); color: white;"
				aria-label="Eliminar acompañamiento"
				title="Eliminar este acompañamiento"
			><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="w-2.5 h-2.5"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg></button>
		{/if}
		<div class="dropdown-container relative rounded-xl"
			style:box-shadow={isDragOver ? '0 0 0 2px var(--primary)' : undefined}
			style:outline={isMoveMode ? '2px dashed var(--primary)' : undefined}
			style:outline-offset={isMoveMode ? '2px' : undefined}
			on:dragover|preventDefault={onDragOver}
			on:dragleave={onDragLeave}
			on:drop|preventDefault={(e) => onDrop(e)}
		>
			<div class="relative group/slot">
				<button
					draggable={!isTouchDevice && !!slot?.recipe ? 'true' : 'false'}
					class:opacity-40={isDragSource}
					on:click|stopPropagation={onMoveClick}
					on:dragstart={onDragStart}
					on:dragend={onDragEnd}
					on:touchstart|passive={onTouchStart}
					on:touchend={onTouchEnd}
					on:touchmove={onTouchMove}
					on:contextmenu|preventDefault={() => {}}
					class="w-full text-left select-none flex items-center gap-2 p-1.5 [@media(hover:none)]:pr-9 rounded-xl {slot?.recipe ? 'acc-filled shadow-sm' : 'acc-empty'}"
					style="{slot?.recipe
						? 'background: var(--surface); color: var(--text);'
						: 'background: var(--surface-container-low); border: 2px dashed var(--border); color: var(--text-muted);'}"
				>
					<span class="acc-thumb shrink-0 w-12 h-12 @max-[11rem]:w-10 @max-[11rem]:h-10 rounded-lg overflow-hidden flex items-center justify-center"
						style="background: {slot?.recipe ? 'var(--secondary-container)' : 'transparent'}; color: {slot?.recipe ? 'var(--secondary)' : 'var(--text-muted)'};">
						{#if slot?.recipe?.image_type}
							<img src="/api/recipes/{slot.recipe.id}/image" alt={slot.recipe.name}
								loading="lazy" decoding="async"
								class="w-full h-full object-cover group-hover/slot:scale-105 transition-transform duration-500"
								on:error={(e) => (e.currentTarget as HTMLImageElement).style.display = 'none'} />
						{:else if slot?.recipe}
							<!-- Sin imagen: cuenco -->
							<svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11h18a9 9 0 0 1-18 0z"/><path d="M8 7c0-1.5 1-2 1-3.5M12 7c0-1.5 1-2 1-3.5M16 7c0-1.5 1-2 1-3.5"/></svg>
						{:else}
							<svg class="w-5 h-5 opacity-50" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 4.5v15m7.5-7.5h-15"/></svg>
						{/if}
					</span>
					<span class="flex-1 min-w-0 flex flex-col gap-1">
						{#if slot?.recipe}
							<span class="text-xs font-semibold leading-snug line-clamp-2 break-words" title={slot.recipe.name}>{slot.recipe.name}</span>
						{:else}
							<span class="text-xs font-medium @max-[11rem]:hidden">Elegir acompañamiento</span>
							<span class="text-xs font-medium hidden @max-[11rem]:inline">Elegir</span>
						{/if}
					</span>
				</button>
				{@render scheduleBadge('top-0.5 left-0.5')}
				{#if slot?.recipe && people.length > 0}
					<!-- Sobre la miniatura (centro en x = 6px de padding + mitad de la miniatura), como en los platos -->
					<button
						on:click|stopPropagation={() => onOpenPeople?.()}
						class="absolute z-10 inline-flex rounded-full left-[30px] @max-[11rem]:left-[26px] -translate-x-1/2 bottom-2"
						disabled={!canSetPeople}
						aria-label="Cambiar para quién es"
					><PeopleAvatars {people} ids={slotPeople} size={16} max={3} /></button>
				{/if}
				{@render slotMenu()}
			</div>
		</div>
		{@render tagsBlock()}
	</div>
{:else}
	<!-- Main recipe slot -->
	<div class="flex-1 flex flex-col relative" use:squareLimit>
		{#if onDeleteSlot}
			<button
				on:click|stopPropagation={onDeleteSlot}
				class="absolute -top-1.5 -right-1.5 w-4 h-4 flex items-center justify-center rounded-full z-20 transition-opacity opacity-30 hover:opacity-100"
				style="background: var(--error); color: white;"
				aria-label="Eliminar slot"
				title="Eliminar este slot"
			><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="w-2.5 h-2.5"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg></button>
		{/if}
		<div class="dropdown-container relative flex-1 flex flex-col"
			style:box-shadow={isDragOver ? '0 0 0 2px var(--primary)' : undefined}
			style:outline={isMoveMode ? '2px dashed var(--primary)' : undefined}
			style:outline-offset={isMoveMode ? '2px' : undefined}
			on:dragover|preventDefault={onDragOver}
			on:dragleave={onDragLeave}
			on:drop|preventDefault={(e) => onDrop(e)}
		>
			<div class="relative group/slot flex-1 flex flex-col">
				<button
					draggable={!isTouchDevice && !!slot?.recipe ? 'true' : 'false'}
					class:opacity-40={isDragSource}
					on:click|stopPropagation={onMoveClick}
					on:dragstart={onDragStart}
					on:dragend={onDragEnd}
					on:touchstart|passive={onTouchStart}
					on:touchend={onTouchEnd}
					on:touchmove={onTouchMove}
					on:contextmenu|preventDefault={() => {}}
					class="w-full text-left text-xs transition-all select-none empty-recipe-slot lg:flex-1 {slot?.recipe?.image_type ? `relative overflow-hidden rounded-xl shadow-sm hover:shadow-md ${imgH}` : slot?.recipe ? `recipe-without-image px-3 py-2.5 rounded-xl shadow-sm min-h-[2.5rem] flex items-start ${people.length > 0 ? 'pb-8' : ''}` : `px-2.5 py-3 rounded-xl ${emptyH} flex flex-col items-center justify-center gap-1`}"
					style:box-shadow={slot?.recipe && ruleWarning ? '0 0 0 2px var(--error)' : undefined}
					style="{slot?.recipe
						? (slot.recipe.image_type ? 'background: var(--surface);' : `background: var(--surface); color: var(--text);`)
						: `background: var(--surface-container-low); border: 2px dashed var(--border); color: var(--text-muted);`}"
				>
					{#if slot?.recipe?.image_type}
						<img src="/api/recipes/{slot.recipe.id}/image" alt={slot.recipe.name}
							loading="lazy" decoding="async"
							class="absolute inset-0 w-full h-full object-cover group-hover/slot:scale-105 transition-transform duration-500"
							on:error={(e) => (e.currentTarget as HTMLImageElement).style.display = 'none'} />
						<span class="absolute bottom-0 left-0 right-0 px-2.5 py-2 font-bold text-sm leading-tight flex items-end gap-1.5 flex-wrap"
							style="background: linear-gradient(to top, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.4) 60%, rgba(0,0,0,0) 100%); color: white; text-shadow: 0 1px 3px rgba(0,0,0,0.8);">
							{#if slot.is_leftover === 1}
								<span class="leftover-badge shrink-0">Restos</span>
							{/if}
							{slot.recipe.name}
						</span>
					{:else if slot?.recipe}
						<div class="flex flex-col gap-0.5">
							{#if slot.is_leftover === 1}
								<span class="leftover-badge w-fit">Restos</span>
							{/if}
							<span class="leading-snug font-semibold text-sm">{slot.recipe.name}</span>
						</div>
					{:else}
						<div class="empty-slot">
							<svg class="empty-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
								<path d="M12 4.5v15m7.5-7.5h-15"/>
							</svg>
							<span class="empty-text">Elegir receta</span>
						</div>
					{/if}
				</button>
				{@render scheduleBadge()}
				{#if slot?.recipe && ruleWarning}
					<!-- Plato que supera el límite de una regla (a partir de la vez N+1) -->
					<div
						class="absolute top-1.5 {hasScheduleBadge ? 'left-8' : 'left-1.5'} z-10 w-5 h-5 flex items-center justify-center rounded-full pointer-events-auto"
						style="background: var(--error); color: white;"
						title={ruleWarning}
						role="img"
						aria-label={ruleWarning}
					>
						<svg class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="6" x2="12" y2="13"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>
					</div>
				{/if}
				{#if slot?.recipe && people.length > 0}
					<button
						on:click|stopPropagation={() => onOpenPeople?.()}
						class="absolute z-10 inline-flex rounded-full left-1/2 -translate-x-1/2 {slot.recipe.image_type ? 'top-1.5' : 'bottom-1.5'}"
						disabled={!canSetPeople}
						aria-label="Cambiar para quién es"
					><PeopleAvatars {people} ids={slotPeople} size={22} /></button>
				{/if}
				{@render slotMenu()}
			</div>

		</div>

		{@render tagsBlock()}
	</div>
{/if}

<style>
	.select-none {
		-webkit-touch-callout: none;
	}
	.slot-action-btn {
		background: rgba(255, 255, 255, 0.92);
		backdrop-filter: blur(4px);
		color: var(--primary);
		box-shadow: 0 2px 5px rgba(0,0,0,0.35), 0 0 0 1.5px rgba(0,0,0,0.22);
	}
	.slot-action-btn:hover {
		background: rgba(255, 255, 255, 1);
		box-shadow: 0 3px 8px rgba(0,0,0,0.4), 0 0 0 1.5px rgba(0,0,0,0.28);
	}
	.slot-action-btn.schedule-active {
		background: var(--primary) !important;
		color: white !important;
	}
	.slot-action-btn-danger {
		background: rgba(255, 255, 255, 0.92);
		backdrop-filter: blur(4px);
		color: var(--error);
		box-shadow: 0 2px 5px rgba(0,0,0,0.35), 0 0 0 1.5px rgba(0,0,0,0.22);
	}
	.slot-action-btn-danger:hover {
		background: rgba(255, 255, 255, 1);
		box-shadow: 0 3px 8px rgba(0,0,0,0.4), 0 0 0 1.5px rgba(0,0,0,0.28);
	}
	.empty-recipe-slot:not(:has(.empty-slot)) {
		/* empty state when no recipe is assigned - handled via inner element */
	}
	.empty-recipe-slot:has(.empty-slot) {
		transition: all 0.2s ease;
	}
	.empty-recipe-slot:has(.empty-slot):hover {
		border-style: solid;
		box-shadow: 0 4px 12px rgba(0,0,0,0.1);
	}
	.recipe-without-image {
		transition: all 0.2s ease;
	}
	.recipe-without-image:hover {
		box-shadow: 0 6px 16px rgba(0,0,0,0.15);
		transform: translateY(-1px);
	}
	.empty-slot {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 2px;
		min-height: 100%;
	}
	.empty-icon {
		width: 24px;
		height: 24px;
		color: var(--text-muted);
		opacity: 0.5;
	}
	.empty-text {
		font-size: 13px;
		font-weight: 500;
		color: var(--text-muted);
	}
	.acc-empty,
	.acc-filled {
		transition: all 0.2s ease;
	}
	.acc-empty:hover {
		border-style: solid;
		box-shadow: 0 4px 12px rgba(0,0,0,0.1);
	}
	.acc-filled:hover {
		box-shadow: 0 6px 16px rgba(0,0,0,0.15);
		transform: translateY(-1px);
	}
	.leftover-badge {
		font-size: 9px;
		font-weight: 800;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		padding: 1px 5px;
		border-radius: 4px;
		background: var(--secondary-container);
		color: var(--secondary);
		text-shadow: none;
		line-height: 1.4;
	}
	.circ-btn {
		position: absolute;
		top: 50%;
		left: 50%;
		width: 28px;
		height: 28px;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 50%;
		transform: translate(-50%, -50%) translate(0px, 0px) scale(0.3);
		opacity: 0;
		pointer-events: none;
		transition: transform 0.22s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.15s ease;
		transition-delay: calc(var(--i, 0) * 25ms);
	}
	.circ-btn.circ-open {
		transform: translate(-50%, -50%) translate(var(--tx), var(--ty)) scale(1);
		opacity: 1;
		pointer-events: auto;
	}
	.trigger-btn {
		position: relative;
		transition: opacity 0.2s ease, background-color 0.15s, box-shadow 0.15s;
	}
	.trigger-btn.trigger-active {
		background: var(--primary) !important;
		color: white !important;
	}
	.btn-label {
		position: absolute;
		right: calc(100% + 7px);
		top: 50%;
		transform: translateY(-50%);
		white-space: nowrap;
		font-size: 11px;
		font-weight: 600;
		background: rgba(255, 255, 255, 0.95);
		backdrop-filter: blur(4px);
		color: var(--text);
		padding: 2px 7px;
		border-radius: 999px;
		pointer-events: none;
		opacity: 0;
		transition: opacity 0.1s ease;
		box-shadow: 0 1px 4px rgba(0,0,0,0.2);
	}
	.circ-btn:hover {
		z-index: 10;
	}
	.circ-btn:hover .btn-label {
		opacity: 1;
	}
	/* En escritorio (hover) ocultar el menú vertical y el backdrop */
	@media (hover: hover) {
		.vert-menu { display: none !important; }
		.menu-backdrop { display: none !important; }
	}
	/* En móvil (sin hover) ocultar los botones circulares */
	@media (hover: none) {
		.circ-btn { display: none !important; }
	}
	.vert-menu {
		position: absolute;
		right: 34px;
		top: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
		align-items: flex-end;
		animation: vert-in 0.15s ease;
	}
	@keyframes vert-in {
		from { opacity: 0; transform: translateX(6px); }
		to   { opacity: 1; transform: translateX(0);   }
	}
	.vert-btn {
		display: flex;
		flex-direction: row;
		align-items: center;
		gap: 7px;
		padding: 6px 12px 6px 10px;
		border-radius: 999px;
		white-space: nowrap;
		font-size: 13px;
		font-weight: 600;
		cursor: pointer;
	}
	.leftover-badge {
		font-size: 9px;
		font-weight: 800;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		padding: 1px 5px;
		border-radius: 4px;
		background: var(--secondary-container);
		color: var(--secondary);
		text-shadow: none;
		line-height: 1.4;
	}
</style>
