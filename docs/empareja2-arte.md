# EMPAREJA2 · Guía de revisión de las cartas

Hay 42 parejas con arte configurado en `storyCards.ts`. Esta guía usa sus identificadores de arte. Cada evento puede habilitar una selección distinta y en otro orden.

## Participación desde el QR

El servidor determina la pareja, los nombres, los códigos, la validación y los premios. El cliente aplica los retratos y escenarios cuando coinciden ambos nombres, en cualquier orden. Las parejas desconocidas conservan los recursos del evento. Si falla un retrato local se intenta recuperar la imagen del servidor.

La primera vez se muestra la ruleta de cinco segundos con Estela. Al volver tras la revelación se recuperan las cartas. El encuentro se ofrece tras la validación de la pareja en los casos de Don Quijote y Sancho Panza, y de Romeo y Julieta. Los dos móviles muestran el encuentro al recibir la confirmación. Durante la búsqueda, el segundo móvil consulta el estado cada dos segundos mientras la página está visible. Al volver del segundo plano se actualiza la sesión. Las parejas sin vídeo usan una animación de cartas. Se puede saltar o volver a reproducir el vídeo sin perder el premio. Al recuperar una sesión ya validada o con movimiento reducido, la reproducción es manual.

El rasca oculta el premio de validación hasta descubrir el 46 % de la superficie o pulsar **Ver resultado sin rascar**. El servidor conserva la decisión sobre la adjudicación y el canje. Si hay un cuestionario obligatorio tras jugar, se completa antes del rasca. El sorteo sigue su propio flujo.

## Creación de partidas

Se mantienen los seis pasos de STAND. **Home** muestra el logo y las cartas de demostración. **Registro** conserva la imagen de marca del evento. En **Juego** se puede seleccionar una pareja del borrador y probar la ruleta, introducir el código local o pulsar **Simular encuentro**. **Cuestionario** respeta el momento configurado. En **Premios** se puede rascar el premio seleccionado y revisar su canal de entrega. **Sorteo** mantiene la inscripción separada del premio de pareja. Las pruebas del editor no registran jugadores ni consumen premios.

## Criterios de aceptación

- **Personas reales y reparto de imagen real.** Usar la foto del catálogo o una referencia aportada. El rostro debe reconocerse sin leer el nombre, incluso en la fila de la ruleta. Evitar recreaciones que cambien las facciones. Revisar especialmente la expresión y los ojos.
- **Animación y cómic.** Mantener el acabado del original y su época. Respetar las diferencias entre una ilustración en tinta, un dibujo animado y un modelo 3D. Usar como referencias las parejas que ya funcionan en su estilo.
- **Encuadre.** Buscar una escala de cabeza comparable en las dos cartas, con los ojos aproximadamente al 40 % de altura y espacio para el pelo, sombrero o corona. Comprobar la foto cuadrada y el recorte más apaisado de la ruleta. Dejar libre la zona inferior donde aparece el nombre.
- **Fondo.** Compartir un lugar reconocible, luz y color dentro de cada pareja. El fondo general de STAND permanece independiente. Evitar letras y caras de fondo.
- **Nitidez.** Revisar a tamaño de ruleta, de carta y ampliado. Un recorte más grande no recupera detalle perdido. Para un recorte de 512 px con ampliación de 2×, buscar una fuente con al menos 1024 px en el lado largo y comprobar el tamaño efectivo de la cara.
- **Encuentro.** La acción debe contar cómo se reconocen y se reúnen los personajes. Mantener la apariencia de las cartas, composición legible en móvil y continuidad de caras y manos. El clip debe poder repetirse y respetar la preferencia de movimiento reducido.

## Decisiones de esta versión

| Parejas | Tratamiento |
| --- | --- |
| 5–13, 19–20, 30–31 | Conservar las imágenes aprobadas. |
| 1–4 | Conservar Mario, Shrek, Buzz y Mike. Revisar Luigi, Fiona, Woody y Sullivan con los originales reencuadrados. |
| 14, 17 | Conservar Batman y Ron. Robin y Hagrid tienen nuevos retratos. |
| 15–16, 21–23, 26, 33 | Recuperar fotos del reparto con escenarios compartidos. |
| 18 | La prueba muestra a Spider-Man con Mary Jane Watson a partir de la foto de Kirsten Dunst. El QR mantiene a Peter Parker cuando lo asigna el servidor y solo muestra a Mary Jane Watson si viene asignada. |
| 24–25 | Propuestas generadas de estilo fotográfico para Barbie y Ken, Romeo y Julieta. Revisar el parecido deseado antes de publicar. |
| 27–29 | Bella y Bestia nuevas en dibujo clásico. Mantener Aladdín y Peter Pan. Campanilla restaurada. Jasmín sigue pendiente de una imagen más nítida. |
| 32 | Mortadelo y Filemón en estilo de cómic, con la misma oficina. |
| 34 | Conservar los dos retratos de La Mancha. Reemplazar el encuentro anterior por vídeo. |
| 35–42 | Usar los retratos originales en los escenarios de cada pareja. Vigilar el detalle al ampliar las fotos de Iniesta, Vegetta777 y Willyrex. |

## Prueba local

Abrir `/preview/EMPAREJA2` y elegir el evento o pegar el enlace del QR. En los enlaces de ejemplo, sustituir `ABC123` por el código del evento y ajustar el puerto al del servidor local. La galería solo incluye las parejas con dos imágenes que se hayan podido cargar. La ruleta arranca en **Estela, 5 segundos**. Seleccionar **Ver encuentro** para ver el clip directamente o **Saltar ruleta** e introducir el código de prueba **1001**. Los clips están disponibles para [Don Quijote y Sancho](http://127.0.0.1:5173/preview/EMPAREJA2?gameId=ABC123&demo=mancha) y [Romeo y Julieta](http://127.0.0.1:5173/preview/EMPAREJA2?gameId=ABC123&demo=verona).

Para comparar las cartas, abrir [Parrales y Antonio Recio](http://127.0.0.1:5173/preview/EMPAREJA2?gameId=ABC123&personaje=Parrales) o [Spider-Man y Mary Jane](http://127.0.0.1:5173/preview/EMPAREJA2?gameId=ABC123&personaje=Mary+Jane+Watson).
