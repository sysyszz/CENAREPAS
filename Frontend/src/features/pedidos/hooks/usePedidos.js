import { useState, useEffect, useMemo } from 'react';
import { getPedidos, createPedido, updatePedido, cambiarEstadoPedido, deletePedido } from '../services/pedidosService';
import { toast } from '../../../shared/utils/toast';

export const esEntregado = (pedido) => String(pedido?.estado || '').toLowerCase() === 'entregado';

export const esFinalizado = (pedido) => {
  const est = String(pedido?.estado || '').toLowerCase();
  return est === 'entregado' || est === 'anulado';
};

export function usePedidos() {
  const [pedidos, setPedidos] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [estadoFilter, setEstadoFilter] = useState('Todos');
  const [showModal, setShowModal] = useState(false);
  const [detailModal, setDetailModal] = useState({ isOpen: false, data: null });
  const [deleteDialog, setDeleteDialog] = useState({ isOpen: false, id: null, nombre: '' });
  const [statusDialog, setStatusDialog] = useState({ isOpen: false, pedido: null, nextEstado: '' });
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  const fetchPedidos = () => {
    setIsLoading(true);
    setLoadError(null);
    return getPedidos()
      .then((data) => setPedidos(Array.isArray(data) ? data : []))
      .catch((error) => {
        setPedidos([]);
        setLoadError(error?.message || 'No se pudieron cargar los pedidos');
      })
      .finally(() => setIsLoading(false));
  };

  useEffect(() => {
    fetchPedidos();
  }, []);

  const filteredPedidos = useMemo(() => {
    return pedidos.filter((p) => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        String(p.id_pedido).toLowerCase().includes(q) ||
        String(p.id_cliente).toLowerCase().includes(q) ||
        (p.cliente_nombre || '').toLowerCase().includes(q) ||
        (p.observaciones || '').toLowerCase().includes(q);
      const isTodosEstado = estadoFilter === 'Todos' || estadoFilter === 'Todos los estados';
      const matchesEstado = isTodosEstado || String(p.estado).toLowerCase() === String(estadoFilter).toLowerCase();
      return matchesSearch && matchesEstado;
    });
  }, [pedidos, searchQuery, estadoFilter]);

  const handleSave = async (formData) => {
    const actual = formData.id_pedido ? pedidos.find((p) => p.id_pedido === formData.id_pedido) : null;
    if (actual && esFinalizado(actual)) {
      toast.error(`El pedido #${formData.id_pedido} está en estado ${actual.estado} y no se puede editar`);
      setShowModal(false);
      return;
    }
    setIsSaving(true);
    try {
      if (formData.id_pedido) {
        const updated = await updatePedido(formData.id_pedido, formData);
        setPedidos((prev) =>
          prev.map((p) => (p.id_pedido === formData.id_pedido ? { ...p, ...updated } : p))
        );
        if (esEntregado(updated)) {
          toast.success(`El pedido #${formData.id_pedido} fue marcado como Entregado y registrado en Ventas`);
        } else {
          toast.success('Cambios guardados');
        }
      } else {
        const created = await createPedido(formData);
        setPedidos((prev) => [created, ...prev]);
        if (formData.estado && formData.estado !== 'Pendiente') {
          try {
            const actualizado = await cambiarEstadoPedido(created.id_pedido, formData.estado);
            setPedidos((prev) =>
              prev.map((p) => (p.id_pedido === created.id_pedido ? { ...p, ...actualizado } : p))
            );
            if (esEntregado(actualizado)) {
              toast.success(`Pedido #${created.id_pedido} creado como Entregado y registrado en Ventas`);
            } else {
              toast.success(`Pedido #${created.id_pedido} creado en estado ${actualizado?.estado || formData.estado}`);
            }
          } catch (errEstado) {
            toast.error(
              `Pedido #${created.id_pedido} creado como Pendiente, pero no pasó a ${formData.estado}: ${errEstado?.data?.message || errEstado?.message || 'revisa el stock'}`
            );
          }
        } else {
          toast.success('Pedido creado');
        }
      }
      setShowModal(false);
    } catch (error) {
      toast.error(error?.data?.message || error?.message || 'No se pudo guardar el pedido');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteDialog.id) return;
    setIsDeleting(true);
    try {
      await deletePedido(deleteDialog.id);
      await fetchPedidos();
      toast.success('Pedido anulado correctamente');
    } catch (error) {
      toast.error(error?.data?.message || error?.message || 'No se pudo anular el pedido');
    } finally {
      setIsDeleting(false);
      setDeleteDialog({ isOpen: false, id: null, nombre: '' });
    }
  };

  const handleRequestStatusChange = (pedido, nextEstado) => {
    if (!pedido || !nextEstado || nextEstado === pedido.estado) return;
    setStatusDialog({
      isOpen: true,
      pedido,
      nextEstado,
    });
  };

  const handleConfirmStatusChange = async () => {
    if (!statusDialog.pedido || !statusDialog.nextEstado) return;
    setIsUpdatingStatus(true);
    try {
      const { id_pedido } = statusDialog.pedido;
      const updated = await cambiarEstadoPedido(id_pedido, statusDialog.nextEstado);

      setPedidos((prev) =>
        prev.map((p) => (p.id_pedido === id_pedido ? { ...p, ...updated } : p))
      );

      if (esEntregado(updated)) {
        toast.success(`Pedido #${id_pedido} entregado y reflejado en Ventas`);
      } else {
        toast.success(`Estado del pedido #${id_pedido} cambiado a ${updated?.estado || statusDialog.nextEstado}`);
      }
      setStatusDialog({ isOpen: false, pedido: null, nextEstado: '' });
    } catch (error) {
      toast.error(error?.data?.message || error?.message || 'No se pudo actualizar el estado del pedido');
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  return {
    pedidos: filteredPedidos,
    rawPedidos: pedidos,
    searchQuery,
    setSearchQuery,
    estadoFilter,
    setEstadoFilter,
    showModal,
    setShowModal,
    detailModal,
    setDetailModal,
    deleteDialog,
    setDeleteDialog,
    statusDialog,
    setStatusDialog,
    isDeleting,
    isSaving,
    isUpdatingStatus,
    isLoading,
    loadError,
    refetch: fetchPedidos,
    handleSave,
    handleDelete,
    handleRequestStatusChange,
    handleConfirmStatusChange,
  };
}
