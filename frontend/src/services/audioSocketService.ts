import type { ErrorMessage, ProcessingMessage, ReadyMessage, RecommendationMessage, ServerMessage } from '../types/recommendation'

const CONNECTION_TIMEOUT = 8000
const MAX_BUFFERED_BYTES = 256_000
const MAX_FRAME_BYTES = 65_536

const recoverableCodes = new Set([
  'OVERLOADED', 'INFERENCE_TIMEOUT', 'AI_UNAVAILABLE', 'INTERNAL_ERROR',
  'INFERENCE_ERROR', 'UNSUPPORTED_AUDIO', 'FILE_TOO_LARGE', 'INVALID_PARAMETERS',
])

interface SocketEvents {
  onProcessing: (message: ProcessingMessage) => void
  onRecommendations: (message: RecommendationMessage) => void
  onWarning: (message: ErrorMessage) => void
  onDisconnect: (message: string) => void
}

interface Connection {
  socket: WebSocket
  timer: ReturnType<typeof setTimeout>
  reject: (error: Error) => void
  ready?: ReadyMessage
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function number(value: unknown, minimum: number, maximum = Infinity): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum
}

function integer(value: unknown, minimum: number): value is number {
  return number(value, minimum) && Number.isSafeInteger(value)
}

function validWindow(message: Record<string, unknown>) {
  return integer(message.sequence, 1) && number(message.windowStartSeconds, 0) &&
    number(message.windowEndSeconds, 0) && message.windowEndSeconds > message.windowStartSeconds
}

function validSong(song: unknown) {
  return record(song) && integer(song.song_id, 1) && typeof song.title === 'string' &&
    (typeof song.artist === 'string' || song.artist === null) &&
    (typeof song.genre === 'string' || song.genre === null) &&
    number(song.similarity, -1.000001, 1.000001) && integer(song.segment_index, -1) &&
    number(song.start_seconds, 0) && number(song.end_seconds, song.start_seconds)
}

function parseMessage(data: unknown): ServerMessage {
  const invalid = new Error('El servidor envió un mensaje de audio inválido.')
  if (typeof data !== 'string') throw invalid
  let message: unknown
  try {
    message = JSON.parse(data)
  } catch {
    throw invalid
  }
  if (!record(message)) throw invalid

  switch (message.type) {
    case 'ready':
      if (typeof message.sessionId === 'string' && message.sessionId.length > 0 &&
          (message.sampleRate === 44100 || message.sampleRate === 48000) &&
          message.windowSeconds === 10 && integer(message.hopSeconds, 1) && message.hopSeconds <= 10) break
      throw invalid
    case 'processing':
      if (validWindow(message)) break
      throw invalid
    case 'recommendations':
      if (validWindow(message) && typeof message.sessionId === 'string' && message.sessionId.length > 0 &&
          number(message.processingMs, 0) && Array.isArray(message.recommendations) &&
          message.recommendations.length <= 100 && message.recommendations.every(validSong)) break
      throw invalid
    case 'error':
      if (typeof message.code === 'string' && message.code && typeof message.message === 'string' && message.message) break
      throw invalid
    default:
      throw invalid
  }
  return message as unknown as ServerMessage
}

export class AudioSocketService {
  private connection?: Connection

  constructor(private readonly url: string = import.meta.env.VITE_WS_URL ?? '') {}

