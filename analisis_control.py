"""
Analisis del sistema de control - Cerco Virtual para Ganado
Teoria de Control - Trabajo Final Integrador

Calcula (y grafica) los valores que se usan en el informe:
  1. Funciones de transferencia (planta, controlador, lazo abierto, lazo cerrado)
  2. Polos, amortiguamiento, sobrepaso y tiempo de establecimiento (transitorio)
  3. Lazo abierto vs lazo cerrado ante la perturbacion; error en estado estable
  4. Tipo de sistema y error en estado estable ante la referencia
  5. Sensibilidad frente a cambios de la ganancia del animal (habituacion)
  6. Estabilidad: Routh-Hurwitz del lazo PD y efecto del retardo de medicion del GPS

Uso:  python analisis_control.py   -> imprime resultados y guarda figuras en ./figuras
Requiere: numpy, scipy, matplotlib
"""
import os
import math
import numpy as np
from scipy import signal
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "figuras")
os.makedirs(OUT, exist_ok=True)

# DATOS con fuente (ver bibliografia del informe)
V_PASTOREO = 0.10   # m/s  velocidad de pastoreo (Anderson et al., 2010)
V_MAX = 1.00        # m/s  velocidad de caminata (Anderson et al., 2010)
T_LEJOS = 1.0       # s    1 posicion/s (criterio del manual de Nofence)
T_CERCA = 0.25      # s    4 posiciones/s cerca del limite (criterio del manual de Nofence)
# SUPUESTOS de modelado y DECISIONES de diseno del equipo
K = V_MAX           # SUPUESTO: retirada a velocidad de caminata ante estimulo maximo [m/s]
TAU = 2.0           # SUPUESTO: constante de tiempo de reaccion del animal [s]
V_D = V_PASTOREO    # SUPUESTO: atraccion del pasto del orden de la velocidad de pastoreo [m/s]
BANDA = 5.0         # DISENO: ancho de la banda de advertencia [m]
KP = 1.0 / BANDA    # DISENO [1/m]
KD = 0.5            # DISENO [s/m]


def linea(t=""):
    print("\n" + "=" * 70 + ("\n" + t if t else ""))


def segundo_orden(den):
    a, b, c = den
    wn = math.sqrt(c / a)
    zeta = (b / a) / (2 * wn)
    mp = 100 * math.exp(-zeta * math.pi / math.sqrt(1 - zeta ** 2)) if zeta < 1 else 0.0
    return wn, zeta, mp


def tiempo_establecimiento(t, y, banda=0.02):
    yf = y[-1]
    fuera = np.where(np.abs(y - yf) > banda * abs(yf))[0]
    return t[fuera[-1] + 1] if len(fuera) else t[0]


# ----------------------------------------------------------------------------
linea("1. FUNCIONES DE TRANSFERENCIA")
print(f"Planta (animal):  G(s) = K / [s (tau s + 1)]   K={K} m/s, tau={TAU} s")
print(f"Controlador PD:   Gc(s) = Kp + Kd s = {KP:.3f} + {KD} s   (P: Kd = 0)")
print("Medicion (GPS):   H(s) = 1 en regimen; retardo de un periodo de muestreo")
G = ([K], [TAU, 1, 0])
sist = {}
for nombre, num_c in [("P", [KP]), ("PD", [KD, KP])]:
    num_la = np.polymul(num_c, G[0]); den_la = G[1]
    den_lc = np.polyadd(den_la, num_la)
    t = np.linspace(0, 60, 6001)
    _, y = signal.step((num_la, den_lc), T=t)
    wn, z, mp = segundo_orden(den_lc)
    ts = tiempo_establecimiento(t, y)
    sist[nombre] = dict(num_la=num_la, den_lc=den_lc, t=t, y=y, ts=ts, mp=mp)
    print(f"\n[{nombre}] Lazo abierto GcG(s) = {np.round(num_la,4)} / {np.round(den_la,4)}")
    print(f"[{nombre}] Lazo cerrado X/R   = {np.round(num_la,4)} / {np.round(den_lc,4)}")
    print(f"[{nombre}] Polos: {np.round(np.roots(den_lc),4)}")
    print(f"[{nombre}] wn={wn:.4f} rad/s  zeta={z:.4f}  sobrepaso={mp:.2f}% (formula)"
          f"  max simulado={100*(y.max()-1):.2f}%  ts(2%)={ts:.2f} s  y(inf)={y[-1]:.4f}")

