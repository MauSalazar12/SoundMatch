import { Music2 } from 'lucide-react'
import type { RecommendedSong } from '../types/recommendation'

const score = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1, style: 'percent' })

export function RecommendationCard({ song, position }: { song: RecommendedSong; position: number }) {
  return (
    <li className="recommendation">
      <span className="rank" aria-label={`Posición ${position}`}>{position}</span>
      <span className="track-icon"><Music2 size={18} aria-hidden="true" /></span>
      <div className="track">
        <h3>{song.title}</h3>
        <p>{song.artist || 'Artista desconocido'}{song.genre && ` · ${song.genre}`}</p>
      </div>
      <div className="score">
        <strong>{score.format(song.similarity)}</strong>
        <span>Similitud</span>
      </div>
    </li>
  )
}
