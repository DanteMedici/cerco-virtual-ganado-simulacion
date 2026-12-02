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
    indicadorFalla: document.getElementById("indicador-falla"),
    lblFallaTitulo: document.getElementById("lbl-falla-titulo"),
    lblFallaDetalle: document.getElementById("lbl-falla-detalle"),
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
    badgeEss: document.getElementById("badge-ess"),
    evalSustoCard: document.getElementById("eval-susto-card"),
    evalSustoTag: document.getElementById("eval-susto-tag"),
    evalSustoDesc: document.getElementById("eval-susto-desc"),
    evalPertCard: document.getElementById("eval-pert-card"),
    evalPertTag: document.getElementById("eval-pert-tag"),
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
    slArbCep: document.getElementById("sl-arb-cep"),
    outArbCep: document.getElementById("out-arb-cep"),
    slBatUmb: document.getElementById("sl-bat-umb"),
    outBatUmb: document.getElementById("out-bat-umb"),
    slSolarMw: document.getElementById("sl-solar-mw"),
    outSolarMw: document.getElementById("out-solar-mw"),
    slConsMw: document.getElementById("sl-cons-mw"),
    outConsMw: document.getElementById("out-cons-mw"),

    btnExpCsv: document.getElementById("btn-exp-csv"),
    btnExpReporte: document.getElementById("btn-exp-reporte"),
    btnExpPotrero: document.getElementById("btn-exp-potrero"),
    btnExpUmbral: document.getElementById("btn-exp-umbral"),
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

    // --- Tab 1: Umbral de falla
    const es = analisis.evalSusto;
    const us = analisis.umbralSustoActual;
    el.evalSustoCard.dataset.falla = es.falla ? "si" : "no";
    el.evalSustoTag.textContent = es.escape ? "FALLA · ESCAPE" : (es.falla ? "DISPARA FALLA" : "Contiene");
    const critTxt = us.crit_dur !== null ? us.crit_dur.toFixed(2) + " s" : "> 40 s";
    if (es.falla) {
      el.evalSustoDesc.textContent =
        sim.susto_vel.toFixed(2) + " m/s × " + sim.susto_dur.toFixed(1) + " s cruza X_lím en t=" +
        es.t_cruce.toFixed(2) + " s (pico +" + es.excursion_max.toFixed(2) + " m). Umbral crítico: " + critTxt + ".";
    } else {
      el.evalSustoDesc.textContent =
        sim.susto_vel.toFixed(2) + " m/s × " + sim.susto_dur.toFixed(1) + " s contiene (e_mín=" +
        es.e_min.toFixed(2) + " m). Falla desde " + critTxt + ".";
    }

    const ep = analisis.evalPert;
    const up = analisis.umbralPertActual;
    const tdTot = sim.theta_d_base + sim.pert_amp;
    el.evalPertCard.dataset.falla = ep.falla ? "si" : "no";
    el.evalPertTag.textContent = ep.escape ? "FALLA · ESCAPE" : (ep.falla ? "DISPARA FALLA" : "Contiene");
    if (ep.falla) {
      el.evalPertDesc.textContent =
        "θ_d = " + tdTot.toFixed(2) + " m/s durante " + sim.pert_dur.toFixed(0) + " s cruza X_lím en t=" +
        ep.t_cruce.toFixed(1) + " s (crítico: " + (up.crit_dur ? up.crit_dur.toFixed(1) + " s" : "—") + ").";
    } else {
      const essTeo = -(tdTot / Math.max(sim.K * sim.K_p, 1e-4));
      el.evalPertDesc.textContent =
        "θ_d = " + tdTot.toFixed(2) + " m/s estabiliza en e_ss ≈ " + essTeo.toFixed(2) +
        " m. Falla si θ_d > " + analisis.theta_d_critica_sostenida.toFixed(2) + " m/s.";
    }

    el.tbodySusto.innerHTML = "";
    for (const row of analisis.tabla_susto) {
      const tr = document.createElement("tr");
      const durStr = row.dur_crit !== null ? row.dur_crit.toFixed(2) + " s" : "No falla";
      const cruceStr = row.t_cruce_sostenido !== null ? row.t_cruce_sostenido.toFixed(2) + " s" : "—";
      tr.innerHTML =
        "<td>" + row.velocidad.toFixed(1) + " m/s</td>" +
        "<td class='" + (row.dur_crit !== null ? "td-fail" : "td-ok") + "'>" + durStr + "</td>" +
        "<td>" + cruceStr + "</td>" +
        "<td><button type='button' class='btn-mini' data-test-susto='" + row.velocidad + "' data-test-dur='" +
        (row.dur_crit !== null ? (row.dur_crit + 0.5).toFixed(1) : "6.0") + "'>Probar</button></td>";
      el.tbodySusto.appendChild(tr);
    }

    el.tbodyPert.innerHTML = "";
    for (const row of analisis.tabla_pert) {
      const tr = document.createElement("tr");
      const essStr = isFinite(row.e_ss_teorico) ? row.e_ss_teorico.toFixed(2) + " m" : "Satura (|u|=1)";
      const fallStr = row.t_cruce !== null ? row.t_cruce.toFixed(1) + " s" + (row.escape ? " (ESC)" : "") : "Contiene";
      tr.innerHTML =
        "<td>" + row.theta_d_total.toFixed(2) + " m/s</td>" +
        "<td>" + essStr + "</td>" +
        "<td class='" + (row.t_cruce !== null ? "td-fail" : "td-ok") + "'>" + fallStr + "</td>" +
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
    el.stZetaPd.textContent = pd.zeta.toFixed(3) + (pd.subamortiguado ? " (osc.)" : " (sobream.)");
    el.stMpP.textContent = ps.mp.toFixed(2) + " %";
    el.stMpPd.textContent = pd.mp.toFixed(2) + " %";
    el.stTsP.textContent = isFinite(ps.ts_aprox) ? ps.ts_aprox.toFixed(1) + " s" : "∞";
    el.stTsPd.textContent = isFinite(pd.ts_aprox) ? pd.ts_aprox.toFixed(1) + " s" : "∞";

    el.boxRetardo.classList.toggle("alerta", estabilidad.alertaRetardo);
    el.lblKpCrit.textContent =
      "T=1 s: K_p,crít ≈ " + estabilidad.kpCrit1s.toFixed(2) + " m⁻¹ (margen " + estabilidad.margen1s.toFixed(1) + "×) · " +
      "T=0,25 s: K_p,crít ≈ " + estabilidad.kpCrit025s.toFixed(2) + " m⁻¹" +
      (estabilidad.alertaRetardo ? " ⚠ Cerca del umbral de retardo (conducta todo-o-nada)" : "");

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
    el.valDborde.textContent = signed(sim.d_borde, 1);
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
      (sim.manada_activa ? " · Manada ON" : "") +
      " · CEP_ef=" + sim.cep_efectivo.toFixed(1) + " m · Bat " + sim.bateria_pct.toFixed(0) + "%";

    el.lblEstimulo.textContent =
      "Estado: " + sim.estado + " · Buzzer " + Math.round(sim.f_tono) + " Hz" +
      (sim.susto_restante > 0 ? " · SUSTO " + sim.susto_restante.toFixed(1) + " s" : "");

    // Progreso de guion TFI si esta activo
    if (sim.guion) {
      const prox = sim.guion.pendientes[0];
      el.lblPresetInfo.textContent = prox
        ? "Guión Fig. 6 activo · Próximo evento en t=" + prox.t.toFixed(0) + " s: " + prox.etiqueta
        : "Guión Fig. 6 completado (t=" + sim.t.toFixed(0) + " s) · Ya podés exportar el Reporte PNG / CSV.";
    }

    // Pill de franja
    el.pillFranja.dataset.franja = sim.franja;
    if (sim.franja === "falla") {
      el.lblFranja.textContent = sim.escape ? "ESCAPE · Pérdida de contención" : "FALLA · Límite superado (e ≤ −5 m)";
    } else if (sim.franja === "pulso") {
      el.lblFranja.textContent = "Zona de pulso (e ≤ −5 m)";
    } else if (sim.franja === "banda") {
      el.lblFranja.textContent = "Banda de advertencia (−5 < e < 0 m)";
    } else {
      el.lblFranja.textContent = sim.lazo_abierto ? "Lazo abierto (sin control)" : "Zona segura (e ≥ 0 m)";
    }

    // Indicador de falla (solo ESCAPE o cruce en lazo abierto) vs zona de pulso (e <= -5 m)
    if (sim.falla_activa || sim.escape) {
      el.indicadorFalla.dataset.estado = "falla";
      el.lblFallaTitulo.textContent = sim.escape ? "FALLA CRÍTICA: ESCAPE" : "FALLA: LAZO ABIERTO";
      el.lblFallaDetalle.textContent =
        "Excursión +" + sim.excursion_max.toFixed(2) + " m · t_fuera " + sim.tiempo_fuera.toFixed(1) +
        " s · Pulsos " + sim.pulsos + "/3";
      el.bannerFalla.classList.remove("hidden");
      el.bannerFallaMsg.textContent =
        sim.falla_motivo + " | θ_o=" + sim.theta_o.toFixed(2) + " m (X_lím=" + sim.X_lim.toFixed(0) +
        " m) · fuera hace " + sim.tiempo_fuera.toFixed(1) + " s.";
    } else if (sim.franja === "pulso" || sim.e <= -PARAMS.BANDA || sim.pulsos > 0) {
      el.indicadorFalla.dataset.estado = "alerta";
      el.lblFallaTitulo.textContent = "Zona de pulso (e ≤ −5 m)";
      el.lblFallaDetalle.textContent =
        "Pulsos: " + sim.pulsos + "/3 · e=" + sim.e.toFixed(2) + " m · Fallas: " + sim.total_fallas;
      el.bannerFalla.classList.add("hidden");
    } else {
      el.indicadorFalla.dataset.estado = "ok";
      el.lblFallaTitulo.textContent = "Contención OK";
      el.lblFallaDetalle.textContent =
        "Pulsos: " + sim.pulsos + "/3 · Fallas: " + sim.total_fallas +
        (sim.excursion_pico_hist > 0 ? " (máx +" + sim.excursion_pico_hist.toFixed(1) + " m)" : "");
      el.bannerFalla.classList.add("hidden");
    }

    // Estados de perturbacion y susto
    if (sim.pert_fija) {
      el.statusPert.textContent = "ACTIVA FIJA: θ_d = " + (sim.theta_d_base + sim.pert_amp).toFixed(2) + " m/s";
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
        "Listo: " + sim.susto_vel.toFixed(2) + " m/s × " + sim.susto_dur.toFixed(1) + " s (ignora collar en pánico)";
    }

    ctrl.btnPertToggle.textContent = sim.pert_fija ? "Fija: ON" : "Fija: OFF";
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
      : "θ<sub>i</sub> → e → PD (u) → θ<sub>o</sub> <strong>↩ f (GNSS activo · T=" + sim.T.toFixed(2) + " s)</strong>";
    el.kpiF.classList.toggle("kpi-off", sim.lazo_abierto);
    el.kpiU.classList.toggle("kpi-off", sim.lazo_abierto);
    el.lblKpiFName.textContent = sim.lazo_abierto ? "f (desconectada)" : "f (realim. GNSS)";
    el.lblKpiUName.textContent = sim.lazo_abierto ? "u (off · abierto)" : "u (control PD)";

    // Energia e IoT (Tab 3)
    el.lblBatPct.textContent = sim.bateria_pct.toFixed(1) + "%";
    el.barBat.style.width = sim.bateria_pct.toFixed(1) + "%";
    el.barBat.style.background = sim.bateria_pct < sim.bat_umbral_deg ? "#C9362B" : (sim.bateria_pct < 55 ? "#D98218" : "#2F7D4A");
    const bal = sim.solar_mw - sim.consumo_mw;
    el.lblBatMeta.textContent =
      "Solar: +" + sim.solar_mw.toFixed(0) + " mW · Consumo: " + sim.consumo_mw.toFixed(0) +
      " mW · Balance: " + (bal >= 0 ? "+" : "") + bal.toFixed(0) + " mW (umbral deg.: " + sim.bat_umbral_deg.toFixed(0) + "%)";

    el.lblIotOt.textContent =
      (sim.lazo_abierto ? "Lazo abierto (u=0)" : "Tiempo real · T=" + sim.T.toFixed(2) + " s (por zona e<0/e≥0) · PD + α-β") +
      " · CEP_ef=" + sim.cep_efectivo.toFixed(1) + " m";
    const faltaSync = Math.max(0, sim.iot.t_prox_sync - sim.t);
    el.lblIotIt.textContent =
      "Diferido (8,1–9,4 min) · Próx. sync: " + faltaSync.toFixed(0) + " s · Buffer: " + sim.iot.paquetes_buffer +
      " paq. · Enviados: " + sim.iot.paquetes_enviados +
      (sim.iot.ultima_alerta_push !== null ? " · Push ESCAPE t=" + sim.iot.ultima_alerta_push.toFixed(0) + "s" : "");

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
    ctrl.slArbCep.value = sim.arboleda.factor_cep.toFixed(1);
    ctrl.outArbCep.textContent = "×" + sim.arboleda.factor_cep.toFixed(1);
    ctrl.slBatUmb.value = sim.bat_umbral_deg.toFixed(0);
    ctrl.outBatUmb.textContent = sim.bat_umbral_deg.toFixed(0) + "%";
    ctrl.slSolarMw.value = sim.solar_max_mw.toFixed(0);
    ctrl.outSolarMw.textContent = sim.solar_max_mw.toFixed(0) + " mW";
    ctrl.slConsMw.value = sim.consumo_gnss4_mw.toFixed(0);
    ctrl.outConsMw.textContent = sim.consumo_gnss4_mw.toFixed(0) + " mW";
    ctrl.weatherBtns.forEach((b) => b.classList.toggle("active", b.dataset.clima === sim.clima));
  }

  function leerSliders() {
    sim.theta_d_base = parseFloat(ctrl.slTdBase.value);
    sim.pert_amp = parseFloat(ctrl.slPertAmp.value);
    sim.pert_dur = parseFloat(ctrl.slPertDur.value);
    sim.susto_vel = parseFloat(ctrl.slSustoVel.value);
    sim.susto_dur = parseFloat(ctrl.slSustoDur.value);

    sim.X_lim = parseFloat(ctrl.slXlim.value);
    sim.cep = parseFloat(ctrl.slCep.value);
    sim.K_p = parseFloat(ctrl.slKp.value);
    sim.K_d = parseFloat(ctrl.slKd.value);
    sim.K = parseFloat(ctrl.slK.value);
    sim.tau = parseFloat(ctrl.slTau.value);

    sim.arboleda.factor_cep = parseFloat(ctrl.slArbCep.value);
    sim.bat_umbral_deg = parseFloat(ctrl.slBatUmb.value);
    sim.solar_max_mw = parseFloat(ctrl.slSolarMw.value);
    sim.consumo_gnss4_mw = parseFloat(ctrl.slConsMw.value);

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
    ctrl.slArbCep, ctrl.slBatUmb, ctrl.slSolarMw, ctrl.slConsMw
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
    sim.registrarEvento("PERTURBACION", sim.pert_fija ? "Perturbación fija ON (+Δθ_d)" : "Perturbación fija OFF");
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

  // Entorno (Tab 3)
  ctrl.weatherBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      sim.clima = btn.dataset.clima;
      ctrl.weatherBtns.forEach((b) => b.classList.toggle("active", b === btn));
      sim.registrarEvento("ENTORNO", "Clima cambiado a " + sim.clima);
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

  // Exportacion (Tab 4)
  ctrl.btnExpCsv.addEventListener("click", () => Exportador.exportarCSV(sim));
  ctrl.btnExpReporte.addEventListener("click", () => Exportador.exportarReporte6SenalesPNG(sim));
  ctrl.btnExpPotrero.addEventListener("click", () => Exportador.exportarPotreroPNG(canvas3d, sim));
  ctrl.btnExpUmbral.addEventListener("click", () => {
    failureMap.render(sim, analisis);
    Exportador.exportarMapaUmbralPNG(canvasUmbral);
  });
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
      // Si el guion cambio X_lim automaticamente (t=380 s), sincronizar slider
      if (sim.X_lim !== xlimAntes) {
        sincronizarControlesDesdeSim();
        refrescarAnalisis();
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
    }
  };

  requestAnimationFrame(tick);
})(window);
