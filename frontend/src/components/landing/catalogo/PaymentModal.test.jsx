// Si la respuesta se pierde y el cliente reintenta, se manda la misma clave: el servidor no crea otro pedido
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

vi.mock("sweetalert2", () => ({ default: { fire: vi.fn(() => Promise.resolve({})) } }));
import PaymentModal from "./PaymentModal";

const producto = { ProductoID: 1, inventario: [{ ColorID: 1, TallaID: 1, color: { Nombre: "Negro" }, talla: { Nombre: "M" } }] };
const carrito = (cantidad = 1) => [{ producto, nombre: "Camiseta", color: "Negro", talla: "M", cantidad, precio: 20000 }];
const enviados = () => fetch.mock.calls.map(([, o]) => JSON.parse(o.body));
const boton = () => document.querySelector(".cat-modal button.sx-btn-dark");
const llenar = () => {
    fireEvent.click(screen.getByText("Contra entrega"));
    fireEvent.change(document.querySelector(".cat-modal input[placeholder*='irecci'], .cat-modal textarea") || [...document.querySelectorAll(".cat-modal input")].at(-1), { target: { value: "Calle 1 # 2-3" } });
};

beforeEach(() => {
    sessionStorage.clear();
    localStorage.setItem("usuario", JSON.stringify({ DocumentoID: 123, Nombre: "Ana", Telefono: "3001112222" }));
    vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

describe("PaymentModal: reintentos", () => {
    it("reintentar tras un corte manda la misma clave; la compra siguiente lleva otra", async () => {
        const onSuccess = vi.fn();
        fetch.mockRejectedValueOnce(new Error("sin internet")).mockResolvedValue({ ok: true, text: async () => JSON.stringify({ venta: { VentaID: 7 } }) });
        render(<PaymentModal open cart={carrito()} onClose={vi.fn()} onSuccess={onSuccess} />);
        llenar();
        fireEvent.click(boton());
        await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(boton().disabled).toBe(false));
        fireEvent.click(boton());
        await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(7));
        const [a, b] = enviados();
        expect(a.clavePedido).toMatch(/^[\w-]{8,64}$/);
        expect(b.clavePedido).toBe(a.clavePedido);
        await waitFor(() => expect(boton().disabled).toBe(false));
        fireEvent.click(boton());
        await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
        expect(enviados()[2].clavePedido).not.toBe(a.clavePedido);
    });
});
