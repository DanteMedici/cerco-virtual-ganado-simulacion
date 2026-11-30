"""
ESCENARIO DEL INFORME - CERCO VIRTUAL PARA GANADO
Corre sin ventana el escenario descrito en el TP y guarda, en la carpeta figuras/escenario/,
una captura del tablero en cada momento clave y un resumen con los valores de las senales.

Eventos del escenario (los mismos que se describen en el informe):
   0 s    el animal parte de 70 m, en la zona segura, y camina hacia la pastura exterior
 200 s    la pastura exterior se vuelve mas atractiva (θd pasa de 0,10 a 0,25 m/s)
 260 s    la atraccion vuelve a su valor normal (0,10 m/s)
 330 s    susto: corrida hacia afuera a 1 m/s durante 5 s
 380 s    el productor achica el potrero desde la aplicacion (limite de 80 m a 60 m)
Caso extremo aparte: un animal que casi no responde al sonido (pulsos y modo escape).

Uso:  python escenario_tp.py
"""
import os
import sys

sys.argv = [sys.argv[0], "--exportar"]          # el simulador corre sin ventana
import numpy as np
import matplotlib.pyplot as plt
import simulador_cerco_virtual as sim_mod

AQUI = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(AQUI, "figuras", "escenario")
os.makedirs(OUT, exist_ok=True)

EVENTOS = dict(sim_mod.EVENTOS)
EVENTOS[380.0] = lambda z: setattr(z, "L", 60.0)

# momentos a capturar: (tiempo [s], nombre del archivo, titulo)
# condicion: "tono" = esperar a que el collar este emitiendo tono; "pulso" = esperar a que haya un pulso nuevo;
#            "escape" = esperar el modo escape; None = capturar en ese instante
CAPTURAS = [
    (50.0, "1_transitorio", "Regimen transitorio: el animal entra en la banda", "tono"),
    (190.0, "2_equilibrio", "Estado estable (equilibrio)", "tono"),
    (250.0, "3_perturbacion", "Perturbacion: pastura mas atractiva", "tono"),
    (320.0, "4_reequilibrio", "Vuelta al equilibrio", "tono"),
    (334.0, "5_susto", "Susto: actua el termino derivativo", None),
    (395.0, "6_cambio_limite", "Cambio de limite desde la aplicacion (escalon)", None),
    (500.0, "7_nuevo_equilibrio", "Nuevo equilibrio con el limite en 60 m", "tono"),
]


def correr_con_capturas(s, fin, eventos, capturas, prefijo=""):
    fig, dibujar = sim_mod.armar_tablero(s)
    pend = sorted(eventos.items())
    caps = sorted(capturas)
    resumen = []
    pasos_cuadro = 4
    pulsos_previos = 0
    while s.t < fin - 1e-9:
        while pend and s.t >= pend[0][0] - 1e-9:
            pend.pop(0)[1](s)
        dibujar(pasos=pasos_cuadro)
        while caps and s.t >= caps[0][0] - 1e-9:
            cond = caps[0][3]
            if cond == "tono" and not s.u < -0.15:
                break
            if cond == "pulso" and not s.total_pulsos > pulsos_previos:
                break
            if cond == "escape" and not s.escape:
                break
            t_c, nombre, titulo, _ = caps.pop(0)
            pulsos_previos = s.total_pulsos
            fig.suptitle(f"{titulo}  (t = {s.t:.0f} s)", fontsize=12, weight="bold")
            fig.savefig(os.path.join(OUT, prefijo + nombre + ".png"), dpi=100)
            fig.suptitle("")
            f_tono = 1000 + 3000 * abs(s.u) if s.u < 0 else 0
            resumen.append(f"{prefijo}{nombre} | t = {s.t:6.1f} s | limite = {s.L:4.0f} m | θi = {s.L - 5:4.0f} m | "
                           f"θo = {s.L + s.d_borde:6.2f} m | f = {s.L + s.d_borde_med:6.2f} m | e = {s.e:6.2f} m | "
                           f"P = {s.up:5.2f} | D = {s.ud:5.2f} | u = {s.u:5.2f} | tono = {f_tono:4.0f} Hz | "
                           f"θd = {s.perturbacion():4.2f} m/s | pulsos = {s.total_pulsos} | {s.estado}")
    plt.close(fig)
    return resumen


def media(lg, a, b, clave):
    t = np.array(lg["t"]); m = (t >= a) & (t < b)
    return float(np.array(lg[clave])[m].mean())


if __name__ == "__main__":
    # ---- escenario principal
    s = sim_mod.CercoVirtual(semilla=3); s.L = 80; s.vd = 0.10; s.ubicar(70.0, 0.0)
    resumen = correr_con_capturas(s, 520.0, EVENTOS, CAPTURAS)
    lg = s.log
    t = np.array(lg["t"]); x = np.array(lg["x"]); ref = np.array(lg["ref"])
    e_real = ref - x
    resumen.append("")
    resumen.append("Errores medios (e = θi − θo, posicion real):")
    for a, b, txt in [(120, 200, "Equilibrio"), (230, 260, "Perturbacion (θd = 0,25 m/s)"),
                      (290, 330, "Reequilibrio"), (440, 520, "Nuevo equilibrio (limite 60 m)")]:
        m = (t >= a) & (t < b)
        resumen.append(f"  {txt:32s} {a:3d}-{b:3d} s: {e_real[m].mean():6.2f} m")
    m = (t > 330) & (t < 360)
    resumen.append(f"  Susto: posicion maxima {x[m].max():.2f} m (limite 80 m)")
    m = (t > 380) & (t < 520)
    resumen.append(f"  Cambio de limite: el animal queda dentro de 56 m (1 m dentro de θi = 55 m) desde t = "
                   f"{t[m][np.where(x[m] <= 56.0)[0][0]]:.1f} s" if np.any(x[m] <= 56.0) else "  no vuelve")
    resumen.append(f"  Pulsos en todo el escenario: {s.total_pulsos}; escapes: {s.total_alertas}")

    # grafico final de las 6 senales del escenario completo
    sim_mod.ZONAS[:] = [(200, 260, "pasto mas atractivo"), (330, 335, "susto"), (380, 381, "limite 80→60 m")]
    sim_mod.graficos_finales(s, os.path.join(OUT, "senales_escenario_completo.png"))

    # ---- caso extremo: animal que casi no responde al sonido
    s2 = sim_mod.CercoVirtual(semilla=2); s2.L = 80; s2.vd = 0.30; s2.hab = 0.05; s2.ubicar(70.0, 0.0)
    caps2 = [(30.0, "8_pulso", "Caso extremo: animal que casi no responde al sonido (pulso)", "pulso"),
             (77.0, "9_escape", "Caso extremo: 3 pulsos sin respuesta (modo escape)", "escape")]
    resumen.append("")
    resumen += correr_con_capturas(s2, 100.0, {}, caps2)
    pul = [l for l in s2.consola if "PULSO" in l or "ESCAPE" in l]
    resumen.append(f"  Caso extremo: pulsos = {s2.total_pulsos}, alertas de escape = {s2.total_alertas}")
    resumen += ["  " + l for l in pul[:6]]

    with open(os.path.join(OUT, "resumen_escenario.txt"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(resumen))
    print("\n".join(resumen))
    print("\nCapturas guardadas en", OUT)
