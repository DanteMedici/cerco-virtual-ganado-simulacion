# Cerco virtual para ganado — Simulador web de control en lazo cerrado

Trabajo Final Integrador de **Teoría de Control / Tecnologías para la Automatización** (UTN FRBA, comisión K-4572, prof. Omar Civale).  
**Autores:** Medici Dante (213.878-5) y Escobar Karlene (203.589-3).

- **Simulador en vivo (Vercel):** https://cerco-virtual-ganado-simulacion.vercel.app/
- **Repositorio (GitHub):** https://github.com/DanteMedici/cerco-virtual-ganado-simulacion.git

Aplicación web interactiva en **HTML, CSS y JavaScript puro** (sin dependencias ni instalaciones) que simula en tiempo real el lazo cerrado de un collar de cerco virtual para ganado, con vista isométrica 3D, las 6 señales del lazo, análisis de umbral de falla, plano complejo *s*, entorno físico y exportación profesional de datos e imágenes.

---

## Cómo ejecutarlo

1. **En línea (recomendado):** abrir [https://cerco-virtual-ganado-simulacion.vercel.app/](https://cerco-virtual-ganado-simulacion.vercel.app/) desde cualquier navegador.
2. **En forma local:** abrir directamente [`index.html`](index.html) haciendo doble clic (sin servidor ni instalaciones).

---

## Modelo de control simulado

Respeta exactamente la nomenclatura y ecuaciones del informe:

- **Límite virtual y referencia:** $X_{\text{lím}} \in [30, 100]\text{ m}$, señal de entrada $\theta_i = X_{\text{lím}} - 5\text{ m}$.
- **Realimentación GNSS ($f = H \cdot \theta_o$):** receptor u-blox NEO-6M con exactitud radial $\text{CEP} = 2{,}5\text{ m}$, $\sigma_v = 0{,}1\text{ m/s}$ y filtro $\alpha\text{-}\beta$ ($\alpha = 0{,}3$).
- **Muestreo adaptativo por zonas ($T$):** $T = 1{,}0\text{ s}$ en zona segura ($e \ge 0\text{ m}$) y $T = 0{,}25\text{ s}$ dentro de la banda ($e < 0\text{ m}$). Su conmutación obedece exclusivamente a la proximidad/zona del lazo, nunca a batería ni clima.
- **Señal de error:** $e = \theta_i - f$
  - $e \ge 0\text{ m}$: **Zona segura** (sin actuación).
  - $-5\text{ m} < e < 0\text{ m}$: **Banda de advertencia sonora** (tono gradual).
  - $e \le -5\text{ m}$: **Zona de pulso** (habilita pulso solo si el animal sigue avanzando hacia afuera, $de/dt < 0$).
  - **Falla del sistema (error inadmisible / pérdida de contención):** se registra únicamente al entrar en modo **`ESCAPE`** (3 pulsos sin retorno) o al cruzar el límite sin realimentación en **lazo abierto**.
- **Controlador PD por zonas:** $u = \text{clip}(K_p \cdot e + K_d \cdot \min(de/dt, 0), -1, 0)$ con $K_p = 0{,}2\text{ m}^{-1}$ y $K_d = 0{,}5\text{ s/m}$; tono del buzzer $f_{\text{tono}} = 1000 + 3000|u|\text{ Hz}$.
- **Protocolo de pulsos y `ESCAPE`:** pulso ($\le 0{,}2\text{ J}$) tras confirmación 2 de 3 con $e \le -5\text{ m}$, 3 s a tono máximo y avance hacia afuera; período refractario de 2 s; tras 3 pulsos sin respuesta pasa a modo **`ESCAPE`** (estímulos apagados y alerta al productor), rearmándose al volver 1 m dentro del potrero.
- **Proceso (animal):** $\tau \cdot \frac{dv}{dt} + v = K \cdot u + \theta_d$ con $\tau = 2{,}0\text{ s}$, $K = 1{,}0\text{ m/s}$ y paso fijo de integración `DT = 0,05 s`.

---

## Funcionalidades principales

- **Vista del potrero (`Rotar 90°`):** terreno en bloque recortado, zonas diferenciadas en el suelo (segura, banda de 5 m y exterior), geovalla GPS proyectada a ras del suelo en $X_{\text{lím}}$ (sin vallado físico), enlace satelital GNSS activo vs. desconectado según el modo de lazo, bovino articulado con collar solar y LED de estado, ondas sonoras, pulso eléctrico, marcador GNSS + círculo CEP y trayectoria.
- **Tablero de las 6 señales en tiempo real:** $\theta_i$ (con $X_{\text{lím}}$), $\theta_o$, $f$, $e = \theta_i - f$, $u$ (con $u_P$, $u_D$ y pulsos) y $\theta_d$.
- **Control de tiempos y presets del TFI:** pausa/reanudar, velocidades **×1 / ×2 / ×5 / ×10**, modo **Lazo cerrado / Lazo abierto** y presets en 1 clic (*Ideales*, *Escenario Fig. 6*, *Pulsos y ESCAPE*, *$K_p$ alto con retardo*, *Lazo abierto*).
- **Controles de perturbación ($\theta_d$) y susto:** sliders en vivo de amplitud y duración para pasto exterior y corridas, más parámetros $X_{\text{lím}}$, `CEP`, $K_p$, $K_d$, $K$ y $\tau$.
- **Análisis en 4 pestañas:**
  1. **Umbral de falla:** evaluación instantánea del evento configurado, mapa interactivo (velocidad vs. duración) y tabla comparativa con botón *Probar*.
  2. **Estabilidad (Plano *s*):** polos P vs. PD en vivo, $\zeta$, $M_p$, $t_s$ y $K_{p,\text{crít}}$ con retardo de muestreo GNSS.
  3. **Entorno e IoT:** clima (*Soleado / Nublado / Lluvia*), arboleda con obstrucción GNSS (multiplicador de `CEP` parametrizable), efecto manada sin collar, balance solar/batería Li-ion y umbral de degradación (etiquetados como *supuestos del simulador* y ajustables en vivo), más separación OT (Capas 1–3, $T$ solo por zona) vs. IT (Capas 4–6 con latencia de 8,1–9,4 min).
  4. **Exportar y Log:** exportación directa a **CSV** (Excel UTF-8), **PNG** del potrero 3D, **Reporte PNG 1600×1250** de las 6 señales, mapa de umbral PNG y bitácora en **TXT / JSON**.
- **Audio opcional del buzzer (Web Audio API):** silenciado por defecto; sintetiza en vivo $f_{\text{tono}} \in [1000, 4000]\text{ Hz}$.

---

## Estructura del repositorio

| Ruta | Contenido |
|---|---|
| `index.html` | Interfaz principal del tablero y pestañas analíticas |
| `styles.css` | Estilos responsivos y tipografía técnica |
| `js/modelo.js` | Modelo matemático del lazo, presets, estabilidad y umbral de falla |
| `js/renderer3d.js` | Motor de diorama isométrico 3D en pixel-art |
| `js/graficos.js` | Gráficos en Canvas 2D de las 6 señales, mapa de umbral y plano *s* |
| `js/audio_export.js` | Sintetizador Web Audio del buzzer y exportadores CSV / PNG / TXT / JSON |
| `js/app.js` | Bucle de tiempo fijo (`DT = 0,05 s`) y enlace de controles |
| `figuras/` | Figuras del informe |
