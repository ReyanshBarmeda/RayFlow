import {
  createContext,
  useContext,
  useReducer,
  type Dispatch,
  type ReactNode,
} from 'react';
import { DEFAULT_BACKGROUND_ID } from '../engine/backgrounds';
import { normalizeZoom, sortZooms } from '../engine/zoom';
import type {
  EditorAction,
  EditorState,
  HistoryState,
  ProjectSettings,
  ProjectSnapshot,
} from '../types';

export const DEFAULT_SETTINGS: ProjectSettings = {
  aspectRatio: '16:9',
  padding: 48,
  borderRadius: 18,
  shadowBlur: 60,
  inset: 0,
  background: DEFAULT_BACKGROUND_ID,
  zoomLevel: 1.6,
  springSpeed: 'smooth',
  showCursor: true,
  cursorSize: 26,
  trimStart: 0,
  trimEnd: 0,
  playbackSpeed: 1,
  webcamEnabled: true,
  webcamSize: 22,
  webcamPosition: 'bottom-right',
  webcamShape: 'circle',
  webcamMirror: true,
  motionBlur: true,
  volume: 1,
  muted: false,
  audioFadeIn: 0,
  audioFadeOut: 0,
  musicVolume: 0.45,
  musicLoop: true,
  musicStart: 0,
  musicFadeIn: 0.8,
  musicFadeOut: 1.2,
  cropX: 0.5,
  cropY: 0.5,
  squareGuides: true,
};

const HISTORY_LIMIT = 80;
const COALESCE_MS = 650;

const emptyHistory = (): HistoryState => ({ past: [], future: [] });

const initialState: EditorState = {
  mode: 'recorder',
  title: 'Untitled recording',
  session: null,
  settings: DEFAULT_SETTINGS,
  zooms: [],
  music: null,
  audioPeaks: [],
  audioSilence: null,
  selectedZoomId: null,
  playing: false,
  currentTime: 0,
  exporting: false,
  exportProgress: 0,
  exportError: null,
  history: emptyHistory(),
  historyTag: null,
  historyAt: 0,
};

function snapshotOf(state: EditorState): ProjectSnapshot {
  return {
    title: state.title,
    settings: { ...state.settings },
    zooms: state.zooms.map((zoom) => ({ ...zoom })),
    music: state.music,
  };
}

/** Pushes the pre-action state unless an identical control is still being dragged. */
function record(
  state: EditorState,
  next: EditorState,
  tag: string | null,
): EditorState {
  const now = Date.now();
  const coalesce = Boolean(tag && state.historyTag === tag && now - state.historyAt < COALESCE_MS);
  if (coalesce) {
    return { ...next, history: state.history, historyTag: tag, historyAt: now };
  }
  return {
    ...next,
    history: {
      past: [...state.history.past, snapshotOf(state)].slice(-HISTORY_LIMIT),
      future: [],
    },
    historyTag: tag,
    historyAt: now,
  };
}

function applySnapshot(state: EditorState, snapshot: ProjectSnapshot): EditorState {
  return {
    ...state,
    title: snapshot.title,
    settings: snapshot.settings,
    zooms: snapshot.zooms,
    music: snapshot.music,
    selectedZoomId: snapshot.zooms.some((zoom) => zoom.id === state.selectedZoomId)
      ? state.selectedZoomId
      : (snapshot.zooms[0]?.id ?? null),
  };
}

function reducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case 'SET_MODE':
      return { ...state, mode: action.mode, playing: false };

    case 'SET_TITLE':
      return record(state, { ...state, title: action.title }, 'title');

    case 'LOAD_SESSION': {
      const { session } = action;
      return {
        ...state,
        mode: 'editor',
        title: `Recording ${new Date(session.createdAt).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        })}`,
        session,
        zooms: sortZooms(action.zooms),
        music: null,
        audioPeaks: [],
        audioSilence: null,
        selectedZoomId: action.zooms[0]?.id ?? null,
        currentTime: 0,
        playing: false,
        history: emptyHistory(),
        historyTag: null,
        historyAt: 0,
        settings: {
          ...state.settings,
          trimStart: 0,
          trimEnd: session.duration,
        },
      };
    }

    case 'CLEAR_SESSION':
      return {
        ...state,
        mode: 'recorder',
        session: null,
        zooms: [],
        music: null,
        audioPeaks: [],
        audioSilence: null,
        selectedZoomId: null,
        currentTime: 0,
        playing: false,
        history: emptyHistory(),
        historyTag: null,
        historyAt: 0,
        settings: { ...state.settings, trimStart: 0, trimEnd: 0 },
      };

    case 'ADD_ZOOM':
      return record(
        state,
        {
          ...state,
          zooms: sortZooms([...state.zooms, action.zoom]),
          selectedZoomId: action.zoom.id,
        },
        null,
      );

    case 'SET_ZOOMS':
      return record(
        state,
        {
          ...state,
          zooms: sortZooms(action.zooms),
          selectedZoomId: action.zooms[0]?.id ?? null,
        },
        null,
      );

    case 'UPDATE_ZOOM': {
      const duration = state.session?.duration ?? 0;
      const zooms = state.zooms.map((zoom) =>
        zoom.id === action.id ? normalizeZoom({ ...zoom, ...action.patch }, duration) : zoom,
      );
      const keys = Object.keys(action.patch).sort().join(',');
      return record(state, { ...state, zooms: sortZooms(zooms) }, `zoom:${action.id}:${keys}`);
    }

    case 'DELETE_ZOOM':
      return record(
        state,
        {
          ...state,
          zooms: state.zooms.filter((zoom) => zoom.id !== action.id),
          selectedZoomId: state.selectedZoomId === action.id ? null : state.selectedZoomId,
        },
        null,
      );

    case 'SELECT_ZOOM':
      return { ...state, selectedZoomId: action.id };

    case 'SET_SETTINGS': {
      const settings = { ...state.settings, ...action.patch };
      const duration = state.session?.duration ?? 0;
      if (action.patch.trimStart !== undefined || action.patch.trimEnd !== undefined) {
        const start = Math.max(0, Math.min(settings.trimStart, settings.trimEnd - 0.2));
        const end = Math.min(duration, Math.max(settings.trimEnd, start + 0.2));
        settings.trimStart = start;
        settings.trimEnd = end;
      }
      const fadeLimit = Math.max(0, settings.trimEnd - settings.trimStart);
      settings.audioFadeIn = Math.min(Math.max(0, settings.audioFadeIn), fadeLimit / 2);
      settings.audioFadeOut = Math.min(Math.max(0, settings.audioFadeOut), fadeLimit / 2);
      settings.musicFadeIn = Math.min(Math.max(0, settings.musicFadeIn), fadeLimit / 2);
      settings.musicFadeOut = Math.min(Math.max(0, settings.musicFadeOut), fadeLimit / 2);
      const keys = Object.keys(action.patch).sort().join(',');
      return record(state, { ...state, settings }, `settings:${keys}`);
    }

    case 'SET_MUSIC':
      return record(state, { ...state, music: action.music }, null);

    case 'SET_AUDIO_ANALYSIS':
      return {
        ...state,
        audioPeaks: action.analysis.peaks,
        audioSilence: action.analysis.silence,
      };

    case 'SET_PLAYING':
      return { ...state, playing: action.playing };

    case 'SET_TIME':
      return { ...state, currentTime: action.time };

    case 'SET_EXPORTING':
      return {
        ...state,
        exporting: action.exporting,
        exportProgress: action.progress ?? (action.exporting ? 0 : state.exportProgress),
        exportError: action.error ?? null,
      };

    case 'SET_EXPORT_PROGRESS':
      return { ...state, exportProgress: action.progress };

    case 'UNDO': {
      if (!state.history.past.length) return state;
      const previous = state.history.past[state.history.past.length - 1];
      return {
        ...applySnapshot(state, previous),
        history: {
          past: state.history.past.slice(0, -1),
          future: [snapshotOf(state), ...state.history.future].slice(0, HISTORY_LIMIT),
        },
        historyTag: null,
        historyAt: 0,
        playing: false,
      };
    }

    case 'REDO': {
      if (!state.history.future.length) return state;
      const next = state.history.future[0];
      return {
        ...applySnapshot(state, next),
        history: {
          past: [...state.history.past, snapshotOf(state)].slice(-HISTORY_LIMIT),
          future: state.history.future.slice(1),
        },
        historyTag: null,
        historyAt: 0,
        playing: false,
      };
    }

    case 'RESET': {
      const duration = state.session?.duration ?? 0;
      return record(
        state,
        {
          ...state,
          settings: { ...DEFAULT_SETTINGS, trimStart: 0, trimEnd: duration },
          zooms: [],
          selectedZoomId: null,
          currentTime: 0,
          playing: false,
        },
        null,
      );
    }

    default:
      return state;
  }
}

const StateContext = createContext<EditorState | null>(null);
const DispatchContext = createContext<Dispatch<EditorAction> | null>(null);

export function EditorProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  return (
    <StateContext.Provider value={state}>
      <DispatchContext.Provider value={dispatch}>{children}</DispatchContext.Provider>
    </StateContext.Provider>
  );
}

export function useEditor(): EditorState {
  const state = useContext(StateContext);
  if (!state) throw new Error('useEditor must be used inside <EditorProvider>.');
  return state;
}

export function useEditorDispatch(): Dispatch<EditorAction> {
  const dispatch = useContext(DispatchContext);
  if (!dispatch) throw new Error('useEditorDispatch must be used inside <EditorProvider>.');
  return dispatch;
}
