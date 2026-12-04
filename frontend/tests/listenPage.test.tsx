// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AudioVisualizer } from '../src/components/AudioVisualizer'
import { ListeningControls } from '../src/components/ListeningControls'
import { RecommendationList } from '../src/components/RecommendationList'
import { ListenPage } from '../src/pages/ListenPage'
import { mockCapture, result, SocketDouble } from './browserDoubles'

beforeEach(() => {
  SocketDouble.instances = []
  vi.stubGlobal('WebSocket', SocketDouble)
  vi.stubEnv('VITE_WS_URL', 'ws://localhost:8080/ws/listen')
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it('shows a disabled start button and allows cancellation while connecting', () => {
  const stop = vi.fn()
  render(<ListeningControls status="connecting" onStart={vi.fn()} onStop={stop} />)
  expect((screen.getByRole('button', { name: 'Iniciar escucha' }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
  expect(stop).toHaveBeenCalledOnce()
})

it('renders measured levels and resets the visualizer on stop', () => {
  vi.useFakeTimers()
  const readLevel = vi.fn(() => .1)
  const { rerender } = render(<AudioVisualizer active={true} readLevel={readLevel} />)
  act(() => vi.advanceTimersByTime(40))
  const bar = screen.getByTestId('audio-visualizer').lastElementChild as HTMLElement
  expect(Number(bar.style.transform.slice(7, -1))).toBeCloseTo(.58)
  rerender(<AudioVisualizer active={false} readLevel={readLevel} />)
  act(() => vi.advanceTimersByTime(80))
  expect(readLevel).toHaveBeenCalledOnce()
  expect(bar.style.transform).toBe('')
})

it('renders ranking and song metadata once per song, including similarity', () => {
  const songs = result()
  songs.recommendations.push(songs.recommendations[0])
  const { rerender } = render(<RecommendationList processing={false} />)
  expect(screen.getByText('Las canciones similares aparecerán aquí.')).toBeTruthy()
  rerender(<RecommendationList result={songs} processing={true} />)
  expect(screen.getAllByRole('listitem')).toHaveLength(1)
  expect(screen.getByLabelText('Posición 1')).toBeTruthy()
  expect(screen.getByText('Tidal Echo')).toBeTruthy()
  expect(screen.getByText('Arco · Jazz')).toBeTruthy()
  expect(screen.getByText(/87[.,]5\s*%/)).toBeTruthy()
  expect(screen.getByRole('status').textContent).toContain('Analizando')
})

async function begin() {
  fireEvent.click(screen.getByRole('button', { name: 'Iniciar escucha' }))
  await waitFor(() => expect(SocketDouble.instances).toHaveLength(1))
  return SocketDouble.instances[0]
}

it('coordinates real services with browser doubles, updates results in order and releases resources', async () => {
  const capture = mockCapture()
  render(<StrictMode><ListenPage /></StrictMode>)
  const socket = await begin()
  expect(capture.source.connect).not.toHaveBeenCalled()
  await act(async () => { socket.open(); socket.ready() })
  expect(screen.getByText('Escuchando')).toBeTruthy()
  capture.worklet.port.onmessage?.({ data: new Float32Array([.25]) })
  expect(socket.send.mock.calls[1][0]).toBeInstanceOf(ArrayBuffer)

  act(() => { socket.message(result()) })
  expect(screen.getByText('Tidal Echo')).toBeTruthy()
  act(() => { socket.message({ type: 'processing', sequence: 3, windowStartSeconds: 10, windowEndSeconds: 20 }) })
  expect(screen.getByText('Tidal Echo')).toBeTruthy()
  expect(screen.getByText('Analizando audio')).toBeTruthy()
  act(() => {
    socket.message(result(2, 'session', 'Resultado anterior'))
    socket.message(result(4, 'old-session', 'Otra sesión'))
    socket.message(result(3, 'session', 'Resultado actual'))
    socket.message(result(2, 'session', 'Resultado anterior'))
  })
  expect(screen.getByText('Resultado actual')).toBeTruthy()
  expect(screen.queryByText('Resultado anterior')).toBeNull()
  expect(screen.queryByText('Otra sesión')).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: 'Detener escucha' }))
  expect(screen.getByText('Micrófono inactivo')).toBeTruthy()
  expect(socket.send).toHaveBeenLastCalledWith('{"type":"stop"}')
  expect(capture.track.stop).toHaveBeenCalledOnce()
  expect(capture.context.close).toHaveBeenCalledOnce()
})

it('cancels during the handshake, ignores a late ready and releases capture on unmount', async () => {
  const capture = mockCapture()
  const { unmount } = render(<ListenPage />)
  const socket = await begin()
  const late = socket.onmessage
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
  await act(async () => {
    late?.({ data: '{"type":"ready","sessionId":"late","sampleRate":48000,"windowSeconds":10,"hopSeconds":5}' })
  })
  expect(screen.getByText('Micrófono inactivo')).toBeTruthy()
  expect(capture.source.connect).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Iniciar escucha' }))
  await waitFor(() => expect(SocketDouble.instances).toHaveLength(2))
  await act(async () => { SocketDouble.instances[1].open(); SocketDouble.instances[1].ready() })
  unmount()
  expect(capture.track.stop).toHaveBeenCalledTimes(2)
  expect(SocketDouble.instances[1].close).toHaveBeenCalledOnce()
})

it('ends the session visibly when the socket cannot keep up', async () => {
  const capture = mockCapture()
  render(<ListenPage />)
  const socket = await begin()
  await act(async () => { socket.open(); socket.ready() })
  socket.bufferedAmount = 300_000
  act(() => { capture.worklet.port.onmessage?.({ data: new Float32Array([.25]) }) })
  expect(screen.getByRole('alert').textContent).toContain('ritmo del micrófono')
  expect(socket.close).toHaveBeenCalledOnce()
  expect(capture.track.stop).toHaveBeenCalledOnce()
})
