"""
SIMULADOR EN TIEMPO REAL - CERCO VIRTUAL PARA GANADO
Teoria de Control - Trabajo Final Integrador (UTN FRBA)

Lazo cerrado simulado:

   θi = Xlim - 5 m (senal de entrada; el limite se cambia "desde la app")
        |  +
        v
   (comparador) --> e = θi - f --> CONTROLADOR PD (zonas) --> u --> ELEMENTO DE CORRECCION (buzzer / pulso)
        ^  -                                                                  |
        |                                                                     v
   f = H.θo (receptor GNSS + filtro) <---- θo (posicion) <---- PROCESO (animal) <--(+)-- θd (perturbacion)

   Proceso:  τ.dv/dt + v = K.u + θd   ->   G2(s) = K / [s(τs+1)]
   Ley de control (solo dentro de la banda, e < 0):  u = Kp.e + Kd.de/dt,  saturada en [-1, 0]
   Tono del buzzer: f_tono = 1000 Hz + 3000 Hz.|u|

Tablero de control: muestra en tiempo real las 6 senales del lazo
   1) Senal de entrada (referencia) θi   2) Senal de salida θo (posicion real)
   3) Senal de realimentacion f (valor medido)   4) Senal de error e = θi - f
   5) Controlador: u total y sus terminos proporcional (Kp.e) y derivativo (Kd.de/dt)   6) Perturbacion θd
y ademas imprime en consola una linea por segundo con los valores (log del tablero).

Uso:
   python simulador_cerco_virtual.py              -> ventana interactiva en tiempo real
   python simulador_cerco_virtual.py --liviano    -> igual, para computadoras lentas (menos cuadros por segundo)
   python simulador_cerco_virtual.py --exportar   -> corre el escenario equilibrio -> perturbacion ->
                                                     reequilibrio sin ventana y guarda figuras y log

Controles: deslizadores (limite, ruido GNSS, Kp, Kd, atraccion del pasto, respuesta del animal) y
botones (Pausa, Reiniciar, Mover cerco, Perturbacion pasto ON/OFF, Asustar).

Requiere: Python 3.9+, numpy y matplotlib.

Parametros: DATO = sale de una fuente citada en el informe; DISENO = decision del equipo;
SUPUESTO = supuesto de modelado (no es una medicion).
"""
import sys
import math
import os
import time
from collections import deque
import numpy as np

EXPORTAR = "--exportar" in sys.argv
LIVIANO = "--liviano" in sys.argv          # para computadoras lentas: menos cuadros por segundo y menos puntos
import matplotlib
import matplotlib.text
if EXPORTAR:
    matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.widgets import Slider, Button
from matplotlib.patches import Rectangle
from matplotlib.transforms import Bbox

# --------------------------------------------------------------------------- parametros
CEP_GPS = 2.5          # m      DATO  exactitud horizontal receptor GNSS NEO-6M (u-blox, 2011)
SIGMA_VEL_GPS = 0.1    # m/s    DATO  exactitud de velocidad NEO-6M (u-blox)
V_PASTOREO = 0.10      # m/s    DATO  velocidad de pastoreo (Anderson et al., 2010)
V_MAX = 1.00           # m/s    DATO  velocidad de caminata (Anderson et al., 2010)
T_NORMAL = 1.0         # s      DISENO  1 posicion/s lejos del limite
T_CERCA = 0.25         # s      DISENO  4 posiciones/s dentro de la banda de advertencia
BANDA = 5.0            # m      DISENO  ancho de la banda de advertencia sonora
TAU = 2.0              # s      SUPUESTO constante de tiempo de reaccion del animal
K_ANIMAL = V_MAX       # m/s    SUPUESTO velocidad de retirada ante estimulo maximo
KP0 = 1.0 / BANDA      # 1/m    DISENO
KD0 = 0.5              # s/m    DISENO
F_MIN, F_MAX = 1000.0, 4000.0  # Hz  rango del buzzer (especificacion de diseno del collar)
E_PULSO = 0.2          # J      especificacion de diseno del collar (<= 0,2 J)
T_AUDIO_MAX = 3.0      # s      DISENO tono al maximo antes de habilitar el pulso
REFRACTARIO = 2.0      # s      nueva senal 2 s despues de un pulso (manual Nofence)
MAX_PULSOS = 3         # -      tras 3 pulsos se considera escape (manual Nofence)
ALFA = 0.3             # -      DISENO ganancia del filtro alfa-beta de posicion
PERT_EXTRA = 0.15      # m/s    DISENO del escenario: atraccion adicional al activar la perturbacion
DT = 0.05              # s      paso de integracion de la planta
VENTANA = 120.0        # s      ancho de los graficos temporales
MEDIA = 100.0          # m      semilado del lote (escala del informe)
CLAVES = ("t", "ref", "x", "xm", "e", "u", "up", "ud", "f", "pulso", "pert", "estado")