  connect(sampleRate: number, events: SocketEvents): Promise<ReadyMessage> {
    if (this.connection) return Promise.reject(new Error('Ya hay una conexión de audio en curso.'))
    if (!/^wss?:\/\//i.test(this.url)) {
      return Promise.reject(new Error('Configura VITE_WS_URL con la dirección WebSocket de SoundMatch.'))
    }
    if (globalThis.location?.protocol === 'https:' && !this.url.toLowerCase().startsWith('wss://')) {
      return Promise.reject(new Error('Una página HTTPS necesita una conexión de audio wss://.'))
    }

    return new Promise((resolve, reject) => {
      let socket: WebSocket
      try {
        socket = new WebSocket(this.url)
      } catch {
        reject(new Error('No se pudo abrir el WebSocket. Revisa VITE_WS_URL.'))
        return
      }

      let latestProcessing = 0
      let latestResult = 0
      let lastServerError: string | undefined
      const fail = (message: string) => {
        if (this.connection !== connection) return
        const wasReady = Boolean(connection.ready)
        this.disconnect(message, false)
        if (wasReady) events.onDisconnect(message)
      }
      const connection: Connection = {
        socket, reject,
        timer: setTimeout(() => fail('El servidor tardó demasiado en confirmar la sesión.'), CONNECTION_TIMEOUT),
      }
      this.connection = connection

      socket.onopen = () => {
        if (this.connection !== connection) return
        try {
          socket.send(JSON.stringify({ type: 'start', sampleRate, channels: 1, format: 'pcm_f32le' }))
        } catch {
          fail('No se pudo iniciar la sesión en el servidor.')
        }
      }
      socket.onmessage = (event) => {
        if (this.connection !== connection) return
        let message: ServerMessage
        try {
          message = parseMessage(event.data)
        } catch {
          fail('El servidor envió un mensaje de audio inválido.')
          return
        }
        if (message.type === 'error') {
          lastServerError = message.message
          if (connection.ready && recoverableCodes.has(message.code)) events.onWarning(message)
          else fail(message.message)
          return
        }
        if (message.type === 'ready') {
          if (connection.ready || message.sampleRate !== sampleRate) {
            fail('La confirmación del servidor no coincide con la sesión solicitada.')
            return
          }
          clearTimeout(connection.timer)
          connection.ready = message
          resolve(message)
          return
        }
        if (!connection.ready) {
          fail('El servidor aún no había confirmado la sesión.')
          return
        }
        if (message.sequence <= latestResult || message.sequence < latestProcessing) return
        if (message.type === 'processing') {
          if (message.sequence === latestProcessing) return
          latestProcessing = message.sequence
          lastServerError = undefined
          events.onProcessing(message)
        } else if (message.sessionId === connection.ready.sessionId) {
          latestResult = message.sequence
          lastServerError = undefined
          events.onRecommendations(message)
        }
      }
      socket.onerror = () => fail('No se pudo comunicar con SoundMatch. Revisa que Spring Boot esté activo.')
      socket.onclose = event => fail(
        (event.code === 1008 || event.code === 1011 ? lastServerError : undefined) ??
        `El servidor cerró la conexión de audio (código ${event.code}).`,
      )
    })
  }

  sendAudio(samples: Float32Array) {
    const connection = this.connection
    if (!connection?.ready || connection.socket.readyState !== WebSocket.OPEN) {
      throw new Error('La conexión de audio se cerró antes de enviar el bloque.')
    }
    const size = samples.length * Float32Array.BYTES_PER_ELEMENT
    if (!size || size > MAX_FRAME_BYTES) throw new Error('El bloque PCM tiene un tamaño inválido.')
    if (connection.socket.bufferedAmount + size > MAX_BUFFERED_BYTES) {
      throw new Error('La conexión no pudo seguir el ritmo del micrófono. Vuelve a iniciar la escucha.')
    }
    const bytes = new ArrayBuffer(size)
    const view = new DataView(bytes)
    for (let index = 0; index < samples.length; index++) {
      view.setFloat32(index * Float32Array.BYTES_PER_ELEMENT, samples[index], true)
    }
    try {
      connection.socket.send(bytes)
    } catch {
      throw new Error('No se pudo enviar el audio. Vuelve a iniciar la escucha.')
    }
  }

  close() {
    this.disconnect('Conexión cancelada.', true)
  }

  private disconnect(message: string, sendStop: boolean) {
    const connection = this.connection
    this.connection = undefined
    if (!connection) return
    const { socket } = connection
    clearTimeout(connection.timer)
    socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null
    if (!connection.ready) connection.reject(new Error(message))
    try {
      if (sendStop && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: 'stop' }))
      }
    } catch {
      // Close the transport even if sending the stop frame fails.
    } finally {
      if (socket.readyState < WebSocket.CLOSING) socket.close()
    }
  }
}
