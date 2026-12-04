class SoundMatchProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.chunkSize = Math.round(sampleRate * 0.1)
    this.chunk = new Float32Array(this.chunkSize)
    this.written = 0
  }

  process(inputs) {
    const channels = inputs[0]
    if (!channels?.length) return true

    for (let frame = 0; frame < channels[0].length; frame++) {
      let sum = 0
      for (const channel of channels) sum += channel[frame]
      this.chunk[this.written++] = Math.max(-1, Math.min(1, sum / channels.length))
      if (this.written === this.chunkSize) {
        this.port.postMessage(this.chunk, [this.chunk.buffer])
        this.chunk = new Float32Array(this.chunkSize)
        this.written = 0
      }
    }
    return true
  }
}

registerProcessor('soundmatch-processor', SoundMatchProcessor)
