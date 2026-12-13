/**
 * MODELO DE CONTROL, ESTABILIDAD, UMBRAL DE FALLA Y TELEMETRIA IoT
 * Migracion fiel 1:1 de simulador_cerco_virtual.py (TFI Teoria de Control - UTN FRBA)
 *
 * Nomenclatura estricta del documento:
 *   X_lim   : limite virtual [m]
 *   theta_i : senal de entrada / referencia = X_lim - 5 m
 *   theta_o : senal de salida / posicion real [m]
 *   f       : senal de realimentacion = H * theta_o (GNSS + filtro alfa-beta) [m]
 *   e       : senal de error = theta_i - f [m]
 *   u       : accion de control PD saturada en [-1, 0] (u_P = K_p * e, u_D = K_d * de/dt)
 *   theta_d : perturbacion [m/s] (pasto exterior + corrida/susto + manada)
 *   tau     : constante de tiempo del proceso = 2,0 s
 *   K       : ganancia del proceso [m/s]
 *   K_p,K_d : ganancias del controlador PD
 *
 * Separacion estricta de capas (p. 8 y p. 30 del TFI):
 *   - El periodo de muestreo T depende EXCLUSIVAMENTE de la zona del lazo (1 s / 0,25 s).
 *   - La latencia de enlace a la nube/app (8,1 a 9,4 min, Harland et al., 2025) vive
 *     unicamente en la capa de telemetria IoT (Capas 4-6) y no altera el lazo local.
 */
