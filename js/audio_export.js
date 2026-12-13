/**
 * AUDIO REAL DEL BUZZER (Web Audio API) Y EXPORTADOR ACADEMICO HD (CSV, PNG, LOG)
 * - Sintetiza f_tono = 1000 + 3000·|u| Hz (Same Sky CPT-1495CI-300; silenciado por defecto).
 * - Exporta CSV compatible con Excel (UTF-8 BOM), captura PNG del potrero con fondo blanco,
 *   reporte PNG alta resolucion (2200x1720, fondo blanco) de las 6 senales estilo Figura 6 del TFI,
 *   mapa de umbral PNG HD (1400x900), plano s PNG HD (1400x900) y bitacora IoT en TXT/JSON.
 */
(function (global) {
  "use strict";

  const { PARAMS, HARDWARE } = global.CercoApp;

  function fmtComma(val, dec) {
    return Number(val).toFixed(dec).replace(".", ",");
  }

  // =========================================================================
  // SINTETIZADOR DEL BUZZER PIEZOELECTRICO (Same Sky CPT-1495CI-300, Web Audio API)
  // =========================================================================
  class BuzzerAudio {
    constructor() {
      this.ctx = null;
      this.osc = null;
      this.gain = null;
      this.habilitado = false;
      this._ultimoPulso = 0;
    }

    init() {
      if (this.ctx) return;
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.osc = this.ctx.createOscillator();
      this.osc.type = "triangle"; // mas suave que cuadrada en altavoces de notebook
      this.osc.frequency.value = PARAMS.F_MIN;
      this.gain = this.ctx.createGain();
      this.gain.gain.value = 0.0;
      this.osc.connect(this.gain);
      this.gain.connect(this.ctx.destination);
      this.osc.start();
    }

    toggle() {
      if (!this.habilitado) {
        this.init();
        if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
        this.habilitado = true;
      } else {
        this.habilitado = false;
        this.silenciar();
      }
      return this.habilitado;
    }

    silenciar() {
      if (this.gain && this.ctx) {
        this.gain.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.02);
      }
    }

    actualizar(sim, pausado) {
      if (!this.habilitado || !this.ctx || !this.gain || !this.osc) return;
      const now = this.ctx.currentTime;
      if (pausado || sim.escape || sim.lazo_abierto || sim.u >= -0.01) {
        this.gain.gain.setTargetAtTime(0.0, now, 0.025);
        return;
      }
      const freq = Math.max(PARAMS.F_MIN, Math.min(PARAMS.F_MAX, sim.f_tono));
      const amp = 0.018 + 0.032 * Math.abs(sim.u);
      this.osc.frequency.setTargetAtTime(freq, now, 0.03);
      this.gain.gain.setTargetAtTime(amp, now, 0.03);

      if (sim.total_pulsos > this._ultimoPulso) {
        this._ultimoPulso = sim.total_pulsos;
        this.dispararClickPulso();
      }
    }

    dispararClickPulso() {
      if (!this.ctx || !this.habilitado) return;
      const now = this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(240, now);
      o.frequency.exponentialRampToValueAtTime(90, now + 0.14);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(now);
      o.stop(now + 0.16);
    }
  }

  // =========================================================================
  // UTILIDADES DE DESCARGA
  // =========================================================================
  function descargarBlob(blob, nombre) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function descargarCanvasPNG(canvas, nombre) {
    canvas.toBlob((blob) => {
      if (blob) descargarBlob(blob, nombre);
    }, "image/png");
  }

  // =========================================================================
  // EXPORTADOR ACADEMICO HD (CSV, PNG POTRERO, PNG 6 SENALES, UMBRAL, PLANO s, LOG)
  // =========================================================================
  const Exportador = {
    generarCSVTexto(sim) {
      const s = sim.sesion;
      const n = s.t.len;
      if (n === 0) return "";
      const header = [
        "t_s", "theta_i_m", "theta_o_m", "f_m", "e_m", "e_real_m",
        "u", "u_P", "u_D", "f_tono_Hz", "pulso", "theta_d_ms",
        "T_s", "cep_efectivo_m", "bateria_pct", "v_bat_V", "bat_mah", "falla"
      ].join(";");
      const rows = [header];
      for (let i = 0; i < n; i++) {
        rows.push([
          s.t.at(i).toFixed(2),
          s.theta_i.at(i).toFixed(2),
          s.theta_o.at(i).toFixed(3),
          s.f.at(i).toFixed(3),
          s.e.at(i).toFixed(3),
          s.e_real.at(i).toFixed(3),
          s.u.at(i).toFixed(3),
          s.u_P.at(i).toFixed(3),
          s.u_D.at(i).toFixed(3),
          s.f_tono.at(i).toFixed(0),
          s.pulso.at(i).toFixed(0),
          s.theta_d.at(i).toFixed(3),
          s.T.at(i).toFixed(2),
          s.cep_ef.at(i).toFixed(2),
          s.bat.at(i).toFixed(2),
          s.v_bat.at(i).toFixed(3),
          s.bat_mah.at(i).toFixed(1),
          s.falla.at(i).toFixed(0)
        ].join(";"));
      }
      return rows.join("\r\n");
    },

    exportarCSV(sim) {
      const texto = this.generarCSVTexto(sim);
      if (!texto) return false;
      const blob = new Blob(["\uFEFF" + texto], { type: "text/csv;charset=utf-8;" });
      descargarBlob(blob, "telemetria_cerco_virtual_t" + Math.round(sim.t) + "s.csv");
      return true;
    },

    exportarPotreroPNG(canvas3d, sim) {
      const out = document.createElement("canvas");
      const footerH = 74;
      out.width = Math.max(canvas3d.width, 960);
      const scale = out.width / canvas3d.width;
      const imgH = Math.round(canvas3d.height * scale);
      out.height = imgH + footerH;
      const ctx = out.getContext("2d");

      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, out.width, out.height);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(canvas3d, 0, 0, out.width, imgH);
      ctx.imageSmoothingEnabled = true;

      // Barra tecnica inferior con fondo blanco/claro y valores exactos del TFI
      const y0 = imgH;
      ctx.fillStyle = "#F8FAF7";
      ctx.fillRect(0, y0, out.width, footerH);
      ctx.strokeStyle = "#CBD4CA";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, y0); ctx.lineTo(out.width, y0); ctx.stroke();

      const fs = Math.max(14, Math.round(out.width / 74));
      ctx.fillStyle = "#1B241E";
      ctx.font = "600 " + fs + "px 'IBM Plex Mono', monospace";
      ctx.textBaseline = "middle";
      const l1 =
        "t = " + fmtComma(sim.t, 1) + " s | X_lím = " + fmtComma(sim.X_lim, 0) + " m | θ_i = " + fmtComma(sim.theta_i, 1) +
        " m | θ_o = " + fmtComma(sim.theta_o, 2) + " m | f = " + fmtComma(sim.f, 2) + " m | e = " + fmtComma(sim.e, 2) + " m";
      const l2 =
        "u = " + fmtComma(sim.u, 2) + " (P=" + fmtComma(sim.u_P, 2) + ", D=" + fmtComma(sim.u_D, 2) + ", " + Math.round(sim.f_tono) +
        " Hz) | θ_d = " + fmtComma(sim.theta_d, 2) + " m/s | NEO-6M CEP=" + fmtComma(sim.cep_efectivo, 1) +
        " m" + (sim.sbas_activo ? " (SBAS)" : "") + " | Bat " + fmtComma(sim.v_bat, 2) + " V (" + fmtComma(sim.bateria_pct, 0) + "%) | " + sim.estado;
      ctx.fillText(l1, 18, y0 + footerH * 0.34);
      ctx.fillStyle = "#46554B";
      ctx.fillText(l2, 18, y0 + footerH * 0.72);

      descargarCanvasPNG(out, "potrero_cerco_virtual_t" + Math.round(sim.t) + "s.png");
    },

    // Reporte alta resolucion 2200x1720 fondo blanco puro — estilo Figura 6 del TFI
    renderReporte6SenalesCanvas(sim) {
      const s = sim.sesion;
      const n = s.t.len;
      if (n < 2) return null;

      const W = 2200;
      const H = 1720;
      const out = document.createElement("canvas");
      out.width = W;
      out.height = H;
      const ctx = out.getContext("2d");

      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, W, H);

      // Detectar si X_lim cambio durante la sesion (ej. 80 -> 60 m en Escenario Fig. 6)
      const xLimIni = s.theta_i.at(0) + PARAMS.BANDA;
      const xLimFin = s.theta_i.at(n - 1) + PARAMS.BANDA;
      const xLimTxt = Math.abs(xLimIni - xLimFin) > 0.1
        ? fmtComma(xLimIni, 0) + "→" + fmtComma(xLimFin, 0) + " m"
        : fmtComma(xLimFin, 0) + " m";

      // Cabecera academica limpia
      ctx.fillStyle = "#162019";
      ctx.font = "700 30px 'IBM Plex Sans', system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillText("Cerco virtual para ganado — Evolución temporal de las seis señales del lazo de control", 64, 52);

      ctx.fillStyle = "#4B594F";
      ctx.font = "500 18px 'IBM Plex Mono', monospace";
      ctx.fillText(
        "X_lím = " + xLimTxt + " · K_p = " + fmtComma(sim.K_p, 2) + " m⁻¹ · K_d = " + fmtComma(sim.K_d, 2) +
        " s/m · K = " + fmtComma(sim.K, 2) + " m/s · τ = " + fmtComma(sim.tau, 1) + " s · NEO-6M CEP = " +
        fmtComma(sim.cep, 1) + " m (" + (sim.sbas_activo ? "SBAS ON" : "sin SBAS") + ") · " +
        (sim.lazo_abierto ? "Lazo abierto" : "Lazo cerrado PD") + " · Pulsos = " + sim.total_pulsos + " · Fallas = " + sim.total_fallas,
        64, 84
      );

      const tMin = s.t.at(0);
      const tMax = Math.max(tMin + 1, s.t.at(n - 1));
      const tdCrit = Math.min(sim.K * sim.K_p * PARAMS.BANDA, sim.K);

      const panels = [
        { title: "1) Señal de entrada θ_i [m] (sólida) y límite virtual X_lím [m] (trazos)", key: "theta_i", col: "#C9362B", refBand: true },
        { title: "2) Salida real θ_o [m] (banda de advertencia sombreada y límite X_lím en trazos)", key: "theta_o", col: "#7A4624", showDynBand: true },
        { title: "3) Realimentación f [m] (u-blox NEO-6M + filtro α-β)", key: "f", col: "#1E6FA8", showDynBand: true },
        { title: "4) Señal de error e = θ_i − f [m] (0 m zona segura · −5 m umbral de pulso)", key: "e", col: "#6E3EA8", errLines: true },
        { title: "5) Acción de control u = K_p·e + K_d·de/dt (u ámbar · u_P azul trazos · u_D rojo puntos · ▼ pulso)", key: "u", col: "#D97706", isU: true },
        { title: "6) Perturbación θ_d [m/s] (trazos rojos = θ_d,crít = " + fmtComma(tdCrit, 2) + " m/s)", key: "theta_d", col: "#2F7D4A", isTd: true }
      ];

      const left = 132;
      const right = 54;
      const pw = W - left - right;
      const topStart = 128;
      const panelH = 216;
      const gap = 42;

      const xOf = (t) => left + ((t - tMin) / (tMax - tMin)) * pw;

      for (let pIdx = 0; pIdx < panels.length; pIdx++) {
        const pf = panels[pIdx];
        const py0 = topStart + pIdx * (panelH + gap);
        const ser = s[pf.key];

        let lo = Infinity, hi = -Infinity;
        if (pf.isU) {
          lo = -1.30; hi = 0.15;
        } else {
          for (let i = 0; i < n; i++) {
            const v = ser.at(i);
            if (v < lo) lo = v;
            if (v > hi) hi = v;
            if (pf.showDynBand) {
              const ti = s.theta_i.at(i);
              if (ti < lo) lo = ti;
              if (ti + PARAMS.BANDA > hi) hi = ti + PARAMS.BANDA;
            }
          }
          if (pf.refBand) hi += PARAMS.BANDA;
          if (pf.errLines) { lo = Math.min(lo, -PARAMS.BANDA - 1.0); hi = Math.max(hi, 1.0); }
          if (pf.isTd) { lo = 0.0; hi = Math.max(hi, tdCrit * 1.08); }
          const padY = pf.isTd ? 0.08 * (hi - lo) : Math.max(0.6, 0.14 * (hi - lo));
          lo = pf.isTd ? -0.05 : lo - padY;
          hi += padY;
        }
        const yOf = (y) => py0 + panelH - ((y - lo) / (hi - lo)) * panelH;

        // Titulo del panel
        ctx.fillStyle = "#162019";
        ctx.font = "600 18.5px 'IBM Plex Sans', system-ui, sans-serif";
        ctx.textAlign = "left";
        ctx.textBaseline = "alphabetic";
        ctx.fillText(pf.title, left, py0 - 10);

        // Zonas sombreadas de eventos (pasto / susto / cambio de limite)
        for (const z of sim.zonas_eventos) {
          if (z.b < tMin || z.a > tMax) continue;
          const xa = Math.max(left, xOf(z.a));
          const xb = Math.min(left + pw, xOf(Math.max(z.b, z.a + 1.5)));
          if (xb > xa) {
            ctx.fillStyle = "rgba(107, 124, 112, 0.14)";
            ctx.fillRect(xa, py0, Math.max(3, xb - xa), panelH);
            if (pIdx === 0) {
              ctx.fillStyle = "#35443A";
              ctx.font = "600 14.5px 'IBM Plex Sans', sans-serif";
              ctx.textAlign = "left";
              ctx.fillText(z.label, xa + 5, py0 + 18);
            }
          }
        }

        // Banda dinamica [theta_i(t), X_lim(t)] en paneles 2 y 3
        if (pf.showDynBand) {
          ctx.save();
          ctx.beginPath(); ctx.rect(left, py0, pw, panelH); ctx.clip();
          const stepBand = Math.max(1, Math.floor(n / 600));
          ctx.fillStyle = "rgba(217, 130, 24, 0.13)";
          ctx.beginPath();
          for (let i = 0; i < n; i += stepBand) {
            const px = xOf(s.t.at(i));
            const py = yOf(s.theta_i.at(i) + PARAMS.BANDA);
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.lineTo(xOf(s.t.at(n - 1)), yOf(s.theta_i.at(n - 1) + PARAMS.BANDA));
          for (let i = n - 1; i >= 0; i -= stepBand) {
            ctx.lineTo(xOf(s.t.at(i)), yOf(s.theta_i.at(i)));
          }
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // Bandas de error en panel 4
        if (pf.errLines) {
          ctx.save();
          ctx.beginPath(); ctx.rect(left, py0, pw, panelH); ctx.clip();
          ctx.fillStyle = "rgba(217, 130, 24, 0.11)";
          ctx.fillRect(left, yOf(0), pw, yOf(-PARAMS.BANDA) - yOf(0));
          ctx.fillStyle = "rgba(201, 54, 43, 0.08)";
          ctx.fillRect(left, yOf(-PARAMS.BANDA), pw, (py0 + panelH) - yOf(-PARAMS.BANDA));
          ctx.restore();
        }

        // Grilla Y y ticks
        ctx.strokeStyle = "#E4EAE3";
        ctx.lineWidth = 1.2;
        ctx.font = "500 15px 'IBM Plex Mono', monospace";
        ctx.fillStyle = "#4A584E";
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        const yTicks = 4;
        for (let k = 0; k <= yTicks; k++) {
          const yv = lo + ((hi - lo) * k) / yTicks;
          const yy = yOf(yv);
          ctx.beginPath(); ctx.moveTo(left, yy); ctx.lineTo(left + pw, yy); ctx.stroke();
          ctx.fillText(fmtComma(yv, pf.isTd || pf.isU ? 2 : 1), left - 12, yy);
        }

        // Grilla X (pasos limpios en segundos)
        const spanT = tMax - tMin;
        const stepX = spanT > 400 ? 50 : (spanT > 200 ? 40 : (spanT > 100 ? 20 : 10));
        const firstTick = Math.ceil(tMin / stepX) * stepX;
        for (let tv = firstTick; tv <= tMax + 1e-6; tv += stepX) {
          const xx = xOf(tv);
          ctx.beginPath(); ctx.moveTo(xx, py0); ctx.lineTo(xx, py0 + panelH); ctx.stroke();
          if (pIdx === panels.length - 1) {
            ctx.textAlign = "center";
            ctx.textBaseline = "top";
            ctx.fillStyle = "#2E3A32";
            ctx.fillText(Math.round(tv) + " s", xx, py0 + panelH + 9);
          }
        }

        // Lineas de referencia especiales
        if (pf.errLines) {
          ctx.strokeStyle = "#2F7D4A"; ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.moveTo(left, yOf(0)); ctx.lineTo(left + pw, yOf(0)); ctx.stroke();
          ctx.save(); ctx.setLineDash([8, 5]); ctx.strokeStyle = "#C9362B"; ctx.lineWidth = 1.8;
          ctx.beginPath(); ctx.moveTo(left, yOf(-PARAMS.BANDA)); ctx.lineTo(left + pw, yOf(-PARAMS.BANDA)); ctx.stroke();
          ctx.restore();
        }
        if (pf.isU) {
          ctx.strokeStyle = "#9BA89D"; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(left, yOf(0)); ctx.lineTo(left + pw, yOf(0)); ctx.stroke();
          ctx.save(); ctx.setLineDash([6, 5]); ctx.strokeStyle = "rgba(201,54,43,0.65)"; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(left, yOf(-1)); ctx.lineTo(left + pw, yOf(-1)); ctx.stroke();
          ctx.restore();
        }
        if (pf.isTd) {
          ctx.save(); ctx.setLineDash([8, 5]); ctx.strokeStyle = "rgba(201,54,43,0.8)"; ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.moveTo(left, yOf(tdCrit)); ctx.lineTo(left + pw, yOf(tdCrit)); ctx.stroke();
          ctx.restore();
        }

        const trazar = (series, color, lw, dash, offset) => {
          ctx.save();
          ctx.beginPath(); ctx.rect(left, py0, pw, panelH); ctx.clip();
          if (dash) ctx.setLineDash(dash);
          ctx.strokeStyle = color; ctx.lineWidth = lw;
          ctx.beginPath();
          for (let i = 0; i < n; i++) {
            const px = xOf(s.t.at(i));
            const py = yOf(series.at(i) + (offset || 0));
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.restore();
        };

        if (pf.showDynBand) {
          trazar(s.theta_i, "rgba(217, 130, 24, 0.78)", 1.5, [7, 5], 0);
          trazar(s.theta_i, "rgba(201, 54, 43, 0.85)", 1.6, [5, 5], PARAMS.BANDA);
        }

        if (pf.isU) {
          trazar(s.u_P, "#1E6FA8", 1.7, [8, 5], 0);
          trazar(s.u_D, "#C9362B", 1.8, [3, 4], 0);
          trazar(s.u, pf.col, 2.7, null, 0);
          const pyM = yOf(-1.16);
          ctx.fillStyle = "#C9362B";
          for (let i = 0; i < n; i++) {
            if (s.pulso.at(i) > 0.5) {
              const px = xOf(s.t.at(i));
              ctx.beginPath();
              ctx.moveTo(px, pyM + 7); ctx.lineTo(px - 7, pyM - 7); ctx.lineTo(px + 7, pyM - 7);
              ctx.closePath(); ctx.fill();
            }
          }
        } else {
          trazar(ser, pf.col, 2.5, null, 0);
          if (pf.refBand) trazar(ser, "#C9362B", 1.8, [10, 6], PARAMS.BANDA);
        }

        // Marco nitido
        ctx.strokeStyle = "#8C9B8F";
        ctx.lineWidth = 1.6;
        ctx.strokeRect(left, py0, pw, panelH);
      }

      ctx.fillStyle = "#3E4C42";
      ctx.font = "500 16px 'IBM Plex Sans', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(
        "Tiempo [s] — Simulador Web Cerco Virtual para Ganado (UTN FRBA · Teoría de Control · nRF52832 + u-blox NEO-6M)",
        W / 2, H - 20
      );
      return out;
    },

    exportarReporte6SenalesPNG(sim) {
      const out = this.renderReporte6SenalesCanvas(sim);
      if (!out) return false;
      descargarCanvasPNG(out, "reporte_6_senales_t" + Math.round(sim.t) + "s.png");
      return true;
    },

    // Mapa de umbral de falla HD (1400x900, fondo blanco puro)
    renderMapaUmbralHDCanvas(sim, analysis) {
      const W = 1400;
      const H = 900;
      const out = document.createElement("canvas");
      out.width = W;
      out.height = H;
      const ctx = out.getContext("2d");

      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = "#162019";
      ctx.font = "700 24px 'IBM Plex Sans', system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("Frontera teórica de contención en banda sonora (velocidad vs. duración)", 68, 46);

      ctx.fillStyle = "#4B594F";
      ctx.font = "500 15px 'IBM Plex Mono', monospace";
      ctx.fillText(
        "K_p = " + fmtComma(sim.K_p, 2) + " m⁻¹ · K_d = " + fmtComma(sim.K_d, 2) +
        " s/m · K = " + fmtComma(sim.K, 2) + " m/s · τ = " + fmtComma(sim.tau, 1) +
        " s · θ_d,base = " + fmtComma(sim.theta_d_base, 2) + " m/s · θ_d,crít = " +
        fmtComma(analysis.theta_d_critica_sostenida, 2) + " m/s",
        68, 72
      );

      const pad = { l: 104, r: 44, t: 104, b: 84 };
      const pw = W - pad.l - pad.r;
      const ph = H - pad.t - pad.b;
      const vMin = 0.4, vMax = 2.6, dMin = 0.0, dMax = 15.0;
      const xOf = (v) => pad.l + ((v - vMin) / (vMax - vMin)) * pw;
      const yOf = (d) => pad.t + ph - ((d - dMin) / (dMax - dMin)) * ph;

      ctx.save();
      ctx.beginPath(); ctx.rect(pad.l, pad.t, pw, ph); ctx.clip();

      const pts = analysis.curva_susto.filter((p) => p.dur_crit !== null);
      ctx.fillStyle = "rgba(217, 130, 24, 0.11)";
      ctx.fillRect(pad.l, pad.t, pw, ph);

      if (pts.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(xOf(pts[0].v), yOf(0));
        for (const p of pts) ctx.lineTo(xOf(p.v), yOf(Math.min(dMax + 1, p.dur_crit)));
        ctx.lineTo(xOf(pts[pts.length - 1].v), yOf(0));
        ctx.closePath();
        ctx.fillStyle = "rgba(47, 125, 74, 0.15)";
        ctx.fill();

        ctx.beginPath();
        pts.forEach((p, i) => {
          if (i === 0) ctx.moveTo(xOf(p.v), yOf(p.dur_crit));
          else ctx.lineTo(xOf(p.v), yOf(p.dur_crit));
        });
        ctx.strokeStyle = "#C26D0E";
        ctx.lineWidth = 3.2;
        ctx.stroke();
      }

      ctx.strokeStyle = "rgba(100, 115, 104, 0.22)";
      ctx.lineWidth = 1.2;
      for (let d = 3; d <= 15; d += 3) {
        ctx.beginPath(); ctx.moveTo(pad.l, yOf(d)); ctx.lineTo(pad.l + pw, yOf(d)); ctx.stroke();
      }
      for (let v = 0.5; v <= 2.51; v += 0.5) {
        ctx.beginPath(); ctx.moveTo(xOf(v), pad.t); ctx.lineTo(xOf(v), pad.t + ph); ctx.stroke();
      }

      ctx.font = "700 18px 'IBM Plex Sans', sans-serif";
      ctx.fillStyle = "#8A4F08"; ctx.textAlign = "right";
      ctx.fillText("SUPERA BANDA SONORA (e ≤ −5 m · estimación teórica)", pad.l + pw - 20, pad.t + 36);
      ctx.fillStyle = "#22613A"; ctx.textAlign = "left";
      ctx.fillText("CONTIENE DENTRO DE LA BANDA", pad.l + 20, pad.t + ph - 22);

      const ref1 = analysis.tabla_susto.find((r) => Math.abs(r.velocidad - 1.0) < 0.01);
      if (ref1 && ref1.dur_crit !== null && ref1.dur_crit <= dMax) {
        const rx = xOf(1.0), ry = yOf(ref1.dur_crit);
        ctx.save();
        ctx.setLineDash([6, 5]); ctx.strokeStyle = "rgba(27,36,30,0.5)"; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(rx, yOf(0)); ctx.lineTo(rx, ry); ctx.lineTo(pad.l, ry); ctx.stroke();
        ctx.restore();
        ctx.beginPath(); ctx.arc(rx, ry, 6.5, 0, Math.PI * 2); ctx.fillStyle = "#1B241E"; ctx.fill();
        ctx.font = "600 16px 'IBM Plex Mono', monospace"; ctx.fillStyle = "#1B241E"; ctx.textAlign = "left";
        ctx.fillText("1,0 m/s → " + fmtComma(ref1.dur_crit, 2) + " s", rx + 12, ry - 10);
      }

      const cx = xOf(Math.max(vMin, Math.min(vMax, sim.susto_vel)));
      const cy = yOf(Math.max(dMin, Math.min(dMax, sim.susto_dur)));
      const superaActual = analysis.evalSusto.supera_banda;
      ctx.beginPath(); ctx.arc(cx, cy, 12, 0, Math.PI * 2);
      ctx.fillStyle = superaActual ? "rgba(217,130,24,0.25)" : "rgba(47,125,74,0.25)"; ctx.fill();
      ctx.beginPath(); ctx.arc(cx, cy, 7.5, 0, Math.PI * 2);
      ctx.fillStyle = superaActual ? "#D98218" : "#2F7D4A";
      ctx.strokeStyle = "#FFFFFF"; ctx.lineWidth = 2.4; ctx.fill(); ctx.stroke();

      ctx.restore();

      ctx.strokeStyle = "#8C9B8F"; ctx.lineWidth = 1.8;
      ctx.strokeRect(pad.l, pad.t, pw, ph);

      ctx.font = "500 15px 'IBM Plex Mono', monospace"; ctx.fillStyle = "#3E4C42";
      ctx.textAlign = "right"; ctx.textBaseline = "middle";
      for (let d = 0; d <= 15; d += 3) ctx.fillText(d + " s", pad.l - 12, yOf(d));
      ctx.textAlign = "center"; ctx.textBaseline = "top";
      for (let v = 0.5; v <= 2.51; v += 0.5) ctx.fillText(fmtComma(v, 1), xOf(v), pad.t + ph + 10);

      ctx.font = "600 17px 'IBM Plex Sans', sans-serif"; ctx.fillStyle = "#162019";
      ctx.fillText("Velocidad de susto / corrida [m/s]", pad.l + pw / 2, H - 30);
      ctx.save();
      ctx.translate(32, pad.t + ph / 2); ctx.rotate(-Math.PI / 2);
      ctx.textAlign = "center"; ctx.fillText("Duración de la corrida [s]", 0, 0);
      ctx.restore();
      return out;
    },

    exportarMapaUmbralPNG(sim, analysis) {
      const out = this.renderMapaUmbralHDCanvas(sim, analysis);
      descargarCanvasPNG(out, "umbral_falla_cerco_virtual.png");
    },

    // Plano complejo s HD (1400x900, fondo blanco puro — estilo Figura 3 del TFI)
    renderPlanoSHDCanvas(sim, estab) {
      const W = 1400;
      const H = 900;
      const out = document.createElement("canvas");
      out.width = W;
      out.height = H;
      const ctx = out.getContext("2d");

      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = "#162019";
      ctx.font = "700 24px 'IBM Plex Sans', system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("Polos de la función de transferencia global en el plano complejo s", 68, 46);

      ctx.fillStyle = "#4B594F";
      ctx.font = "500 15px 'IBM Plex Mono', monospace";
      ctx.fillText(
        "Ec. característica PD: " + fmtComma(estab.pd.a, 1) + "s² + " + fmtComma(estab.pd.b, 2) +
        "s + " + fmtComma(estab.pd.c, 2) + " = 0 · K_p = " + fmtComma(sim.K_p, 2) +
        " m⁻¹ · K_d = " + fmtComma(sim.K_d, 2) + " s/m · K = " + fmtComma(sim.K, 2) +
        " m/s · τ = " + fmtComma(sim.tau, 1) + " s",
        68, 72
      );

      const pad = { l: 108, r: 44, t: 104, b: 84 };
      const pw = W - pad.l - pad.r;
      const ph = H - pad.t - pad.b;

      const allP = estab.pd.polos.concat(estab.pSolo.polos);
      let minRe = -1.0, maxIm = 0.6;
      for (const p of allP) {
        if (p.re - 0.25 < minRe) minRe = Math.floor((p.re - 0.25) * 5) / 5;
        if (Math.abs(p.im) + 0.15 > maxIm) maxIm = Math.ceil((Math.abs(p.im) + 0.15) * 5) / 5;
      }
      const maxRe = 0.3, minIm = -maxIm;
      const xOf = (re) => pad.l + ((re - minRe) / (maxRe - minRe)) * pw;
      const yOf = (im) => pad.t + ph - ((im - minIm) / (maxIm - minIm)) * ph;
      const xZero = xOf(0);

      ctx.fillStyle = "rgba(201, 54, 43, 0.07)";
      ctx.fillRect(xZero, pad.t, pad.l + pw - xZero, ph);
      ctx.fillStyle = "rgba(47, 125, 74, 0.04)";
      ctx.fillRect(pad.l, pad.t, xZero - pad.l, ph);

      ctx.strokeStyle = "#E4EAE3"; ctx.lineWidth = 1.2;
      for (let i = 0; i <= 6; i++) {
        const re = minRe + ((maxRe - minRe) * i) / 6;
        ctx.beginPath(); ctx.moveTo(xOf(re), pad.t); ctx.lineTo(xOf(re), pad.t + ph); ctx.stroke();
      }
      for (let i = 0; i <= 6; i++) {
        const im = minIm + ((maxIm - minIm) * i) / 6;
        ctx.beginPath(); ctx.moveTo(pad.l, yOf(im)); ctx.lineTo(pad.l + pw, yOf(im)); ctx.stroke();
      }

      ctx.strokeStyle = "#46554B"; ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(xZero, pad.t); ctx.lineTo(xZero, pad.t + ph);
      ctx.moveTo(pad.l, yOf(0)); ctx.lineTo(pad.l + pw, yOf(0));
      ctx.stroke();

      // Polos Control P (cruces azules)
      ctx.strokeStyle = "#1E6FA8"; ctx.lineWidth = 3.2;
      for (const p of estab.pSolo.polos) {
        const px = xOf(p.re), py = yOf(p.im);
        ctx.beginPath();
        ctx.moveTo(px - 10, py - 10); ctx.lineTo(px + 10, py + 10);
        ctx.moveTo(px + 10, py - 10); ctx.lineTo(px - 10, py + 10);
        ctx.stroke();
      }

      // Polos Control PD (circulos naranja)
      for (const p of estab.pd.polos) {
        const px = xOf(p.re), py = yOf(p.im);
        ctx.beginPath(); ctx.arc(px, py, 11, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(217, 130, 24, 0.22)"; ctx.fill();
        ctx.strokeStyle = "#D97706"; ctx.lineWidth = 3.4; ctx.stroke();
      }

      ctx.font = "700 16px 'IBM Plex Sans', sans-serif";
      ctx.fillStyle = "#22613A"; ctx.textAlign = "left";
      ctx.fillText("Semiplano izquierdo — Estable (Re < 0)", pad.l + 18, pad.t + 28);
      ctx.fillStyle = "#9B251D"; ctx.textAlign = "right";
      ctx.fillText("Inestable (Re > 0)", pad.l + pw - 16, pad.t + 28);

      // Cuadro de leyenda
      const lx = pad.l + 18, ly = pad.t + ph - 82;
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.strokeStyle = "#CBD4CA"; ctx.lineWidth = 1.4;
      ctx.fillRect(lx, ly, 420, 66); ctx.strokeRect(lx, ly, 420, 66);
      ctx.font = "600 15px 'IBM Plex Mono', monospace"; ctx.textAlign = "left";
      ctx.fillStyle = "#1E6FA8";
      ctx.fillText("×  Control P (K_d = 0):  ζ = " + fmtComma(estab.pSolo.zeta, 3) + " · M_p = " + fmtComma(estab.pSolo.mp, 2) + "%", lx + 12, ly + 24);
      ctx.fillStyle = "#B45309";
      ctx.fillText("○  Control PD actual:    ζ = " + fmtComma(estab.pd.zeta, 3) + " · M_p = " + fmtComma(estab.pd.mp, 2) + "%", lx + 12, ly + 48);

      ctx.strokeStyle = "#8C9B8F"; ctx.lineWidth = 1.8;
      ctx.strokeRect(pad.l, pad.t, pw, ph);

      ctx.font = "500 15px 'IBM Plex Mono', monospace"; ctx.fillStyle = "#3E4C42";
      ctx.textAlign = "center"; ctx.textBaseline = "top";
      for (let i = 0; i <= 6; i++) {
        const re = minRe + ((maxRe - minRe) * i) / 6;
        ctx.fillText(fmtComma(re, 2), xOf(re), pad.t + ph + 10);
      }
      ctx.textAlign = "right"; ctx.textBaseline = "middle";
      for (let i = 0; i <= 6; i++) {
        const im = minIm + ((maxIm - minIm) * i) / 6;
        ctx.fillText(fmtComma(im, 2) + "j", pad.l - 12, yOf(im));
      }

      ctx.font = "600 17px 'IBM Plex Sans', sans-serif"; ctx.fillStyle = "#162019";
      ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
      ctx.fillText("Parte real Re(s) [s⁻¹]", pad.l + pw / 2, H - 26);
      ctx.save();
      ctx.translate(32, pad.t + ph / 2); ctx.rotate(-Math.PI / 2);
      ctx.fillText("Parte imaginaria Im(s) [rad/s]", 0, 0);
      ctx.restore();
      return out;
    },

    exportarPlanoSPNG(sim, estab) {
      const out = this.renderPlanoSHDCanvas(sim, estab);
      descargarCanvasPNG(out, "plano_s_estabilidad_cerco_virtual.png");
    },

    exportarLogTXT(sim) {
      const lines = [
        "BITACORA DE TELEMETRIA Y EVENTOS (CAPA 4 IoT) - CERCO VIRTUAL PARA GANADO",
        "Hardware: nRF52832 | u-blox NEO-6M (SBAS=" + (sim.sbas_activo ? "ON" : "OFF") + ") | CPT-1495CI-300 | LT3750 | NCR18650B + Voltaic P124 | SX1276 LoRa",
        "X_lim=" + sim.X_lim + " m | K_p=" + sim.K_p + " | K_d=" + sim.K_d + " | K=" + sim.K + " | tau=" + sim.tau + " s | V_bat=" + sim.v_bat.toFixed(2) + " V (" + sim.bateria_pct.toFixed(1) + "%)",
        "=".repeat(104)
      ];
      for (const ev of sim.eventos_log) {
        lines.push(
          "t=" + ev.t.toFixed(1).padStart(6, " ") + " s | " +
          ev.tipo.padEnd(12, " ") + " | θ_i=" + ev.theta_i.toFixed(1) + " θ_o=" + ev.theta_o.toFixed(2) +
          " f=" + ev.f.toFixed(2) + " e=" + ev.e.toFixed(2) + " u=" + ev.u.toFixed(2) +
          " θ_d=" + ev.theta_d.toFixed(2) + " | " + ev.detalle
        );
      }
      const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/plain;charset=utf-8;" });
      descargarBlob(blob, "bitacora_cerco_virtual_t" + Math.round(sim.t) + "s.txt");
    },

    exportarLogJSON(sim) {
      const payload = {
        proyecto: "Cerco Virtual para Ganado - TFI Teoria de Control (UTN FRBA)",
        timestamp_sim_s: Number(sim.t.toFixed(2)),
        hardware: HARDWARE,
        parametros: {
          X_lim: sim.X_lim,
          theta_i: sim.theta_i,
          K_p: sim.K_p,
          K_d: sim.K_d,
          K: sim.K,
          tau: sim.tau,
          sbas_activo: sim.sbas_activo,
          cep: sim.cep,
          entrada: sim.entrada,
          lazo_abierto: sim.lazo_abierto,
          clima: sim.clima,
          arboleda_activa: sim.arboleda_activa,
          manada_activa: sim.manada_activa
        },
        resumen: {
          total_pulsos: sim.total_pulsos,
          total_alertas_escape: sim.total_alertas,
          total_fallas: sim.total_fallas,
          excursion_pico_m: Number(sim.excursion_pico_hist.toFixed(2)),
          bateria_pct: Number(sim.bateria_pct.toFixed(2)),
          v_bat_v: Number(sim.v_bat.toFixed(3)),
          bat_mah: Number(sim.bat_mah.toFixed(1)),
          solar_mw: Number(sim.solar_mw.toFixed(1)),
          consumo_mw: Number(sim.consumo_mw.toFixed(1)),
          lt3750: sim.lt3750
        },
        iot: sim.iot,
        eventos: sim.eventos_log
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8;" });
      descargarBlob(blob, "bitacora_cerco_virtual_t" + Math.round(sim.t) + "s.json");
    }
  };

  global.CercoApp = global.CercoApp || {};
  global.CercoApp.BuzzerAudio = BuzzerAudio;
  global.CercoApp.Exportador = Exportador;
})(window);
