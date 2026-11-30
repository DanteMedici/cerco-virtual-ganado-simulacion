"""
PRUEBAS AUTOMATICAS - SIMULADOR DEL CERCO VIRTUAL
Verifica que la simulacion cumpla lo que dice el informe (convencion del error, ley de control,
zonas, muestreo, pulsos, resultados teoricos) y que el tablero funcione bien (rendimiento,
memoria, reinicio, responsive, consola, exportacion).

Uso:  python pruebas.py        (tarda 2 a 4 minutos; no abre ventanas)
"""
import io
import os
import sys
import time
import contextlib

sys.argv = [sys.argv[0]]                      # modo interactivo (sin --exportar) para probar el tablero
import matplotlib
matplotlib.use("Agg")                          # sin ventanas
import numpy as np
import simulador_cerco_virtual as sm

RES = []


def prueba(grupo, nombre, ok, detalle=""):
    RES.append((grupo, nombre, bool(ok), detalle))


def correr(sim, segundos, eventos=None):
    pend = sorted((eventos or {}).items())
    with contextlib.redirect_stdout(io.StringIO()):   # el modo interactivo imprime el log por consola
        for _ in range(int(round(segundos / sm.DT))):
            while pend and sim.t >= pend[0][0] - 1e-9:
                pend.pop(0)[1](sim)
            sim.paso()


def serie(sim, clave):
    return np.array(sim.log[clave])


def nuevo(semilla=3, **kw):
    s = sm.CercoVirtual(semilla=semilla); s.L = 80.0; s.vd = 0.10; s.ubicar(70.0, 0.0)
    for k, v in kw.items():
        setattr(s, k, v)
    return s


def historial_completo(sim):
    """En modo interactivo el log guarda solo la ventana visible; para las pruebas se usa todo."""
    sim.log = {k: [] for k in sm.CLAVES}


t_inicio = time.time()

# ------------------------------------------------------------------ 1. Ley de control y convencion
G = "1. Ley de control"
s = nuevo(); historial_completo(s)
correr(s, 450, sm.EVENTOS)
e, u, up, ud = serie(s, "e"), serie(s, "u"), serie(s, "up"), serie(s, "ud")
ref, x, f_tono, t = serie(s, "ref"), serie(s, "x"), serie(s, "f"), serie(s, "t")
prueba(G, "θi = límite − 5 m", np.allclose(ref, 75.0), "θi = 75 m con límite 80 m")
prueba(G, "u siempre entre −1 y 0", u.min() >= -1 - 1e-9 and u.max() <= 1e-12, f"mín {u.min():.2f}, máx {u.max():.2f}")
prueba(G, "Zona segura (e ≥ 0): u = 0", np.all(u[e >= 0] == 0))
prueba(G, "u = saturación de Kp·e + Kd·de/dt", np.allclose(u, np.clip(up + ud, -1, 0)))
prueba(G, "Término proporcional = 0,2·e", np.allclose(up[e < 0], 0.2 * e[e < 0]))
prueba(G, "Derivativo sólo actúa al acercarse (≤ 0)", ud.max() <= 1e-12)
mt = u < 0
prueba(G, "Tono = 1000 + 3000·|u| Hz", np.allclose(f_tono[mt], 1000 + 3000 * np.abs(u[mt])),
       f"{f_tono[mt].min():.0f} a {f_tono[mt].max():.0f} Hz")

# ------------------------------------------------------------------ 2. Muestreo
G = "2. Muestreo"
s2 = nuevo(); pares = []
with contextlib.redirect_stdout(io.StringIO()):
    for _ in range(6000):
        s2.paso(); pares.append((s2.e, s2.T))
pares = np.array(pares)
prueba(G, "T = 0,25 s dentro de la banda (e < 0)", np.all(pares[pares[:, 0] < 0, 1] == 0.25))
prueba(G, "T = 1 s fuera de la banda (e ≥ 0)", np.all(pares[pares[:, 0] >= 0, 1] == 1.0))

