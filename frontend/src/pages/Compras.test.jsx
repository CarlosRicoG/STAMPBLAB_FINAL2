import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";

vi.mock("sweetalert2", () => ({ default: { fire: vi.fn() } }));
vi.mock("../Services/api-compras/compras", () => ({ getCompras: vi.fn(), createCompra: vi.fn(), updateCompra: vi.fn(), deleteCompra: vi.fn() }));
vi.mock("./formularios_dash/CompraForm", () => ({
    default: ({ compra, onSave }) => (<div>FORM-COMPRA-{compra?.CompraID ?? "nueva"}<button onClick={() => onSave({ x: 1 })}>GUARDAR-FORM</button></div>),
}));

import Swal from "sweetalert2";
import { getCompras, createCompra, updateCompra, deleteCompra } from "../Services/api-compras/compras";
import Compras from "./Compras";

const ahora = new Date().toISOString();
const compras = () => [
    {
        CompraID: 1, FechaCompra: ahora, ProveedorRefId: 5, proveedor: { Nombre: "Telas del Sur", Nit: "900111" },
        detalles: [{ TipoSeleccion: "insumo", insumo: { Nombre: "Algodón" }, PrecioUnitario: 10000, Cantidad: 2 }],
    },
    {
        CompraID: 2, FechaCompra: "2025-01-15T12:00:00", ProveedorRefId: 6, proveedor: { Nombre: "Tintas Norte", Nit: "900222" },
        detalles: [{ TipoSeleccion: "producto", producto: { Nombre: "Camiseta blanca" }, PrecioUnitario: 3000, Cantidad: 5 }],
    },
    { CompraID: 3, FechaCompra: "2025-02-01T12:00:00", ProveedorRefId: 5, proveedor: { Nombre: "Telas del Sur", Nit: "900111" }, detalles: [] },
];
const fila = (id) => screen.getByText(`#${id}`).closest("tr");

beforeEach(() => {
    vi.clearAllMocks();
    getCompras.mockResolvedValue(compras());
});

