// Recarga los datos de la página cuando otro cliente (otra pestaña, otro dispositivo o
// un script que usa la API) cambia algo. El servidor sube un contador de versión con
// cada escritura; la pestaña visible consulta /api/version cada POLL_MS y, si la versión
// avanzó por escrituras que no son suyas, hace invalidateAll(). Las escrituras propias
// devuelven su versión en una cabecera, así no se recarga por ellas (ya se aplicaron
// de forma optimista).
import { invalidateAll } from '$app/navigation';

const VERSION_HEADER = 'x-menuplan-version';
const POLL_MS = 5000;
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function parse(v: string): { boot: string; n: number } | null {
	const i = v.lastIndexOf('.');
	const n = Number(v.slice(i + 1));
	return i > 0 && Number.isInteger(n) ? { boot: v.slice(0, i), n } : null;
}

/** `initialVersion`: la versión con la que el servidor cargó la página. */
export function startLiveUpdates(initialVersion: string | undefined): () => void {
	let known = initialVersion ? parse(initialVersion) : null;
	// Versiones producidas por escrituras de esta pestaña que aún no se han «visto» en un sondeo
	const own = new Set<number>();
	let pendingWrites = 0;
	let polling = false;

	// Anotar la versión de cada escritura propia y llevar la cuenta de las que siguen en vuelo
	const originalFetch = window.fetch;
	window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
		const isReq = input instanceof Request;
		const method = (init?.method ?? (isReq ? input.method : 'GET')).toUpperCase();
		if (READ_METHODS.has(method)) return originalFetch(input, init);
		pendingWrites++;
		try {
			const res = await originalFetch(input, init);
			const v = parse(res.headers.get(VERSION_HEADER) ?? '');
			if (v && known && v.boot === known.boot) own.add(v.n);
			return res;
		} finally {
			pendingWrites--;
		}
	};

	async function poll() {
		// Con escrituras propias en vuelo aún no sabemos su versión: esperar al siguiente sondeo
		if (polling || pendingWrites > 0 || document.visibilityState !== 'visible') return;
		polling = true;
		try {
			const res = await originalFetch('/api/version', { cache: 'no-store' });
			if (!res.ok) return;
			const v = parse((await res.json()).version ?? '');
			if (!v || pendingWrites > 0) return;
			let external = !known || v.boot !== known.boot;
			if (!external && known) {
				for (let n = known.n + 1; n <= v.n; n++) {
					if (!own.has(n)) { external = true; break; }
				}
			}
			const changed = !known || v.boot !== known.boot || v.n !== known.n;
			known = v;
			for (const n of own) if (n <= v.n) own.delete(n);
			if (changed && external) await invalidateAll();
		} catch {
			// Servidor caído o sin red: se reintenta en el siguiente sondeo
		} finally {
			polling = false;
		}
	}

	const interval = setInterval(poll, POLL_MS);
	// Al volver a la pestaña (o al móvil desde segundo plano), comprobar en el momento
	const onVisible = () => { if (document.visibilityState === 'visible') poll(); };
	document.addEventListener('visibilitychange', onVisible);
	window.addEventListener('focus', onVisible);

	return () => {
		clearInterval(interval);
		document.removeEventListener('visibilitychange', onVisible);
		window.removeEventListener('focus', onVisible);
		window.fetch = originalFetch;
	};
}
