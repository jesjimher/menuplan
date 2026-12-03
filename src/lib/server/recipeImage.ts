import sharp from 'sharp';

const MAX_IMAGE_DIMENSION = 800;
const WEBP_QUALITY = 80;

/**
 * Redimensiona (máx. 800px) y recomprime a WebP una imagen de receta: se muestran como
 * miniaturas, no tiene sentido guardar el original completo en la BD. Lanza si no es una imagen.
 */
export async function toStoredRecipeImage(buffer: Buffer): Promise<Buffer> {
	return sharp(buffer)
		.rotate() // respeta la orientación EXIF
		.resize({ width: MAX_IMAGE_DIMENSION, height: MAX_IMAGE_DIMENSION, fit: 'inside', withoutEnlargement: true })
		.webp({ quality: WEBP_QUALITY })
		.toBuffer();
}
