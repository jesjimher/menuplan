// Contador de cambios para que las pestañas abiertas detecten escrituras ajenas
// (otra pestaña, otro dispositivo o un script que usa la API) mediante sondeo.
// hooks.server.ts llama a bumpVersion() tras cada escritura con éxito y devuelve
// la nueva versión en la cabecera VERSION_HEADER; /api/version da la actual.
import { randomUUID } from 'node:crypto';

export const VERSION_HEADER = 'x-menuplan-version';

// En globalThis para sobrevivir al hot reload de Vite en desarrollo.
// `boot` cambia al reiniciar el servidor, así las pestañas recargan por si acaso.
const g = globalThis as typeof globalThis & { __menuplanVersion?: { boot: string; n: number } };
const state = g.__menuplanVersion ??= { boot: randomUUID().slice(0, 8), n: 0 };

/** Versión actual con formato `boot.n`. */
export function getVersion(): string {
	return `${state.boot}.${state.n}`;
}

export function bumpVersion(): string {
	state.n++;
	return getVersion();
}
