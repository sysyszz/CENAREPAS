import { useState, useMemo, useEffect } from 'react';
import { ClipboardList, CheckCircle, Truck, DollarSign } from 'lucide-react';
import { usePedidos, esFinalizado } from '../hooks/usePedidos';
import { getClientes } from '../../clientes/services/clientesService';
import { getUsuarios } from '../../usuarios/services/usuariosService';
import { getSedes } from '../../sedes/services/sedesService';
import { DataTable } from '../../../shared/components/DataTable';
import { RowActions } from '../../../shared/components/RowActions';
import { PedidoFormModal } from '../components/PedidoFormModal';
import ConfirmDialog from '../../../shared/components/ConfirmDialog';
import DetailModal from '../../../shared/components/DetailModal';
import PageHeader from '../../../shared/components/PageHeader';
import { MetricCard } from '../../../shared/components/MetricCard';
import { usePermissions } from '../../../shared/contexts/PermissionContext';
import EstadoBadge from '../../../shared/ui/EstadoBadge';
import { CustomSelect } from '../../../shared/components/CustomSelect';
import ErrorBanner from '../../../shared/components/ErrorBanner';
import { exportToPdf } from '../../../shared/utils/exportToPdf';
import { exportToExcel } from '../../../shared/utils/exportToExcel';

// La columna Estado siempre va de última, aunque se agreguen columnas nuevas.
const conEstadoAlFinal = (columns) => [
  ...columns.filter((c) => c.key !== 'estado'),
  ...columns.filter((c) => c.key === 'estado'),
];

const formatFecha = (val) => {
  if (!val) return 'Por definir';
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? String(val) : d.toLocaleDateString('es-CO');
};

const ESTADOS_DISPONIBLES = {
  Pendiente: ['Pendiente', 'En proceso', 'Entregado', 'Anulado'],
  'En proceso': ['En proceso', 'Entregado', 'Anulado'],
};

const ESTADO_STATUS_MAP = {
  pendiente: { label: 'Pendiente', color: 'warning' },
  'en proceso': { label: 'En proceso', color: 'info' },
  entregado: { label: 'Entregado', color: 'success' },
  anulado: { label: 'Anulado', color: 'destructive' },
};

