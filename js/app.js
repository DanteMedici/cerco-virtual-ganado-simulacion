/**
 * CONTROLADOR DE INTERFAZ Y BUCLE DE TIEMPO REAL
 * - Paso fijo DT = 0,05 s con velocidades x1, x2, x5 y pausa/reanudacion.
 * - Presets fieles al informe TFI (Fig. 6, Tabla 7, Fig. 5, Fig. 4).
 * - 4 pestanas analiticas: Umbral de falla, Estabilidad (Plano s), Entorno e IoT, Exportar y Log.
 */
(function (global) {
  "use strict";

  const {
    PARAMS,
    HARDWARE,
    PRESETS,
    CercoVirtual,
    analizarUmbralFalla,
    analizarEstabilidad,
    PaddockRenderer3D,
    SignalCharts,
    FailureMapChart,
    SPlaneChart,
    BuzzerAudio,
    Exportador
  } = global.CercoApp;

  const sim = new CercoVirtual(1);
  const audio = new BuzzerAudio();

  let pausado = false;
  let velocidad = 1;
  let acumulador = 0;
  let ultimoFrame = performance.now();
  let necesitaRedibujar = true;
  let tabActiva = "umbral";
  let ultimoLogLen = -1;

  let analisis = analizarUmbralFalla(sim);
  let estabilidad = analizarEstabilidad(sim);

  // Canvases
  const canvas3d = document.getElementById("canvas-3d");
  const canvasUmbral = document.getElementById("canvas-umbral");
  const canvasSplane = document.getElementById("canvas-splane");

  const renderer3D = new PaddockRenderer3D(canvas3d);
  const signalCharts = new SignalCharts([
    document.getElementById("chart-0"),
    document.getElementById("chart-1"),
    document.getElementById("chart-2"),
    document.getElementById("chart-3"),
    document.getElementById("chart-4"),
    document.getElementById("chart-5")
  ]);
  const failureMap = new FailureMapChart(canvasUmbral);
  const sPlane = new SPlaneChart(canvasSplane);

  // Lecturas DOM
  const el = {
    pillFranja: document.getElementById("pill-franja"),
    lblFranja: document.getElementById("lbl-franja"),
    indicadorEstado: document.getElementById("indicador-estado"),
    lblEstadoTitulo: document.getElementById("lbl-estado-titulo"),
    lblEstadoDetalle: document.getElementById("lbl-estado-detalle"),
    bannerFalla: document.getElementById("banner-falla"),
    bannerFallaMsg: document.getElementById("banner-falla-msg"),
    lblPresetInfo: document.getElementById("lbl-preset-info"),
    lblEntornoMeta: document.getElementById("lbl-entorno-meta"),
    lblEstimulo: document.getElementById("lbl-estimulo"),
    valT: document.getElementById("val-t"),
    valSampT: document.getElementById("val-T"),
    valThetaI: document.getElementById("val-theta-i"),
    valXlimKpi: document.getElementById("val-xlim-kpi"),
    valThetaO: document.getElementById("val-theta-o"),
    valDborde: document.getElementById("val-dborde"),
    badgePosBorde: document.getElementById("badge-pos-borde"),
    valF: document.getElementById("val-f"),
    valCepKpi: document.getElementById("val-cep-kpi"),
    kpiF: document.getElementById("kpi-f"),
    lblKpiFName: document.getElementById("lbl-kpi-f-name"),
    kpiU: document.getElementById("kpi-u"),
    lblKpiUName: document.getElementById("lbl-kpi-u-name"),
    loopChain: document.getElementById("loop-chain"),
    chainBadge: document.getElementById("chain-badge"),
    chainFlow: document.getElementById("chain-flow"),
    kpiError: document.getElementById("kpi-error"),
    valE: document.getElementById("val-e"),
    valEreal: document.getElementById("val-ereal"),
    valU: document.getElementById("val-u"),
    valUp: document.getElementById("val-up"),
    valUd: document.getElementById("val-ud"),
    valHz: document.getElementById("val-hz"),
    valThetaD: document.getElementById("val-theta-d"),
    valPulsos: document.getElementById("val-pulsos"),
    valPulsosTot: document.getElementById("val-pulsos-tot"),
    lblTauHead: document.getElementById("lbl-tau-head"),
    lblKHead: document.getElementById("lbl-k-head"),
    lblKpHead: document.getElementById("lbl-kp-head"),
    lblKdHead: document.getElementById("lbl-kd-head"),
    statusPert: document.getElementById("status-pert"),
    statusSusto: document.getElementById("status-susto"),
    statusEntrada: document.getElementById("status-entrada"),
    badgeEss: document.getElementById("badge-ess"),
    evalSustoDesc: document.getElementById("eval-susto-desc"),
    evalPertDesc: document.getElementById("eval-pert-desc"),
    tbodySusto: document.getElementById("tbody-susto"),
    tbodyPert: document.getElementById("tbody-pert"),
    lblEcCarac: document.getElementById("lbl-ec-carac"),
    stPolosP: document.getElementById("st-polos-p"),
    stPolosPd: document.getElementById("st-polos-pd"),
    stZetaP: document.getElementById("st-zeta-p"),
    stZetaPd: document.getElementById("st-zeta-pd"),
    stMpP: document.getElementById("st-mp-p"),
    stMpPd: document.getElementById("st-mp-pd"),
    stTsP: document.getElementById("st-ts-p"),
    stTsPd: document.getElementById("st-ts-pd"),
    boxRetardo: document.getElementById("box-retardo"),
    lblKpCrit: document.getElementById("lbl-kp-crit"),
    lblBatPct: document.getElementById("lbl-bat-pct"),
    barBat: document.getElementById("bar-bat"),
    lblBatMeta: document.getElementById("lbl-bat-meta"),
    lblBatDesglose: document.getElementById("lbl-bat-desglose"),
    lblIotOt: document.getElementById("lbl-iot-ot"),
    lblIotIt: document.getElementById("lbl-iot-it"),
    lblExportMeta: document.getElementById("lbl-export-meta"),
    logEventos: document.getElementById("log-eventos")
  };

  // Controles DOM
  const ctrl = {
    btnPausa: document.getElementById("btn-pausa"),
    btnAudio: document.getElementById("btn-audio"),
    loopBtns: Array.from(document.querySelectorAll(".btn-loop")),
    btnCercaBorde: document.getElementById("btn-cerca-borde"),
    btnMoverCerco: document.getElementById("btn-mover-cerco"),
    btnReiniciar: document.getElementById("btn-reiniciar"),
    btnRotarCamara: document.getElementById("btn-rotar-camara"),
    speedBtns: Array.from(document.querySelectorAll(".btn-speed")),
    presetBtns: Array.from(document.querySelectorAll(".btn-preset")),
    tabBtns: Array.from(document.querySelectorAll(".tab-btn")),
    tabPanes: Array.from(document.querySelectorAll(".tab-pane")),
    weatherBtns: Array.from(document.querySelectorAll(".btn-weather")),
    sbasBtns: Array.from(document.querySelectorAll(".btn-sbas")),
    entradaBtns: Array.from(document.querySelectorAll(".btn-entrada")),
    sentidoBtns: Array.from(document.querySelectorAll(".btn-sentido")),
    paneEntEscalon: document.getElementById("pane-ent-escalon"),
    paneEntRampa: document.getElementById("pane-ent-rampa"),
    paneEntParabola: document.getElementById("pane-ent-parabola"),
    slEntEscalon: document.getElementById("sl-ent-escalon"),
    outEntEscalon: document.getElementById("out-ent-escalon"),
    slEntRampa: document.getElementById("sl-ent-rampa"),
    outEntRampa: document.getElementById("out-ent-rampa"),
    slEntParabola: document.getElementById("sl-ent-parabola"),
    outEntParabola: document.getElementById("out-ent-parabola"),
    btnEntAplicar: document.getElementById("btn-ent-aplicar"),
    btnEntUnitario: document.getElementById("btn-ent-unitario"),
    btnEntDetener: document.getElementById("btn-ent-detener"),

    slTdBase: document.getElementById("sl-td-base"),
    outTdBase: document.getElementById("out-td-base"),
    slPertAmp: document.getElementById("sl-pert-amp"),
    outPertAmp: document.getElementById("out-pert-amp"),
    slPertDur: document.getElementById("sl-pert-dur"),
    outPertDur: document.getElementById("out-pert-dur"),
    btnPertTrigger: document.getElementById("btn-pert-trigger"),
    btnPertToggle: document.getElementById("btn-pert-toggle"),
    btnPertStop: document.getElementById("btn-pert-stop"),

    slSustoVel: document.getElementById("sl-susto-vel"),
    outSustoVel: document.getElementById("out-susto-vel"),
    slSustoDur: document.getElementById("sl-susto-dur"),
    outSustoDur: document.getElementById("out-susto-dur"),
    btnSustoTrigger: document.getElementById("btn-susto-trigger"),
    btnSustoStop: document.getElementById("btn-susto-stop"),

    slXlim: document.getElementById("sl-xlim"),
    outXlim: document.getElementById("out-xlim"),
    slCep: document.getElementById("sl-cep"),
    outCep: document.getElementById("out-cep"),
    slKp: document.getElementById("sl-kp"),
    outKp: document.getElementById("out-kp"),
    slKd: document.getElementById("sl-kd"),
    outKd: document.getElementById("out-kd"),
    slK: document.getElementById("sl-k"),
    outK: document.getElementById("out-k"),
    slTau: document.getElementById("sl-tau"),
    outTau: document.getElementById("out-tau"),

    chkArboleda: document.getElementById("chk-arboleda"),
    chkManada: document.getElementById("chk-manada"),
    chkDegBat: document.getElementById("chk-deg-bat"),
    chkAcelBat: document.getElementById("chk-acel-bat"),
    slArbCep: document.getElementById("sl-arb-cep"),
    outArbCep: document.getElementById("out-arb-cep"),
    slBatUmb: document.getElementById("sl-bat-umb"),
    outBatUmb: document.getElementById("out-bat-umb"),
    slSolarPct: document.getElementById("sl-solar-pct"),
    outSolarPct: document.getElementById("out-solar-pct"),

    btnExpCsv: document.getElementById("btn-exp-csv"),
    btnExpReporte: document.getElementById("btn-exp-reporte"),
    btnExpPotrero: document.getElementById("btn-exp-potrero"),
    btnExpUmbral: document.getElementById("btn-exp-umbral"),
    btnExpSplane: document.getElementById("btn-exp-splane"),
    btnExpLogTxt: document.getElementById("btn-exp-log-txt"),
    btnExpLogJson: document.getElementById("btn-exp-log-json")
  };

  function signed(v, dec) {
    return (v >= 0 ? "+" : "") + v.toFixed(dec);
  }

  function formatPolos(polos) {
    if (Math.abs(polos[0].im) < 1e-4) {
      return polos[0].re.toFixed(3) + " ; " + polos[1].re.toFixed(3);
    }
    return polos[0].re.toFixed(3) + " ± " + Math.abs(polos[0].im).toFixed(3) + "j";
  }

  function marcarSucio() {
    necesitaRedibujar = true;
  }

  function refrescarAnalisis() {
    analisis = analizarUmbralFalla(sim);
    estabilidad = analizarEstabilidad(sim);

    el.badgeEss.innerHTML =
      "e<sub>ss,base</sub> = " + analisis.e_ss_base.toFixed(2) + " m · θ<sub>d,crít</sub> = " +
      analisis.theta_d_critica_sostenida.toFixed(2) + " m/s";

    // --- Tab 1: Contencion teorica (analisis 1D puramente informativo, sin badges predictivos de falla)
    const es = analisis.evalSusto;
    const us = analisis.umbralSustoActual;
    const critTxt = us.crit_dur !== null ? us.crit_dur.toFixed(2) + " s" : "> 40 s";
    if (es.supera_banda) {
      el.evalSustoDesc.textContent =
        sim.susto_vel.toFixed(2) + " m/s × " + sim.susto_dur.toFixed(1) + " s supera la banda sonora (e ≤ −5 m) en t≈" +
        es.t_cruce.toFixed(2) + " s (sobrepaso est. +" + es.excursion_max.toFixed(2) + " m). Límite de banda: " + critTxt + ".";
    } else {
      el.evalSustoDesc.textContent =
        sim.susto_vel.toFixed(2) + " m/s × " + sim.susto_dur.toFixed(1) + " s permanece dentro de la banda (e_mín≈" +
        es.e_min.toFixed(2) + " m). Superaría e ≤ −5 m desde " + critTxt + ".";
    }

    const ep = analisis.evalPert;
    const up = analisis.umbralPertActual;
    const tdTot = sim.theta_d_base + sim.pert_amp;
    if (ep.supera_banda) {
      el.evalPertDesc.textContent =
        "θ_d = " + tdTot.toFixed(2) + " m/s durante " + sim.pert_dur.toFixed(0) + " s alcanza X_lím en t≈" +
        ep.t_cruce.toFixed(1) + " s (límite de banda: " + (up.crit_dur ? up.crit_dur.toFixed(1) + " s" : "—") + ").";
    } else {
      const essTeo = -(tdTot / Math.max(sim.K * sim.K_p, 1e-4));
      el.evalPertDesc.textContent =
        "θ_d = " + tdTot.toFixed(2) + " m/s estabiliza en e_ss ≈ " + essTeo.toFixed(2) +
        " m dentro de la banda. Supera capacidad sonora si θ_d > " + analisis.theta_d_critica_sostenida.toFixed(2) + " m/s.";
    }

    el.tbodySusto.innerHTML = "";
    for (const row of analisis.tabla_susto) {
      const tr = document.createElement("tr");
      const durStr = row.dur_crit !== null ? row.dur_crit.toFixed(2) + " s" : "En banda";
      const cruceStr = row.t_cruce_sostenido !== null ? row.t_cruce_sostenido.toFixed(2) + " s" : "—";
      tr.innerHTML =
        "<td>" + row.velocidad.toFixed(1) + " m/s</td>" +
        "<td class='" + (row.dur_crit !== null ? "td-warn" : "td-ok") + "'>" + durStr + "</td>" +
        "<td>" + cruceStr + "</td>" +
        "<td><button type='button' class='btn-mini' data-test-susto='" + row.velocidad + "' data-test-dur='" +
        (row.dur_crit !== null ? (row.dur_crit + 0.5).toFixed(1) : "6.0") + "'>Probar</button></td>";
      el.tbodySusto.appendChild(tr);
    }

    el.tbodyPert.innerHTML = "";
    for (const row of analisis.tabla_pert) {
      const tr = document.createElement("tr");
      const essStr = isFinite(row.e_ss_teorico) ? row.e_ss_teorico.toFixed(2) + " m" : "Satura (|u|=1)";
      const cruceTxt = row.t_cruce !== null ? row.t_cruce.toFixed(1) + " s" : "En banda";
      tr.innerHTML =
        "<td>" + row.theta_d_total.toFixed(2) + " m/s</td>" +
        "<td>" + essStr + "</td>" +
        "<td class='" + (row.t_cruce !== null ? "td-warn" : "td-ok") + "'>" + cruceTxt + "</td>" +
        "<td><button type='button' class='btn-mini' data-test-pert='" + row.delta_theta_d.toFixed(2) + "'>Probar</button></td>";
      el.tbodyPert.appendChild(tr);
    }

    // --- Tab 2: Estabilidad y Plano s
    const pd = estabilidad.pd;
    const ps = estabilidad.pSolo;
    el.lblEcCarac.textContent =
      pd.a.toFixed(1) + "s² + " + pd.b.toFixed(2) + "s + " + pd.c.toFixed(2) + " = 0  (" +
      (estabilidad.routhEstable ? "Routh: estable sin retardo" : "Inestable") + ")";
    el.stPolosP.textContent = formatPolos(ps.polos);
    el.stPolosPd.textContent = formatPolos(pd.polos);
    el.stZetaP.textContent = ps.zeta.toFixed(3);
    el.stZetaPd.textContent = pd.zeta.toFixed(3) + (pd.subamortiguado ? " (subamort.)" : " (sobreamort.)");
    el.stMpP.textContent = ps.mp.toFixed(2) + " %";
    el.stMpPd.textContent = pd.mp.toFixed(2) + " %";
    el.stTsP.textContent = isFinite(ps.ts_aprox) ? ps.ts_aprox.toFixed(1) + " s" : "∞";
    el.stTsPd.textContent = isFinite(pd.ts_aprox) ? pd.ts_aprox.toFixed(1) + " s" : "∞";

    el.boxRetardo.classList.toggle("alerta", estabilidad.alertaRetardo);
    el.lblKpCrit.textContent =
      "T=1 s: K_p,crít ≈ " + estabilidad.kpCrit1s.toFixed(2) + " m⁻¹ (margen " + estabilidad.margen1s.toFixed(1) + "×) · " +
      "T=0,25 s: K_p,crít ≈ " + estabilidad.kpCrit025s.toFixed(2) + " m⁻¹" +
      (estabilidad.alertaRetardo ? " ⚠ Cerca del umbral de retardo (respuesta todo-o-nada)" : "");

    if (tabActiva === "umbral") failureMap.render(sim, analisis);
    if (tabActiva === "estabilidad") sPlane.render(estabilidad);
  }

  function actualizarBitacora() {
    if (sim.eventos_log.length === ultimoLogLen) return;
    ultimoLogLen = sim.eventos_log.length;
    const recent = sim.eventos_log.slice(-60).reverse();
    el.logEventos.innerHTML = recent.map((ev) =>
      "<div class='log-line'>" +
        "<span class='log-t'>" + ev.t.toFixed(1) + "s</span>" +
        "<span class='log-type " + ev.tipo + "'>" + ev.tipo + "</span>" +
        "<span>" + ev.detalle + "</span>" +
      "</div>"
    ).join("");
  }

  function actualizarLecturas() {
    el.valT.textContent = sim.t.toFixed(1) + " s";
    el.valSampT.textContent = sim.T.toFixed(2) + " s";

    el.valThetaI.textContent = sim.theta_i.toFixed(1) + " m";
    el.valXlimKpi.textContent = sim.X_lim.toFixed(1);
    el.valThetaO.textContent = sim.theta_o.toFixed(2) + " m";
    const distBorde = Math.abs(sim.d_borde);
    if (distBorde < 0.05) {
      el.valDborde.textContent = "0.0";
      el.badgePosBorde.dataset.pos = "borde";
      el.badgePosBorde.textContent = "En borde";
    } else if (sim.d_borde > 0) {
      el.valDborde.textContent = distBorde.toFixed(1);
      el.badgePosBorde.dataset.pos = "afuera";
      el.badgePosBorde.textContent = "Afuera";
    } else {
      el.valDborde.textContent = distBorde.toFixed(1);
      el.badgePosBorde.dataset.pos = "adentro";
      el.badgePosBorde.textContent = "Adentro";
    }
    el.valF.textContent = sim.f.toFixed(2) + " m";
    el.valCepKpi.textContent = sim.cep_efectivo.toFixed(1);

    el.valE.textContent = signed(sim.e, 2) + " m";
    el.valEreal.textContent = signed(sim.e_real, 1);
    el.kpiError.dataset.franja = sim.franja;

    el.valU.textContent = sim.u.toFixed(2);
    el.valUp.textContent = sim.u_P.toFixed(2);
    el.valUd.textContent = sim.u_D.toFixed(2);
    el.valHz.textContent = Math.round(sim.f_tono);

    el.valThetaD.textContent = sim.theta_d.toFixed(2) + " m/s";
    el.valPulsos.textContent = sim.pulsos + "/" + PARAMS.MAX_PULSOS;
    el.valPulsosTot.textContent = sim.total_pulsos;

    const climaTxt = sim.clima === "soleado" ? "Soleado" : (sim.clima === "nublado" ? "Nublado" : "Lluvia");
    el.lblEntornoMeta.textContent =
      (sim.arboleda_activa ? (sim.en_arboleda ? "En arboleda (GNSS degradado)" : "Con arboleda") : "Campo abierto") +
      " · " + climaTxt +
      (sim.sbas_activo ? " · SBAS ON" : "") +
      (sim.manada_activa ? " · Manada ON" : "") +
      " · NEO-6M CEP=" + sim.cep_efectivo.toFixed(1) + " m · Bat " + sim.bateria_pct.toFixed(0) + "% (" + sim.v_bat.toFixed(2) + " V)";

    const actTxt = sim.lazo_abierto
      ? "Desconectada (lazo abierto)"
      : (sim.escape
        ? "Estímulos suspendidos"
        : (sim.pulso_activo > 0
          ? "Pulso eléctrico (" + sim.pulsos + "/" + PARAMS.MAX_PULSOS + ")"
          : (sim.f_tono > 0 ? "Buzzer " + Math.round(sim.f_tono) + " Hz" : "Sin estímulo · Buzzer 0 Hz")));
    el.lblEstimulo.textContent =
      "Actuación: " + actTxt +
      (sim.susto_restante > 0 ? " · SUSTO " + sim.susto_restante.toFixed(1) + " s" : "");

    // Progreso de guion TFI si esta activo
    if (sim.guion) {
      const prox = sim.guion.pendientes[0];
      el.lblPresetInfo.textContent = prox
        ? "Guión Fig. 6 activo · Próximo evento en t=" + prox.t.toFixed(0) + " s: " + prox.etiqueta
        : "Guión Fig. 6 completado (t=" + sim.t.toFixed(0) + " s) · Ya podés exportar el Reporte PNG / CSV.";
    }

    // Pill de franja (exclusivamente estados reales de la ley de control por zonas, Tabla 7)
    el.pillFranja.dataset.franja = sim.franja;
    if (sim.lazo_abierto) {
      el.lblFranja.textContent = "Lazo abierto (sin realimentación)";
    } else if (sim.escape) {
      el.lblFranja.textContent = "ESCAPE / FALLA (3/3 pulsos)";
    } else if (sim.franja === "pulso") {
      el.lblFranja.textContent = "Pulso eléctrico (e ≤ −5 m · " + sim.pulsos + "/3)";
    } else if (sim.franja === "banda") {
      el.lblFranja.textContent = "Banda sonora (−5 < e < 0 m)";
    } else {
      el.lblFranja.textContent = "Zona segura (e ≥ 0 m)";
    }

    // Indicador de estado en vivo: refleja unicamente los estados reales del collar.
    // ESCAPE / FALLA solo se muestra al completar los 3 pulsos sin respuesta (sim.escape === true).
    if (sim.escape) {
      el.indicadorEstado.dataset.estado = "falla";
      el.lblEstadoTitulo.textContent = "ESCAPE / FALLA";
      el.lblEstadoDetalle.textContent =
        "Pulsos: " + sim.pulsos + "/3 · Estímulos OFF · Alerta LoRa";
      el.bannerFalla.classList.remove("hidden");
      el.bannerFallaMsg.textContent =
        "3 pulsos eléctricos sin respuesta — estímulos suspendidos y alerta enviada al productor | θ_o=" +
        sim.theta_o.toFixed(2) + " m (X_lím=" + sim.X_lim.toFixed(0) + " m).";
    } else if (sim.lazo_abierto) {
      el.indicadorEstado.dataset.estado = "banda";
      el.lblEstadoTitulo.textContent = "Lazo abierto";
      el.lblEstadoDetalle.textContent =
        "f desconectada · u = 0 · θ_o=" + sim.theta_o.toFixed(1) + " m";
      el.bannerFalla.classList.add("hidden");
    } else if (sim.franja === "pulso") {
      el.indicadorEstado.dataset.estado = "pulso";
      el.lblEstadoTitulo.textContent = "Pulso eléctrico (" + sim.pulsos + "/3)";
      el.lblEstadoDetalle.textContent =
        "e=" + sim.e.toFixed(2) + " m · LT3750: " + sim.lt3750.estado;
      el.bannerFalla.classList.add("hidden");
    } else if (sim.franja === "banda") {
      el.indicadorEstado.dataset.estado = "banda";
      el.lblEstadoTitulo.textContent = "Advertencia sonora";
      el.lblEstadoDetalle.textContent =
        "Buzzer " + Math.round(sim.f_tono) + " Hz · Pulsos: " + sim.pulsos + "/3";
      el.bannerFalla.classList.add("hidden");
    } else {
      el.indicadorEstado.dataset.estado = "ok";
      el.lblEstadoTitulo.textContent = "Zona segura";
      el.lblEstadoDetalle.textContent =
        "Pulsos: " + sim.pulsos + "/3 · Sin actuación";
      el.bannerFalla.classList.add("hidden");
    }

    // Estado de tipo de entrada en referencia theta_i(t)
    const ent = sim.entrada;
    const sgnTxt = ent.sentido === "adentro" ? "−" : "+";
    const kv = Math.max(sim.K * sim.K_p, 1e-4);
    if (ent.tipo === "escalon") {
      el.statusEntrada.textContent =
        "Escalón listo (ΔX_lím = " + sgnTxt + ent.escalon_delta.toFixed(0) + " m) · Sistema Tipo 1: e_ss = 0 m ante escalón en θ_i";
    } else if (ent.tipo === "rampa") {
      const essRampa = ent.rampa_vel / kv;
      el.statusEntrada.textContent = ent.activa
        ? "RAMPA ACTIVA (" + sgnTxt + ent.rampa_vel.toFixed(2) + " m/s) · X_lím=" + sim.X_lim.toFixed(1) + " m → θ_i=" + sim.theta_i.toFixed(1) + " m · e_ss teo=" + essRampa.toFixed(2) + " m"
        : "Rampa lista (" + sgnTxt + ent.rampa_vel.toFixed(2) + " m/s) · Sistema Tipo 1: e_ss = a/K_v = " + essRampa.toFixed(2) + " m";
    } else {
      el.statusEntrada.textContent = ent.activa
        ? "PARÁBOLA ACTIVA (" + sgnTxt + ent.parabola_acel.toFixed(3) + " m/s²) · X_lím=" + sim.X_lim.toFixed(1) + " m → θ_i=" + sim.theta_i.toFixed(1) + " m · Sistema Tipo 1: e_ss → ∞"
        : "Parábola lista (" + sgnTxt + ent.parabola_acel.toFixed(3) + " m/s²) · Sistema Tipo 1 (K_a = 0): e_ss → ∞";
    }

    // Estados de perturbacion y susto
    if (sim.pert_fija) {
      el.statusPert.textContent = "ACTIVA CONTINUA: θ_d = " + (sim.theta_d_base + sim.pert_amp).toFixed(2) + " m/s";
    } else if (sim.pert_restante > 0) {
      el.statusPert.textContent =
        "ACTIVA (" + sim.pert_restante.toFixed(1) + " s rest.): θ_d = " + (sim.theta_d_base + sim.pert_amp).toFixed(2) + " m/s";
    } else {
      el.statusPert.textContent = "Inactiva (solo θ_d base = " + sim.theta_d_base.toFixed(2) + " m/s)";
    }

    if (sim.susto_restante > 0) {
      el.statusSusto.textContent =
        "CORRIDA ACTIVA: " + sim.susto_vel.toFixed(2) + " m/s · restan " + sim.susto_restante.toFixed(1) + " s";
    } else {
      el.statusSusto.textContent =
        "Listo: " + sim.susto_vel.toFixed(2) + " m/s × " + sim.susto_dur.toFixed(1) + " s (en pánico ignora estímulos)";
    }

    ctrl.btnPertToggle.textContent = sim.pert_fija ? "Continua: ON" : "Continua: OFF";
    ctrl.btnPertToggle.classList.toggle("btn-on", sim.pert_fija);

    // Estado visual Lazo Cerrado vs Lazo Abierto
    ctrl.loopBtns.forEach((b) => {
      const activo = (b.dataset.lazo === "abierto") === sim.lazo_abierto;
      b.classList.toggle("active", activo);
    });
    el.loopChain.dataset.modo = sim.lazo_abierto ? "abierto" : "cerrado";
    el.chainBadge.textContent = sim.lazo_abierto ? "LAZO ABIERTO" : "LAZO CERRADO";
    el.chainFlow.innerHTML = sim.lazo_abierto
      ? "u = 0 → θ<sub>o</sub> · <strong>✕ Realimentación f desconectada (sin corrección)</strong>"
      : "θ<sub>i</sub> → e → nRF52832 PD (u) → θ<sub>o</sub> <strong>↩ f (NEO-6M · T=" + sim.T.toFixed(2) + " s)</strong>";
    el.kpiF.classList.toggle("kpi-off", sim.lazo_abierto);
    el.kpiU.classList.toggle("kpi-off", sim.lazo_abierto);
    el.lblKpiFName.textContent = sim.lazo_abierto ? "f (desconectada)" : "f (realim. GNSS)";
    el.lblKpiUName.textContent = sim.lazo_abierto ? "u (off · abierto)" : "u (control PD)";

    // Energia real (Panasonic NCR18650B + Voltaic P124) e IoT (nRF52832 / LT3750 / SX1276 LoRa)
    el.lblBatPct.textContent =
      sim.bateria_pct.toFixed(1) + "% · " + sim.v_bat.toFixed(2) + " V · " + Math.round(sim.bat_mah) + " mAh";
    el.barBat.style.width = sim.bateria_pct.toFixed(1) + "%";
    el.barBat.style.background = sim.bateria_pct < sim.bat_umbral_deg ? "#C9362B" : (sim.bateria_pct < 55 ? "#D98218" : "#2F7D4A");
    const bal = sim.solar_mw - sim.consumo_mw;
    const autoTxt = isFinite(sim.autonomia_h)
      ? (sim.autonomia_h >= 48 ? (sim.autonomia_h / 24).toFixed(1) + " días" : sim.autonomia_h.toFixed(0) + " h")
      : "Autosuficiente";
    el.lblBatMeta.textContent =
      "P124 (1,2 W @ 6 V): +" + sim.solar_mw.toFixed(0) + " mW · Consumo (3,3 V): " + sim.consumo_mw.toFixed(0) +
      " mW (" + sim.consumo_ma.toFixed(0) + " mA) · Balance: " + (bal >= 0 ? "+" : "") + bal.toFixed(0) + " mW";
    el.lblBatDesglose.textContent =
      "NEO-6M: " + sim.consumo_gnss_mw.toFixed(0) + " mW · nRF52832: " + sim.consumo_mcu_mw.toFixed(0) +
      " mW · CPT-1495CI: " + sim.consumo_buzzer_mw.toFixed(0) + " mW · SX1276: " + sim.consumo_lora_mw.toFixed(0) +
      " mW · LT3750: " + sim.consumo_pulso_mw.toFixed(0) + " mW · Autonomía: " + autoTxt;

    const hzGnss = sim.T <= 0.3 ? "4 Hz" : "1 Hz";
    el.lblIotOt.textContent =
      (sim.lazo_abierto
        ? "Lazo abierto (u=0)"
        : "nRF52832 64 MHz · T=" + sim.T.toFixed(2) + " s (" + hzGnss + ") · PD + α-β") +
      " · LT3750: " + sim.lt3750.estado;
    const faltaSync = Math.max(0, sim.iot.t_prox_sync - sim.t);
    el.lblIotIt.textContent =
      "SX1276 168 dB (+20 dBm / −148 dBm) · " + sim.iot.estado_radio +
      " · Próx. envío: " + faltaSync.toFixed(0) + " s · Buffer: " + sim.iot.paquetes_buffer +
      " · Enviados: " + sim.iot.paquetes_enviados +
      (sim.iot.ultima_alerta_push !== null ? " · Alerta ESCAPE t=" + sim.iot.ultima_alerta_push.toFixed(0) + "s" : "");

    // Exportar meta y bitacora (Tab 4)
    el.lblExportMeta.textContent = "Muestras grabadas: " + sim.sesion.t.len + " (" + sim.t.toFixed(0) + " s)";
    actualizarBitacora();
  }

  function sincronizarControlesDesdeSim() {
    ctrl.slTdBase.value = sim.theta_d_base.toFixed(2);
    ctrl.outTdBase.textContent = sim.theta_d_base.toFixed(2);
    ctrl.slPertAmp.value = sim.pert_amp.toFixed(2);
    ctrl.outPertAmp.textContent = sim.pert_amp.toFixed(2);
    ctrl.slPertDur.value = sim.pert_dur.toFixed(0);
    ctrl.outPertDur.textContent = sim.pert_dur.toFixed(0) + " s";

    ctrl.slSustoVel.value = sim.susto_vel.toFixed(2);
    ctrl.outSustoVel.textContent = sim.susto_vel.toFixed(2);
    ctrl.slSustoDur.value = sim.susto_dur.toFixed(1);
    ctrl.outSustoDur.textContent = sim.susto_dur.toFixed(1) + " s";

    ctrl.slXlim.value = sim.X_lim.toFixed(0);
    ctrl.outXlim.textContent = sim.X_lim.toFixed(0) + " m";
    ctrl.slCep.value = sim.cep.toFixed(1);
    ctrl.outCep.textContent = sim.cep.toFixed(1) + " m";
    ctrl.slKp.value = sim.K_p.toFixed(2);
    ctrl.outKp.textContent = sim.K_p.toFixed(2);
    ctrl.slKd.value = sim.K_d.toFixed(2);
    ctrl.outKd.textContent = sim.K_d.toFixed(2);
    ctrl.slK.value = sim.K.toFixed(2);
    ctrl.outK.textContent = sim.K.toFixed(2);
    ctrl.slTau.value = sim.tau.toFixed(1);
    ctrl.outTau.textContent = sim.tau.toFixed(1) + " s";

    el.lblTauHead.textContent = sim.tau.toFixed(1) + " s";
    el.lblKHead.textContent = sim.K.toFixed(2) + " m/s";
    el.lblKpHead.textContent = sim.K_p.toFixed(2);
    el.lblKdHead.textContent = sim.K_d.toFixed(2);

    ctrl.chkArboleda.checked = sim.arboleda_activa;
    ctrl.chkManada.checked = sim.manada_activa;
    ctrl.chkDegBat.checked = sim.degradacion_bat;
    ctrl.chkAcelBat.checked = sim.acelerar_bat_demo;
    ctrl.slArbCep.value = sim.arboleda.factor_cep.toFixed(1);
    ctrl.outArbCep.textContent = "×" + sim.arboleda.factor_cep.toFixed(1);
    ctrl.slBatUmb.value = sim.bat_umbral_deg.toFixed(0);
    ctrl.outBatUmb.textContent = sim.bat_umbral_deg.toFixed(0) + "%";
    ctrl.slSolarPct.value = sim.captacion_solar_pct.toFixed(0);
    const pSolNom = Math.round(HARDWARE.panel.p_max_mw * (sim.captacion_solar_pct / 100.0));
    ctrl.outSolarPct.textContent = sim.captacion_solar_pct.toFixed(0) + "% (" + pSolNom + " mW)";
    ctrl.weatherBtns.forEach((b) => b.classList.toggle("active", b.dataset.clima === sim.clima));
    ctrl.sbasBtns.forEach((b) => b.classList.toggle("active", (b.dataset.sbas === "on") === sim.sbas_activo));

    // Controles de tipo de entrada en referencia theta_i(t)
    const ent = sim.entrada;
    ctrl.entradaBtns.forEach((b) => b.classList.toggle("active", b.dataset.entrada === ent.tipo));
    ctrl.sentidoBtns.forEach((b) => b.classList.toggle("active", b.dataset.sentido === ent.sentido));
    ctrl.paneEntEscalon.classList.toggle("hidden", ent.tipo !== "escalon");
    ctrl.paneEntRampa.classList.toggle("hidden", ent.tipo !== "rampa");
    ctrl.paneEntParabola.classList.toggle("hidden", ent.tipo !== "parabola");
    ctrl.slEntEscalon.value = ent.escalon_delta.toFixed(0);
    ctrl.outEntEscalon.textContent = ent.escalon_delta.toFixed(0) + " m";
    ctrl.slEntRampa.value = ent.rampa_vel.toFixed(2);
    ctrl.outEntRampa.textContent = ent.rampa_vel.toFixed(2) + " m/s";
    ctrl.slEntParabola.value = ent.parabola_acel.toFixed(3);
    ctrl.outEntParabola.textContent = ent.parabola_acel.toFixed(3) + " m/s²";
    ctrl.btnEntAplicar.textContent =
      ent.tipo === "escalon" ? "Aplicar escalón" : (ent.tipo === "rampa" ? "Iniciar rampa" : "Iniciar parábola");
    ctrl.btnEntUnitario.classList.toggle("hidden", ent.tipo !== "escalon");
    ctrl.btnEntDetener.classList.toggle("hidden", ent.tipo === "escalon");
  }

  function leerSliders() {
    sim.theta_d_base = parseFloat(ctrl.slTdBase.value);
    sim.pert_amp = parseFloat(ctrl.slPertAmp.value);
    sim.pert_dur = parseFloat(ctrl.slPertDur.value);
    sim.susto_vel = parseFloat(ctrl.slSustoVel.value);
    sim.susto_dur = parseFloat(ctrl.slSustoDur.value);

    sim.X_lim = parseFloat(ctrl.slXlim.value);
    sim.cep = parseFloat(ctrl.slCep.value);
    if (Math.abs(sim.cep - PARAMS.CEP_GPS_SBAS) < 0.05) sim.sbas_activo = true;
    else if (Math.abs(sim.cep - PARAMS.CEP_GPS) < 0.05) sim.sbas_activo = false;
    sim.K_p = parseFloat(ctrl.slKp.value);
    sim.K_d = parseFloat(ctrl.slKd.value);
    sim.K = parseFloat(ctrl.slK.value);
    sim.tau = parseFloat(ctrl.slTau.value);

    sim.arboleda.factor_cep = parseFloat(ctrl.slArbCep.value);
    sim.bat_umbral_deg = parseFloat(ctrl.slBatUmb.value);
    sim.captacion_solar_pct = parseFloat(ctrl.slSolarPct.value);
    sim.solar_mw = sim.potenciaSolar();

    sim.entrada.escalon_delta = parseFloat(ctrl.slEntEscalon.value);
    sim.entrada.rampa_vel = parseFloat(ctrl.slEntRampa.value);
    sim.entrada.parabola_acel = parseFloat(ctrl.slEntParabola.value);

    sim.theta_i = sim.X_lim - PARAMS.BANDA;
    sincronizarControlesDesdeSim();
    refrescarAnalisis();
    actualizarLecturas();
    marcarSucio();
  }

  [
    ctrl.slTdBase, ctrl.slPertAmp, ctrl.slPertDur,
    ctrl.slSustoVel, ctrl.slSustoDur,
    ctrl.slXlim, ctrl.slCep, ctrl.slKp, ctrl.slKd, ctrl.slK, ctrl.slTau,
    ctrl.slArbCep, ctrl.slBatUmb, ctrl.slSolarPct,
    ctrl.slEntEscalon, ctrl.slEntRampa, ctrl.slEntParabola
  ].forEach((input) => input.addEventListener("input", leerSliders));

  // Pestanas del panel analitico
  ctrl.tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      tabActiva = btn.dataset.tab;
      ctrl.tabBtns.forEach((b) => b.classList.toggle("active", b === btn));
      ctrl.tabPanes.forEach((p) => p.classList.toggle("active", p.id === "tab-" + tabActiva));
      if (tabActiva === "umbral") failureMap.render(sim, analisis);
      if (tabActiva === "estabilidad") sPlane.render(estabilidad);
    });
  });

  // Presets del informe TFI
  ctrl.presetBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.preset;
      sim.aplicarPreset(id);
      acumulador = 0;
      ultimoLogLen = -1;
      ctrl.presetBtns.forEach((b) => b.classList.toggle("active", b === btn));
      el.lblPresetInfo.textContent = PRESETS[id].descripcion;
      if (pausado) {
        pausado = false;
        ctrl.btnPausa.textContent = "Pausar";
      }
      // Si es el escenario completo de 460 s, subir sugerencia de velocidad a x5 si estaba en x1? Dejamos control al usuario.
      sincronizarControlesDesdeSim();
      refrescarAnalisis();
      actualizarLecturas();
      marcarSucio();
    });
  });

  // Botones topbar
  ctrl.btnPausa.addEventListener("click", () => {
    pausado = !pausado;
    ctrl.btnPausa.textContent = pausado ? "Reanudar" : "Pausar";
    if (pausado) audio.silenciar();
  });

  ctrl.btnAudio.addEventListener("click", () => {
    const on = audio.toggle();
    ctrl.btnAudio.textContent = on ? "Audio: ON" : "Audio: OFF";
    ctrl.btnAudio.classList.toggle("btn-on", on);
  });

  ctrl.loopBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const abrir = btn.dataset.lazo === "abierto";
      if (sim.lazo_abierto === abrir) return;
      sim.lazo_abierto = abrir;
      sim.registrarEvento("MODO", sim.lazo_abierto ? "Conmutado a Lazo Abierto (f desconectada, u=0)" : "Conmutado a Lazo Cerrado PD");
      actualizarLecturas();
      marcarSucio();
    });
  });

  ctrl.speedBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      velocidad = parseInt(btn.dataset.speed, 10) || 1;
      ctrl.speedBtns.forEach((b) => b.classList.toggle("active", b === btn));
    });
  });

  ctrl.btnReiniciar.addEventListener("click", () => {
    sim.reset();
    acumulador = 0;
    ultimoLogLen = -1;
    refrescarAnalisis();
    actualizarLecturas();
    marcarSucio();
  });

  ctrl.btnRotarCamara.addEventListener("click", () => {
    renderer3D.rotar90();
    marcarSucio();
  });

  ctrl.btnCercaBorde.addEventListener("click", () => {
    sim.ubicar(Math.max(10, sim.X_lim - 10), 0.0);
    sim.v = [0.0, 0.0];
    actualizarLecturas();
    marcarSucio();
  });

  ctrl.btnMoverCerco.addEventListener("click", () => {
    sim.X_lim = Math.max(30, sim.X_lim - 20);
    sim.theta_i = sim.X_lim - PARAMS.BANDA;
    sim.registrarEvento("REFERENCIA", "Límite virtual reducido a X_lím=" + sim.X_lim.toFixed(0) + " m (θ_i=" + sim.theta_i.toFixed(0) + " m)");
    sincronizarControlesDesdeSim();
    refrescarAnalisis();
    actualizarLecturas();
    marcarSucio();
  });

  // Perturbacion y susto
  ctrl.btnPertTrigger.addEventListener("click", () => {
    sim.dispararPerturbacion(sim.pert_dur);
    actualizarLecturas();
    marcarSucio();
  });

  ctrl.btnPertToggle.addEventListener("click", () => {
    sim.pert_fija = !sim.pert_fija;
    sim.registrarEvento("PERTURBACION", sim.pert_fija ? "Perturbación continua ON (+Δθ_d)" : "Perturbación continua OFF");
    actualizarLecturas();
    marcarSucio();
  });

  ctrl.btnPertStop.addEventListener("click", () => {
    sim.detenerPerturbacion();
    actualizarLecturas();
    marcarSucio();
  });

  ctrl.btnSustoTrigger.addEventListener("click", () => {
    sim.dispararSusto(sim.susto_dur, sim.susto_vel);
    actualizarLecturas();
    marcarSucio();
  });

  ctrl.btnSustoStop.addEventListener("click", () => {
    sim.susto_restante = 0;
    actualizarLecturas();
    marcarSucio();
  });

  // Selector de tipo de entrada en referencia theta_i(t) (Escalon, Rampa, Parabola)
  ctrl.entradaBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      sim.setTipoEntrada(btn.dataset.entrada);
      sincronizarControlesDesdeSim();
      actualizarLecturas();
      marcarSucio();
    });
  });

  ctrl.sentidoBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      sim.entrada.sentido = btn.dataset.sentido;
      sincronizarControlesDesdeSim();
      actualizarLecturas();
    });
  });

  ctrl.btnEntAplicar.addEventListener("click", () => {
    sim.aplicarEntrada();
    sincronizarControlesDesdeSim();
    refrescarAnalisis();
    actualizarLecturas();
    marcarSucio();
  });

  ctrl.btnEntUnitario.addEventListener("click", () => {
    const prevDelta = sim.entrada.escalon_delta;
    sim.setTipoEntrada("escalon");
    sim.entrada.escalon_delta = 1.0;
    sim.aplicarEntrada();
    sim.entrada.escalon_delta = prevDelta;
    sincronizarControlesDesdeSim();
    refrescarAnalisis();
    actualizarLecturas();
    marcarSucio();
  });

  ctrl.btnEntDetener.addEventListener("click", () => {
    sim.detenerEntrada();
    sincronizarControlesDesdeSim();
    refrescarAnalisis();
    actualizarLecturas();
    marcarSucio();
  });

  // Entorno (Tab 3)
  ctrl.weatherBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      sim.clima = btn.dataset.clima;
      sim.solar_mw = sim.potenciaSolar();
      ctrl.weatherBtns.forEach((b) => b.classList.toggle("active", b === btn));
      sim.registrarEvento("ENTORNO", "Clima cambiado a " + sim.clima + " (P124: " + sim.solar_mw.toFixed(0) + " mW)");
      actualizarLecturas();
      marcarSucio();
    });
  });

  ctrl.sbasBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const activar = btn.dataset.sbas === "on";
      sim.setSBAS(activar);
      sim.registrarEvento("GNSS", activar ? "NEO-6M SBAS activado (CEP = 2,0 m)" : "NEO-6M SBAS desactivado (CEP = 2,5 m)");
      sincronizarControlesDesdeSim();
      actualizarLecturas();
      marcarSucio();
    });
  });

  ctrl.chkArboleda.addEventListener("change", () => {
    sim.arboleda_activa = ctrl.chkArboleda.checked;
    sim.registrarEvento("ENTORNO", sim.arboleda_activa ? "Arboleda activada (obstrucción GNSS cerca del borde)" : "Arboleda desactivada (campo abierto)");
    actualizarLecturas();
    marcarSucio();
  });

  ctrl.chkManada.addEventListener("change", () => {
    sim.manada_activa = ctrl.chkManada.checked;
    sim.registrarEvento("ENTORNO", sim.manada_activa ? "Efecto manada sin collar activado" : "Efecto manada desactivado");
    actualizarLecturas();
    marcarSucio();
  });

  ctrl.chkDegBat.addEventListener("change", () => {
    sim.degradacion_bat = ctrl.chkDegBat.checked;
    actualizarLecturas();
  });

  ctrl.chkAcelBat.addEventListener("change", () => {
    sim.acelerar_bat_demo = ctrl.chkAcelBat.checked;
    sim.registrarEvento("ENERGIA", sim.acelerar_bat_demo ? "Escala de batería acelerada activada (1 s = 1 h simulada)" : "Escala de batería en tiempo físico real (1×)");
    actualizarLecturas();
  });

  // Exportacion (Tab 4)
  ctrl.btnExpCsv.addEventListener("click", () => Exportador.exportarCSV(sim));
  ctrl.btnExpReporte.addEventListener("click", () => Exportador.exportarReporte6SenalesPNG(sim));
  ctrl.btnExpPotrero.addEventListener("click", () => Exportador.exportarPotreroPNG(canvas3d, sim));
  ctrl.btnExpUmbral.addEventListener("click", () => Exportador.exportarMapaUmbralPNG(sim, analisis));
  ctrl.btnExpSplane.addEventListener("click", () => Exportador.exportarPlanoSPNG(sim, estabilidad));
  ctrl.btnExpLogTxt.addEventListener("click", () => Exportador.exportarLogTXT(sim));
  ctrl.btnExpLogJson.addEventListener("click", () => Exportador.exportarLogJSON(sim));

  // Botones "Probar" en tablas de umbral de falla
  document.addEventListener("click", (ev) => {
    const btnSusto = ev.target.closest("[data-test-susto]");
    if (btnSusto) {
      const v = parseFloat(btnSusto.dataset.testSusto);
      const d = Math.min(15, parseFloat(btnSusto.dataset.testDur));
      sim.susto_vel = v;
      sim.susto_dur = d;
      if (sim.e_real > 3.0) {
        const pen = Math.min(4.5, sim.theta_d_base / Math.max(sim.K * sim.K_p, 1e-4));
        sim.ubicar(sim.X_lim - PARAMS.BANDA + pen, 0.0);
        sim.v = [0.0, 0.0];
      }
      sim.dispararSusto(d, v);
      if (pausado) { pausado = false; ctrl.btnPausa.textContent = "Pausar"; }
      sincronizarControlesDesdeSim();
      refrescarAnalisis();
      actualizarLecturas();
      marcarSucio();
      return;
    }

    const btnPert = ev.target.closest("[data-test-pert]");
    if (btnPert) {
      const da = Math.min(1.3, parseFloat(btnPert.dataset.testPert));
      sim.pert_amp = da;
      sim.pert_dur = 60;
      if (sim.e_real > 3.0) {
        const pen = Math.min(4.5, sim.theta_d_base / Math.max(sim.K * sim.K_p, 1e-4));
        sim.ubicar(sim.X_lim - PARAMS.BANDA + pen, 0.0);
        sim.v = [0.0, 0.0];
      }
      sim.dispararPerturbacion(60);
      if (pausado) { pausado = false; ctrl.btnPausa.textContent = "Pausar"; }
      sincronizarControlesDesdeSim();
      refrescarAnalisis();
      actualizarLecturas();
      marcarSucio();
    }
  });

  window.addEventListener("resize", () => {
    renderer3D.resize();
    if (tabActiva === "umbral") failureMap.render(sim, analisis);
    if (tabActiva === "estabilidad") sPlane.render(estabilidad);
    signalCharts.render(sim, analisis);
    marcarSucio();
  });

  // Inicializacion
  sincronizarControlesDesdeSim();
  refrescarAnalisis();
  actualizarLecturas();

  // Bucle principal 60 FPS con paso fijo DT = 0,05 s
  let framesUI = 0;
  function tick(ahora) {
    const dtReal = Math.min(0.1, (ahora - ultimoFrame) / 1000);
    ultimoFrame = ahora;

    let avanzo = false;
    let xlimAntes = sim.X_lim;
    if (!pausado) {
      acumulador += dtReal * velocidad;
      let pasos = 0;
      const maxPasos = 40;
      while (acumulador >= PARAMS.DT - 1e-9 && pasos < maxPasos) {
        sim.paso();
        acumulador -= PARAMS.DT;
        pasos++;
        avanzo = true;
      }
      // Si el guion o una rampa/parabola cambio X_lim automaticamente, sincronizar slider
      if (sim.X_lim !== xlimAntes) {
        if (sim.entrada.activa) {
          ctrl.slXlim.value = sim.X_lim.toFixed(0);
          ctrl.outXlim.textContent = sim.X_lim.toFixed(1) + " m";
        } else {
          sincronizarControlesDesdeSim();
          refrescarAnalisis();
        }
      }
    }

    audio.actualizar(sim, pausado);

    if (!pausado || necesitaRedibujar) {
      renderer3D.render(sim, pausado ? 0 : dtReal * Math.min(velocidad, 2));
      framesUI++;
      if (avanzo || necesitaRedibujar || framesUI % 3 === 0) {
        signalCharts.render(sim, analisis);
        actualizarLecturas();
      }
      necesitaRedibujar = false;
    }

    requestAnimationFrame(tick);
  }

  // Handle para automatizacion/inspeccion limpia
  global.CercoApp._live = {
    sim,
    renderer3D,
    signalCharts,
    failureMap,
    sPlane,
    refrescarTodo() {
      sincronizarControlesDesdeSim();
      refrescarAnalisis();
      actualizarLecturas();
      renderer3D.render(sim, 0.05);
      signalCharts.render(sim, analisis);
      failureMap.render(sim, analisis);
      sPlane.render(estabilidad);
    },
    setPausado(v) {
      pausado = !!v;
      ctrl.btnPausa.textContent = pausado ? "Reanudar" : "Pausar";
      if (pausado) audio.silenciar();
    },
    activarPreset(id) {
      const btn = ctrl.presetBtns.find((b) => b.dataset.preset === id);
      if (btn) btn.click();
    },
    activarTab(tabId) {
      const btn = ctrl.tabBtns.find((b) => b.dataset.tab === tabId);
      if (btn) btn.click();
    }
  };

  // Soporte opcional de enlace directo (?preset=escenario_tfi&t=334&tab=entorno&view=reporte6)
  (function aplicarParametrosURL() {
    const qs = new URLSearchParams(window.location.search);
    const preset = qs.get("preset");
    const tObjetivo = parseFloat(qs.get("t"));
    const tab = qs.get("tab");
    const view = qs.get("view");
    if (!preset && !isFinite(tObjetivo) && !tab && !view) return;

    if (preset && PRESETS[preset]) {
      global.CercoApp._live.activarPreset(preset);
    }
    if (isFinite(tObjetivo) && tObjetivo > 0) {
      global.CercoApp._live.setPausado(true);
      const maxPasos = Math.min(24000, Math.ceil(tObjetivo / PARAMS.DT) + 10);
      let pasos = 0;
      while (sim.t < tObjetivo - 1e-6 && pasos < maxPasos) {
        sim.paso();
        pasos++;
      }
      global.CercoApp._live.refrescarTodo();
    }
    if (tab) {
      global.CercoApp._live.activarTab(tab);
      global.CercoApp._live.refrescarTodo();
    }
    if (view === "reporte6") {
      const c = Exportador.renderReporte6SenalesCanvas(sim);
      if (c) {
        document.body.innerHTML = "";
        document.body.style.margin = "0";
        document.body.style.background = "#FFFFFF";
        c.style.display = "block";
        c.style.width = c.width + "px";
        c.style.height = c.height + "px";
        document.body.appendChild(c);
      }
    }
  })();

  requestAnimationFrame(tick);
})(window);
