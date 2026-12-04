import { Mic, Square } from 'lucide-react'
import type { ListeningStatus } from '../types/audio'

const labels: Record<ListeningStatus, string> = {
  idle: 'Micrófono inactivo',
  connecting: 'Preparando la sesión',
  listening: 'Escuchando',
  processing: 'Analizando audio',
  error: 'Escucha interrumpida',
}

interface Props {
  status: ListeningStatus
  error?: string
  onStart: () => void
  onStop: () => void
}

export function ListeningControls({ status, error, onStart, onStop }: Props) {
  const connecting = status === 'connecting'
  const active = status === 'listening' || status === 'processing'

  return (
    <div className="controls">
      <p className="listen-status" data-state={status} role="status">{labels[status]}</p>
      <div className="control-actions">
        {!active && (
          <button className="button primary" type="button" disabled={connecting} onClick={onStart}>
            <Mic size={18} aria-hidden="true" /> Iniciar escucha
          </button>
        )}
        {(active || connecting) && (
          <button className="button secondary" type="button" onClick={onStop}>
            <Square size={16} aria-hidden="true" /> {connecting ? 'Cancelar' : 'Detener escucha'}
          </button>
        )}
      </div>
      {error && <p className="error-message" role="alert">{error}</p>}
    </div>
  )
}