export default function PedidosPage() {
  const { can } = usePermissions();
  const {
    rawPedidos,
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
    refetch,
    handleSave,
    handleDelete,
    handleRequestStatusChange,
    handleConfirmStatusChange,
  } = usePedidos();

  const [selectedPedido, setSelectedPedido] = useState(null);
  const [clientes, setClientes] = useState([]);
  const [usuarios, setUsuarios] = useState([]);
  const [sedes, setSedes] = useState([]);

  useEffect(() => {
    getClientes().then((data) => {
      if (Array.isArray(data)) setClientes(data);
    }).catch(() => {});
    getUsuarios().then((data) => {
      if (Array.isArray(data)) setUsuarios(data);
    }).catch(() => {});
    getSedes().then((data) => {
      if (Array.isArray(data)) setSedes(data);
    }).catch(() => {});
  }, []);

  const clientesNames = useMemo(
    () => Object.fromEntries(clientes.map((c) => [c.id_cliente, c.nombre])),
    [clientes]
  );

  const usuariosNames = useMemo(
    () => Object.fromEntries(usuarios.map((u) => [u.id_usuario, u.nombre])),
    [usuarios]
  );

  const sedesNames = useMemo(
    () => Object.fromEntries(sedes.map((s) => [s.id_sede, s.nombre])),
    [sedes]
  );

  const totalPedidos = rawPedidos.length;
  const entregados = rawPedidos.filter((p) => String(p.estado).toLowerCase() === 'entregado').length;
  const enCamino = rawPedidos.filter((p) =>
    ['pendiente', 'en proceso'].includes(String(p.estado).toLowerCase())
  ).length;
  const totalFacturado = rawPedidos
    .filter((p) => String(p.estado).toLowerCase() !== 'anulado')
    .reduce((acc, p) => acc + (Number(p.valor_total) || 0), 0);

  const filteredData = useMemo(() => {
    return rawPedidos.filter((p) => {
      const q = searchQuery.toLowerCase().trim();
      const clienteNombre = (p.cliente_nombre || clientesNames[p.id_cliente] || '').toLowerCase();
      const usuarioNombre = (p.usuario_nombre || usuariosNames[p.id_usuario] || '').toLowerCase();
      const matchesSearch =
        !q ||
        String(p.id_pedido).toLowerCase().includes(q) ||
        String(p.id_cliente).toLowerCase().includes(q) ||
        clienteNombre.includes(q) ||
        usuarioNombre.includes(q) ||
        (p.observaciones || '').toLowerCase().includes(q);

      const isTodosEstado = estadoFilter === 'Todos' || estadoFilter === 'Todos los estados';
      const matchesEstado =
        isTodosEstado || String(p.estado).toLowerCase() === estadoFilter.toLowerCase();

      return matchesSearch && matchesEstado;
    });
  }, [rawPedidos, searchQuery, estadoFilter, clientesNames, usuariosNames]);

  const columns = useMemo(
    () => conEstadoAlFinal([
      {
        key: 'id_pedido',
        label: 'ID',
        render: (value) => <span className="font-mono font-medium text-xs">#{value}</span>,
      },
      {
        key: 'id_cliente',
        label: 'Cliente',
        render: (value, p) => (
          <span className="font-semibold text-foreground">
            {p.cliente_nombre || clientesNames[value] || `Cliente #${value}`}
          </span>
        ),
      },
      {
        key: 'id_sede',
        label: 'Sede',
        render: (value, p) => (
          <span className="text-muted-foreground text-xs">
            {p.sede_nombre || sedesNames[value] || `Sede #${value}`}
          </span>
        ),
      },
      {
        key: 'id_usuario',
        label: 'Asesor',
        render: (value, p) => (
          <span className="text-muted-foreground text-xs">
            {p.usuario_nombre || usuariosNames[value] || `Usuario #${value}`}
          </span>
        ),
      },
      {
        key: 'fecha_pedido',
        label: 'Fecha Pedido',
        render: (value) => <span className="text-muted-foreground text-xs">{formatFecha(value)}</span>,
      },
      {
        key: 'fecha_entrega',
        label: 'Fecha Entrega',
        render: (value) => <span className="text-muted-foreground text-xs">{formatFecha(value)}</span>,
      },
      {
        key: 'valor_total',
        label: 'Valor Total',
        render: (value) => (
          <span className="font-semibold text-primary">
            ${Number(value || 0).toLocaleString('es-CO')}
          </span>
        ),
      },
      {
        key: 'estado',
        label: 'Estado',
        render: (value, pedido) => {
          const opciones = ESTADOS_DISPONIBLES[value];
          if (opciones && can('pedidos', 'cambiar_estado')) {
            return (
              <select
                aria-label={`Estado del pedido #${pedido.id_pedido}`}
                value={value}
                onChange={(e) => handleRequestStatusChange(pedido, e.target.value)}
                className="h-8 rounded-lg border border-border bg-card px-2.5 text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 cursor-pointer"
              >
                {opciones.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            );
          }
          return <EstadoBadge value={value} statusMap={ESTADO_STATUS_MAP} />;
        },
      },
      {
        key: 'acciones',
        label: 'Acciones',
        render: (_, pedido) => (
          <RowActions
            onView={() => setDetailModal({ isOpen: true, data: pedido })}
            onEdit={() => {
              setSelectedPedido(pedido);
              setShowModal(true);
            }}
            editDisabled={!can('pedidos', 'editar') || esFinalizado(pedido)}
            onDelete={() =>
              setDeleteDialog({
                isOpen: true,
                id: pedido.id_pedido,
                nombre: `Pedido #${pedido.id_pedido}`,
              })
            }
            deleteDisabled={!can('pedidos', 'anular') || esFinalizado(pedido)}
            deleteTitle={String(pedido.estado).toLowerCase() === 'entregado' ? 'Gestionar anulación desde Ventas' : 'Anular pedido'}
          />
        ),
      },
    ]),
    [can, clientesNames, sedesNames, usuariosNames, setDetailModal, setShowModal, setDeleteDialog, handleRequestStatusChange]
  );

  const handleExportPdf = () => {
    exportToPdf({
      data: filteredData,
      columns: [
        { header: 'ID', key: 'id_pedido' },
        {
          header: 'Cliente',
          accessor: (p) => p.cliente_nombre || clientesNames[p.id_cliente] || `Cliente #${p.id_cliente}`,
        },
        {
          header: 'Sede Despacho',
          accessor: (p) => p.sede_nombre || sedesNames[p.id_sede] || `Sede #${p.id_sede}`,
        },
        { header: 'Fecha Entrega', accessor: (p) => formatFecha(p.fecha_entrega) },
        {
          header: 'Valor Total',
          accessor: (p) => `$${Number(p.valor_total || 0).toLocaleString('es-CO')}`,
        },
        { header: 'Estado', key: 'estado' },
      ],
      title: 'Reporte de Pedidos de Clientes',
      subtitle: 'Órdenes de pedido, sedes de despacho y estado de entrega en CENAREPAS',
    });
  };

  const handleExportExcel = () => {
    exportToExcel({
      data: filteredData,
      columns: [
        { header: 'ID Pedido', key: 'id_pedido', align: 'center' },
        {
          header: 'Cliente Solicitante',
          accessor: (p) => p.cliente_nombre || clientesNames[p.id_cliente] || `Cliente #${p.id_cliente}`,
        },
        {
          header: 'Sede de Despacho',
          accessor: (p) => p.sede_nombre || sedesNames[p.id_sede] || `Sede #${p.id_sede}`,
        },
        { header: 'Fecha Estimada Entrega', accessor: (p) => formatFecha(p.fecha_entrega), align: 'center' },
        {
          header: 'Valor Total ($)',
          accessor: (p) => `$${Number(p.valor_total || 0).toLocaleString('es-CO')}`,
          align: 'right',
        },
        { header: 'Estado', key: 'estado', align: 'center' },
        { header: 'Observaciones', key: 'observaciones' },
      ],
      title: 'Reporte de Pedidos de Clientes',
      subtitle: 'Órdenes de pedido, sedes de despacho y estado de entrega en CENAREPAS',
      sheetName: 'Pedidos',
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pedidos de Clientes"
        subtitle="Despachos y pedidos para cadenas, supermercados y distribución de Masarepas"
        addLabel="Nuevo Pedido"
        addDisabled={!can('pedidos', 'crear')}
        onAdd={() => {
          setSelectedPedido(null);
          setShowModal(true);
        }}
        onExportPdf={handleExportPdf}
        onExportExcel={handleExportExcel}
      />

      {/* Tarjetas de Consolidado */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 items-stretch">
        <MetricCard index={0} title="Total Pedidos" value={totalPedidos} icon={ClipboardList} variant="primary" />
        <MetricCard index={1} title="Entregados" value={entregados} icon={CheckCircle} variant="success" />
        <MetricCard index={2} title="En Proceso / Pendientes" value={enCamino} icon={Truck} variant="warning" />
        <MetricCard index={3} title="Valor Facturado" value={`$${totalFacturado.toLocaleString('es-CO')}`} icon={DollarSign} variant="accent" />
      </div>

      <ErrorBanner message={loadError} onRetry={refetch} />

      <DataTable
        columns={columns}
        data={filteredData}
        isLoading={isLoading}
        emptyIcon={ClipboardList}
        entityName="pedidos"
        isFiltered={Boolean(searchQuery || estadoFilter !== 'Todos')}
        searchPlaceholder="Buscar por número, cliente o observaciones..."
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        filters={
          <CustomSelect
            value={estadoFilter}
            onChange={(e) => setEstadoFilter(e.target.value)}
            className="w-full sm:w-52"
          >
            <option value="Todos">Todos los estados</option>
            <option value="Pendiente">Pendiente</option>
            <option value="En proceso">En proceso</option>
            <option value="Entregado">Entregado</option>
            <option value="Anulado">Anulado</option>
          </CustomSelect>
        }
      />

      <DetailModal
        isOpen={detailModal.isOpen}
        onClose={() => setDetailModal({ isOpen: false, data: null })}
        title="Detalle del Pedido de Arepas"
        fields={detailModal.data ? [
          { label: 'ID Pedido', value: `#${detailModal.data.id_pedido}` },
          { label: 'Cliente', value: detailModal.data.cliente_nombre || clientesNames[detailModal.data.id_cliente] || `Cliente #${detailModal.data.id_cliente}` },
          { label: 'Sede / Punto de Entrega', value: detailModal.data.sede_nombre || sedesNames[detailModal.data.id_sede] || `Sede #${detailModal.data.id_sede}` },
          { label: 'Asesor / Registrado por', value: detailModal.data.usuario_nombre || usuariosNames[detailModal.data.id_usuario] || `Usuario #${detailModal.data.id_usuario}` },
          { label: 'Fecha de Creación', value: formatFecha(detailModal.data.fecha_pedido) },
          { label: 'Fecha de Entrega Estimada', value: formatFecha(detailModal.data.fecha_entrega) },
          ...(detailModal.data.fecha_entregado
            ? [{ label: 'Fecha de Entrega Real', value: new Date(detailModal.data.fecha_entregado).toLocaleString('es-CO') }]
            : []),
          { label: 'Medio de Pago', value: detailModal.data.medio_pago || 'Efectivo' },
          { label: 'Valor Total', value: <span className="font-semibold text-primary">{`$${Number(detailModal.data.valor_total || 0).toLocaleString('es-CO')}`}</span> },
          ...(Number(detailModal.data.credito_saldo) > 0
            ? [{ label: 'Saldo Pendiente (Crédito)', value: <span className="font-semibold text-amber-600 dark:text-amber-400">{`$${Number(detailModal.data.credito_saldo).toLocaleString('es-CO')}`}</span> }]
            : []),
          {
            label: 'Productos del Pedido',
            value: (
              <div className="space-y-1 mt-1 text-left w-full">
                {(detailModal.data.detalles || []).map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between text-xs py-1 border-b border-border/40 last:border-0">
                    <span className="font-medium text-foreground">{item.producto_nombre || `Producto #${item.id_producto}`}</span>
                    <span className="text-muted-foreground">{item.cantidad} und x ${Number(item.precio_unitario).toLocaleString('es-CO')} = <strong className="text-primary">${Number(item.subtotal).toLocaleString('es-CO')}</strong></span>
                  </div>
                ))}
              </div>
            ),
          },
          { label: 'Observaciones', value: detailModal.data.observaciones || 'Sin observaciones' },
          { label: 'Motivo de Anulación', value: detailModal.data.motivo_anulacion || 'N/A' },
          { label: 'Estado', value: detailModal.data.estado },
        ] : []}
      />

      <PedidoFormModal
        open={showModal}
        pedido={selectedPedido}
        onSave={handleSave}
        isLoading={isSaving}
        onClose={() => {
          setShowModal(false);
          setSelectedPedido(null);
        }}
      />

      <ConfirmDialog
        isOpen={deleteDialog.isOpen}
        title="Anular Pedido"
        message={`¿Estás seguro de que deseas anular el pedido "${deleteDialog.nombre}"?`}
        confirmText="Anular"
        onConfirm={handleDelete}
        onCancel={() => setDeleteDialog({ isOpen: false, id: null, nombre: '' })}
        isLoading={isDeleting}
      />

      {/* Modal de confirmación para Cambio de Estado */}
      <ConfirmDialog
        isOpen={statusDialog.isOpen}
        title={`Cambiar Estado a ${statusDialog.nextEstado}`}
        message={
          statusDialog.nextEstado === 'Entregado'
            ? `¿Confirmas marcar el pedido #${statusDialog.pedido?.id_pedido} como Entregado? Se descontará el inventario y se registrará automáticamente en Ventas.`
            : `¿Estás seguro de que deseas cambiar el estado del pedido #${statusDialog.pedido?.id_pedido} de ${statusDialog.pedido?.estado || 'Pendiente'} a ${statusDialog.nextEstado}?`
        }
        confirmText={`Cambiar a ${statusDialog.nextEstado}`}
        confirmVariant={statusDialog.nextEstado === 'Entregado' ? 'success' : 'warning'}
        onConfirm={handleConfirmStatusChange}
        onCancel={() => setStatusDialog({ isOpen: false, pedido: null, nextEstado: '' })}
        isLoading={isUpdatingStatus}
        loadingText="Cambiando estado…"
      />
    </div>
  );
}
