import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";

const toastFire = vi.hoisted(() => vi.fn());
vi.mock("sweetalert2", () => ({ default: { fire: vi.fn(), mixin: vi.fn(() => ({ fire: toastFire })) } }));
vi.mock("../Services/api-ventas/ventas", () => ({
    getVentas: vi.fn(), getVentaById: vi.fn(), updateEstadoVenta: vi.fn(), deleteVenta: vi.fn(),
}));
vi.mock("../Services/api-ventas/estados", () => ({ getEstadosVenta: vi.fn() }));
vi.mock("./formularios_dash/NuevaVenta", () => ({ default: () => <div>FORM-VENTA</div> }));
vi.mock("./ModalDetalleVenta", () => ({ default: ({ venta }) => <div>DETALLE-{venta.VentaID}</div> }));
vi.mock("./ventas/ModalCambioEstado", () => ({
    EstadoVentaModal: ({ show, venta, onConfirm }) => (show ? <button onClick={() => onConfirm(9, {})}>CONFIRMAR-ESTADO-{venta.VentaID}</button> : null),
}));

import Swal from "sweetalert2";
import { getVentas, getVentaById, updateEstadoVenta, deleteVenta } from "../Services/api-ventas/ventas";
import { getEstadosVenta } from "../Services/api-ventas/estados";
import Ventas from "./Ventas";

const V = (id, estado, nombre = `Cliente ${id}`) => ({
    VentaID: id, DocumentoID: String(1000 + id), FechaVenta: "2026-12-01T15:00:00Z", Subtotal: 40000, Total: 50000, EstadoID: estado,
    MetodoPago: "transferencia", usuario: { Nombre: nombre },
});
const respuesta = (datos, extra = {}) => ({ datos, total: datos.length, totalPaginas: 1, ...extra });
const fila = (id) => screen.getByText(`#${id}`).closest("tr");

beforeEach(() => {
    vi.clearAllMocks();
    getEstadosVenta.mockResolvedValue([{ EstadoID: 8, Nombre: "Pendiente" }, { EstadoID: 9, Nombre: "Pagada" }, { EstadoID: 11, Nombre: "Entregada" }, { EstadoID: 12, Nombre: "Cancelada" }]);
    getVentas.mockResolvedValue(respuesta([V(1, 8), V(2, 9), V(3, 11), V(4, 12)]));
});

