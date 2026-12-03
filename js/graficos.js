/**
 * GRAFICOS EN TIEMPO REAL DE LAS 6 SENALES DEL LAZO + MAPA DE UMBRAL DE FALLA
 * Renderizado ligero en Canvas 2D con escala HiDPI y lectura directa de RingSeries.
 */
(function (global) {
  "use strict";

  const { PARAMS } = global.CercoApp;

  function syncCanvasSize(canvas) {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(180, Math.floor(rect.width || 300));
    const h = Math.max(100, Math.floor(rect.height || 130));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    return { w, h, dpr };
  }

  function formatNum(v) {
    if (Math.abs(v) >= 100) return v.toFixed(0);
    if (Math.abs(v) >= 10) return v.toFixed(1);
    return v.toFixed(2);
  }

  class SignalCharts {
    constructor(canvases) {
      this.canvases = canvases; // array de 6 canvas
    }

    drawPanel(canvas, opts) {
      const { w, h, dpr } = syncCanvasSize(canvas);
      const ctx = canvas.getContext("2d");
      ctx.save();
      ctx.scale(dpr, dpr);

      // Fondo blanco limpio
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, w, h);

      const pad = { l: 42, r: 10, t: 10, b: 22 };
      const pw = Math.max(20, w - pad.l - pad.r);
      const ph = Math.max(20, h - pad.t - pad.b);

      const t0 = opts.t0;
      const t1 = opts.t1;
      const yMin = opts.yMin;
      const yMax = opts.yMax;
      const spanT = Math.max(1e-6, t1 - t0);
      const spanY = Math.max(1e-6, yMax - yMin);

      const xOf = (t) => pad.l + ((t - t0) / spanT) * pw;
      const yOf = (y) => pad.t + ph - ((y - yMin) / spanY) * ph;

      // Franjas de fondo opcionales (ej. banda de error entre 0 y -5 m)
      if (opts.bands) {
        for (const b of opts.bands) {
          const ya = Math.max(pad.t, Math.min(pad.t + ph, yOf(b.hi)));
          const yb = Math.max(pad.t, Math.min(pad.t + ph, yOf(b.lo)));
          if (yb > ya) {
            ctx.fillStyle = b.color;
            ctx.fillRect(pad.l, ya, pw, yb - ya);
          }
        }
      }

      // Grilla Y (4 divisiones) y etiquetas
      ctx.strokeStyle = "#E8ECE7";
      ctx.lineWidth = 1;
      ctx.font = "10px 'IBM Plex Mono', monospace";
      ctx.fillStyle = "#627066";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";

      const yTicks = 3;
      for (let i = 0; i <= yTicks; i++) {
        const yv = yMin + (spanY * i) / yTicks;
        const py = yOf(yv);
        ctx.beginPath();
        ctx.moveTo(pad.l, py);
        ctx.lineTo(pad.l + pw, py);
        ctx.stroke();
        ctx.fillText(formatNum(yv), pad.l - 5, py);
      }

      // Grilla X (4 divisiones)
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      const xTicks = 4;
      for (let i = 0; i <= xTicks; i++) {
        const tv = t0 + (spanT * i) / xTicks;
        const px = xOf(tv);
        ctx.beginPath();
        ctx.moveTo(px, pad.t);
        ctx.lineTo(px, pad.t + ph);
        ctx.stroke();
        ctx.fillText(Math.round(tv) + "s", px, pad.t + ph + 4);
      }

      // Lineas de referencia horizontales (e=0, e=-5, X_lim, etc.)
      if (opts.hlines) {
        for (const hl of opts.hlines) {
          if (hl.y < yMin || hl.y > yMax) continue;
          const py = yOf(hl.y);
          ctx.save();
          if (hl.dash) ctx.setLineDash(hl.dash);
          ctx.strokeStyle = hl.color;
          ctx.lineWidth = hl.lw || 1;
          ctx.beginPath();
          ctx.moveTo(pad.l, py);
          ctx.lineTo(pad.l + pw, py);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Recorte del area de trazado
      ctx.save();
      ctx.beginPath();
      ctx.rect(pad.l, pad.t, pw, ph);
      ctx.clip();

      const tSer = opts.tSeries;
      const n = tSer.len;
      const stride = n > 600 ? Math.floor(n / 450) : 1;

      // Curvas
      for (const s of opts.series) {
        if (n === 0) continue;
        ctx.save();
        if (s.dash) ctx.setLineDash(s.dash);
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.lw || 1.6;
        ctx.beginPath();
        let started = false;
        const offset = s.offset || 0;
        for (let i = 0; i < n; i += stride) {
          const tv = tSer.at(i);
          if (tv < t0 - 1) continue;
          const px = xOf(tv);
          const py = yOf(s.data.at(i) + offset);
          if (!started) { ctx.moveTo(px, py); started = true; }
          else ctx.lineTo(px, py);
        }
        // Asegurar ultimo punto exacto
        if (n > 0) {
          const px = xOf(tSer.at(n - 1));
          const py = yOf(s.data.at(n - 1) + offset);
          if (!started) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Marcadores de pulsos electricos (triangulos rojos)
      if (opts.pulseSeries && n > 0) {
        const pyMark = yOf(-1.2);
        ctx.fillStyle = "#C9362B";
        for (let i = 0; i < n; i++) {
          if (opts.pulseSeries.at(i) > 0.5) {
            const tv = tSer.at(i);
            if (tv < t0) continue;
            const px = xOf(tv);
            ctx.beginPath();
            ctx.moveTo(px, pyMark + 4);
            ctx.lineTo(px - 4, pyMark - 4);
            ctx.lineTo(px + 4, pyMark - 4);
            ctx.closePath();
            ctx.fill();
          }
        }
      }

      ctx.restore();

      // Marco del area de grafica
      ctx.strokeStyle = "#CBD4CA";
      ctx.lineWidth = 1;
      ctx.strokeRect(pad.l, pad.t, pw, ph);

      ctx.restore();
    }

    computeRange(seriesList, tSeries, t0, extraVals, minSpan) {
      let lo = Infinity;
      let hi = -Infinity;
      const n = tSeries.len;
      const stride = n > 600 ? 2 : 1;
      for (const item of seriesList) {
        const off = item.offset || 0;
        for (let i = 0; i < n; i += stride) {
          if (tSeries.at(i) < t0) continue;
          const v = item.data.at(i) + off;
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
      }
      if (extraVals) {
        for (const v of extraVals) {
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
      }
      if (!isFinite(lo) || !isFinite(hi)) return [0, 10];
      const pad = Math.max(minSpan || 0.5, 0.16 * (hi - lo));
      return [lo - pad, hi + pad];
    }

    render(sim, analysis) {
      const lg = sim.log;
      const n = lg.t.len;
      const tUlt = n > 0 ? lg.t.last() : 0;
      const t0 = Math.max(0, tUlt - PARAMS.VENTANA);
      const t1 = t0 + PARAMS.VENTANA;

      // 1) θ_i (referencia) y X_lím = θ_i + 5 m
      const r1 = this.computeRange(
        [{ data: lg.theta_i }, { data: lg.theta_i, offset: PARAMS.BANDA }],
        lg.t, t0, [sim.theta_i, sim.X_lim], 2.0
      );
      this.drawPanel(this.canvases[0], {
        t0, t1, yMin: r1[0], yMax: r1[1], tSeries: lg.t,
        series: [
          { data: lg.theta_i, color: "#C9362B", lw: 1.8 },
          { data: lg.theta_i, offset: PARAMS.BANDA, color: "#C9362B", lw: 1.1, dash: [5, 4] }
        ]
      });

      // 2) θ_o (salida real) con marcas de θ_i y X_lím
      const r2 = this.computeRange([{ data: lg.theta_o }], lg.t, t0, [sim.theta_i, sim.X_lim], 2.0);
      this.drawPanel(this.canvases[1], {
        t0, t1, yMin: r2[0], yMax: r2[1], tSeries: lg.t,
        bands: [{ lo: sim.theta_i, hi: sim.X_lim, color: "rgba(217, 130, 24, 0.12)" }],
        hlines: [
          { y: sim.theta_i, color: "rgba(217, 130, 24, 0.7)", dash: [4, 4] },
          { y: sim.X_lim, color: "rgba(201, 54, 43, 0.8)", dash: [3, 3], lw: 1.2 }
        ],
        series: [{ data: lg.theta_o, color: "#7A4624", lw: 1.8 }]
      });

      // 3) f (realimentacion medida GNSS + filtro)
      const r3 = this.computeRange([{ data: lg.f }], lg.t, t0, [sim.theta_i, sim.X_lim], 2.0);
      this.drawPanel(this.canvases[2], {
        t0, t1, yMin: r3[0], yMax: r3[1], tSeries: lg.t,
        hlines: [
          { y: sim.theta_i, color: "rgba(217, 130, 24, 0.55)", dash: [4, 4] },
          { y: sim.X_lim, color: "rgba(201, 54, 43, 0.55)", dash: [3, 3] }
        ],
        series: [{ data: lg.f, color: "#1E6FA8", lw: 1.7 }]
      });

      // 4) e = θ_i - f (con franjas e >= 0, -5 < e < 0, e <= -5 m)
      const r4 = this.computeRange([{ data: lg.e }], lg.t, t0, [0, -PARAMS.BANDA], 1.5);
      this.drawPanel(this.canvases[3], {
        t0, t1, yMin: r4[0], yMax: r4[1], tSeries: lg.t,
        bands: [
          { lo: -PARAMS.BANDA, hi: 0, color: "rgba(217, 130, 24, 0.12)" },
          { lo: r4[0], hi: -PARAMS.BANDA, color: "rgba(201, 54, 43, 0.09)" }
        ],
        hlines: [
          { y: 0, color: "#2F7D4A", lw: 1.0 },
          { y: -PARAMS.BANDA, color: "#C9362B", dash: [4, 3], lw: 1.2 }
        ],
        series: [{ data: lg.e, color: "#6E3EA8", lw: 1.8 }]
      });

      // 5) Controlador u = K_p·e + K_d·de/dt + pulsos
      this.drawPanel(this.canvases[4], {
        t0, t1, yMin: -1.35, yMax: 0.15, tSeries: lg.t,
        hlines: [{ y: 0, color: "#CBD4CA" }, { y: -1, color: "rgba(201,54,43,0.35)", dash: [3, 3] }],
        series: [
          { data: lg.u_P, color: "#1E6FA8", lw: 1.1, dash: [5, 3] },
          { data: lg.u_D, color: "#C9362B", lw: 1.2, dash: [2, 3] },
          { data: lg.u, color: "#D97706", lw: 2.0 }
        ],
        pulseSeries: lg.pulso
      });

      // 6) Perturbacion θ_d [m/s] con umbral critico sostenido
      const tdCrit = analysis ? analysis.theta_d_critica_sostenida : sim.K;
      const r6 = this.computeRange([{ data: lg.theta_d }], lg.t, t0, [0, sim.theta_d_base + 0.25], 0.25);
      this.drawPanel(this.canvases[5], {
        t0, t1, yMin: Math.max(-0.05, r6[0]), yMax: Math.max(r6[1], tdCrit * 1.05), tSeries: lg.t,
        hlines: [
          { y: tdCrit, color: "rgba(201, 54, 43, 0.75)", dash: [5, 4], lw: 1.1 }
        ],
        series: [{ data: lg.theta_d, color: "#2F7D4A", lw: 1.8 }]
      });
    }
  }

  // Grafico interactivo de frontera de falla: velocidad de corrida vs duracion
  class FailureMapChart {
    constructor(canvas) {
      this.canvas = canvas;
    }

    render(sim, analysis) {
      const { w, h, dpr } = syncCanvasSize(this.canvas);
      const ctx = this.canvas.getContext("2d");
      ctx.save();
      ctx.scale(dpr, dpr);

      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, w, h);

      const pad = { l: 48, r: 16, t: 18, b: 34 };
      const pw = Math.max(40, w - pad.l - pad.r);
      const ph = Math.max(40, h - pad.t - pad.b);

      const vMin = 0.4;
      const vMax = 2.6;
      const dMin = 0.0;
      const dMax = 15.0;

      const xOf = (v) => pad.l + ((v - vMin) / (vMax - vMin)) * pw;
      const yOf = (d) => pad.t + ph - ((d - dMin) / (dMax - dMin)) * ph;

      // Recorte del area de grafica para regiones segura vs falla
      ctx.save();
      ctx.beginPath();
      ctx.rect(pad.l, pad.t, pw, ph);
      ctx.clip();

      const pts = analysis.curva_susto.filter((p) => p.dur_crit !== null);

      // Fondo: zona que supera la banda sonora (ambar suave) arriba, zona contenida (verde suave) debajo
      ctx.fillStyle = "rgba(217, 130, 24, 0.11)";
      ctx.fillRect(pad.l, pad.t, pw, ph);

      if (pts.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(xOf(pts[0].v), yOf(0));
        for (const p of pts) {
          ctx.lineTo(xOf(p.v), yOf(Math.min(dMax + 1, p.dur_crit)));
        }
        ctx.lineTo(xOf(pts[pts.length - 1].v), yOf(0));
        ctx.closePath();
        ctx.fillStyle = "rgba(47, 125, 74, 0.15)";
        ctx.fill();

        // Linea de limite teorico de la banda sonora (e = -5 m)
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
          const px = xOf(pts[i].v);
          const py = yOf(pts[i].dur_crit);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = "#C26D0E";
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }

      // Grilla
      ctx.strokeStyle = "rgba(100, 115, 104, 0.18)";
      ctx.lineWidth = 1;
      for (let d = 3; d <= 15; d += 3) {
        const py = yOf(d);
        ctx.beginPath(); ctx.moveTo(pad.l, py); ctx.lineTo(pad.l + pw, py); ctx.stroke();
      }
      for (let v = 0.5; v <= 2.51; v += 0.5) {
        const px = xOf(v);
        ctx.beginPath(); ctx.moveTo(px, pad.t); ctx.lineTo(px, pad.t + ph); ctx.stroke();
      }

      // Etiquetas de regiones (teoricas, sin marcar falla antes de 3 pulsos)
      ctx.font = "600 10.5px 'IBM Plex Sans', system-ui, sans-serif";
      ctx.fillStyle = "#8A4F08";
      ctx.textAlign = "right";
      ctx.fillText("SUPERA BANDA SONORA (e ≤ −5 m)", pad.l + pw - 8, pad.t + 16);
      ctx.fillStyle = "#22613A";
      ctx.textAlign = "left";
      ctx.fillText("CONTIENE EN BANDA", pad.l + 8, pad.t + ph - 10);

      // Pin de referencia para corrida de 1,0 m/s
      const ref1 = analysis.tabla_susto.find((r) => Math.abs(r.velocidad - 1.0) < 0.01);
      if (ref1 && ref1.dur_crit !== null && ref1.dur_crit <= dMax) {
        const rx = xOf(1.0);
        const ry = yOf(ref1.dur_crit);
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = "rgba(27, 36, 30, 0.45)";
        ctx.beginPath();
        ctx.moveTo(rx, yOf(0));
        ctx.lineTo(rx, ry);
        ctx.lineTo(pad.l, ry);
        ctx.stroke();
        ctx.restore();

        ctx.beginPath();
        ctx.arc(rx, ry, 4, 0, Math.PI * 2);
        ctx.fillStyle = "#1B241E";
        ctx.fill();

        ctx.font = "600 10px 'IBM Plex Mono', monospace";
        ctx.fillStyle = "#1B241E";
        ctx.textAlign = "left";
        ctx.fillText("1,0 m/s → " + ref1.dur_crit.toFixed(1) + " s", rx + 7, ry - 6);
      }

      // Punto actual de los sliders (susto_vel, susto_dur)
      const cx = xOf(Math.max(vMin, Math.min(vMax, sim.susto_vel)));
      const cy = yOf(Math.max(dMin, Math.min(dMax, sim.susto_dur)));
      const superaActual = analysis.evalSusto.supera_banda;

      ctx.beginPath();
      ctx.arc(cx, cy, 7.5, 0, Math.PI * 2);
      ctx.fillStyle = superaActual ? "rgba(217, 130, 24, 0.25)" : "rgba(47, 125, 74, 0.25)";
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx, cy, 4.8, 0, Math.PI * 2);
      ctx.fillStyle = superaActual ? "#D98218" : "#2F7D4A";
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 1.6;
      ctx.fill();
      ctx.stroke();

      ctx.restore();

      // Ejes y etiquetas numericas
      ctx.strokeStyle = "#CBD4CA";
      ctx.lineWidth = 1;
      ctx.strokeRect(pad.l, pad.t, pw, ph);

      ctx.font = "10px 'IBM Plex Mono', monospace";
      ctx.fillStyle = "#5B695E";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      for (let d = 0; d <= 15; d += 3) {
        ctx.fillText(d + " s", pad.l - 6, yOf(d));
      }

      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      for (let v = 0.5; v <= 2.51; v += 0.5) {
        ctx.fillText(v.toFixed(1), xOf(v), pad.t + ph + 5);
      }

      ctx.font = "500 10.5px 'IBM Plex Sans', system-ui, sans-serif";
      ctx.fillStyle = "#3F4D43";
      ctx.fillText("Velocidad de susto / corrida [m/s]", pad.l + pw / 2, h - 13);

      ctx.save();
      ctx.translate(12, pad.t + ph / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = "center";
      ctx.fillText("Duración [s]", 0, 0);
      ctx.restore();

      ctx.restore();
    }
  }

  // Grafico interactivo del Plano complejo s (polos de transferencia global, Fig. 3 TFI)
  class SPlaneChart {
    constructor(canvas) {
      this.canvas = canvas;
    }

    render(estab) {
      if (!this.canvas || !estab) return;
      const { w, h, dpr } = syncCanvasSize(this.canvas);
      const ctx = this.canvas.getContext("2d");
      ctx.save();
      ctx.scale(dpr, dpr);

      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, w, h);

      const pad = { l: 44, r: 16, t: 16, b: 30 };
      const pw = Math.max(40, w - pad.l - pad.r);
      const ph = Math.max(40, h - pad.t - pad.b);

      // Rango dinamico en Re e Im asegurando ver polos PD, P y eje imaginario
      const allP = estab.pd.polos.concat(estab.pSolo.polos);
      let minRe = -1.4;
      let maxIm = 0.7;
      for (const p of allP) {
        if (p.re - 0.25 < minRe) minRe = Math.floor((p.re - 0.25) * 2) / 2;
        if (Math.abs(p.im) + 0.2 > maxIm) maxIm = Math.ceil((Math.abs(p.im) + 0.2) * 2) / 2;
      }
      const maxRe = 0.35;
      const minIm = -maxIm;

      const xOf = (re) => pad.l + ((re - minRe) / (maxRe - minRe)) * pw;
      const yOf = (im) => pad.t + ph - ((im - minIm) / (maxIm - minIm)) * ph;

      // Semiplano derecho inestable sombreado en rojo tenue
      const xZero = xOf(0);
      ctx.fillStyle = "rgba(201, 54, 43, 0.08)";
      ctx.fillRect(xZero, pad.t, pad.l + pw - xZero, ph);

      // Semiplano izquierdo estable sombreado en verde muy tenue
      ctx.fillStyle = "rgba(47, 125, 74, 0.05)";
      ctx.fillRect(pad.l, pad.t, xZero - pad.l, ph);

      // Grilla
      ctx.strokeStyle = "#E8ECE7";
      ctx.lineWidth = 1;
      for (let i = 0; i <= 4; i++) {
        const re = minRe + ((maxRe - minRe) * i) / 4;
        const px = xOf(re);
        ctx.beginPath(); ctx.moveTo(px, pad.t); ctx.lineTo(px, pad.t + ph); ctx.stroke();
      }
      for (let i = 0; i <= 4; i++) {
        const im = minIm + ((maxIm - minIm) * i) / 4;
        const py = yOf(im);
        ctx.beginPath(); ctx.moveTo(pad.l, py); ctx.lineTo(pad.l + pw, py); ctx.stroke();
      }

      // Ejes Re=0 e Im=0
      ctx.strokeStyle = "#5B695E";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(xZero, pad.t); ctx.lineTo(xZero, pad.t + ph);
      ctx.moveTo(pad.l, yOf(0)); ctx.lineTo(pad.l + pw, yOf(0));
      ctx.stroke();

      // Polos Control P (cruces azules, referencia Tabla 3 / Fig. 3)
      ctx.strokeStyle = "#1E6FA8";
      ctx.lineWidth = 1.8;
      for (const p of estab.pSolo.polos) {
        const px = xOf(p.re);
        const py = yOf(p.im);
        ctx.beginPath();
        ctx.moveTo(px - 4.5, py - 4.5); ctx.lineTo(px + 4.5, py + 4.5);
        ctx.moveTo(px + 4.5, py - 4.5); ctx.lineTo(px - 4.5, py + 4.5);
        ctx.stroke();
      }

      // Polos Control PD actual (circulos naranja/rojo)
      for (const p of estab.pd.polos) {
        const px = xOf(p.re);
        const py = yOf(p.im);
        ctx.beginPath();
        ctx.arc(px, py, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(217, 130, 24, 0.22)";
        ctx.fill();
        ctx.strokeStyle = "#D97706";
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }

      // Etiquetas de regiones y leyenda
      ctx.font = "600 9.5px 'IBM Plex Sans', system-ui, sans-serif";
      ctx.fillStyle = "#22613A";
      ctx.textAlign = "left";
      ctx.fillText("Estable (Re < 0)", pad.l + 6, pad.t + 12);
      ctx.fillStyle = "#9B251D";
      ctx.textAlign = "right";
      ctx.fillText("Inestable", pad.l + pw - 5, pad.t + 12);

      // Leyenda compacta abajo izquierda
      ctx.font = "500 9.5px 'IBM Plex Mono', monospace";
      ctx.textAlign = "left";
      ctx.fillStyle = "#1E6FA8";
      ctx.fillText("× P (Kd=0)", pad.l + 6, pad.t + ph - 18);
      ctx.fillStyle = "#B45309";
      ctx.fillText("○ PD actual", pad.l + 6, pad.t + ph - 6);

      // Marco y ticks
      ctx.strokeStyle = "#CBD4CA";
      ctx.lineWidth = 1;
      ctx.strokeRect(pad.l, pad.t, pw, ph);

      ctx.font = "9.5px 'IBM Plex Mono', monospace";
      ctx.fillStyle = "#5B695E";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      for (let i = 0; i <= 4; i++) {
        const re = minRe + ((maxRe - minRe) * i) / 4;
        ctx.fillText(re.toFixed(2), xOf(re), pad.t + ph + 4);
      }
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      for (const im of [minIm, 0, maxIm]) {
        ctx.fillText(im.toFixed(1) + "j", pad.l - 5, yOf(im));
      }

      ctx.font = "500 10px 'IBM Plex Sans', system-ui, sans-serif";
      ctx.fillStyle = "#3F4D43";
      ctx.textAlign = "center";
      ctx.fillText("Parte real Re(s)", pad.l + pw / 2, h - 10);

      ctx.restore();
    }
  }

  global.CercoApp = global.CercoApp || {};
  global.CercoApp.SignalCharts = SignalCharts;
  global.CercoApp.FailureMapChart = FailureMapChart;
  global.CercoApp.SPlaneChart = SPlaneChart;
})(window);
