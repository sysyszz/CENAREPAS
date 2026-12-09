import { XCircle, RotateCcw } from 'lucide-react';

const anularClass =
  'inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-semibold text-destructive hover:bg-destructive/10 transition-all duration-150 cursor-pointer';

const restaurarClass =
  'inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-semibold text-[#5A7A3A] dark:text-[#AEC094] hover:bg-[#5A7A3A]/15 transition-all duration-150 cursor-pointer';

/**
 * Acción por fila en Ventas: "Anular" si está vigente, o "Restaurar" si está Anulada.
 */
export default function AnularVentaButton({ venta, onAnular, onRestaurar }) {
  const estaAnulada = String(venta?.estado || '').toLowerCase() === 'anulada';

  if (estaAnulada) {
    return (
      <button
        type="button"
        onClick={() => onRestaurar(venta)}
        className={restaurarClass}
        title="Restaurar venta"
        aria-label={`Restaurar venta #${venta?.id_venta}`}
      >
        <RotateCcw className="w-3.5 h-3.5 shrink-0" />
        <span>Restaurar</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onAnular(venta)}
      className={anularClass}
      title="Anular venta"
      aria-label={`Anular venta #${venta?.id_venta}`}
    >
      <XCircle className="w-3.5 h-3.5 shrink-0" />
      <span>Anular</span>
    </button>
  );
}
