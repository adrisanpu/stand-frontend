# Guía de Arquitectura de Juegos Independientes (Stand CRM + Blender/Web)

Esta guía define el contrato, la separación de responsabilidades y el flujo de producción de activos 2D/3D (Blender + Web ligera) para crear juegos visualmente avanzados que se integren sin fricción con el CRM de **Stand**.

---

## 1. Filosofía: CRM desacoplado del escenario del juego

En Stand, la capa de plataforma y CRM es compartida. Los módulos de escenario
desacoplados registrados actualmente son T1MER, RULETA, BASKET, DRIVE, CROSS, EMPAREJA2, LETRAS, STACK e IMPOSTOR; otros
juegos conservan sus flujos existentes:

| Capa | Responsable | Qué contiene |
|---|---|---|
| **Plataforma / CRM** (`src/core/participant/`, `src/core/gameRuntime/`) | Equipo de plataforma | Registro, verificación de email, consentimientos/Kivly, cuestionarios (`ParticipantQuiz`), código de validación del jugador, ranking/premios previos (`OverlayPreplayCard`), envío seguro de puntuación, premios nativos (`NativePrizeClaims`), notificación de premio y recuperación de sesión. |
| **Adaptador de plataforma** (`src/games/<juego>/<juego>Adapter.ts`) | Integración | Traduce el resultado puro del motor de juego a llamadas de `publicApi`, gestiona `playerToken`, reintentos y recuperación de estado del servidor. |
| **Escenario visual del juego** (`src/games/<juego>/*Stage.tsx` + escena 3D/2D) | Diseñador / Dev del juego | Fondo, modelo 3D/renders de Blender, animaciones, iluminación, HUD y mecánica visual. **Nunca importa `publicApi`, `playerToken` ni componentes de registro/premios.** |

### Flujo de experiencia del participante (`OverlayGameHost`)

1. **Fondo vivo desde el primer segundo**: el escenario del juego se monta a pantalla completa (`100dvh`) detrás de las capas comunes desde el inicio.
2. **Capas comunes**: registro, cuestionario y contenido previo al juego (código de validación, ranking, premios y botón **Jugar**, cuando correspondan) se superponen a la escena con una presentación neutra y minimalista.
3. **Transición a juego**: al pulsar **Jugar**, la capa superior desaparece con animación (instantánea si `prefers-reduced-motion: reduce`) y el jugador entra directamente al escenario para pulsar **EMPEZAR**.
4. **Resultado y premios**: al completar el intento, el adaptador registra la puntuación en el backend y se muestra la hoja de resultado/premios, que el jugador puede **minimizar** para ver la animación final del escenario y **reabrir** en cualquier momento.

Los premios se presentan centrados en la parte superior de la pantalla,
en un bloque que ocupa el 25 % de la altura de la pantalla (o del marco de previsualización),
en una franja compacta transparente con miniatura, nombre y condición, sin fondo,
borde, sombra de tarjeta, pastilla de categoría, encabezado, contador, flechas ni puntos.
La secuencia muestra uno cada dos segundos con un fundido cruzado de 500 ms y un
desplazamiento suave, manteniendo la altura del bloque estable entre premios.
Permite pausar mediante un control accesible visible al recibir foco; con movimiento
reducido no anima la transición. Solo el modelo activo anima su vista 3D.
Comparten el scroll con el formulario o resultado; nunca flotan sobre ellos.
El idioma queda pequeño arriba a la derecha. Los premios tienen imágenes adaptativas
de hasta 160 px, nombres de 18 px y condiciones de 14 px sin mayúsculas forzadas.
El contenido empieza justo debajo de los premios, sin un espaciador vertical.
En el registro, el logo ampliado (hasta 480 px de ancho, limitado por el formulario,
y 320 px de alto, con altura automática para no dejar huecos) precede al progreso,
el email y el botón Continuar. Se mantiene la misma composición en los pasos previos,
resultados y vistas previas de administración, tanto en modo claro como oscuro.
El requisito de Instagram no se muestra en el registro, el contenido previo ni las
promociones del participante. Solo aparece en «Tus premios» cuando hay un premio
reservado en estado `instagram_required`; al comprobar el seguimiento se actualizan
los premios y se habilita su entrega. Cuando el servidor indica `instagramDm`
en STACK, BASKET, DRIVE o CROSS, el participante abre el chat personalizado y envía **PREMIO**.
Si aún no sigue la cuenta, comprueba de nuevo con «Ya sigo» en Instagram.
Al regresar se actualiza la lista sin volver a verificar desde el navegador.
Tras la verificación, el QR de Stand también aparece en la web aunque falle
el DM. El canje físico sigue siendo único. Kivly conserva su flujo web.
En **Configuración de partida > Registro** se puede subir un logo específico para estas
capas; si no existe se muestra el logo del juego, no el logo general de la cuenta.
Los PNG, JPG y WebP deben tener al menos 960 px en su lado más largo; también se
admiten SVG escalables. El límite es de 5 MB.
Durante la carga inicial y la recuperación de sesión se muestra únicamente un
estado neutro de carga, sin montar la tarjeta antigua antes de conocer el juego.

