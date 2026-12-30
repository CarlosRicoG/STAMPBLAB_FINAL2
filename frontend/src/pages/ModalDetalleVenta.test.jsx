import { describe, test, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

vi.mock("sweetalert2", () => ({ default: { fire: vi.fn() } }));
vi.mock("../Services/api-ventas/ventas", () => ({
    descargarComprobante: vi.fn(), rechazarComprobante: vi.fn(), marcarReembolsado: vi.fn(),
    getHistorialVenta: vi.fn().mockResolvedValue([]),
}));
vi.mock("../Services/api-resumen/resumen", () => ({ getConfigPublica: vi.fn().mockResolvedValue({ plazoPagoHoras: 48 }) }));
// El visor real tiene varias formas de ampliar (imagen o PDF): aquí basta un botón; el Lightbox sí es el real
vi.mock("../components/VisorComprobante", async (original) => ({
    ...(await original()),
    default: ({ onZoom }) => <button onClick={onZoom}>ampliar</button>,
}));

import ModalDetalleVenta from "./ModalDetalleVenta";

const venta = {
    VentaID: 42, EstadoID: 1, estado: { Nombre: "Pendiente" }, FechaVenta: "2026-12-01T15:00:00Z", Total: 50000,
    MetodoPago: "transferencia", ComprobanteTransferencia: "data:image/png;base64,AAAA", usuario: { Nombre: "Ana" }, detalles: [],
};
const esc = () => fireEvent.keyDown(document, { key: "Escape" });

describe("ModalDetalleVenta: Escape", () => {
    test("cierra el detalle", async () => {
        const onClose = vi.fn();
        render(<ModalDetalleVenta venta={venta} onClose={onClose} />);
        await screen.findByText("Venta #42");
        esc();
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    test("con el comprobante ampliado cierra primero la imagen y después el detalle", async () => {
        const onClose = vi.fn();
        render(<ModalDetalleVenta venta={venta} onClose={onClose} />);
        fireEvent.click(await screen.findByText("ampliar"));
        expect(screen.getByText(/Esc para cerrar/)).toBeTruthy();
        esc();
        expect(screen.queryByText(/Esc para cerrar/)).toBeNull();
        expect(onClose).not.toHaveBeenCalled();
        esc();
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});

describe("ModalDetalleVenta: comprobante repetido", () => {
    test("avisa en qué pedidos se usó; sin repetidos no muestra nada", async () => {
        const { unmount } = render(<ModalDetalleVenta venta={{ ...venta, ComprobanteRepetidoEn: [40, 38] }} onClose={vi.fn()} />);
        expect((await screen.findByRole("alert")).textContent).toMatch(/#40, #38/);
        unmount();
        render(<ModalDetalleVenta venta={venta} onClose={vi.fn()} />);
        await screen.findByText("Venta #42");
        expect(screen.queryByText(/Comprobante repetido/)).toBeNull();
    });
});
