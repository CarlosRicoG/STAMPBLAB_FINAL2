import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";

const navegar = vi.hoisted(() => vi.fn());
vi.mock("react-router-dom", () => ({ useNavigate: () => navegar, useParams: () => ({ id: "1" }) }));
vi.mock("sweetalert2", () => ({ default: { fire: vi.fn() } }));
vi.mock("../../Services/api-productos/productos", () => ({ createProducto: vi.fn(), updateProducto: vi.fn(), getProductoById: vi.fn() }));
vi.mock("../../Services/api-productos/variantes", () => ({ createVariante: vi.fn(), getVariantesByProducto: vi.fn(), updateVariante: vi.fn(), deleteVariante: vi.fn() }));
vi.mock("../../Services/api-productos/atributos", () => ({ getColores: vi.fn(), getTallas: vi.fn(), getTelas: vi.fn() }));

import Swal from "sweetalert2";
import { getProductoById } from "../../Services/api-productos/productos";
import { getVariantesByProducto, updateVariante } from "../../Services/api-productos/variantes";
import { getColores, getTallas, getTelas } from "../../Services/api-productos/atributos";
import AgregarProducto from "./AgregarProducto";

const cambiarStock = async (stock) => {
    Swal.fire.mockResolvedValueOnce({ isConfirmed: true, value: { telaId: null, stock, estado: true } });
    fireEvent.click(within(screen.getByText("Rojo").closest("tr")).getAllByRole("button")[0]);
    await waitFor(() => expect(Swal.fire).toHaveBeenCalledWith(expect.objectContaining({ title: "Variante actualizada" })));
    Swal.fire.mockClear();
};
const guardar = () => fireEvent.click(screen.getByRole("button", { name: /finalizar|guardar variantes|guardar cambios/i }));

beforeEach(() => {
    vi.clearAllMocks();
    Swal.fire.mockResolvedValue({ isConfirmed: false });
    getColores.mockResolvedValue([]); getTallas.mockResolvedValue([]); getTelas.mockResolvedValue([]);
    getProductoById.mockResolvedValue({ ProductoID: 1, Nombre: "Camiseta", Descripcion: "Algodón", PrecioBase: 30000 });
    getVariantesByProducto.mockResolvedValue([{ InventarioID: 11, ColorID: 1, TallaID: 1, TelaID: null, Stock: 10, Estado: true, color: { Nombre: "Rojo" }, talla: { Nombre: "S", Precio: 0 } }]);
});

describe("Editar variantes de un producto", () => {
    test("si hubo ventas mientras se editaba: avisa, muestra el stock real y el reintento sí se envía", async () => {
        render(<AgregarProducto />);
        await screen.findByText("Rojo");
        await cambiarStock(15);

        updateVariante.mockRejectedValueOnce({ response: { data: { mensaje: "el stock cambió mientras editabas (ahora hay 8)", StockActual: 8 } } });
        guardar();
        await waitFor(() => expect(Swal.fire).toHaveBeenCalledWith(expect.objectContaining({ title: "No se pudieron guardar todas las variantes" })));
        expect(updateVariante).toHaveBeenLastCalledWith(11, expect.objectContaining({ Stock: 15, StockAnterior: 10 }));
        expect(within(screen.getByText("Rojo").closest("tr")).getByText("8")).toBeTruthy();

        await cambiarStock(13);
        updateVariante.mockResolvedValueOnce({});
        guardar();
        await waitFor(() => expect(updateVariante).toHaveBeenLastCalledWith(11, expect.objectContaining({ Stock: 13, StockAnterior: 8 })));
    });

    test("tras un fallo cualquiera, volver a guardar lo intenta otra vez", async () => {
        render(<AgregarProducto />);
        await screen.findByText("Rojo");
        await cambiarStock(15);
        updateVariante.mockRejectedValueOnce(new Error("sin red")).mockResolvedValueOnce({});
        guardar();
        await waitFor(() => expect(Swal.fire).toHaveBeenCalledWith(expect.objectContaining({ title: "No se pudieron guardar todas las variantes" })));
        guardar();
        await waitFor(() => expect(updateVariante).toHaveBeenCalledTimes(2));
        expect(updateVariante).toHaveBeenLastCalledWith(11, expect.objectContaining({ Stock: 15, StockAnterior: 10 }));
    });
});
