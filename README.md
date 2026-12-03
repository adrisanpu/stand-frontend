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
    J --> X[Flujo de participante]
    X --> R[Resultado y premios]
    A --> API[Backend · API]
    C --> API
    X --> API
    R --> API
```

El frontend utiliza la API pública para las sesiones y acciones del
participante; el backend conserva la autoridad sobre los datos y premios.

## Puesta en marcha

Requiere **Node.js 20** y npm. Desde la raíz de este repositorio:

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

Los juegos comparten componentes de registro, cuestionarios, ranking y premios.
Las experiencias móviles se conectan mediante `ParticipantShell`; el Home del
evento usa el canvas compartido. El catálogo incluye T1MER, RULET4, STACK,
BASKET y otros juegos definidos en `src/games/index.ts`.

- [`src/core/participant/`](src/core/participant/) — flujos comunes y sesión.
- [`src/games/`](src/games/) — definiciones y experiencias de juego.
- [Playbook de integración](docs/new-game-playbook.md) — pasos frontend y backend.
- [Interfaz del operador](docs/operator-game-ui.md) — Home y diseño.

Para un juego nuevo, sigue el playbook y coordina las interfaces con backend.
Mantén accesibilidad, recursos optimizados y licencias válidas. Hay trabajo en
curso para desacoplar más los escenarios; no forma parte de esta rama todavía.

## Colaboración

Trabaja en una rama descriptiva creada desde la base acordada y abre una PR
para revisión. Comprueba el diff y las pruebas antes de subir cambios. No
incluyas secretos, dependencias generadas ni archivos temporales; revisa con
el equipo cómo versionar recursos de diseño grandes.

La [referencia histórica](PROJECT_REFERENCE.md) conserva contratos y detalles
anteriores. Puede estar desactualizada: contrasta los procedimientos con el
código y el entorno antes de usarlos.
