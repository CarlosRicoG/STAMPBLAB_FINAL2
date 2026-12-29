import { describe, test, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import AvisoConexion from "./AvisoConexion";
import InstalarApp from "./InstalarApp";

afterEach(() => vi.restoreAllMocks());
const conexion = (valor) => vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(valor);
const agente = (ua, toques = 0) => {
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(ua);
    Object.defineProperty(window.navigator, "maxTouchPoints", { value: toques, configurable: true });
};

describe("AvisoConexion", () => {
    test("aparece al perder internet y se quita al volver", () => {
        const red = conexion(true);
        render(<AvisoConexion />);
        expect(screen.queryByText(/Sin conexión/)).toBeNull();
        red.mockReturnValue(false); act(() => { window.dispatchEvent(new Event("offline")); });
        expect(screen.getByText(/Sin conexión/)).toBeTruthy();
        red.mockReturnValue(true); act(() => { window.dispatchEvent(new Event("online")); });
        expect(screen.queryByText(/Sin conexión/)).toBeNull();
    });
});

describe("InstalarApp", () => {
    test("si el navegador permite instalar, el botón abre la instalación directa", async () => {
        render(<InstalarApp />);
        const evento = Object.assign(new Event("beforeinstallprompt"), { prompt: vi.fn(), userChoice: Promise.resolve({ outcome: "accepted" }) });
        act(() => { window.dispatchEvent(evento); });
        await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Instalar la aplicación" })); });
        expect(evento.prompt).toHaveBeenCalled();
        expect(screen.queryByRole("button")).toBeNull();
    });
    test.each([
        ["iPhone", "iPhone", 5, /pantalla de inicio/],
        ["iPad (se anuncia como Mac)", "Macintosh", 5, /pantalla de inicio/],
        ["Android", "Linux; Android 15", 5, /pantalla principal/],
        ["computador", "Windows NT 10.0", 0, /escritorio/],
    ])("sin instalación directa explica los pasos: %s", (_, ua, toques, texto) => {
        agente(ua, toques);
        render(<InstalarApp />);
        fireEvent.click(screen.getByRole("button", { name: "Cómo instalar la aplicación" }));
        expect(screen.getByText(texto)).toBeTruthy();
    });
});
