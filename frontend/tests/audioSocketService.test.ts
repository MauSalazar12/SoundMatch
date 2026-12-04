import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AudioSocketService } from '../src/services/audioSocketService'
import { result, SocketDouble } from './browserDoubles'

function setup() {
  const service = new AudioSocketService('ws://localhost:8080/ws/listen')
  const events = { onProcessing: vi.fn(), onRecommendations: vi.fn(), onWarning: vi.fn(), onDisconnect: vi.fn() }
  const ready = service.connect(48000, events)
  const socket = SocketDouble.instances[0]
  return { service, events, ready, socket }
}

describe('AudioSocketService', () => {
  beforeEach(() => {
    SocketDouble.instances = []
    vi.stubGlobal('WebSocket', SocketDouble)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('negotiates the actual rate, waits for ready and sends little-endian PCM and stop', async () => {
    const { service, events, ready, socket } = setup()
    socket.open()
    expect(JSON.parse(socket.send.mock.calls[0][0] as string)).toEqual({
      type: 'start', sampleRate: 48000, channels: 1, format: 'pcm_f32le',
    })
    expect(() => service.sendAudio(new Float32Array([.5]))).toThrow('conexión')
    await expect(service.connect(48000, events)).rejects.toThrow('en curso')
    socket.ready()
    await expect(ready).resolves.toMatchObject({ sessionId: 'session' })
    service.sendAudio(new Float32Array([.5, -.25]))
    expect(Array.from(new Uint8Array(socket.send.mock.calls[1][0] as ArrayBuffer))).toEqual([0, 0, 0, 63, 0, 0, 128, 190])
    service.close()
    expect(socket.send).toHaveBeenLastCalledWith('{"type":"stop"}')
    expect(socket.close).toHaveBeenCalledOnce()
  })

  it('accepts current events and ignores results from older sequences and other sessions', async () => {
    const { service, events, ready, socket } = setup()
    socket.open()
    socket.ready()
    await ready
    socket.message({ type: 'processing', sequence: 3, windowStartSeconds: 10, windowEndSeconds: 20 })
    socket.message(result(2))
    socket.message(result(4, 'older'))
    socket.message(result(3))
    socket.message(result(3))
    expect(events.onProcessing).toHaveBeenCalledOnce()
    expect(events.onRecommendations).toHaveBeenCalledExactlyOnceWith(result(3))
    service.close()
  })

  it('rejects malformed JSON and invalid recommendation payloads', async () => {
    const { events, ready, socket } = setup()
    socket.onmessage?.({ data: '{' })
    await expect(ready).rejects.toThrow('inválido')
    expect(socket.close).toHaveBeenCalledOnce()
    const service = new AudioSocketService('ws://localhost:8080/ws/listen')
    const connected = service.connect(48000, events)
    const next = SocketDouble.instances[1]
    next.open()
    next.ready()
    await connected
    next.message({ ...result(), recommendations: [{ song_id: 'bad' }] })
    expect(events.onDisconnect).toHaveBeenCalledWith(expect.stringContaining('inválido'))
    expect(events.onRecommendations).not.toHaveBeenCalled()
  })

  it('times out the handshake and supports cancellation while connecting', async () => {
    vi.useFakeTimers()
    const { ready } = setup()
    const rejection = expect(ready).rejects.toThrow('tardó demasiado')
    await vi.advanceTimersByTimeAsync(8000)
    await rejection
    SocketDouble.instances = []
    const pending = setup()
    pending.service.close()
    await expect(pending.ready).rejects.toThrow('cancelada')
    expect(pending.socket.close).toHaveBeenCalledOnce()
  })

  it('reports recoverable engine errors, congestion, send failures and unexpected close', async () => {
    const { service, events, ready, socket } = setup()
    socket.open()
    socket.ready()
    await ready
    const warning = { type: 'error', code: 'INFERENCE_TIMEOUT', message: 'Tiempo agotado' }
    socket.message(warning)
    expect(events.onWarning).toHaveBeenCalledWith(warning)
    socket.bufferedAmount = 256_000
    expect(() => service.sendAudio(new Float32Array([.5]))).toThrow('ritmo')
    socket.bufferedAmount = 0
    socket.send.mockImplementationOnce(() => { throw new Error() })
    expect(() => service.sendAudio(new Float32Array([.5]))).toThrow('enviar')
    socket.onclose?.({ code: 1006 })
    expect(events.onDisconnect).toHaveBeenCalledWith(expect.stringContaining('1006'))
  })
})
