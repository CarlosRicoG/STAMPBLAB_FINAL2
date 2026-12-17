import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

vi.mock("sweetalert2", () => ({ default: { fire: vi.fn() } }));
vi.mock("../Services/api-colores/colores.js", () => ({ getColores: vi.fn(), deleteColor: vi.fn() }));
vi.mock("./formularios_dash/ColoresForm.jsx", () => ({ default: () => <div>FORM-COLOR</div> }));

import Swal from "sweetalert2";
import { getColores, deleteColor } from "../Services/api-colores/colores.js";
import Colores from "./Colores";

const datos = [
    { ColorID: 1, Nombre: "Rojo" },
    { ColorID: 2, Nombre: "Azul marino" },
];

beforeEach(() => {
    vi.clearAllMocks();
    getColores.mockResolvedValue({ estado: true, datos });
});

describe("Colores (panel)", () => {
    test("lista los colores", async () => {
        render(<Colores />);
        expect(await screen.findByText("Rojo")).toBeTruthy();
        expect(screen.getByText("Azul marino")).toBeTruthy();
    });

    test("buscar filtra por nombre; sin coincidencias muestra 'Sin resultados'", async () => {
        render(<Colores />);
        await screen.findByText("Rojo");
        fireEvent.change(screen.getByLabelText("Buscar color"), { target: { value: "azul" } });
        expect(screen.queryByText("Rojo")).toBeNull();
        expect(screen.getByText("Azul marino")).toBeTruthy();
        fireEvent.change(screen.getByLabelText("Buscar color"), { target: { value: "zzz" } });
        expect(screen.getByText("Sin resultados")).toBeTruthy();
    });

    test("sin colores ofrece crear el primero", async () => {
        getColores.mockResolvedValue({ estado: true, datos: [] });
        render(<Colores />);
        expect(await screen.findByText("Aún no hay colores")).toBeTruthy();
        expect(screen.getByRole("button", { name: /Crear primer color/ })).toBeTruthy();
    });

    test("si la carga falla muestra el error", async () => {
        getColores.mockRejectedValue(new Error("sin red"));
        render(<Colores />);
        expect(await screen.findByText(/Error al cargar los colores: sin red/)).toBeTruthy();
    });

    test("eliminar cancelado no borra", async () => {
        Swal.fire.mockResolvedValueOnce({ isConfirmed: false });
        render(<Colores />);
        await screen.findByText("Rojo");
        fireEvent.click(screen.getByLabelText("Eliminar color Rojo"));
        await waitFor(() => expect(Swal.fire).toHaveBeenCalled());
        expect(deleteColor).not.toHaveBeenCalled();
    });

    test("eliminar confirmado borra por ID y recarga", async () => {
        Swal.fire.mockResolvedValue({ isConfirmed: true });
        deleteColor.mockResolvedValue({ estado: true });
        render(<Colores />);
        await screen.findByText("Rojo");
        fireEvent.click(screen.getByLabelText("Eliminar color Azul marino"));
        await waitFor(() => expect(deleteColor).toHaveBeenCalledWith(2));
        await waitFor(() => expect(getColores).toHaveBeenCalledTimes(2));
    });

    test("color en uso: explica el motivo y escapa el HTML del servidor", async () => {
        Swal.fire.mockResolvedValueOnce({ isConfirmed: true });
        deleteColor.mockRejectedValue({ response: { data: { mensaje: "<b>En uso</b> por 3 productos" } } });
        render(<Colores />);
        await screen.findByText("Rojo");
        fireEvent.click(screen.getByLabelText("Eliminar color Rojo"));
        await waitFor(() => expect(Swal.fire).toHaveBeenCalledTimes(2));
        const arg = Swal.fire.mock.calls[1][0];
        expect(arg.icon).toBe("error");
        expect(arg.html).not.toContain("<b>En uso");
        expect(arg.html).toContain("&lt;b&gt;En uso");
    });

    test("Editar abre el formulario", async () => {
        render(<Colores />);
        await screen.findByText("Rojo");
        fireEvent.click(screen.getByLabelText("Editar color Rojo"));
        expect(await screen.findByText("FORM-COLOR")).toBeTruthy();
    });
});
