import fs from 'fs';
import { query } from '../config/db.js';
import { enTransaccion } from '../utils/transaccion.js';
import { badRequest, conflict, notFound } from '../utils/httpError.js';
import { enteroPositivo, normalizarMedioPago } from '../utils/normalizar.js';
import { cloudinaryConfigurado } from '../utils/almacenamiento.js';
import { archivoComprobante, urlTemporalComprobante } from '../middlewares/comprobante.middleware.js';
import { invalidarCacheDashboard } from '../utils/dashboardCache.js';

/**
 * Consulta completa de ventas desde la tabla real `venta` y `detalle_venta`.
 */
const SELECT_VENTA = `
  SELECT v.id_venta,
         v.id_pedido,
         v.id_sede,
         v.id_cliente,
         v.id_usuario,
         v.fecha_venta,
         v.valor_total,
         v.medio_pago,
         v.comprobante_url,
         CASE
           WHEN v.estado = 'Anulada' THEN 'Anulada'
           WHEN cr.id_credito IS NOT NULL AND cr.estado = 'Activo' AND cr.saldo_pendiente > 0 THEN 'Pendiente'
           WHEN cr.id_credito IS NOT NULL AND cr.estado = 'Pagado' THEN 'Pagada'
           ELSE v.estado
         END AS estado,
         p.fecha_entregado,
         p.fecha_anulacion,
         p.motivo_anulacion,
         COALESCE(cr.saldo_pendiente, 0) AS saldo_pendiente,
         s.nombre AS sede_nombre,
         c.nombre AS cliente_nombre,
         u.nombre AS usuario_nombre,
         COALESCE(
           json_agg(
             json_build_object(
               'id_detalle_venta', dv.id_detalle_venta,
               'id_producto', dv.id_producto,
               'producto_nombre', pr.nombre,
               'cantidad', dv.cantidad,
               'precio_unitario', dv.precio_unitario,
               'subtotal', dv.subtotal
             ) ORDER BY dv.id_detalle_venta
           ) FILTER (WHERE dv.id_detalle_venta IS NOT NULL),
           '[]'
         ) AS detalles
  FROM venta v
  LEFT JOIN pedido p ON p.id_pedido = v.id_pedido
  LEFT JOIN credito cr ON cr.id_pedido = v.id_pedido
  LEFT JOIN sede s ON v.id_sede = s.id_sede
  LEFT JOIN cliente c ON v.id_cliente = c.id_cliente
  LEFT JOIN usuario u ON v.id_usuario = u.id_usuario
  LEFT JOIN detalle_venta dv ON v.id_venta = dv.id_venta
  LEFT JOIN producto pr ON dv.id_producto = pr.id_producto`;

const GROUP_VENTA = 'GROUP BY v.id_venta, p.id_pedido, cr.id_credito, s.id_sede, c.id_cliente, u.id_usuario';

async function comprobanteDeVenta(id) {
  if (!/^\d+$/.test(String(id))) throw notFound('Venta no encontrada');
  const res = await query('SELECT comprobante_url FROM venta WHERE id_venta = $1', [id]);
  if (!res.rows[0]) throw notFound('Venta no encontrada');
  const nombre = String(res.rows[0].comprobante_url || '').split('/').pop();
  const archivo = archivoComprobante(nombre);
  return archivo ? { nombre, ruta: archivo.ruta } : null;
}

function normalizarDetallesVenta(detalles) {
  if (!Array.isArray(detalles) || detalles.length === 0) {
    throw badRequest('La venta debe tener al menos un producto');
  }
  const porProducto = new Map();
  for (const d of detalles) {
    const id = enteroPositivo(d.id_producto, 'id_producto');
    const cantidad = enteroPositivo(d.cantidad, 'La cantidad');
    porProducto.set(id, (porProducto.get(id) || 0) + cantidad);
  }
  return [...porProducto.entries()].map(([id_producto, cantidad]) => ({ id_producto, cantidad }));
}

