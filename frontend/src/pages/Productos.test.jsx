import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";

const navegar = vi.hoisted(() => vi.fn());
vi.mock("react-router-dom", () => ({ useNavigate: () => navegar }));
vi.mock("sweetalert2", () => ({ default: { fire: vi.fn() } }));
vi.mock("../Services/api-productos/productos", () => ({ getProductos: vi.fn(), deleteProducto: vi.fn() }));
vi.mock("../Services/api-productos/variantes", () => ({ getVariantesByProducto: vi.fn() }));
vi.mock("../Services/api-productos/atributos", () => ({ getTallas: vi.fn(), getColores: vi.fn(), getTelas: vi.fn() }));
vi.mock("../Services/api-resumen/resumen", () => ({ getConfigPublica: vi.fn() }));

import Swal from "sweetalert2";
import { getProductos, deleteProducto } from "../Services/api-productos/productos";
import { getVariantesByProducto } from "../Services/api-productos/variantes";
import { getTallas, getColores, getTelas } from "../Services/api-productos/atributos";
import { getConfigPublica } from "../Services/api-resumen/resumen";
import Productos from "./Productos";

const P = (id, nombre, base = 30000) => ({ ProductoID: id, Nombre: nombre, Descripcion: `Desc ${nombre}`, PrecioBase: base, ImagenProducto: null });
const pagina = (datos, extra = {}) => ({ datos, total: datos.length, totalPaginas: 1, ...extra });
const fila = (id) => screen.getByText(`#${id}`).closest("tr");

// Variantes por producto: 1 (Camiseta) tiene stock 2 y 5; 2 (Gorra) tiene stock 40
const variantes = {
    1: [
        { InventarioID: 11, ColorID: 1, TallaID: 1, TelaID: 7, Stock: 2, Estado: true },
        { InventarioID: 12, ColorID: 1, TallaID: 2, TelaID: 7, Stock: 5, Estado: true },
        { InventarioID: 13, ColorID: 1, TallaID: 2, TelaID: 7, Stock: 1, Estado: false }, // inactiva: no cuenta como "bajo"
    ],
    2: [{ InventarioID: 21, ColorID: 2, TallaID: 1, TelaID: null, Stock: 40, Estado: true }],
};

beforeEach(() => {
    vi.clearAllMocks();
    getProductos.mockResolvedValue(pagina([P(1, "Camiseta"), P(2, "Gorra", 15000)]));
    getColores.mockResolvedValue({ datos: [{ ColorID: 1, Nombre: "Rojo" }, { ColorID: 2, Nombre: "Azul" }] });
    getTallas.mockResolvedValue({ datos: [{ TallaID: 1, Nombre: "S", Precio: 0 }, { TallaID: 2, Nombre: "XL", Precio: 3000 }] });
    getTelas.mockResolvedValue([{ InsumoID: 7, Nombre: "Algodón", PrecioTela: 2000 }]);
    getConfigPublica.mockResolvedValue({ stockMinimo: 5 });
    getVariantesByProducto.mockImplementation(async (id) => variantes[id] || []);
});

