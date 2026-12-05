import { VentasService } from '../services/ventas.service.js';
import { successResponse, errorResponse } from '../utils/response.js';

const SOLO_LECTURA = 'Esta operación no está habilitada para ventas.';

/** ?incluir_anuladas=0 (o false) oculta anuladas; por defecto las incluye. */
const conAnuladas = (req) => !['0', 'false'].includes(String(req.query.incluir_anuladas || '').toLowerCase());

export class VentasController {
  static async getAll(req, res, next) {
    try {
      const data = await VentasService.getAll({ incluirAnuladas: conAnuladas(req) });
      return successResponse(res, data, 'Ventas recuperadas correctamente');
    } catch (e) { next(e); }
  }

  static async getById(req, res, next) {
    try {
      const data = await VentasService.getById(req.params.id, { incluirAnuladas: conAnuladas(req) });
      if (!data) return errorResponse(res, 'Venta no encontrada', 404);
      return successResponse(res, data);
    } catch (e) { next(e); }
  }

  /** POST /ventas → crea una venta directa y descuenta inventario. */
  static async create(req, res, next) {
    try {
      const data = await VentasService.crear(req.user, req.body || {});
      return successResponse(res, data, 'Venta creada exitosamente', 201);
    } catch (e) { next(e); }
  }

  /** POST /ventas/:id/anular → anulación temporal (devuelve inventario). */
  static async anular(req, res, next) {
    try {
      const data = await VentasService.anular(req.user, req.params.id);
      return successResponse(res, data, `La venta #${req.params.id} fue anulada`);
    } catch (e) { next(e); }
  }

  /** POST /ventas/:id/restaurar → restaura venta anulada y descuenta inventario. */
  static async restaurar(req, res, next) {
    try {
      const data = await VentasService.restaurar(req.user, req.params.id);
      return successResponse(res, data, `La venta #${req.params.id} fue restaurada`);
    } catch (e) { next(e); }
  }

  /** GET /ventas/:id/comprobante → { tipo, url } para abrir el comprobante de pago. */
  static async enlaceComprobante(req, res, next) {
    try {
      const enlace = await VentasService.enlaceComprobante(req.params.id);
      if (!enlace) return errorResponse(res, 'La venta no tiene comprobante adjunto', 404);
      return successResponse(res, enlace);
    } catch (e) { next(e); }
  }

  /** GET /ventas/:id/comprobante/archivo: comprobante guardado en disco (sin Cloudinary). */
  static async archivoComprobante(req, res, next) {
    try {
      const ruta = await VentasService.rutaComprobanteLocal(req.params.id);
      if (!ruta) return errorResponse(res, 'Comprobante no encontrado', 404);
      res.set('Cache-Control', 'private, max-age=300');
      return res.sendFile(ruta);
    } catch (e) { next(e); }
  }

  /** PUT y DELETE: no habilitados. */
  static soloLectura(req, res) {
    res.set('Allow', 'GET, POST');
    return errorResponse(res, SOLO_LECTURA, 405);
  }
}
