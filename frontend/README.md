# SoundMatch AI · Frontend de escucha

La pantalla captura música desde el micrófono y muestra las canciones más similares que devuelve el catálogo de SoundMatch. El primer análisis comienza al completar la ventana inicial de diez segundos. Durante cada análisis se mantienen visibles las recomendaciones de la ventana anterior.

## Requisitos e instalación

- Node.js 22.12 o posterior de la línea 22, o una versión LTS compatible con Vite 8, y npm.
- Un navegador con Web Audio, AudioWorklet y WebSocket, y un micrófono disponible a 44 100 o 48 000 Hz. Abre la aplicación en `localhost` o HTTPS.
- Spring Boot, FastAPI y el catálogo PostgreSQL/pgvector de SoundMatch. Consulta el [arranque local del repositorio](../README.md#arranque-local-powershell). Comprueba que `/health/ready` de FastAPI y `/actuator/health/readiness` de Spring devuelvan HTTP 200.

Ejecuta desde la raíz del repositorio en PowerShell:

```powershell
Set-Location frontend
npm ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm run dev
```

Abre `http://localhost:5173`. Pulsa **Iniciar escucha**, concede el permiso y reproduce música cerca del micrófono. Cuando aparezcan recomendaciones, pulsa **Detener escucha** y comprueba que el navegador deje de usar el micrófono.

## Entorno

| Variable | Valor local | Uso |
|---|---|---|
| `VITE_WS_URL` | `ws://localhost:8080/ws/listen` | URL pública de Spring Boot. Usa `wss://` cuando el frontend se sirva por HTTPS. |

Vite incorpora esta variable al build. Reinicia el servidor de desarrollo o vuelve a compilar tras editarla. Si cambia la URL de la página, agrega su origen exacto a `WS_ALLOWED_ORIGINS` en Spring. Las variables `VITE_*` son públicas. El token interno se configura entre Spring y FastAPI.

## Arquitectura

- `App` monta `ListenPage`, que coordina una sola sesión y sus transiciones. Los hooks mantienen las instancias de captura y transporte y cierran sus recursos al desmontar.
- `AudioCaptureService` solicita permiso y prepara el grafo de Web Audio. Al confirmar la sesión, conecta la fuente al analizador y al procesador existente `public/audio-processor.js`. El procesador mezcla los canales y transfiere bloques de aproximadamente 100 ms. La salida del grafo tiene ganancia cero.
- `AudioVisualizer` muestra un historial de RMS obtenido del analizador a unos 25 Hz mediante actualizaciones de las barras fuera del ciclo de render de React.
- `AudioSocketService` valida mensajes, verifica la sesión y la secuencia, y transmite los bloques como PCM binario.
- `ListeningControls`, `RecommendationList` y `RecommendationCard` presentan los estados, el ranking y los metadatos. La puntuación mostrada es la similitud coseno del backend, expresada como porcentaje de la escala de similitud.

## Contrato WebSocket

| Dirección | Mensaje | Comportamiento |
|---|---|---|
| Cliente → Spring | `start` | Envía la frecuencia real de AudioContext, `channels: 1` y `format: "pcm_f32le"`. El servidor decide la ventana y el salto. |
| Spring → cliente | `ready` | Confirma ID de sesión, frecuencia, ventana y salto. A partir de este punto el cliente transmite audio. |
| Cliente → Spring | Binario | PCM mono float32 little-endian en bloques de 100 ms, generalmente 17 640 o 19 200 bytes. |
| Spring → cliente | `processing` | Secuencia y límites temporales de la ventana que se analiza. |
| Spring → cliente | `recommendations` | ID de sesión, secuencia, ventana, tiempo de procesamiento y metadatos por canción. La lista conserva el orden del servidor y descarta IDs duplicados. |
| Spring → cliente | `error` | Código y mensaje. Un fallo recuperable durante el análisis conserva la sesión. |
| Cliente → Spring | `stop` | El cliente libera la captura y cierra el WebSocket. Spring realiza el cierre normal sin emitir un evento JSON adicional. |

El cliente espera ocho segundos para el handshake completo. Si la cola de salida supera 256 000 bytes, detiene la sesión y avisa al usuario. La reanudación es manual y abre una sesión nueva. Los detalles del servidor están en el [protocolo de la etapa 4](../README.md#protocolo-websocket-completo).

## Validación

```powershell
npm run build
npm run lint
npm test
```

Vitest y React Testing Library cubren la captura y liberación de recursos, el AudioWorklet a ambas frecuencias, la serialización y validación del WebSocket, la congestión y el flujo de escucha bajo React Strict Mode. Web Audio y WebSocket usan dobles en la suite. El recorrido manual anterior sirve para validar la entrada física y el entorno de despliegue.

La verificación local en Chrome usó música del catálogo como entrada de un micrófono simulado a 48 kHz. Spring, FastAPI, CLAP y pgvector procesaron el audio real y devolvieron dos tandas de cinco recomendaciones. Se comprobó el visualizador, la lista, el cierre de las pistas y la ausencia de desbordamiento horizontal a 375 px. Queda por probar el permiso y la captura con un micrófono físico.

## Problemas conocidos

- Un dispositivo que produzca otra frecuencia de AudioContext requiere cambiar la configuración de audio del sistema. El frontend usa la frecuencia real de captura.
- Si el navegador niega el permiso, habilítalo en la configuración del sitio y vuelve a iniciar.
- Una ventana silenciosa o un motor ocupado puede producir un aviso. Si la conexión sigue abierta, continúa con las ventanas siguientes.
- Oxlint reporta un aviso preexistente por el archivo vacío `src/api/songsApi.ts`. La pantalla de escucha consume los metadatos directamente del WebSocket.
