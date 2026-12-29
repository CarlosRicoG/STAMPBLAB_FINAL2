import { useEffect, useState } from "react";
import { C } from "../config/tokens";

/** Franja superior mientras no hay internet. No bloquea la pantalla ni tapa clics. */
export default function AvisoConexion() {
  const [sinConexion, setSinConexion] = useState(window.navigator.onLine === false);

  useEffect(() => {
    const actualizar = () => setSinConexion(window.navigator.onLine === false);
    window.addEventListener("online", actualizar);
    window.addEventListener("offline", actualizar);
    return () => {
      window.removeEventListener("online", actualizar);
      window.removeEventListener("offline", actualizar);
    };
  }, []);

  return (
    <div role="status" style={{ position: "fixed", top: 0, left: 0, right: 0, zIndex: 1200, pointerEvents: "none" }}>
      {sinConexion && (
        <div style={{ background: C.navy, color: C.white, textAlign: "center", padding: "8px 16px", fontSize: 13, fontWeight: 600 }}>
          Sin conexión a internet. Los precios, pedidos y cotizaciones volverán cuando te conectes.
        </div>
      )}
    </div>
  );
}
