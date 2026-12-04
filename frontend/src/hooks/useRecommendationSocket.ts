import { useEffect, useState } from 'react'
import { AudioSocketService } from '../services/audioSocketService'

export function useRecommendationSocket() {
  const [service] = useState(() => new AudioSocketService())
  useEffect(() => () => service.close(), [service])
  return service
}
