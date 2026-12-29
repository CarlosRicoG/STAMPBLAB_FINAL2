import API_ROOT from "../config/api";
import { useState, useEffect, useRef } from "react";
import { FaPlusCircle, FaEye, FaEdit, FaTrash, FaSearch, FaChevronLeft, FaChevronRight } from "react-icons/fa";
import ClientesForm from "./formularios_dash/ClientesForm";
import { getUsuarios, deleteUsuario } from "../Services/api-usuarios/usuarios";
import Swal from "sweetalert2";
import { escapeHtml } from "../utils/escapeHtml";
import { ventaEstaActiva } from "../config/estados";
import { C } from "../config/tokens";
import useEscape from "../hooks/useEscape";

const Badge = ({ type, children }) => {
    const map = {
        success: { bg: C.successSoft, color: C.success, border: C.successBorder },
        warning: { bg: C.warningSoft, color: C.warning, border: C.warningBorder },
        danger:  { bg: C.dangerSoft, color: C.danger,  border: C.dangerBorder },
        accent:  { bg: C.accentSoft, color: C.accent, border: C.accentBorder },
        navy:    { bg: C.navy, color: C.white, border: C.navy },
        muted:   { bg: "#f1f5f9", color: C.muted, border: C.border },
    };
    const s = map[type] || map.muted;
    return (
        <span style={{ background: s.bg, color: s.color, border: `1px solid ${s.border}`, borderRadius: 20, padding: "3px 11px", fontSize: 11, fontWeight: 700, fontFamily: "'Outfit',sans-serif" }}>
            {children}
        </span>
    );
};

const TH = { background: C.navyGrad, color: C.white, fontSize: 11, fontWeight: 700, padding: "11px 14px", whiteSpace: "nowrap", letterSpacing: "0.04em" };

/* ── Paginación ── */
const ITEMS_POR_PAGINA_OPCIONES = [5, 10, 20, 50];

