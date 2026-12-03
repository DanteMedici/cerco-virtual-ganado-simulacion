# Cerco virtual para ganado — Simulador web de control en lazo cerrado

Trabajo Final Integrador de **Teoría de Control / Tecnologías para la Automatización** (UTN FRBA, comisión K-4572, Prof. Omar Oscar Civale).  
**Autores:** Medici Dante (213.878-5) y Escobar Karlene (203.589-3).

- **Simulador en vivo (Vercel):** https://cerco-virtual-ganado-simulacion.vercel.app/
- **Repositorio (GitHub):** https://github.com/DanteMedici/cerco-virtual-ganado-simulacion.git

Aplicación web interactiva en **HTML, CSS y JavaScript puro** (sin dependencias ni instalaciones) que simula en tiempo real el lazo cerrado de un collar electrónico de cerco virtual para ganado, integrando las especificaciones técnicas reales del hardware del collar, vista isométrica 3D, las 6 señales del lazo, análisis de umbral de falla, plano complejo *s*, subsistema energético real, enlace LoRa y exportación en alta resolución.

---

## Cómo ejecutarlo

1. **En línea (recomendado):** abrir [https://cerco-virtual-ganado-simulacion.vercel.app/](https://cerco-virtual-ganado-simulacion.vercel.app/) desde cualquier navegador.
2. **En forma local:** abrir directamente [`index.html`](index.html) haciendo doble clic (sin servidor ni instalaciones).
3. **Enlaces directos a escenas del TFI (opcional):**
   - Tablero en el instante del susto (**Figura 7**, `t = 334,0 s`): `index.html?preset=escenario_tfi&t=334`
   - Vista completa del reporte de las 6 señales (**Figura 6**, `0–520 s`): `index.html?preset=escenario_tfi&t=520&view=reporte6`

---

## Stack de hardware modelado (hojas de datos del TFI)

| Subsistema | Componente | Especificaciones incorporadas |
|---|---|---|
| **Receptor GNSS** | `u-blox NEO-6M` | Banda L1 (`1575,42 MHz`), `2,5 m` CEP (`2,0 m` con **SBAS** seleccionable), exactitud de velocidad `0,1 m/s` usada directo en `de/dt`, muestreo `1 Hz` ($e \ge 0\text{ m}$) y `4 Hz` ($e < 0\text{ m}$, dentro del máx. `5 Hz`), `2,7–3,6 V` (`3,3 V` reg.), `−40 °C a 85 °C`. |
| **Microcontrolador** | `Nordic nRF52832` | ARM Cortex-M4F a `64 MHz`, `3,3 V` regulados (`1,7–3,6 V`). Ejecuta en el borde (Edge Computing, Capa 3) el filtro $\alpha\text{-}\beta$, el cálculo de $e(k) = \theta_i - f(k)$ y el control PD por zonas. |
| **Actuador acústico** | `Same Sky CPT-1495CI-300` | Transductor piezoeléctrico IP67 excitado por PWM entre `1 kHz` y `4 kHz` según $f_{\text{tono}} = 1000 + 3000 \cdot |u|$ ($f_{\text{res}} = 4{,}25\text{ kHz}$, $10\text{ V}_{\text{p-p}}$ vía etapa excitadora, `84 dB` a `10 cm`). |
| **Etapa elevadora / pulso** | `Analog Devices LT3750` + criterio Nofence AS / IEC 60335-2-76 | Controlador flyback de carga de capacitor (`3–24 V`), pines digitales `CHARGE` y `DONE` comandados por el MCU. Descarga pulsada $\le 0{,}2\text{ J}$ ($\ge 1{,}5\text{ kV}$ en electrodos), confirmación 2 de 3 con $e \le -5\text{ m}$, `3 s` de tono máximo avanzando hacia afuera, espera de `2 s` entre pulsos y modo `ESCAPE` tras 3 pulsos (rearme al volver `> 1 m` dentro del potrero). |
| **Energía** | `Panasonic NCR18650B` + `Voltaic Systems P124` | Celda Li-ion `3,6 V` nominal (`3,0–4,2 V`), `3350 mAh` típica / `3250 mAh` mínima. Panel solar monocristalino IPX7 `1,2 W`, `6 V` nominales, eficiencia `> 22%`. Balance real en `mW`, `mA`, `V`, `mAh` y autonomía estimada según clima (*Soleado / Nublado / Lluvia*). |
| **Conectividad** | `Semtech SX1276 LoRa` | Enlace radio LoRa hacia gateway del establecimiento (`168 dB` presupuesto de enlace, `+20 dBm` TX, `−148 dBm` sensibilidad, `9,9 mA` RX), transmisión diferida al servidor cada `8,1–9,4 min` (fuera del lazo de tiempo real) y alerta inmediata ante `ESCAPE`. |

---

## Modelo de control simulado

Respeta exactamente la nomenclatura y ecuaciones del informe (Tablas 1 a 7):

- **Límite virtual y referencia:** escala operativa del tablero $X_{\text{lím}} \in [30, 100]\text{ m}$ ($\theta_i = X_{\text{lím}} - 5\text{ m} \in [25, 95]\text{ m}$), subconjunto acotado del dominio general de la Tabla 1 del TFI ($X_{\text{lím}} > 5\text{ m}$, $\theta_i > 0\text{ m}$).
- **Realimentación GNSS ($f = H \cdot \theta_o$):** receptor `u-blox NEO-6M` con exactitud radial $\text{CEP} = 2{,}5\text{ m}$ ($2{,}0\text{ m}$ con SBAS), $\sigma_v = 0{,}1\text{ m/s}$ y filtro $\alpha\text{-}\beta$ ($\alpha = 0{,}3$).
- **Muestreo adaptativo por zonas ($T$):** $T = 1{,}0\text{ s}$ (`1 Hz`) en zona segura ($e \ge 0\text{ m}$) y $T = 0{,}25\text{ s}$ (`4 Hz`) dentro de la banda ($e < 0\text{ m}$). Su conmutación obedece exclusivamente a la zona del lazo, nunca a batería ni clima.
- **Controlador PD por zonas:** $u = \text{clip}(K_p \cdot e + K_d \cdot \min(de/dt, 0), -1, 0)$ con $K_p = 0{,}20\text{ m}^{-1}$ y $K_d = 0{,}50\text{ s/m}$; tono PWM $f_{\text{tono}} = 1000 + 3000|u|\text{ Hz}$.
- **Proceso (animal):** $\tau \cdot \frac{dv}{dt} + v = K \cdot u + \theta_d$ con $\tau = 2{,}0\text{ s}$, $K = 1{,}00\text{ m/s}$ y paso fijo de integración `DT = 0,05 s`.

---

## Funcionalidades principales

- **Vista del potrero (`Rotar 90°`):** diorama isométrico 3D con zonas en el suelo (segura, banda de 5 m y exterior), geovalla GPS proyectada en $X_{\text{lím}}$, enlace satelital GNSS (`1 Hz` / `4 Hz` o desconectado en lazo abierto), bovino con collar solar, ondas sonoras, pulso eléctrico, marcador GNSS + círculo CEP y trayectoria.
- **Tablero de las 6 señales en tiempo real:** $\theta_i$ (con $X_{\text{lím}}$), $\theta_o$, $f$, $e = \theta_i - f$, $u$ (con $u_P$, $u_D$, frecuencia en Hz y pulsos) y $\theta_d$.
- **Control de tiempos y escenarios del TFI:** pausa/reanudar, velocidades **×1 / ×2 / ×5 / ×10**, modo **Lazo cerrado / Lazo abierto**, botones **Ubicar 70 m**, **Mover cerco (−20 m)**, **Reiniciar**, audio Web Audio del buzzer y 5 presets (*Ideales (base)*, *Escenario completo (Fig. 6)*, *Pulsos y ESCAPE (Tabla 7)*, *$K_p$ alto + retardo (Fig. 5)*, *Lazo abierto (Fig. 4)*).
- **Selector de tipo de entrada en referencia $\theta_i(t)$:** permite aplicar **Escalón** (unitario de $1\text{ m}$ o salto configurable $\Delta X_{\text{lím}}$), **Rampa** (velocidad constante $a$ en $\text{m/s}$, con cálculo teórico $e_{ss} = a/K_v$) o **Parábola** (aceleración constante $a$ en $\text{m/s}^2$, $e_{ss} \to \infty$), con sentido seleccionable (*Achicar (−)* hacia adentro / *Agrandar (+)* hacia afuera).
- **Panel de análisis en 4 pestañas:**
  1. **Contención teórica:** análisis 1D puramente informativo (sin badges predictivos de falla) de la curva de contención en banda sonora (velocidad vs. duración) y tablas de referencia con botón *Probar*. En vivo, **ESCAPE / FALLA** solo se activa al completar los 3 pulsos eléctricos sin respuesta.
  2. **Estabilidad (Plano *s*):** polos P vs. PD en vivo, $\zeta$, $M_p$, $t_s$ y $K_{p,\text{crít}}$ con retardo de muestreo GNSS.
  3. **Entorno e IoT:** clima (*Soleado / Nublado / Lluvia*), selector **SBAS (NEO-6M)**, arboleda con obstrucción GNSS, efecto manada sin collar, degradación por batería baja, modelo energético real `NCR18650B + Voltaic P124` (tensión, `mAh`, balance en `mW`/`mA`, desglose por módulo y autonomía), estados `CHARGE`/`DONE` del `LT3750`, enlace `Semtech SX1276 LoRa` y fichas técnicas resumidas del collar.
  4. **Exportar y Log:** exportación en alta resolución con fondo blanco a **PNG HD** (**6 señales 2200×1720**, **Potrero**, **Umbral de falla 1400×900**, **Plano *s* 1400×900**), **CSV** (Excel UTF-8) y bitácora **TXT / JSON**.

---

## Estructura del repositorio

| Ruta | Contenido |
|---|---|
| `index.html` | Interfaz principal del tablero, controles y 4 pestañas analíticas |
| `styles.css` | Estilos responsivos y tipografía técnica |
| `js/modelo.js` | Modelo matemático del lazo, especificaciones `HARDWARE`, presets, energía real, estabilidad y umbral de falla |
| `js/renderer3d.js` | Motor de diorama isométrico 3D en pixel-art |
| `js/graficos.js` | Gráficos en Canvas 2D de las 6 señales, mapa de umbral y plano *s* |
| `js/audio_export.js` | Sintetizador Web Audio del buzzer y exportadores HD (PNG fondo blanco / CSV / TXT / JSON) |
| `js/app.js` | Bucle de tiempo fijo (`DT = 0,05 s`), enlaces directos por URL y lógica de controles |
| `figuras/` | Figuras del informe en alta resolución (Figuras 2–7, capturas y telemetría CSV) |
