# Frontend de STAMPLAB

React 19 + Vite 7 + Bootstrap. La puesta en marcha está en el `README.md` de la raíz.

| Comando | Para qué |
|---|---|
| `npm run dev` | Desarrollo en http://localhost:5173 |
| `npm test` | Pruebas (vitest) |
| `npm run lint` | Revisión del código |
| `npm run build` | Compila a `dist/` (antes genera `robots.txt` y `sitemap.xml`) |
| `npm run preview -- --port 5173` | Sirve lo compilado; necesario para probar la PWA |

## Dónde va cada cosa
| Carpeta en `src/` | Contenido |
|---|---|
| `pages/` | Pantallas del panel; `formularios_dash/` tiene sus formularios |
| `components/landing/` | Tienda y cuenta del cliente; `catalogo/` tiene catálogo, carrito y pago |
| `components/dashboard/` | Menú y barra del panel |
| `components/auth/` | Login, registro y recuperar contraseña |
| `components/ui/` | Piezas compartidas |
| `Services/` | Llamadas a la API, una carpeta por módulo |
| `config/` | URL de la API, colores, estados, SEO y política de privacidad |
| `hooks/`, `utils/` | Lógica compartida |
| `routes/` | Rutas y protección por rol |

Las pruebas van junto al archivo que prueban (`Algo.test.jsx`).

## Reglas
- URL de la API: siempre desde `src/config/api.js`.
- Colores: desde `src/config/tokens.js`.
- Estados de pedidos y cotizaciones: desde `src/config/estados.js`, nunca el número suelto.