const Paginacion = ({ paginaActual, totalPaginas, totalItems, itemsPorPagina, onCambiarPagina, onCambiarItemsPorPagina, desde, hasta }) => {
    if (totalItems === 0) return null;

    const generarPaginas = () => {
        const paginas = [];
        const delta = 2;
        const rangoIzq = Math.max(2, paginaActual - delta);
        const rangoDer = Math.min(totalPaginas - 1, paginaActual + delta);
        paginas.push(1);
        if (rangoIzq > 2) paginas.push("...");
        for (let i = rangoIzq; i <= rangoDer; i++) paginas.push(i);
        if (rangoDer < totalPaginas - 1) paginas.push("...");
        if (totalPaginas > 1) paginas.push(totalPaginas);
        return paginas;
    };

    const btnBase = {
        minWidth: 34, height: 34, borderRadius: 8, border: `1.5px solid ${C.border}`,
        background: C.white, color: C.muted, fontSize: 13, fontWeight: 600,
        cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center",
        fontFamily: "'Outfit',sans-serif", transition: "all 0.18s", padding: "0 8px",
    };

    return (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 20px", borderTop: `1px solid ${C.border}`, background: C.white, flexWrap: "wrap", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ fontSize: 13, color: C.muted, fontFamily: "'Outfit',sans-serif" }}>
                    Mostrando <strong style={{ color: C.navy }}>{desde}–{hasta}</strong> de <strong style={{ color: C.navy }}>{totalItems}</strong> clientes
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ fontSize: 12, color: C.muted, fontFamily: "'Outfit',sans-serif" }}>Por página:</span>
                    <select value={itemsPorPagina} onChange={e => onCambiarItemsPorPagina(Number(e.target.value))}
                        style={{ border: `1.5px solid ${C.border}`, borderRadius: 8, padding: "4px 10px", fontSize: 12, fontFamily: "'Outfit',sans-serif", outline: "none", color: C.navy, cursor: "pointer", background: C.white }}
                        onFocus={e => e.target.style.borderColor = C.accent}
                        onBlur={e => e.target.style.borderColor = C.border}>
                        {ITEMS_POR_PAGINA_OPCIONES.map(n => <option key={n} value={n}>{n}</option>)}
                    </select>
                </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <button
                    onClick={() => onCambiarPagina(paginaActual - 1)}
                    disabled={paginaActual === 1}
                    style={{ ...btnBase, opacity: paginaActual === 1 ? 0.4 : 1, cursor: paginaActual === 1 ? "not-allowed" : "pointer" }}
                    onMouseEnter={e => { if (paginaActual !== 1) { e.currentTarget.style.background = C.accentSoft; e.currentTarget.style.borderColor = C.accent; e.currentTarget.style.color = C.accent; } }}
                    onMouseLeave={e => { e.currentTarget.style.background = C.white; e.currentTarget.style.borderColor = C.border; e.currentTarget.style.color = C.muted; }}>
                    <FaChevronLeft size={11} />
                </button>

                {generarPaginas().map((p, i) => (
                    p === "..." ? (
                        <span key={`e-${i}`} style={{ padding: "0 4px", color: C.muted, fontSize: 13, fontFamily: "'Outfit',sans-serif" }}>…</span>
                    ) : (
                        <button key={p} onClick={() => onCambiarPagina(p)}
                            style={{
                                ...btnBase,
                                background: p === paginaActual ? C.navy : C.white,
                                color: p === paginaActual ? C.white : C.muted,
                                borderColor: p === paginaActual ? C.navy : C.border,
                                fontWeight: p === paginaActual ? 700 : 600,
                                cursor: p === paginaActual ? "default" : "pointer",
                            }}
                            onMouseEnter={e => { if (p !== paginaActual) { e.currentTarget.style.background = C.accentSoft; e.currentTarget.style.borderColor = C.accent; e.currentTarget.style.color = C.accent; } }}
                            onMouseLeave={e => { if (p !== paginaActual) { e.currentTarget.style.background = C.white; e.currentTarget.style.borderColor = C.border; e.currentTarget.style.color = C.muted; } }}>
                            {p}
                        </button>
                    )
                ))}

                <button
                    onClick={() => onCambiarPagina(paginaActual + 1)}
                    disabled={paginaActual === totalPaginas}
                    style={{ ...btnBase, opacity: paginaActual === totalPaginas ? 0.4 : 1, cursor: paginaActual === totalPaginas ? "not-allowed" : "pointer" }}
                    onMouseEnter={e => { if (paginaActual !== totalPaginas) { e.currentTarget.style.background = C.accentSoft; e.currentTarget.style.borderColor = C.accent; e.currentTarget.style.color = C.accent; } }}
                    onMouseLeave={e => { e.currentTarget.style.background = C.white; e.currentTarget.style.borderColor = C.border; e.currentTarget.style.color = C.muted; }}>
                    <FaChevronRight size={11} />
                </button>
            </div>
        </div>
    );
};

