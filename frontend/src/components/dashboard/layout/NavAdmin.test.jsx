// El administrador confirma su contraseña actual para cambiar su correo o su contraseña
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("axios", () => ({ default: { get: vi.fn(), put: vi.fn() } }));
vi.mock("../../notificaciones/CampanaNotificaciones", () => ({ default: () => null }));
vi.mock("./BotonMenu", () => ({ default: () => null }));
vi.mock("../../../Services/api-auth/auth", () => ({ cerrarSesion: vi.fn() }));
import axios from "axios";
import NavAdmin from "./NavAdmin";

const perfil = { DocumentoID: 1, Nombre: "Medi", Correo: "medi@x.com", Telefono: "3001112222", Direccion: "x" };
const abrir = async () => {
    render(<MemoryRouter><NavAdmin /></MemoryRouter>);
    fireEvent.click(document.querySelector(".nav-avatar-btn"));
    fireEvent.click(await screen.findByText(/Editar Información/));
};
const guardar = () => fireEvent.click(screen.getByText(/Guardar Cambios/));

beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem("token", `a.${btoa(JSON.stringify({ id: 1, rol: 1 }))}.c`);
    axios.get.mockResolvedValue({ data: perfil });
    axios.put.mockResolvedValue({ data: { datos: perfil } });
});
afterEach(() => localStorage.clear());

describe("NavAdmin: contraseña actual", () => {
    it("cambiar solo el nombre no la pide ni la envía", async () => {
        await abrir();
        fireEvent.change(screen.getByDisplayValue("Medi"), { target: { value: "Medi P" } });
        expect(screen.queryByText("Contraseña actual *")).toBeNull();
        guardar();
        await waitFor(() => expect(axios.put).toHaveBeenCalled());
        expect(axios.put.mock.calls[0][1]).not.toHaveProperty("ContraseñaActual");
    });

    it("cambiar el correo la exige y la envía", async () => {
        await abrir();
        fireEvent.change(screen.getByDisplayValue("medi@x.com"), { target: { value: "nuevo@x.com" } });
        guardar();
        expect(await screen.findByText(/Escribe tu contraseña actual/)).toBeTruthy();
        expect(axios.put).not.toHaveBeenCalled();
        fireEvent.change(screen.getByText("Contraseña actual *").parentElement.querySelector("input"), { target: { value: "Vieja12345" } });
        guardar();
        await waitFor(() => expect(axios.put).toHaveBeenCalled());
        expect(axios.put.mock.calls[0][1]).toMatchObject({ Correo: "nuevo@x.com", ContraseñaActual: "Vieja12345" });
    });
});
