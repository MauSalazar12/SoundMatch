import { Music2 } from 'lucide-react'
import type { RecommendationMessage, RecommendedSong } from '../types/recommendation'
import { RecommendationCard } from './RecommendationCard'

export function RecommendationList({ result, processing }: { result?: RecommendationMessage; processing: boolean }) {
  const unique = new Map<number, RecommendedSong>()
  for (const song of result?.recommendations ?? []) {
    if (!unique.has(song.song_id)) unique.set(song.song_id, song)
  }

  return (
    <section className="panel results" aria-labelledby="recommendations-title">
      <header className="results-heading">
        <h2 id="recommendations-title">Recomendaciones</h2>
        {result && <p className="window-info">Ventana de {result.windowStartSeconds} a {result.windowEndSeconds} s</p>}
      </header>
      {processing && <p className="processing-label" role="status">Analizando la ventana de audio…</p>}
      <div aria-live="polite" aria-busy={processing}>
        {unique.size ? (
          <ol className="track-list">
            {[...unique.values()].map((song, index) => (
              <RecommendationCard key={song.song_id} song={song} position={index + 1} />
            ))}
          </ol>
        ) : (
          <div className="empty-results">
            <Music2 aria-hidden="true" size={25} />
            <p>{result ? 'Esta ventana no produjo recomendaciones.' : 'Las canciones similares aparecerán aquí.'}</p>
          </div>
        )}
      </div>
    </section>
  )
}
