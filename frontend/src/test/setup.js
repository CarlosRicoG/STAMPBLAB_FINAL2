import { afterEach } from "vitest";
import { cleanup, configure } from "@testing-library/react";

// findBy*/waitFor esperan 1 s por defecto: con toda la suite en paralelo (o en un equipo lento) daba falsos rojos al azar.
configure({ asyncUtilTimeout: 5000 });

// Limpia el DOM entre pruebas y deja localStorage vacío
afterEach(() => {
    cleanup();
    localStorage.clear();
});
