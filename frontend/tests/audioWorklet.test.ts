import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, it } from 'vitest'

it.each([44100, 48000])('mixes and transfers contiguous 100 ms frames at %i Hz', (sampleRate) => {
  const chunks: Float32Array[] = []
  const port = { postMessage: (data: Float32Array, transfer: ArrayBuffer[]) => {
    expect(transfer[0]).toBe(data.buffer)
    chunks.push(structuredClone(data, { transfer }))
  } }
  let Processor!: new () => { process(inputs: Float32Array[][]): boolean }
  runInNewContext(readFileSync(new URL('../public/audio-processor.js', import.meta.url), 'utf8'), {
    sampleRate, AudioWorkletProcessor: class { port = port },
    registerProcessor: (_name: string, implementation: typeof Processor) => { Processor = implementation },
  })
  const processor = new Processor()
  const chunkSize = sampleRate / 10
  const input = Float32Array.from({ length: chunkSize * 2 + 37 }, (_, i) => (i % 97) / 100)
  for (let i = 0; i < input.length; i += 128) {
    const samples = input.subarray(i, i + 128)
    expect(processor.process([[samples, new Float32Array(samples.length)]])).toBe(true)
  }
  expect(chunks).toHaveLength(2)
  expect(chunks[0]).toEqual(input.slice(0, chunkSize).map(value => value / 2))
  expect(chunks[1]).toEqual(input.slice(chunkSize, chunkSize * 2).map(value => value / 2))
})