---

## 2. Contrato de módulo de juego (`v1.0`)

Todos los juegos desacoplados implementan `StandaloneGameModule` definido en `src/core/gameRuntime/contract.ts`:

```ts
export const GAME_MODULE_CONTRACT_VERSION = '1.0' as const

export type PrizeOutcome = 'pending' | 'won' | 'lost' | 'not_applicable'

export type GameStagePhase =
  | 'overlay_locked'
  | 'ready'
  | 'playing'
  | 'submitting'
  | 'finished'

export interface GameStageProps<TConfig = Record<string, unknown>, TResult = unknown> {
  contractVersion: '1.0'
  phase: GameStagePhase
  paused: boolean
  reducedMotion: boolean
  theme: GameStageTheme
  player: GamePlayerSummary | null
  config: TConfig
  result: TResult | null
  prizeOutcome: PrizeOutcome
  submissionError?: string | null
  onReady?: () => void
  onStart?: () => void
  onComplete: (result: TResult) => void
  onRetrySubmit?: () => void
  onStageError?: (error: Error) => void
}
```

### Reglas estrictas de aislamiento

- Un componente `Stage` **NO** debe importar `publicApi`, `playerSession`, `JoinForm`, `ParticipantQuiz` ni `NativePrizeClaims`.
- Un `Stage` recibe únicamente `player` con `{ displayName, profilePicUrl, validationCode }` (nunca `playerToken`, email ni teléfono).
- Mientras `paused === true` o `phase === 'overlay_locked'`, la escena puede mostrar animación ambiental suave, pero **no debe iniciar la partida ni aceptar clics de juego**.
- Todo módulo debe registrarse en `src/core/gameRuntime/registry.ts` (ver `src/games/t1mer/module.ts`, `src/games/ruleta/module.ts` y `src/games/index.ts`).

### Módulos registrados actualmente

- **`CROSS`** (`src/games/cross/`): cruces 3D por saltos, con un intento por participante y ranking por metros. Cada nueva fila máxima suma un metro; colisión o quedarse atrás termina el recorrido. Comparte el adaptador de distancia de DRIVE, con configuración independiente `settings.cross = { configVersion: '1', character, scenario }`. El administrador fija un personaje de seis y un escenario (`barcelona` o `salamandra`) por separado; el servidor toma una instantánea al empezar. No hay selección de jugador ni rutas locales de SUDORÍN.

