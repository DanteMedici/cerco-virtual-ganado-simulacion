/**
 * AUDIO REAL DEL BUZZER (Web Audio API) Y EXPORTADOR PROFESIONAL (CSV, PNG, LOG)
 * - Sintetiza f_tono = 1000 + 3000·|u| Hz (silenciado por defecto).
 * - Exporta CSV compatible con Excel (UTF-8 BOM), captura PNG del potrero,
 *   reporte PNG alta resolucion (1600x1250) de las 6 senales estilo Figura 6 del TFI,
 *   mapa de umbral PNG y bitacora IoT en TXT/JSON.
 */
(function (global) {
  "use strict";

  const { PARAMS } = global.CercoApp;

  // =========================================================================
  // SINTETIZADOR DEL BUZZER PIEZOELECTRICO (Web Audio API)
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
      // Escalar suavemente 1000..4000 Hz manteniendo volumen moderado y agradable
      const freq = Math.max(PARAMS.F_MIN, Math.min(PARAMS.F_MAX, sim.f_tono));
      const amp = 0.018 + 0.032 * Math.abs(sim.u);
      this.osc.frequency.setTargetAtTime(freq, now, 0.03);
      this.gain.gain.setTargetAtTime(amp, now, 0.03);

      // Sonido breve distintivo cuando se dispara un pulso electrico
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
  // EXPORTADOR PROFESIONAL (CSV, PNG POTRERO, PNG 6 SENALES, PNG UMBRAL, LOG)
  // =========================================================================
  const Exportador = {
    generarCSVTexto(sim) {
      const s = sim.sesion;
      const n = s.t.len;
      if (n === 0) return "";
      const header = [
        "t_s", "theta_i_m", "theta_o_m", "f_m", "e_m", "e_real_m",
        "u", "u_P", "u_D", "f_tono_Hz", "pulso", "theta_d_ms",
        "T_s", "cep_efectivo_m", "bateria_pct", "falla"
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
          s.bat.at(i).toFixed(1),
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
      const footerH = 64;
      out.width = canvas3d.width;
      out.height = canvas3d.height + footerH;
      const ctx = out.getContext("2d");

      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(canvas3d, 0, 0);

      // Barra tecnica inferior con valores exactos del documento
      const y0 = canvas3d.height;
      ctx.fillStyle = "#F4F6F3";
      ctx.fillRect(0, y0, out.width, footerH);
      ctx.strokeStyle = "#CBD4CA";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, y0); ctx.lineTo(out.width, y0); ctx.stroke();

      const fs = Math.max(13, Math.round(out.width / 78));
      ctx.fillStyle = "#1B241E";
      ctx.font = "600 " + fs + "px 'IBM Plex Mono', monospace";
      ctx.textBaseline = "middle";
      const l1 =
        "t=" + sim.t.toFixed(1) + " s | X_lím=" + sim.X_lim.toFixed(0) + " m | θ_i=" + sim.theta_i.toFixed(1) +
        " m | θ_o=" + sim.theta_o.toFixed(2) + " m | f=" + sim.f.toFixed(2) + " m | e=" + sim.e.toFixed(2) + " m";
      const l2 =
        "u=" + sim.u.toFixed(2) + " (P=" + sim.u_P.toFixed(2) + ", D=" + sim.u_D.toFixed(2) + ", " + Math.round(sim.f_tono) +
        " Hz) | θ_d=" + sim.theta_d.toFixed(2) + " m/s | Pulsos=" + sim.pulsos + "/3 | " + sim.estado;
      ctx.fillText(l1, 16, y0 + footerH * 0.34);
      ctx.fillStyle = "#46554B";
      ctx.fillText(l2, 16, y0 + footerH * 0.72);

      descargarCanvasPNG(out, "potrero_cerco_virtual_t" + Math.round(sim.t) + "s.png");
    },

    // Reporte alta resolucion 1600x1250 estilo Figura 6 del TFI
    renderReporte6SenalesCanvas(sim) {
      const s = sim.sesion;
      const n = s.t.len;
      if (n < 2) return null;

      const W = 1600;
      const H = 1250;
      const out = document.createElement("canvas");
      out.width = W;
      out.height = H;
      const ctx = out.getContext("2d");

      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, W, H);

      // Cabecera
      ctx.fillStyle = "#1B241E";
      ctx.font = "700 22px 'IBM Plex Sans', system-ui, sans-serif";
      ctx.fillText("Cerco virtual para ganado — Evolución de las 6 señales del lazo de control", 48, 38);

      ctx.fillStyle = "#536156";
      ctx.font = "500 13.5px 'IBM Plex Mono', monospace";
      ctx.fillText(
        "Parámetros: X_lím=" + sim.X_lim.toFixed(0) + " m · K_p=" + sim.K_p.toFixed(2) + " 1/m · K_d=" + sim.K_d.toFixed(2) +
        " s/m · K=" + sim.K.toFixed(2) + " m/s · τ=" + sim.tau.toFixed(1) + " s · CEP=" + sim.cep.toFixed(1) +
        " m · Modo=" + (sim.lazo_abierto ? "Lazo abierto" : "Lazo cerrado PD") + " · Pulsos=" + sim.total_pulsos +
        " · Fallas=" + sim.total_fallas,
        48, 62
      );

      const tMin = s.t.at(0);
      const tMax = Math.max(tMin + 1, s.t.at(n - 1));
      const panels = [
        { title: "1) Entrada θ_i [m] y límite X_lím (trazos)", key: "theta_i", col: "#C9362B", refBand: true },
        { title: "2) Salida real θ_o [m]", key: "theta_o", col: "#7A4624" },
        { title: "3) Realimentación f [m] (GNSS filtrado)", key: "f", col: "#1E6FA8" },
        { title: "4) Error e = θ_i − f [m] (0 m seguro · −5 m falla)", key: "e", col: "#6E3EA8", errLines: true },
        { title: "5) Controlador u = K_p·e + K_d·de/dt (P azul · D rojo · ▼ pulso)", key: "u", col: "#D97706", isU: true },
        { title: "6) Perturbación θ_d [m/s]", key: "theta_d", col: "#2F7D4A" }
      ];

      const left = 96;
      const right = 36;
      const pw = W - left - right;
      const topStart = 88;
      const panelH = 158;
      const gap = 28;
      const stride = n > 2400 ? Math.floor(n / 1800) : 1;

      const xOf = (t) => left + ((t - tMin) / (tMax - tMin)) * pw;

      for (let pIdx = 0; pIdx < panels.length; pIdx++) {
        const pf = panels[pIdx];
        const py0 = topStart + pIdx * (panelH + gap);
        const ser = s[pf.key];

        let lo = Infinity, hi = -Infinity;
        if (pf.isU) {
          lo = -1.35; hi = 0.15;
        } else {
          for (let i = 0; i < n; i += stride) {
            const v = ser.at(i);
            if (v < lo) lo = v;
            if (v > hi) hi = v;
          }
          if (pf.refBand) hi += PARAMS.BANDA;
          if (pf.errLines) { lo = Math.min(lo, -PARAMS.BANDA); hi = Math.max(hi, 0); }
          const padY = Math.max(0.5, 0.15 * (hi - lo));
          lo -= padY; hi += padY;
        }
        const yOf = (y) => py0 + panelH - ((y - lo) / (hi - lo)) * panelH;

        // Titulo panel
        ctx.fillStyle = "#1B241E";
        ctx.font = "600 13px 'IBM Plex Sans', system-ui, sans-serif";
        ctx.textAlign = "left";
        ctx.fillText(pf.title, left, py0 - 7);

        // Zonas sombreadas de eventos (pasto / susto)
        for (const z of sim.zonas_eventos) {
          if (z.b < tMin || z.a > tMax) continue;
          const xa = Math.max(left, xOf(z.a));
          const xb = Math.min(left + pw, xOf(z.b));
          if (xb > xa) {
            ctx.fillStyle = "rgba(120, 132, 124, 0.14)";
            ctx.fillRect(xa, py0, xb - xa, panelH);
            if (pIdx === 0) {
              ctx.fillStyle = "#46554B";
              ctx.font = "500 11px 'IBM Plex Sans', sans-serif";
              ctx.fillText(z.label, xa + 4, py0 + 13);
            }
          }
        }

        // Grilla Y y ticks
        ctx.strokeStyle = "#E6EBE5";
        ctx.lineWidth = 1;
        ctx.font = "11px 'IBM Plex Mono', monospace";
        ctx.fillStyle = "#536156";
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        for (let k = 0; k <= 3; k++) {
          const yv = lo + ((hi - lo) * k) / 3;
          const yy = yOf(yv);
          ctx.beginPath(); ctx.moveTo(left, yy); ctx.lineTo(left + pw, yy); ctx.stroke();
          ctx.fillText(yv.toFixed(1), left - 8, yy);
        }

        // Grilla X
        for (let k = 0; k <= 8; k++) {
          const tv = tMin + ((tMax - tMin) * k) / 8;
          const xx = xOf(tv);
          ctx.beginPath(); ctx.moveTo(xx, py0); ctx.lineTo(xx, py0 + panelH); ctx.stroke();
          if (pIdx === panels.length - 1) {
            ctx.textAlign = "center";
            ctx.textBaseline = "top";
            ctx.fillText(tv.toFixed(0) + " s", xx, py0 + panelH + 6);
          }
        }

        // Lineas de referencia especiales
        if (pf.errLines) {
          ctx.strokeStyle = "#2F7D4A"; ctx.lineWidth = 1.1;
          ctx.beginPath(); ctx.moveTo(left, yOf(0)); ctx.lineTo(left + pw, yOf(0)); ctx.stroke();
          ctx.save(); ctx.setLineDash([6, 4]); ctx.strokeStyle = "#C9362B"; ctx.lineWidth = 1.3;
          ctx.beginPath(); ctx.moveTo(left, yOf(-PARAMS.BANDA)); ctx.lineTo(left + pw, yOf(-PARAMS.BANDA)); ctx.stroke();
          ctx.restore();
        }

        // Trazo principal
        const trazar = (series, color, lw, dash, offset) => {
          ctx.save();
          ctx.beginPath(); ctx.rect(left, py0, pw, panelH); ctx.clip();
          if (dash) ctx.setLineDash(dash);
          ctx.strokeStyle = color; ctx.lineWidth = lw;
          ctx.beginPath();
          for (let i = 0; i < n; i += stride) {
            const px = xOf(s.t.at(i));
            const py = yOf(series.at(i) + (offset || 0));
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.restore();
        };

        if (pf.isU) {
          trazar(s.u_P, "#1E6FA8", 1.2, [6, 4], 0);
          trazar(s.u_D, "#C9362B", 1.3, [2, 3], 0);
          trazar(s.u, pf.col, 2.2, null, 0);
          // Pulsos
          const pyM = yOf(-1.2);
          ctx.fillStyle = "#C9362B";
          for (let i = 0; i < n; i++) {
            if (s.pulso.at(i) > 0.5) {
              const px = xOf(s.t.at(i));
              ctx.beginPath();
              ctx.moveTo(px, pyM + 5); ctx.lineTo(px - 5, pyM - 5); ctx.lineTo(px + 5, pyM - 5);
              ctx.closePath(); ctx.fill();
            }
          }
        } else {
          trazar(ser, pf.col, 2.0, null, 0);
          if (pf.refBand) trazar(ser, "#C9362B", 1.3, [7, 5], PARAMS.BANDA);
        }

        // Marco
        ctx.strokeStyle = "#9BA89D";
        ctx.lineWidth = 1.2;
        ctx.strokeRect(left, py0, pw, panelH);
      }

      ctx.fillStyle = "#536156";
      ctx.font = "500 12px 'IBM Plex Sans', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Tiempo [s] — Generado por Simulador Web Cerco Virtual (TFI Teoría de Control · UTN FRBA)", W / 2, H - 16);
      return out;
    },

    exportarReporte6SenalesPNG(sim) {
      const out = this.renderReporte6SenalesCanvas(sim);
      if (!out) return false;
      descargarCanvasPNG(out, "reporte_6_senales_t" + Math.round(sim.t) + "s.png");
      return true;
    },

    exportarMapaUmbralPNG(canvasUmbral) {
      descargarCanvasPNG(canvasUmbral, "umbral_falla_cerco_virtual.png");
    },

    exportarLogTXT(sim) {
      const lines = [
        "BITACORA DE TELEMETRIA Y EVENTOS (CAPA 4 IoT) - CERCO VIRTUAL PARA GANADO",
        "X_lim=" + sim.X_lim + " m | K_p=" + sim.K_p + " | K_d=" + sim.K_d + " | K=" + sim.K + " | tau=" + sim.tau + " s",
        "=".repeat(96)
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
        parametros: {
          X_lim: sim.X_lim,
          theta_i: sim.theta_i,
          K_p: sim.K_p,
          K_d: sim.K_d,
          K: sim.K,
          tau: sim.tau,
          cep: sim.cep,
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
          bateria_pct: Number(sim.bateria_pct.toFixed(1))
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
