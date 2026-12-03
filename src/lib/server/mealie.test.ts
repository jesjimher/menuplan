import { describe, it, expect, beforeEach } from 'vitest';
import sharp from 'sharp';
import { syncMealie, setMealieConfig, mealieDescription, getMealieStatus } from './mealie.js';
import { getAllRecipes, getRecipeById, getRecipeImageData, updateRecipe, searchRecipes } from './recipes.js';
import { resetDb, seedRecipe, slotFor } from './test-helpers.js';
import { assignRecipe } from './weekplan.js';

const BASE = 'http://mealie.test';

interface FakeRecipe {
	id: string;
	slug: string;
	name: string;
	tags: string[];
	updatedAt: string;
	image?: string | null;
	description?: string;
	ingredients?: string[];
	steps?: string[];
}

let pngBytes: Buffer;
let fake: FakeRecipe[];
let calls: string[];

function fakeFetch(input: string | URL | Request): Promise<Response> {
	const url = new URL(String(input));
	calls.push(url.pathname);
	const ok = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
	if (url.pathname === '/api/recipes') {
		const page = Number(url.searchParams.get('page'));
		const per = Number(url.searchParams.get('perPage'));
		const items = fake.slice((page - 1) * per, page * per).map(r => ({
			id: r.id, slug: r.slug, name: r.name, image: r.image ?? null, updatedAt: r.updatedAt,
			tags: r.tags.map(name => ({ name })), recipeCategory: []
		}));
		return ok({ items, total_pages: Math.max(1, Math.ceil(fake.length / per)) });
	}
	if (url.pathname === '/api/users/self') return ok({ groupSlug: 'home' });
	const detail = url.pathname.match(/^\/api\/recipes\/(.+)$/);
	if (detail) {
		const r = fake.find(f => f.slug === decodeURIComponent(detail[1]))!;
		return ok({
			id: r.id, slug: r.slug, name: r.name, description: r.description ?? '', updatedAt: r.updatedAt,
			tags: r.tags.map(name => ({ name })), recipeCategory: [],
			recipeIngredient: (r.ingredients ?? []).map(display => ({ display })),
			recipeInstructions: (r.steps ?? []).map(text => ({ text }))
		});
	}
	if (url.pathname.startsWith('/api/media/recipes/')) return Promise.resolve(new Response(new Uint8Array(pngBytes), { status: 200 }));
	return Promise.resolve(new Response('not found', { status: 404 }));
}

const sync = () => syncMealie(fakeFetch as typeof fetch);

beforeEach(async () => {
	resetDb();
	setMealieConfig(`${BASE}/`, 'tok');
	fake = [];
	calls = [];
	pngBytes ??= await sharp({ create: { width: 4, height: 4, channels: 3, background: '#f00' } }).png().toBuffer();
});

