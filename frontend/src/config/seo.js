// SEO: título, descripción y si se indexa cada ruta pública. Las rutas privadas (panel, cuenta, sesión) llevan noindex.
// El dominio sale de VITE_SITE_URL (sin barra final). Si no se define, no se emite canonical ni og:url
// (mejor sin ellos que apuntando a un dominio equivocado).
export const SITE_URL = String(import.meta.env.VITE_SITE_URL || '').replace(/\/+$/, '');
export const NOMBRE_SITIO = 'StampLab';

export const SEO_PUBLICAS = {
    '/': {
        titulo: 'StampLab | Estampados personalizados en Medellín',
        descripcion: 'Estampados personalizados en Medellín: serigrafía, sublimación, bordado y vinilo en camisetas, buzos y más. Cotiza en línea y recibe tu pedido a tiempo.',
    },
    '/landing': { canonica: '/' },
    '/productosLanding': {
        titulo: 'Productos para estampar | StampLab',
        descripcion: 'Camisetas, buzos y prendas listas para personalizar con tu diseño. Elige producto, talla y color y compra en línea con StampLab.',
    },
    '/servicios': {
        titulo: 'Servicios de estampado: serigrafía, sublimación, bordado y vinilo | StampLab',
        descripcion: 'Conoce las técnicas de estampado de StampLab (serigrafía, sublimación, bordado y vinilo) y cuál conviene según tu diseño y tu cantidad.',
    },
    '/cotizacionesLanding': {
        titulo: 'Cotiza tu estampado en línea | StampLab',
        descripcion: 'Cotiza tu estampado personalizado en minutos: sube tu diseño, elige técnica, tallas y colores y recibe el valor.',
    },
    '/privacidad': {
        titulo: 'Política de tratamiento de datos personales | StampLab',
        descripcion: 'Política de tratamiento de datos personales y aviso de privacidad de StampLab (Ley 1581 de 2012).',
    },
};

// Todo lo demás (panel, cuenta, login, registro, recuperación) no se indexa.
export const ESTA_INDEXADA = (ruta) => Boolean(SEO_PUBLICAS[ruta]);
