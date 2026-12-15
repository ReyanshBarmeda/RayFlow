export type AspectRatio = '16:9' | '9:16' | '1:1' | 'auto';

export type SpringSpeed = 'slow' | 'smooth' | 'snappy';

export type BackgroundKind = 'gradient' | 'solid' | 'wallpaper';

export interface BackgroundPreset {
  id: string;
  name: string;
  kind: BackgroundKind;
  /** Two or more color stops. The first entry is the base fill. */
  colors: string[];
  /** Linear gradient angle in degrees. */
  angle?: number;
  pattern?: 'mesh' | 'grid' | 'dots' | 'none';
}

export interface ZoomKeyframe {
  id: string;
  /** Timeline seconds. */
  start: number;
  end: number;
  /** Normalized focal point inside the recorded video, 0..1. */
  x: number;
  y: number;
  /** Target camera scale, 1..3. */
  scale: number;
  /** When true the camera tracks the cursor instead of the fixed x/y point. */
  follow?: boolean;
}

export interface ClickEvent {
  id: string;
  time: number;
  x: number;
  y: number;
}

export interface PointerSample {
  time: number;
  x: number;
  y: number;
}

export interface WebcamRecording {
  blob: Blob;
  url: string;
  width: number;
  height: number;
}

export interface MusicTrack {
  id: string;
  name: string;
  blob: Blob;
  url: string;
  duration: number;
  /** Normalized 0..1 peaks for the timeline waveform. */
  waveform: number[];
}

export interface ProjectSnapshot {
  title: string;
  settings: ProjectSettings;
  zooms: ZoomKeyframe[];
  music: MusicTrack | null;
}

export interface HistoryState {
  past: ProjectSnapshot[];
  future: ProjectSnapshot[];
}

export interface AudioAnalysis {
  /** Normalized 0..1 peaks for the timeline waveform. */
  peaks: number[];
  /** Suggested trim bounds from silence detection, if any. */
  silence: { start: number; end: number } | null;
}

export interface ProjectSettings {
  aspectRatio: AspectRatio;
  padding: number;
  borderRadius: number;
  shadowBlur: number;
  inset: number;
  background: string;
  zoomLevel: number;
  springSpeed: SpringSpeed;
  showCursor: boolean;
  cursorSize: number;
  trimStart: number;
  trimEnd: number;
  playbackSpeed: number;
  webcamEnabled: boolean;
  webcamSize: number;
  webcamPosition: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
  webcamShape: 'circle' | 'rounded';
  webcamMirror: boolean;
  motionBlur: boolean;
  volume: number;
  muted: boolean;
  audioFadeIn: number;
  audioFadeOut: number;
  musicVolume: number;
  musicLoop: boolean;
  musicStart: number;
  musicFadeIn: number;
  musicFadeOut: number;
  /** 0..1 focal point used when a square crop needs to shift. */
  cropX: number;
  cropY: number;
  squareGuides: boolean;
}

export interface RecordingSession {
  id: string;
  blob: Blob;
  url: string;
  duration: number;
  width: number;
  height: number;
  mimeType: string;
  createdAt: number;
  clicks: ClickEvent[];
  pointers: PointerSample[];
  hasMic: boolean;
  hasSystemAudio: boolean;
  webcam: WebcamRecording | null;
}

export type EditorMode = 'recorder' | 'editor';

export interface EditorState {
  mode: EditorMode;
  title: string;
  session: RecordingSession | null;
  settings: ProjectSettings;
  zooms: ZoomKeyframe[];
  music: MusicTrack | null;
  audioPeaks: number[];
  audioSilence: { start: number; end: number } | null;
  selectedZoomId: string | null;
  playing: boolean;
  currentTime: number;
  exporting: boolean;
  exportProgress: number;
  exportError: string | null;
  history: HistoryState;
  historyTag: string | null;
  historyAt: number;
}

export interface ExportResult {
  blob: Blob;
  mimeType: string;
  extension: string;
  duration: number;
  width: number;
  height: number;
}

/** Delivery tiers for export. Always rendered at 60 fps. */
export type ExportResolution = '4k' | '2k' | '1080';

export type EditorAction =
  | { type: 'SET_MODE'; mode: EditorMode }
  | { type: 'SET_TITLE'; title: string }
  | { type: 'LOAD_SESSION'; session: RecordingSession; zooms: ZoomKeyframe[] }
  | { type: 'CLEAR_SESSION' }
  | { type: 'ADD_ZOOM'; zoom: ZoomKeyframe }
  | { type: 'SET_ZOOMS'; zooms: ZoomKeyframe[] }
  | { type: 'UPDATE_ZOOM'; id: string; patch: Partial<ZoomKeyframe> }
  | { type: 'DELETE_ZOOM'; id: string }
  | { type: 'SELECT_ZOOM'; id: string | null }
  | { type: 'SET_SETTINGS'; patch: Partial<ProjectSettings> }
  | { type: 'SET_MUSIC'; music: MusicTrack | null }
  | { type: 'SET_AUDIO_ANALYSIS'; analysis: AudioAnalysis }
  | { type: 'SET_PLAYING'; playing: boolean }
  | { type: 'SET_TIME'; time: number }
  | { type: 'SET_EXPORTING'; exporting: boolean; progress?: number; error?: string | null }
  | { type: 'SET_EXPORT_PROGRESS'; progress: number }
  | { type: 'UNDO' }
  | { type: 'REDO' }
  | { type: 'RESET' };