describe('syncMealie', () => {
	it('importa solo las recetas con tag de uso, con descripción, tags, enlace e imagen', async () => {
		fake = [
			{ id: 'a', slug: 'lentejas', name: 'Lentejas', tags: ['Comida', 'Legumbre'], updatedAt: '1', image: 'img1',
				description: 'De la abuela', ingredients: ['200 g lentejas'], steps: ['Cocer'] },
			{ id: 'b', slug: 'bizcocho', name: 'Bizcocho', tags: ['Postre'], updatedAt: '1' }
		];
		const r = await sync();
		expect(r.added).toBe(1);
		const [rec] = getAllRecipes();
		expect(rec.name).toBe('Lentejas');
		expect(rec.tags).toBe('comida,legumbre');
		expect(rec.min_days).toBe(-1);
		expect(rec.mealie_id).toBe('a');
		expect(rec.mealie_url).toBe(`${BASE}/g/home/r/lentejas`);
		expect(rec.description).toBe('De la abuela\n\nIngredientes:\n- 200 g lentejas\n\nPreparación:\n1. Cocer');
		expect(getRecipeImageData(rec.id)?.type).toBe('image/webp');
	});

	it('no vuelve a pedir el detalle si no ha cambiado y actualiza si cambia', async () => {
		fake = [{ id: 'a', slug: 'lentejas', name: 'Lentejas', tags: ['comida'], updatedAt: '1' }];
		await sync();
		calls = [];
		expect((await sync()).updated).toBe(0);
		expect(calls).not.toContain('/api/recipes/lentejas');

		fake[0] = { ...fake[0], name: 'Lentejas estofadas', updatedAt: '2' };
		expect((await sync()).updated).toBe(1);
		expect(getAllRecipes()[0].name).toBe('Lentejas estofadas');
	});

	it('vincula por nombre una receta local y conserva su histórico y min_days', async () => {
		const local = seedRecipe('  lentejas ', 'comida,vieja', 9);
		assignRecipe('2026-W10', slotFor('2026-W10', 1, 'comida'), local.id);
		fake = [{ id: 'a', slug: 'lentejas', name: 'Lentejas', tags: ['comida'], updatedAt: '1' }];
		const r = await sync();
		expect(r.linked).toEqual(['Lentejas']);
		expect(r.added).toBe(0);
		const rec = getRecipeById(local.id)!;
		expect(rec.mealie_id).toBe('a');
		expect(rec.tags).toBe('comida');
		expect(rec.min_days).toBe(9);
	});

	it('borra las que desaparecen si no se usan y archiva las que se usan; las recupera si vuelven', async () => {
		fake = [
			{ id: 'a', slug: 'a', name: 'Usada', tags: ['comida'], updatedAt: '1' },
			{ id: 'b', slug: 'b', name: 'Sin usar', tags: ['cena'], updatedAt: '1' },
			{ id: 'c', slug: 'c', name: 'Otra', tags: ['cena'], updatedAt: '1' }
		];
		await sync();
		const usada = getAllRecipes().find(r => r.name === 'Usada')!;
		assignRecipe('2026-W10', slotFor('2026-W10', 1, 'comida'), usada.id);

		const removed = fake.splice(0, 2);
		const r = await sync();
		expect(r.archived).toEqual(['Usada']);
		expect(r.deleted).toBe(1);
		expect(getAllRecipes().map(x => x.name)).toEqual(['Otra']);
		expect(getAllRecipes(true).map(x => x.name)).toEqual(['Otra', 'Usada']);
		expect(searchRecipes('Usada')).toHaveLength(0);

		fake.push(removed[0]);
		expect((await sync()).unarchived).toBe(1);
		expect(getRecipeById(usada.id)!.archived).toBe(0);
	});

	it('quitar el tag de uso en Mealie cuenta como desaparecer', async () => {
		fake = [{ id: 'a', slug: 'a', name: 'A', tags: ['comida'], updatedAt: '1' }];
		await sync();
		fake[0] = { ...fake[0], tags: ['postre'], updatedAt: '2' };
		expect((await sync()).deleted).toBe(1);
	});

	it('no toca las recetas locales ni borra nada si Mealie devuelve una lista vacía', async () => {
		seedRecipe('Local', 'comida');
		fake = [{ id: 'a', slug: 'a', name: 'A', tags: ['comida'], updatedAt: '1' }];
		await sync();
		fake = [];
		await expect(sync()).rejects.toThrow();
		expect(getAllRecipes().map(r => r.name)).toEqual(['A', 'Local']);
	});

	it('en una receta de Mealie solo se pueden cambiar los días mínimos', async () => {
		fake = [{ id: 'a', slug: 'a', name: 'A', tags: ['comida'], updatedAt: '1' }];
		await sync();
		const [rec] = getAllRecipes();
		updateRecipe(rec.id, { name: 'Otro', tags: 'x', min_days: 4 });
		const after = getRecipeById(rec.id)!;
		expect(after.name).toBe('A');
		expect(after.tags).toBe('comida');
		expect(after.min_days).toBe(4);
	});
});

describe('configuración', () => {
	it('no expone el token y quita la barra final de la URL', () => {
		const status = getMealieStatus();
		expect(status.url).toBe(BASE);
		expect(status.hasToken).toBe(true);
		expect(JSON.stringify(status)).not.toContain('tok"');
	});

	it('rechaza URLs sin esquema', () => {
		expect(() => setMealieConfig('mealie.local', 'x')).toThrow();
	});
});

describe('mealieDescription', () => {
	it('incluye secciones de ingredientes y pasos', () => {
		const d = mealieDescription({
			id: 'x', slug: 'x', name: 'X',
			recipeIngredient: [{ title: 'Masa', display: 'Harina' }, { originalText: 'Sal al gusto' }],
			recipeInstructions: [{ text: 'Mezclar' }, { title: 'Horno', text: 'Hornear' }]
		});
		expect(d).toBe('Ingredientes:\nMasa:\n- Harina\n- Sal al gusto\n\nPreparación:\n1. Mezclar\n\nHorno:\n2. Hornear');
	});
});
