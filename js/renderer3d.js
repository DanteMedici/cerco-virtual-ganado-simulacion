/**
 * RENDERIZADOR DE DIORAMA ISOMETRICO 3D EN PIXEL-ART
 * Proyeccion isometrica 2:1 sobre grilla entera de pixeles (escalado nitido sin suavizado)
 * con bloque de terreno recortado, baldosas por zona, bovino pixel-art articulado en 4 direcciones,
 * collar solar con LED, cortina virtual ordenada por profundidad, arboleda 3D y clima pixelado.
 */
(function (global) {
  "use strict";

  const { PARAMS } = global.CercoApp;

  const TREE_OFFSETS = [
    { dx: -10, dy: 10, scale: 1.0 },
    { dx: 8, dy: 11, scale: 1.1 },
    { dx: -12, dy: -6, scale: 0.92 },
    { dx: 2, dy: -2, scale: 1.15 },
    { dx: 11, dy: -10, scale: 0.95 }
  ];

  // Hash determinista para detalles fijos de cesped/flores sin parpadeo
  function tileHash(ix, iy) {
    let h = Math.imul(ix + 31, 374761393) ^ Math.imul(iy + 17, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  class PaddockRenderer3D {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");

      // Buffer offscreen de baja resolucion para look pixel-art autentico y nitido
      this.buf = document.createElement("canvas");
      this.bctx = this.buf.getContext("2d");

      this.dpr = 1;
      this.width = 640;
      this.height = 440;
      this.pixelScale = 2; // 1 pixel virtual = 2x2 px CSS
      this.vw = 320;
      this.vh = 220;

      this.rotIndex = 0;   // 0, 1, 2, 3 (pasos de 90 deg)
      this.animTime = 0;
      this.gaitPhase = 0;

      // Gotas y salpicaduras deterministas para modo lluvia
      this.rainDrops = [];
      for (let i = 0; i < 72; i++) {
        this.rainDrops.push({
          x: ((i * 73 + 11) % 100) / 100,
          y: ((i * 37 + 7) % 100) / 100,
          len: 5 + (i % 4),
          spd: 0.8 + (i % 4) * 0.16
        });
      }
      this.splashes = [];
      for (let i = 0; i < 22; i++) {
        const sx = -125 + ((i * 53) % 250);
        const sy = -125 + ((i * 89) % 250);
        this.splashes.push({ x: sx, y: sy, offset: (i * 0.37) % 1.0 });
      }

      this.resize();
    }

    rotar90() {
      this.rotIndex = (this.rotIndex + 1) % 4;
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      const w = Math.max(300, Math.floor(rect.width || 640));
      const h = Math.max(260, Math.floor(rect.height || 440));
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (this.canvas.width !== Math.floor(w * this.dpr) || this.canvas.height !== Math.floor(h * this.dpr)) {
        this.canvas.width = Math.floor(w * this.dpr);
        this.canvas.height = Math.floor(h * this.dpr);
      }
      this.width = w;
      this.height = h;

      // Resolucion virtual pixel-art (~320-380 px de ancho)
      this.pixelScale = w >= 720 ? 2 : (w >= 460 ? 2 : 1.5);
      const vw = Math.max(220, Math.floor(w / this.pixelScale));
      const vh = Math.max(160, Math.floor(h / this.pixelScale));
      if (this.buf.width !== vw || this.buf.height !== vh) {
        this.buf.width = vw;
        this.buf.height = vh;
      }
      this.vw = vw;
      this.vh = vh;
    }

    // Rota coordenadas del mundo (wx: Este, wy: Norte) segun camara 0..3
    rotWorld(wx, wy) {
      // Base: rx = wx (Este hacia abajo-derecha), ry = -wy (Norte hacia arriba-derecha)
      if (this.rotIndex === 0) return [wx, -wy];
      if (this.rotIndex === 1) return [wy, wx];
      if (this.rotIndex === 2) return [-wx, wy];
      return [-wy, -wx];
    }

    // Proyeccion isometrica 2:1 exacta sobre pixeles virtuales
    iso(wx, wy, wz) {
      const z = wz || 0;
      const [rx, ry] = this.rotWorld(wx, wy);
      const halfLot = PARAMS.MEDIA + 40; // 140 m
      // Escala para que el rombo completo (280x280 m) entre con margen limpio y altura 3D
      const u = Math.min((this.vw * 0.405) / halfLot, (this.vh * 0.66) / halfLot);
      const cx = Math.floor(this.vw * 0.50);
      const cy = Math.floor(this.vh * 0.505);

      const x = cx + (rx - ry) * u;
      const y = cy + (rx + ry) * (u * 0.5) - z * (u * 0.92);
      return {
        x: Math.round(x),
        y: Math.round(y),
        fx: x,
        fy: y,
        u,
        depth: rx + ry
      };
    }

    // Proyecta a coordenadas CSS del canvas principal (para textos HiDPI)
    isoScreen(wx, wy, wz) {
      const p = this.iso(wx, wy, wz);
      return {
        x: (p.fx / this.vw) * this.width,
        y: (p.fy / this.vh) * this.height
      };
    }

    px(x, y, w, h, color) {
      this.bctx.fillStyle = color;
      this.bctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    }

    polyIso(pts, fill, stroke, lineWidth) {
      const c = this.bctx;
      c.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const p = this.iso(pts[i][0], pts[i][1], pts[i][2] || 0);
        if (i === 0) c.moveTo(p.x + 0.5, p.y + 0.5);
        else c.lineTo(p.x + 0.5, p.y + 0.5);
      }
      c.closePath();
      if (fill) {
        c.fillStyle = fill;
        c.fill();
      }
      if (stroke) {
        c.strokeStyle = stroke;
        c.lineWidth = lineWidth || 1;
        c.stroke();
      }
    }

    // Dibuja el bloque flotante de terreno con cantos de tierra pixelados
    drawTerrainDiorama(sim) {
      const c = this.bctx;
      const M = PARAMS.MEDIA + 40; // 140 m
      const L = sim.X_lim;
      const Ti = Math.max(0, L - PARAMS.BANDA);
      const rain = sim.clima === "lluvia";
      const cloud = sim.clima === "nublado";

      // Sombra flotante debajo del diorama
      const pN = this.iso(-M, M, -20);
      const pE = this.iso(M, M, -20);
      const pS = this.iso(M, -M, -20);
      const pW = this.iso(-M, -M, -20);
      c.fillStyle = "rgba(35, 48, 42, 0.14)";
      c.beginPath();
      c.moveTo(pN.x, pN.y + 6);
      c.lineTo(pE.x, pE.y + 6);
      c.lineTo(pS.x, pS.y + 6);
      c.lineTo(pW.x, pW.y + 6);
      c.closePath();
      c.fill();

      // Caras laterales visibles (en espacio rotado: ry = +M es frente-izq, rx = +M es frente-der)
      const invRot = (rx, ry) => {
        if (this.rotIndex === 0) return [rx, -ry];
        if (this.rotIndex === 1) return [ry, rx];
        if (this.rotIndex === 2) return [-rx, ry];
        return [-ry, -rx];
      };
      const slabH = 18;
      const lipH = 4;
      const rockH = 6;

      // Cara frente-izquierda (iluminada media)
      const a0 = invRot(-M, M);
      const a1 = invRot(M, M);
      this.polyIso([[a0[0], a0[1], 0], [a1[0], a1[1], 0], [a1[0], a1[1], -slabH], [a0[0], a0[1], -slabH]], "#966E4B");
      this.polyIso([[a0[0], a0[1], -slabH + rockH], [a1[0], a1[1], -slabH + rockH], [a1[0], a1[1], -slabH], [a0[0], a0[1], -slabH]], "#6C5B4D");
      this.polyIso([[a0[0], a0[1], 0], [a1[0], a1[1], 0], [a1[0], a1[1], -lipH], [a0[0], a0[1], -lipH]], rain ? "#527C47" : "#6A9E52");

      // Cara frente-derecha (sombreada)
      const b0 = invRot(M, M);
      const b1 = invRot(M, -M);
      this.polyIso([[b0[0], b0[1], 0], [b1[0], b1[1], 0], [b1[0], b1[1], -slabH], [b0[0], b0[1], -slabH]], "#775337");
      this.polyIso([[b0[0], b0[1], -slabH + rockH], [b1[0], b1[1], -slabH + rockH], [b1[0], b1[1], -slabH], [b0[0], b0[1], -slabH]], "#52443A");
      this.polyIso([[b0[0], b0[1], 0], [b1[0], b1[1], 0], [b1[0], b1[1], -lipH], [b0[0], b0[1], -lipH]], rain ? "#3D6235" : "#4E7F3B");

      // Pixel speckles de tierra en ambos cantos para textura pixel-art
      for (let i = 1; i < 14; i++) {
        const f = -M + (2 * M * i) / 14;
        const wL = invRot(f, M);
        const pl = this.iso(wL[0], wL[1], -lipH - 3 - ((i * 5) % 6));
        this.px(pl.x, pl.y, 2, 1, i % 2 === 0 ? "#AE845E" : "#7C583B");
        const wR = invRot(M, f);
        const pr = this.iso(wR[0], wR[1], -lipH - 3 - ((i * 7) % 6));
        this.px(pr.x, pr.y, 2, 1, i % 2 === 0 ? "#8C6545" : "#61412A");
      }

      // 14 x 14 baldosas isometricas pixeladas del terreno exterior
      const step = 20;
      const extA = rain ? "#8FA17C" : (cloud ? "#A1B28B" : "#B4C696");
      const extB = rain ? "#869874" : (cloud ? "#98AA83" : "#AAC08D");
      for (let gx = -M; gx < M; gx += step) {
        for (let gy = -M; gy < M; gy += step) {
          const ix = Math.round((gx + M) / step);
          const iy = Math.round((gy + M) / step);
          const col = (ix + iy) % 2 === 0 ? extA : extB;
          this.polyIso([[gx, gy, 0], [gx + step, gy, 0], [gx + step, gy + step, 0], [gx, gy + step, 0]], col);
        }
      }

      // Banda de advertencia (-X_lim..X_lim): capa logica proyectada sobre el suelo
      const openLoop = sim.lazo_abierto;
      const inBand = !openLoop && (sim.e < 0 || sim.e_real < 0);
      const bandBase = openLoop
        ? "rgba(115, 126, 118, 0.24)"
        : (inBand ? (rain ? "#D49B3E" : "#F0B64A") : (rain ? "#C39952" : "#E5BE6C"));
      const bandAlt = openLoop
        ? "rgba(95, 106, 98, 0.22)"
        : (inBand ? (rain ? "#BF872E" : "#DDA035") : (rain ? "#B38A44" : "#D6AE5A"));
      this.polyIso([[-L, -L, 0], [L, -L, 0], [L, L, 0], [-L, L, 0]], bandBase);

      // Damero sutil dentro de la banda logica de advertencia
      c.save();
      c.beginPath();
      const blPts = [this.iso(-L, -L, 0), this.iso(L, -L, 0), this.iso(L, L, 0), this.iso(-L, L, 0)];
      c.moveTo(blPts[0].x, blPts[0].y);
      for (let i = 1; i < 4; i++) c.lineTo(blPts[i].x, blPts[i].y);
      c.closePath();
      c.clip();
      for (let gx = -M; gx < M; gx += 10) {
        for (let gy = -M; gy < M; gy += 10) {
          if (Math.abs(gx + 5) < Ti && Math.abs(gy + 5) < Ti) continue;
          if ((Math.round(gx / 10) + Math.round(gy / 10)) % 2 === 0) {
            this.polyIso([[gx, gy, 0], [gx + 10, gy, 0], [gx + 10, gy + 10, 0], [gx, gy + 10, 0]], bandAlt);
          }
        }
      }
      c.restore();

      // Zona segura interior (-Ti..+Ti) con damero verde cesped recortado exacto
      const safeA = rain ? "#689F5B" : (cloud ? "#78B266" : "#87C76E");
      const safeB = rain ? "#5E9452" : (cloud ? "#6FA85E" : "#7DBE65");
      c.save();
      c.beginPath();
      const sPts = [this.iso(-Ti, -Ti, 0), this.iso(Ti, -Ti, 0), this.iso(Ti, Ti, 0), this.iso(-Ti, Ti, 0)];
      c.moveTo(sPts[0].x, sPts[0].y);
      for (let i = 1; i < 4; i++) c.lineTo(sPts[i].x, sPts[i].y);
      c.closePath();
      c.clip();
      this.polyIso([[-Ti, -Ti, 0], [Ti, -Ti, 0], [Ti, Ti, 0], [-Ti, Ti, 0]], safeA);
      for (let gx = -M; gx < M; gx += step) {
        for (let gy = -M; gy < M; gy += step) {
          const ix = Math.round((gx + M) / step);
          const iy = Math.round((gy + M) / step);
          if ((ix + iy) % 2 === 1) {
            this.polyIso([[gx, gy, 0], [gx + step, gy, 0], [gx + step, gy + step, 0], [gx, gy + step, 0]], safeB);
          }
        }
      }
      c.restore();

      // Linea fina punteada de inicio de banda theta_i sobre el suelo
      c.save();
      c.setLineDash([2, 2]);
      this.polyIso(
        [[-Ti, -Ti, 0], [Ti, -Ti, 0], [Ti, Ti, 0], [-Ti, Ti, 0]],
        null,
        openLoop ? "rgba(105, 116, 110, 0.55)" : "#B87A18",
        1
      );
      c.restore();

      // Brotes de cesped y flores diminutas deterministas sobre las baldosas
      for (let gx = -120; gx <= 120; gx += 20) {
        for (let gy = -120; gy <= 120; gy += 20) {
          const h = tileHash(gx, gy);
          if (h > 0.62) {
            const p = this.iso(gx + (h * 10 - 5), gy + ((h * 17) % 10) - 5, 0);
            const inSafe = Math.abs(gx) < Ti - 4 && Math.abs(gy) < Ti - 4;
            this.px(p.x, p.y - 1, 1, 2, inSafe ? "#5D9949" : "#7F9468");
            this.px(p.x + 1, p.y, 1, 1, inSafe ? "#A4DF88" : "#C4D4A7");
            if (h > 0.90 && inSafe) {
              this.px(p.x, p.y - 2, 1, 1, "#FFF6C2"); // florcita pixel
            }
          }
        }
      }

      // Contorno oscuro nitido del borde superior del bloque
      this.polyIso([[-M, -M, 0], [M, -M, 0], [M, M, 0], [-M, M, 0]], null, "#42523E", 1);
    }

    drawAguadaPixel() {
      const r = 11;
      // Borde de piedra pixelado
      this.polyIso([[-r - 2, -r - 2, 0], [r + 2, -r - 2, 0], [r + 2, r + 2, 0], [-r - 2, r + 2, 0]], "#899188", "#505950", 1);
      // Interior hundido de agua
      this.polyIso([[-r, -r, 0], [r, -r, 0], [r, r, 0], [-r, r, 0]], "#2A7EB3");
      this.polyIso([[-r + 2, -r + 2, 0], [r - 1, -r + 2, 0], [r - 1, r - 1, 0], [-r + 2, r - 1, 0]], "#43A8DC");
      // Brillo pixel animado en 2 cuadros
      const frame = Math.floor(this.animTime * 2.5) % 2;
      const p1 = this.iso(-3 + frame * 2, 2, 0);
      const p2 = this.iso(3 - frame * 2, -3, 0);
      this.px(p1.x, p1.y, 3, 1, "#BEEBFF");
      this.px(p2.x, p2.y, 2, 1, "#E3F7FF");
    }

    drawPasturePixel(sim) {
      const [px, py] = sim.pasto;
      const activa = sim.pertActiva();
      const cx = px - 12;
      const cy = py;
      const r = activa ? 22 : 17;

      this.polyIso(
        [[cx - r, cy - r, 0], [cx + r, cy - r, 0], [cx + r, cy + r, 0], [cx - r, cy + r, 0]],
        activa ? "#409B49" : "#629F58",
        activa ? "#24662D" : "#4A7D43",
        1
      );

      // Penachos de pasto pixelado con balanceo discreto
      const stepAnim = Math.floor(this.animTime * (activa ? 5 : 2)) % 2;
      for (let i = 0; i < 9; i++) {
        const ox = -12 + (i % 3) * 11 + ((i * 3) % 5);
        const oy = -11 + Math.floor(i / 3) * 10;
        const p = this.iso(cx + ox, cy + oy, 0);
        const h = activa ? 5 : 3;
        const sw = stepAnim === 0 ? 0 : 1;
        this.px(p.x, p.y - h, 1, h, "#25662D");
        this.px(p.x + 1 + sw, p.y - h + 1, 1, h - 1, activa ? "#88E576" : "#7EC96D");
        if (activa && i % 2 === 0) {
          this.px(p.x - 1, p.y - h - 1, 1, 1, "#DDFC99");
        }
      }
    }

    drawTreeZoneGround(sim) {
      if (!sim.arboleda_activa) return;
      const arb = sim.arboleda;
      const r = arb.r;
      // Zona de obstruccion GNSS con borde punteado azul
      const c = this.bctx;
      c.save();
      c.setLineDash([2, 2]);
      this.polyIso(
        [[arb.x - r, arb.y - r, 0], [arb.x + r, arb.y - r, 0], [arb.x + r, arb.y + r, 0], [arb.x - r, arb.y + r, 0]],
        sim.en_arboleda ? "rgba(30, 111, 168, 0.22)" : "rgba(42, 92, 54, 0.14)",
        sim.en_arboleda ? "#1A6094" : "#31633E",
        1
      );
      c.restore();
    }

    // Arbol 3D isometrico pixel-art (tronco con corteza + copa en bloques redondeados + contorno 1px)
    drawPixelTree(wx, wy, scale, isRain) {
      const p = this.iso(wx, wy, 0);
      const sway = isRain ? (Math.floor(this.animTime * 4 + wx) % 2) : 0;
      const x = p.x;
      const y = p.y;
      const s = scale || 1.0;
      const rw = Math.round(9 * s);

      // Sombra pixelada en el suelo
      this.px(x - rw + 2, y - 1, rw * 2 - 2, 3, "rgba(25, 38, 28, 0.26)");
      this.px(x - rw + 4, y + 2, rw * 2 - 6, 1, "rgba(25, 38, 28, 0.20)");

      // Tronco con contorno y 2 tonos de madera
      const th = Math.round(9 * s);
      this.px(x - 2, y - th, 5, th + 1, "#2A1B11");
      this.px(x - 1, y - th + 1, 2, th - 1, "#8A5B37");
      this.px(x + 1, y - th + 1, 1, th - 1, "#633E24");

      // Copa 3D en 3 niveles pixelados con contorno oscuro 1px
      const cy = y - th;
      const cx = x + sway;

      // Nivel inferior (sombra)
      this.px(cx - rw, cy - 5, rw * 2 + 1, 6, "#1E3A24");
      this.px(cx - rw + 1, cy - 4, rw * 2 - 1, 4, "#2B6637");
      this.px(cx - rw + 1, cy - 4, Math.floor(rw * 1.1), 4, "#3A8046");

      // Nivel medio
      const mw = Math.round(7.5 * s);
      this.px(cx - mw, cy - 10, mw * 2 + 1, 6, "#1E3A24");
      this.px(cx - mw + 1, cy - 9, mw * 2 - 1, 5, "#3A8046");
      this.px(cx - mw + 1, cy - 9, mw, 4, "#50A158");

      // Corona superior iluminada
      const tw = Math.round(4.5 * s);
      this.px(cx - tw, cy - 13, tw * 2 + 1, 4, "#1E3A24");
      this.px(cx - tw + 1, cy - 12, tw * 2 - 1, 3, "#5BB062");
      this.px(cx - tw + 1, cy - 12, tw, 2, "#80D27D");
    }

    drawTrajectoryPixel(sim) {
      const n = sim.tray_x.len;
      if (n < 2) return;
      const step = n > 500 ? 4 : 2;
      const mid = Math.floor(n * 0.55);
      for (let i = 0; i < n; i += step) {
        const p = this.iso(sim.tray_x.at(i), sim.tray_y.at(i), 0);
        this.px(p.x, p.y, 1, 1, i < mid ? "rgba(116, 72, 42, 0.38)" : "#7A4624");
      }
    }

    drawGNSSPixel(sim) {
      const [mx, my] = sim.p_med;
      const [rx, ry] = sim.p;
      const c = this.bctx;
      const openLoop = sim.lazo_abierto;

      if (openLoop) {
        // En lazo abierto la realimentacion f esta desconectada: solo referencia tenue
        const pM = this.iso(mx, my, 0);
        this.px(pM.x - 1, pM.y, 3, 1, "rgba(110, 122, 116, 0.55)");
        this.px(pM.x, pM.y - 1, 1, 3, "rgba(110, 122, 116, 0.55)");
        return;
      }

      // Rombo/circulo CEP pixelado en el suelo
      if (sim.cep_efectivo > 0.2) {
        const rad = sim.cep_efectivo;
        const segs = 16;
        c.save();
        c.beginPath();
        for (let i = 0; i <= segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          const pt = this.iso(mx + Math.cos(a) * rad, my + Math.sin(a) * rad, 0);
          if (i === 0) c.moveTo(pt.x + 0.5, pt.y + 0.5);
          else c.lineTo(pt.x + 0.5, pt.y + 0.5);
        }
        c.closePath();
        c.fillStyle = sim.en_arboleda ? "rgba(30, 111, 168, 0.22)" : "rgba(30, 111, 168, 0.14)";
        c.fill();
        c.setLineDash([2, 2]);
        c.strokeStyle = "#1E6FA8";
        c.lineWidth = 1;
        c.stroke();
        c.restore();
      }

      // Linea punteada entre posicion real y medicion GNSS
      const pR = this.iso(rx, ry, 0);
      const pM = this.iso(mx, my, 0);
      c.save();
      c.setLineDash([2, 2]);
      c.strokeStyle = "rgba(30, 111, 168, 0.75)";
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(pR.x + 0.5, pR.y + 0.5);
      c.lineTo(pM.x + 0.5, pM.y + 0.5);
      c.stroke();
      c.restore();

      // Cruz pixelada GNSS (f)
      this.px(pM.x - 2, pM.y, 5, 1, "#165A8A");
      this.px(pM.x, pM.y - 2, 1, 5, "#165A8A");
      this.px(pM.x, pM.y, 1, 1, "#BCE4FF");
    }

    // Geovalla virtual proyectada a ras del suelo (SIN postes ni vallado fisico)
    drawVirtualGeofence(sim) {
      const c = this.bctx;
      const L = sim.X_lim;
      const isOpen = sim.lazo_abierto;
      const isFalla = sim.falla_activa || sim.escape;
      const isPulso = sim.franja === "pulso";

      const strokeCol = isOpen
        ? "rgba(104, 116, 110, 0.65)"
        : (isFalla ? "#FF2A1A" : (isPulso ? "#E03A2E" : "#C9362B"));

      // Perimetro discontinuo proyectado sobre el suelo (geovalla GPS)
      c.save();
      c.setLineDash(isOpen ? [2, 4] : [4, 3]);
      this.polyIso([[-L, -L, 0], [L, -L, 0], [L, L, 0], [-L, L, 0]], null, strokeCol, isOpen ? 1 : 1.5);
      c.restore();

      // Marcas planas de esquina tipo mapa GPS (a ras del suelo, sin altura vertical)
      const arm = Math.min(12, L * 0.22);
      const corners = [
        [-L, -L, 1, 1],
        [L, -L, -1, 1],
        [L, L, -1, -1],
        [-L, L, 1, -1]
      ];
      c.save();
      c.strokeStyle = isOpen ? "rgba(96, 108, 102, 0.72)" : (isFalla ? "#B71C1C" : "#B82A20");
      c.lineWidth = isOpen ? 1 : 2;
      for (const [cx, cy, dx, dy] of corners) {
        const p0 = this.iso(cx, cy, 0);
        const px1 = this.iso(cx + dx * arm, cy, 0);
        const py1 = this.iso(cx, cy + dy * arm, 0);
        c.beginPath();
        c.moveTo(px1.x + 0.5, px1.y + 0.5);
        c.lineTo(p0.x + 0.5, p0.y + 0.5);
        c.lineTo(py1.x + 0.5, py1.y + 0.5);
        c.stroke();
        // Punto plano en el vertice
        this.px(p0.x - 1, p0.y - 1, 2, 2, isOpen ? "#78857F" : "#C9362B");
      }
      c.restore();
    }

    // Satelite GNSS pixel-art y haz de realimentacion (activo en lazo cerrado, cortado en lazo abierto)
    drawSatelliteLinkPixel(sim) {
      const c = this.bctx;
      const sx = this.vw - 24;
      const sy = 12;
      const openLoop = sim.lazo_abierto;

      // Mini satelite pixel-art (paneles solares + cuerpo)
      const panelCol = openLoop ? "#8A9490" : "#256EB0";
      const bodyCol = openLoop ? "#6E7873" : "#3A474A";
      this.px(sx - 6, sy, 4, 3, panelCol);
      this.px(sx + 4, sy, 4, 3, panelCol);
      this.px(sx - 1, sy - 1, 4, 5, bodyCol);
      this.px(sx, sy, 2, 2, openLoop ? "#B3BCB8" : "#D6EEFF");

      if (openLoop) {
        // Pequena X roja indicando realimentacion desconectada
        this.px(sx - 1, sy + 6, 1, 1, "#C9362B");
        this.px(sx + 1, sy + 6, 1, 1, "#C9362B");
        this.px(sx, sy + 7, 1, 1, "#C9362B");
        this.px(sx - 1, sy + 8, 1, 1, "#C9362B");
        this.px(sx + 1, sy + 8, 1, 1, "#C9362B");
        return;
      }

      // Pulso de enlace GNSS al ritmo real del muestreo T (4 Hz en banda, 1 Hz en zona segura)
      const pMed = this.iso(sim.p_med[0], sim.p_med[1], 4);
      const pulseFreq = sim.T <= 0.3 ? 4.0 : 1.0;
      const ph = (this.animTime * pulseFreq) % 1;
      const alphaBeam = ph < 0.35 ? 0.45 : 0.16;

      c.save();
      c.setLineDash([2, 3]);
      c.strokeStyle = "rgba(30, 111, 168, " + alphaBeam.toFixed(2) + ")";
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(sx + 1, sy + 4);
      c.lineTo(pMed.x, pMed.y);
      c.stroke();
      c.restore();

      // Paquete/pulso luminoso descendiendo por el haz hacia el collar
      const bx = Math.round(sx + 1 + (pMed.x - (sx + 1)) * ph);
      const by = Math.round(sy + 4 + (pMed.y - (sy + 4)) * ph);
      this.px(bx - 1, by - 1, 2, 2, "#4EB4F5");
    }

    // =========================================================================
    // BOVINO PIXEL-ART 3D DEFINIDO (contorno 1px, 3 tonos, 4 patas, collar LED)
    // =========================================================================
    drawPixelBovine(opts) {
      const { x, y, vx, vy, hasCollar, collarLed, alertLevel, phase, sim } = opts;
      const p = this.iso(x, y, 0);
      const speed = Math.hypot(vx, vy);

      // Ondas acusticas isometricas pixeladas si hay buzzer activo
      if (hasCollar && sim && sim.u < -0.01 && !sim.escape && !sim.lazo_abierto) {
        const inten = Math.abs(sim.u);
        const freqAnim = 1.7 + 3.0 * inten;
        const c = this.bctx;
        for (let k = 0; k < 2; k++) {
          const ph = (this.animTime * freqAnim + k * 0.5) % 1;
          const r = 6 + ph * (12 + 10 * inten);
          const al = (1 - ph) * 0.85;
          c.strokeStyle = sim.e <= -PARAMS.BANDA
            ? "rgba(218, 48, 38, " + al.toFixed(2) + ")"
            : "rgba(225, 138, 18, " + al.toFixed(2) + ")";
          c.lineWidth = 1;
          this.polyIso([[x - r, y, 0], [x, y - r, 0], [x + r, y, 0], [x, y + r, 0]], null, c.strokeStyle, 1);
        }
      }

      // Orientacion en pantalla segun direccion proyectada de movimiento
      let facing = 1; // +1 mirando a derecha, -1 a izquierda
      let away = false;
      if (speed > 0.015) {
        const pAhead = this.iso(x + vx * 8, y + vy * 8, 0);
        if (pAhead.fx !== p.fx) facing = pAhead.fx >= p.fx ? 1 : -1;
        away = pAhead.fy < p.fy - 0.5;
      }

      const cx = p.x;
      const cy = p.y;

      // Sombra pixelada en el suelo
      this.px(cx - 7, cy - 1, 15, 3, "rgba(24, 34, 26, 0.28)");
      this.px(cx - 5, cy + 2, 11, 1, "rgba(24, 34, 26, 0.20)");

      // Ciclo discreto de 4 cuadros para las patas
      const walking = speed > 0.04;
      const stepFrame = walking ? (Math.floor(phase) % 4) : 0;
      const legA = stepFrame === 1 ? -1 : (stepFrame === 3 ? 1 : 0);
      const legB = -legA;
      const bob = (walking && (stepFrame === 1 || stepFrame === 3)) ? 1 : 0;

      // Helper para dibujar pixeles espejados segun facing (+1 o -1)
      const b = (dx, dy, w, h, col) => {
        const rx = facing === 1 ? (cx + dx) : (cx - dx - w);
        this.px(rx, cy + dy, w, h, col);
      };

      // Paleta: vaca principal Holstein bien contrastada vs manada Hereford
      const pal = hasCollar
        ? { out: "#221814", hi: "#FFFFFF", mid: "#F1ECE3", sh: "#CEC4B6", spot: "#37261E", spotHi: "#4E382D", snout: "#E6ADA0" }
        : { out: "#2A1C15", hi: "#C98552", mid: "#A86639", sh: "#7E4826", spot: "#F2E6D8", spotHi: "#FFFFFF", snout: "#D9A490" };

      const by = -11 - bob; // altura base del lomo

      // 1. Patas lejanas (oscuras)
      b(-5 + legB, -4, 2, 5, pal.out);
      b(-5 + legB, -3, 1, 3, pal.sh);
      b(3 + legA, -4, 2, 5, pal.out);
      b(3 + legA, -3, 1, 3, pal.sh);

      // 2. Cola pixelada animada
      const wag = Math.floor(this.animTime * (alertLevel > 0 ? 10 : 2.5)) % 2;
      b(-9, by + 2, 2, 1, pal.out);
      b(-10, by + 3, 1, 3, pal.out);
      b(-10 - wag, by + 5, 2, 2, pal.spot);

      // 3. Torso 3D isometrico con contorno 1px y sombreado de 3 tonos
      b(-8, by, 14, 8, pal.out);            // contorno
      b(-7, by + 1, 12, 6, pal.mid);        // cuerpo base
      b(-7, by + 1, 12, 2, pal.hi);         // lomo iluminado (cara superior)
      b(-7, by + 6, 12, 1, pal.sh);         // vientre en sombra

      // Manchas bien definidas sobre el cuerpo
      b(-6, by + 1, 4, 4, pal.spot);
      b(-5, by + 1, 3, 1, pal.spotHi);
      b(0, by + 3, 3, 3, pal.spot);
      if (hasCollar) b(-1, by + 6, 3, 1, "#E7C2B6"); // ubre sutil

      // 4. Patas cercanas con pezuñas negras definidas
      b(-6 + legA, -4, 2, 5, pal.out);
      b(-6 + legA, -4, 1, 4, pal.mid);
      b(-6 + legA, 0, 2, 1, "#221814"); // pezuña
      b(2 + legB, -4, 2, 5, pal.out);
      b(2 + legB, -4, 1, 4, pal.mid);
      b(2 + legB, 0, 2, 1, "#221814"); // pezuña

      // 5. Cuello, collar inteligente y cabeza (agachada pastando vs levantada alerta)
      const grazing = hasCollar && alertLevel === 0 && speed < 0.24 && !away;
      const nibble = grazing ? (Math.floor(this.animTime * 3) % 2) : 0;
      const hy = grazing ? (by + 4 + nibble) : (away ? by - 3 : by - 2);
      const hx = grazing ? 6 : 5;

      // Cuello conectando torso y cabeza
      b(4, by + 1, 3, 5, pal.out);
      b(4, by + 2, 2, 3, pal.spot);

      // Collar electronico pixel-art (banda oscura + panel solar azul + LED brillante)
      if (hasCollar) {
        b(4, by + 1, 2, 6, "#1E2426");
        b(4, by + 1, 2, 2, "#2A7CC4");       // mini panel solar
        b(4, by + 1, 1, 1, "#7CC7FF");       // reflejo solar
        b(5, by + 5, 2, 2, collarLed);       // LED de estado
      }

      // Cabeza pixelada 3D
      b(hx, hy, 6, 6, pal.out);              // contorno cabeza
      b(hx + 1, hy + 1, 4, 4, pal.spot);     // frente / mejilla
      b(hx + 1, hy + 1, 3, 1, pal.spotHi);   // brillo superior cabeza
      // Cuernos crema + oreja
      b(hx, hy - 1, 1, 2, "#EAE0C8");
      b(hx + 3, hy - 1, 1, 2, "#EAE0C8");
      b(hx - 1, hy + 1, 1, 2, pal.out);
      // Hocico rosado + ojo (si no esta completamente de espaldas)
      if (!away) {
        b(hx + 3, hy + 3, 3, 2, pal.snout);
        b(hx + 5, hy + 3, 1, 1, "#B07668");  // fosa nasal
        b(hx + 3, hy + 2, 1, 1, "#FFFFFF");  // ojo
      }

      // 6. Rayo pixelado en pulso electrico
      if (hasCollar && sim && sim.pulso_activo > 0) {
        const pf = Math.floor(this.animTime * 12) % 2;
        const lx = cx + (facing === 1 ? 4 : -6);
        const ly = by - 9 + cy;
        this.px(lx + 1, ly, 2, 2, "#FFF04D");
        this.px(lx, ly + 2, 3, 2, "#FF6D00");
        this.px(lx + 1, ly + 4, 2, 3, "#FF2A1A");
        if (pf === 0) {
          this.px(lx - 2, ly + 2, 1, 1, "#FFF04D");
          this.px(lx + 4, ly + 1, 1, 1, "#FFF04D");
        }
      }

      // 7. Globo pixelado "!" durante susto o escape
      if (hasCollar && sim && (sim.susto_restante > 0 || sim.escape)) {
        const bx = cx - 3;
        const byPop = cy + by - 11;
        this.px(bx, byPop, 7, 8, "#221814");
        this.px(bx + 1, byPop + 1, 5, 6, sim.escape ? "#D93025" : "#FFF8E1");
        this.px(bx + 3, byPop + 2, 1, 3, sim.escape ? "#FFFFFF" : "#C9362B");
        this.px(bx + 3, byPop + 6, 1, 1, sim.escape ? "#FFFFFF" : "#C9362B");
      }
    }

    drawWeatherPixel(sim) {
      const c = this.bctx;
      const W = this.vw;
      const H = this.vh;

      if (sim.clima === "soleado") {
        // Pequeno sol pixelado sutil en esquina superior izquierda
        this.px(10, 8, 6, 6, "#FFE07D");
        this.px(11, 9, 4, 4, "#FFF6C4");
        this.px(12, 5, 2, 2, "#FFE07D");
        this.px(12, 15, 2, 2, "#FFE07D");
        this.px(7, 10, 2, 2, "#FFE07D");
        this.px(17, 10, 2, 2, "#FFE07D");
        return;
      }

      // Sombras de nubes pixeladas cruzando el diorama
      const cloudAlpha = sim.clima === "lluvia" ? 0.14 : 0.09;
      c.fillStyle = "rgba(38, 52, 62, " + cloudAlpha + ")";
      for (let i = 0; i < 3; i++) {
        const cx = Math.floor(((this.animTime * (9 + i * 3) + i * 130) % (W + 120)) - 60);
        const cy = 36 + i * 54;
        this.px(cx, cy, 46 + i * 8, 12, c.fillStyle);
        this.px(cx + 8, cy - 4, 30 + i * 6, 4, c.fillStyle);
        this.px(cx + 6, cy + 12, 34 + i * 6, 3, c.fillStyle);
      }

      if (sim.clima === "lluvia") {
        // Salpicaduras pixeladas al impactar el terreno
        for (const sp of this.splashes) {
          const ph = (this.animTime * 2.2 + sp.offset) % 1;
          if (ph < 0.25) {
            const pt = this.iso(sp.x, sp.y, 0);
            if (ph < 0.12) {
              this.px(pt.x, pt.y, 1, 1, "#DDF2FF");
            } else {
              this.px(pt.x - 1, pt.y, 1, 1, "#BCE4FF");
              this.px(pt.x + 1, pt.y, 1, 1, "#BCE4FF");
              this.px(pt.x, pt.y - 1, 1, 1, "#BCE4FF");
            }
          }
        }

        // Lluvia pixelada diagonal de 1px
        c.strokeStyle = "rgba(130, 178, 214, 0.55)";
        c.lineWidth = 1;
        c.beginPath();
        for (const d of this.rainDrops) {
          const rx = Math.floor(((d.x * W - this.animTime * 58 * d.spd) % W + W) % W);
          const ry = Math.floor(((d.y * H + this.animTime * 190 * d.spd) % H + H) % H);
          c.moveTo(rx + 0.5, ry + 0.5);
          c.lineTo(rx - 1.5, ry + d.len + 0.5);
        }
        c.stroke();
      }
    }

    drawCrispLabelsOverlay(sim) {
      const ctx = this.ctx;
      const W = this.width;
      const H = this.height;
      const L = sim.X_lim;
      const M = PARAMS.MEDIA + 40;

      // Etiquetas discretas cardinales y de referencias clave en HiDPI
      ctx.font = "600 10.5px 'IBM Plex Sans', system-ui, sans-serif";
      ctx.textAlign = "center";

      const pPast = this.isoScreen(sim.pasto[0] - 12, sim.pasto[1] + 18, 12);
      const pastLbl = sim.pertActiva() ? "Pastura (θ_d ACTIVA)" : "Pastura exterior";
      const halfPastW = ctx.measureText(pastLbl).width * 0.5 + 8;
      const pxPast = Math.max(halfPastW, Math.min(W - halfPastW, pPast.x));
      ctx.fillStyle = sim.pertActiva() ? "#145229" : "#2D5E3C";
      ctx.fillText(pastLbl, pxPast, pPast.y);

      const pAg = this.isoScreen(0, -15, 0);
      ctx.fillStyle = "#195F8F";
      ctx.font = "500 10px 'IBM Plex Sans', system-ui, sans-serif";
      ctx.fillText("Aguada (0,0)", pAg.x, pAg.y + 8);

      if (sim.arboleda_activa) {
        const pArb = this.isoScreen(sim.arboleda.x, sim.arboleda.y - sim.arboleda.r - 4, 16);
        ctx.fillStyle = sim.en_arboleda ? "#124E78" : "#275232";
        ctx.font = "600 10px 'IBM Plex Sans', system-ui, sans-serif";
        ctx.fillText(
          sim.en_arboleda ? "Arboleda: CEP=" + sim.cep_efectivo.toFixed(1) + " m" : "Arboleda (GNSS)",
          pArb.x, pArb.y
        );
      }

      // Brujula cardinal N / E
      ctx.font = "600 10px 'IBM Plex Mono', monospace";
      ctx.fillStyle = "#4D5C51";
      const pN = this.isoScreen(0, M + 10, 0);
      ctx.fillText("N (+Y)", Math.max(24, Math.min(W - 24, pN.x)), Math.max(14, Math.min(H - 8, pN.y)));
      const pE = this.isoScreen(M + 10, 0, 0);
      ctx.fillText("E (+X)", Math.max(24, Math.min(W - 24, pE.x)), Math.max(14, Math.min(H - 8, pE.y)));

      // Etiqueta flotante nitida de telemetria sobre la vaca
      const pTag = this.isoScreen(sim.p[0], sim.p[1], 24);
      let tagText = "θ_o = " + sim.theta_o.toFixed(1) + " m";
      let tagBg = "rgba(255, 255, 255, 0.94)";
      let tagBorder = "#B0BCB2";
      let tagColor = "#1B241E";

      if (sim.lazo_abierto) {
        tagText = "LAZO ABIERTO · θ_o=" + sim.theta_o.toFixed(1) + " m";
        tagBg = "rgba(68, 78, 88, 0.94)"; tagBorder = "#323A42"; tagColor = "#FFFFFF";
      } else if (sim.escape) {
        tagText = "ESCAPE · θ_o=" + sim.theta_o.toFixed(1) + " m";
        tagBg = "rgba(201, 54, 43, 0.96)"; tagBorder = "#8E1E16"; tagColor = "#FFFFFF";
      } else if (sim.pulso_activo > 0) {
        tagText = "PULSO " + sim.pulsos + "/3 · θ_o=" + sim.theta_o.toFixed(1) + " m";
        tagBg = "rgba(201, 54, 43, 0.96)"; tagBorder = "#8E1E16"; tagColor = "#FFFFFF";
      } else if (sim.susto_restante > 0) {
        tagText = "SUSTO " + sim.susto_restante.toFixed(1) + " s · θ_o=" + sim.theta_o.toFixed(1) + " m";
        tagBg = "rgba(183, 28, 28, 0.94)"; tagBorder = "#7F1414"; tagColor = "#FFFFFF";
      } else if (sim.u < 0) {
        tagText = Math.round(sim.f_tono) + " Hz · e=" + sim.e.toFixed(1) + " m";
        tagBg = "rgba(255, 248, 234, 0.96)"; tagBorder = "#D98218"; tagColor = "#7A4606";
      }

      ctx.save();
      ctx.font = "600 11px 'IBM Plex Mono', monospace";
      const tw = ctx.measureText(tagText).width + 12;
      const th = 20;
      const tx = Math.max(8, Math.min(W - tw - 8, pTag.x - tw / 2));
      const ty = Math.max(8, pTag.y - th);

      ctx.fillStyle = tagBg;
      ctx.strokeStyle = tagBorder;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(tx, ty, tw, th, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = tagColor;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(tagText, tx + tw / 2, ty + th / 2 + 0.5);

      // Etiqueta compacta del limite virtual + estado de realimentacion GNSS
      ctx.font = "500 10px 'IBM Plex Mono', monospace";
      const geoTxt = "Límite virtual GNSS: X_lím=" + L.toFixed(1) + " m · θ_i=" + sim.theta_i.toFixed(1) + " m";
      const geoW = ctx.measureText(geoTxt).width + 12;
      ctx.fillStyle = "rgba(255, 255, 255, 0.86)";
      ctx.strokeStyle = "rgba(180, 192, 182, 0.8)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(6, H - 22, geoW, 17, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#243028";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(geoTxt, 12, H - 13.5);

      ctx.textAlign = "right";
      ctx.fillStyle = sim.lazo_abierto ? "#6E7873" : "#165A8A";
      ctx.fillText(
        sim.lazo_abierto ? "GNSS desconectado (u=0)" : ("GNSS f · " + (sim.T <= 0.3 ? "4 Hz" : "1 Hz")),
        W - 10, 44
      );
      ctx.restore();
    }

    render(sim, dtReal) {
      this.resize();
      const dt = dtReal || 0.016;
      this.animTime += dt;
      const spd = Math.hypot(sim.v[0], sim.v[1]);
      this.gaitPhase += dt * (2.6 + spd * 11.0);

      const bc = this.bctx;
      const VW = this.vw;
      const VH = this.vh;

      // 1. Fondo del buffer pixel-art segun clima
      bc.fillStyle = sim.clima === "lluvia" ? "#CBD4DA" : (sim.clima === "nublado" ? "#DCE4E0" : "#E6EFE7");
      bc.fillRect(0, 0, VW, VH);

      // 2. Bloque de terreno 3D isometrico, geovalla a ras del suelo, aguada, pastura y arboleda
      this.drawTerrainDiorama(sim);
      this.drawVirtualGeofence(sim);
      this.drawAguadaPixel();
      this.drawPasturePixel(sim);
      this.drawTreeZoneGround(sim);

      // 3. Trayectoria y GNSS sobre el suelo
      this.drawTrajectoryPixel(sim);
      this.drawGNSSPixel(sim);

      // 4. Ordenar por profundidad (painter's algorithm) vaca, manada y arboles (sin vallado fisico)
      const drawables = [];

      // Vaca principal con collar (LED apagado en lazo abierto)
      let collarLed = sim.lazo_abierto ? "#7B8580" : "#34D399";
      let alertLevel = 0;
      if (!sim.lazo_abierto) {
        if (sim.falla_activa || sim.escape) { collarLed = "#FF3B30"; alertLevel = 2; }
        else if (sim.pulso_activo > 0 || sim.e <= -PARAMS.BANDA) { collarLed = "#FF5252"; alertLevel = 2; }
        else if (sim.u < 0 || sim.susto_restante > 0) { collarLed = "#FBBF24"; alertLevel = 1; }
      }

      drawables.push({
        depth: this.iso(sim.p[0], sim.p[1], 0).depth + 1.5,
        draw: () => this.drawPixelBovine({
          x: sim.p[0], y: sim.p[1], vx: sim.v[0], vy: sim.v[1],
          hasCollar: true, collarLed, alertLevel,
          phase: this.gaitPhase, sim
        })
      });

      // Manada sin collar
      if (sim.manada_activa) {
        for (const vc of sim.manada) {
          drawables.push({
            depth: this.iso(vc.x, vc.y, 0).depth + 1.5,
            draw: () => this.drawPixelBovine({
              x: vc.x, y: vc.y, vx: vc.vx, vy: vc.vy,
              hasCollar: false, collarLed: null, alertLevel: 0,
              phase: this.animTime * 4.5 + vc.phase, sim: null
            })
          });
        }
      }

      // Arboles 3D pixel-art
      if (sim.arboleda_activa) {
        const arb = sim.arboleda;
        for (const tr of TREE_OFFSETS) {
          const tx = arb.x + tr.dx;
          const ty = arb.y + tr.dy;
          drawables.push({
            depth: this.iso(tx, ty, 0).depth + 2.0,
            draw: () => this.drawPixelTree(tx, ty, tr.scale, sim.clima === "lluvia")
          });
        }
      }

      // Menor depth = mas atras (dibujar primero)
      drawables.sort((a, b) => a.depth - b.depth);
      for (const item of drawables) item.draw();

      // 5. Enlace satelital GNSS (realimentacion activa vs cortada) y clima pixelado
      this.drawSatelliteLinkPixel(sim);
      this.drawWeatherPixel(sim);

      // 6. Volcar buffer pixel-art al canvas principal SIN suavizado (pixeles nitidos!)
      const ctx = this.ctx;
      ctx.save();
      ctx.scale(this.dpr, this.dpr);
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, this.width, this.height);
      ctx.drawImage(this.buf, 0, 0, VW, VH, 0, 0, this.width, this.height);

      // 7. Etiquetas HiDPI encima del pixel-art + borde de falla si aplica
      this.drawCrispLabelsOverlay(sim);

      if (sim.falla_activa || sim.escape) {
        ctx.strokeStyle = "rgba(201, 54, 43, 0.78)";
        ctx.lineWidth = 4;
        ctx.strokeRect(2, 2, this.width - 4, this.height - 4);
      }
      ctx.restore();
    }
  }

  global.CercoApp = global.CercoApp || {};
  global.CercoApp.PaddockRenderer3D = PaddockRenderer3D;
})(window);