- **`T1MER`** (`src/games/t1mer/`): `usesOverlayShell: true`, `showValidationCodeInOverlay: true`, `showRankingInOverlay: true`.
- **`RULETA`** (`src/games/ruleta/`): `usesOverlayShell: true`, `showValidationCodeInOverlay: true`, `showRankingInOverlay: false` (sin ranking; premios por casilla verificados por backend).
- **`BASKET`** (`src/games/basket/`): `usesOverlayShell: true`, `showValidationCodeInOverlay: true`, `showRankingInOverlay: true` (30 s, 1 intento autoritativo en servidor, aro en movimiento, celebración visual en pista que nunca implica premio).
- **`DRIVE`** (`src/games/drive/`): `usesOverlayShell: true`, `showValidationCodeInOverlay: true`, `showRankingInOverlay: true` (conducción 3D *endless* por la costa de Barcelona con ciclo atardecer→noche estilo Vice City, velocidad progresiva con tope, límites laterales que impiden salir de la carretera, puntuación en metros enteros, 1 único intento por participante y recuperación local ante recarga).
- **`EMPAREJA2`** (`src/games/empareja2/`): `usesOverlayShell: true`, `showValidationCodeInOverlay: true`, `showRankingInOverlay: false` (emparejamiento físico presencial sin puntuación ni ranking; dos tarjetas 3D blancas con bordes redondeados en Three.js sobre fondo marfil minimalista con sombras suaves; antes de asignar personaje, ambas tarjetas rotan sincronizadas parejas reales del catálogo público sanitizado `GET /v2/public/events/{id}/catalog` con paginación acotada y CORS en S3; tras asignar, muestra siempre ambos personajes con zoom animado por toque/teclado y dock de validación con código propio inmutable + código de pareja y recuperación de estado y premios verificables en servidor).
- **`LETRAS`** (`src/games/letras/`): `usesOverlayShell: true`, `showValidationCodeInOverlay: true`, `showRankingInOverlay: false` (reemplazo con corte directo de `L3TRAS`, sin puntuación, sin ranking y sin temporizador; mecánica colectiva presencial donde 1 móvil introduce los códigos de 4 dígitos del grupo —incluido el propio— para completar la palabra objetivo de 1 a 40 letras; escenario híbrido original con fondo WebP de mesa de madera con luz cálida y escena 3D en Three.js de álbum de cromos de fútbol abierto con palabra en grande, huecos interactivos donde los cromos pegados muestran únicamente la letra y reverso flotante 3D del cromo propio con letra y código; branding de cliente limitado a `logo` + `primaryColor`/`accentColor` únicamente en escenario/cromos mientras la capa común mantiene la paleta fija de Stand; activos generados de forma 100 % original sin marcas ni licencias de terceros).
- **`STACK`** (`src/games/stack/`): `usesOverlayShell: true`, `showValidationCodeInOverlay: true`, `showRankingInOverlay: true` (apilado 3D en Three.js con los 3 skins `blocks`, `pizza` y `baklava`, materiales PBR con iluminación suave adaptada a cada skin y fondos WebP ligeros propios; conserva intactas la mecánica, el único intento validado en servidor por repetición de `placements`, el ranking con vecinos sin etiqueta «Tú», los premios verificables y Kivly; controles táctiles, botón `COLOCAR` y teclado `Espacio`/`Enter`/`P`/`Esc`, pausa y `reducedMotion`).
- **`IMPOSTOR`** (`src/games/impostor/`): `usesOverlayShell: true`, `showValidationCodeInOverlay: true`, `showRankingInOverlay: false` (deducción social presencial multironda moderada por staff, sin puntuación ni ranking; escenario híbrido original con sala de investigación contemporánea en WebP y expediente 3D en Three.js con tarjeta privada cerrada por defecto que se abre/cierra manualmente por toque, clic o teclado `Enter`/`Espacio`; cierre automático al cambiar de ronda o al ocultar la pestaña, sin cierre automático al cambiar de turno dentro de la misma ronda; la palabra y el rol nunca se montan en el DOM ni se pintan en texturas GPU mientras el expediente está cerrado; identidad visual fija sin logos/skins de cliente; hoja de resultado minimizable que separa victoria de ronda de `prizeOutcome` verificable en backend y continúa automáticamente al iniciar la siguiente ronda).

### Apariencia de la capa común (paleta fija + modo claro/oscuro)

- Todos los juegos aplican la paleta fija por defecto de Stand CRM (`DEFAULT_STAND_PALETTE`), ignorando colores personalizados históricos guardados en eventos antiguos (sin borrar datos históricos del backend).
- En **Configuración de partida > Registro**, los juegos desacoplados (`hasOverlayGameModule(gameType)`) exponen un selector de **Modo de la capa común** (`Oscuro` por defecto / `Claro`) que cambia la apariencia de `OverlayGameHost` (`data-overlay-theme="dark" | "light"`), manteniendo el logo del cliente y el idioma por defecto del evento. El aspecto del panel de administración permanece independiente.

---

