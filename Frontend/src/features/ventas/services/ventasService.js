// ventasService.js - Servicio para la gestión de ventas en Masarepas
import { api, apiBlob } from '../../../shared/services/api.js';

export const getVentas = async () => {
  return api.get('/ventas?incluir_anuladas=1');
};

export const createVenta = async (venta) => {
  return api.post('/ventas', venta);
};

export const anularVenta = async (idVenta) => {
  return api.post(`/ventas/${idVenta}/anular`);
};

export const restaurarVenta = async (idVenta) => {
  return api.post(`/ventas/${idVenta}/restaurar`);
};

export const obtenerUrlComprobante = async (idVenta) => {
  const enlace = await api.get(`/ventas/${idVenta}/comprobante`);
  if (enlace?.tipo === 'local') {
    const blob = await apiBlob(`/ventas/${idVenta}/comprobante/archivo`);
    return { url: URL.createObjectURL(blob), local: true };
  }
  return { url: enlace?.url, local: false };
};