describe("Compras (panel)", () => {
    test("lista las compras con proveedor, NIT y total calculado de sus detalles", async () => {
        render(<Compras />);
        expect(await screen.findByText("#1")).toBeTruthy();
        expect(within(fila(1)).getByText("Telas del Sur")).toBeTruthy();
        expect(within(fila(1)).getByText("900111")).toBeTruthy();
        expect(within(fila(1)).getByText("$20.000")).toBeTruthy();   // 2 x 10.000
        expect(within(fila(2)).getByText("$15.000")).toBeTruthy();   // 5 x 3.000
        expect(within(fila(3)).getByText("Sin ítems")).toBeTruthy();
    });

    test("indicadores: compras, total invertido, este mes y proveedores distintos", async () => {
        render(<Compras />);
        await screen.findByText("#1");
        const kpi = (rotulo) => screen.getByText(rotulo).parentElement.textContent;
        expect(kpi("Compras")).toContain("3");
        expect(kpi("Total invertido")).toContain("$35.000");
        expect(kpi("Este mes")).toContain("1");
        expect(kpi("Proveedores")).toContain("2");
    });

    test("buscar filtra por proveedor, por NIT, por #ID y por nombre de ítem", async () => {
        render(<Compras />);
        await screen.findByText("#1");
        const buscar = (t) => fireEvent.change(screen.getByLabelText("Buscar compra"), { target: { value: t } });
        buscar("tintas");
        expect(screen.queryByText("#1")).toBeNull();
        expect(screen.getByText("#2")).toBeTruthy();
        buscar("900111");
        expect(screen.getByText("#1")).toBeTruthy();
        expect(screen.queryByText("#2")).toBeNull();
        buscar("#2");
        expect(screen.getByText("#2")).toBeTruthy();
        expect(screen.queryByText("#1")).toBeNull();
        buscar("camiseta blanca");
        expect(screen.getByText("#2")).toBeTruthy();
        expect(screen.queryByText("#3")).toBeNull();
    });

    test("sin coincidencias avisa; sin compras registradas, también", async () => {
        render(<Compras />);
        await screen.findByText("#1");
        fireEvent.change(screen.getByLabelText("Buscar compra"), { target: { value: "zzz" } });
        expect(screen.getByText("No se encontraron compras")).toBeTruthy();
    });

    test("lista vacía: 'No hay compras registradas'", async () => {
        getCompras.mockResolvedValue([]);
        render(<Compras />);
        expect(await screen.findByText("No hay compras registradas")).toBeTruthy();
    });

    test("si la respuesta no es una lista, no revienta (se trata como vacía)", async () => {
        getCompras.mockResolvedValue({ mensaje: "x" });
        render(<Compras />);
        expect(await screen.findByText("No hay compras registradas")).toBeTruthy();
    });

    test("si falla la carga muestra el error", async () => {
        getCompras.mockRejectedValue(new Error("x"));
        render(<Compras />);
        expect((await screen.findAllByText(/Error de conexión al cargar compras/)).length).toBeGreaterThan(0);
    });

    test("eliminar cancelado no borra", async () => {
        Swal.fire.mockResolvedValueOnce({ isConfirmed: false });
        render(<Compras />);
        await screen.findByText("#1");
        fireEvent.click(within(fila(1)).getByTitle("Eliminar"));
        await waitFor(() => expect(Swal.fire).toHaveBeenCalled());
        expect(deleteCompra).not.toHaveBeenCalled();
    });

    test("el aviso de eliminar advierte que el stock se revierte", async () => {
        Swal.fire.mockResolvedValueOnce({ isConfirmed: false });
        render(<Compras />);
        await screen.findByText("#1");
        fireEvent.click(within(fila(1)).getByTitle("Eliminar"));
        await waitFor(() => expect(Swal.fire).toHaveBeenCalled());
        expect(Swal.fire.mock.calls[0][0].text).toMatch(/stock será revertido/);
    });

    test("eliminar confirmado borra por ID y recarga", async () => {
        Swal.fire.mockResolvedValue({ isConfirmed: true });
        deleteCompra.mockResolvedValue({ estado: true });
        render(<Compras />);
        await screen.findByText("#1");
        fireEvent.click(within(fila(2)).getByTitle("Eliminar"));
        await waitFor(() => expect(deleteCompra).toHaveBeenCalledWith(2));
        await waitFor(() => expect(getCompras).toHaveBeenCalledTimes(2));
    });

    test("si el servidor impide borrar (p. ej. el stock ya se gastó), muestra el motivo y no recarga", async () => {
        Swal.fire.mockResolvedValueOnce({ isConfirmed: true });
        deleteCompra.mockResolvedValue({ estado: false, mensaje: "No se puede revertir: el stock ya fue usado" });
        render(<Compras />);
        await screen.findByText("#1");
        fireEvent.click(within(fila(1)).getByTitle("Eliminar"));
        await waitFor(() => expect(Swal.fire).toHaveBeenLastCalledWith(expect.objectContaining({ icon: "error", text: "No se puede revertir: el stock ya fue usado" })));
        expect(getCompras).toHaveBeenCalledTimes(1);
    });

    test("Agregar compra abre el formulario vacío y al guardar llama a createCompra", async () => {
        createCompra.mockResolvedValue({ estado: true, mensaje: "Compra creada" });
        render(<Compras />);
        await screen.findByText("#1");
        fireEvent.click(screen.getByRole("button", { name: /Agregar Compra/ }));
        expect(await screen.findByText(/FORM-COMPRA-nueva/)).toBeTruthy();
        fireEvent.click(screen.getByText("GUARDAR-FORM"));
        await waitFor(() => expect(createCompra).toHaveBeenCalledWith({ x: 1 }));
        expect(updateCompra).not.toHaveBeenCalled();
        await waitFor(() => expect(getCompras).toHaveBeenCalledTimes(2));
    });

    test("Editar abre la compra elegida y al guardar llama a updateCompra con su ID", async () => {
        updateCompra.mockResolvedValue({ estado: true, mensaje: "Actualizada" });
        render(<Compras />);
        await screen.findByText("#1");
        fireEvent.click(within(fila(2)).getByTitle("Editar"));
        expect(await screen.findByText(/FORM-COMPRA-2/)).toBeTruthy();
        fireEvent.click(screen.getByText("GUARDAR-FORM"));
        await waitFor(() => expect(updateCompra).toHaveBeenCalledWith(2, { x: 1 }));
        expect(createCompra).not.toHaveBeenCalled();
    });

    test("si el servidor rechaza el guardado, muestra el error y deja el formulario abierto", async () => {
        createCompra.mockResolvedValue({ estado: false, mensaje: "Stock insuficiente para el ajuste" });
        render(<Compras />);
        await screen.findByText("#1");
        fireEvent.click(screen.getByRole("button", { name: /Agregar Compra/ }));
        fireEvent.click(await screen.findByText("GUARDAR-FORM"));
        await waitFor(() => expect(Swal.fire).toHaveBeenLastCalledWith(expect.objectContaining({ icon: "error", text: "Stock insuficiente para el ajuste" })));
        expect(screen.getByText(/FORM-COMPRA-nueva/)).toBeTruthy();
    });

    test("Ver detalle abre el modal de la compra", async () => {
        render(<Compras />);
        await screen.findByText("#1");
        fireEvent.click(within(fila(1)).getByTitle("Ver detalle"));
        const botones = await screen.findAllByRole("button", { name: "Cerrar" });
        expect(botones.length).toBeGreaterThan(0);
        expect(screen.getAllByText("Algodón").length).toBeGreaterThan(0);   // el ítem de la compra aparece en el detalle
        fireEvent.click(botones[botones.length - 1]);
        await waitFor(() => expect(screen.queryByText("Algodón")).toBeNull());
    });

    test("pagina de 10 en 10 en el navegador", async () => {
        getCompras.mockResolvedValue(Array.from({ length: 12 }, (_, i) => ({ CompraID: 100 + i, FechaCompra: "2025-03-01T12:00:00", ProveedorRefId: 1, proveedor: { Nombre: "P", Nit: "1" }, detalles: [] })));
        render(<Compras />);
        await screen.findByText("#100");
        expect(screen.queryByText("#111")).toBeNull();
        fireEvent.click(screen.getByLabelText(/Página siguiente|Siguiente/i));
        expect(await screen.findByText("#111")).toBeTruthy();
        expect(screen.queryByText("#100")).toBeNull();
    });
});
