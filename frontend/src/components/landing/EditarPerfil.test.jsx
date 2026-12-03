import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("./NavBarLanding", () => ({ default: () => null }));
vi.mock("./footer", () => ({ default: () => null }));
vi.mock("../../hooks/usePlus", () => ({ default: () => {} }));
vi.mock("../../Services/api-usuarios/usuarios", () => ({ getUsuarioById: vi.fn(), updateUsuario: vi.fn() }));
vi.mock("../../Services/api-auth/auth", () => ({ cerrarSesion: vi.fn() }));
vi.mock("sweetalert2", () => ({ default: { fire: vi.fn() } }));

import EditarPerfil from "./EditarPerfil";
import { getUsuarioById, updateUsuario } from "../../Services/api-usuarios/usuarios";
import Swal from "sweetalert2";

const USUARIO = { DocumentoID: "123456", Nombre: "Ana Pérez", Correo: "ana@correo.com", Telefono: "3001112222", Direccion: "Calle 1 # 2-3" };

const montar = async () => {
    render(<MemoryRouter><EditarPerfil /></MemoryRouter>);
    await screen.findByLabelText(/nueva contraseña/i, {}, { timeout: 5000 });
};
const escribir = (etiqueta, valor) => fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
const guardar = () => fireEvent.click(screen.getByRole("button", { name: /guardar/i }));

beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem("token", "t");
    localStorage.setItem("usuario", JSON.stringify({ DocumentoID: "123456" }));
    Swal.fire.mockResolvedValue({});
    getUsuarioById.mockResolvedValue(USUARIO);
    updateUsuario.mockResolvedValue({ estado: true });
});

describe("Editar perfil: contraseña actual", () => {
    it("al cambiar solo nombre, teléfono o dirección NO pide la contraseña actual ni la envía", async () => {
        await montar();
        expect(screen.queryByLabelText(/contraseña actual/i)).toBeNull();
        escribir(/nombre/i, "Ana María Pérez");
        guardar();
        await waitFor(() => expect(updateUsuario).toHaveBeenCalledTimes(1), { timeout: 4000 });
        const enviado = updateUsuario.mock.calls[0][1];
        expect(enviado.Nombre).toBe("Ana María Pérez");
        expect(enviado).not.toHaveProperty("ContraseñaActual");
        expect(enviado).not.toHaveProperty("Contraseña");
    });

    it("al escribir una contraseña nueva aparece el campo y no deja guardar sin la actual", async () => {
        await montar();
        escribir(/nueva contraseña/i, "Nueva12345*");
        expect(screen.getByLabelText(/contraseña actual/i)).toBeTruthy();
        guardar();
        await waitFor(() => expect(Swal.fire).toHaveBeenCalled(), { timeout: 4000 });
        expect(updateUsuario).not.toHaveBeenCalled();
    });

    it("con la actual escrita envía Contraseña y ContraseñaActual", async () => {
        await montar();
        escribir(/nueva contraseña/i, "Nueva12345*");
        escribir(/contraseña actual/i, "Vieja12345*");
        guardar();
        await waitFor(() => expect(updateUsuario).toHaveBeenCalledTimes(1), { timeout: 4000 });
        const enviado = updateUsuario.mock.calls[0][1];
        expect(enviado.Contraseña).toBe("Nueva12345*");
        expect(enviado.ContraseñaActual).toBe("Vieja12345*");
    });

    it("al cambiar el correo también la pide", async () => {
        await montar();
        escribir(/correo/i, "otro@correo.com");
        expect(screen.getByLabelText(/contraseña actual/i)).toBeTruthy();
        escribir(/contraseña actual/i, "Vieja12345*");
        guardar();
        await waitFor(() => expect(updateUsuario).toHaveBeenCalledTimes(1), { timeout: 4000 });
        expect(updateUsuario.mock.calls[0][1].ContraseñaActual).toBe("Vieja12345*");
    });

    it("si deja el correo como estaba, vuelve a no pedirla", async () => {
        await montar();
        escribir(/correo/i, "otro@correo.com");
        escribir(/correo/i, "ana@correo.com");
        expect(screen.queryByLabelText(/contraseña actual/i)).toBeNull();
    });
});
