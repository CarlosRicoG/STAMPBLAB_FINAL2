import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const toastFire = vi.hoisted(() => vi.fn());
vi.mock("sweetalert2", () => ({ default: { fire: vi.fn(), mixin: vi.fn(() => ({ fire: toastFire })), stopTimer: vi.fn(), resumeTimer: vi.fn() } }));
vi.mock("../Services/api-usuarios/usuarios", () => ({ getUsuarios: vi.fn(), deleteUsuario: vi.fn() }));
vi.mock("./formularios_dash/ClientesForm", () => ({ default: () => <div>FORM-CLIENTE</div> }));

import Swal from "sweetalert2";
import { getUsuarios, deleteUsuario } from "../Services/api-usuarios/usuarios";
import Clientes from "./Clientes";

const C = (doc, nombre) => ({ DocumentoID: String(doc), Nombre: nombre, Correo: `${doc}@t.com`, Telefono: "300", Direccion: "Cra 1", RolID: 2 });
const pagina = (datos, extra = {}) => ({ datos, total: datos.length, pagina: 1, totalPaginas: 1, limit: 10, ...extra });

const respuestas = ({ cotizaciones = [], ventas = [] } = {}) => vi.fn(async (url) => ({
    json: async () => (String(url).includes("/api/cotizaciones/usuario/") ? cotizaciones : { datos: ventas }),
}));

