import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

vi.mock("sweetalert2", () => ({ default: { fire: vi.fn() } }));
vi.mock("../Services/api-tallas/tallas.js", () => ({ getTallas: vi.fn(), deleteTalla: vi.fn() }));
vi.mock("./formularios_dash/TallasForm.jsx", () => ({ default: () => <div>FORM-TALLA</div> }));

import Swal from "sweetalert2";
import { getTallas, deleteTalla } from "../Services/api-tallas/tallas.js";
import Tallas from "./Tallas";

const datos = [
    { TallaID: 1, Nombre: "S", Precio: 0 },
    { TallaID: 2, Nombre: "XL", Precio: 3000 },
    { TallaID: 3, Nombre: "Única", Precio: null },
];

beforeEach(() => {
    vi.clearAllMocks();
    getTallas.mockResolvedValue({ estado: true, datos });
});

describe("Tallas (panel)", () => {
    test("lista las tallas y distingue 'Sin precio' de un precio", async () => {
        render(<Tallas />);
        expect(await screen.findByText("XL")).toBeTruthy();
        expect(screen.getByText("$ 3000")).toBeTruthy();
        expect(screen.getByText("Sin precio")).toBeTruthy();
    });

    test("buscar filtra por nombre y 'Limpiar búsqueda' la quita", async () => {
        render(<Tallas />);
        await screen.findByText("XL");
        fireEvent.change(screen.getByLabelText("Buscar talla"), { target: { value: "xl" } });
        expect(screen.queryByText("Única")).toBeNull();
        expect(screen.getByText("XL")).toBeTruthy();
        fireEvent.click(screen.getByLabelText("Limpiar búsqueda"));
        expect(screen.getByText("Única")).toBeTruthy();
    });

    test("sin coincidencias muestra 'Sin resultados'", async () => {
        render(<Tallas />);
        await screen.findByText("XL");
        fireEvent.change(screen.getByLabelText("Buscar talla"), { target: { value: "zzz" } });
        expect(screen.getByText("Sin resultados")).toBeTruthy();
    });

    test("sin tallas registradas ofrece crear la primera", async () => {
        getTallas.mockResolvedValue({ estado: true, datos: [] });
        render(<Tallas />);
        expect(await screen.findByText("Aún no hay tallas")).toBeTruthy();
        expect(screen.getByRole("button", { name: /Crear primera talla/ })).toBeTruthy();
    });

    test("si la carga falla muestra el error", async () => {
        getTallas.mockRejectedValue(new Error("sin red"));
        render(<Tallas />);
        expect(await screen.findByText(/Error al cargar las tallas: sin red/)).toBeTruthy();
    });

    test("eliminar cancelado no borra", async () => {
        Swal.fire.mockResolvedValueOnce({ isConfirmed: false });
        render(<Tallas />);
        await screen.findByText("XL");
        fireEvent.click(screen.getByLabelText("Eliminar talla XL"));
        await waitFor(() => expect(Swal.fire).toHaveBeenCalled());
        expect(deleteTalla).not.toHaveBeenCalled();
    });

    test("eliminar confirmado borra por ID y recarga", async () => {
        Swal.fire.mockResolvedValue({ isConfirmed: true });
        deleteTalla.mockResolvedValue({ estado: true });
        render(<Tallas />);
        await screen.findByText("XL");
        fireEvent.click(screen.getByLabelText("Eliminar talla XL"));
        await waitFor(() => expect(deleteTalla).toHaveBeenCalledWith(2));
        await waitFor(() => expect(getTallas).toHaveBeenCalledTimes(2));
    });

    test("si no se puede borrar (talla en uso) muestra el motivo del servidor", async () => {
        Swal.fire.mockResolvedValueOnce({ isConfirmed: true });
        deleteTalla.mockRejectedValue({ response: { data: { mensaje: "La talla está en uso" } } });
        render(<Tallas />);
        await screen.findByText("XL");
        fireEvent.click(screen.getByLabelText("Eliminar talla S"));
        await waitFor(() => expect(Swal.fire).toHaveBeenLastCalledWith(expect.objectContaining({ icon: "error", text: "La talla está en uso" })));
    });

    test("Editar abre el formulario", async () => {
        render(<Tallas />);
        await screen.findByText("XL");
        fireEvent.click(screen.getByLabelText("Editar talla XL"));
        expect(await screen.findByText("FORM-TALLA")).toBeTruthy();
    });
});
