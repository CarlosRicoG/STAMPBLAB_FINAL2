/**
 * Clave de una compra: si la respuesta se pierde (corte de internet) y el cliente vuelve a pulsar "pagar", se manda la misma
 * clave y el servidor devuelve el pedido ya creado en vez de crear otro. Cambia si cambia la compra o pasados 30 minutos.
 */
const LLAVE = "stamplab_clave_pedido";
const VIGENCIA_MS = 30 * 60 * 1000;

const nueva = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

export const claveParaPedido = (contenido) => {
    const compra = JSON.stringify(contenido);
    try {
        const g = JSON.parse(sessionStorage.getItem(LLAVE) || "null");
        if (g?.compra === compra && Date.now() - g.fecha < VIGENCIA_MS) return g.clave;
    } catch { /* sin storage o dato dañado: clave nueva */ }
    const clave = nueva();
    try { sessionStorage.setItem(LLAVE, JSON.stringify({ compra, clave, fecha: Date.now() })); } catch { /* sin storage */ }
    return clave;
};

export const olvidarClavePedido = () => { try { sessionStorage.removeItem(LLAVE); } catch { /* sin storage */ } };