export class VentasService {
  /**
   * Registra en `venta` y `detalle_venta` un pedido que está en estado `Entregado`.
   * Es idempotente: si ya existe una venta para `id_pedido`, devuelve su `id_venta`
   * sin crear duplicados.
   */
  static async registrarDesdePedido(db, idPedido) {
    const pedidoRes = await db.query('SELECT * FROM pedido WHERE id_pedido = $1 FOR UPDATE', [idPedido]);
    const pedido = pedidoRes.rows[0];
    if (!pedido) throw notFound('Pedido no encontrado');

    const existente = await db.query(
      'SELECT id_venta FROM venta WHERE id_pedido = $1 ORDER BY id_venta LIMIT 1 FOR UPDATE',
      [idPedido]
    );
    if (existente.rows[0]) return existente.rows[0].id_venta;

    const creditoRes = await db.query(
      'SELECT estado, saldo_pendiente FROM credito WHERE id_pedido = $1',
      [idPedido]
    );
    const credito = creditoRes.rows[0];
    const estadoVenta =
      credito && credito.estado === 'Activo' && Number(credito.saldo_pendiente) > 0
        ? 'Pendiente'
        : 'Pagada';

    const medioPago = normalizarMedioPago(pedido.medio_pago) || 'Efectivo';
    const ventaRes = await db.query(
      `INSERT INTO venta (id_sede, id_cliente, id_usuario, id_pedido, fecha_venta, valor_total, medio_pago, comprobante_url, estado)
       VALUES ($1, $2, $3, $4, COALESCE($5, NOW()), $6, $7, $8, $9)
       RETURNING id_venta`,
      [
        pedido.id_sede,
        pedido.id_cliente,
        pedido.id_usuario,
        pedido.id_pedido,
        pedido.fecha_entregado,
        pedido.valor_total,
        medioPago,
        pedido.comprobante_url || null,
        estadoVenta,
      ]
    );
    const idVenta = ventaRes.rows[0].id_venta;

    await db.query(
      `INSERT INTO detalle_venta (id_venta, id_producto, cantidad, precio_unitario, subtotal)
       SELECT $1, id_producto, cantidad, precio_unitario, subtotal
       FROM detalle_pedido
       WHERE id_pedido = $2
       ORDER BY id_detalle_pedido`,
      [idVenta, idPedido]
    );

    return idVenta;
  }

  /**
   * Refleja en `venta` cualquier pedido ya marcado como `Entregado` que aún no
   * tenga venta asociada, sin generar duplicados.
   */
  static async sincronizarPedidosEntregados() {
    await enTransaccion(async (db) => {
      const pendientes = await db.query(
        `SELECT p.id_pedido
         FROM pedido p
         WHERE p.estado = 'Entregado'
           AND NOT EXISTS (SELECT 1 FROM venta v WHERE v.id_pedido = p.id_pedido)
         ORDER BY p.id_pedido`
      );
      for (const row of pendientes.rows) {
        await this.registrarDesdePedido(db, row.id_pedido);
      }
    });
  }

  static async getAll({ incluirAnuladas = true } = {}) {
    await this.sincronizarPedidosEntregados();
    const filtro = incluirAnuladas ? '' : "WHERE v.estado <> 'Anulada'";
    const res = await query(
      `${SELECT_VENTA} ${filtro} ${GROUP_VENTA} ORDER BY v.fecha_venta DESC, v.id_venta DESC`
    );
    return res.rows;
  }

  static async getById(id, { incluirAnuladas = true } = {}) {
    if (!/^\d+$/.test(String(id))) return null;
    const filtroAnuladas = incluirAnuladas ? '' : "AND v.estado <> 'Anulada'";
    const res = await query(
      `${SELECT_VENTA} WHERE v.id_venta = $1 ${filtroAnuladas} ${GROUP_VENTA}`,
      [id]
    );
    return res.rows[0] || null;
  }