fig, ax = plt.subplots(figsize=(7, 3.6))
for nombre, est in [("P", "--"), ("PD", "-")]:
    d = sist[nombre]
    etq = {"P": "Control P (sobreimpulso 1,73 %, ts = 11,6 s)", "PD": "Control PD (sobreimpulso 0 %, ts = 21,3 s)"}[nombre]
    ax.plot(d["t"], d["y"], est, lw=2, label=etq)
ax.axhline(1, color="gray", lw=0.8)
ax.set_xlabel("Tiempo [s]"); ax.set_ylabel("θo / θi")
ax.set_title("Respuesta al escalón unitario en la señal de entrada (lazo cerrado)")
ax.yaxis.set_major_formatter(plt.FuncFormatter(lambda v, p: f"{v:.1f}".replace(".", ",")))
ax.grid(alpha=.3); ax.legend(); fig.tight_layout()
fig.savefig(os.path.join(OUT, "fig_escalon.png"), dpi=160); plt.close(fig)

fig, ax = plt.subplots(figsize=(5, 3.6))
for nombre, mk in [("P", "x"), ("PD", "o")]:
    p = np.roots(sist[nombre]["den_lc"])
    ax.plot(p.real, p.imag, mk, ms=9, mfc="none", mew=2, label=nombre)
ax.axvline(0, color="k", lw=.8); ax.axhline(0, color="k", lw=.8)
ax.set_title("Polos de la transferencia global (plano s)"); ax.set_xlabel("Re"); ax.set_ylabel("Im")
ax.legend(); ax.grid(alpha=.3); ax.set_xlim(-1, 0.3); ax.set_ylim(-0.6, 0.6)
fig.tight_layout(); fig.savefig(os.path.join(OUT, "fig_polos.png"), dpi=160); plt.close(fig)

# ----------------------------------------------------------------------------
linea("2. LAZO ABIERTO vs LAZO CERRADO ante la perturbacion (atraccion del pasto)")
print(f"Lazo abierto: x(t) = x0 + {V_D} t -> el error crece sin limite (rampa).")
pert = {}
for nombre, kd in [("P", 0.0), ("PD", KD)]:
    den = [TAU, 1 + K * kd, K * KP]
    t = np.linspace(0, 60, 6001)
    _, e = signal.step(([V_D], den), T=t)
    pert[nombre] = (t, e)
    print(f"[{nombre}] E(s)/Vd(s) = 1/({den[0]} s^2 + {den[1]} s + {den[2]:.3f})"
          f" -> e_ss = vd/(K Kp) = {V_D/(K*KP):.3f} m (simulado {e[-1]:.3f} m)")
print(f"Con vd = 0,25 m/s: e_ss = {0.25/(K*KP):.3f} m")
fig, ax = plt.subplots(figsize=(7, 3.6))
t = pert["P"][0]
ax.plot(t, V_D * t, ":", lw=2, label="Lazo abierto (sin realimentacion)")
ax.plot(*pert["P"], "--", lw=2, label="Lazo cerrado P")
ax.plot(*pert["PD"], "-", lw=2, label="Lazo cerrado PD")
ax.set_ylim(-0.1, 3); ax.set_xlabel("Tiempo [s]"); ax.set_ylabel("Penetración en la banda (−e) [m]")
ax.set_title(f"Perturbación constante θd = {V_D} m/s (atracción del pasto)")
ax.grid(alpha=.3); ax.legend(); fig.tight_layout()
fig.savefig(os.path.join(OUT, "fig_perturbacion.png"), dpi=160); plt.close(fig)