(function (global) {
  "use strict";

  const PARAMS = {
    CEP_GPS: 2.5,         // m      DATO exactitud horizontal GNSS u-blox NEO-6M sin SBAS (u-blox, 2011)
    CEP_GPS_SBAS: 2.0,    // m      DATO exactitud horizontal GNSS u-blox NEO-6M con SBAS activo (u-blox, 2011)
    SIGMA_VEL_GPS: 0.1,   // m/s    DATO exactitud velocidad u-blox NEO-6M (u-blox, 2011)
    V_PASTOREO: 0.10,     // m/s    DATO velocidad de pastoreo (Anderson et al., 2010)
    V_MAX: 1.00,          // m/s    DATO velocidad de caminata (Anderson et al., 2010)
    T_NORMAL: 1.0,        // s      DISENO muestreo en zona segura (1 Hz, e >= 0 m)
    T_CERCA: 0.25,        // s      DISENO muestreo en banda de advertencia (4 Hz <= 5 Hz max NEO-6M, e < 0 m)
    BANDA: 5.0,           // m      DISENO ancho de banda de advertencia sonora
    TAU: 2.0,             // s      SUPUESTO constante de tiempo del animal
    K_BASE: 1.00,         // m/s    SUPUESTO ganancia nominal del animal
    K_P0: 1.0 / 5.0,      // 1/m    DISENO (0,2 m^-1)
    K_D0: 0.5,            // s/m    DISENO (0,5 s/m)
    F_MIN: 1000.0,        // Hz     DISENO frecuencia minima PWM buzzer (Same Sky CPT-1495CI-300)
    F_MAX: 4000.0,        // Hz     DISENO frecuencia maxima PWM buzzer (Same Sky CPT-1495CI-300)
    E_PULSO: 0.2,         // J      DISENO energia maxima del pulso (<= 0,2 J; Nofence / IEC 60335-2-76)
    T_AUDIO_MAX: 3.0,     // s      DISENO tono maximo antes de habilitar pulso
    REFRACTARIO: 2.0,     // s      DATO espera minima entre pulsos (Nofence AS, 2023c)
    MAX_PULSOS: 3,        // -      DATO pulsos antes de modo ESCAPE (Nofence AS, 2023c)
    ALFA: 0.3,            // -      DISENO ganancia filtro alfa-beta en MCU
    PERT_EXTRA_0: 0.15,   // m/s    perturbacion adicional del escenario base
    DT: 0.05,             // s      paso fijo de integracion
    VENTANA: 120.0,       // s      ventana temporal visible en graficos
    MEDIA: 100.0,         // m      semilado del lote
    IOT_SYNC_S: 525.0     // s      DATO intervalo medio subida servidor (8,75 min; rango 8,1-9,4 min, Harland et al., 2025)
  };

  // Especificaciones tecnicas de hojas de datos del stack real del collar (TFI pp. 8-13 y 37-38)
  const HARDWARE = {
    gnss: {
      modelo: "u-blox NEO-6M",
      banda: "L1 1575,42 MHz",
      cep_m: 2.5,
      cep_sbas_m: 2.0,
      sigma_vel_ms: 0.1,
      f_segura_hz: 1,
      f_banda_hz: 4,
      f_max_hz: 5,
      v_min: 2.7,
      v_nom: 3.3,
      v_max: 3.6,
      temp_min_c: -40,
      temp_max_c: 85,
      i_1hz_ma: 15.0,     // modo ahorro / 1 Hz (~50 mW @ 3,3 V)
      i_4hz_ma: 45.0      // seguimiento continuo 4 Hz (~148,5 mW @ 3,3 V)
    },
    mcu: {
      modelo: "Nordic nRF52832",
      arch: "ARM Cortex-M4F @ 64 MHz",
      v_min: 1.7,
      v_nom: 3.3,
      v_max: 3.6,
      i_edge_ma: 3.5      // promedio activo/sleep Edge Computing (~11,6 mW @ 3,3 V)
    },
    buzzer: {
      modelo: "Same Sky CPT-1495CI-300",
      proteccion: "IP67",
      pwm_min_hz: 1000,
      pwm_max_hz: 4000,
      f_res_hz: 4250,
      v_pp: 10,
      spl_db: 84,
      spl_dist_cm: 10,
      p_max_mw: 55.0
    },
    pulso: {
      modelo: "Analog Devices LT3750",
      topologia: "Flyback cargador de capacitor",
      v_in_min: 3.0,
      v_in_max: 24.0,
      e_max_j: 0.2,
      v_electrodos_kv: 1.5,
      eficiencia: 0.75,
      criterio: "Nofence AS / IEC 60335-2-76"
    },
    bateria: {
      modelo: "Panasonic NCR18650B",
      quimica: "Li-ion",
      v_nom: 3.6,
      v_max: 4.2,
      v_min: 3.0,
      cap_tip_mah: 3350,
      cap_min_mah: 3250,
      wh_tip: 12.06,
      wh_min: 11.70
    },
    panel: {
      modelo: "Voltaic Systems P124",
      tipo: "Monocristalino exterior IPX7",
      p_max_w: 1.2,
      p_max_mw: 1200.0,
      v_nom: 6.0,
      eficiencia_pct: 22,
      temp_min_c: -40,
      temp_max_c: 85
    },
    lora: {
      modelo: "Semtech SX1276",
      presupuesto_db: 168,
      tx_dbm: 20,
      sens_dbm: -148,
      i_rx_ma: 9.9,       // 9,9 mA RX (~32,7 mW @ 3,3 V)
      i_tx_ma: 120.0,     // +20 dBm TX en rafagas cortas
      intervalo_txt: "8,1–9,4 min"
    },
    sistema: {
      temp_op_min_c: -10,
      temp_op_max_c: 50,
      riel_v: 3.3
    }
  };

  // Curva caracteristica aproximada V_OC(SoC) de la celda Panasonic NCR18650B (3,0 V a 4,2 V; 3,6 V nom.)
  function tensionNCR18650B(socPct) {
    const pts = [
      [0, 3.00], [5, 3.22], [10, 3.35], [20, 3.47], [35, 3.56],
      [50, 3.64], [65, 3.74], [80, 3.90], [90, 4.04], [100, 4.20]
    ];
    const s = clip(socPct, 0, 100);
    for (let i = 1; i < pts.length; i++) {
      if (s <= pts[i][0]) {
        const [x0, y0] = pts[i - 1];
        const [x1, y1] = pts[i];
        const t = (s - x0) / Math.max(1e-6, x1 - x0);
        return y0 + t * (y1 - y0);
      }
    }
    return 4.20;
  }

  const MAX_HIST = Math.round(PARAMS.VENTANA / PARAMS.DT) + 40;
  const MAX_SESSION = 36000; // hasta 30 min de telemetria grabada para CSV/reporte

  // Generador pseudoaleatorio reproducible (Mulberry32 + Box-Muller)
  function crearRNG(semilla) {
    let a = (semilla >>> 0) || 1;
    let reserva = null;
    function uniform() {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    function normal(media, desv) {
      if (reserva !== null) {
        const v = reserva;
        reserva = null;
        return media + desv * v;
      }
      let u1 = 0;
      while (u1 <= 1e-12) u1 = uniform();
      const u2 = uniform();
      const r = Math.sqrt(-2.0 * Math.log(u1));
      const ang = 2.0 * Math.PI * u2;
      reserva = r * Math.sin(ang);
      return media + desv * r * Math.cos(ang);
    }
    return { uniform, normal };
  }

  function clip(val, min, max) {
    return val < min ? min : (val > max ? max : val);
  }

  class RingSeries {
    constructor(cap) {
      this.cap = cap;
      this.buf = new Float64Array(cap);
      this.head = 0;
      this.len = 0;
    }
    push(v) {
      this.buf[this.head] = v;
      this.head = (this.head + 1) % this.cap;
      if (this.len < this.cap) this.len++;
    }
    clear() {
      this.head = 0;
      this.len = 0;
    }
    at(i) {
      const start = (this.head - this.len + this.cap) % this.cap;
      return this.buf[(start + i) % this.cap];
    }
    last() {
      if (this.len === 0) return 0;
      return this.buf[(this.head - 1 + this.cap) % this.cap];
    }
    toArray() {
      const out = new Array(this.len);
      for (let i = 0; i < this.len; i++) out[i] = this.at(i);
      return out;
    }
  }

  // Presets fieles a los escenarios del informe TFI
  const PRESETS = {
    ideal: {
      id: "ideal",
      nombre: "Condiciones ideales (base)",
      descripcion: "Campo abierto, soleado, lazo cerrado PD (K_p=0,20, K_d=0,50, K=1,0, τ=2 s)."
    },
    escenario_tfi: {
      id: "escenario_tfi",
      nombre: "Escenario completo TFI (Fig. 6)",
      descripcion: "x₀=70 m · 200–260 s pasto θ_d=0,25 m/s · 330 s susto 1 m/s×5 s · 380 s X_lím 80→60 m (520 s).",
      duracion_total: 520,
      eventos: [
        { t: 200.0, etiqueta: "Perturbación pasto θ_d = 0,25 m/s", accion: (s) => { s.pert_amp = 0.15; s.pert_fija = true; } },
        { t: 260.0, etiqueta: "Fin perturbación pasto (θ_d = 0,10 m/s)", accion: (s) => { s.pert_fija = false; s.pert_restante = 0; } },
        { t: 330.0, etiqueta: "Susto: corrida 1,0 m/s durante 5,0 s", accion: (s) => { s.dispararSusto(5.0, 1.0); } },
        { t: 380.0, etiqueta: "Cambio de límite desde app: X_lím 80 → 60 m", accion: (s) => { s.X_lim = 60.0; s.theta_i = 55.0; } }
      ]
    },
    caso_extremo: {
      id: "caso_extremo",
      nombre: "Caso extremo: pulsos y ESCAPE (Tabla 7)",
      descripcion: "Animal habituado (K=0,05 m/s) con pasto fuerte (θ_d=0,30 m/s) → 3 pulsos y modo ESCAPE."
    },
    kp_alto: {
      id: "kp_alto",
      nombre: "K_p alto con retardo (Tabla 6 / Fig. 5)",
      descripcion: "K_p = 1,50 m⁻¹ cerca del límite crítico con retardo: pérdida de gradualidad (todo o nada)."
    },
    lazo_abierto: {
      id: "lazo_abierto",
      nombre: "Lazo abierto vs. cerrado (Fig. 4)",
      descripcion: "Desconecta la realimentación f (u = 0): θ_d = 0,10 m/s lleva al cruce inevitable del límite."
    }
  };

  class CercoVirtual {
    constructor(semilla) {
      this.semilla = semilla || 1;
      this.rng = crearRNG(this.semilla);

      // Parametros configurables del lazo (nombres exactos del documento)
      this.X_lim = 80.0;
      this.sbas_activo = false;          // u-blox NEO-6M: 2,5 m CEP sin SBAS / 2,0 m CEP con SBAS
      this.cep = PARAMS.CEP_GPS;
      this.K_p = PARAMS.K_P0;
      this.K_d = PARAMS.K_D0;
      this.tau = PARAMS.TAU;
      this.K = PARAMS.K_BASE;

      // Modo de control
      this.lazo_abierto = false;

      // Perturbacion (theta_d) y susto
      this.theta_d_base = PARAMS.V_PASTOREO;
      this.pert_amp = PARAMS.PERT_EXTRA_0;
      this.pert_dur = 60.0;
      this.susto_vel = PARAMS.V_MAX;
      this.susto_dur = 5.0;

      // Configuracion del tipo de entrada en referencia theta_i(t) = X_lim(t) - 5 m
      // Soporta: "escalon" (salto instantaneo), "rampa" (velocidad constante a), "parabola" (aceleracion constante a)
      this.entrada = {
        tipo: "escalon",
        sentido: "adentro",      // "adentro" (achica X_lim hacia 30 m -> e<0) | "afuera" (agranda hacia 100 m)
        escalon_delta: 20.0,     // m
        rampa_vel: 0.25,         // m/s
        parabola_acel: 0.02,     // m/s^2
        activa: false,
        t0: 0.0,
        x0: 80.0,
        x_min: 30.0,
        x_max: 100.0
      };

      // Entorno fisico y subsistema energetico real (Panasonic NCR18650B + Voltaic Systems P124)
      this.clima = "soleado";            // "soleado" | "nublado" | "lluvia"
      this.arboleda_activa = false;      // obstruccion GNSS por arbolado (TFI pp. 9, 14, 21)
      this.arboleda = { x: 76.0, y: -4.0, r: 22.0, factor_cep: 3.0 };
      this.manada_activa = false;        // efecto manada sin collar (TFI pp. 9, 20, 41)
      this.degradacion_bat = false;      // caida de eficacia del actuador con bateria baja (TFI p. 21)
      this.bat_umbral_deg = 25.0;        // % umbral de degradacion por bateria baja
      this.captacion_solar_pct = 35.0;   // % captacion efectiva en campo sobre 1,2 W pico del Voltaic P124
      this.acelerar_bat_demo = false;    // escala demo opcional (1 s = 1 h) para ensayar bateria baja

      this.reset();
    }

    reset(nuevaSemilla) {
      if (typeof nuevaSemilla === "number") this.semilla = nuevaSemilla;
      this.rng = crearRNG(this.semilla);

      this.t = 0.0;
      this.p = [40.0, 10.0];
      this.v = [0.0, 0.0];
      this.dir_pasto = 0.0;
      this.pasto = [PARAMS.MEDIA + 30.0, 20.0];

      this.p_med = [this.p[0], this.p[1]];
      this.v_med = [0.0, 0.0];
      this.p_est = [this.p[0], this.p[1]];

      this.t_muestra = 0.0;
      this.T = PARAMS.T_NORMAL;
      this.hist_fuera = [false, false, false];

      // Senales del lazo (nomenclatura estricta del documento)
      this.theta_i = this.X_lim - PARAMS.BANDA;
      this.theta_o = 40.0;
      this.f = 40.0;
      this.e = this.theta_i - this.f;
      this.e_real = this.theta_i - this.theta_o;
      this.u = 0.0;
      this.u_P = 0.0;
      this.u_D = 0.0;
      this.f_tono = 0.0;
      this.theta_d = this.theta_d_base;

      this.d_borde = -40.0;
      this.d_borde_med = -40.0;
      this.v_n = 0.0;
      this.v_n_real = 0.0;

      // Estado de estimulos, pulsos y falla
      this.estado = this.lazo_abierto ? "Lazo abierto (sin control)" : "Zona segura";
      this.franja = "segura";
      this.t_audio_max = 0.0;
      this.t_dentro_rearme = 0.0;
      this.t_ult_pulso = -99.0;
      this.pulsos = 0;
      this.total_pulsos = 0;
      this.pulso_activo = 0.0;
      this.pulso_emitido = false;
      this.escape = false;
      this.total_alertas = 0;

      // Eventos activos
      this.pert_fija = false;
      this.pert_restante = 0.0;
      this.susto_restante = 0.0;
      this.entrada.activa = false;
      this.entrada.t0 = 0.0;
      this.entrada.x0 = this.X_lim;

      // Estado de etapa elevadora Analog Devices LT3750 (pines digitales CHARGE y DONE comandados por nRF52832)
      this.lt3750 = {
        charge: false,
        done: false,
        estado: "En espera",
        v_cap_kv: 0.0,
        energia_ult_j: 0.0
      };
      this._t_pulso_carga_vis = 0.0;

      // Entorno en vivo (CEP efectivo, bateria Panasonic NCR18650B + panel Voltaic P124, manada)
      this.en_arboleda = false;
      this.cep_efectivo = this.cep;
      this.bat_cap_mah = HARDWARE.bateria.cap_tip_mah; // 3350 mAh tipica (3250 mAh minima)
      this.bat_mah = this.bat_cap_mah;
      this.bateria_pct = 100.0;
      this.v_bat = tensionNCR18650B(this.bateria_pct);
      this.solar_mw = this.potenciaSolar();
      this.solar_ma = this.solar_mw / this.v_bat;
      this.consumo_gnss_mw = HARDWARE.gnss.i_1hz_ma * HARDWARE.sistema.riel_v;
      this.consumo_mcu_mw = HARDWARE.mcu.i_edge_ma * HARDWARE.sistema.riel_v;
      this.consumo_buzzer_mw = 0.0;
      this.consumo_lora_mw = 2.5;
      this.consumo_pulso_mw = 0.0;
      this.consumo_mw = this.consumo_gnss_mw + this.consumo_mcu_mw + this.consumo_lora_mw;
      this.consumo_ma = this.consumo_mw / this.v_bat;
      this.autonomia_h = Infinity;
      this.manada = [
        { x: 64.0, y: 24.0, vx: 0.08, vy: 0.01, phase: 0.0 },
        { x: 68.0, y: 14.0, vx: 0.10, vy: -0.01, phase: 2.1 },
        { x: 61.0, y: 18.0, vx: 0.09, vy: 0.0, phase: 4.2 }
      ];

      // Indicadores de falla / perdida de contencion
      this.tiempo_fuera = 0.0;
      this.excursion_max = 0.0;
      this.excursion_pico_hist = 0.0;
      this.falla_activa = false;
      this.falla_motivo = "";
      this.total_fallas = 0;
      this._en_falla_prev = false;
      this._estado_prev_log = "";

      // Escenario programado activo (si el usuario lanza el Preset Fig. 6)
      this.guion = null;
      this.zonas_eventos = []; // para sombrear en el reporte PNG

      // Capa IoT (Capas 2 y 4-6: Semtech SX1276 LoRa diferido, fuera del lazo de tiempo real)
      this.iot = {
        intervalo_s: PARAMS.IOT_SYNC_S, // 8,75 min (rango 8,1-9,4 min, Harland et al., 2025)
        t_prox_sync: PARAMS.IOT_SYNC_S,
        t_ult_sync: 0.0,
        paquetes_buffer: 0,
        paquetes_enviados: 0,
        ultima_alerta_push: null,
        estado_radio: "Reposo / RX (9,9 mA)",
        tx_burst_restante: 0.0
      };
      this._t_ult_paquete = 0.0;

      // Bitacora de eventos (Capa 4 Data Accumulation)
      this.eventos_log = [];
      this.registrarEvento("SISTEMA", "Simulación iniciada (X_lím=" + this.X_lim.toFixed(0) + " m, θ_i=" + this.theta_i.toFixed(0) + " m)");

      // Trayectoria y buffers de graficos (ventana visible)
      this.tray_x = new RingSeries(MAX_HIST);
      this.tray_y = new RingSeries(MAX_HIST);
      this.tray_x.push(this.p[0]);
      this.tray_y.push(this.p[1]);

      this.log = {
        t: new RingSeries(MAX_HIST),
        theta_i: new RingSeries(MAX_HIST),
        theta_o: new RingSeries(MAX_HIST),
        f: new RingSeries(MAX_HIST),
        e: new RingSeries(MAX_HIST),
        u: new RingSeries(MAX_HIST),
        u_P: new RingSeries(MAX_HIST),
        u_D: new RingSeries(MAX_HIST),
        f_tono: new RingSeries(MAX_HIST),
        pulso: new RingSeries(MAX_HIST),
        theta_d: new RingSeries(MAX_HIST)
      };

      // Grabacion completa de sesion para CSV y reporte PNG (hasta 30 min)
      this.sesion = {
        t: new RingSeries(MAX_SESSION),
        theta_i: new RingSeries(MAX_SESSION),
        theta_o: new RingSeries(MAX_SESSION),
        f: new RingSeries(MAX_SESSION),
        e: new RingSeries(MAX_SESSION),
        e_real: new RingSeries(MAX_SESSION),
        u: new RingSeries(MAX_SESSION),
        u_P: new RingSeries(MAX_SESSION),
        u_D: new RingSeries(MAX_SESSION),
        f_tono: new RingSeries(MAX_SESSION),
        pulso: new RingSeries(MAX_SESSION),
        theta_d: new RingSeries(MAX_SESSION),
        T: new RingSeries(MAX_SESSION),
        cep_ef: new RingSeries(MAX_SESSION),
        bat: new RingSeries(MAX_SESSION),
        v_bat: new RingSeries(MAX_SESSION),
        bat_mah: new RingSeries(MAX_SESSION),
        falla: new RingSeries(MAX_SESSION)
      };
    }

    registrarEvento(tipo, detalle) {
      this.eventos_log.push({
        t: Number(this.t.toFixed(2)),
        tipo,
        detalle,
        theta_i: Number(this.theta_i.toFixed(2)),
        theta_o: Number(this.theta_o.toFixed(2)),
        f: Number(this.f.toFixed(2)),
        e: Number(this.e.toFixed(2)),
        u: Number(this.u.toFixed(2)),
        theta_d: Number(this.theta_d.toFixed(2))
      });
      if (this.eventos_log.length > 400) {
        this.eventos_log.shift();
      }
    }

    // Potencia electrica entregada por el panel Voltaic Systems P124 (1,2 W @ 6 V, >22%)
    // modulada por el factor de captacion efectiva en campo (orientacion/cuello) y el clima.
    potenciaSolar() {
      const pBaseCampo = HARDWARE.panel.p_max_mw * (clip(this.captacion_solar_pct, 5, 100) / 100.0);
      if (this.clima === "soleado") return pBaseCampo;
      if (this.clima === "nublado") return pBaseCampo * 0.18;
      return pBaseCampo * 0.04; // lluvia
    }

    setSBAS(activo) {
      this.sbas_activo = !!activo;
      this.cep = this.sbas_activo ? PARAMS.CEP_GPS_SBAS : PARAMS.CEP_GPS;
      this.cep_efectivo = this.en_arboleda
        ? this.cep * this.arboleda.factor_cep
        : this.cep;
    }

    ubicar(x, y) {
      this.p = [x, y];
      this.p_est = [x, y];
      this.p_med = [x, y];
      const [d] = this.distancia_borde(this.p);
      this.d_borde = d;
      this.d_borde_med = d;
      this.theta_i = this.X_lim - PARAMS.BANDA;
      this.theta_o = this.X_lim + d;
      this.f = this.theta_o;
      this.e = this.theta_i - this.f;
      this.e_real = this.theta_i - this.theta_o;
    }

    aplicarPreset(presetId) {
      // Restaurar defaults ideales antes de aplicar el preset
      this.X_lim = 80.0;
      this.sbas_activo = false;
      this.cep = PARAMS.CEP_GPS;
      this.K_p = PARAMS.K_P0;
      this.K_d = PARAMS.K_D0;
      this.tau = PARAMS.TAU;
      this.K = PARAMS.K_BASE;
      this.theta_d_base = PARAMS.V_PASTOREO;
      this.pert_amp = PARAMS.PERT_EXTRA_0;
      this.pert_dur = 60.0;
      this.susto_vel = PARAMS.V_MAX;
      this.susto_dur = 5.0;
      this.lazo_abierto = false;
      this.clima = "soleado";
      this.arboleda_activa = false;
      this.manada_activa = false;
      this.degradacion_bat = false;
      this.acelerar_bat_demo = false;

      if (presetId === "escenario_tfi") {
        this.reset(3);
        this.ubicar(70.0, 0.0);
        this.guion = {
          id: "escenario_tfi",
          nombre: PRESETS.escenario_tfi.nombre,
          duracion_total: PRESETS.escenario_tfi.duracion_total,
          pendientes: PRESETS.escenario_tfi.eventos.map((ev) => Object.assign({}, ev))
        };
        this.zonas_eventos = [
          { a: 200, b: 260, label: "Pasto θ_d=0,25" },
          { a: 330, b: 335, label: "Susto" },
          { a: 380, b: 382, label: "X_lím 80→60" }
        ];
        this.registrarEvento("PRESET", "Iniciado Escenario completo TFI (Fig. 6)");
      } else if (presetId === "caso_extremo") {
        this.theta_d_base = 0.30;
        this.K = 0.05;
        this.reset(2);
        this.ubicar(70.0, 0.0);
        this.registrarEvento("PRESET", "Caso extremo (K=0,05 m/s, θ_d=0,30 m/s → pulsos y ESCAPE)");
      } else if (presetId === "kp_alto") {
        this.K_p = 1.50;
        this.K_d = 0.50;
        this.reset(3);
        this.ubicar(70.0, 0.0);
        this.registrarEvento("PRESET", "K_p alto (1,50 m⁻¹): saturación y conducta todo-o-nada por retardo");
      } else if (presetId === "lazo_abierto") {
        this.lazo_abierto = true;
        this.reset(3);
        this.ubicar(70.0, 0.0);
        this.registrarEvento("PRESET", "Modo Lazo Abierto (Fig. 4): sin realimentación f ni corrección u");
      } else {
        this.reset(1);
        this.registrarEvento("PRESET", "Restauradas condiciones ideales base del TFI");
      }
    }

    pertActiva() {
      return this.pert_fija || this.pert_restante > 0;
    }

    dispararPerturbacion(duracion) {
      const d = typeof duracion === "number" ? duracion : this.pert_dur;
      this.pert_restante = Math.max(0, d);
      if (!this.zonas_eventos.some((z) => Math.abs(z.a - this.t) < 2.0)) {
        this.zonas_eventos.push({ a: this.t, b: this.t + d, label: "Δθ_d +" + this.pert_amp.toFixed(2) });
      }
      this.registrarEvento("PERTURBACION", "Activada Δθ_d = +" + this.pert_amp.toFixed(2) + " m/s durante " + d.toFixed(0) + " s");
    }

    detenerPerturbacion() {
      this.pert_fija = false;
      this.pert_restante = 0.0;
      this.registrarEvento("PERTURBACION", "Perturbación extra θ_d detenida");
    }

    setTipoEntrada(tipo) {
      if (tipo !== "escalon" && tipo !== "rampa" && tipo !== "parabola") return;
      if (this.entrada.tipo !== tipo) {
        this.entrada.activa = false;
        this.entrada.tipo = tipo;
      }
    }

    aplicarEntrada() {
      const sgn = this.entrada.sentido === "adentro" ? -1.0 : 1.0;
      const dirTxt = sgn < 0 ? "hacia adentro" : "hacia afuera";
      if (this.entrada.tipo === "escalon") {
        this.entrada.activa = false;
        const xAnt = this.X_lim;
        this.X_lim = clip(this.X_lim + sgn * this.entrada.escalon_delta, this.entrada.x_min, this.entrada.x_max);
        this.theta_i = this.X_lim - PARAMS.BANDA;
        this.zonas_eventos.push({ a: this.t, b: this.t + 1.5, label: "Escalón X_lím " + xAnt.toFixed(0) + "→" + this.X_lim.toFixed(0) });
        this.registrarEvento(
          "REFERENCIA",
          "Entrada escalón (" + dirTxt + "): X_lím " + xAnt.toFixed(1) + " → " + this.X_lim.toFixed(1) + " m (θ_i=" + this.theta_i.toFixed(1) + " m)"
        );
        return;
      }
      this.entrada.t0 = this.t;
      this.entrada.x0 = this.X_lim;
      this.entrada.activa = true;
      if (this.entrada.tipo === "rampa") {
        this.registrarEvento(
          "REFERENCIA",
          "Entrada rampa iniciada (" + dirTxt + ", a=" + this.entrada.rampa_vel.toFixed(2) + " m/s desde X_lím=" + this.X_lim.toFixed(1) + " m)"
        );
      } else {
        this.registrarEvento(
          "REFERENCIA",
          "Entrada parábola iniciada (" + dirTxt + ", a=" + this.entrada.parabola_acel.toFixed(3) + " m/s² desde X_lím=" + this.X_lim.toFixed(1) + " m)"
        );
      }
    }

    detenerEntrada() {
      if (!this.entrada.activa) return;
      this.entrada.activa = false;
      this.registrarEvento(
        "REFERENCIA",
        "Entrada " + this.entrada.tipo + " detenida en X_lím=" + this.X_lim.toFixed(1) + " m (θ_i=" + this.theta_i.toFixed(1) + " m)"
      );
    }

    actualizarEntradaReferencia() {
      if (!this.entrada.activa) return;
      const dtE = Math.max(0.0, this.t - this.entrada.t0);
      const sgn = this.entrada.sentido === "adentro" ? -1.0 : 1.0;
      let xNuevo = this.entrada.x0;
      if (this.entrada.tipo === "rampa") {
        xNuevo = this.entrada.x0 + sgn * this.entrada.rampa_vel * dtE;
      } else if (this.entrada.tipo === "parabola") {
        xNuevo = this.entrada.x0 + sgn * 0.5 * this.entrada.parabola_acel * dtE * dtE;
      }
      if (xNuevo <= this.entrada.x_min || xNuevo >= this.entrada.x_max) {
        this.X_lim = clip(xNuevo, this.entrada.x_min, this.entrada.x_max);
        this.theta_i = this.X_lim - PARAMS.BANDA;
        this.entrada.activa = false;
        this.registrarEvento(
          "REFERENCIA",
          "Entrada " + this.entrada.tipo + " alcanzó límite del lote (X_lím=" + this.X_lim.toFixed(1) + " m)"
        );
      } else {
        this.X_lim = xNuevo;
        this.theta_i = this.X_lim - PARAMS.BANDA;
      }
    }

    dispararSusto(duracion, velocidad) {
      if (typeof velocidad === "number") this.susto_vel = velocidad;
      const d = typeof duracion === "number" ? duracion : this.susto_dur;
      this.susto_restante = Math.max(0, d);
      if (!this.zonas_eventos.some((z) => Math.abs(z.a - this.t) < 2.0)) {
        this.zonas_eventos.push({ a: this.t, b: this.t + d, label: "Susto " + this.susto_vel.toFixed(1) + " m/s" });
      }
      this.registrarEvento("SUSTO", "Corrida " + this.susto_vel.toFixed(2) + " m/s durante " + d.toFixed(1) + " s");
    }

    distancia_borde(p) {
      const ax = Math.abs(p[0]);
      const ay = Math.abs(p[1]);
      if (ax >= ay) {
        const s = p[0] >= 0 ? 1.0 : -1.0;
        return [ax - this.X_lim, [s, 0.0]];
      }
      const s = p[1] >= 0 ? 1.0 : -1.0;
      return [ay - this.X_lim, [0.0, s]];
    }

    perturbacion() {
      const extra = this.pertActiva() ? this.pert_amp : 0.0;
      const susto = this.susto_restante > 0 ? this.susto_vel : 0.0;
      const manadaExtra = this.manada_activa ? 0.22 : 0.0;
      return this.theta_d_base + extra + susto + manadaExtra;
    }

    // ELEMENTO DE MEDICION: receptor GNSS muestreado + ruido + filtro alfa-beta
    medir() {
      // Obstruccion por arbolado (Versluijs et al., 2024; TFI pp. 8, 14, 18)
      if (this.arboleda_activa) {
        const distArb = Math.hypot(this.p[0] - this.arboleda.x, this.p[1] - this.arboleda.y);
        this.en_arboleda = distArb <= this.arboleda.r;
      } else {
        this.en_arboleda = false;
      }
      this.cep_efectivo = this.en_arboleda
        ? this.cep * this.arboleda.factor_cep
        : this.cep;

      const sigma = this.cep_efectivo / Math.sqrt(2.0 * Math.log(2.0));
      this.p_med[0] = this.p[0] + this.rng.normal(0.0, sigma);
      this.p_med[1] = this.p[1] + this.rng.normal(0.0, sigma);
      this.v_med[0] = this.v[0] + this.rng.normal(0.0, PARAMS.SIGMA_VEL_GPS);
      this.v_med[1] = this.v[1] + this.rng.normal(0.0, PARAMS.SIGMA_VEL_GPS);

      this.p_est[0] += this.v_med[0] * this.T;
      this.p_est[1] += this.v_med[1] * this.T;
      this.p_est[0] += PARAMS.ALFA * (this.p_med[0] - this.p_est[0]);
      this.p_est[1] += PARAMS.ALFA * (this.p_med[1] - this.p_est[1]);
    }

    // CONTROLADOR PD por zonas (T depende SOLO de la zona: 1 s o 0,25 s)
    controlar() {
      const [d, n] = this.distancia_borde(this.p_est);
      this.d_borde_med = d;
      this.theta_i = this.X_lim - PARAMS.BANDA;
      this.f = this.X_lim + d;
      this.e = this.theta_i - this.f;
      this.v_n = this.v_med[0] * n[0] + this.v_med[1] * n[1];
      const dedt = -this.v_n;

      // Muestreo adaptativo regido EXCLUSIVAMENTE por la zona
      this.T = this.e < 0 ? PARAMS.T_CERCA : PARAMS.T_NORMAL;

      // Modo lazo abierto (Fig. 4): se anula la accion correctiva realimentada
      if (this.lazo_abierto) {
        this.u = 0.0;
        this.u_P = 0.0;
        this.u_D = 0.0;
        this.t_audio_max = 0.0;
        this.lt3750.charge = false;
        this.lt3750.done = false;
        this.lt3750.v_cap_kv = 0.0;
        this.lt3750.estado = "Apagado (lazo abierto)";
        this.estado = "Lazo abierto (sin realimentación)";
        return;
      }

      this.hist_fuera = [this.hist_fuera[1], this.hist_fuera[2], this.e <= -PARAMS.BANDA];
      const fuera_conf = (this.hist_fuera[0] ? 1 : 0) + (this.hist_fuera[1] ? 1 : 0) + (this.hist_fuera[2] ? 1 : 0) >= 2;

      if (this.escape) {
        if (d < -1.0) {
          this.escape = false;
          this.pulsos = 0;
          this.t_dentro_rearme = 0.0;
          this.registrarEvento("REARME", "Animal reingresó >1 m dentro del potrero: collar rearmado");
        }
        this.u = 0.0;
        this.u_P = 0.0;
        this.u_D = 0.0;
        this.lt3750.charge = false;
        this.lt3750.done = false;
        this.lt3750.v_cap_kv = 0.0;
        this.lt3750.estado = "Suspendido (ESCAPE)";
        this.estado = "ESCAPE (estímulos off, alerta)";
        return;
      }

      // Reinicio de pulsos consecutivos al retornar >1 m dentro del limite virtual (coherente con rearme ESCAPE):
      // - Inmediato si regresa a zona segura profunda (e > 1 m).
      // - Confirmado tras 2 s continuos con d < -1 m (evita reinicios espurios por ruido GNSS sobre el borde).
      if (this.pulsos > 0) {
        if (this.e > 1.0) {
          this.pulsos = 0;
          this.t_dentro_rearme = 0.0;
          this.registrarEvento("REARME", "Animal retornó a zona segura: contador de pulsos reiniciado (0/" + PARAMS.MAX_PULSOS + ")");
        } else if (d < -1.0 && this.pulso_activo <= 0) {
          this.t_dentro_rearme += this.T;
          if (this.t_dentro_rearme >= PARAMS.REFRACTARIO) {
            this.pulsos = 0;
            this.t_dentro_rearme = 0.0;
            this.registrarEvento("REARME", "Animal reingresó >1 m dentro del potrero: contador de pulsos reiniciado (0/" + PARAMS.MAX_PULSOS + ")");
          }
        } else {
          this.t_dentro_rearme = 0.0;
        }
      } else {
        this.t_dentro_rearme = 0.0;
      }

      if (this.e >= 0) {
        this.u = 0.0;
        this.u_P = 0.0;
        this.u_D = 0.0;
        this.t_audio_max = 0.0;
        this.lt3750.charge = false;
        this.lt3750.done = false;
        this.lt3750.v_cap_kv = 0.0;
        this.lt3750.estado = "En espera";
        this.estado = "Zona segura";
        return;
      }

      this.u_P = this.K_p * this.e;
      this.u_D = this.K_d * Math.min(dedt, 0.0);
      this.u = clip(this.u_P + this.u_D, -1.0, 0.0);
      this.estado = this.e <= -PARAMS.BANDA ? "Zona de pulso (tono máx.)" : "Advertencia sonora";

      if (this.u <= -1.0 && fuera_conf && dedt < 0) {
        this.t_audio_max += this.T;
        this.lt3750.charge = true;
        this.lt3750.done = this.t_audio_max >= PARAMS.T_AUDIO_MAX;
        this.lt3750.v_cap_kv = HARDWARE.pulso.v_electrodos_kv * clip(this.t_audio_max / PARAMS.T_AUDIO_MAX, 0, 1);
        this.lt3750.estado = this.lt3750.done ? "Listo (≥1,5 kV)" : "Cargando capacitor";
      } else {
        this.t_audio_max = 0.0;
        this.lt3750.charge = false;
        this.lt3750.done = false;
        this.lt3750.v_cap_kv = 0.0;
        this.lt3750.estado = this.pulso_activo > 0 ? "Refractario (2 s)" : "En espera";
      }

      if (this.t_audio_max >= PARAMS.T_AUDIO_MAX && (this.t - this.t_ult_pulso) >= PARAMS.REFRACTARIO) {
        this.pulsos += 1;
        this.total_pulsos += 1;
        this.t_ult_pulso = this.t;
        this.pulso_activo = 3.0;
        this._t_pulso_carga_vis = 1.0;
        this.t_audio_max = 0.0;
        this.pulso_emitido = true;
        this.lt3750.charge = false;
        this.lt3750.done = true;
        this.lt3750.v_cap_kv = HARDWARE.pulso.v_electrodos_kv;
        this.lt3750.energia_ult_j = HARDWARE.pulso.e_max_j;
        this.lt3750.estado = "Descarga (≤0,2 J · ≥1,5 kV)";
        this.estado = "PULSO " + this.pulsos + "/" + PARAMS.MAX_PULSOS;
        this.registrarEvento("PULSO", "LT3750 DONE → PULSO " + this.pulsos + "/" + PARAMS.MAX_PULSOS + " (≤0,2 J, ≥1,5 kV) en θ_o=" + this.theta_o.toFixed(1) + " m");
        if (this.pulsos >= PARAMS.MAX_PULSOS) {
          this.escape = true;
          this.total_alertas += 1;
          this.u = 0.0;
          this.u_P = 0.0;
          this.u_D = 0.0;
          this.pulso_activo = 0.0;
          this.lt3750.charge = false;
          this.lt3750.done = false;
          this.lt3750.v_cap_kv = 0.0;
          this.lt3750.estado = "Suspendido (ESCAPE)";
          this.estado = "ESCAPE (estímulos off, alerta)";
          this.iot.ultima_alerta_push = this.t;
          this.iot.tx_burst_restante = 2.5;
          this.iot.estado_radio = "TX ALERTA ESCAPE (+20 dBm)";
          this.registrarEvento("ESCAPE", "3 pulsos sin retorno → modo ESCAPE, estímulos OFF y alerta LoRa SX1276 al gateway");
        }
      }
    }

    actualizarManada(DT) {
      if (!this.manada_activa) return;
      const lim = PARAMS.MEDIA + 32;
      for (const vaca of this.manada) {
        const hx = this.pasto[0] - vaca.x;
        const hy = this.pasto[1] - vaca.y;
        const hn = Math.hypot(hx, hy) + 1e-6;
        // Las vacas sin collar caminan hacia la pastura exterior (hasta rodearla)
        const targetVx = hn > 14 ? 0.24 * (hx / hn) : -0.05 * Math.sin(this.t * 0.2 + vaca.phase);
        const targetVy = hn > 14 ? 0.24 * (hy / hn) : 0.05 * Math.cos(this.t * 0.2 + vaca.phase);
        vaca.vx += DT * (targetVx - vaca.vx) / 2.5;
        vaca.vy += DT * (targetVy - vaca.vy) / 2.5;
        vaca.x = clip(vaca.x + DT * vaca.vx, -lim, lim);
        vaca.y = clip(vaca.y + DT * vaca.vy, -lim, lim);
      }
    }

    // Balance energetico basado en hojas de datos: Panasonic NCR18650B (3,6 V nom., 3350 mAh tip. / 3250 mAh min.)
    // + Voltaic Systems P124 (1,2 W, 6 V, >22%) + consumos reales a 3,3 V regulados.
    // Regla estricta del TFI (p. 9): NUNCA modifica el periodo de muestreo T.
    actualizarEnergia(DT) {
      const V_RIEL = HARDWARE.sistema.riel_v; // 3,3 V regulados
      this.solar_mw = this.potenciaSolar();

      // Consumos por subsistema segun hojas de datos
      const iGnss = this.T <= 0.3 ? HARDWARE.gnss.i_4hz_ma : HARDWARE.gnss.i_1hz_ma;
      this.consumo_gnss_mw = iGnss * V_RIEL;
      this.consumo_mcu_mw = HARDWARE.mcu.i_edge_ma * V_RIEL;
      this.consumo_buzzer_mw = this.u < 0 ? HARDWARE.buzzer.p_max_mw * Math.abs(this.u) : 0.0;

      // Semtech SX1276 LoRa: TX +20 dBm (120 mA) solo en rafagas de envio; RX 9,9 mA en escucha ciclica
      if (this.iot.tx_burst_restante > 0) {
        this.consumo_lora_mw = HARDWARE.lora.i_tx_ma * V_RIEL;
      } else {
        // Ventana de escucha ciclica RX (~8% duty sobre 9,9 mA @ 3,3 V => ~2,6 mW promedio)
        this.consumo_lora_mw = HARDWARE.lora.i_rx_ma * V_RIEL * 0.08;
      }

      // Analog Devices LT3750: carga flyback <= 0,2 J / 0,75 eficiencia (~267 mW durante ventana de 1 s)
      if (this._t_pulso_carga_vis > 0) {
        this.consumo_pulso_mw = (HARDWARE.pulso.e_max_j / HARDWARE.pulso.eficiencia) * 1000.0;
        this._t_pulso_carga_vis = Math.max(0.0, this._t_pulso_carga_vis - DT);
      } else if (this.lt3750.charge) {
        this.consumo_pulso_mw = 85.0; // carga previa del capacitor en zona de pulso
      } else {
        this.consumo_pulso_mw = 0.0;
      }

      this.consumo_mw =
        this.consumo_gnss_mw +
        this.consumo_mcu_mw +
        this.consumo_buzzer_mw +
        this.consumo_lora_mw +
        this.consumo_pulso_mw;

      this.v_bat = tensionNCR18650B(this.bateria_pct);
      this.solar_ma = this.solar_mw / Math.max(this.v_bat, 3.0);
      this.consumo_ma = this.consumo_mw / Math.max(this.v_bat, 3.0);

      // Integracion en mAh: fisica real (1x) o escala demo opcional (3600x: 1 s sim = 1 h de autonomia)
      const factorTiempo = this.acelerar_bat_demo ? 3600.0 : 1.0;
      const delta_mah = ((this.solar_mw - this.consumo_mw) / Math.max(this.v_bat, 3.0)) * ((DT * factorTiempo) / 3600.0);
      this.bat_mah = clip(this.bat_mah + delta_mah, 0.0, this.bat_cap_mah);
      this.bateria_pct = (this.bat_mah / this.bat_cap_mah) * 100.0;
      this.v_bat = tensionNCR18650B(this.bateria_pct);

      const deficit_mw = this.consumo_mw - this.solar_mw;
      if (deficit_mw > 0.5) {
        const whRestante = (this.bat_mah * HARDWARE.bateria.v_nom) / 1000.0;
        this.autonomia_h = (whRestante * 1000.0) / deficit_mw;
      } else {
        this.autonomia_h = Infinity;
      }
    }

    // Telemetria IoT diferida via Semtech SX1276 LoRa (Capas 2 y 4-6; NO interviene en el lazo de control)
    actualizarIoT(DT) {
      if (this.iot.tx_burst_restante > 0) {
        this.iot.tx_burst_restante = Math.max(0.0, this.iot.tx_burst_restante - (DT || PARAMS.DT));
        if (this.iot.tx_burst_restante <= 0) {
          this.iot.estado_radio = "Reposo / RX (9,9 mA)";
        }
      }
      if (this.t - this._t_ult_paquete >= 5.0) {
        this._t_ult_paquete = this.t;
        this.iot.paquetes_buffer += 1;
      }
      if (this.t >= this.iot.t_prox_sync) {
        this.iot.paquetes_enviados += this.iot.paquetes_buffer;
        this.iot.paquetes_buffer = 0;
        this.iot.t_ult_sync = this.t;
        this.iot.t_prox_sync = this.t + this.iot.intervalo_s;
        this.iot.tx_burst_restante = 2.0;
        this.iot.estado_radio = "TX LoRa (+20 dBm)";
        this.registrarEvento("IOT_SYNC", "SX1276 LoRa → Gateway: sincronización diferida (168 dB, Δt≈8,8 min)");
      }
    }

    // PROCESO: tau * dv/dt + v = K * u + theta_d
    paso() {
      const DT = PARAMS.DT;

      // Ejecutar eventos programados si hay guion del TFI activo
      if (this.guion && this.guion.pendientes.length > 0) {
        while (this.guion.pendientes.length > 0 && this.t >= this.guion.pendientes[0].t - 1e-9) {
          const ev = this.guion.pendientes.shift();
          ev.accion(this);
          this.registrarEvento("GUION", ev.etiqueta);
        }
      }

      // Actualizar referencia dinamica si hay rampa o parabola activa en theta_i(t)
      this.actualizarEntradaReferencia();

      if (this.t >= this.t_muestra - 1e-9) {
        this.medir();
        this.controlar();
        this.t_muestra = this.t + this.T;
      }

      this.actualizarManada(DT);

      const [d, n] = this.distancia_borde(this.p);
      this.d_borde = d;
      this.v_n_real = this.v[0] * n[0] + this.v[1] * n[1];

      // Movimiento libre: pastoreo aleatorio + atraccion de la pastura exterior
      this.dir_pasto += this.rng.normal(0.0, 0.15);
      let vx_libre = PARAMS.V_PASTOREO * Math.cos(this.dir_pasto);
      let vy_libre = PARAMS.V_PASTOREO * Math.sin(this.dir_pasto);

      const hx = this.pasto[0] - this.p[0];
      const hy = this.pasto[1] - this.p[1];
      const hnorm = Math.hypot(hx, hy) + 1e-9;
      const atraccion = this.theta_d_base + (this.pertActiva() ? this.pert_amp : 0.0);
      vx_libre += atraccion * (hx / hnorm);
      vy_libre += atraccion * (hy / hnorm);

      // Efecto manada: atraccion hacia el centroide de vacas sin collar
      let factorManada = 1.0;
      if (this.manada_activa) {
        let mx = 0, my = 0;
        for (const vc of this.manada) { mx += vc.x; my += vc.y; }
        mx /= this.manada.length;
        my /= this.manada.length;
        const dxm = mx - this.p[0];
        const dym = my - this.p[1];
        const dm = Math.hypot(dxm, dym) + 1e-6;
        vx_libre += 0.22 * (dxm / dm);
        vy_libre += 0.22 * (dym / dm);
        // Al seguir a la manada sin collar, tiende a ignorar parcialmente el estimulo (p. 18)
        factorManada = 0.45;
      }

      if (this.susto_restante > 0) {
        vx_libre = this.susto_vel * n[0];
        vy_libre = this.susto_vel * n[1];
      }

      // Accion de control K * u (con degradacion opcional por bateria debajo del umbral supuesto)
      let factorBat = 1.0;
      if (this.degradacion_bat && this.bateria_pct < this.bat_umbral_deg) {
        const umb = Math.max(5.0, this.bat_umbral_deg);
        factorBat = 0.55 + 0.45 * (this.bateria_pct / umb);
      }

      let v_ctrl = this.lazo_abierto
        ? 0.0
        : (this.pulso_activo > 0 ? (-PARAMS.V_MAX * factorBat) : (this.K * factorManada * factorBat * this.u));
      this.pulso_activo = Math.max(this.pulso_activo - DT, 0.0);
      if (this.susto_restante > 0) {
        v_ctrl = 0.0;
      }

      const pert = this.perturbacion();
      this.theta_d = pert;

      if (this.susto_restante > 0) this.susto_restante = Math.max(this.susto_restante - DT, 0.0);
      if (this.pert_restante > 0) this.pert_restante = Math.max(this.pert_restante - DT, 0.0);

      const invTau = 1.0 / Math.max(this.tau, 0.05);
      this.v[0] += DT * (vx_libre + v_ctrl * n[0] - this.v[0]) * invTau;
      this.v[1] += DT * (vy_libre + v_ctrl * n[1] - this.v[1]) * invTau;

      const limLote = PARAMS.MEDIA + 40.0;
      this.p[0] = clip(this.p[0] + DT * this.v[0], -limLote, limLote);
      this.p[1] = clip(this.p[1] + DT * this.v[1], -limLote, limLote);
      this.t += DT;

      this.actualizarEnergia(DT);
      this.actualizarIoT(DT);

      const [d2, n2] = this.distancia_borde(this.p);
      this.d_borde = d2;
      this.v_n_real = this.v[0] * n2[0] + this.v[1] * n2[1];
      this.theta_i = this.X_lim - PARAMS.BANDA;
      this.theta_o = this.X_lim + this.d_borde;
      this.e_real = this.theta_i - this.theta_o;
      this.f_tono = this.u < 0 ? PARAMS.F_MIN + (PARAMS.F_MAX - PARAMS.F_MIN) * Math.abs(this.u) : 0.0;

      // Condicion de falla fiel al TFI (pp. 9 y 20):
      // - e <= -5 m (theta_o > X_lim) es ZONA DE PULSO mientras el lazo sigue actuando.
      // - FALLA (error inadmisible / perdida de contencion) ocurre UNICAMENTE al entrar en ESCAPE
      //   (3 pulsos sin retorno) o al cruzar el limite sin realimentacion en modo lazo abierto.
      const fuera_limite = this.theta_o > this.X_lim;
      if (fuera_limite) {
        this.tiempo_fuera += DT;
        const exc = this.theta_o - this.X_lim;
        if (exc > this.excursion_max) this.excursion_max = exc;
        if (exc > this.excursion_pico_hist) this.excursion_pico_hist = exc;
      } else if (!this.escape) {
        this.tiempo_fuera = 0.0;
        this.excursion_max = 0.0;
      }

      // Condicion de FALLA / ESCAPE fiel a Tabla 7 del TFI:
      // - e <= -5 m es ZONA DE PULSO mientras el lazo sigue aplicando pulsos (1/3, 2/3, 3/3).
      // - FALLA / ESCAPE ocurre UNICAMENTE en tiempo real al completar los 3 pulsos electricos
      //   sin respuesta/retorno (this.escape === true), suspendiendo estimulos y enviando alerta.
      if (this.escape) {
        this.falla_activa = true;
        this.falla_motivo = "ESCAPE / FALLA: 3 pulsos sin respuesta (estímulos suspendidos, alerta LoRa)";
      } else {
        this.falla_activa = false;
        this.falla_motivo = "";
      }

      if (this.falla_activa && !this._en_falla_prev) {
        this.total_fallas += 1;
        this.registrarEvento("FALLA", this.falla_motivo);
      } else if (!this.falla_activa && this._en_falla_prev) {
        this.registrarEvento("CONTENCION", "Animal reingresó >1 m dentro del potrero (θ_o=" + this.theta_o.toFixed(1) + " m)");
      }
      this._en_falla_prev = this.falla_activa;

      if (this.escape) {
        this.franja = "falla";
      } else if (!this.lazo_abierto && (this.e <= -PARAMS.BANDA || this.pulso_activo > 0 || this.pulsos > 0)) {
        this.franja = "pulso";
      } else if (!this.lazo_abierto && (this.e < 0 || this.e_real < 0)) {
        this.franja = "banda";
      } else {
        this.franja = "segura";
      }

      if (this.estado !== this._estado_prev_log) {
        if (this.estado === "Advertencia sonora" && this._estado_prev_log === "Zona segura") {
          this.registrarEvento("BANDA", "Ingreso a banda sonora (e=" + this.e.toFixed(2) + " m, T=0,25 s)");
        }
        this._estado_prev_log = this.estado;
      }

      // Almacenar en buffers visibles y sesion completa
      this.tray_x.push(this.p[0]);
      this.tray_y.push(this.p[1]);

      this.log.t.push(this.t);
      this.log.theta_i.push(this.theta_i);
      this.log.theta_o.push(this.theta_o);
      this.log.f.push(this.f);
      this.log.e.push(this.e);
      this.log.u.push(this.u);
      this.log.u_P.push(this.u_P);
      this.log.u_D.push(this.u_D);
      this.log.f_tono.push(this.f_tono);
      this.log.pulso.push(this.pulso_emitido ? 1.0 : 0.0);
      this.log.theta_d.push(pert);

      this.sesion.t.push(this.t);
      this.sesion.theta_i.push(this.theta_i);
      this.sesion.theta_o.push(this.theta_o);
      this.sesion.f.push(this.f);
      this.sesion.e.push(this.e);
      this.sesion.e_real.push(this.e_real);
      this.sesion.u.push(this.u);
      this.sesion.u_P.push(this.u_P);
      this.sesion.u_D.push(this.u_D);
      this.sesion.f_tono.push(this.f_tono);
      this.sesion.pulso.push(this.pulso_emitido ? 1.0 : 0.0);
      this.sesion.theta_d.push(pert);
      this.sesion.T.push(this.T);
      this.sesion.cep_ef.push(this.cep_efectivo);
      this.sesion.bat.push(this.bateria_pct);
      this.sesion.v_bat.push(this.v_bat);
      this.sesion.bat_mah.push(this.bat_mah);
      this.sesion.falla.push(this.falla_activa ? 1.0 : 0.0);

      this.pulso_emitido = false;
    }
  }

  // =========================================================================
  // ANALISIS DE ESTABILIDAD EN PLANO s (Tablas 3, 4 y 6 del TFI)
  // Ec. caracteristica: tau * s^2 + (1 + K * K_d) * s + K * K_p = 0
  // =========================================================================
  function resolverPolos(tau, K, K_p, K_d) {
    const a = Math.max(tau, 0.05);
    const b = 1.0 + K * K_d;
    const c = Math.max(K * K_p, 1e-6);
    const disc = b * b - 4.0 * a * c;
    const wn = Math.sqrt(c / a);
    const zeta = (b / a) / (2.0 * wn);
    let polos;
    let mp = 0.0;
    if (disc >= 0) {
      const sd = Math.sqrt(disc);
      polos = [
        { re: (-b + sd) / (2 * a), im: 0 },
        { re: (-b - sd) / (2 * a), im: 0 }
      ];
    } else {
      const sd = Math.sqrt(-disc);
      polos = [
        { re: -b / (2 * a), im: sd / (2 * a) },
        { re: -b / (2 * a), im: -sd / (2 * a) }
      ];
      mp = 100.0 * Math.exp((-zeta * Math.PI) / Math.sqrt(1 - zeta * zeta));
    }
    const poloLento = Math.min(Math.abs(polos[0].re), Math.abs(polos[1].re));
    const ts_aprox = poloLento > 1e-4 ? 4.0 / poloLento : Infinity;
    return { a, b, c, wn, zeta, mp, polos, ts_aprox, subamortiguado: disc < 0 };
  }

  // Calcula K_p critico con retardo de muestreo theta (e^(-s*theta)) igual que analisis_control.py
  function calcularKpCritico(tau, K, K_d, theta) {
    if (K <= 1e-5) return Infinity;
    function esEstable(kp) {
      // Barrido en frecuencia logaritmica w en [0.02, 40] rad/s
      let prevPhase = null;
      const N = 320;
      const logMin = Math.log(0.02);
      const logMax = Math.log(40.0);
      for (let i = 0; i <= N; i++) {
        const w = Math.exp(logMin + ((logMax - logMin) * i) / N);
        // L(jw) = K*(kp + j*kd*w) * e^(-j*w*theta) / (jw * (1 + j*tau*w))
        const magNum = K * Math.hypot(kp, K_d * w);
        const magDen = w * Math.hypot(1.0, tau * w);
        const mag = magNum / magDen;
        const ph = Math.atan2(K_d * w, kp) - w * theta - Math.PI / 2 - Math.atan2(tau * w, 1.0);
        if (prevPhase !== null && prevPhase > -Math.PI && ph <= -Math.PI) {
          return mag < 1.0;
        }
        prevPhase = ph;
      }
      return true;
    }
    let lo = 0.01;
    let hi = 40.0;
    for (let it = 0; it < 28; it++) {
      const mid = 0.5 * (lo + hi);
      if (esEstable(mid)) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  function analizarEstabilidad(sim) {
    const pd = resolverPolos(sim.tau, sim.K, sim.K_p, sim.K_d);
    const pSolo = resolverPolos(sim.tau, sim.K, sim.K_p, 0.0);
    const kpCrit1s = calcularKpCritico(sim.tau, sim.K, sim.K_d, PARAMS.T_NORMAL);
    const kpCrit025s = calcularKpCritico(sim.tau, sim.K, sim.K_d, PARAMS.T_CERCA);
    const margen1s = kpCrit1s / Math.max(sim.K_p, 1e-4);
    const margen025s = kpCrit025s / Math.max(sim.K_p, 1e-4);
    const routhEstable = pd.a > 0 && pd.b > 0 && pd.c > 0;
    const alertaRetardo = sim.K_p >= kpCrit1s * 0.85;

    return {
      pd,
      pSolo,
      kpCrit1s,
      kpCrit025s,
      margen1s,
      margen025s,
      routhEstable,
      alertaRetardo
    };
  }

  // =========================================================================
  // MOTOR DETERMINISTA 1D DE ANALISIS Y UMBRAL DE FALLA
  // =========================================================================
  function simularEscenario1D(cfg) {
    const DT = PARAMS.DT;
    const BANDA = PARAMS.BANDA;
    const X_lim = cfg.X_lim;
    const theta_i = X_lim - BANDA;
    const K = Math.max(cfg.K, 0.05);
    const K_p = cfg.K_p;
    const K_d = cfg.K_d;
    const tau = Math.max(cfg.tau, 0.1);
    const theta_d_base = cfg.theta_d_base;

    const modo = cfg.modo;
    const amp = cfg.amp;
    const dur = cfg.dur;

    const pen_eq = Math.min(BANDA - 0.05, theta_d_base / Math.max(K * K_p, 1e-4));
    let x = theta_i + pen_eq;
    let v = 0.0;
    let x_est = x;

    let t = 0.0;
    let t_muestra = 0.0;
    let T = PARAMS.T_CERCA;
    let u = -clip(K_p * pen_eq, 0.0, 1.0);
    let hist_fuera = [false, false, false];
    let t_audio_max = 0.0;
    let t_dentro_rearme = 0.0;
    let t_ult_pulso = -99.0;
    let pulso_activo = 0.0;
    let pulsos = 0;
    let escape = false;

    let t_cruce = null;
    let t_retorno = null;
    let x_max = x;
    let tiempo_fuera = 0.0;

    const t_fin = Math.min(Math.max(dur + 45.0, 55.0), 220.0);
    const pasos = Math.ceil(t_fin / DT);

    for (let k = 0; k < pasos; k++) {
      if (t >= t_muestra - 1e-9) {
        x_est = x_est + v * T;
        x_est = x_est + PARAMS.ALFA * (x - x_est);
        const e_m = theta_i - x_est;
        const d_m = x_est - X_lim;
        const dedt = -v;
        T = e_m < 0 ? PARAMS.T_CERCA : PARAMS.T_NORMAL;
        hist_fuera = [hist_fuera[1], hist_fuera[2], e_m <= -BANDA];
        const fuera_conf = (hist_fuera[0] ? 1 : 0) + (hist_fuera[1] ? 1 : 0) + (hist_fuera[2] ? 1 : 0) >= 2;

        if (escape) {
          if (d_m < -1.0) {
            escape = false;
            pulsos = 0;
            t_dentro_rearme = 0.0;
          }
          u = 0.0;
        } else {
          if (pulsos > 0) {
            if (e_m > 1.0) {
              pulsos = 0;
              t_dentro_rearme = 0.0;
            } else if (d_m < -1.0 && pulso_activo <= 0) {
              t_dentro_rearme += T;
              if (t_dentro_rearme >= PARAMS.REFRACTARIO) {
                pulsos = 0;
                t_dentro_rearme = 0.0;
              }
            } else {
              t_dentro_rearme = 0.0;
            }
          } else {
            t_dentro_rearme = 0.0;
          }

          if (e_m >= 0) {
            u = 0.0;
            t_audio_max = 0.0;
          } else {
            u = clip(K_p * e_m + K_d * Math.min(dedt, 0.0), -1.0, 0.0);
            if (u <= -1.0 && fuera_conf && dedt < 0) {
              t_audio_max += T;
            } else {
              t_audio_max = 0.0;
            }
            if (t_audio_max >= PARAMS.T_AUDIO_MAX && (t - t_ult_pulso) >= PARAMS.REFRACTARIO) {
              pulsos += 1;
              t_ult_pulso = t;
              pulso_activo = 3.0;
              t_audio_max = 0.0;
              if (pulsos >= PARAMS.MAX_PULSOS) escape = true;
            }
          }
        }
        t_muestra = t + T;
      }

      const activo = t < dur;
      let v_libre;
      let v_ctrl;
      if (modo === "susto") {
        v_libre = activo ? amp : theta_d_base;
        v_ctrl = activo ? 0.0 : (pulso_activo > 0 ? -PARAMS.V_MAX : K * u);
      } else {
        v_libre = theta_d_base + (activo ? amp : 0.0);
        v_ctrl = pulso_activo > 0 ? -PARAMS.V_MAX : K * u;
      }
      pulso_activo = Math.max(pulso_activo - DT, 0.0);

      v += DT * (v_libre + v_ctrl - v) / tau;
      x += DT * v;
      t += DT;

      if (x > x_max) x_max = x;
      if (x >= X_lim) {
        if (t_cruce === null) t_cruce = t;
        tiempo_fuera += DT;
        t_retorno = null;
      } else if (t_cruce !== null && t_retorno === null && v <= 0) {
        t_retorno = t;
      }
    }

    return {
      cruza_limite: t_cruce !== null,
      supera_banda: t_cruce !== null,
      t_cruce,
      t_retorno,
      tiempo_fuera,
      x_max,
      excursion_max: Math.max(0.0, x_max - X_lim),
      e_min: theta_i - x_max,
      pulsos,
      escape
    };
  }

  function buscarDuracionCritica(modo, amp, baseParams) {
    const testMax = simularEscenario1D(Object.assign({}, baseParams, { modo, amp, dur: 40.0 }));
    if (!testMax.cruza_limite) {
      return { crit_dur: null, t_cruce_en_umbral: null, siempre_contiene: true };
    }
    let lo = 0.05;
    let hi = 40.0;
    for (let i = 0; i < 18; i++) {
      const mid = 0.5 * (lo + hi);
      const r = simularEscenario1D(Object.assign({}, baseParams, { modo, amp, dur: mid }));
      if (r.cruza_limite) hi = mid;
      else lo = mid;
    }
    const rUmbral = simularEscenario1D(Object.assign({}, baseParams, { modo, amp, dur: hi }));
    return { crit_dur: hi, t_cruce_en_umbral: rUmbral.t_cruce, siempre_contiene: false };
  }

  function analizarUmbralFalla(sim) {
    const baseParams = {
      X_lim: sim.X_lim,
      K: sim.K,
      K_p: sim.K_p,
      K_d: sim.K_d,
      tau: sim.tau,
      theta_d_base: sim.theta_d_base
    };

    const evalSusto = simularEscenario1D(Object.assign({}, baseParams, {
      modo: "susto",
      amp: sim.susto_vel,
      dur: sim.susto_dur
    }));
    const umbralSustoActual = buscarDuracionCritica("susto", sim.susto_vel, baseParams);

    const evalPert = simularEscenario1D(Object.assign({}, baseParams, {
      modo: "pert",
      amp: sim.pert_amp,
      dur: sim.pert_dur
    }));
    const umbralPertActual = buscarDuracionCritica("pert", sim.pert_amp, baseParams);

    const theta_d_limite_lineal = sim.K * sim.K_p * PARAMS.BANDA;
    const theta_d_saturacion = sim.K;
    const theta_d_critica_sostenida = Math.min(theta_d_limite_lineal, theta_d_saturacion);

    const curva_susto = [];
    const vMin = 0.4;
    const vMax = 2.6;
    const nPts = 23;
    for (let i = 0; i < nPts; i++) {
      const vs = vMin + (vMax - vMin) * (i / (nPts - 1));
      const res = buscarDuracionCritica("susto", vs, baseParams);
      curva_susto.push({ v: vs, dur_crit: res.crit_dur });
    }

    const tabla_susto = [0.6, 1.0, 1.5, 2.0].map((vs) => {
      const crit = buscarDuracionCritica("susto", vs, baseParams);
      const sostenido = simularEscenario1D(Object.assign({}, baseParams, { modo: "susto", amp: vs, dur: 30.0 }));
      return {
        velocidad: vs,
        dur_crit: crit.crit_dur,
        t_cruce_sostenido: sostenido.t_cruce
      };
    });

    const tabla_pert = [0.15, 0.50, 0.95, 1.20].map((da) => {
      const total = sim.theta_d_base + da;
      const res = simularEscenario1D(Object.assign({}, baseParams, { modo: "pert", amp: da, dur: 60.0 }));
      const crit = buscarDuracionCritica("pert", da, baseParams);
      return {
        delta_theta_d: da,
        theta_d_total: total,
        e_ss_teorico: total <= theta_d_saturacion ? -(total / Math.max(sim.K * sim.K_p, 1e-4)) : -Infinity,
        dur_crit: crit.crit_dur,
        t_cruce: res.t_cruce,
        escape: res.escape
      };
    });

    const e_ss_base = -(sim.theta_d_base / Math.max(sim.K * sim.K_p, 1e-4));

    return {
      e_ss_base,
      theta_d_limite_lineal,
      theta_d_saturacion,
      theta_d_critica_sostenida,
      evalSusto,
      umbralSustoActual,
      evalPert,
      umbralPertActual,
      curva_susto,
      tabla_susto,
      tabla_pert
    };
  }

  global.CercoApp = global.CercoApp || {};
  global.CercoApp.PARAMS = PARAMS;
  global.CercoApp.HARDWARE = HARDWARE;
  global.CercoApp.PRESETS = PRESETS;
  global.CercoApp.MAX_HIST = MAX_HIST;
  global.CercoApp.tensionNCR18650B = tensionNCR18650B;
  global.CercoApp.CercoVirtual = CercoVirtual;
  global.CercoApp.simularEscenario1D = simularEscenario1D;
  global.CercoApp.analizarUmbralFalla = analizarUmbralFalla;
  global.CercoApp.analizarEstabilidad = analizarEstabilidad;
})(window);