  /**
   * Crea una venta directa desde el botón "Nueva venta": valida cliente, sede y
   * productos reales, calcula precios/total en servidor y descuenta el inventario.
   */
  static async crear(usuario, datos) {
    const idCliente = enteroPositivo(datos.id_cliente, 'El cliente');
    const detalles = normalizarDetallesVenta(datos.detalles);
    const medioPago = normalizarMedioPago(datos.medio_pago) || 'Efectivo';

    const idVenta = await enTransaccion(async (db) => {
      const cli = await db.query('SELECT estado FROM cliente WHERE id_cliente = $1', [idCliente]);
      if (cli.rows.length === 0) throw badRequest('El cliente no existe');
      if (cli.rows[0].estado !== 'Activo') throw badRequest('El cliente está inactivo');

      let idSede;
      if (datos.id_sede) {
        const sedeRes = await db.query(
          `SELECT id_sede FROM sede WHERE id_sede = $1 AND estado = 'Activo'`,
          [enteroPositivo(datos.id_sede, 'La sede')]
        );
        if (sedeRes.rows.length === 0) throw badRequest('La sede seleccionada no está activa');
        idSede = sedeRes.rows[0].id_sede;
      } else {
        const sedeDef = await db.query(`SELECT id_sede FROM sede WHERE estado = 'Activo' ORDER BY id_sede LIMIT 1`);
        if (sedeDef.rows.length === 0) throw badRequest('No hay una sede activa configurada');
        idSede = sedeDef.rows[0].id_sede;
      }

      const prodRes = await db.query(
        `SELECT p.id_producto, p.nombre, p.precio_venta, p.stock_actual, p.estado,
                (p.fecha_vencimiento IS NOT NULL AND p.fecha_vencimiento < CURRENT_DATE) AS vencido,
                c.estado AS categoria_estado
         FROM producto p
         JOIN categoria_producto c ON c.id_categoria = p.id_categoria
         WHERE p.id_producto = ANY($1::int[])
         ORDER BY p.id_producto
         FOR UPDATE OF p`,
        [detalles.map((d) => d.id_producto)]
      );
      const productos = new Map(prodRes.rows.map((p) => [p.id_producto, p]));

      let total = 0;
      const lineas = detalles.map(({ id_producto, cantidad }) => {
        const p = productos.get(id_producto);
        if (!p) throw badRequest(`El producto #${id_producto} no existe`);
        if (p.estado !== 'Activo' || p.categoria_estado !== 'Activo') {
          throw badRequest(`${p.nombre} ya no está disponible`);
        }
        if (p.vencido) throw badRequest(`${p.nombre} está vencido y no se puede vender`);
        if (Number(p.stock_actual) < cantidad) {
          throw conflict(`No hay stock suficiente de ${p.nombre} (disponible: ${Number(p.stock_actual)})`);
        }
        const precio = Number(p.precio_venta);
        const subtotal = precio * cantidad;
        total += subtotal;
        return { id_producto, cantidad, precio_unitario: precio, subtotal };
      });

      for (const l of lineas) {
        await db.query(
          'UPDATE producto SET stock_actual = stock_actual - $1 WHERE id_producto = $2',
          [l.cantidad, l.id_producto]
        );
      }

      const ventaRes = await db.query(
        `INSERT INTO venta (id_sede, id_cliente, id_usuario, id_pedido, fecha_venta, valor_total, medio_pago, comprobante_url, estado)
         VALUES ($1, $2, $3, NULL, NOW(), $4, $5, NULL, 'Pagada')
         RETURNING id_venta`,
        [idSede, idCliente, usuario.id_usuario, total, medioPago]
      );
      const nuevaId = ventaRes.rows[0].id_venta;

      for (const l of lineas) {
        await db.query(
          `INSERT INTO detalle_venta (id_venta, id_producto, cantidad, precio_unitario, subtotal)
           VALUES ($1, $2, $3, $4, $5)`,
          [nuevaId, l.id_producto, l.cantidad, l.precio_unitario, l.subtotal]
        );
      }
      return nuevaId;
    });

    invalidarCacheDashboard();
    return this.getById(idVenta, { incluirAnuladas: true });
  }

