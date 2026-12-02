/**
 * Punto de entrada Serverless para Vercel (y otros entornos sin app.listen)
 * Delega hacia backend/src/serverless.js donde reside la resolución de backend/node_modules.
 */
module.exports = require('../backend/src/serverless');