## 3. Desenlace verificable de premios (`prizeOutcome`)

Un juego **nunca** debe adivinar si el jugador ganó o perdió mirando únicamente su puntuación local. El backend emite `prizeOutcome` de forma verificable en `GET /v2/public/events/{id}/me`:

- **`won`**: el backend ha emitido al menos un premio nativo para el jugador. (En `T1MER`: bomba desactivada, luz verde, LEDs en verde).
- **`lost`**: el evento está cerrado (`isActive = false`, `lifecycleState = 'inactive'`), la liquidación de premios de ese ciclo ha concluido (`nativeSettledCycle == closeCycle`) y no hay sorteos pendientes sin archivar. (En `T1MER`: explosión estilizada segura, luz de impacto).
- **`pending`**: el evento sigue activo, está cerrándose o hay premios/sorteos aún por resolver. (En `T1MER`: estado de espera controlado, nunca se muestra explosión).
- **`not_applicable`**: el juego no tiene premios configurados. (En `T1MER`: resultado neutro con el tiempo registrado).

Mientras el jugador permanece en la pantalla de resultado, `NativePrizeClaims` actualiza el estado periódicamente y notifica cambios de `prizeOutcome` al escenario en tiempo real.

---

## 4. Flujo de trabajo Blender + Web ligera

**CROSS y premios compartidos:** el panel de resultados consulta `/v2/public/events/{id}/me` y presenta una cápsula por tanda de adjudicaciones nuevas (Stand `available`/`delivered`, Kivly `confirmed`). Un estado agregado `won` no identifica tandas. La animación se puede omitir; no sortea, reserva ni canjea nada. Solo se guardan identificadores de adjudicación ya presentados por evento y jugador, nunca tokens de canje. Si se bloquea el almacenamiento, la deduplicación solo dura mientras el panel esté montado.

### Estructura de archivos por juego

```text
stand-frontend/
├── assets/
│   └── blender/
│       └── <juego>/
│           ├── build_<juego>_assets.py   # Script reproducible (opcional pero recomendado)
│           ├── <juego>-device.blend      # Fuente editable en Blender (versionada)
│           └── <juego>-backdrop.blend    # Escenario/fondo editable en Blender
└── public/
    └── games/
        └── <juego>/
            ├── <juego>-device.glb        # Modelo 3D optimizado para WebGL (Three.js)
            └── <juego>-backdrop.webp     # Render 2D ligero del entorno
```

### Premisas para el diseñador 3D (barra libre visual, ejecución ligera)

1. **Híbrido recomendado (Render + Hero 3D)**:
   - Renderiza el entorno complejo (sala, arquitectura, luces volumétricas, sombras suaves) como fondo **WebP** estático o en capas (`1080×1920` o `720×1280` vertical móvil).
   - Exporta solo el objeto protagonista interactivo en **glTF 2.0 binario (`.glb`)** para animarlo en tiempo real con Three.js y superponerle pantallas dinámicas (`CanvasTexture`).
2. **Nomenclatura de nodos interactivos**:
   - Nombra las mallas que el código necesita controlar (por ejemplo `TimerScreen` en `t1mer-device.glb` para proyectar el contador LED dinámico).
   - Mantén el pivote centrado y escala real en metros (`Apply Scale / Rotation`).
3. **Presupuesto de rendimiento móvil**:
   - **GLB total por juego**: objetivo `< 1 MB`, máximo estricto `5 MB`.
   - **Fondo WebP**: objetivo `< 200 KB`, máximo estricto `1 MB`.
   - **Geometría**: `< 25k` triángulos para el objeto protagonista; `1–3` materiales PBR ligeros; evitar refracciones costosas o sombras dinámicas en tiempo real si se pueden hornear (*bake*).
   - **Referencia medida en el piloto `T1MER`**:
     - `public/games/t1mer/t1mer-device.glb`: **337 584 bytes**
     - `public/games/t1mer/t1mer-backdrop.webp`: **23 618 bytes**
     - Total: **361 202 bytes**. Las cifras pueden cambiar al regenerar activos.
