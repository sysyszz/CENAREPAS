import { Router } from 'express';
import { VentasController } from '../controllers/ventas.controller.js';
import { authenticate, authorize } from '../middlewares/auth.middleware.js';

const router = Router();

router.use(authenticate);

router.get('/', authorize('ventas', 'ver'), VentasController.getAll);
router.get('/:id', authorize('ventas', 'ver'), VentasController.getById);
router.get('/:id/comprobante', authorize('ventas', 'ver'), VentasController.enlaceComprobante);
router.get('/:id/comprobante/archivo', authorize('ventas', 'ver'), VentasController.archivoComprobante);
router.post('/', authorize('ventas', 'crear'), VentasController.create);
router.post('/:id/anular', authorize('ventas', 'anular'), VentasController.anular);
router.post('/:id/restaurar', authorize(['ventas', 'anular'], ['ventas', 'cambiar_estado']), VentasController.restaurar);
router.put('/:id', VentasController.soloLectura);
router.delete('/:id', VentasController.soloLectura);

export default router;
