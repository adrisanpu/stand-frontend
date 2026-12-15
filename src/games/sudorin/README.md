# SUDORÍN · Cruces de Barcelona (Prototipo Local)

Prototipo jugable 100 % local y aislado dentro de `stand-frontend/src/games/sudorin/`.
No modifica `stand-backend` ni ninguno de los juegos existentes de Stand CRM.

## Rutas locales (servidor Vite en `http://localhost:5173`)

| Pantalla | URL local | Uso |
| :--- | :--- | :--- |
| **Móvil del jugador** (selector → juego → máquina → QR) | `http://localhost:5173/sudorin` | Flujo principal en vertical `9:16` (`432 × 768` escalado por vecino más próximo) |
| **Semilla fija de prueba + modo demo** | `http://localhost:5173/sudorin?seed=prueba-taxi&demo=1` | Cruce determinista del taxi + selector demo para forzar las 5 categorías |
| **Alias explícito de evento** | `http://localhost:5173/sudorin?alias=Joan` | Usa un alias concreto sin formulario previo |
| **Pantalla grande 16:9 (ranking en directo)** | `http://localhost:5173/sudorin/ranking` | Clasificación pública de solo lectura, actualizada en tiempo real por `BroadcastChannel` y `localStorage` |
| **Terminal de canje del personal** | `http://localhost:5173/sudorin/canje` | Escáner QR con cámara (`jsQR`), buscador manual, stock en vivo, generador demo de 5 categorías y «Confirmar entrega» |
| **Vale individual (destino del QR del premio)** | `http://localhost:5173/sudorin/vale/<voucherId>` | Ficha de solo lectura del resultado; abrirla o escanearla nunca consume el vale |
| **Escena de comparación artística a `28 m`** | `http://localhost:5173/sudorin/escena-28m` | Cámara fija y tráfico pausado con botones «Ocultar Sudorín», «Desplazar taxi» y resoluciones (`?clean=1` sin barra) |

## Dónde editar cada configuración

- **Catálogo editable de los 5 personajes (nombres, bromas, modelos 3D, animaciones):**
  `stand-frontend/src/games/sudorin/characterCatalog.ts` y `stand-frontend/src/games/sudorin/voxelModels.ts`
- **Parámetros de movimiento, saltos, umbrales, inactividad y curva de dificultad:**
  `stand-frontend/src/games/sudorin/gameConfig.ts` (`GAMEPLAY_CONFIG` y `DIFFICULTY_CURVE`)
- **Pesos de sorteo, stock inicial, condiciones de descuento, pullas de «Nada» y texto literal del «Reto»:**
  `stand-frontend/src/games/sudorin/gameConfig.ts` (`PRIZE_CATALOG_CONFIG`, `NADA_TAUNTS`, `CONFIGURED_CHALLENGE_TEXT`)
- **Paleta calibrada del atardecer barcelonés y resolución por defecto (`432 × 768`):**
  `stand-frontend/src/games/sudorin/palette.ts`
- **Textura procedural del panot de flor y carril bici rojo:**
  `stand-frontend/src/games/sudorin/panotTexture.ts`
- **Motor determinista a 60 Hz, validación de ventanas (>= 350 ms) y semilla `prueba-taxi`:**
  `stand-frontend/src/games/sudorin/sudorinSimulation.ts`
- **Almacén atómico local, sincronización en vivo, idempotencia por partida y canje:**
  `stand-frontend/src/games/sudorin/standStore.ts`

## Verificación automática

```powershell
npx tsc -p tsconfig.json --noEmit
npx vitest run src/games/sudorin/sudorin.test.ts src/App.test.tsx
```