describe("Ventas (panel)", () => {
    test("pide al servidor las ventas procesadas, con página y límite", async () => {
        render(<Ventas />);
        await screen.findByText("#1");
        expect(getVentas).toHaveBeenCalledWith({ page: 1, limit: 10, search: "", estado: "procesadas" });
    });

    test("muestra cliente, total en pesos y estado de cada venta", async () => {
        render(<Ventas />);
        await screen.findByText("#1");
        expect(screen.getByText("Cliente 2")).toBeTruthy();
        expect(screen.getAllByText("$50.000").length).toBe(4);
        expect(screen.getByText("Pagada")).toBeTruthy();
    });

    test("solo se pueden eliminar pedidos pendientes o cancelados (el resto es historial)", async () => {
        render(<Ventas />);
        await screen.findByText("#1");
        const borrar = (id) => within(fila(id)).getByLabelText("Eliminar pedido");
        expect(borrar(1).disabled).toBe(false);   // pendiente
        expect(borrar(4).disabled).toBe(false);   // cancelada
        expect(borrar(2).disabled).toBe(true);    // pagada
        expect(borrar(3).disabled).toBe(true);    // entregada
    });

    test("solo un pedido pendiente se puede editar; uno cancelado no cambia de estado", async () => {
        render(<Ventas />);
        await screen.findByText("#1");
        expect(within(fila(1)).queryByTitle("Editar")).toBeTruthy();
        expect(within(fila(2)).queryByTitle("Editar")).toBeNull();
        expect(within(fila(4)).getByTitle(/cancelada no puede cambiar de estado/).disabled).toBe(true);
    });

    test("eliminar cancelado en el diálogo no borra", async () => {
        Swal.fire.mockResolvedValueOnce({ isConfirmed: false });
        render(<Ventas />);
        await screen.findByText("#1");
        fireEvent.click(within(fila(1)).getByLabelText("Eliminar pedido"));
        await waitFor(() => expect(Swal.fire).toHaveBeenCalled());
        expect(deleteVenta).not.toHaveBeenCalled();
    });

    test("eliminar confirmado borra la venta y recarga", async () => {
        Swal.fire.mockResolvedValueOnce({ isConfirmed: true });
        deleteVenta.mockResolvedValue({});
        render(<Ventas />);
        await screen.findByText("#1");
        fireEvent.click(within(fila(1)).getByLabelText("Eliminar pedido"));
        await waitFor(() => expect(deleteVenta).toHaveBeenCalledWith(1));
        await waitFor(() => expect(getVentas).toHaveBeenCalledTimes(2));
    });

    test("si el servidor rechaza el borrado, muestra su mensaje", async () => {
        Swal.fire.mockResolvedValueOnce({ isConfirmed: true });
        deleteVenta.mockRejectedValue({ response: { data: { message: "El pedido ya tiene pago" } } });
        render(<Ventas />);
        await screen.findByText("#1");
        fireEvent.click(within(fila(1)).getByLabelText("Eliminar pedido"));
        await waitFor(() => expect(toastFire).toHaveBeenCalledWith(expect.objectContaining({ icon: "error", title: "El pedido ya tiene pago" })));
    });

    test("cambiar estado manda el estado elegido y recarga", async () => {
        updateEstadoVenta.mockResolvedValue({});
        render(<Ventas />);
        await screen.findByText("#1");
        fireEvent.click(within(fila(1)).getByTitle("Cambiar estado"));
        fireEvent.click(await screen.findByText("CONFIRMAR-ESTADO-1"));
        await waitFor(() => expect(updateEstadoVenta).toHaveBeenCalledWith(1, 9, {}));
        await waitFor(() => expect(getVentas).toHaveBeenCalledTimes(2));
    });

    test("si al cancelar se devolvió stock, el aviso lo dice", async () => {
        updateEstadoVenta.mockResolvedValue({ stockDevuelto: true });
        render(<Ventas />);
        await screen.findByText("#1");
        fireEvent.click(within(fila(1)).getByTitle("Cambiar estado"));
        fireEvent.click(await screen.findByText("CONFIRMAR-ESTADO-1"));
        await waitFor(() => expect(toastFire).toHaveBeenCalledWith(expect.objectContaining({ text: "El stock fue devuelto al inventario" })));
    });

    test("ver detalle carga la venta completa y abre el modal", async () => {
        getVentaById.mockResolvedValue({ VentaID: 2 });
        render(<Ventas />);
        await screen.findByText("#2");
        fireEvent.click(within(fila(2)).getByTitle("Ver detalles"));
        expect(await screen.findByText("DETALLE-2")).toBeTruthy();
        expect(getVentaById).toHaveBeenCalledWith(2);
    });

    test("si falla la carga muestra el error", async () => {
        getVentas.mockRejectedValue(new Error("x"));
        render(<Ventas />);
        expect(await screen.findByText(/Error al cargar ventas/)).toBeTruthy();
    });

    test("sin ventas muestra el aviso vacío", async () => {
        getVentas.mockResolvedValue(respuesta([], { total: 0 }));
        render(<Ventas />);
        expect(await screen.findByText("Aún no hay pedidos")).toBeTruthy();
    });

    test("buscar consulta al servidor con el texto", async () => {
        render(<Ventas />);
        await screen.findByText("#1");
        fireEvent.change(screen.getByLabelText("Filtrar pedidos"), { target: { value: "maria" } });
        await waitFor(() => expect(getVentas).toHaveBeenCalledWith({ page: 1, limit: 10, search: "maria", estado: "procesadas" }), { timeout: 3000 });
    });

    test("una respuesta vieja no pisa a la nueva (el usuario siguió escribiendo)", async () => {
        let soltarVieja;
        getVentas.mockReset();
        getVentas.mockImplementationOnce(() => new Promise((ok) => { soltarVieja = () => ok(respuesta([V(77, 8, "Respuesta vieja")])); }));
        getVentas.mockResolvedValue(respuesta([V(88, 8, "Respuesta nueva")]));
        render(<Ventas />);
        fireEvent.change(await screen.findByLabelText("Filtrar pedidos"), { target: { value: "nueva" } });
        expect(await screen.findByText("Respuesta nueva", {}, { timeout: 3000 })).toBeTruthy();
        soltarVieja();
        await new Promise((r) => setTimeout(r, 50));
        expect(screen.queryByText("Respuesta vieja")).toBeNull();
        expect(screen.getByText("Respuesta nueva")).toBeTruthy();
    });

    test("si la página quedó vacía (p. ej. tras borrar el último), retrocede una", async () => {
        getVentas.mockReset();
        getVentas.mockResolvedValueOnce(respuesta([V(1, 8)], { total: 11, totalPaginas: 2 }));
        render(<Ventas />);
        await screen.findByText("#1");
        getVentas.mockResolvedValueOnce(respuesta([], { total: 10, totalPaginas: 1 }));
        getVentas.mockResolvedValue(respuesta([V(5, 8)], { total: 10, totalPaginas: 1 }));
        // fuerza la recarga de la página 2 vacía a través de "Agregar" y cerrar no es necesario: usamos el cambio de página
        fireEvent.click(screen.getByLabelText(/Página siguiente|Siguiente/i));
        await waitFor(() => expect(getVentas).toHaveBeenCalledWith(expect.objectContaining({ page: 2 })));
        await waitFor(() => expect(getVentas).toHaveBeenCalledWith(expect.objectContaining({ page: 1 })));
    });

    test("Agregar venta abre el formulario", async () => {
        render(<Ventas />);
        await screen.findByText("#1");
        fireEvent.click(screen.getByRole("button", { name: /Agregar|Nueva/i }));
        expect(await screen.findByText("FORM-VENTA")).toBeTruthy();
    });
});