# ----------------------------------------------------------------------------
linea("3. TIPO DE SISTEMA Y ERROR EN ESTADO ESTABLE")
print("GcG(s) = K (Kp + Kd s) / [s (tau s + 1)] -> un polo en el origen: TIPO 1")
print("Escalon de referencia: e_ss = 0")
print(f"Rampa de referencia (a m/s): Kv = K Kp = {K*KP:.3f} 1/s -> e_ss = a/Kv = {1/(K*KP):.1f} a")

# ----------------------------------------------------------------------------
linea("4. SENSIBILIDAD a la ganancia K del animal (habituacion / aprendizaje)")
for factor in (0.5, 1.0, 2.0):
    k = K * factor
    p = np.roots([TAU, 1 + k * KD, k * KP])
    print(f"K = {k:.2f}: polos PD = {np.round(p,3)} | ganancia estatica X/R = 1 | e_ss pasto = {V_D/(k*KP):.2f} m")

# ----------------------------------------------------------------------------
linea("5. ESTABILIDAD")
a2, a1, a0 = TAU, 1 + K * KD, K * KP
print(f"Ec. caracteristica PD (sin retardo): {a2} s^2 + {a1} s + {a0:.3f} = 0")
print(f"Tabla de Routh:  s^2: {a2}  {a0:.3f} | s^1: {a1} | s^0: {a0:.3f} -> sin cambios de signo: ESTABLE")
print("Para cualquier Kp > 0 y Kd >= 0 todos los coeficientes son positivos -> estable sin retardo.")


def L(w, kp, kd, th):
    s = 1j * w
    return K * (kp + kd * s) * np.exp(-s * th) / (s * (TAU * s + 1))


def kp_critico(kd, th):
    w = np.logspace(-3, 2, 200000)

    def estable(kp):
        l = L(w, kp, kd, th)
        ph = np.unwrap(np.angle(l))
        idx = np.where(np.diff(np.sign(ph + np.pi)))[0]
        return True if len(idx) == 0 else abs(l[idx[0]]) < 1
    lo, hi = 1e-3, 100.0
    for _ in range(60):
        m = (lo + hi) / 2
        lo, hi = (m, hi) if estable(m) else (lo, m)
    return lo


print("\nCon el retardo de medicion del GPS (un periodo de muestreo, e^(-theta s)):")
crit = {}
for th in (T_LEJOS, T_CERCA):
    kp_p, kp_pd = kp_critico(0.0, th), kp_critico(KD, th)
    crit[th] = (kp_p, kp_pd)
    print(f"theta = {th} s: Kp critico P = {kp_p:.3f} 1/m ; Kp critico PD (Kd={KD}) = {kp_pd:.3f} 1/m"
          f" -> margen PD = {kp_pd/KP:.1f} veces el Kp de diseno")


def sim_retardo(kp, kd, theta, tf=80, dt=0.001):
    n = int(tf / dt); d = int(round(theta / dt))
    x = np.zeros(n); v = np.zeros(n); x[0] = 1.0
    for k in range(n - 1):
        km = max(k - d, 0)
        u = kp * x[km] + kd * v[km]
        v[k + 1] = v[k] + dt * (-v[k] - K * u) / TAU
        x[k + 1] = x[k] + dt * v[k]
    return np.arange(n) * dt, x


kc = crit[T_LEJOS][1]
fig, ax = plt.subplots(figsize=(7, 3.6))
for kp, est in [(KP, "-"), (1.0, "--"), (1.1 * kc, ":")]:
    t, x = sim_retardo(kp, KD, T_LEJOS)
    ax.plot(t, x, est, lw=1.8, label=f"Kp = {kp:.2f} 1/m")
ax.set_ylim(-4, 4); ax.set_xlabel("Tiempo [s]"); ax.set_ylabel("desvío respecto de θi [m]")
ax.set_title(f"Control PD (Kd = {KD}) con retardo de medición de 1 s (Kp crítico = {kc:.2f} 1/m)")
ax.grid(alpha=.3); ax.legend(); fig.tight_layout()
fig.savefig(os.path.join(OUT, "fig_retardo.png"), dpi=160); plt.close(fig)

print("\nFiguras guardadas en:", OUT)