4. **Personalización por cliente (skins / branding)**:
   - Lee `theme.primary`, `theme.accent` y `theme.background` para teñir luces, acentos del HUD o etiquetas del modelo sin tener que recompilar el CRM.
   - Si un cliente necesita un modelo/fondo exclusivo, basta con pasar una ruta de variante en `config` o en el tema del evento.
5. **Fallback y limpieza obligatorios**:
   - Por defecto, si WebGL no está disponible (navegador antiguo, contexto perdido o entorno de test), el `Stage` debe degradar limpiamente a un fallback 2D/CSS completamente jugable.
   - **Excepción documentada en `RULETA`**: por decisión de producto explícita, `RULETA` no ofrece fallback 2D cuando WebGL 2 falla o se pierde el contexto; muestra un mensaje claro con botón **Reintentar 3D** y preserva siempre cualquier resultado ya confirmado por el servidor (completando el flujo de premios sin atrapar al participante).
   - **Excepción documentada en `BASKET`**: por decisión de producto explícita, `BASKET` tampoco ofrece fallback 2D jugable cuando WebGL falla o se pierde el contexto; muestra un aviso con botón **Reintentar 3D** mientras el reloj oficial de 30 s del intento sigue avanzando de forma independiente al bucle WebGL y envía automáticamente el intento al finalizar (evitando reiniciar o regalar intentos).
   - **Excepción documentada en `DRIVE`**: por decisión de producto explícita, `DRIVE` no ofrece fallback 2D jugable cuando WebGL falla o se pierde el contexto (`webglcontextlost`). Si ocurre durante una partida activa, pausa la simulación preservando la distancia exacta alcanzada y muestra un aviso accesible con botón **Reintentar 3D**. Además, la distancia entera en metros (`0..1_000_000`) se reporta desde el cliente sin validación *anti-cheat* por repetición en servidor (la interfaz nunca promete validación *anti-cheat*), y recargar el navegador durante un intento cierra el intento enviando la última distancia persistida localmente (o lo consume sin permitir reintento si no existen datos locales).
   - **Excepción documentada en `EMPAREJA2`**: por decisión de producto explícita, `EMPAREJA2` no ofrece fallback 2D cuando WebGL falla o se pierde el contexto (`webglcontextlost`); bloquea la experiencia completa por encima de todas las capas (registro, cuestionario, juego y resultado/premios) mediante `OverlayGameHost.graphicsBlocked` con botón **Reintentar 3D**, conservando el formulario y re-sincronizando con el servidor al recuperarse el contexto 3D.
   - **Excepción documentada en `LETRAS`**: por decisión de producto explícita, `LETRAS` no ofrece fallback 2D jugable cuando WebGL falla o se pierde el contexto (`webglcontextlost`); bloquea la experiencia completa por encima de todas las capas mediante `OverlayGameHost.graphicsBlocked` con botón **Reintentar 3D**. Al recuperarse el 3D, consulta primero el estado autoritativo en el servidor (`GET /v2/public/events/{id}/me`): si la palabra ya figura validada/completada, conserva ese resultado y premios intactos sin reiniciar nunca; solo si había una palabra incompleta en progreso invoca el reinicio explícito en servidor (`reset`), y si la comprobación o el reinicio fallan mantiene el bloqueo activo con mensaje explícito y botón de reintento.
   - **Excepción documentada en `STACK`**: por decisión de producto explícita, `STACK` no ofrece fallback 2D jugable cuando WebGL 2 falla o se pierde el contexto (`webglcontextlost`); pausa la simulación y muestra un aviso accesible con botón **Reintentar 3D** que reengancha el renderer a la misma sesión en memoria (`StackSceneSession`: motor, piezas apiladas y cámara) sin consumir ni reiniciar el intento y preservando cualquier resultado ya confirmado en servidor.
   - **Excepción documentada en `IMPOSTOR`**: por decisión de producto explícita, `IMPOSTOR` no ofrece fallback 2D jugable cuando WebGL falla o se pierde el contexto (`webglcontextlost`); bloquea la experiencia completa por encima de todas las capas (registro, cuestionario, código, expediente y resultado/premios) mediante `OverlayGameHost.graphicsBlocked` con botón **Reintentar 3D**, conservando los datos/sesión y re-sincronizando el estado de ronda y premios con el servidor al recuperarse el contexto 3D.
   - **CROSS**: la escena procedural usa geometrías agrupadas. WebGL es obligatorio: si no está disponible no se consume el intento; si se pierde, **Reintentar 3D** reconstruye los recursos sin reiniciar la simulación. Al recargar se reconcilia la última distancia guardada con el servidor, sin segundo intento. Cerrar la pestaña no garantiza el envío inmediato. Se valida el rango de metros, no se reproducen los movimientos en servidor.
   - Al desmontarse el componente, liberar `renderer`, geometrías, materiales y texturas (`dispose()`).