class CercoVirtual:
    def __init__(self, semilla=1):
        self.rng = np.random.default_rng(semilla)
        self.L = 80.0           # REFERENCIA: limite virtual (semilado del potrero virtual) [m]
        self.cep = CEP_GPS
        self.kp, self.kd = KP0, KD0
        self.vd = V_PASTOREO    # atraccion base del pasto exterior
        self.hab = 1.0          # factor de respuesta del animal (habituacion < 1 < aprendizaje)
        self.reset()

    def reset(self):
        self.t = 0.0
        self.p = np.array([40.0, 10.0])     # posicion real
        self.v = np.zeros(2)                # velocidad real
        self.dir_pasto = 0.0
        self.pasto = np.array([MEDIA + 30, 20.0])  # pastura atractiva fuera del potrero (este)
        self.p_med = self.p.copy(); self.v_med = np.zeros(2); self.p_est = self.p.copy()
        self.pulso_emitido = False
        self.t_muestra = 0.0; self.T = T_NORMAL
        self.hist_fuera = [False, False, False]
        self.u = 0.0; self.estado = "Zona segura"
        self.t_audio_max = 0.0; self.t_ult_pulso = -99.0; self.pulsos = 0
        self.escape = False; self.pulso_activo = 0.0
        self.susto = 0.0; self.pert_on = False
        self.total_pulsos = 0; self.total_alertas = 0
        self.e = 0.0; self.up = 0.0; self.ud = 0.0; self.d_borde = 0.0; self.d_borde_med = 0.0; self.v_n = 0.0
        self.t_ult_log = -1.0
        self.tray = [self.p.copy()]
        if EXPORTAR:
            self.log = {k: [] for k in CLAVES}          # modo exportar: se guarda todo el historial
        else:                                           # modo interactivo: solo lo que se ve (ventana de 120 s)
            n = int(1.15 * VENTANA / DT)
            self.log = {k: deque(maxlen=n) for k in CLAVES}
        self.consola = [] if EXPORTAR else deque(maxlen=120)   # en vivo: solo las ultimas lineas

    def ubicar(self, x, y):
        self.p = np.array([x, y], dtype=float); self.p_est = self.p.copy(); self.p_med = self.p.copy()

    # ---- geometria: distancia (con signo) al borde mas cercano del cuadrado de semilado L
    def distancia_borde(self, p):
        eje = int(np.argmax(np.abs(p)))
        n = np.zeros(2); n[eje] = np.sign(p[eje]) or 1.0
        return abs(p[eje]) - self.L, n      # >0 fuera del potrero, <0 dentro

    def perturbacion(self):
        """Senal de perturbacion [m/s]: atraccion del pasto (+ corrida si hay susto)."""
        return self.vd + (PERT_EXTRA if self.pert_on else 0.0) + (V_MAX if self.susto > 0 else 0.0)

    # ---- ELEMENTO DE MEDICION: receptor GNSS muestreado con ruido + filtro alfa-beta
    def medir(self):
        sigma = self.cep / math.sqrt(2 * math.log(2))
        self.p_med = self.p + self.rng.normal(0, sigma, 2)
        self.v_med = self.v + self.rng.normal(0, SIGMA_VEL_GPS, 2)
        self.p_est = self.p_est + self.v_med * self.T
        self.p_est = self.p_est + ALFA * (self.p_med - self.p_est)

    # ---- CONTROLADOR (se ejecuta solo en los instantes de muestreo)
    def controlar(self):
        d, n = self.distancia_borde(self.p_est)
        self.d_borde_med = d
        theta_i = self.L - BANDA                     # senal de entrada θi = Xlim - 5 m
        f = self.L + d                               # senal de realimentacion f (coordenada de mayor magnitud)
        self.e = theta_i - f                         # senal de error e = θi - f  (negativa dentro de la banda)
        self.v_n = float(self.v_med @ n)             # velocidad hacia el borde, medida por el GNSS
        dedt = -self.v_n                             # de/dt (negativa cuando el animal se acerca)
        self.T = T_CERCA if self.e < 0 else T_NORMAL           # muestreo: 0,25 s dentro de la banda, 1 s fuera
        self.hist_fuera = self.hist_fuera[1:] + [self.e <= -BANDA]   # confirmacion 2 de 3 mediciones
        fuera_conf = sum(self.hist_fuera) >= 2
        if self.escape:
            if d < -1.0:
                self.escape = False; self.pulsos = 0
            self.u = 0.0; self.up = 0.0; self.ud = 0.0; self.estado = "ESCAPE (estimulos off, alerta)"
            return
        if self.e > 1.0:
            self.pulsos = 0
        if self.e >= 0:                              # zona segura: no se aplica ninguna accion
            self.u = 0.0; self.up = 0.0; self.ud = 0.0; self.t_audio_max = 0.0; self.estado = "Zona segura"
            return
        # ley de control PD: u = Kp.e + Kd.de/dt ; el derivativo solo suma cuando el animal se acerca
        self.up = self.kp * self.e                   # termino proporcional: cuanto se adentro en la banda
        self.ud = self.kd * min(dedt, 0.0)           # termino derivativo: que tan rapido se acerca al limite
        u = self.up + self.ud
        self.u = float(np.clip(u, -1.0, 0.0))        # saturacion: |u| <= 1
        self.estado = "Advertencia sonora"
        if self.u <= -1.0 and fuera_conf and dedt < 0:   # tono al maximo y el animal sigue alejandose
            self.t_audio_max += self.T
        else:
            self.t_audio_max = 0.0
        if self.t_audio_max >= T_AUDIO_MAX and self.t - self.t_ult_pulso >= REFRACTARIO:
            self.pulsos += 1; self.total_pulsos += 1
            self.t_ult_pulso = self.t; self.pulso_activo = 3.0; self.t_audio_max = 0.0
            self.pulso_emitido = True
            self.estado = f"PULSO {self.pulsos}/{MAX_PULSOS}"
            if self.pulsos >= MAX_PULSOS:
                self.escape = True; self.total_alertas += 1

    # ---- PROCESO: dinamica del animal  τ.dv/dt + v = K.u + θd  (1er orden en velocidad + integrador en posicion)
    def paso(self):
        if self.t >= self.t_muestra - 1e-9:
            self.medir(); self.controlar(); self.t_muestra = self.t + self.T
        d, n = self.distancia_borde(self.p)
        self.d_borde = d
        self.dir_pasto += self.rng.normal(0, 0.15)
        v_libre = V_PASTOREO * np.array([math.cos(self.dir_pasto), math.sin(self.dir_pasto)])
        hacia = self.pasto - self.p
        v_libre += (self.vd + (PERT_EXTRA if self.pert_on else 0.0)) * hacia / (np.linalg.norm(hacia) + 1e-9)
        if self.susto > 0:
            v_libre = V_MAX * n
        # K.u: velocidad que impone el estimulo (u < 0 -> retrocede hacia adentro).
        # La habituacion afecta la respuesta al SONIDO; el pulso produce la respuesta completa (u = -1).
        u_ef = -1.0 if self.pulso_activo > 0 else self.hab * self.u
        v_ctrl = K_ANIMAL * u_ef
        self.pulso_activo = max(self.pulso_activo - DT, 0.0)
        if self.susto > 0:                          # en panico el animal no responde a estimulos
            v_ctrl = 0.0
        pert = self.perturbacion()
        self.susto = max(self.susto - DT, 0.0)
        self.v += DT * (v_libre + v_ctrl * n - self.v) / TAU
        self.p += DT * self.v
        self.p = np.clip(self.p, -MEDIA - 40, MEDIA + 40)
        self.t += DT
        self.tray.append(self.p.copy())
        if len(self.tray) > (20000 if EXPORTAR else 1500):
            self.tray = self.tray[-1500:]
        f = F_MIN + (F_MAX - F_MIN) * abs(self.u) if self.u < 0 else 0.0   # f_tono = 1000 + 3000.|u|
        fila = {"t": self.t, "ref": self.L - BANDA, "x": self.L + self.d_borde, "xm": self.L + self.d_borde_med,
                "e": self.e, "u": self.u, "up": self.up, "ud": self.ud, "f": f, "pulso": 1.0 if self.pulso_emitido else 0.0,
                "pert": pert, "estado": self.estado}
        for k in CLAVES:
            self.log[k].append(fila[k])
        self.pulso_emitido = False
        if self.t - self.t_ult_log >= 1.0 - 1e-9:       # log del tablero: una linea por segundo
            self.t_ult_log = self.t
            linea = (f"t={self.t:6.1f} s | θi={fila['ref']:5.1f} m | θo={fila['x']:6.2f} m | "
                     f"f={fila['xm']:6.2f} m | e={self.e:6.2f} m | P={self.up:5.2f} D={self.ud:5.2f} u={self.u:5.2f} ({f:4.0f} Hz) | "
                     f"θd={pert:4.2f} m/s | {self.estado}")
            self.consola.append(linea)
            if not EXPORTAR:
                print(linea, flush=True)                  # flush: en Windows la linea aparece al instante


