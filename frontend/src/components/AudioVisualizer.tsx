import { useEffect, useRef } from 'react'
import type { ReadAudioLevel } from '../types/audio'

const BAR_COUNT = 40

export function AudioVisualizer({ active, readLevel }: { active: boolean; readLevel: ReadAudioLevel }) {
  const bars = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!active || !bars.current) return
    const elements = Array.from(bars.current.children) as HTMLSpanElement[]
    const history = new Float32Array(BAR_COUNT)
    const samples = new Float32Array(1024)
    const timer = window.setInterval(() => {
      history.copyWithin(0, 1)
      history[BAR_COUNT - 1] = readLevel(samples)
      elements.forEach((bar, index) => {
        bar.style.transform = `scaleY(${Math.min(1, .08 + history[index] * 5)})`
      })
    }, 40)
    return () => {
      window.clearInterval(timer)
      elements.forEach((bar) => bar.style.removeProperty('transform'))
    }
  }, [active, readLevel])

  return (
    <div className="visualizer" data-active={active} data-testid="audio-visualizer" aria-hidden="true" ref={bars}>
      {Array.from({ length: BAR_COUNT }, (_, index) => <span key={index} />)}
    </div>
  )
}