---

## 5. Previsualizaciones aisladas en Admin

Las vistas previas del panel de administración (`src/core/admin/PlayableGamePreview.tsx`) reutilizan exactamente el mismo `Stage` del juego con un adaptador local simulado:
- **Cero llamadas a `publicApi`** y cero emisión de premios reales.
- En `CROSS`, `CrossPreview` usa el mismo escenario, borrador de personaje/escenario, resultado y presentación de cápsulas con datos simulados. La vista de formulario monta el escenario bloqueado. No se persiste ni el intento ni el historial de cápsulas de prueba.
- En `T1MER`, la previsualización permite probar el cronómetro completo y alternar entre los 4 estados de `prizeOutcome` (`pending`, `won`, `lost`, `not_applicable`) para revisar las animaciones.
- En `RULETA`, la previsualización reutiliza `RuletaStage` con `createLocalRuletaPreviewAdapter`, simula giros repetidos, stock restante por premio enlazado, estado sin premios (`NoPrizesAvailable`), reinicio de stock y los 4 estados de `prizeOutcome`.
- En `BASKET`, la previsualización reutiliza `BasketStage` con `useLocalBasketPreviewController` (sin llamadas a `publicApi` ni escritura en `localStorage`), permite lanzar canastas durante 30 s, reiniciar la prueba y simular los 4 estados de `prizeOutcome`.
- En `DRIVE`, la previsualización reutiliza `DriveStage` con `useLocalDrivePreviewController` (sin llamadas a `publicApi`, sin escritura en `localStorage` y sin emisión de premios reales), permite conducir indefinidamente, reiniciar la prueba y alternar los 4 estados simulados de `prizeOutcome`.
- En `EMPAREJA2`, la previsualización reutiliza `Empareja2Stage` con `createLocalEmpareja2PreviewAdapter` (sin llamadas a `publicApi`, sin escritura en `localStorage` ni premios reales), permite alternar rotación previa a asignación vs tarjetas asignadas, probar la validación local de dos códigos (`1000` / `1001`) con simulación de respuestas (`ok`, `wrong_pair`, `network`, `ambiguous`) y los 4 estados simulados de `prizeOutcome`; además `ParticipantPhonePreview` renderiza el escenario real sanitizado detrás del formulario en modo overlay.
- En `LETRAS`, la previsualización reutiliza `LetrasStage` con `createLocalLetrasPreviewAdapter` (sin llamadas a `publicApi`, sin escritura en `localStorage`/`sessionStorage` ni premios reales), ofrece chips clicables con los códigos simulados del grupo (`1000`, `1001`, …) para pegar cromos en el álbum 3D, reiniciar la palabra o la prueba y alternar los 4 estados simulados de `prizeOutcome`.
- En `STACK`, la previsualización reutiliza `StackStage` con `useLocalStackPreviewController` (sin llamadas a `publicApi`, sin escritura en `localStorage`/`sessionStorage` ni premios reales), permite apilar con el skin configurado (`blocks`, `pizza`, `baklava`), jugar otra vez o reiniciar la prueba y alternar los 4 estados simulados de `prizeOutcome`.
- En `IMPOSTOR`, la previsualización reutiliza `ImpostorStage` e `ImpostorParticipantResult` con simulación local pura (sin llamadas a `publicApi`, sin `localStorage`/`sessionStorage` ni premios reales), permitiendo probar validación, sala de espera, jugador/impostor/fuera de ronda, apertura/cierre manual del expediente 3D, turnos, votación, resultado, siguiente ronda y los 4 estados simulados de `prizeOutcome`; además `ParticipantPhonePreview` renderiza el escenario sanitizado detrás del formulario en modo overlay.