/* ── Modal detalle ── */
const DetailModal = ({ show, onClose, cliente, onEdit }) => {
    useEscape(onClose, !!(show && cliente));
    if (!show || !cliente) return null;
    return (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
            <div style={{ background: C.white, borderRadius: 18, width: "100%", maxWidth: 520, boxShadow: "0 8px 40px rgba(0,0,0,0.18)", overflow: "hidden", fontFamily: "'Outfit',sans-serif" }}>
                <div style={{ background: C.navyGrad, padding: "20px 24px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                        <p style={{ margin: 0, fontWeight: 800, fontSize: 16, color: C.white }}>Detalles del Cliente</p>
                        <p style={{ margin: 0, color: "rgba(255,255,255,0.7)", fontSize: 12 }}>Documento: {cliente.DocumentoID}</p>
                    </div>
                    <button onClick={onClose} style={{ width: 30, height: 30, borderRadius: 8, border: "1.5px solid rgba(255,255,255,0.3)", background: "rgba(255,255,255,0.1)", color: C.white, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }}>✕</button>
                </div>
                <div style={{ padding: "20px 24px", display: "flex", flexDirection: "column", gap: 10 }}>
                    {[
                        { label: "Nombre", value: cliente.Nombre },
                        { label: "Correo Electrónico", value: cliente.Correo },
                        { label: "Dirección", value: cliente.Direccion },
                        { label: "Teléfono", value: cliente.Telefono },
                    ].map(({ label, value }) => (
                        <div key={label} style={{ background: C.bg, borderRadius: 10, padding: "12px 14px" }}>
                            <p style={{ margin: 0, fontSize: 11, color: C.muted, fontWeight: 600 }}>{label}</p>
                            <p style={{ margin: 0, fontSize: 13, color: C.navy, fontWeight: 500 }}>{value}</p>
                        </div>
                    ))}
                </div>
                <div style={{ padding: "0 24px 20px", display: "flex", justifyContent: "flex-end", gap: 10 }}>
                    <button onClick={() => { onClose(); onEdit(cliente); }}
                        style={{ background: C.accentSoft, color: C.accent, border: `1.5px solid ${C.accentBorder}`, borderRadius: 10, padding: "8px 18px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "'Outfit',sans-serif", display: "flex", alignItems: "center", gap: 6 }}>
                        <FaEdit size={11} /> Editar
                    </button>
                    <button onClick={onClose}
                        style={{ background: C.danger, color: C.white, border: "none", borderRadius: 10, padding: "8px 18px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "'Outfit',sans-serif" }}>
                        Cerrar
                    </button>
                </div>
            </div>
        </div>
    );
};

/* ══════════════════════════════════════════════════════════ */
const Clientes = () => {
    const [showForm, setShowForm]               = useState(false);
    const [clientes, setClientes]               = useState([]);
    const [selectedCliente, setSelectedCliente] = useState(null);
    const [loading, setLoading]                 = useState(true);
    const [error, setError]                     = useState(null);
    const [showDetailModal, setShowDetailModal] = useState(false);
    const [search, setSearch]                   = useState("");

    /* ── Paginación server-side ── */
    const [paginaActual, setPaginaActual]       = useState(1);
    const [itemsPorPagina, setItemsPorPagina]   = useState(10);
    const [totalItems, setTotalItems]           = useState(0);
    const [totalPaginas, setTotalPaginas]       = useState(1);

    const Toast = Swal.mixin({
        toast: true, position: "top-end", showConfirmButton: false,
        timer: 3000, timerProgressBar: true,
        didOpen: (toast) => {
            toast.addEventListener("mouseenter", Swal.stopTimer);
            toast.addEventListener("mouseleave", Swal.resumeTimer);
        },
    });

    /* ── Carga inicial ── */
    useEffect(() => {
        loadClientes(1, 10, "");
    }, []);

    /* ── Debounce búsqueda ── */
    const ultimaBusqueda = useRef(search);
    useEffect(() => {
        if (ultimaBusqueda.current === search) return undefined; // ya se cargó al montar: solo se recarga cuando cambia el texto buscado
        const timeout = setTimeout(() => {
            ultimaBusqueda.current = search;
            setPaginaActual(1);
            loadClientes(1, itemsPorPagina, search);
        }, 350);
        return () => clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- se ejecuta solo cuando cambia esta dependencia; usa la versión actual de las funciones
    }, [search]);

    /* ── Función principal de carga ── */
    const reqId = useRef(0);
    const loadClientes = async (page, limit, busqueda) => {
        const id = ++reqId.current;
        try {
            setLoading(true);
            setError(null);
            const data = await getUsuarios({ page, limit, search: busqueda, rolID: 2 });
            if (id !== reqId.current) return; // respuesta vieja: ya se pidió otra
            // El backend ahora devuelve { datos, total, pagina, totalPaginas, limit }
            setClientes(data.datos || []);
            setTotalItems(data.total || 0);
            setTotalPaginas(data.totalPaginas || 1);
        } catch (err) {
            if (id !== reqId.current) return;
            console.error("Error al cargar clientes:", err);
            setError("Error de conexión al servidor");
        } finally {
            if (id === reqId.current) setLoading(false);
        }
    };

    const handleAgregar     = () => { setSelectedCliente(null); setShowForm(true); };
    const handleEditar      = (c) => { setSelectedCliente(c); setShowForm(true); };
    const handleCloseForm   = () => { setShowForm(false); setSelectedCliente(null); };
    const handleSaveSuccess = async () => { await loadClientes(paginaActual, itemsPorPagina, search); handleCloseForm(); };
    const handleVer         = (c) => { setSelectedCliente(c); setShowDetailModal(true); };

    const handleEliminar = async (documentoID) => {
        try {
            setLoading(true);

            // Verificar cotizaciones activas
            const cotizacionesResponse = await fetch(`${API_ROOT}/api/cotizaciones/usuario/${documentoID}`);
            const cotizaciones = await cotizacionesResponse.json();
            const cotizacionesActivas = (Array.isArray(cotizaciones) ? cotizaciones : [])
                .filter(c => { const eID = c.EstadoID || c.estado?.EstadoID; return eID === 1 || eID === 2; });

            if (cotizacionesActivas.length > 0) {
                await Swal.fire({ icon: "warning", title: "No se puede eliminar", html: `Este cliente tiene <strong>${cotizacionesActivas.length} cotización(es) activa(s)</strong>.`, confirmButtonText: "Entendido", confirmButtonColor: C.warning });
                setLoading(false); return;
            }

            // Verificar ventas activas — el endpoint ahora devuelve { datos, total, ... }
            const ventasResponse = await fetch(`${API_ROOT}/api/ventas?limit=1000&page=1`);
            const ventasData = await ventasResponse.json();
            const todasLasVentas = ventasData.datos || [];
            const ventasActivas = todasLasVentas.filter(v => v.DocumentoID === documentoID && ventaEstaActiva(v.EstadoID));

            if (ventasActivas.length > 0) {
                await Swal.fire({ icon: "warning", title: "No se puede eliminar", html: `Este cliente tiene <strong>${ventasActivas.length} venta(s) registrada(s)</strong>.`, confirmButtonText: "Entendido", confirmButtonColor: C.warning });
                setLoading(false); return;
            }

            const result = await Swal.fire({
                title: "¿Está seguro?",
                html: `<p>Está a punto de eliminar el cliente con documento <strong>${escapeHtml(documentoID)}</strong>.</p><p style="color:${C.danger};font-weight:600">Esta acción no se puede deshacer.</p>`,
                icon: "warning", showCancelButton: true,
                confirmButtonColor: C.danger, cancelButtonColor: C.navy,
                confirmButtonText: "Sí, eliminar", cancelButtonText: "Cancelar",
            });

            if (result.isConfirmed) {
                const response = await deleteUsuario(documentoID);
                if (response.estado) {
                    await loadClientes(paginaActual, itemsPorPagina, search);
                    Toast.fire({ icon: "success", title: "Cliente eliminado correctamente" });
                } else {
                    throw new Error(response.mensaje || "Error al eliminar el cliente");
                }
            }
        } catch (err) {
            const errorMsg = err.response?.data?.mensaje || err.message || "Error al eliminar el cliente";
            Swal.fire({ icon: "error", title: "Error", text: errorMsg, confirmButtonColor: C.danger });
        } finally {
            setLoading(false);
        }
    };

    /* ── Paginado (todo en backend, estos son solo para la UI) ── */
    const paginaSegura   = Math.min(paginaActual, Math.max(1, totalPaginas));
    const desde          = totalItems === 0 ? 0 : (paginaSegura - 1) * itemsPorPagina + 1;
    const hasta          = Math.min(paginaSegura * itemsPorPagina, totalItems);
    const clientesPagina = clientes; // ya viene paginado del backend

    const handleCambiarPagina = (nuevaPagina) => {
        if (nuevaPagina >= 1 && nuevaPagina <= totalPaginas) {
            setPaginaActual(nuevaPagina);
            loadClientes(nuevaPagina, itemsPorPagina, search);
        }
    };

    const handleCambiarItemsPorPagina = (n) => {
        setItemsPorPagina(n);
        setPaginaActual(1);
        loadClientes(1, n, search);
    };

    if (showForm) return <ClientesForm onClose={handleCloseForm} onSave={handleSaveSuccess} cliente={selectedCliente} />;

    return (
        <>
            <style>{`
                * { box-sizing: border-box; }
                @keyframes fadeIn { from{opacity:0;transform:translateY(8px)} to{opacity:1;transform:none} }
                @keyframes spin { to { transform: rotate(360deg); } }
                .cli-row:hover { background: ${C.accentSoft} !important; }
                .icon-btn { transition: all 0.18s; }
                .icon-btn:hover { transform: scale(1.08); }
            `}</style>

            <div style={{ minHeight: "100%", background: C.bg, padding: "28px 32px", fontFamily: "'Outfit',sans-serif" }}>

                {/* ── HEADER ── */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 28 }}>
                    <div>
                        <h4 style={{ margin: 0, fontWeight: 800, fontSize: 22, color: C.navy, letterSpacing: "-0.02em" }}>Gestión de Clientes</h4>
                        <p style={{ margin: "3px 0 0", color: C.muted, fontSize: 13 }}>
                            {totalItems} cliente{totalItems !== 1 ? "s" : ""} registrado{totalItems !== 1 ? "s" : ""}
                        </p>
                    </div>
                    <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                        <div style={{ position: "relative" }}>
                            <FaSearch style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: C.muted, fontSize: 13 }} />
                            <input
                                type="text" aria-label="Buscar cliente" placeholder="Buscar cliente..." value={search}
                                onChange={e => setSearch(e.target.value)}
                                style={{ padding: "9px 12px 9px 36px", border: `1.5px solid ${C.border}`, borderRadius: 10, fontSize: 13, fontFamily: "'Outfit',sans-serif", outline: "none", width: 240, transition: "border-color 0.2s" }}
                                onFocus={e => e.target.style.borderColor = C.accent}
                                onBlur={e => e.target.style.borderColor = C.border}
                            />
                        </div>
                        <button onClick={handleAgregar} disabled={loading}
                            style={{ background: C.navy, color: C.white, border: "none", borderRadius: 10, padding: "10px 20px", fontSize: 13, fontWeight: 700, cursor: loading ? "not-allowed" : "pointer", fontFamily: "'Outfit',sans-serif", display: "flex", alignItems: "center", gap: 8, opacity: loading ? 0.7 : 1, boxShadow: `0 4px 12px ${C.navy}33`, transition: "all 0.2s" }}
                            onMouseEnter={e => { if (!loading) { e.currentTarget.style.background = "#2d3f6e"; e.currentTarget.style.transform = "translateY(-1px)"; } }}
                            onMouseLeave={e => { e.currentTarget.style.background = C.navy; e.currentTarget.style.transform = "none"; }}>
                            <FaPlusCircle size={15} /> Agregar Cliente
                        </button>
                    </div>
                </div>

                {error && (
                    <div style={{ background: C.dangerSoft, border: `1.5px solid #fecaca`, borderRadius: 12, padding: "12px 18px", marginBottom: 20, color: C.danger, fontWeight: 600, fontSize: 13, display: "flex", alignItems: "center", gap: 12 }}>
                        {error}
                        <button onClick={() => loadClientes(1, itemsPorPagina, search)} style={{ background: C.danger, color: C.white, border: "none", borderRadius: 8, padding: "5px 14px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "'Outfit',sans-serif" }}>Reintentar</button>
                    </div>
                )}

                {/* ── TABLA ── */}
                <div style={{ background: C.white, borderRadius: 18, boxShadow: "0 2px 16px rgba(0,0,0,0.07), 0 0 0 1px #f1f5f9", overflow: "hidden", animation: "fadeIn 0.3s ease" }}>
                    <div style={{ overflowX: "auto" }}>
                        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, fontFamily: "'Outfit',sans-serif" }}>
                            <thead>
                                <tr>
                                    {["Documento", "Nombre", "Correo", "Dirección", "Teléfono", "Acciones"].map((h, i) => (
                                        <th key={i} style={{ ...TH, textAlign: i === 5 ? "center" : "left", borderTopLeftRadius: i === 0 ? 18 : 0, borderTopRightRadius: i === 5 ? 18 : 0 }}>{h}</th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {loading ? (
                                    <tr><td colSpan={6} style={{ textAlign: "center", padding: "48px 0" }}>
                                        <div style={{ width: 36, height: 36, border: `3px solid ${C.border}`, borderTop: `3px solid ${C.accent}`, borderRadius: "50%", animation: "spin 0.8s linear infinite", margin: "0 auto 12px" }} />
                                        <p style={{ color: C.muted, margin: 0, fontSize: 13 }}>Cargando clientes...</p>
                                    </td></tr>
                                ) : error ? (
                                    <tr><td colSpan={6} style={{ textAlign: "center", padding: "48px 0" }}>
                                        <p style={{ color: C.danger, fontWeight: 600, marginBottom: 12 }}>❌ Error al cargar datos</p>
                                        <button onClick={() => loadClientes(1, itemsPorPagina, search)} style={{ background: C.accentSoft, color: C.accent, border: `1.5px solid ${C.accentBorder}`, borderRadius: 9, padding: "7px 18px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "'Outfit',sans-serif" }}>Reintentar</button>
                                    </td></tr>
                                ) : clientes.length === 0 ? (
                                    <tr><td colSpan={6} style={{ textAlign: "center", padding: "48px 0" }}>
                                        <p style={{ color: C.muted, marginBottom: 14, fontSize: 13 }}>
                                            {search ? `No se encontraron clientes con "${search}"` : "📝 No hay clientes registrados"}
                                        </p>
                                        {!search && <button onClick={handleAgregar} style={{ background: C.navy, color: C.white, border: "none", borderRadius: 10, padding: "9px 20px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "'Outfit',sans-serif" }}>Crear primer cliente</button>}
                                    </td></tr>
                                ) : (
                                    clientesPagina.map((c, idx) => (
                                        <tr key={c.DocumentoID} className="cli-row" style={{ background: idx % 2 === 0 ? C.white : C.accentSoft, borderBottom: `1px solid ${C.border}`, transition: "background 0.15s" }}>
                                            <td style={{ padding: "11px 14px" }}><Badge type="muted">{c.DocumentoID}</Badge></td>
                                            <td style={{ padding: "11px 14px", fontWeight: 600, color: C.navy }}>{c.Nombre}</td>
                                            <td style={{ padding: "11px 14px", color: C.muted, fontSize: 12 }}>{c.Correo}</td>
                                            <td style={{ padding: "11px 14px", color: C.muted, fontSize: 12 }}>
                                                {(c.Direccion || "").length > 40 ? (c.Direccion || "").substring(0, 40) + "..." : (c.Direccion || "")}
                                            </td>
                                            <td style={{ padding: "11px 14px", color: C.muted, fontSize: 12 }}>{c.Telefono || ""}</td>
                                            <td style={{ padding: "11px 14px", textAlign: "center" }}>
                                                <div style={{ display: "flex", gap: 6, justifyContent: "center" }}>
                                                    <button className="icon-btn" onClick={() => handleVer(c)} title="Ver detalles"
                                                        style={{ width: 30, height: 30, borderRadius: 7, border: `1.5px solid ${C.accent}20`, background: `${C.accent}0d`, color: C.accent, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                                                        <FaEye size={12} />
                                                    </button>
                                                    <button className="icon-btn" onClick={() => handleEditar(c)} title="Editar"
                                                        style={{ width: 30, height: 30, borderRadius: 7, border: `1.5px solid ${C.warning}20`, background: `${C.warning}0d`, color: C.warning, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                                                        <FaEdit size={12} />
                                                    </button>
                                                    <button className="icon-btn" onClick={() => handleEliminar(c.DocumentoID)} title="Eliminar"
                                                        style={{ width: 30, height: 30, borderRadius: 7, border: `1.5px solid ${C.danger}20`, background: `${C.danger}0d`, color: C.danger, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                                                        <FaTrash size={12} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>

                    {/* ── PAGINACIÓN ── */}
                    {!loading && !error && (
                        <Paginacion
                            paginaActual={paginaSegura}
                            totalPaginas={totalPaginas}
                            totalItems={totalItems}
                            itemsPorPagina={itemsPorPagina}
                            onCambiarPagina={handleCambiarPagina}
                            onCambiarItemsPorPagina={handleCambiarItemsPorPagina}
                            desde={desde}
                            hasta={hasta}
                        />
                    )}
                </div>
            </div>

            <DetailModal
                show={showDetailModal}
                onClose={() => setShowDetailModal(false)}
                cliente={selectedCliente}
                onEdit={(c) => { setSelectedCliente(c); setShowForm(true); }}
            />
        </>
    );
};

export default Clientes;