# ------------------------------------------------------------------ 3. Resultados teoricos
G = "3. Teoría vs simulación"
m = (t >= 120) & (t < 200)
ess = (ref - x)[m].mean()
prueba(G, "Error en equilibrio ≈ −θd/(K·Kp) = −0,5 m", abs(ess + 0.5) < 0.15, f"simulado {ess:.2f} m")
m = (t >= 230) & (t < 260)
ep = (ref - x)[m].mean()
prueba(G, "Más perturbación → error más negativo", ep < ess, f"{ep:.2f} m con θd = 0,25 m/s")
m = (t >= 290) & (t < 330)
prueba(G, "Vuelve al equilibrio al quitar la perturbación", abs((ref - x)[m].mean() - ess) < 0.3,
       f"{(ref - x)[m].mean():.2f} m")
prueba(G, "No cruza el límite en el escenario base", x.max() < 80.0, f"máximo {x.max():.2f} m")
errores = {}
for hab in (0.5, 1.0, 2.0):
    z = nuevo(hab=hab); historial_completo(z); correr(z, 400)
    tz, xz = serie(z, "t"), serie(z, "x")
    errores[hab] = (75.0 - xz[tz > 150]).mean()
prueba(G, "Tabla 4: animal habituado (K bajo) → más error", errores[0.5] < errores[1.0] < errores[2.0],
       " / ".join(f"K×{k}: {v:.2f} m" for k, v in errores.items()))
z = nuevo(); historial_completo(z); correr(z, 480, {**sm.EVENTOS, 380.0: lambda q: setattr(q, "L", 60.0)})
tz, xz, rz = serie(z, "t"), serie(z, "x"), serie(z, "ref")
prueba(G, "Tipo 1: sigue un escalón en la referencia", abs((rz - xz)[tz > 440].mean()) < 1.5,
       f"error medio {(rz - xz)[tz > 440].mean():.2f} m con θi = 55 m")


def max_susto(kd):
    q = nuevo(kd=kd); historial_completo(q); correr(q, 400, {330.0: lambda w: setattr(w, "susto", 5.0)})
    tq, xq = serie(q, "t"), serie(q, "x")
    return xq[(tq > 330) & (tq < 360)].max()


p_, pd_ = max_susto(0.0), max_susto(0.5)
prueba(G, "Susto: con PD llega menos lejos que con P", pd_ < p_, f"P {p_:.2f} m / PD {pd_:.2f} m")
m = (t > 330) & (t < 336)
prueba(G, "Susto: el término derivativo actúa", ud[m].min() < -0.3, f"D mínimo {ud[m].min():.2f}")


def saltos(kp):
    q = nuevo(kp=kp); historial_completo(q); correr(q, 300)
    uu = serie(q, "u")[-4000:]
    return int(np.sum((uu[1:] < -0.9) & (uu[:-1] == 0)) + np.sum((uu[1:] == 0) & (uu[:-1] < -0.9)))


s02, s15 = saltos(0.2), saltos(1.5)
prueba(G, "Kp alto → tono todo o nada (Kp = 0,2 → gradual)", s02 == 0 and s15 > 0,
       f"saltos apagado↔máximo: {s02} con Kp 0,2 / {s15} con Kp 1,5")

# ------------------------------------------------------------------ 4. Pulso y modo escape
G = "4. Pulso y escape (Tabla 7)"
s4 = nuevo(semilla=2, vd=0.30, hab=0.05); historial_completo(s4); correr(s4, 100)
pul = serie(s4, "pulso") > 0
pt, pe = serie(s4, "t")[pul], serie(s4, "e")[pul]
prueba(G, "Pulso sólo con e ≤ −5 m", len(pe) > 0 and np.all(pe <= -5 + 0.01), ", ".join(f"{v:.1f} m" for v in pe))
prueba(G, "Al menos 2 s entre pulsos", np.all(np.diff(pt) >= 2.0), ", ".join(f"{v:.1f} s" for v in pt))
prueba(G, "3 pulsos sin respuesta → modo escape y alerta", s4.total_pulsos == 3 and s4.total_alertas == 1)
prueba(G, "En escape no hay estímulos", s4.escape and s4.u == 0.0)
s4.ubicar(70.0, 0.0); correr(s4, 5)
prueba(G, "Se rearma al volver dentro del potrero", not s4.escape)
prueba(G, "Sin pulso si el animal ya vuelve (cambio de límite)", z.total_pulsos == 0)

