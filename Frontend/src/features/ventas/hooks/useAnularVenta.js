import { useCallback, useState } from 'react';
import { anularVenta, restaurarVenta } from '../services/ventasService';
import { toast } from '../../../shared/utils/toast';

/**
 * Maneja la anulación temporal (reversible) y restauración de ventas
 * con confirmación y actualización inmediata de la lista.
 */
export function useAnularVenta(onActualizada) {
  const [dialogo, setDialogo] = useState({ isOpen: false, accion: null, venta: null });
  const [enviando, setEnviando] = useState(false);

  const abrirAnular = useCallback((venta) => {
    setDialogo({ isOpen: true, accion: 'anular', venta });
  }, []);

  const abrirRestaurar = useCallback((venta) => {
    setDialogo({ isOpen: true, accion: 'restaurar', venta });
  }, []);

  const cerrar = useCallback(() => {
    if (!enviando) {
      setDialogo({ isOpen: false, accion: null, venta: null });
    }
  }, [enviando]);

  const confirmar = async () => {
    const { accion, venta } = dialogo;
    if (!venta || !accion) return;

    setEnviando(true);
    try {
      if (accion === 'anular') {
        await anularVenta(venta.id_venta);
        toast.success(`Venta #${venta.id_venta} anulada. El inventario fue devuelto.`);
      } else {
        await restaurarVenta(venta.id_venta);
        toast.success(`Venta #${venta.id_venta} restaurada. El inventario fue descontado nuevamente.`);
      }
      setDialogo({ isOpen: false, accion: null, venta: null });
      await onActualizada?.();
    } catch (err) {
      toast.error(
        err?.data?.message ||
        err?.message ||
        (accion === 'anular' ? 'No se pudo anular la venta' : 'No se pudo restaurar la venta')
      );
    } finally {
      setEnviando(false);
    }
  };

  return {
    dialogo,
    enviando,
    abrirAnular,
    abrirRestaurar,
    cerrar,
    confirmar,
  };
}
