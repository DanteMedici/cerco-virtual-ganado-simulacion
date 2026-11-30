# Cerco virtual para ganado: simulación del sistema de control

Trabajo Final Integrador de **Teoría de Control** (UTN FRBA, comisión K-4572, prof. Omar Civale).
Integrantes: Medici Dante (213.878-5) y Escobar Karlene (203.589-3)


Este repositorio tiene el programa que simula y verifica en tiempo real el sistema de control de lazo cerrado de un collar de cerco virtual para ganado. También tiene el programa con los cálculos del informe (funciones de transferencia, respuesta, error y estabilidad).

## Qué se necesita para ejecutarlo

- **Python 3.9 o superior** ([python.org](https://www.python.org/downloads/)). En Windows, al instalarlo, tildar **"Add Python to PATH"**.
- Las bibliotecas **numpy**, **matplotlib** y **scipy** (scipy solo la usa `analisis_control.py`).

Para instalar las bibliotecas, abrir una terminal en la carpeta del repositorio y ejecutar:

```bash
pip install -r requirements.txt
```

Si `pip` no se reconoce en Windows: `py -m pip install -r requirements.txt`.

## Modelo que se simula

- Error: **e = θi − f**, con θi = límite − 5 m y f = la coordenada de mayor magnitud medida por el receptor GNSS.
- Proceso (animal): **τ·dv/dt + v = K·u + θd**, con τ = 2 s y K = 1 m/s.
- Controlador PD por zonas: **u = Kp·e + Kd·de/dt**, con Kp = 0,2 m⁻¹ y Kd = 0,5 s/m, saturado entre −1 y 0. Sólo actúa cuando e < 0.
- Muestreo cada 1 s fuera de la banda y cada 0,25 s dentro de ella.
- Pulso (≤ 0,2 J): con e ≤ −5 m confirmado en 2 de 3 mediciones, tono al máximo durante 3 s y el animal sigue avanzando; 2 s entre pulsos; después de 3 pulsos pasa a modo escape y se rearma al volver 1 m dentro del potrero.

## Cómo ejecutar las simulaciones

| Comando | Qué hace |
|---|---|
| `python simulador_cerco_virtual.py` | Abre el **tablero de control en tiempo real** |
| `python simulador_cerco_virtual.py --liviano` | Igual, para computadoras lentas: dibuja menos cuadros por segundo y deja más procesador libre para los controles |
| `python simulador_cerco_virtual.py --exportar` | Corre sin ventana el escenario *equilibrio → perturbación → vuelta al equilibrio*, guarda los gráficos en `figuras/` y el registro del tablero en `figuras/tablero_log.txt` |
| `python escenario_tp.py` | Corre el escenario completo del informe (equilibrio, perturbación, susto, cambio de límite y un caso extremo con pulsos) y guarda una captura del tablero en cada momento clave en `figuras/escenario/`, junto con un resumen de valores |
| `python pruebas.py` | Corre 32 pruebas automáticas (ley de control, zonas, muestreo, pulsos, resultados teóricos, rendimiento y consola) y muestra cuáles pasan. Tarda 2 a 4 minutos |
| `python analisis_control.py` | Calcula las funciones de transferencia, los polos, la respuesta, el error en estado estable, la tabla de Routh y el efecto del retardo del receptor GNSS, y guarda los gráficos en `figuras/` |

En Mac o Linux usar `python3` en lugar de `python`; en Windows, si `python` no se reconoce, usar `py`.

## El tablero de control

A la izquierda está el potrero visto desde arriba: el límite virtual (rojo), la banda de advertencia de 5 m (naranja), la aguada, la pastura que atrae al animal, el animal y su posición medida por el receptor GNSS.

A la derecha están las **6 señales del lazo**, que se actualizan en tiempo real:

1. **Señal de entrada θi:** el valor de referencia (inicio de la banda de advertencia, 5 m antes del límite).
2. **Señal de salida θo:** la posición real del animal (variable controlada).
3. **Señal de realimentación f:** la posición que mide el receptor GNSS, con su error de medición y filtrada.
4. **Señal de error e = θi − f:** positiva o nula en la zona segura y negativa cuando el animal entra en la banda (metros que se adentró, con signo menos).
5. **Controlador u = Kp·e + Kd·de/dt:** la línea naranja es la acción de control total (entre −1 y 0); su valor absoluto |u| define el tono del buzzer (f_tono = 1000 + 3000·|u|, de 1 a 4 kHz). Además se dibujan por separado sus dos términos:
   - **Proporcional Kp·e** (azul, a trazos): crece a medida que el animal se adentra en la banda.
   - **Derivativo Kd·de/dt** (rojo, punteado): aparece cuando el animal se acerca rápido al límite y adelanta la acción, por ejemplo durante un susto. Si el animal está quieto o se aleja, vale 0.

   Los triángulos rojos son los pulsos. Debajo de los gráficos se muestra el cálculo en el instante actual, por ejemplo `u = Kp·e + Kd·de/dt = −0,52 + −0,36 -> u = −0,88`.
6. **Perturbación θd:** la atracción del pasto y los sustos.

Además, la consola muestra una línea por segundo con los valores de las señales.

El tablero es *responsive*: al abrirse ocupa casi toda la pantalla, y si se agranda o achica la ventana, las letras y los marcadores se ajustan al nuevo tamaño. Para que no se trabe, en cada cuadro sólo se redibujan las curvas y los textos que cambian.

### Controles

**Deslizadores:**
- Límite.
- Ruido del receptor GNSS (CEP).
- **Kp** y **Kd**, las ganancias del controlador proporcional-derivativo.
- Atracción del pasto.
- Respuesta del animal: menos de 1 es un animal habituado y más de 1, uno más reactivo.

**Botones:**
- **Pausa** y **Reiniciar**. En pausa, el botón se pone verde y dice *Seguir*.
- **Mover cerco (−20 m):** cambia la referencia en escalón, como si el productor achicara el potrero desde la app.
- **Perturb. pasto ON/OFF:** hace que la pastura exterior sea más atractiva (+0,15 m/s). Cuando está activada, el botón se pone verde y dice *ON*.
- **Asustar (5 s):** el animal corre hacia afuera sin responder a los estímulos. Mientras dura, el texto de estado muestra la cuenta regresiva del susto.

### Prueba sugerida: equilibrio → perturbación → vuelta al equilibrio

1. Dejar correr la simulación hasta que el animal llegue a la banda y se estabilice cerca de su inicio (equilibrio).
2. Presionar **Perturbación pasto ON/OFF**: el error se vuelve más negativo, |u| aumenta y el animal se estabiliza un poco más adentro de la banda.
3. Volver a presionar el botón: el sistema vuelve al equilibrio anterior.
4. Probar **Asustar** (se ve cómo el término derivativo reacciona a la corrida), **Mover cerco** y subir **Kp** (con valores altos aparecen oscilaciones por el retardo de medición).

## Archivos

| Archivo | Contenido |
|---|---|
| `simulador_cerco_virtual.py` | Simulación en tiempo real y tablero de control |
| `escenario_tp.py` | Escenario del informe con capturas por evento |
| `pruebas.py` | Pruebas automáticas de la simulación |
| `analisis_control.py` | Cálculos del informe |
| `diagrama_bloques.py` | Diagrama de bloques |
| `resultados_analisis.txt` | Salida de `analisis_control.py` |
| `figuras/` | Gráficos y registro completo del tablero |
| `requirements.txt` | Bibliotecas necesarias |

## Parámetros del modelo

El código marca cada parámetro según su origen:
- **DATO:** sale de una fuente citada en el informe, como la hoja de datos del receptor GNSS u-blox NEO-6M o el manual de Nofence.
- **DISEÑO:** es una decisión del equipo.
- **SUPUESTO:** es un supuesto de modelado y no una medición, como la constante de tiempo del animal τ = 2 s.