  /**
   * Anulación temporal (reversible): marca la venta como `Anulada` y devuelve
   * el inventario de sus productos. No la elimina de la base.
   */
  static async anular(usuario, id) {
    if (!/^\d+$/.test(String(id))) throw notFound('Venta no encontrada');
    await enTransaccion(async (db) => {
      const res = await db.query('SELECT * FROM venta WHERE id_venta = $1 FOR UPDATE', [id]);
      const venta = res.rows[0];
      if (!venta) throw notFound('Venta no encontrada');
      if (venta.estado === 'Anulada') throw badRequest('Esta venta ya está anulada');

      await db.query(
        `UPDATE producto pr
         SET stock_actual = pr.stock_actual + dv.cantidad
         FROM detalle_venta dv
         WHERE dv.id_venta = $1 AND dv.id_producto = pr.id_producto`,
        [id]
      );

      await db.query(`UPDATE venta SET estado = 'Anulada' WHERE id_venta = $1`, [id]);

      if (venta.id_pedido) {
        await db.query('UPDATE pedido SET stock_descontado = FALSE WHERE id_pedido = $1', [venta.id_pedido]);
      }
    });
    invalidarCacheDashboard();
    return this.getById(id, { incluirAnuladas: true });
  }

  /**
   * Restaura una venta anulada: verifica disponibilidad, descuenta de nuevo el
   * inventario y la devuelve a `Pagada` (o `Pendiente` si tiene crédito activo).
   */
  static async restaurar(usuario, id) {
    if (!/^\d+$/.test(String(id))) throw notFound('Venta no encontrada');
    await enTransaccion(async (db) => {
      const res = await db.query('SELECT * FROM venta WHERE id_venta = $1 FOR UPDATE', [id]);
      const venta = res.rows[0];
      if (!venta) throw notFound('Venta no encontrada');
      if (venta.estado !== 'Anulada') throw badRequest('Solo se pueden restaurar ventas anuladas');

      const detalles = await db.query(
        `SELECT dv.id_producto, dv.cantidad, pr.nombre, pr.stock_actual
         FROM detalle_venta dv
         JOIN producto pr ON pr.id_producto = dv.id_producto
         WHERE dv.id_venta = $1
         ORDER BY dv.id_producto
         FOR UPDATE OF pr`,
        [id]
      );
      for (const d of detalles.rows) {
        if (Number(d.stock_actual) < Number(d.cantidad)) {
          throw conflict(
            `No hay stock suficiente de ${d.nombre} para restaurar la venta (disponible: ${Number(d.stock_actual)})`
          );
        }
      }
      for (const d of detalles.rows) {
        await db.query(
          'UPDATE producto SET stock_actual = stock_actual - $1 WHERE id_producto = $2',
          [d.cantidad, d.id_producto]
        );
      }

      let estadoRestaurado = 'Pagada';
      if (venta.id_pedido) {
        const creditoRes = await db.query(
          'SELECT estado, saldo_pendiente FROM credito WHERE id_pedido = $1',
          [venta.id_pedido]
        );
        const credito = creditoRes.rows[0];
        if (credito && credito.estado === 'Activo' && Number(credito.saldo_pendiente) > 0) {
          estadoRestaurado = 'Pendiente';
        }
        await db.query(
          `UPDATE pedido
           SET stock_descontado = TRUE,
               estado = CASE WHEN estado = 'Anulado' THEN 'Entregado' ELSE estado END,
               fecha_entregado = COALESCE(fecha_entregado, NOW())
           WHERE id_pedido = $1`,
          [venta.id_pedido]
        );
      }

      await db.query('UPDATE venta SET estado = $1 WHERE id_venta = $2', [estadoRestaurado, id]);
    });
    invalidarCacheDashboard();
    return this.getById(id, { incluirAnuladas: true });
  }

  static async enlaceComprobante(id) {
    const comprobante = await comprobanteDeVenta(id);
    if (!comprobante) return null;
    if (fs.existsSync(comprobante.ruta)) return { tipo: 'local', url: `/api/v1/ventas/${id}/comprobante/archivo` };
    if (cloudinaryConfigurado()) return { tipo: 'temporal', url: urlTemporalComprobante(comprobante.nombre) };
    return null;
  }

  static async rutaComprobanteLocal(id) {
    const comprobante = await comprobanteDeVenta(id);
    return comprobante && fs.existsSync(comprobante.ruta) ? comprobante.ruta : null;
  }
}