# =========================================================================== tablero
BASE_W, BASE_H = 1600, 900          # px de pantalla por defecto si no se puede consultar


def tamano_pantalla():
    """Ancho y alto de la pantalla en pixeles (si no se puede saber, 1600 x 900)."""
    try:
        import tkinter
        r = tkinter.Tk(); r.withdraw()
        w, h = r.winfo_screenwidth(), r.winfo_screenheight()
        r.destroy()
        return w, h
    except Exception:
        return BASE_W, BASE_H


def armar_tablero(sim, figsize=(16, 9)):
    fig = plt.figure(figsize=figsize)
    if not EXPORTAR:
        fig.canvas.manager.set_window_title("Tablero de control - Cerco virtual para ganado")
    ax_map = fig.add_axes([0.03, 0.40, 0.30, 0.54])
    ax_map.set_xlim(-MEDIA - 40, MEDIA + 40); ax_map.set_ylim(-MEDIA - 40, MEDIA + 40)
    ax_map.set_aspect("equal"); ax_map.set_title("Potrero (vista superior)", fontsize=10)
    ax_map.set_xlabel("X (este) [m]", fontsize=8); ax_map.set_ylabel("Y (norte) [m]", fontsize=8)
    ax_map.tick_params(labelsize=7)
    banda = Rectangle((0, 0), 1, 1, color="orange", alpha=0.18, label="banda de advertencia")
    interior = Rectangle((0, 0), 1, 1, color="white", alpha=1.0)
    limite = Rectangle((0, 0), 1, 1, fill=False, color="red", lw=2, label="limite (referencia)")
    for r in (banda, interior, limite):
        ax_map.add_patch(r)
    m_pasto, = ax_map.plot(*sim.pasto, "g*", ms=14, label="pastura (perturbacion)")
    m_aguada, = ax_map.plot(0, 0, "bs", ms=7, label="aguada")
    tray, = ax_map.plot([], [], "-", color="#c8a888", lw=1)      # sin transparencia: se dibuja mas rapido
    vaca, = ax_map.plot([], [], "o", color="saddlebrown", ms=10, label="animal")
    gps, = ax_map.plot([], [], "x", color="blue", ms=7, mew=2, label="medicion GNSS")
    ax_map.legend(loc="upper left", fontsize=6.5)

    # 6 senales: 3 filas x 2 columnas
    xs, ws = (0.40, 0.71), 0.26
    ys, hs = (0.74, 0.52, 0.30), 0.17
    paneles = [("1) Señal de entrada θi (referencia) [m]", "ref", "red"),
               ("2) Señal de salida θo (posición real) [m]", "x", "saddlebrown"),
               ("3) Señal de realimentación f (valor medido) [m]", "xm", "blue"),
               ("4) Señal de error e = θi − f [m]", "e", "purple"),
               ("5) Controlador: u = Kp·e + Kd·de/dt", "u", "darkorange"),
               ("6) Perturbación θd [m/s]", "pert", "green")]
    axs, lineas = [], []
    for i, (tit, clave, col) in enumerate(paneles):
        ax = fig.add_axes([xs[i % 2], ys[i // 2], ws, hs])
        ax.set_title(tit, fontsize=9, loc="left"); ax.grid(alpha=.3); ax.tick_params(labelsize=7)
        ln, = ax.plot([], [], color=col, lw=1.3)
        ax.set_xlim(0, VENTANA)
        axs.append(ax); lineas.append(ln)
    l_ref_band, = axs[0].plot([], [], "--", color="red", lw=1, label="límite virtual (θi + 5 m)")
    axs[0].legend(fontsize=6.5, loc="lower left")
    lineas[4].set_label("u total (saturada)"); lineas[4].set_linewidth(1.8)
    l_up, = axs[4].plot([], [], "--", color="tab:blue", lw=1, label="proporcional Kp·e")
    l_ud, = axs[4].plot([], [], ":", color="tab:red", lw=1.3, label="derivativo Kd·de/dt")
    l_pulso, = axs[4].plot([], [], "rv", ms=7, label="pulso")
    axs[4].set_ylim(-1.35, 0.1); axs[4].legend(fontsize=6, loc="lower left", ncol=2)
    axs[3].axhline(0, color="k", lw=.6)
    for a in axs[4:]:
        a.set_xlabel("tiempo [s]", fontsize=8)

    sliders = []

    def sl(y, nombre, mn, mx, v0):
        s_ = Slider(fig.add_axes([0.10, y, 0.20, 0.022]), nombre, mn, mx, valinit=v0)
        if not EXPORTAR:
            s_.drawon = False                   # no redibujar toda la ventana en cada movimiento del mouse
        sliders.append(s_)
        return s_
    s_L = sl(0.300, "Limite [m]", 30, 100, sim.L)
    s_cep = sl(0.265, "Ruido GNSS CEP [m]", 0, 10, sim.cep)
    s_kp = sl(0.230, "Kp [1/m]", 0.02, 1.5, sim.kp)
    s_kd = sl(0.195, "Kd [s/m]", 0.0, 2.0, sim.kd)
    s_vd = sl(0.160, "Atraccion pasto [m/s]", 0, 0.5, sim.vd)
    s_hab = sl(0.125, "Respuesta animal (x K)", 0.1, 2.0, sim.hab)

    def actualizar_param(_=None):
        sim.L, sim.cep, sim.kp = s_L.val, s_cep.val, s_kp.val
        sim.kd, sim.vd, sim.hab = s_kd.val, s_vd.val, s_hab.val
        estado["sliders_sucios"] = True         # el tablero redibuja solo los deslizadores en el proximo cuadro
    for s in (s_L, s_cep, s_kp, s_kd, s_vd, s_hab):
        s.on_changed(actualizar_param)

    estado = {"pausa": False, "sliders_sucios": False, "forzar": False}

    # Cada boton muestra su estado (color y texto), asi se ve enseguida que el clic funciono
    def pintar_boton(b, activo, texto):
        b.color = "#b9e6b4" if activo else "0.85"
        b.hovercolor = "#9fd69a" if activo else "0.95"
        b.ax.set_facecolor(b.color); b.label.set_text(texto)
        estado["sliders_sucios"] = True         # redibujar los controles en el proximo cuadro

    def on_pausa(_):
        estado["pausa"] = not estado["pausa"]
        pintar_boton(botones[0], estado["pausa"], "Seguir  (en pausa)" if estado["pausa"] else "Pausa")

    def on_reiniciar(_):
        sim.reset(); estado["forzar"] = True
        pintar_boton(botones[3], False, "Perturb. pasto: OFF")

    def on_mover(_):
        s_L.set_val(max(s_L.val - 20, 30))

    def on_pert(_):
        sim.pert_on = not sim.pert_on
        pintar_boton(botones[3], sim.pert_on, "Perturb. pasto: ON" if sim.pert_on else "Perturb. pasto: OFF")

    def on_susto(_):
        sim.susto = 5.0

    bot = [("Pausa", on_pausa),
           ("Reiniciar", on_reiniciar),
           ("Mover cerco (-20 m)", on_mover),
           ("Perturb. pasto: OFF", on_pert),
           ("Asustar (5 s)", on_susto)]
    botones = []
    for i, (txt_b, fn) in enumerate(bot):
        b = Button(fig.add_axes([0.03 + i * 0.13, 0.03, 0.12, 0.045]), txt_b)
        b.label.set_fontsize(8); b.on_clicked(fn); botones.append(b)
    ax_txt = fig.add_axes([0.40, 0.075, 0.58, 0.13]); ax_txt.axis("off")
    txt = ax_txt.text(0, 1, "", fontsize=9.5, family="monospace", va="top", transform=ax_txt.transAxes)
    rapido = not EXPORTAR                       # modo interactivo: blitting (solo se redibuja lo que cambia)
    # orden de dibujo: primero el potrero, encima los marcadores y el animal
    # El potrero (banda, interior, limite) es fondo fijo: solo se redibuja si cambia el limite.
    # Animados = lo que cambia en cada cuadro; el animal y los marcadores van encima del potrero.
    animados = [m_pasto, m_aguada, tray, vaca, gps] + lineas + [l_ref_band, l_up, l_ud, l_pulso, txt]
    if rapido:
        for a in animados:
            a.set_animated(True)
        # interior blanco transparente: con blitting el fondo ya tiene el potrero dibujado, y los
        # marcadores animados se dibujan encima
    lim = {"x": (0.0, VENTANA), "L": None, "txt": ""}
    MAX_PUNTOS = 300 if LIVIANO else 500        # puntos por curva: suficiente para el ancho del panel

    def reducir(x, y):
        paso = max(1, len(x) // MAX_PUNTOS)
        return (x[::paso], y[::paso]) if paso > 1 else (x, y)

    def dibujar(_frame=None, pasos=4):
        if not estado["pausa"]:
            for _ in range(pasos):
                sim.paso()
        L = sim.L
        completo = estado["forzar"]             # True si cambia el fondo (ejes o potrero): redibujo completo
        estado["forzar"] = False
        if L != lim["L"]:
            banda.set_bounds(-L, -L, 2 * L, 2 * L)
            interior.set_bounds(-(L - BANDA), -(L - BANDA), 2 * (L - BANDA), 2 * (L - BANDA))
            limite.set_bounds(-L, -L, 2 * L, 2 * L)
            lim["L"] = L; completo = True
        tr = np.array(sim.tray[-400:] if rapido else sim.tray)   # en vivo: ultimos 20 s de recorrido
        tray.set_data(tr[:, 0], tr[:, 1]); vaca.set_data([sim.p[0]], [sim.p[1]])
        gps.set_data([sim.p_med[0]], [sim.p_med[1]])
        lg = sim.log
        if lg["t"]:
            t = np.array(lg["t"])
            if rapido:
                # ventana por paginas: el eje x se corre de a saltos, no en cada cuadro
                x0, x1 = lim["x"]
                if t[-1] > x1 or t[-1] < x0:
                    x0 = max(0.0, t[-1] - 0.25 * VENTANA); x1 = x0 + VENTANA
                    lim["x"] = (x0, x1); completo = True
                m = t >= x0
            else:
                x0 = max(0.0, t[-1] - VENTANA); x1 = x0 + VENTANA
                m = t > t[-1] - VENTANA
            for (tit, clave, col), ax, ln in zip(paneles, axs, lineas):
                y = np.array(lg[clave])[m]
                ln.set_data(*(reducir(t[m], y) if rapido else (t[m], y)))
                if not rapido:
                    ax.set_xlim(x0, x1)
                elif completo:
                    ax.set_xlim(x0, x1)
                if clave != "u" and len(y):
                    lo, hi = float(y.min()), float(y.max())
                    if clave == "ref":
                        hi = hi + BANDA
                    pad = max(0.5, 0.15 * (hi - lo))
                    if not rapido:
                        ax.set_ylim(lo - pad, hi + pad)
                    else:                       # solo se amplia el eje si la senal se sale (o al cambiar de pagina)
                        a, b = ax.get_ylim()
                        # eje "pegajoso": se cambia poco, porque cada cambio obliga a redibujar todo
                        if completo or lo < a or hi > b or (b - a) > 6 * (hi - lo + 2 * pad):
                            pad = max(1.5, 0.5 * (hi - lo))
                            ax.set_ylim(lo - pad, hi + pad); completo = True
            tm = t[m]
            for linea_, serie in ((l_ref_band, np.array(lg["ref"])[m] + BANDA),
                                  (l_up, np.array(lg["up"])[m]), (l_ud, np.array(lg["ud"])[m])):
                linea_.set_data(*(reducir(tm, serie) if rapido else (tm, serie)))
            pm = np.array(lg["pulso"])[m] > 0
            l_pulso.set_data(t[m][pm], np.full(pm.sum(), -1.2))
        f = F_MIN + (F_MAX - F_MIN) * abs(sim.u) if sim.u < 0 else 0
        txt.set_text(f"t = {sim.t:7.1f} s   muestreo T = {sim.T:.2f} s   Kp = {sim.kp:.2f}  Kd = {sim.kd:.2f}\n"
                     f"Estado: {sim.estado}"
                     f"{f'   | SUSTO: {sim.susto:3.1f} s' if sim.susto > 0 else ''}"
                     f"{'   | EN PAUSA' if estado['pausa'] else ''}\n"
                     f"Limite = {sim.L:5.1f} m | θi = {sim.L - BANDA:5.1f} m | θo = {sim.L + sim.d_borde:6.2f} m | "
                     f"f = {sim.L + sim.d_borde_med:6.2f} m | e = {sim.e:5.2f} m\n"
                     f"u = Kp·e + Kd·de/dt = {sim.up:5.2f} + {sim.ud:5.2f} -> u = {sim.u:5.2f} (buzzer {f:4.0f} Hz)\n"
                     f"θd = {sim.perturbacion():4.2f} m/s"
                     f" ({'pasto ON' if sim.pert_on else 'pasto base'}) | pulsos = {sim.total_pulsos}")
        return completo

    dibujar.animados = animados
    dibujar.estado = estado
    dibujar.sliders = sliders
    # IMPORTANTE: guardar los botones; si nada los referencia, Python los borra de memoria
    # y dejan de responder a los clics aunque se sigan viendo en la ventana
    dibujar.botones = botones
    fig._controles_tablero = (sliders, botones)
    # tamanos de letra de referencia, para reescalarlos cuando cambia el tamano de la ventana
    dibujar.textos = [(t_, t_.get_fontsize()) for t_ in fig.findobj(matplotlib.text.Text)]
    dibujar.marcadores = [(l_, l_.get_markersize()) for l_ in (vaca, gps, m_pasto, m_aguada, l_pulso)]
    return fig, dibujar


def escalar_tablero(fig, dibujar):
    """Tablero responsive: ajusta letras y marcadores al tamano actual de la ventana."""
    w, h = fig.get_size_inches()                # en pulgadas: no depende de la resolucion de la pantalla
    k = float(np.clip(min(w / 16.0, h / 9.0), 0.5, 1.6))
    for t_, fs in dibujar.textos:
        t_.set_fontsize(fs * k)
    for l_, ms in dibujar.marcadores:
        l_.set_markersize(ms * k)


def tablero_en_vivo():
    """Ventana interactiva. Usa blitting: el fondo (ejes, deslizadores, botones) se dibuja una sola vez
    y en cada cuadro solo se actualizan las lineas y textos que cambian, para que no se trabe."""
    # sin barra de herramientas: sus modos zoom/mover capturan los clics y los botones dejan de responder
    plt.rcParams["toolbar"] = "None"
    sim = CercoVirtual()
    # tamano inicial: 92 % del ancho y 82 % del alto de la pantalla (deja lugar a la barra de tareas)
    sw, sh = tamano_pantalla()
    dpi = plt.rcParams["figure.dpi"]
    fig, dibujar = armar_tablero(sim, figsize=(0.92 * sw / dpi, 0.82 * sh / dpi))
    canvas = fig.canvas
    st = {"fondo": None}
    escalar_tablero(fig, dibujar)

    def al_cambiar_tamano(_evento):             # responsive: reescala y fuerza un redibujo completo
        escalar_tablero(fig, dibujar)
        st["fondo"] = None

    canvas.mpl_connect("resize_event", al_cambiar_tamano)

    def dibujar_animados():
        for a in dibujar.animados:
            fig.draw_artist(a)

    def al_redibujar(_evento):                  # despues de cada redibujo completo se guarda el fondo
        st["fondo"] = canvas.copy_from_bbox(fig.bbox)
        dibujar_animados()

    canvas.mpl_connect("draw_event", al_redibujar)
    zonas = list({a.axes for a in dibujar.animados})
    ejes_sliders = [s_.ax for s_ in dibujar.sliders] + [b.ax for b in dibujar.botones]   # controles
    reloj = {"ultimo": time.perf_counter(), "resto": 0.0, "carga": 0.03}
    INTERVALO_MIN = 200 if LIVIANO else 70      # ms entre cuadros como minimo

    def cuadro():
        t_ini = time.perf_counter()
        try:
            _cuadro()
        finally:
            # adaptativo: si esta computadora tarda en dibujar, se dibuja menos seguido para que
            # la ventana siga respondiendo (la simulacion igual avanza al ritmo del reloj)
            dur = time.perf_counter() - t_ini
            reloj["carga"] = 0.8 * reloj["carga"] + 0.2 * dur
            timer.interval = int(min(400, max(INTERVALO_MIN, 1500 * reloj["carga"])))

    def _cuadro():
        if fig.canvas is not canvas:            # la ventana se cerro: detener la animacion
            timer.stop(); return
        # la simulacion avanza segun el tiempo real transcurrido (no se atrasa si un cuadro tarda mas)
        ahora = time.perf_counter()
        reloj["resto"] += min(ahora - reloj["ultimo"], 2.0)
        reloj["ultimo"] = ahora
        pasos = int(reloj["resto"] / DT); reloj["resto"] -= pasos * DT
        completo = dibujar(pasos=pasos)
        if completo or st["fondo"] is None:
            dibujar.estado["sliders_sucios"] = False
            canvas.draw()
            canvas.blit(fig.bbox)
            return
        canvas.restore_region(st["fondo"])
        if dibujar.estado["sliders_sucios"]:    # se movio un deslizador: redibujar solo los deslizadores
            dibujar.estado["sliders_sucios"] = False
            for ax_s in ejes_sliders:
                fig.draw_artist(ax_s)
            st["fondo"] = canvas.copy_from_bbox(fig.bbox)
            for ax_s in ejes_sliders:
                canvas.blit(ax_s.bbox)
        dibujar_animados()
        # se envian a pantalla solo 2 regiones: el mapa y el bloque de graficos (mas rapido que 8 por separado)
        ancho = fig.bbox.width
        for grupo in (lambda b: b.x0 <= 0.3 * ancho, lambda b: b.x0 > 0.3 * ancho):
            cajas = [z.bbox for z in zonas if grupo(z.bbox)]
            if cajas:
                canvas.blit(Bbox.union(cajas))

    timer = canvas.new_timer(interval=INTERVALO_MIN)
    timer.add_callback(cuadro)
    canvas.mpl_connect("close_event", lambda _e: timer.stop())   # al cerrar la ventana, sin errores
    timer.start()
    plt.show()


# =========================================================================== modo exportar
def correr(sim, segundos, eventos):
    pendientes = sorted(eventos.items())
    for _ in range(int(round(segundos / DT))):
        while pendientes and sim.t >= pendientes[0][0] - 1e-9:
            pendientes.pop(0)[1](sim)
        sim.paso()


EVENTOS = {200.0: lambda z: setattr(z, "pert_on", True),
           260.0: lambda z: setattr(z, "pert_on", False),
           330.0: lambda z: setattr(z, "susto", 5.0)}
ZONAS = [(200, 260, "perturbacion: pasto mas atractivo"), (330, 335, "susto")]


def graficos_finales(sim, archivo):
    lg = {k: np.array(v) for k, v in sim.log.items() if k != "estado"}
    t = lg["t"]
    fig, axs = plt.subplots(6, 1, figsize=(10, 11.5), sharex=True)
    defs = [("θi entrada [m]", "ref", "red"), ("θo salida [m]", "x", "saddlebrown"),
            ("f realimentación [m]", "xm", "blue"), ("e = θi − f [m]", "e", "purple"),
            ("u controlador", "u", "darkorange"), ("θd perturbación [m/s]", "pert", "green")]
    for ax, (tit, k, c) in zip(axs, defs):
        ax.plot(t, lg[k], color=c, lw=1.1, label="u total (saturada)" if k == "u" else None)
        ax.set_ylabel(tit, fontsize=8); ax.grid(alpha=.3); ax.tick_params(labelsize=7)
        for a, b, _ in ZONAS:
            ax.axvspan(a, b, color="gray", alpha=0.15)
    axs[0].plot(t, lg["ref"] + BANDA, "--", color="red", lw=1, label="límite virtual (θi + 5 m)")
    axs[0].legend(fontsize=7, loc="lower right")
    axs[3].axhline(0, color="k", lw=.5)
    pm = lg["pulso"] > 0
    axs[4].plot(t, lg["up"], "--", color="tab:blue", lw=0.8, label="proporcional Kp·e")
    axs[4].plot(t, lg["ud"], ":", color="tab:red", lw=1.0, label="derivativo Kd·de/dt")
    axs[4].plot(t[pm], np.full(pm.sum(), -1.2), "rv", label="pulso")
    axs[4].set_ylim(-1.35, 0.1); axs[4].legend(fontsize=6.5, loc="lower left", ncol=3)
    for a, b, txt in ZONAS:
        axs[0].text(a, axs[0].get_ylim()[1], " " + txt, fontsize=7, va="top")
    axs[-1].set_xlabel("tiempo [s]")
    fig.suptitle("Tablero de control: las 6 señales del lazo (zonas grises = perturbaciones)", fontsize=10)
    fig.tight_layout(); fig.savefig(archivo, dpi=150); plt.close(fig)


def exportar():
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "figuras")
    os.makedirs(out, exist_ok=True)
    # Escenario: equilibrio -> perturbacion -> vuelta al equilibrio (y susto breve)
    s = CercoVirtual(semilla=3); s.L = 80; s.vd = 0.10; s.ubicar(70.0, 0.0)
    correr(s, 450, EVENTOS)
    graficos_finales(s, os.path.join(out, "sim_graficos_finales.png"))
    with open(os.path.join(out, "tablero_log.txt"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(s.consola))
    lg = {k: np.array(v) for k, v in s.log.items() if k != "estado"}
    t, e, x = lg["t"], lg["e"], lg["x"]

    def media(a, b, arr):
        m = (t >= a) & (t < b); return float(arr[m].mean())
    print(f"Equilibrio 120-200 s: e real medio = {media(120, 200, lg['ref'] - x):.2f} m,"
          f" e medido medio = {media(120, 200, e):.2f} m")
    print(f"Perturbacion 230-260 s: e real medio = {media(230, 260, lg['ref'] - x):.2f} m,"
          f" e medido medio = {media(230, 260, e):.2f} m")
    print(f"Reequilibrio 290-330 s: e real medio = {media(290, 330, lg['ref'] - x):.2f} m")
    print(f"Max X real: {x.max():.2f} m (limite {s.L} m); pulsos: {s.total_pulsos}; escapes: {s.total_alertas}")
    m = (t > 330) & (t < 360); print(f"Susto: max X real 330-360 s = {x[m].max():.2f} m")
    m = t > 340; i = np.where(m & (lg['ref'] - x > -1.0))[0]
    print(f"Vuelve a menos de 1 m del inicio de banda en t = {t[i[0]]:.1f} s" if len(i) else "no vuelve")
    # captura del tablero interactivo en plena perturbacion
    s2 = CercoVirtual(semilla=3); s2.L = 80; s2.vd = 0.10; s2.ubicar(70.0, 0.0)
    fig, dibujar = armar_tablero(s2)
    pend = sorted(EVENTOS.items())
    for _ in range(int(334 / (4 * DT))):
        while pend and s2.t >= pend[0][0] - 1e-9:
            pend.pop(0)[1](s2)
        dibujar()
    fig.savefig(os.path.join(out, "sim_tablero_captura.png"), dpi=100); plt.close(fig)
    print("Figuras y log guardados en", out)


if __name__ == "__main__":
    if EXPORTAR:
        exportar()
    else:
        tablero_en_vivo()