---

## 6. Accesibilidad y licencias

- **Movimiento reducido**: respeta siempre `reducedMotion` (`prefers-reduced-motion: reduce`), sustituyendo animaciones bruscas o sacudidas por transiciones suaves o instantáneas (en `BASKET`, desactiva los pulsos luminosos, partículas y el `+1` animado al encestar).
- **Semántica y lectura**: mantén controles accesibles (`button`, `role="timer"`, contraste suficiente en el HUD) aunque el objeto principal se renderice en WebGL.
- **Limitación documentada de accesibilidad en `BASKET`**: por decisión de producto para conservar intacta la mecánica competitiva actual, el lanzamiento en `BASKET` se realiza únicamente mediante gesto de arrastre/deslizamiento (*swipe*) con ratón o pantalla táctil desde la zona del balón; no incluye controles alternativos por teclado o botón de disparo.
- **Licencias de activos**: todos los modelos `.blend`, texturas y sonidos deben ser originales o de licencia libre comercial verificada (CC0 / MIT / creación propia), o bien contar con autorización expresa y documentada del titular. No incluir marcas registradas ni material con derechos de autor sin licencia documentada.
  - **`public/games/ruleta/ruleta-backdrop.webp`** (1080×1920, 88.8 KB): fondo editorial de tapete verde derivado de fotografía de referencia aportada y autorizada expresamente por el titular del proyecto; la ruleta 3D (`src/games/ruleta/ruletaScene.ts`) es geometría procedural original en Three.js.
  - **`public/games/basket/basket-backdrop.webp`** (900×1600, 52.3 KB): fondo original de pabellón cubierto de baloncesto inspirado en fotografía de referencia aportada y autorizada expresamente por el usuario; el tablero acrílico, aro, red, balón e iluminación reactiva 3D (`src/games/basket/basketScene.ts`) son geometría procedural original en Three.js.
  - **`public/games/drive/drive-backdrop.webp`** (900×1600, 32.7 KB) y **`public/images/drive-logo.png`** (4.3 KB): fondo costero original de atardecer en Barcelona con inspiración Vice City e icono creados a partir de la fotografía de referencia de descapotable clásico aportada y autorizada expresamente por el usuario; el descapotable, carretera costera, skyline de Barcelona (Sagrada Família, torres de la Vila Olímpica, Hotel W, palmeras) y obstáculos 3D (`src/games/drive/driveScene.ts`) así como los efectos de sonido sintetizados (`src/games/drive/driveAudio.ts`, sin música y con botón silenciar) son originales y procedurales.
  - **`EMPAREJA2`**: la geometría 3D de las tarjetas blancas con bordes redondeados, sombras suaves y fondo marfil (`src/games/empareja2/empareja2Scene.ts`) es procedural y original en Three.js; las ilustraciones de personajes provienen del catálogo existente de cada evento en `StandProdEmpareja2CharBucket` servidas por URL firmada sanitizada (`GET /v2/public/events/{id}/catalog`) y el branding usa únicamente el logo del cliente ya configurado.
  - **`STACK`**: los 3 fondos ligeros **`public/games/stack/stack-blocks-backdrop.webp`** (15.9 KB), **`public/games/stack/stack-pizza-backdrop.webp`** (24.6 KB) y **`public/games/stack/stack-baklava-backdrop.webp`** (19.3 KB) son fondos originales generados específicamente para Stand CRM (sin derechos de terceros), y las piezas 3D PBR (`blocks`, `pizza`, `baklava` en `src/games/stack/stackVisuals.ts` y `src/games/stack/stackScene.ts`) son geometría y texturas procedurales originales en Three.js.
  - **`IMPOSTOR`**: el fondo original de sala de investigación contemporánea **`public/games/impostor/impostor-backdrop.webp`** (900×1600, **7 822 bytes** / ~7,6 KB, generado de forma reproducible por `assets/impostor/build_impostor_backdrop.py`) y la carpeta/expediente 3D (`src/games/impostor/impostorScene.ts`, <1 000 triángulos, 4 materiales PBR ligeros, sin sonido) son 100 % originales para Stand CRM y no reutilizan activos legados ni material de terceros.
