import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Platform, ScrollView } from 'react-native';

let chartInstanceSeq = 0;

/**
 * Gráfico Cinético Dinámico e Interactivo (Modelo Hill - ULEAM)
 * Ofrece curvas continuas orgánicas con splines de Bezier, gradientes de llenado,
 * animación interactiva con mouse/hover, tooltips dinámicos con valores de pH y °Brix,
 * línea de corte crítica (pH 4.50) y superposición de curva de referencia.
 */
export default function KineticCurveChart({
  puntos = [],
  titulo = 'Curva Cinética de Acidificación de pH',
  subtitulo = 'Caída continua de pH vs tiempo hasta corte en pH 4.50',
  showSuperponerToggle = true,
  defaultSuperponer = true,
  lecturasReales = [],
  tiempoCorteMinutos = 255,
  tiempoEstimadoMinutos = null,
  onSelectPoint = null,
}) {
  const chartUid = useMemo(() => `kcc-${++chartInstanceSeq}`, []);
  const curveGradId = `curveGradient-${chartUid}`;
  const tiempoEstimadoFinal = tiempoEstimadoMinutos || tiempoCorteMinutos || 255;
  const [superponer, setSuperponer] = useState(defaultSuperponer);
  const [hoverIndex, setHoverIndex] = useState(null);
  const [selectedIndex, setSelectedIndex] = useState(null);

  // Parámetros de lienzo SVG
  const width = 680;
  const height = 300;
  const padLeft = 56;
  const padRight = 56;
  const padTop = 32;
  const padBottom = 48;

  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  // Escalas matemáticas dinámicas
  const realPts = Array.isArray(lecturasReales)
    ? [...lecturasReales]
        .map((l) => ({
          minutos: Number(l.tiempo_minutos ?? l.minutos ?? 0),
          ph: Number(l.ph),
          brix: l.indice_refraccion ?? l.brix,
          temperatura: l.temperatura,
          esReal: true,
        }))
        .sort((a, b) => a.minutos - b.minutos)
    : [];

  const tieneLecturasReales = realPts.length > 0;
  const ultimaLecturaReal = tieneLecturasReales ? realPts[realPts.length - 1] : null;

  // Normalizar puntos proyectados (soporta tanto { ph, brix } local como { phPredicho, indiceRefraccionPredicho } del backend)
  const puntosNormalizados = Array.isArray(puntos)
    ? puntos
        .map((p) => ({
          ...p,
          minutos: Number(p?.minutos ?? p?.tiempo_minutos ?? 0),
          ph: Number(p?.ph ?? p?.phPredicho),
          brix: p?.brix ?? p?.indiceRefraccionPredicho ?? p?.indice_refraccion ?? null,
        }))
        .filter((p) => Number.isFinite(p.minutos) && Number.isFinite(p.ph))
    : [];

  const maxMinutos = Math.max(
    360,
    tiempoCorteMinutos ? tiempoCorteMinutos + 60 : 360,
    ...puntosNormalizados.map((p) => p.minutos || 0),
    ...realPts.map((l) => l.minutos || 0)
  );

  const maxPhEncontrado = Math.max(
    7.0,
    ...puntosNormalizados.map((p) => p.ph || 0),
    ...realPts.map((l) => l.ph || 0)
  );
  const minPh = 4.0;
  const maxPh = Math.min(8.0, Math.max(7.0, Math.ceil(maxPhEncontrado * 10) / 10));

  const getX = (min) => padLeft + (Math.max(0, min) / maxMinutos) * plotW;
  const getY = (ph) =>
    padTop + ((maxPh - Math.max(minPh, Math.min(maxPh, ph))) / (maxPh - minPh)) * plotH;

  // Puntos nominales calculados (Curva proyectada)
  const sortedPuntos =
    puntosNormalizados.length > 0
      ? [...puntosNormalizados].sort((a, b) => a.minutos - b.minutos)
      : [
          { minutos: 0, ph: 6.68, brix: 10.5 },
          { minutos: 60, ph: 6.20, brix: 9.8 },
          { minutos: 120, ph: 5.45, brix: 8.6 },
          { minutos: 180, ph: 4.85, brix: 7.4 },
          { minutos: 240, ph: 4.55, brix: 6.0 },
          { minutos: 255, ph: 4.50, brix: 5.7 },
        ];

  // Generador de Spline Cúbico suave (Bezier)
  const buildSmoothPath = (pts) => {
    if (!pts || pts.length === 0) return '';
    if (pts.length === 1) return `M ${getX(pts[0].minutos)},${getY(pts[0].ph)}`;

    const coords = pts.map((p) => ({ x: getX(p.minutos), y: getY(p.ph) }));
    let d = `M ${coords[0].x.toFixed(1)},${coords[0].y.toFixed(1)}`;

    for (let i = 0; i < coords.length - 1; i++) {
      const p0 = i > 0 ? coords[i - 1] : coords[i];
      const p1 = coords[i];
      const p2 = coords[i + 1];
      const p3 = i < coords.length - 2 ? coords[i + 2] : p2;

      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;

      d += ` C ${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
    }
    return d;
  };

  // 1. Curva de datos reales observados (Línea Continua Sólida)
  const realLinePath = realPts.length >= 2 ? buildSmoothPath(realPts) : '';

  // 2. Curva de proyección IA hacia corte 4.50 (Línea Punteada)
  let projPts = [];
  if (tieneLecturasReales) {
    if (ultimaLecturaReal.ph > 4.50) {
      const minRest = Math.max(15, tiempoEstimadoFinal - ultimaLecturaReal.minutos);
      const deltaPh = ultimaLecturaReal.ph - 4.50;
      projPts = [
        ultimaLecturaReal,
        {
          minutos: Math.round(ultimaLecturaReal.minutos + minRest * 0.5),
          ph: Number((ultimaLecturaReal.ph - deltaPh * 0.52).toFixed(2)),
        },
        {
          minutos: Math.max(ultimaLecturaReal.minutos + 15, tiempoEstimadoFinal),
          ph: 4.50,
        },
      ];
    }
  } else {
    // Si no hay lecturas reales, la curva proyectada teórica completa
    projPts = sortedPuntos;
  }
  const projLinePath = projPts.length >= 2 ? buildSmoothPath(projPts) : '';

  // 3. Área sombreada bajo la curva combinada
  const allPtsForArea = tieneLecturasReales
    ? (projPts.length > 1 ? [...realPts, ...projPts.slice(1)] : realPts)
    : sortedPuntos;
  const fullAreaLine = allPtsForArea.length >= 2 ? buildSmoothPath(allPtsForArea) : '';
  const firstX = getX(allPtsForArea[0] ? allPtsForArea[0].minutos : 0);
  const lastX = getX(allPtsForArea[allPtsForArea.length - 1] ? allPtsForArea[allPtsForArea.length - 1].minutos : 255);
  const bottomY = padTop + plotH;
  const areaPath = fullAreaLine ? `${fullAreaLine} L ${lastX.toFixed(1)},${bottomY} L ${firstX.toFixed(1)},${bottomY} Z` : '';

  // Curva Óptima ULEAM de referencia (42 °C / 7.5% Chivería -> Corte exacto 255m a 4.50)
  const puntosOptimos = [
    { minutos: 0, ph: 6.68 },
    { minutos: 60, ph: 6.22 },
    { minutos: 120, ph: 5.48 },
    { minutos: 180, ph: 4.88 },
    { minutos: 240, ph: 4.54 },
    { minutos: 255, ph: 4.50 },
  ];
  const optimalLinePath = buildSmoothPath(puntosOptimos);

  // Coordenada Y de corte constante 4.50
  const yCorte450 = getY(4.50);

  // Ticks de ejes dinámicos principales
  const phTicks = [];
  for (let p = maxPh; p >= minPh - 0.05; p -= 0.5) {
    phTicks.push(Number(p.toFixed(1)));
  }

  // Guías sutiles intermedias a 0.25 para precisión visual de escala
  const minorPhTicks = [];
  for (let p = maxPh - 0.25; p >= minPh; p -= 0.5) {
    minorPhTicks.push(Number(p.toFixed(2)));
  }

  const brixTicks = [
    { ph: 7.0, brix: '10.5' },
    { ph: 6.0, brix: '9.0' },
    { ph: 5.0, brix: '7.5' },
    { ph: 4.5, brix: '5.7' },
  ];
  const timeHours = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12].filter((h) => h * 60 <= maxMinutos);

  // Puntos interactivos a inspeccionar (reales o nominales)
  const displayInteractivePts = tieneLecturasReales
    ? realPts
    : sortedPuntos.map((p) => ({ ...p, esReal: false }));
  const activeIdx = hoverIndex !== null ? hoverIndex : selectedIndex;
  const activePt = activeIdx !== null && displayInteractivePts[activeIdx] ? displayInteractivePts[activeIdx] : null;

  return (
    <View style={styles.cardContainer}>
      {/* Barra de Título y Controles */}
      <View style={styles.headerRow}>
        <View style={styles.titleCol}>
          <Text style={styles.cardTitle}>{titulo}</Text>
          <Text style={styles.cardSubtitle}>{subtitulo}</Text>
        </View>

        <View style={styles.controlsRow}>
          {showSuperponerToggle ? (
            <Pressable
              style={[styles.toggleBtn, superponer && styles.toggleBtnActive]}
              onPress={() => setSuperponer(!superponer)}
            >
              <Text style={[styles.toggleBtnText, superponer && styles.toggleBtnTextActive]}>
                {superponer ? '⭐ Superpuesto con Óptimo' : '👁️ Modo Simple'}
              </Text>
            </Pressable>
          ) : null}

          <View style={styles.interactivePill}>
            <Text style={styles.interactivePillText}>🖱️ Pasa el mouse o toca los puntos</Text>
          </View>
        </View>
      </View>

      {/* Contenedor Gráfico: SVG en Web, Vistas Nativas en Móvil Android/iOS */}
      {Platform.OS === 'web' ? (
        <View style={styles.svgWrapper}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}
          onMouseLeave={() => setHoverIndex(null)}
        >
          <defs>
            {/* Gradiente único por instancia SVG (evita colisiones entre pantallas montadas) */}
            <linearGradient id={curveGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0284C7" stopOpacity="0.32" />
              <stop offset="60%" stopColor="#38BDF8" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#0284C7" stopOpacity="0.00" />
            </linearGradient>
          </defs>

          {/* Guías menores de pH a 0.25 (precisión analítica de laboratorio) */}
          {minorPhTicks.map((val) => {
            const y = getY(val);
            return (
              <line
                key={`grid-minor-${val}`}
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#F1F5F9"
                strokeWidth="1"
                strokeDasharray="2 3"
              />
            );
          })}

          {/* Líneas horizontales de cuadrícula (pH) */}
          {phTicks.map((val) => {
            const y = getY(val);
            const isTarget = val === 4.5;
            return (
              <g key={`grid-ph-${val}`}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke={isTarget ? '#EF4444' : '#E2E8F0'}
                  strokeWidth={isTarget ? 2 : 1}
                  strokeDasharray={isTarget ? '6 4' : '3 3'}
                />
                <text
                  x={padLeft - 10}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fontWeight={isTarget ? '900' : '600'}
                  fill={isTarget ? '#DC2626' : '#64748B'}
                  fontFamily="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
                >
                  {val.toFixed(1)}
                </text>
              </g>
            );
          })}

          {/* Eje Derecho: Azúcares (°Brix) */}
          {brixTicks.map((bt) => {
            const y = getY(bt.ph);
            return (
              <text
                key={`brix-${bt.brix}`}
                x={width - padRight + 10}
                y={y + 4}
                textAnchor="start"
                fontSize="10"
                fontWeight="700"
                fill="#D97706"
                fontFamily="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
              >
                {bt.brix}°Bx
              </text>
            );
          })}

          {/* Líneas verticales de cuadrícula (Horas) */}
          {timeHours.map((h) => {
            const x = getX(h * 60);
            return (
              <g key={`grid-time-${h}`}>
                <line
                  x1={x}
                  y1={padTop}
                  x2={x}
                  y2={padTop + plotH}
                  stroke="#F1F5F9"
                  strokeWidth="1.2"
                />
                <text
                  x={x}
                  y={padTop + plotH + 20}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="600"
                  fill="#475569"
                  fontFamily="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
                >
                  {h}h ({h * 60}m)
                </text>
              </g>
            );
          })}

          {/* Etiqueta de Corte Crítico pH 4.50 */}
          <rect
            x={width - padRight - 150}
            y={yCorte450 - 20}
            width="142"
            height="18"
            rx="5"
            fill="#FEE2E2"
            stroke="#EF4444"
            strokeWidth="1.2"
          />
          <text
            x={width - padRight - 79}
            y={yCorte450 - 7}
            textAnchor="middle"
            fontSize="10"
            fontWeight="900"
            fill="#B91C1C"
            fontFamily="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
          >
            🎯 CORTE pH 4.50 CONSTANTE
          </text>

          {/* Curva Óptima Superpuesta (Si está activa) */}
          {superponer ? (
            <g>
              <path
                d={optimalLinePath}
                fill="none"
                stroke="#10B981"
                strokeWidth="2.8"
                strokeDasharray="6 4"
              />
              <circle
                cx={getX(255)}
                cy={getY(4.50)}
                r="6"
                fill="#10B981"
                stroke="#FFFFFF"
                strokeWidth="2.5"
              />
            </g>
          ) : null}

          {/* Área sombreada bajo la curva proyectada */}
          {areaPath ? <path d={areaPath} fill={`url(#${curveGradId})`} /> : null}

          {/* 1. Curva de Datos Reales Observados (Sólida Azul) - estricta trazabilidad de laboratorio */}
          {realLinePath ? (
            <path
              d={realLinePath}
              fill="none"
              stroke="#0284C7"
              strokeWidth="3.6"
              strokeLinecap="round"
            />
          ) : null}

          {/* 2. Proyección IA hacia corte 4.50 (Punteada para no inducir a confusión cuando faltan horas) */}
          {projLinePath ? (
            <path
              d={projLinePath}
              fill="none"
              stroke="#0284C7"
              strokeWidth={tieneLecturasReales ? 2.6 : 3.4}
              strokeDasharray={tieneLecturasReales ? '6 4' : 'none'}
              strokeLinecap="round"
            />
          ) : null}

          {/* Línea guía vertical interactiva cuando se hace hover */}
          {activePt ? (
            <line
              x1={getX(activePt.minutos)}
              y1={padTop}
              x2={getX(activePt.minutos)}
              y2={bottomY}
              stroke="#0284C7"
              strokeWidth="1.5"
              strokeDasharray="4 3"
              opacity="0.8"
            />
          ) : null}

          {/* Renderizado de Puntos: Si hay lecturas reales, se muestran con badge oscuro nítido */}
          {tieneLecturasReales ? (
            <>
              {realPts.map((pt, idx) => {
                const cx = getX(pt.minutos);
                const cy = getY(pt.ph);
                const isSelected = activeIdx === idx;

                return (
                  <g
                    key={`real-pt-${idx}`}
                    style={{ cursor: 'pointer' }}
                    onMouseEnter={() => setHoverIndex(idx)}
                    onClick={() => setSelectedIndex(selectedIndex === idx ? null : idx)}
                  >
                    {/* Halo de foco interactivo */}
                    {isSelected ? (
                      <circle cx={cx} cy={cy} r="13" fill="#F59E0B" opacity="0.3" />
                    ) : null}

                    {/* Círculo medido en matraz */}
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isSelected ? 7.5 : 6}
                      fill="#F59E0B"
                      stroke="#0F172A"
                      strokeWidth="2.2"
                    />

                    {/* Badge flotante con fondo oscuro (se oculta al abrir el tooltip del mismo punto) */}
                    {!isSelected ? (
                      <>
                        <rect
                          x={cx - 18}
                          y={cy - 24}
                          width="36"
                          height="16"
                          rx="4"
                          fill="#0F172A"
                          opacity="0.92"
                        />
                        <text
                          x={cx}
                          y={cy - 12}
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight="800"
                          fill="#FFFFFF"
                          fontFamily="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
                        >
                          {pt.ph.toFixed(2)}
                        </text>
                      </>
                    ) : null}

                    {/* Captura de toques amplia */}
                    <circle cx={cx} cy={cy} r="20" fill="transparent" />
                  </g>
                );
              })}

              {/* Hito de corte 4.50 proyectado si la fermentación sigue en curso */}
              {ultimaLecturaReal && ultimaLecturaReal.ph > 4.50 ? (
                <g>
                  <circle
                    cx={getX(Math.max(ultimaLecturaReal.minutos + 15, tiempoEstimadoFinal))}
                    cy={yCorte450}
                    r="12"
                    fill="#EF4444"
                    opacity="0.2"
                  />
                  <circle
                    cx={getX(Math.max(ultimaLecturaReal.minutos + 15, tiempoEstimadoFinal))}
                    cy={yCorte450}
                    r="6.5"
                    fill="#EF4444"
                    stroke="#FFFFFF"
                    strokeWidth="2.2"
                  />
                  <rect
                    x={getX(Math.max(ultimaLecturaReal.minutos + 15, tiempoEstimadoFinal)) - 32}
                    y={yCorte450 + 8}
                    width="64"
                    height="16"
                    rx="4"
                    fill="#FEF2F2"
                    stroke="#EF4444"
                    strokeWidth="1"
                  />
                  <text
                    x={getX(Math.max(ultimaLecturaReal.minutos + 15, tiempoEstimadoFinal))}
                    y={yCorte450 + 20}
                    textAnchor="middle"
                    fontSize="9.5"
                    fontWeight="800"
                    fill="#B91C1C"
                    fontFamily="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
                  >
                    ~{Math.max(ultimaLecturaReal.minutos + 15, tiempoEstimadoFinal)}m (4.50)
                  </text>
                </g>
              ) : null}
            </>
          ) : (
            /* Modo sin lecturas reales: curva nominal teórica con hitos de inspección */
            sortedPuntos.map((pt, idx) => {
              const cx = getX(pt.minutos);
              const cy = getY(pt.ph);
              const isCut = pt.ph <= 4.52;
              const isHovered = hoverIndex === idx || selectedIndex === idx;

              return (
                <g
                  key={`pt-${idx}`}
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={() => setHoverIndex(idx)}
                  onClick={() => setSelectedIndex(selectedIndex === idx ? null : idx)}
                >
                  {isHovered ? (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isCut ? 16 : 13}
                      fill="none"
                      stroke={isCut ? '#EF4444' : '#38BDF8'}
                      strokeWidth="3"
                      opacity="0.6"
                    />
                  ) : null}

                  <circle
                    cx={cx}
                    cy={cy}
                    r={isHovered ? 8 : isCut ? 6.5 : 5}
                    fill={isCut ? '#EF4444' : isHovered ? '#0284C7' : '#0369A1'}
                    stroke="#FFFFFF"
                    strokeWidth={isHovered ? 3 : 2}
                  />

                  <circle cx={cx} cy={cy} r="20" fill="transparent" />
                </g>
              );
            })
          )}

          {/* Tooltip Dinámico Flotante con Alto Contraste Directo (sin url(#id) frágil) */}
          {activePt ? (
            (() => {
              const tx = getX(activePt.minutos);
              const ty = getY(activePt.ph);
              const boxW = 208;
              const boxH = 92;
              const isRightSide = tx > width - (boxW + 28);
              const rawBoxX = isRightSide ? tx - boxW - 12 : tx + 12;
              const boxX = Math.max(padLeft + 4, Math.min(width - boxW - 6, rawBoxX));
              const rawBoxY = ty > height - boxH - 36 ? ty - boxH - 10 : ty - 46;
              const boxY = Math.max(6, Math.min(height - boxH - 8, rawBoxY));
              const isReal = !!activePt.esReal;
              const accentColor = isReal ? '#FBBF24' : '#38BDF8';
              const phaseLabel =
                activePt.ph <= 4.52
                  ? 'Corte Óptimo'
                  : activePt.ph <= 5.0
                  ? 'Gelificación'
                  : 'Acidificación';
              const tempStr =
                activePt.temperatura !== undefined && activePt.temperatura !== null
                  ? `${Number(activePt.temperatura).toFixed(1)} °C`
                  : '--';
              const brixStr =
                activePt.brix !== undefined && activePt.brix !== null
                  ? `${Number(activePt.brix).toFixed(1)} °Bx`
                  : '--';

              return (
                <g style={{ filter: 'drop-shadow(0px 6px 12px rgba(15, 23, 42, 0.35))', pointerEvents: 'none' }}>
                  <rect
                    x={boxX}
                    y={boxY}
                    width={boxW}
                    height={boxH}
                    rx="10"
                    fill="#0F172A"
                    fillOpacity="0.97"
                    stroke={accentColor}
                    strokeWidth="1.6"
                  />
                  <rect
                    x={boxX + 1}
                    y={boxY + 1}
                    width={boxW - 2}
                    height="22"
                    rx="9"
                    fill="#1E293B"
                  />
                  <text
                    x={boxX + 10}
                    y={boxY + 15.5}
                    fontSize="9.5"
                    fontWeight="800"
                    fill={accentColor}
                    fontFamily="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
                  >
                    {isReal ? `● MEDICIÓN REAL #${(activeIdx ?? 0) + 1}` : `◆ PROYECCIÓN IA #${(activeIdx ?? 0) + 1}`}
                  </text>
                  <text
                    x={boxX + 10}
                    y={boxY + 37}
                    fontSize="10.5"
                    fontWeight="700"
                    fill="#E0F2FE"
                    fontFamily="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
                  >
                    ⏱️ Tiempo: {activePt.minutos} min ({(activePt.minutos / 60).toFixed(2)} h)
                  </text>
                  <text
                    x={boxX + 10}
                    y={boxY + 56}
                    fontSize="11.5"
                    fontWeight="900"
                    fill="#FFFFFF"
                    fontFamily="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
                  >
                    🧪 pH: {activePt.ph.toFixed(2)}  •  {phaseLabel}
                  </text>
                  <text
                    x={boxX + 10}
                    y={boxY + 76}
                    fontSize="10"
                    fontWeight="600"
                    fill="#CBD5E1"
                    fontFamily="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
                  >
                    🌡️ {tempStr}   |   🍯 Azúcar: {brixStr}
                  </text>
                </g>
              );
            })()
          ) : null}
        </svg>
      </View>
    ) : (
      /* Renderizado Nativo Seguro en Android / iOS (Vistas puras de React Native) */
      <View style={styles.nativeChartWrapper}>
        <View style={styles.nativeMetricsHeader}>
          <View style={styles.nativeMetricItem}>
            <Text style={styles.nativeMetricLabel}>pH Inicial</Text>
            <Text style={styles.nativeMetricVal}>
              {sortedPuntos[0] ? sortedPuntos[0].ph.toFixed(2) : '6.68'}
            </Text>
          </View>
          <View style={styles.nativeMetricItem}>
            <Text style={styles.nativeMetricLabel}>Corte Óptimo</Text>
            <Text style={[styles.nativeMetricVal, { color: '#DC2626' }]}>pH 4.50</Text>
          </View>
          <View style={styles.nativeMetricItem}>
            <Text style={styles.nativeMetricLabel}>Tiempo Estimado</Text>
            <Text style={[styles.nativeMetricVal, { color: '#0284C7' }]}>
              {tiempoCorteMinutos ? `${tiempoEstimadoFinal} min` : 'Meseta'}
            </Text>
          </View>
        </View>

        <View style={styles.nativeCutBanner}>
          <View style={styles.nativeCutIndicator} />
          <Text style={styles.nativeCutBannerText}>
            Línea crítica de coagulación: pH 4.50 (Coagulación óptima de caseínas)
          </Text>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.nativePointsContainer}
        >
          {displayInteractivePts.map((pt, idx) => {
            const isSelected = activeIdx === idx;
            const isCut = pt.ph <= 4.52;
            const acidPct = Math.max(12, Math.min(100, ((6.8 - pt.ph) / (6.8 - 4.0)) * 100));

            return (
              <Pressable
                key={`pt-native-${idx}`}
                style={[
                  styles.nativePointCard,
                  isSelected && styles.nativePointCardSelected,
                  isCut && styles.nativePointCardCut,
                ]}
                onPress={() => {
                  setSelectedIndex(selectedIndex === idx ? null : idx);
                  setHoverIndex(null);
                  if (typeof onSelectPoint === 'function') {
                    onSelectPoint(pt, idx);
                  }
                }}
              >
                <View style={[styles.nativeBadgePh, isCut && styles.nativeBadgePhCut]}>
                  <Text style={[styles.nativeBadgePhText, isCut && styles.nativeBadgePhTextCut]}>
                    pH {pt.ph.toFixed(2)}
                  </Text>
                </View>

                <View style={styles.nativeBarTrack}>
                  <View
                    style={[
                      styles.nativeBarFill,
                      { height: `${acidPct}%` },
                      isCut && { backgroundColor: '#EF4444' },
                    ]}
                  />
                </View>

                <Text style={styles.nativePointTime}>{pt.minutos} min</Text>
                <Text style={styles.nativePointHours}>
                  {(pt.minutos / 60).toFixed(1)} h
                </Text>
                {pt.brix ? (
                  <Text style={styles.nativePointBrix}>{pt.brix} °Bx</Text>
                ) : null}
                {isCut ? (
                  <View style={styles.nativeCutTag}>
                    <Text style={styles.nativeCutTagText}>CORTE</Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>
        <Text style={styles.nativeTouchHint}>
          💡 Toca un hito de tiempo para inspeccionar sus variables microbiológicas.
        </Text>
      </View>
    )}

      {/* Inspector de Punto Seleccionado / Tocado */}
      {activePt ? (
        <View style={styles.inspectorCard}>
          <View style={styles.inspectorRow}>
            <View style={styles.inspectorBadge}>
              <Text style={styles.inspectorBadgeLabel}>
                {activePt.esReal ? `Registro Real #${(activeIdx ?? 0) + 1}` : 'Hito Proyectado'}
              </Text>
              <Text style={styles.inspectorBadgeVal}>
                {activePt.minutos} min ({(activePt.minutos / 60).toFixed(2)} h)
              </Text>
            </View>

            <View style={styles.inspectorBadge}>
              <Text style={styles.inspectorBadgeLabel}>pH Registrado</Text>
              <Text
                style={[
                  styles.inspectorBadgeVal,
                  { color: activePt.ph <= 4.52 ? '#DC2626' : '#0284C7' },
                ]}
              >
                {activePt.ph.toFixed(2)}
              </Text>
            </View>

            <View style={styles.inspectorBadge}>
              <Text style={styles.inspectorBadgeLabel}>Temperatura</Text>
              <Text style={[styles.inspectorBadgeVal, { color: '#059669' }]}>
                {activePt.temperatura !== undefined && activePt.temperatura !== null
                  ? `${Number(activePt.temperatura).toFixed(1)} °C`
                  : '--'}
              </Text>
            </View>

            <View style={styles.inspectorBadge}>
              <Text style={styles.inspectorBadgeLabel}>Consumo Azúcar</Text>
              <Text style={[styles.inspectorBadgeVal, { color: '#D97706' }]}>
                {activePt.brix !== undefined && activePt.brix !== null
                  ? `${Number(activePt.brix).toFixed(1)} °Bx`
                  : '--'}
              </Text>
            </View>

            <View style={styles.inspectorBadge}>
              <Text style={styles.inspectorBadgeLabel}>Estado del Gel</Text>
              <Text
                style={[
                  styles.inspectorBadgeVal,
                  { color: activePt.ph <= 4.52 ? '#10B981' : '#475569' },
                ]}
              >
                {activePt.ph <= 4.52 ? '🎯 Coagulación Óptima' : 'En Acidificación'}
              </Text>
            </View>
          </View>
        </View>
      ) : null}

      {/* Leyenda y Detalles Bioestadísticos */}
      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: '#F59E0B', borderColor: '#0F172A', borderWidth: 1 }]} />
          <View style={[styles.legendLine, { borderColor: '#0284C7', borderTopWidth: 3 }]} />
          <Text style={styles.legendText}>
            Lecturas Reales ({realPts.length}) — Curva Observada
          </Text>
        </View>

        <View style={styles.legendItem}>
          <View style={[styles.legendLine, { borderColor: '#0284C7', borderStyle: 'dashed' }]} />
          <Text style={[styles.legendText, { color: '#0284C7' }]}>
            Proyección IA a corte pH 4.50
          </Text>
        </View>

        {superponer ? (
          <View style={styles.legendItem}>
            <View style={[styles.legendLine, { borderColor: '#10B981', borderStyle: 'dashed' }]} />
            <Text style={[styles.legendText, { color: '#047857' }]}>
              Óptimo ULEAM (42 °C / 7.5% - 4.25 h)
            </Text>
          </View>
        ) : null}

        <View style={styles.legendItem}>
          <View style={[styles.legendLine, { borderColor: '#EF4444', borderStyle: 'dashed' }]} />
          <Text style={[styles.legendText, { color: '#DC2626' }]}>Corte Estricto pH 4.50</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cardContainer: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    padding: 20,
    marginVertical: 14,
    shadowColor: '#0F172A',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 14,
  },
  titleCol: {
    flex: 1,
    minWidth: 260,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  cardSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexWrap: 'wrap',
  },
  toggleBtn: {
    backgroundColor: '#F8FAFC',
    borderColor: '#CBD5E1',
    borderWidth: 1.2,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  toggleBtnActive: {
    backgroundColor: '#ECFDF5',
    borderColor: '#10B981',
  },
  toggleBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
  },
  toggleBtnTextActive: {
    color: '#047857',
  },
  interactivePill: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
    borderWidth: 1,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
  },
  interactivePillText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  svgWrapper: {
    width: '100%',
    backgroundColor: '#FAFCFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 8,
    overflow: 'hidden',
  },
  inspectorCard: {
    backgroundColor: '#F0F9FF',
    borderColor: '#BAE6FD',
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginTop: 12,
  },
  inspectorRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
  },
  inspectorBadge: {
    flex: 1,
    minWidth: 110,
  },
  inspectorBadgeLabel: {
    fontSize: 10,
    color: '#0369A1',
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  inspectorBadgeVal: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 1,
  },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 18,
    marginTop: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendLine: {
    width: 18,
    height: 0,
    borderTopWidth: 2.5,
  },
  legendText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
  },
  nativeChartWrapper: {
    backgroundColor: '#FAFCFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
  },
  nativeMetricsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 10,
    marginBottom: 10,
  },
  nativeMetricItem: {
    alignItems: 'center',
    flex: 1,
  },
  nativeMetricLabel: {
    fontSize: 10,
    color: '#64748B',
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  nativeMetricVal: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 2,
  },
  nativeCutBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderColor: '#FCA5A5',
    borderWidth: 1,
    borderRadius: 6,
    paddingVertical: 5,
    paddingHorizontal: 8,
    marginBottom: 12,
    gap: 6,
  },
  nativeCutIndicator: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#DC2626',
  },
  nativeCutBannerText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#991B1B',
    flex: 1,
  },
  nativePointsContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingVertical: 8,
    gap: 8,
  },
  nativePointCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    padding: 8,
    alignItems: 'center',
    width: 68,
  },
  nativePointCardSelected: {
    borderColor: '#0284C7',
    backgroundColor: '#F0F9FF',
  },
  nativePointCardCut: {
    borderColor: '#EF4444',
    backgroundColor: '#FEF2F2',
  },
  nativeBadgePh: {
    backgroundColor: '#0284C7',
    borderRadius: 4,
    paddingVertical: 2,
    paddingHorizontal: 5,
    marginBottom: 6,
  },
  nativeBadgePhCut: {
    backgroundColor: '#DC2626',
  },
  nativeBadgePhText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  nativeBadgePhTextCut: {
    color: '#FFFFFF',
  },
  nativeBarTrack: {
    width: 14,
    height: 60,
    backgroundColor: '#F1F5F9',
    borderRadius: 7,
    justifyContent: 'flex-end',
    overflow: 'hidden',
    marginVertical: 4,
  },
  nativeBarFill: {
    width: '100%',
    backgroundColor: '#38BDF8',
    borderRadius: 7,
  },
  nativePointTime: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#1E293B',
    marginTop: 2,
  },
  nativePointHours: {
    fontSize: 9,
    color: '#64748B',
    fontWeight: '600',
  },
  nativePointBrix: {
    fontSize: 8.5,
    color: '#D97706',
    fontWeight: '700',
    marginTop: 2,
  },
  nativeCutTag: {
    backgroundColor: '#DC2626',
    borderRadius: 3,
    paddingHorizontal: 3,
    paddingVertical: 1,
    marginTop: 3,
  },
  nativeCutTagText: {
    color: '#FFFFFF',
    fontSize: 7.5,
    fontWeight: '900',
  },
  nativeTouchHint: {
    fontSize: 10,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 8,
    fontStyle: 'italic',
  },
});
