import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

vi.mock("sweetalert2", () => ({ default: { fire: vi.fn() } }));
vi.mock("../Services/api-proveedores/proveedores.js", () => ({
    getProveedores: vi.fn(), createProveedor: vi.fn(), updateProveedor: vi.fn(), deleteProveedor: vi.fn(), cambiarEstadoProveedor: vi.fn(),
}));
vi.mock("./formularios_dash/ProveedoresForm", () => ({ default: () => <div>FORM-PROVEEDOR</div> }));

import Swal from "sweetalert2";
import { getProveedores, deleteProveedor, cambiarEstadoProveedor } from "../Services/api-proveedores/proveedores.js";
import Proveedores from "./Proveedores";

const lista = [
    { Nit: "900111", Nombre: "Telas del Sur", Correo: "sur@t.com", Telefono: "3001112222", Direccion: "Calle 1", Estado: true },
    { Nit: "900222", Nombre: "Tintas Norte", Correo: "norte@t.com", Telefono: "3003334444", Direccion: "Calle 2", Estado: false },
];

beforeEach(() => {
    vi.clearAllMocks();
    getProveedores.mockResolvedValue(lista);
});

describe("Proveedores (panel)", () => {
    test("lista los proveedores con NIT, contacto y estado", async () => {
        render(<Proveedores />);
        expect(await screen.findByText("Telas del Sur")).toBeTruthy();
        expect(screen.getByText("900222")).toBeTruthy();
        expect(screen.getByText("norte@t.com")).toBeTruthy();
        expect(screen.getByText("Activo")).toBeTruthy();
        expect(screen.getByText("Inactivo")).toBeTruthy();
    });

    test("filtra por nombre", async () => {
        render(<Proveedores />);
        await screen.findByText("Telas del Sur");
        fireEvent.change(screen.getByLabelText("Buscar por nombre"), { target: { value: "norte" } });
        expect(screen.queryByText("Telas del Sur")).toBeNull();
        expect(screen.getByText("Tintas Norte")).toBeTruthy();
    });

    test("filtra por estado (activo / inactivo)", async () => {
        render(<Proveedores />);
        await screen.findByText("Telas del Sur");
        fireEvent.change(screen.getByLabelText("Filtrar por estado"), { target: { value: "inactivo" } });
        expect(screen.queryByText("Telas del Sur")).toBeNull();
        expect(screen.getByText("Tintas Norte")).toBeTruthy();
    });

    test("si no hay conexión muestra el aviso de error", async () => {
        getProveedores.mockRejectedValue(new Error("sin red"));
        render(<Proveedores />);
        expect(await screen.findByText(/Error de conexión al cargar proveedores/)).toBeTruthy();
    });

    test("eliminar cancelado no borra", async () => {
        Swal.fire.mockResolvedValueOnce({ isConfirmed: false });
        render(<Proveedores />);
        await screen.findByText("Telas del Sur");
        fireEvent.click(screen.getAllByTitle("Eliminar")[0]);
        await waitFor(() => expect(Swal.fire).toHaveBeenCalled());
        expect(deleteProveedor).not.toHaveBeenCalled();
    });

    test("eliminar confirmado usa el NIT y recarga", async () => {
        Swal.fire.mockResolvedValue({ isConfirmed: true });
        deleteProveedor.mockResolvedValue({ accion: "eliminado" });
        render(<Proveedores />);
        await screen.findByText("Telas del Sur");
        fireEvent.click(screen.getAllByTitle("Eliminar")[1]);
        await waitFor(() => expect(deleteProveedor).toHaveBeenCalledWith("900222"));
        await waitFor(() => expect(getProveedores).toHaveBeenCalledTimes(2));
    });

    test("si el proveedor tiene compras se desactiva y se explica (no se pierde el historial)", async () => {
        Swal.fire.mockResolvedValue({ isConfirmed: true });
        deleteProveedor.mockResolvedValue({ accion: "desactivado", mensaje: "Tiene compras asociadas" });
        render(<Proveedores />);
        await screen.findByText("Telas del Sur");
        fireEvent.click(screen.getAllByTitle("Eliminar")[0]);
        await waitFor(() => expect(Swal.fire).toHaveBeenLastCalledWith(expect.objectContaining({ icon: "info", title: "Proveedor Desactivado" })));
    });

    test("el mensaje del servidor se escapa antes de ir al HTML de la alerta", async () => {
        Swal.fire.mockResolvedValue({ isConfirmed: true });
        deleteProveedor.mockResolvedValue({ accion: "desactivado", mensaje: "<img src=x onerror=alert(1)>" });
        render(<Proveedores />);
        await screen.findByText("Telas del Sur");
        fireEvent.click(screen.getAllByTitle("Eliminar")[0]);
        await waitFor(() => expect(Swal.fire).toHaveBeenCalledTimes(2));
        const html = Swal.fire.mock.calls[1][0].html;
        expect(html).not.toContain("<img");
        expect(html).toContain("&lt;img");
    });

    test("cambiar estado manda el estado contrario al NIT", async () => {
        Swal.fire.mockResolvedValue({ isConfirmed: true });
        cambiarEstadoProveedor.mockResolvedValue({});
        render(<Proveedores />);
        await screen.findByText("Telas del Sur");
        fireEvent.click(screen.getAllByTitle("Cambiar estado")[0]);
        await waitFor(() => expect(cambiarEstadoProveedor).toHaveBeenCalledWith("900111", false));
    });
});
