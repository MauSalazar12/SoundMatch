export type ListeningStatus = 'idle' | 'connecting' | 'listening' | 'processing' | 'error'
export type ReadAudioLevel = (target: Float32Array<ArrayBuffer>) => number
