// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { AudioCaptureService } from '../src/services/audioCaptureService'
import { mockCapture } from './browserDoubles'

afterEach(() => vi.unstubAllGlobals())

it('explains rejected microphone permission and permits a retry', async () => {
  const capture = mockCapture()
  capture.getUserMedia.mockRejectedValueOnce(new DOMException('', 'NotAllowedError'))
  const service = new AudioCaptureService()
  await expect(service.start(vi.fn(), vi.fn())).rejects.toThrow('Permite el acceso')
  await expect(service.start(vi.fn(), vi.fn())).resolves.toBe(48000)
  service.stop()
})

it('sets up the worklet, reports RMS, and releases the stream, port and context', async () => {
  const capture = mockCapture()
  const service = new AudioCaptureService()
  const onAudio = vi.fn()
  await service.start(onAudio, vi.fn())
  expect(capture.context.audioWorklet.addModule).toHaveBeenCalledWith('/audio-processor.js')
  expect(capture.source.connect).not.toHaveBeenCalled()
  service.enable()
  expect(capture.source.connect).toHaveBeenCalledWith(capture.analyser)
  expect(capture.output.gain.value).toBe(0)
  const pcm = new Float32Array([.2, -.2])
  capture.worklet.port.onmessage?.({ data: pcm })
  expect(onAudio).toHaveBeenCalledWith(pcm)
  expect(service.readLevel(new Float32Array(1024))).toBeCloseTo(.2)
  service.stop()
  service.stop()
  expect(capture.track.stop).toHaveBeenCalledOnce()
  expect(capture.worklet.port.close).toHaveBeenCalledOnce()
  expect(capture.worklet.port.onmessage).toBeNull()
  expect(capture.context.close).toHaveBeenCalledOnce()
})

it('stops a stream whose permission resolves after cancellation', async () => {
  const capture = mockCapture()
  let permit!: (stream: typeof capture.stream) => void
  capture.getUserMedia.mockReturnValueOnce(new Promise(resolve => { permit = resolve }))
  const service = new AudioCaptureService()
  const pending = service.start(vi.fn(), vi.fn())
  service.stop()
  permit(capture.stream)
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  expect(capture.track.stop).toHaveBeenCalledOnce()
  expect(capture.context.audioWorklet.addModule).not.toHaveBeenCalled()
})
