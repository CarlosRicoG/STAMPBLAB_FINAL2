import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { claveParaPedido, olvidarClavePedido } from "./clavePedido";

describe("clavePedido", () => {
    beforeEach(() => sessionStorage.clear());
    afterEach(() => vi.useRealTimers());

    it("la misma compra conserva la clave; otra compra, tras completarla o a los 30 minutos, cambia", () => {
        vi.useFakeTimers();
        const a = claveParaPedido({ x: 1 });
        expect(claveParaPedido({ x: 1 })).toBe(a);
        expect(claveParaPedido({ x: 2 })).not.toBe(a);
        const b = claveParaPedido({ x: 1 });
        olvidarClavePedido();
        const c = claveParaPedido({ x: 1 });
        expect(c).not.toBe(b);
        vi.advanceTimersByTime(31 * 60 * 1000);
        expect(claveParaPedido({ x: 1 })).not.toBe(c);
    });
});
