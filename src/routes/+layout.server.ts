import { getOptions } from '$lib/server/options.js';
import { getVersion } from '$lib/server/changes.js';

export function load() {
	return {
		options: getOptions(),
		// Versión de datos con la que se cargó la página: punto de partida del sondeo de cambios
		dataVersion: getVersion()
	};
}
