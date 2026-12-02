const express = require('express');
const rateLimit = require('express-rate-limit');
const {
  register,
  login,
  forgotPassword,
  resetPassword,
  getPerfil,
  getUsuariosDisponibles,
} = require('../controllers/auth.controller');
const { authenticateToken, requireRole } = require('../middlewares/auth.middleware');

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    data: null,
    message: 'Demasiadas solicitudes. Intente nuevamente en unos minutos.',
    error: 'RATE_LIMIT_EXCEEDED',
  },
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    data: null,
    message: 'Demasiados intentos de autenticación. Intente nuevamente en 15 minutos.',
    error: 'RATE_LIMIT_EXCEEDED',
  },
});

router.post('/register', authLimiter, register);
router.post('/login', loginLimiter, login);
router.post('/forgot-password', loginLimiter, forgotPassword);
router.post('/reset-password', loginLimiter, resetPassword);
router.get('/perfil', authLimiter, authenticateToken, getPerfil);
router.get(
  '/usuarios',
  authLimiter,
  authenticateToken,
  requireRole('admin', 'administrador', 'investigador', 'docente'),
  getUsuariosDisponibles
);

module.exports = router;
