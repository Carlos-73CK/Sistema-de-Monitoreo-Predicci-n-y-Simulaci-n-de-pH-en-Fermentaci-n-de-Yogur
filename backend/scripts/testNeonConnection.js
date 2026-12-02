/**
 * Script de Prueba de Conexión y Verificación Estructural (SOLO LECTURA) — PrediYogur
 * Cátedra de Química de Alimentos (ULEAM)
 *
 * No ejecuta DDL, ni DELETE, ni modifica registros en Neon PostgreSQL ni en SQLite.
 */

const pool = require('../src/config/database');

async function ejecutarPruebaNeon() {
  console.log('===============================================================');
  console.log('🔌 [PrediYogur] Prueba de Conexión (Read-Only) a Neon PostgreSQL');
  console.log('===============================================================');

  const estado = pool.obtenerEstadoConexion();
  console.log(`• Proveedor:          ${estado.proveedor}`);
  console.log(`• Host referencia:    ${estado.hostReferencia}`);
  console.log(`• Base de datos:      ${estado.baseDatos}`);
  console.log(`• SSL obligatorio:    ${estado.sslActivo ? 'ACTIVO' : 'INACTIVO'}`);
  console.log(`• Configurado (.env): ${estado.configurado ? 'SÍ' : 'NO'}`);
  console.log('---------------------------------------------------------------');

  try {
    const resultado = await pool.probarConexionNeon();

    if (!resultado.conectado) {
      console.error('❌ Conexión fallida con Neon PostgreSQL:', resultado.mensaje);
      console.log('💡 Configure DATABASE_URL en backend/.env y vuelva a ejecutar.');
      await pool.cerrarPool();
      process.exit(1);
    }

    console.log('✅ ¡CONEXIÓN EXITOSA CON NEON POSTGRESQL!');
    console.log(`   - Fecha servidor:     ${resultado.detalle.fecha_servidor}`);
    console.log(`   - Base de datos:      ${resultado.detalle.base_datos}`);
    console.log(`   - Usuario actual:     ${resultado.detalle.usuario_actual}`);
    console.log(`   - Versión PostgreSQL: ${resultado.detalle.version_postgresql}`);

    const tablasRes = await pool.query(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      ORDER BY table_name ASC;
    `);
    const tablas = tablasRes.rows.map((r) => r.table_name);
    console.log(`\n🗂️ Tablas encontradas en public (${tablas.length}):`, tablas.join(', ') || 'Ninguna');

    for (const tName of [
      'usuarios',
      'catalogo_sustratos',
      'catalogo_azucares',
      'ensayos',
      'lecturas_ensayo',
      'predicciones',
      'dataset_retroalimentacion',
      'auditoria_operaciones',
      'sincronizacion_historial',
    ]) {
      if (tablas.includes(tName)) {
        const cntRes = await pool.query(`SELECT COUNT(*) AS total FROM ${tName}`);
        console.log(`   - ${tName.padEnd(28)}: ${cntRes.rows[0]?.total || 0} filas`);
      }
    }

    if (tablas.includes('ensayos')) {
      const refRes = await pool.query(`
        SELECT COUNT(*) AS total_referencia
        FROM ensayos
        WHERE es_referencia_cientifica = TRUE AND deleted_at IS NULL;
      `);
      console.log(`🧪 Lotes científicos de referencia (Dr. Santacruz): ${refRes.rows[0]?.total_referencia || 0} / 6`);
    }

    console.log('===============================================================');
    await pool.cerrarPool();
    process.exit(0);
  } catch (err) {
    console.error('❌ Error inesperado durante la prueba de Neon PostgreSQL:', err.message);
    await pool.cerrarPool();
    process.exit(1);
  }
}

if (require.main === module) {
  ejecutarPruebaNeon();
}

module.exports = { ejecutarPruebaNeon };
