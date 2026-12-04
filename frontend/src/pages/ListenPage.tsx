import { AudioLines } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { AudioVisualizer } from '../components/AudioVisualizer'
import { ListeningControls } from '../components/ListeningControls'
import { RecommendationList } from '../components/RecommendationList'
import { useAudioCapture } from '../hooks/useAudioCapture'
import { useRecommendationSocket } from '../hooks/useRecommendationSocket'
import type { ListeningStatus } from '../types/audio'
import type { RecommendationMessage } from '../types/recommendation'

interface SessionView {
  status: ListeningStatus
  result?: RecommendationMessage
  error?: string
}

export function ListenPage() {
  const { service: capture, readLevel } = useAudioCapture()
  const socket = useRecommendationSocket()
  const currentSession = useRef<symbol | null>(null)
  const [view, setView] = useState<SessionView>({ status: 'idle' })

  useEffect(() => () => {
    currentSession.current = null
  }, [])

  function endSession(error?: string) {
    currentSession.current = null
    capture.stop()
    socket.close()
    setView(previous => ({ result: previous.result, status: error ? 'error' : 'idle', error }))
  }

  async function startSession() {
    if (currentSession.current) return
    const attempt = Symbol()
    currentSession.current = attempt
    setView({ status: 'connecting' })

    function handleFailure(error: unknown) {
      if (currentSession.current !== attempt) return
      endSession(error instanceof Error ? error.message : 'No se pudo completar la escucha.')
    }

    try {
      const rate = await capture.start(samples => {
        if (currentSession.current !== attempt) return
        try {
          socket.sendAudio(samples)
        } catch (error) {
          handleFailure(error)
        }
      }, message => handleFailure(new Error(message)))
      if (currentSession.current !== attempt) return
      await socket.connect(rate, {
        onProcessing: () => {
          if (currentSession.current === attempt) {
            setView(previous => ({ ...previous, status: 'processing', error: undefined }))
          }
        },
        onRecommendations: result => {
          if (currentSession.current === attempt) setView({ status: 'listening', result })
        },
        onWarning: ({ message }) => {
          if (currentSession.current === attempt) {
            setView(previous => ({ ...previous, status: 'listening', error: message }))
          }
        },
        onDisconnect: message => handleFailure(new Error(message)),
      })
      if (currentSession.current !== attempt) return
      capture.enable()
      setView({ status: 'listening' })
    } catch (error) {
      handleFailure(error)
    }
  }

  const active = view.status === 'listening' || view.status === 'processing'
  return (
    <div className="shell">
      <header className="brand"><AudioLines size={24} aria-hidden="true" /> SoundMatch AI</header>
      <main className="studio">
        <h1>Escucha en vivo</h1>
        <p className="intro">Acerca música al micrófono y descubre canciones con un sonido similar.</p>
        <div className="workspace">
          <section className="panel listen-panel" aria-labelledby="microphone-title">
            <h2 id="microphone-title">Micrófono</h2>
            <AudioVisualizer active={active} readLevel={readLevel} />
            <ListeningControls
              status={view.status}
              error={view.error}
              onStart={() => void startSession()}
              onStop={() => endSession()}
            />
          </section>
          <RecommendationList result={view.result} processing={view.status === 'processing'} />
        </div>
      </main>
    </div>
  )
}
