import { useLocation } from "react-router-dom";
import { SEO_PUBLICAS, SITE_URL, NOMBRE_SITIO } from "../config/seo";

// React 19 sube <title>, <meta> y <link> al <head>: no hace falta librería. Se monta una sola vez en las rutas.
const normalizar = (p) => (p.length > 1 ? p.replace(/\/+$/, "") : p);

const Seo = () => {
    const ruta = normalizar(useLocation().pathname);
    let info = SEO_PUBLICAS[ruta];
    const canonicaDe = info?.canonica;
    if (canonicaDe) info = SEO_PUBLICAS[canonicaDe];
    const url = SITE_URL && info ? SITE_URL + (canonicaDe || ruta) : "";

    if (!info) {
        return (
            <>
                <title>{NOMBRE_SITIO}</title>
                <meta name="robots" content="noindex, nofollow" />
            </>
        );
    }
    return (
        <>
            <title>{info.titulo}</title>
            <meta name="description" content={info.descripcion} />
            <meta name="robots" content="index, follow" />
            <meta property="og:title" content={info.titulo} />
            <meta property="og:description" content={info.descripcion} />
            <meta name="twitter:title" content={info.titulo} />
            <meta name="twitter:description" content={info.descripcion} />
            {url && <link rel="canonical" href={url} />}
            {url && <meta property="og:url" content={url} />}
        </>
    );
};

export default Seo;
