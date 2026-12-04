export type { ListeningStatus } from './audio'

export interface RecommendedSong {
  song_id: number;
  title: string;
  artist: string | null;
  genre: string | null;
  similarity: number;
  segment_index: number;
  start_seconds: number;
  end_seconds: number;
}

export interface RecommendationMessage {
  type: "recommendations";
  sessionId: string;
  sequence: number;
  windowStartSeconds: number;
  windowEndSeconds: number;
  processingMs: number;
  recommendations: RecommendedSong[];
}

export interface ReadyMessage {
  type: "ready";
  sessionId: string;
  sampleRate: number;
  windowSeconds: number;
  hopSeconds: number;
}

export interface ErrorMessage {
  type: "error";
  code: string;
  message: string;
}

export interface ProcessingMessage {
  type: "processing";
  sequence: number;
  windowStartSeconds: number;
  windowEndSeconds: number;
}

export type ServerMessage =
  | RecommendationMessage
  | ReadyMessage
  | ErrorMessage
  | ProcessingMessage;
