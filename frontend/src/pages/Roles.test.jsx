import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const toastFire = vi.hoisted(() => vi.fn());
vi.mock("sweetalert2", () => ({ default: { fire: vi.fn(), mixin: vi.fn(() => ({ fire: toastFire })), stopTimer: vi.fn(), resumeTimer: vi.fn() } }));
vi.mock("../Services/api-roles/roles", () => ({ getRoles: vi.fn(), createRol: vi.fn(), updateRol: vi.fn(), deleteRol: vi.fn() }));
vi.mock("./formularios_dash/RolesForm", () => ({ default: () => <div>FORM-ROL</div> }));

import Swal from "sweetalert2";
import { getRoles, updateRol, deleteRol } from "../Services/api-roles/roles";
import Roles from "./Roles";

const roles = () => [
    { RolID: 1, Nombre: "Administrador", Estado: true },
    { RolID: 2, Nombre: "Cliente", Estado: true },
    { RolID: 3, Nombre: "Diseñador", Estado: true },
];

beforeEach(() => {
    vi.clearAllMocks();
    getRoles.mockResolvedValue(roles());
});

describe("Roles (panel)", () => {
    test("lista los roles", async () => {
        render(<Roles />);
        expect(await screen.findByText("Diseñador")).toBeTruthy();
        expect(screen.getByText("Administrador")).toBeTruthy();
    });

    test("si la respuesta no es una lista o falla la red, muestra error", async () => {
        getRoles.mockRejectedValue(new Error("x"));
        render(<Roles />);
        expect(await screen.findByText(/Error de conexión al servidor/)).toBeTruthy();
    });

    test("Administrador y Cliente son roles del sistema: su botón de eliminar está bloqueado", async () => {
        render(<Roles />);
        await screen.findByText("Diseñador");
        expect(screen.getByLabelText(/El rol Administrador es del sistema/).disabled).toBe(true);
        expect(screen.getByLabelText(/El rol Cliente es del sistema/).disabled).toBe(true);
        expect(screen.getByLabelText("Eliminar rol Diseñador").disabled).toBe(false);
    });

    test("eliminar cancelado no borra", async () => {
        Swal.fire.mockResolvedValueOnce({ isConfirmed: false });
        render(<Roles />);
        await screen.findByText("Diseñador");
        fireEvent.click(screen.getByLabelText("Eliminar rol Diseñador"));
        await waitFor(() => expect(Swal.fire).toHaveBeenCalled());
        expect(deleteRol).not.toHaveBeenCalled();
    });

    test("eliminar confirmado quita el rol de la tabla", async () => {
        Swal.fire.mockResolvedValueOnce({ isConfirmed: true });
        deleteRol.mockResolvedValue({ estado: true });
        render(<Roles />);
        await screen.findByText("Diseñador");
        fireEvent.click(screen.getByLabelText("Eliminar rol Diseñador"));
        await waitFor(() => expect(deleteRol).toHaveBeenCalledWith(3));
        await waitFor(() => expect(screen.queryByText("Diseñador")).toBeNull());
    });

    test("un rol en uso por usuarios se explica como 'Rol en uso' y no se quita de la tabla", async () => {
        Swal.fire.mockResolvedValueOnce({ isConfirmed: true });
        deleteRol.mockRejectedValue(new Error("Hay usuarios con este rol"));
        render(<Roles />);
        await screen.findByText("Diseñador");
        fireEvent.click(screen.getByLabelText("Eliminar rol Diseñador"));
        await waitFor(() => expect(Swal.fire).toHaveBeenLastCalledWith(expect.objectContaining({ icon: "info", title: "Rol en uso" })));
        expect(screen.getByText("Diseñador")).toBeTruthy();
    });

    test("si el servidor dice que el rol es protegido, avisa como 'Rol Protegido'", async () => {
        Swal.fire.mockResolvedValueOnce({ isConfirmed: true });
        deleteRol.mockRejectedValue(new Error("Rol protegido: no se puede eliminar"));
        render(<Roles />);
        await screen.findByText("Diseñador");
        fireEvent.click(screen.getByLabelText("Eliminar rol Diseñador"));
        await waitFor(() => expect(Swal.fire).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Rol Protegido" })));
    });

    test("el nombre del rol se escapa en la confirmación (no entra HTML)", async () => {
        getRoles.mockResolvedValue([{ RolID: 9, Nombre: "<img src=x onerror=alert(1)>", Estado: true }]);
        Swal.fire.mockResolvedValueOnce({ isConfirmed: false });
        render(<Roles />);
        await waitFor(() => expect(screen.getByLabelText(/Eliminar rol/)).toBeTruthy());
        fireEvent.click(screen.getByLabelText(/Eliminar rol/));
        await waitFor(() => expect(Swal.fire).toHaveBeenCalled());
        const html = Swal.fire.mock.calls[0][0].html;
        expect(html).not.toContain("<img");
        expect(html).toContain("&lt;img");
    });

    test("cambiar estado manda el contrario y actualiza la fila", async () => {
        Swal.fire.mockResolvedValueOnce({ isConfirmed: true });
        updateRol.mockResolvedValue({ estado: true });
        render(<Roles />);
        await screen.findByText("Diseñador");
        fireEvent.click(screen.getByLabelText("Cambiar estado del rol Diseñador"));
        await waitFor(() => expect(updateRol).toHaveBeenCalledWith(3, expect.objectContaining({ Estado: false })));
        await waitFor(() => expect(screen.getByText("Inactivo")).toBeTruthy());
    });

    test("Editar abre el formulario", async () => {
        render(<Roles />);
        await screen.findByText("Diseñador");
        fireEvent.click(screen.getByLabelText("Editar rol Diseñador"));
        expect(await screen.findByText("FORM-ROL")).toBeTruthy();
    });
});
