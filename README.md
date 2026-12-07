# MoonLut

Plataforma de juegos educativos en línea para sesiones con infancias y juventudes. Funciona en el navegador del celular o la computadora, sin instalar nada y sin cuentas.

## Juegos

**Piso que se cae.** La plataforma se divide en zonas de respuesta y cada zona en losas pequeñas. Al acabar el tiempo caen las zonas incorrectas y también las losas agrietadas, aunque estén en la respuesta correcta. Obstáculos opcionales: barra giratoria (hay que saltarla) y resortes.

**Muro que avanza.** Plataforma delgada y flotante. Un muro con una puerta por respuesta avanza hacia el grupo; al revelar, solo la puerta correcta queda abierta y el muro empuja al abismo a los demás.

**Cuadro apretado.** Un solo cuadrado, a propósito más chico de lo que el grupo necesita (su tamaño se ajusta al número de personas), con paredes que cambian en cada pregunta y estorban el paso.

**Piso de lava.** Una isla de salida rodeada de lava, piedras y repisas flotantes, una por respuesta. Hay que saltar para llegar; quien cae a la lava vuelve a la isla. Al revelar, solo la repisa correcta queda a flote.

- **Quien dirige** abre `/anfitrion`, sube su banco de preguntas en Excel y obtiene un código de 4 letras.
- **Participantes** entran a la página principal y escriben solo el código.
- Antes de empezar personalizan su personaje (piel, playera, pantalón, cabeza, espalda, cara y apodo). Cuando quien dirige pulsa "Empezar partida", tienen **10 segundos** para terminar. Si alguien llega tarde, también tiene 10 segundos antes de entrar.
- Los personajes **chocan entre sí** y se pueden **empujar** (botón "Empujar" o tecla E) con 3 segundos de recarga. Quien dirige puede apagar los empujones.
- Controles: flechas del teclado, espacio para saltar, E para empujar y 1-4 para gestos. En computadora hay un botón para cambiar a joystick y moverse arrastrando con el ratón. También se puede tocar el piso para caminar hasta ahí. En la pantalla de personalización ya se puede caminar y saltar para practicar.
- Modos: "Todos juegan" (quien cae vuelve en la siguiente) y "Último en pie".

### Banco de preguntas en Excel

Descarga la plantilla desde el panel (`/plantilla-preguntas.xlsx`). Columnas:

| Pregunta | A | B | C | D | Correcta | Tiempo | Explicación | Escenario |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Texto (hasta 160 caracteres) | Respuesta | Respuesta | Opcional | Opcional | A, B, C o D | 5 a 60 s, opcional | Opcional | Piso, Muro, Cuadro o Lava (opcional) |

Para verdadero/falso usa solo A y B. Si una pregunta tiene otro escenario que la anterior, el grupo cambia de plataforma al terminar la ronda.

## Cuidado de participantes

- No se piden correos, fotos ni datos personales; no hay chat de texto, solo gestos.
- Los apodos pasan por un filtro de palabras; quien dirige puede cambiar apodos, sacar a alguien y cerrar la sala.
- Nada se guarda en el servidor: al cerrar la sala se borra todo.

## Correr en tu computadora

```bash
npm install
npm start          # http://localhost:3000  (panel: /anfitrion)
npm test           # en otra terminal: prueba con 15 jugadores simulados
```

## Publicar en Render (plan gratuito)

El archivo `render.yaml` ya trae la configuración. En Render: **New → Blueprint**, elige este repositorio y confirma. Cada cambio que se sube a `main` se publica solo.

En el plan gratuito el servidor se duerme tras 15 minutos sin uso y tarda cerca de un minuto en despertar: abre el panel unos minutos antes de cada sesión.

## Estructura

```
server/   servidor Node (salas, física, rondas, WebSocket)
shared/   constantes compartidas con el navegador
public/   páginas, estilos y código del juego (Three.js)
test/     pruebas automáticas
```
