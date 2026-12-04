import { useCallback, useEffect, useState } from 'react'
import { AudioCaptureService } from '../services/audioCaptureService'

export function useAudioCapture() {
  const [service] = useState(() => new AudioCaptureService())
  useEffect(() => () => service.stop(), [service])
  const readLevel = useCallback(
    (samples: Float32Array<ArrayBuffer>) => service.readLevel(samples),
    [service],
  )
  return { service, readLevel }
}
