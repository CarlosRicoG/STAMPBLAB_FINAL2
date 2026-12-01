import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Seo from "./Seo";

const en = (ruta) => { render(<MemoryRouter initialEntries={[ruta]}><Seo /></MemoryRouter>); };
const meta = (n) => document.head.querySelector(`meta[name="${n}"]`)?.getAttribute("content");

describe("SEO por ruta", () => {
    it("la portada es indexable y tiene título y descripción propios", () => {
        en("/");
        expect(document.title).toMatch(/Estampados personalizados en Medellín/);
        expect(meta("robots")).toBe("index, follow");
        expect(meta("description")?.length).toBeGreaterThan(50);
    });
    it("el panel y la cuenta no se indexan", () => {
        document.head.innerHTML = "";
        en("/dashboard/ventas");
        expect(meta("robots")).toBe("noindex, nofollow");
        expect(meta("description")).toBeUndefined();
    });
    it("login y mi cuenta no se indexan", () => {
        document.head.innerHTML = "";
        en("/micuenta");
        expect(meta("robots")).toBe("noindex, nofollow");
    });
});
