import { vi } from 'vitest'

export class SocketDouble {
  static OPEN = 1
  static CLOSING = 2
  static instances: SocketDouble[] = []
  readyState = 0
  bufferedAmount = 0
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onerror: (() => void) | null = null
  onclose: ((event: { code: number }) => void) | null = null
  send = vi.fn<(data: string | ArrayBuffer) => void>()
  close = vi.fn(() => { this.readyState = 3 })

  constructor() { SocketDouble.instances.push(this) }
  open() {
    this.readyState = SocketDouble.OPEN
    this.onopen?.()
  }
  message(value: unknown) { this.onmessage?.({ data: JSON.stringify(value) }) }
  ready(sessionId = 'session', sampleRate = 48000) {
    this.message({ type: 'ready', sessionId, sampleRate, windowSeconds: 10, hopSeconds: 5 })
  }
}

export const song = {
  song_id: 21, title: 'Tidal Echo', artist: 'Arco', genre: 'Jazz', similarity: .875,
  segment_index: 0, start_seconds: 0, end_seconds: 10,
}

export function result(sequence = 1, sessionId = 'session', title = song.title) {
  return {
    type: 'recommendations' as const, sequence, sessionId, processingMs: 290,
    windowStartSeconds: (sequence - 1) * 5, windowEndSeconds: (sequence - 1) * 5 + 10,
    recommendations: [{ ...song, title }],
  }
}

export function mockCapture() {
  const track = Object.assign(new EventTarget(), { stop: vi.fn() })
  const stream = { getTracks: () => [track] }
  const getUserMedia = vi.fn<() => Promise<typeof stream>>().mockResolvedValue(stream)
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
  const source = { connect: vi.fn(), disconnect: vi.fn() }
  const analyser = {
    fftSize: 0, connect: vi.fn(), disconnect: vi.fn(),
    getFloatTimeDomainData: (samples: Float32Array) => samples.fill(.2),
  }
  const output = { gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() }
  const worklet = {
    connect: vi.fn(), disconnect: vi.fn(), onprocessorerror: null,
    port: { close: vi.fn(), onmessage: null as ((event: { data: Float32Array }) => void) | null },
  }
  const context = {
    sampleRate: 48000, state: 'running', destination: {},
    audioWorklet: { addModule: vi.fn<() => Promise<void>>().mockResolvedValue(undefined) },
    createMediaStreamSource: vi.fn(() => source), createAnalyser: () => analyser,
    createGain: () => output, resume: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
  }
  vi.stubGlobal('AudioContext', function () { return context })
  vi.stubGlobal('AudioWorkletNode', function () { return worklet })
  return { track, stream, getUserMedia, source, analyser, context, output, worklet }
}
