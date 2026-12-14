# Stand · Frontend

Aplicación para crear y gestionar experiencias de juego en eventos. El
organizador configura el evento y muestra su Home; los participantes acceden
desde su teléfono. El backend y la web comercial son repositorios separados:
[stand-backend](https://github.com/adrisanpu/stand-backend) y
[stand-website](https://github.com/adrisanpu/stand-website).

## Cómo encaja

```mermaid
flowchart LR
    O[Organizador] --> A[Administración]
    A --> H[Home del evento]
    P[Participante · móvil] --> C[Registro y cuestionario]
    C --> J[Escenario de juego]
    J --> X[Shell y adaptador]
    X --> R[Resultado y premios]
    A --> API[Backend · API]
    C --> API
    X --> API
    R --> API
```

La comunicación del juego con la API pasa por el shell y los adaptadores, no
por el escenario visual. El backend conserva la autoridad sobre los datos y
estados de premio.

## Puesta en marcha

Requiere **Node.js 20** y npm. Desde la raíz de este repositorio:

Use Node.js 20 (the CI version) and npm. From this repository's root:

```bash
npm ci
# Copia .env.example a .env.development.local y configura los valores de dev.
npm run dev
```

Solicita al responsable la URL de la API y el cliente y user pool de Cognito
del entorno de desarrollo. Las variables `VITE_*` llegan al navegador: no
guardes secretos en ellas ni subas archivos de entorno con credenciales.
No sobrescribas un archivo local existente.

| Comando | Uso |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Comprobación TypeScript y build de producción |
| `npm test` | Pruebas con Vitest |
| `npm run lint` | ESLint |
| `npm run preview` | Previsualizar el build local |

El CI ejecuta build, pruebas y lint en las PR hacia `dev` y `main`. El build
local no despliega la aplicación.

## Juegos y diseño

### Identidad Stand

La identidad usa «stand» en Space Grotesk 700 con el punto naranja
`#ff931f`. Los PNG transparentes compartidos con la web están en
`public/images/`: `stand-logo-dark.png` (2910 × 796, letras oscuras),
`stand-logo-light.png` (2910 × 796, letras blancas) y `stand-logo-dot.png`
(260 × 260). Usa la versión blanca sobre fondos oscuros y la oscura
sobre fondos claros; el punto identifica administración, premios y favicon.

Login, administración y páginas legales utilizan estos recursos. La
selección de logos personalizados se conserva; solo el logo predeterminado
de la plataforma cambia. Las rutas antiguas de imágenes se mantienen como
alias de la nueva identidad. Este cambio local no actualiza recursos en S3
ni despliega la aplicación.

El panel de login comparte el estilo del hero comercial: fondo claro, mosaico
inclinado y capturas en `public/images/games/` de RULETA, DRIVE, BASKET,
T1MER, EMPAREJA2 (Mario y Luigi) y STACK (pizza). Estas imágenes se copian
de la web; al renovarlas, sincroniza los seis WebP en ambos repositorios.

Los juegos desacoplados comparten registro, verificación, cuestionario,
validación, ranking y premios. El escenario permanece visible detrás de la
interfaz común; al empezar, la capa se retira para dar paso al juego.
Actualmente están registrados como módulos con overlay **T1MER, RULETA,
BASKET y DRIVE**; otros juegos mantienen su flujo existente.

T1MER sirve de ejemplo: combina un fondo renderizado de Blender con un objeto
3D ligero y mantiene el resultado en el reloj. Las vistas previas de
administración reutilizan el escenario en un marco de móvil sin registrar
intentos ni premios reales.

- [`src/core/gameRuntime/`](src/core/gameRuntime/) — contrato, registro y host.
- [`src/core/participant/`](src/core/participant/) — flujos comunes y sesión.
- [`src/games/`](src/games/) — definiciones, escenarios y adaptadores.
- [`assets/blender/`](assets/blender/) y [`public/games/`](public/games/) —
  fuentes editables y recursos web.
- [Arquitectura de juegos](docs/GAME_MODULE_ARCHITECTURE.md) — contrato y pautas visuales.
- [Playbook de integración](docs/new-game-playbook.md) — comprobaciones
  adicionales; algunos ejemplos son de flujos anteriores.

Para un juego nuevo, revisa el contrato y el ejemplo T1MER, separa el escenario
de los datos y tokens, y conecta adaptador, backend y vistas previas. Mantén
accesibilidad, movimiento reducido, recursos optimizados y licencias válidas.
No todos los cambios de frontend implican compatibilidad con el backend ya
desplegado.

## Colaboración

Trabaja en una rama descriptiva creada desde la base acordada y abre una PR
para revisión. Comprueba el diff y las pruebas antes de subir cambios. No
incluyas secretos, dependencias generadas ni archivos temporales; revisa con
el equipo cómo versionar recursos de diseño grandes.

La [referencia histórica](PROJECT_REFERENCE.md) conserva contratos y detalles
anteriores. Puede estar desactualizada: contrasta los procedimientos con el
código y el entorno antes de usarlos.
