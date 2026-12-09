import { useState, useEffect, useMemo } from 'react';
import { getVentas, createVenta } from '../services/ventasService';
import { toast } from '../../../shared/utils/toast';

export const esVentaAnulada = (v) => String(v?.estado || '').toLowerCase() === 'anulada';

export function useVentas() {
  const [ventas, setVentas] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [estadoFilter, setEstadoFilter] = useState('Todos');
  const [mostrarAnuladas, setMostrarAnuladas] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [detailModal, setDetailModal] = useState({ isOpen: false, data: null });
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  const fetchVentas = () => {
    setIsLoading(true);
    setLoadError(null);
    return getVentas()
      .then((data) => setVentas(Array.isArray(data) ? data : []))
      .catch((error) => {
        setVentas([]);
        setLoadError(error?.message || 'No se pudieron cargar las ventas');
      })
      .finally(() => setIsLoading(false));
  };

  useEffect(() => {
    fetchVentas();
  }, []);

  const handleCreate = async (payload) => {
    setIsSaving(true);
    try {
      const created = await createVenta(payload);
      setVentas((prev) => [created, ...prev]);
      setShowModal(false);
      toast.success(`Venta #${created.id_venta} registrada correctamente`);
    } catch (error) {
      toast.error(error?.data?.message || error?.message || 'No se pudo registrar la venta');
    } finally {
      setIsSaving(false);
    }
  };

  const filteredVentas = useMemo(() => {
    return ventas.filter((v) => {
      if (!mostrarAnuladas && esVentaAnulada(v)) return false;
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        String(v.id_venta).toLowerCase().includes(q) ||
        String(v.id_pedido || '').toLowerCase().includes(q) ||
        String(v.id_cliente).toLowerCase().includes(q) ||
        (v.cliente_nombre || '').toLowerCase().includes(q) ||
        (v.medio_pago || '').toLowerCase().includes(q);
      const isTodosEstado = estadoFilter === 'Todos' || estadoFilter === 'Todos los estados';
      const matchesEstado = isTodosEstado || String(v.estado).toLowerCase() === String(estadoFilter).toLowerCase();
      return matchesSearch && matchesEstado;
    });
  }, [ventas, searchQuery, estadoFilter, mostrarAnuladas]);

  return {
    mostrarAnuladas,
    setMostrarAnuladas,
    ventas: filteredVentas,
    rawVentas: ventas,
    searchQuery,
    setSearchQuery,
    estadoFilter,
    setEstadoFilter,
    showModal,
    setShowModal,
    isSaving,
    handleCreate,
    detailModal,
    setDetailModal,
    isLoading,
    loadError,
    refetch: fetchVentas,
  };
}