beforeEach(() => {
    vi.clearAllMocks();
    getUsuarios.mockResolvedValue(pagina([C(10, "Laura Gómez"), C(20, "Pedro Ruiz")]));
    vi.stubGlobal("fetch", respuestas());
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("Clientes (panel)", () => {
    test("carga solo clientes (rol 2) con paginación del servidor", async () => {
        render(<Clientes />);
        expect(await screen.findByText("Laura Gómez")).toBeTruthy();
        expect(getUsuarios).toHaveBeenCalledWith({ page: 1, limit: 10, search: "", rolID: 2 });
    });

    test("buscar consulta al servidor con el texto (después de una pausa)", async () => {
        render(<Clientes />);
        await screen.findByText("Laura Gómez");
        getUsuarios.mockClear();
        fireEvent.change(screen.getByLabelText("Buscar cliente"), { target: { value: "pedro" } });
        await waitFor(() => expect(getUsuarios).toHaveBeenCalledWith({ page: 1, limit: 10, search: "pedro", rolID: 2 }), { timeout: 3000 });
    });

    test("al abrir carga UNA sola vez; buscar y borrar el texto vuelve a cargar todo", async () => {
        render(<Clientes />);
        await screen.findByText("Laura Gómez");
        await new Promise((r) => setTimeout(r, 500)); // más que la pausa de búsqueda (350 ms)
        expect(getUsuarios).toHaveBeenCalledTimes(1);
        const caja = screen.getByRole("textbox");
        fireEvent.change(caja, { target: { value: "lau" } });
        await waitFor(() => expect(getUsuarios).toHaveBeenCalledTimes(2));
        fireEvent.change(caja, { target: { value: "" } });
        await waitFor(() => expect(getUsuarios).toHaveBeenCalledTimes(3));
    });

    test("una respuesta vieja que llega tarde no reemplaza a la más reciente", async () => {
        const buena = await getUsuarios();
        getUsuarios.mockClear();
        let soltarVieja;
        getUsuarios.mockImplementationOnce(() => new Promise((ok) => { soltarVieja = ok; })); // carga inicial, lenta
        getUsuarios.mockResolvedValue(buena);
        render(<Clientes />);
        fireEvent.change(screen.getByRole("textbox"), { target: { value: "lau" } });
        await screen.findByText("Laura Gómez");
        soltarVieja({ datos: [], total: 0, totalPaginas: 1 });
        await new Promise((r) => setTimeout(r, 50));
        expect(screen.getByText("Laura Gómez")).toBeTruthy();
    });

    test("Escape cierra el detalle del cliente", async () => {
        render(<Clientes />);
        await screen.findByText("Laura Gómez");
        const antes = document.body.textContent;
        fireEvent.click(screen.getAllByTitle(/ver/i)[0]);
        await waitFor(() => expect(document.body.textContent).not.toBe(antes));
        fireEvent.keyDown(document, { key: "Escape" });
        await waitFor(() => expect(document.body.textContent).toBe(antes));
    });

    test("sin clientes muestra el aviso vacío", async () => {
        getUsuarios.mockResolvedValue(pagina([]));
        render(<Clientes />);
        expect(await screen.findByText(/No hay clientes registrados/)).toBeTruthy();
    });

    test("si falla la carga muestra el error", async () => {
        getUsuarios.mockRejectedValue(new Error("x"));
        render(<Clientes />);
        expect(await screen.findByText(/Error de conexión al servidor/)).toBeTruthy();
    });

    test("con cotizaciones activas NO se puede eliminar", async () => {
        vi.stubGlobal("fetch", respuestas({ cotizaciones: [{ EstadoID: 2 }, { estado: { EstadoID: 1 } }] }));
        render(<Clientes />);
        await screen.findByText("Laura Gómez");
        fireEvent.click(screen.getAllByTitle("Eliminar")[0]);
        await waitFor(() => expect(Swal.fire).toHaveBeenCalledWith(expect.objectContaining({ title: "No se puede eliminar" })));
        expect(deleteUsuario).not.toHaveBeenCalled();
    });

    test("con ventas sin terminar NO se puede eliminar", async () => {
        vi.stubGlobal("fetch", respuestas({ ventas: [{ DocumentoID: "10", EstadoID: 9 }] }));
        render(<Clientes />);
        await screen.findByText("Laura Gómez");
        fireEvent.click(screen.getAllByTitle("Eliminar")[0]);
        await waitFor(() => expect(Swal.fire).toHaveBeenCalledWith(expect.objectContaining({ title: "No se puede eliminar" })));
        expect(deleteUsuario).not.toHaveBeenCalled();
    });

    test("las ventas de OTRO cliente no bloquean", async () => {
        vi.stubGlobal("fetch", respuestas({ ventas: [{ DocumentoID: "20", EstadoID: 8 }] }));
        Swal.fire.mockResolvedValueOnce({ isConfirmed: false });
        render(<Clientes />);
        await screen.findByText("Laura Gómez");
        fireEvent.click(screen.getAllByTitle("Eliminar")[0]); // Laura (10)
        await waitFor(() => expect(Swal.fire).toHaveBeenCalledWith(expect.objectContaining({ title: "¿Está seguro?" })));
    });

    test("si el servidor devuelve algo que no es lista de cotizaciones, no revienta", async () => {
        vi.stubGlobal("fetch", respuestas({ cotizaciones: { mensaje: "no autorizado" } }));
        Swal.fire.mockResolvedValueOnce({ isConfirmed: false });
        render(<Clientes />);
        await screen.findByText("Laura Gómez");
        fireEvent.click(screen.getAllByTitle("Eliminar")[0]);
        await waitFor(() => expect(Swal.fire).toHaveBeenCalledWith(expect.objectContaining({ title: "¿Está seguro?" })));
    });

    test("confirmado: elimina por documento y recarga", async () => {
        Swal.fire.mockResolvedValueOnce({ isConfirmed: true });
        deleteUsuario.mockResolvedValue({ estado: true });
        render(<Clientes />);
        await screen.findByText("Laura Gómez");
        fireEvent.click(screen.getAllByTitle("Eliminar")[1]);
        await waitFor(() => expect(deleteUsuario).toHaveBeenCalledWith("20"));
        await waitFor(() => expect(getUsuarios).toHaveBeenCalledTimes(2));
    });

    test("Editar abre el formulario", async () => {
        render(<Clientes />);
        await screen.findByText("Laura Gómez");
        fireEvent.click(screen.getAllByTitle("Editar")[0]);
        expect(await screen.findByText("FORM-CLIENTE")).toBeTruthy();
    });
});