describe("Productos (panel)", () => {
    test("pide al servidor la página, el límite y la búsqueda", async () => {
        render(<Productos />);
        await screen.findByText("#1");
        expect(getProductos).toHaveBeenCalledWith({ page: 1, limit: 10, search: "" });
    });

    test("lista los productos con precio base y stock total sumando sus variantes", async () => {
        render(<Productos />);
        await screen.findByText("#1");
        expect(within(fila(1)).getByText("$30.000")).toBeTruthy();
        expect(within(fila(2)).getByText("$15.000")).toBeTruthy();
        await waitFor(() => expect(within(fila(1)).getByText("8")).toBeTruthy());   // 2 + 5 + 1
        await waitFor(() => expect(within(fila(2)).getByText("40")).toBeTruthy());
    });

    test("'Stock bajo (n)' cuenta variantes ACTIVAS en o por debajo del mínimo (la inactiva no cuenta)", async () => {
        render(<Productos />);
        await screen.findByText("#1");
        // mínimo 5: stock 2 y stock 5 cuentan (<=), la de stock 1 está inactiva
        expect(await within(fila(1)).findByText("Stock bajo (2)")).toBeTruthy();
        expect(within(fila(2)).queryByText(/Stock bajo/)).toBeNull();
    });

    test("sin mínimo configurado no se resalta nada", async () => {
        getConfigPublica.mockResolvedValue({ stockMinimo: 0 });
        render(<Productos />);
        await screen.findByText("#1");
        await waitFor(() => expect(within(fila(1)).getByText("8")).toBeTruthy());
        expect(screen.queryByText(/Stock bajo/)).toBeNull();
    });

    test("si falla la configuración pública, igual lista los productos (sin resaltar)", async () => {
        getConfigPublica.mockRejectedValue(new Error("x"));
        render(<Productos />);
        expect(await screen.findByText("#1")).toBeTruthy();
        expect(screen.queryByText(/Stock bajo/)).toBeNull();
    });

    test("el detalle usa la MISMA regla que la lista: stock igual al mínimo se marca 'Stock bajo'", async () => {
        render(<Productos />);
        await screen.findByText("#1");
        fireEvent.click(within(fila(1)).getByTitle("Ver detalle"));
        await screen.findByText("Precio Final");
        // variantes activas con stock 2 y 5 (mínimo 5) -> 2 etiquetas; la inactiva (stock 1) no
        await waitFor(() => expect(screen.getAllByText("Stock bajo").length).toBe(2));
    });

    test("el detalle calcula el precio final: base + talla + tela", async () => {
        render(<Productos />);
        await screen.findByText("#1");
        fireEvent.click(within(fila(1)).getByTitle("Ver detalle"));
        await screen.findByText("Precio Final");
        // Camiseta XL con tela Algodón: 30.000 + 3.000 + 2.000
        expect(await screen.findAllByText("$35.000")).toBeTruthy();
        expect(screen.getAllByText("+$3.000").length).toBeGreaterThan(0);
        expect(screen.getAllByText("+$2.000").length).toBeGreaterThan(0);
    });

    test("si no se pueden cargar las variantes, el detalle abre vacío sin romperse", async () => {
        render(<Productos />);
        await screen.findByText("#2");
        getVariantesByProducto.mockRejectedValue(new Error("x"));
        fireEvent.click(within(fila(2)).getByTitle("Ver detalle"));
        expect(await screen.findByText("No hay variantes registradas")).toBeTruthy();
    });

    test("Editar navega a la pantalla de edición del producto", async () => {
        render(<Productos />);
        await screen.findByText("#2");
        fireEvent.click(within(fila(2)).getByTitle("Editar"));
        expect(navegar).toHaveBeenCalledWith("/dashboard/editar-producto/2");
    });

    test("eliminar cancelado no borra", async () => {
        Swal.fire.mockResolvedValueOnce({ isConfirmed: false });
        render(<Productos />);
        await screen.findByText("#1");
        fireEvent.click(within(fila(1)).getByTitle("Eliminar"));
        await waitFor(() => expect(Swal.fire).toHaveBeenCalled());
        expect(deleteProducto).not.toHaveBeenCalled();
    });

    test("eliminar confirmado borra por ID y recarga", async () => {
        Swal.fire.mockResolvedValueOnce({ isConfirmed: true });
        deleteProducto.mockResolvedValue({});
        render(<Productos />);
        await screen.findByText("#1");
        fireEvent.click(within(fila(2)).getByTitle("Eliminar"));
        await waitFor(() => expect(deleteProducto).toHaveBeenCalledWith(2));
        await waitFor(() => expect(getProductos.mock.calls.length).toBeGreaterThanOrEqual(2));
    });

    test("si el servidor rechaza el borrado (producto con ventas), muestra su mensaje", async () => {
        Swal.fire.mockResolvedValueOnce({ isConfirmed: true });
        deleteProducto.mockRejectedValue({ response: { data: { mensaje: "El producto tiene ventas asociadas" } } });
        render(<Productos />);
        await screen.findByText("#1");
        fireEvent.click(within(fila(1)).getByTitle("Eliminar"));
        await waitFor(() => expect(Swal.fire).toHaveBeenLastCalledWith("Error", "El producto tiene ventas asociadas", "error"));
    });

    test("sin productos muestra el aviso vacío; con búsqueda sin resultados, otro", async () => {
        getProductos.mockResolvedValue(pagina([], { total: 0 }));
        render(<Productos />);
        expect(await screen.findByText("No hay productos registrados")).toBeTruthy();
        fireEvent.change(screen.getByPlaceholderText("Buscar producto..."), { target: { value: "zzz" } });
        expect(await screen.findByText("No se encontraron productos con ese criterio")).toBeTruthy();
    });

    test("buscar consulta al servidor con el texto (después de una pausa)", async () => {
        render(<Productos />);
        await screen.findByText("#1");
        getProductos.mockClear();
        fireEvent.change(screen.getByPlaceholderText("Buscar producto..."), { target: { value: "gorra" } });
        await waitFor(() => expect(getProductos).toHaveBeenCalledWith({ page: 1, limit: 10, search: "gorra" }), { timeout: 3000 });
    });

    test("si falla la carga avisa con un error", async () => {
        getProductos.mockRejectedValue(new Error("x"));
        render(<Productos />);
        await waitFor(() => expect(Swal.fire).toHaveBeenCalledWith("Error", "No se pudieron cargar los datos", "error"));
    });

    test("página siguiente pide la página 2 al servidor", async () => {
        getProductos.mockResolvedValue(pagina([P(1, "Camiseta")], { total: 12, totalPaginas: 2 }));
        render(<Productos />);
        await screen.findByText("#1");
        getProductos.mockClear();
        fireEvent.click(screen.getByLabelText("Página siguiente"));
        await waitFor(() => expect(getProductos).toHaveBeenCalledWith({ page: 2, limit: 10, search: "" }));
    });
});
