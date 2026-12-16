// Función de Vercel: toda ruta /api/* (y /sitemap.xml) llega aquí por las reglas de vercel.json.
// El código vive en apps/api; scripts/vercel-build.sh lo compila antes (apps/api/dist/vercel.js).
export { default } from '../apps/api/dist/vercel.js';
