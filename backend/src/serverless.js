/**
 * Bootstrap Serverless dentro de backend/src para resolver correctamente backend/node_modules
 * (dotenv, express, pg, pdfkit, swagger-ui-express) tanto en Vercel como en pruebas locales.
 */
const bufferMod = require('buffer');
if (!bufferMod.SlowBuffer) {
  bufferMod.SlowBuffer = bufferMod.Buffer;
}

const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');

const envPath = path.resolve(__dirname, '../.env');
if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath });
} else {
  dotenv.config();
}

module.exports = require('./app');
