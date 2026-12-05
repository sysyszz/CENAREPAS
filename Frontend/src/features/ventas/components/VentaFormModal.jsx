import { useState, useEffect, useMemo } from 'react';
import { Plus, Trash2, ShoppingBag } from 'lucide-react';
import { Combobox } from '../../../shared/ui/Combobox';
import { StepperModal } from '../../../shared/components/StepperModal';
import { getOpciones, getOpcionesComo } from '../../../shared/services/opciones';

export function VentaFormModal({ open, onClose, onSave, isLoading = false }) {
  const [idCliente, setIdCliente] = useState('');
  const [idSede, setIdSede] = useState('');
  const [medioPago, setMedioPago] = useState('Efectivo');

  const [clientes, setClientes] = useState([]);
  const [sedes, setSedes] = useState([]);
  const [mediosPago, setMediosPago] = useState([]);
  const [availableProductos, setAvailableProductos] = useState([]);

  const [detalles, setDetalles] = useState([]);
  const [selectedProductoId, setSelectedProductoId] = useState('');
  const [cantidadProducto, setCantidadProducto] = useState('');
  const [precioUnitario, setPrecioUnitario] = useState('');

  const [errors, setErrors] = useState({});
  const [currentStep, setCurrentStep] = useState(0);

  useEffect(() => {
    if (!open) return;
    getOpcionesComo('clientes', 'id_cliente').then((data) => {
      if (Array.isArray(data)) setClientes(data);
    }).catch(() => {});
    getOpcionesComo('sedes', 'id_sede').then((data) => {
      if (Array.isArray(data)) setSedes(data);
    }).catch(() => {});
    getOpciones('medios-pago').then((data) => {
      if (Array.isArray(data)) setMediosPago(data);
    }).catch(() => {});
    getOpcionesComo('productos', 'id_producto').then((data) => {
      if (Array.isArray(data)) setAvailableProductos(data);
    }).catch(() => {});
  }, [open]);

  useEffect(() => {
    if (selectedProductoId) {
      const prod = availableProductos.find((p) => String(p.id_producto) === String(selectedProductoId));
      setPrecioUnitario(prod ? String(prod.precio_venta || '') : '');
    } else {
      setPrecioUnitario('');
    }
  }, [selectedProductoId, availableProductos]);

  useEffect(() => {
    if (open) {
      setCurrentStep(0);
      setIdCliente('');
      setIdSede('');
      setMedioPago('Efectivo');
      setDetalles([]);
      setSelectedProductoId('');
      setCantidadProducto('');
      setPrecioUnitario('');
      setErrors({});
    }
  }, [open]);

  useEffect(() => {
    if (open && !idCliente && clientes.length > 0) {
      setIdCliente(String(clientes[0].id_cliente));
    }
  }, [open, idCliente, clientes]);

  useEffect(() => {
    if (open && !idSede && sedes.length > 0) {
      setIdSede(String(sedes[0].id_sede));
    }
  }, [open, idSede, sedes]);

  const valorTotalCalculado = useMemo(
    () => detalles.reduce((acc, item) => acc + (Number(item.subtotal) || 0), 0),
    [detalles]
  );

  const handleAddDetalle = () => {
    const prod = availableProductos.find((p) => String(p.id_producto) === String(selectedProductoId));
    const cant = Math.floor(Number(cantidadProducto));
    if (!prod || !Number.isFinite(cant) || cant < 1) return;

    const unitPrice = Number(prod.precio_venta || 0);
    const stockDisponible = Number(prod.stock_actual || 0);
    if (cant > stockDisponible) {
      setErrors((prev) => ({
        ...prev,
        detalles: `Stock insuficiente para ${prod.nombre} (disponible: ${stockDisponible})`,
      }));
      return;
    }

    const subtotal = cant * unitPrice;
    const existingIndex = detalles.findIndex((d) => String(d.id_producto) === String(selectedProductoId));
    if (existingIndex >= 0) {
      const updated = [...detalles];
      updated[existingIndex] = {
        ...updated[existingIndex],
        cantidad: cant,
        precio_unitario: unitPrice,
        subtotal,
      };
      setDetalles(updated);
    } else {
      setDetalles([
        ...detalles,
        {
          id_producto: prod.id_producto,
          nombre_producto: prod.nombre,
          cantidad: cant,
          precio_unitario: unitPrice,
          subtotal,
        },
      ]);
    }

    setSelectedProductoId('');
    setCantidadProducto('');
    setPrecioUnitario('');
    setErrors((prev) => ({ ...prev, detalles: null }));
  };

  const handleRemoveDetalle = (idProducto) => {
    setDetalles((prev) => prev.filter((d) => d.id_producto !== idProducto));
  };

  const validateStep1 = () => {
    const errs = {};
    if (!idCliente) errs.idCliente = 'Debes seleccionar un cliente';
    if (!idSede) errs.idSede = 'Debes seleccionar una sede';
    if (!medioPago) errs.medioPago = 'Debes seleccionar el medio de pago';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const validateStep2 = () => {
    const errs = {};
    if (detalles.length === 0) {
      errs.detalles = 'Debes agregar al menos un producto a la venta';
    }
    setErrors((prev) => ({ ...prev, ...errs }));
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = () => {
    if (!validateStep1()) {
      setCurrentStep(0);
      return;
    }
    if (!validateStep2()) {
      setCurrentStep(1);
      return;
    }

    onSave?.({
      id_cliente: Number(idCliente),
      id_sede: Number(idSede),
      medio_pago: medioPago,
      detalles: detalles.map((d) => ({ id_producto: d.id_producto, cantidad: d.cantidad })),
    });
  };

  const opcionesMedioPago = (mediosPago.length > 0 ? mediosPago : [
    { id: 'Efectivo', nombre: 'Efectivo' },
    { id: 'Tarjeta', nombre: 'Tarjeta' },
    { id: 'Transferencia', nombre: 'Transferencia' },
  ]).map((m) => ({ value: m.id, label: m.nombre }));

  const steps = [
    {
      id: 'datos',
      title: 'Información de la Venta',
      description: 'Selecciona cliente, sede y medio de pago',
      validate: validateStep1,
      content: (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-4">
            <div>
              <label htmlFor="venta_id_cliente" className="block mb-1.5 text-xs sm:text-sm font-bold text-foreground">
                Cliente <span className="text-destructive font-bold ml-0.5">*</span>
              </label>
              <Combobox
                id="venta_id_cliente"
                name="id_cliente"
                value={idCliente}
                onChange={(e) => {
                  setIdCliente(e.target.value);
                  if (errors.idCliente) setErrors((prev) => ({ ...prev, idCliente: null }));
                }}
                options={clientes.map((c) => ({ value: String(c.id_cliente), label: c.nombre }))}
              />
              {errors.idCliente && <p className="text-xs text-destructive mt-1">{errors.idCliente}</p>}
            </div>

            <div>
              <label htmlFor="venta_id_sede" className="block mb-1.5 text-xs sm:text-sm font-bold text-foreground">
                Sede <span className="text-destructive font-bold ml-0.5">*</span>
              </label>
              <Combobox
                id="venta_id_sede"
                name="id_sede"
                value={idSede}
                onChange={(e) => {
                  setIdSede(e.target.value);
                  if (errors.idSede) setErrors((prev) => ({ ...prev, idSede: null }));
                }}
                options={sedes.map((s) => ({ value: String(s.id_sede), label: s.nombre }))}
              />
              {errors.idSede && <p className="text-xs text-destructive mt-1">{errors.idSede}</p>}
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="venta_medio_pago" className="block mb-1.5 text-xs sm:text-sm font-bold text-foreground">
                Medio de Pago <span className="text-destructive font-bold ml-0.5">*</span>
              </label>
              <Combobox
                id="venta_medio_pago"
                name="medio_pago"
                value={medioPago}
                onChange={(e) => {
                  setMedioPago(e.target.value);
                  if (errors.medioPago) setErrors((prev) => ({ ...prev, medioPago: null }));
                }}
                options={opcionesMedioPago}
              />
              {errors.medioPago && <p className="text-xs text-destructive mt-1">{errors.medioPago}</p>}
            </div>
          </div>

          <div className="p-3.5 bg-muted/40 border border-border/60 rounded-xl text-xs text-muted-foreground flex items-start gap-2.5">
            <ShoppingBag className="size-4 text-primary shrink-0 mt-0.5" />
            <p>
              Al guardar la venta, los precios se validan con el catálogo real y se descuenta automáticamente el inventario de los productos vendidos.
            </p>
          </div>
        </div>
      ),
    },
    {
      id: 'productos',
      title: 'Productos de la Venta',
      description: 'Agrega los productos vendidos y verifica el total',
      validate: validateStep2,
      content: (
        <div className="space-y-4">
          <div className="space-y-3 p-4 rounded-xl border border-border bg-muted/20">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <div className="sm:col-span-5">
                <Combobox
                  id="detalle_venta_id_producto"
                  aria-label="Seleccionar producto para venta"
                  placeholder="Seleccionar producto..."
                  value={selectedProductoId}
                  onChange={(e) => setSelectedProductoId(e.target.value)}
                  options={[
                    { value: '', label: 'Seleccionar producto...' },
                    ...availableProductos.map((prod) => ({
                      value: String(prod.id_producto),
                      label: `${prod.nombre} ($${Number(prod.precio_venta).toLocaleString('es-CO')} · Stock: ${Number(prod.stock_actual)})`,
                    })),
                  ]}
                />
              </div>

              <div className="sm:col-span-3">
                <input
                  id="detalle_venta_cantidad"
                  type="number"
                  min="1"
                  step="1"
                  placeholder="Cantidad"
                  value={cantidadProducto}
                  onChange={(e) => setCantidadProducto(e.target.value)}
                  className="w-full h-10 px-3 border border-border bg-input-background rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 font-mono"
                />
              </div>

              <div className="sm:col-span-3">
                <input
                  id="detalle_venta_precio_unitario"
                  type="number"
                  readOnly
                  placeholder="Precio ($)"
                  value={precioUnitario}
                  className="w-full h-10 px-3 border border-border bg-muted/40 rounded-xl text-xs sm:text-sm font-mono text-muted-foreground"
                />
              </div>

              <div className="sm:col-span-1">
                <button
                  type="button"
                  onClick={handleAddDetalle}
                  disabled={!selectedProductoId || !cantidadProducto || Number(cantidadProducto) <= 0}
                  className="w-full h-10 bg-primary text-primary-foreground rounded-xl hover:opacity-90 disabled:opacity-50 text-xs font-semibold flex items-center justify-center transition-opacity cursor-pointer shadow-xs"
                  title="Agregar producto"
                >
                  <Plus className="size-4" />
                </button>
              </div>
            </div>

            {detalles.length > 0 ? (
              <div className="divide-y divide-border border border-border rounded-xl bg-card overflow-hidden max-h-44 overflow-y-auto custom-scrollbar">
                <div className="grid grid-cols-12 gap-2 p-2 bg-muted/60 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider sticky top-0 bg-card">
                  <div className="col-span-5">Producto</div>
                  <div className="col-span-2 text-center">Cant.</div>
                  <div className="col-span-2 text-right">P. Unitario</div>
                  <div className="col-span-2 text-right">Subtotal</div>
                  <div className="col-span-1 text-center">Quitar</div>
                </div>
                {detalles.map((d) => (
                  <div key={d.id_producto} className="grid grid-cols-12 gap-2 p-2.5 text-xs items-center">
                    <div className="col-span-5 font-medium text-foreground truncate">{d.nombre_producto}</div>
                    <div className="col-span-2 text-center text-muted-foreground">{d.cantidad} und</div>
                    <div className="col-span-2 text-right font-mono">${Number(d.precio_unitario).toLocaleString('es-CO')}</div>
                    <div className="col-span-2 text-right font-semibold font-mono text-primary">${Number(d.subtotal).toLocaleString('es-CO')}</div>
                    <div className="col-span-1 text-center">
                      <button
                        type="button"
                        onClick={() => handleRemoveDetalle(d.id_producto)}
                        className="text-muted-foreground hover:text-destructive p-1 rounded-md transition-colors cursor-pointer"
                        title="Eliminar producto"
                      >
                        <Trash2 className="size-3.5 mx-auto" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-3 border border-dashed border-border rounded-xl text-xs text-muted-foreground">
                No hay productos agregados en esta venta.
              </div>
            )}
            {errors.detalles && <p className="text-xs text-destructive">{errors.detalles}</p>}
          </div>

          <div className="flex items-center justify-between p-3.5 rounded-xl bg-primary/10 border border-primary/20">
            <span className="text-xs sm:text-sm font-semibold text-foreground">Total de la Venta:</span>
            <span className="text-base sm:text-lg font-bold font-mono text-primary">
              ${valorTotalCalculado.toLocaleString('es-CO')}
            </span>
          </div>
        </div>
      ),
    },
  ];

  return (
    <StepperModal
      isOpen={open}
      onClose={onClose}
      onSubmit={handleSubmit}
      category="Ventas"
      title="Nueva Venta"
      subtitle="Registra una venta directa con clientes, productos y precios reales"
      steps={steps}
      currentStep={currentStep}
      onStepChange={setCurrentStep}
      submitLabel="Registrar Venta"
      isLoading={isLoading}
      isDirty={detalles.length > 0}
    />
  );
}

export default VentaFormModal;

