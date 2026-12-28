# Recursos 3D de premios (Blender)

Los premios de STAND utilizan un catálogo cerrado de cinco modelos 3D reutilizables con identificadores estables:

- `chupito` — Vaso corto con borde de sal y rodaja de lima.
- `cubata` — Vaso alto con hielo, burbujas, pajita a rayas y lima.
- `camiseta` — Camiseta deportiva con cuello de polo, botones y estampado.
- `vale_descuento` — Vale troquelado con sello de porcentaje y texto en relieve.
- `entrada` — Entrada perforada con estrella dorada, banda metalizada y código de barras decorativo.

## Salidas generadas

- Originales editables de Blender: `stand-frontend/assets/blender/prizes/<id>.blend`
- Modelos web animados (GLB con animación `IdleSpin`): `stand-frontend/public/prizes/models/<id>.glb`
- Imágenes estáticas transparentes (PNG 512×512) para frontend, tablas, movimiento reducido y fallback WebGL: `stand-frontend/public/prizes/previews/<id>.png`
- Imágenes estáticas empaquetadas en backend para correos (adjunto inline `cid:prize-photo` sin URL temporales): `stand-backend/layers/stand_common/python/stand_common/prize_models/<id>.png`

## Regeneración

`camiseta.png` en esta carpeta es la textura de la camiseta, no la miniatura generada. Blender la incrusta en el `.blend` y el `.glb`.

Con Blender 4.2 LTS instalado (o portable sin permisos de administrador):

```powershell
& "$env:LOCALAPPDATA\blender-portable\blender-4.2.3-windows-x64\blender.exe" --background --python stand-frontend\assets\blender\prizes\build_prize_assets.py
```

## Compatibilidad con datos heredados

- Los premios existentes conservan sus datos previos (`imageKey`, `imageUrl`) en base de datos sin migración destructiva.
- La interfaz y los correos no muestran fotografías heredadas como alternativa: si un premio no tiene un `modelId` válido asignado, se muestra únicamente su nombre.
