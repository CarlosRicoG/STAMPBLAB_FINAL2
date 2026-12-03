// Genera public/robots.txt y public/sitemap.xml antes de compilar.
// Con VITE_SITE_URL (https://tu-dominio.com) incluye el sitemap; sin ella no publica un sitemap con dominio inventado.
import { writeFileSync, rmSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const leerEnv = () => {
    if (process.env.VITE_SITE_URL) return process.env.VITE_SITE_URL;
    const f = join(raiz, '.env');
    if (!existsSync(f)) return '';
    const m = readFileSync(f, 'utf8').match(/^VITE_SITE_URL=(.*)$/m);
    return m ? m[1].trim() : '';
};
const sitio = leerEnv().replace(/\/+$/, '');
const guias = existsSync(join(raiz, 'public', 'guias'))
    ? readdirSync(join(raiz, 'public', 'guias'), { withFileTypes: true })
        .filter((d) => d.isDirectory() && existsSync(join(raiz, 'public', 'guias', d.name, 'index.html')))
        .map((d) => `/guias/${d.name}/`)
    : [];
const rutas = ['/', '/productosLanding', '/servicios', '/cotizacionesLanding', '/privacidad',
    ...(guias.length ? ['/guias/', ...guias] : [])];

const robots = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /dashboard',
    'Disallow: /login',
    'Disallow: /signup',
    'Disallow: /micuenta',
    'Disallow: /miscompras',
    'Disallow: /miscotizaciones',
    'Disallow: /editarperfil',
    'Disallow: /recuperarcontraseña',
    'Disallow: /restablecercontraseña',
    '',
    '# Rastreadores de IA: se permiten en las páginas públicas',
    'User-agent: GPTBot',
    'Allow: /',
    'User-agent: ClaudeBot',
    'Allow: /',
    'User-agent: PerplexityBot',
    'Allow: /',
    'User-agent: Google-Extended',
    'Allow: /',
    '',
    ...(sitio ? [`Sitemap: ${sitio}/sitemap.xml`] : []),
    '',
].join('\n');
writeFileSync(join(raiz, 'public', 'robots.txt'), robots);

const mapa = join(raiz, 'public', 'sitemap.xml');
if (sitio) {
    const hoy = new Date().toISOString().slice(0, 10);
    const urls = rutas.map((r) => `  <url><loc>${sitio}${r}</loc><lastmod>${hoy}</lastmod></url>`).join('\n');
    writeFileSync(mapa, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
    console.log(`[seo] robots.txt y sitemap.xml generados para ${sitio}`);
} else {
    if (existsSync(mapa)) rmSync(mapa);
    console.log('[seo] robots.txt generado. Sin VITE_SITE_URL no se publica sitemap.xml (defínela con tu dominio real).');
}
