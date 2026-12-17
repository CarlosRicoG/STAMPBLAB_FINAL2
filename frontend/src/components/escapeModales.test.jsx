import { describe, test, expect, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { LightboxComprobante } from "./VisorComprobante";
import { ImagenModal } from "../pages/cotizaciones/componentes";

const esc = () => fireEvent.keyDown(document, { key: "Escape" });

describe("Escape cierra los visores", () => {
    test("visor de comprobante", () => {
        const onCerrar = vi.fn();
        render(<LightboxComprobante comprobante="data:image/png;base64,AAAA" onCerrar={onCerrar} />);
        esc();
        expect(onCerrar).toHaveBeenCalledTimes(1);
    });
    test("visor de comprobante cerrado no escucha", () => {
        const onCerrar = vi.fn();
        render(<LightboxComprobante comprobante={null} onCerrar={onCerrar} />);
        esc();
        expect(onCerrar).not.toHaveBeenCalled();
    });
    test("imagen ampliada de cotizaciones", () => {
        const onClose = vi.fn();
        render(<ImagenModal src="http://x/y.png" onClose={onClose} />);
        esc();
        expect(onClose).toHaveBeenCalledTimes(1);
    });
    test("con dos capas, Escape cierra solo la de arriba", () => {
        const abajo = vi.fn(), arriba = vi.fn();
        render(<><ImagenModal src="a" onClose={abajo} /><ImagenModal src="b" onClose={arriba} /></>);
        esc();
        expect(arriba).toHaveBeenCalledTimes(1);
        expect(abajo).not.toHaveBeenCalled();
    });
});
