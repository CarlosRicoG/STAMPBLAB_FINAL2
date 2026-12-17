import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

vi.mock("sweetalert2", () => ({ default: { fire: vi.fn() } }));
vi.mock("../Services/api-insumos/insumos", () => ({
    getInsumos: vi.fn(), createInsumo: vi.fn(), updateInsumo: vi.fn(), deleteInsumo: vi.fn(), cambiarEstadoInsumo: vi.fn(),
}));
vi.mock("./formularios_dash/InsumoForm", () => ({ default: () => <div>FORM-INSUMO</div> }));

import Swal from "sweetalert2";
import { getInsumos, deleteInsumo, cambiarEstadoInsumo } from "../Services/api-insumos/insumos";
import Insumos from "./Insumos";

const lista = [
    { InsumoID: 1, Nombre: "Algodón", Tipo: "Tela", Stock: 40, Estado: true },
    { InsumoID: 2, Nombre: "Tinta negra", Tipo: "Tinta", Stock: 5, Estado: false },
];

beforeEach(() => {
    vi.clearAllMocks();
    getInsumos.mockResolvedValue(lista);
});

describe("Insumos (panel)", () => {
    test("muestra los insumos con tipo, stock y estado", async () => {
        render(<Insumos />);
        expect(await screen.findByText("Algodón")).toBeTruthy();
        expect(screen.getByText("Tinta negra")).toBeTruthy();
        expect(screen.getByText("Activo")).toBeTruthy();
        expect(screen.getByText("Inactivo")).toBeTruthy();
    });

    test("la búsqueda filtra por nombre sin importar mayúsculas", async () => {
        render(<Insumos />);
        await screen.findByText("Algodón");
        fireEvent.change(screen.getByLabelText("Buscar insumo"), { target: { value: "TINTA" } });
        expect(screen.queryByText("Algodón")).toBeNull();
        expect(screen.getByText("Tinta negra")).toBeTruthy();
    });

    test("si la carga falla, avisa y ofrece reintentar", async () => {
        getInsumos.mockRejectedValueOnce(new Error("sin red"));
        render(<Insumos />);
        expect(await screen.findByText(/Error al cargar los insumos/)).toBeTruthy();
        getInsumos.mockResolvedValue(lista);
        fireEvent.click(screen.getByRole("button", { name: /reintentar/i }));
        expect(await screen.findByText("Algodón")).toBeTruthy();
    });

    test("eliminar pide confirmación: si se cancela NO borra", async () => {
        Swal.fire.mockResolvedValueOnce({ isConfirmed: false });
        render(<Insumos />);
        await screen.findByText("Algodón");
        fireEvent.click(screen.getAllByTitle("Eliminar")[0]);
        await waitFor(() => expect(Swal.fire).toHaveBeenCalled());
        expect(deleteInsumo).not.toHaveBeenCalled();
    });

    test("eliminar confirmado llama al servicio con el id y recarga", async () => {
        Swal.fire.mockResolvedValue({ isConfirmed: true });
        deleteInsumo.mockResolvedValue({});
        render(<Insumos />);
        await screen.findByText("Algodón");
        fireEvent.click(screen.getAllByTitle("Eliminar")[1]);
        await waitFor(() => expect(deleteInsumo).toHaveBeenCalledWith(2));
        await waitFor(() => expect(getInsumos).toHaveBeenCalledTimes(2));
    });

    test("cambiar estado manda el estado contrario", async () => {
        Swal.fire.mockResolvedValue({ isConfirmed: true });
        cambiarEstadoInsumo.mockResolvedValue({});
        render(<Insumos />);
        await screen.findByText("Algodón");
        fireEvent.click(screen.getAllByTitle("Cambiar estado")[0]); // Algodón activo -> false
        await waitFor(() => expect(cambiarEstadoInsumo).toHaveBeenCalledWith(1, false));
    });

    test("si el borrado falla (p. ej. insumo en uso) muestra el motivo del servidor", async () => {
        Swal.fire.mockResolvedValueOnce({ isConfirmed: true });
        deleteInsumo.mockRejectedValue({ response: { data: { mensaje: "El insumo está en uso" } } });
        render(<Insumos />);
        await screen.findByText("Algodón");
        fireEvent.click(screen.getAllByTitle("Eliminar")[0]);
        await waitFor(() => expect(Swal.fire).toHaveBeenLastCalledWith(expect.objectContaining({ icon: "error", text: "El insumo está en uso" })));
    });

    test("Agregar insumo abre el formulario", async () => {
        render(<Insumos />);
        await screen.findByText("Algodón");
        fireEvent.click(screen.getByRole("button", { name: /Agregar Insumo/ }));
        expect(await screen.findByText("FORM-INSUMO")).toBeTruthy();
    });
});
