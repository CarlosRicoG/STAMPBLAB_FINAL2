import axios from "axios";

import API_BASE from "../../config/api";
const API_URL = `${API_BASE}/api/estados`;


// Obtener token del localStorage
const getAuthHeaders = () => {
    const token = localStorage.getItem("token");
    return {
        headers: { Authorization: `Bearer ${token}` }
    };
};

// Obtener estados por tipo (venta, cotizacion, compra)
export const getEstadosByTipo = async (tipo) => {
    try {
        const response = await axios.get(`${API_URL}/tipo/${tipo}`, getAuthHeaders());
        return response.data;
    } catch (error) {
        console.error(`Error al obtener estados tipo ${tipo}:`, error);
        throw error;
    }
};

// Obtener solo estados de ventas
export const getEstadosVenta = async () => {
    return getEstadosByTipo('venta');
};