# ------------------------------------------------------------------ 5. Tablero (rendimiento y uso)
G = "5. Tablero"
sim = sm.CercoVirtual(); fig, dib = sm.armar_tablero(sim, figsize=(12.6, 6.3)); sm.escalar_tablero(fig, dib)
cv = fig.canvas; st = {"fondo": None}


def animar():
    for a in dib.animados:
        fig.draw_artist(a)


def al_dibujar(_):
    st["fondo"] = cv.copy_from_bbox(fig.bbox); animar()


cv.mpl_connect("draw_event", al_dibujar)
tiempos, completos = [], 0
with contextlib.redirect_stdout(io.StringIO()) as consola:
    for i in range(int(20 * 60 / 0.1)):                      # 20 minutos simulados (12 000 cuadros)
        if i == 2000: sim.pert_on = True
        if i == 2600: sim.pert_on = False
        if i == 3300: sim.susto = 5.0
        if i == 4000: sim.L = 60.0
        t0 = time.perf_counter()
        comp = dib(pasos=2)
        if comp or st["fondo"] is None:
            cv.draw(); completos += 1
        else:
            cv.restore_region(st["fondo"]); animar()
        tiempos.append(time.perf_counter() - t0)
tiempos = np.array(tiempos) * 1000
prueba(G, "Cuadro promedio muy por debajo de 100 ms", tiempos.mean() < 30,
       f"promedio {tiempos.mean():.1f} ms, mediana {np.median(tiempos):.1f} ms")
prueba(G, "No se pone más lento con el tiempo", np.median(tiempos[-1000:]) < 1.5 * np.median(tiempos[1000:2000]),
       f"minuto 2: {np.median(tiempos[1000:2000]):.1f} ms → minuto 20: {np.median(tiempos[-1000:]):.1f} ms")
prueba(G, "Memoria acotada (historial de 2 minutos)", len(sim.log["t"]) <= int(1.15 * sm.VENTANA / sm.DT),
       f"{len(sim.log['t'])} muestras tras 20 minutos")
prueba(G, "Pocos redibujos completos", completos < 0.02 * len(tiempos), f"{completos} de {len(tiempos)} cuadros")
lineas_consola = [l for l in consola.getvalue().splitlines() if l.startswith("t=")]
prueba(G, "Consola: una línea por segundo", abs(len(lineas_consola) - 20 * 60) <= 2, f"{len(lineas_consola)} líneas en 20 min")
campos = ("θi=", "θo=", "f=", "e=", "P=", "D=", "u=", "Hz", "θd=")
prueba(G, "Consola: muestra las 6 señales, P y D", all(c in lineas_consola[-1] for c in campos), lineas_consola[-1][:60] + "…")
fs0 = dib.textos[0][0].get_fontsize()
fig.set_size_inches(9.4, 6.25); sm.escalar_tablero(fig, dib); fs1 = dib.textos[0][0].get_fontsize()
fig.set_size_inches(19, 10.5); sm.escalar_tablero(fig, dib); fs2 = dib.textos[0][0].get_fontsize()
prueba(G, "Responsive: las letras se ajustan a la ventana", fs1 < fs0 < fs2, f"{fs1:.1f} / {fs0:.1f} / {fs2:.1f} pt")
sim.reset()
prueba(G, "Reiniciar vuelve a t = 0 y limpia el historial", sim.t == 0 and len(sim.log["t"]) == 0)

# ------------------------------------------------------------------ informe
print("\nRESULTADO DE LAS PRUEBAS\n" + "=" * 100)
grupo_ant = None
for g, n, ok, det in RES:
    if g != grupo_ant:
        print(f"\n{g}"); grupo_ant = g
    print(f"  [{'OK' if ok else 'FALLA'}] {n}" + (f"  ({det})" if det else ""))
total, bien = len(RES), sum(r[2] for r in RES)
print("\n" + "=" * 100 + f"\n{bien} de {total} pruebas correctas   ({time.time() - t_inicio:.0f} s)")
sys.exit(0 if bien == total else 1)
