import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const toastFire = vi.hoisted(() => vi.fn());
vi.mock("sweetalert2", () => ({ default: { fire: vi.fn(), mixin: vi.fn(() => ({ fire: toastFire })) } }));
vi.mock("../Services/api-usuarios/usuarios", () => ({ getUsuarios: vi.fn(), deleteUsuario: vi.fn() }));
vi.mock("./formularios_dash/UsuariosForm", () => ({ default: () => <div>FORM-USUARIO</div> }));

import Swal from "sweetalert2";
import { getUsuarios, deleteUsuario } from "../Services/api-usuarios/usuarios";
import Usuarios from "./Usuarios";

const U = (doc, nombre, rol = 2, extra = {}) => ({ DocumentoID: String(doc), Nombre: nombre, Correo: `${nombre.toLowerCase().replace(/\s/g, "")}@t.com`, Telefono: "300", Direccion: "x", RolID: rol, RolNombre: rol === 1 ? "Administrador" : "Cliente", ...extra });
const base = [U(1, "Admin Uno", 1), U(2, "Ana Cliente"), U(3, "Beto Cliente")];

// fetch: cotizaciones del usuario y ventas (lo que consulta handleEliminar antes de borrar)
const respuestas = ({ cotizaciones = [], ventas = [] } = {}) => vi.fn(async (url) => ({
    json: async () => (String(url).includes("/api/cotizaciones/usuario/") ? cotizaciones : { datos: ventas }),
}));

beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem("usuario", JSON.stringify({ DocumentoID: "1" }));
    getUsuarios.mockResolvedValue({ datos: base });
    vi.stubGlobal("fetch", respuestas());
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("Usuarios (panel)", () => {
    test("lista usuarios con su rol", async () => {
        render(<Usuarios />);
        expect(await screen.findByText("Ana Cliente")).toBeTruthy();
        expect(screen.getByText("Administrador")).toBeTruthy();
        expect(getUsuarios).toHaveBeenCalledWith({ page: 1, limit: 1000 });
    });

    test("buscar filtra por nombre, correo o documento", async () => {
        render(<Usuarios />);
        await screen.findByText("Ana Cliente");
        fireEvent.change(screen.getByLabelText("Buscar usuario"), { target: { value: "beto" } });
        expect(screen.queryByText("Ana Cliente")).toBeNull();
        expect(screen.getByText("Beto Cliente")).toBeTruthy();
        fireEvent.change(screen.getByLabelText("Buscar usuario"), { target: { value: "2" } });
        expect(screen.getByText("Ana Cliente")).toBeTruthy();
    });

    test("un administrador y uno mismo NO tienen botón de eliminar", async () => {
        render(<Usuarios />);
        await screen.findByText("Ana Cliente");
        expect(screen.queryByLabelText("Eliminar a Admin Uno")).toBeNull();
        expect(screen.getByLabelText("Eliminar a Ana Cliente")).toBeTruthy();
    });

    test("un cliente que sea quien inició sesión tampoco puede borrarse a sí mismo", async () => {
        localStorage.setItem("usuario", JSON.stringify({ DocumentoID: "2" }));
        render(<Usuarios />);
        await screen.findByText("Ana Cliente");
        expect(screen.queryByLabelText("Eliminar a Ana Cliente")).toBeNull();
        expect(screen.getByLabelText("Eliminar a Beto Cliente")).toBeTruthy();
    });

    test("si falla la carga muestra el error", async () => {
        getUsuarios.mockRejectedValue(new Error("x"));
        render(<Usuarios />);
        expect(await screen.findByText(/Error de conexión al servidor/)).toBeTruthy();
    });

    test("con cotizaciones activas NO se puede eliminar", async () => {
        vi.stubGlobal("fetch", respuestas({ cotizaciones: [{ EstadoID: 1 }] }));
        render(<Usuarios />);
        await screen.findByText("Ana Cliente");
        fireEvent.click(screen.getByLabelText("Eliminar a Ana Cliente"));
        await waitFor(() => expect(Swal.fire).toHaveBeenCalledWith(expect.objectContaining({ title: "No se puede eliminar" })));
        expect(deleteUsuario).not.toHaveBeenCalled();
    });

    test("con ventas sin terminar NO se puede eliminar", async () => {
        vi.stubGlobal("fetch", respuestas({ ventas: [{ DocumentoID: "2", EstadoID: 8 }] }));
        render(<Usuarios />);
        await screen.findByText("Ana Cliente");
        fireEvent.click(screen.getByLabelText("Eliminar a Ana Cliente"));
        await waitFor(() => expect(Swal.fire).toHaveBeenCalledWith(expect.objectContaining({ title: "No se puede eliminar" })));
        expect(deleteUsuario).not.toHaveBeenCalled();
    });

    test("ventas entregadas o canceladas y cotizaciones cerradas no bloquean: pide confirmación", async () => {
        vi.stubGlobal("fetch", respuestas({ cotizaciones: [{ EstadoID: 5 }], ventas: [{ DocumentoID: "2", EstadoID: 11 }, { DocumentoID: "2", EstadoID: 12 }] }));
        Swal.fire.mockResolvedValueOnce({ isConfirmed: false });
        render(<Usuarios />);
        await screen.findByText("Ana Cliente");
        fireEvent.click(screen.getByLabelText("Eliminar a Ana Cliente"));
        await waitFor(() => expect(Swal.fire).toHaveBeenCalledWith(expect.objectContaining({ title: "¿Está seguro?" })));
        expect(deleteUsuario).not.toHaveBeenCalled();
    });

    test("confirmado: elimina por documento y recarga", async () => {
        Swal.fire.mockResolvedValueOnce({ isConfirmed: true });
        deleteUsuario.mockResolvedValue({ estado: true });
        render(<Usuarios />);
        await screen.findByText("Ana Cliente");
        fireEvent.click(screen.getByLabelText("Eliminar a Ana Cliente"));
        await waitFor(() => expect(deleteUsuario).toHaveBeenCalledWith("2"));
        await waitFor(() => expect(getUsuarios).toHaveBeenCalledTimes(2));
    });

    test("si el servidor rechaza el borrado muestra su mensaje", async () => {
        Swal.fire.mockResolvedValueOnce({ isConfirmed: true });
        deleteUsuario.mockRejectedValue({ response: { data: { mensaje: "No se puede borrar al usuario" } } });
        render(<Usuarios />);
        await screen.findByText("Ana Cliente");
        fireEvent.click(screen.getByLabelText("Eliminar a Ana Cliente"));
        await waitFor(() => expect(Swal.fire).toHaveBeenLastCalledWith(expect.objectContaining({ icon: "error", text: "No se puede borrar al usuario" })));
    });

    test("pagina de 10 en 10 en el navegador", async () => {
        getUsuarios.mockResolvedValue({ datos: Array.from({ length: 12 }, (_, i) => U(100 + i, `Persona ${String(i).padStart(2, "0")}`)) });
        render(<Usuarios />);
        await screen.findByText("Persona 00");
        expect(screen.queryByText("Persona 11")).toBeNull();
        fireEvent.click(screen.getByLabelText("Página siguiente"));
        expect(await screen.findByText("Persona 11")).toBeTruthy();
        expect(screen.queryByText("Persona 00")).toBeNull();
    });

    test("Editar abre el formulario", async () => {
        render(<Usuarios />);
        await screen.findByText("Ana Cliente");
        fireEvent.click(screen.getByLabelText("Editar a Ana Cliente"));
        expect(await screen.findByText("FORM-USUARIO")).toBeTruthy();
    });
});
