interface Capture {
  stream?: MediaStream
  context?: AudioContext
  source?: MediaStreamAudioSourceNode
  analyser?: AnalyserNode
  worklet?: AudioWorkletNode
  output?: GainNode
  onInterruption: () => void
}

export class AudioCaptureService {
  private capture?: Capture

  async start(onAudioChunk: (samples: Float32Array) => void, onError: (message: string) => void) {
    if (this.capture) throw new Error('Ya hay una captura en curso.')
    if (!navigator.mediaDevices?.getUserMedia || !globalThis.AudioContext || !globalThis.AudioWorkletNode) {
      throw new Error('La captura necesita un navegador compatible y HTTPS o localhost.')
    }

    const capture: Capture = {
      onInterruption: () => {
        if (this.capture === capture) onError('Se interrumpió la captura del micrófono.')
      },
    }
    this.capture = capture
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
      })
      if (this.capture !== capture) {
        stream.getTracks().forEach(track => track.stop())
        throw new DOMException('Captura cancelada.', 'AbortError')
      }
      capture.stream = stream
      stream.getTracks().forEach(track => track.addEventListener('ended', capture.onInterruption))
      const context = new AudioContext()
      capture.context = context
      if (context.sampleRate !== 44100 && context.sampleRate !== 48000) {
        throw new Error(`El micrófono usa ${context.sampleRate} Hz. Configura el dispositivo a 44 100 o 48 000 Hz.`)
      }
      await context.audioWorklet.addModule(`${import.meta.env.BASE_URL}audio-processor.js`)
      this.assertCurrent(capture)
      capture.source = context.createMediaStreamSource(stream)
      const analyser = context.createAnalyser()
      analyser.fftSize = 1024
      capture.analyser = analyser
      const worklet = new AudioWorkletNode(context, 'soundmatch-processor')
      capture.worklet = worklet
      worklet.onprocessorerror = capture.onInterruption
      worklet.port.onmessage = (event: MessageEvent<Float32Array>) => {
        if (this.capture === capture && event.data instanceof Float32Array) onAudioChunk(event.data)
      }
      const output = context.createGain()
      capture.output = output
      output.gain.value = 0
      worklet.connect(output)
      output.connect(context.destination)
      await context.resume()
      this.assertCurrent(capture)
      return context.sampleRate
    } catch (error) {
      if (this.capture === capture) this.stop()
      if (error instanceof DOMException) {
        if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
          throw new Error('Permite el acceso al micrófono en tu navegador y vuelve a intentarlo.')
        }
        if (error.name === 'NotFoundError' || error.name === 'NotReadableError') {
          throw new Error('No se pudo acceder al micrófono. Comprueba que esté conectado y disponible.')
        }
      }
      throw error
    }
  }

  private assertCurrent(capture: Capture) {
    if (this.capture !== capture) throw new DOMException('Captura cancelada.', 'AbortError')
  }

  // Attach the microphone to the worklet only after the server confirms the session.
  enable() {
    const capture = this.capture
    if (!capture?.source || !capture.analyser || !capture.worklet) {
      throw new Error('La captura del micrófono no está lista.')
    }
    capture.source.connect(capture.analyser)
    capture.analyser.connect(capture.worklet)
  }

  readLevel(samples: Float32Array<ArrayBuffer>) {
    const analyser = this.capture?.analyser
    if (!analyser) return 0
    analyser.getFloatTimeDomainData(samples)
    let sum = 0
    for (const sample of samples) sum += sample * sample
    return Math.sqrt(sum / samples.length)
  }

  stop() {
    const capture = this.capture
    this.capture = undefined
    if (!capture) return
    if (capture.worklet) {
      capture.worklet.port.onmessage = null
      capture.worklet.onprocessorerror = null
      capture.worklet.port.close()
      capture.worklet.disconnect()
    }
    capture.source?.disconnect()
    capture.analyser?.disconnect()
    capture.output?.disconnect()
    capture.stream?.getTracks().forEach(track => {
      track.removeEventListener('ended', capture.onInterruption)
      track.stop()
    })
    if (capture.context && capture.context.state !== 'closed') {
      void capture.context.close().catch(() => {})
    }
  }
}
