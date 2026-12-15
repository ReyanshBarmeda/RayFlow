import { Download, Redo2, Undo2, Video } from 'lucide-react';
import { useEditor, useEditorDispatch } from '../../context/EditorContext';
import { LogoMark } from '../ui/Logo';
import { Segmented } from '../ui/Segmented';
import type { AspectRatio } from '../../types';

export function TopBar({ onExport }: { onExport: () => void }) {
  const { title, settings, history } = useEditor();
  const dispatch = useEditorDispatch();

  return (
    <header className="relative z-30 grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-4 border-b border-white/[0.06] bg-ink-950/75 px-4 backdrop-blur-xl">
      <div className="flex min-w-0 items-center gap-2.5">
        <LogoMark size={27} className="shrink-0 drop-shadow-[0_3px_10px_rgba(109,123,255,0.35)]" />
        <div className="flex min-w-0 items-center gap-1.5">
          <input
            value={title}
            onChange={(event) => dispatch({ type: 'SET_TITLE', title: event.target.value })}
            className="w-28 truncate rounded-md border border-transparent bg-transparent px-1.5 py-1 text-[13px] font-semibold tracking-[-0.01em] text-zinc-100 outline-none transition hover:border-white/[0.07] hover:bg-white/[0.03] focus:border-accent-500/40 focus:bg-ink-900 xl:w-48"
            aria-label="Project title"
          />
        </div>
        <div className="mx-0.5 h-4 w-px bg-white/[0.08]" />
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            disabled={!history.past.length}
            onClick={() => dispatch({ type: 'UNDO' })}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-500 transition hover:bg-white/[0.06] hover:text-zinc-200 disabled:opacity-25 disabled:hover:bg-transparent disabled:hover:text-zinc-500"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!history.future.length}
            onClick={() => dispatch({ type: 'REDO' })}
            title="Redo (Ctrl+Shift+Z)"
            aria-label="Redo"
            className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-500 transition hover:bg-white/[0.06] hover:text-zinc-200 disabled:opacity-25 disabled:hover:bg-transparent disabled:hover:text-zinc-500"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex items-center justify-center">
        <Segmented<AspectRatio>
          value={settings.aspectRatio}
          onChange={(aspectRatio) => dispatch({ type: 'SET_SETTINGS', patch: { aspectRatio } })}
          className="w-[236px]"
          options={[
            { value: '16:9', label: '16:9', title: 'YouTube / desktop' },
            { value: '9:16', label: '9:16', title: 'Shorts / Reels / TikTok' },
            { value: '1:1', label: '1:1', title: 'Social square' },
            { value: 'auto', label: 'Auto', title: 'Match the recording' },
          ]}
        />
      </div>

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => dispatch({ type: 'CLEAR_SESSION' })}
          title="New recording"
          aria-label="New recording"
          className="flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-[11px] font-medium text-zinc-400 ring-1 ring-white/[0.08] transition hover:bg-white/[0.05] hover:text-zinc-100"
        >
          <Video className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">New recording</span>
        </button>
        <button
          type="button"
          onClick={onExport}
          className="flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-accent-500 px-3.5 text-[11px] font-semibold text-white shadow-[0_6px_20px_-6px_rgba(109,123,255,0.75),inset_0_1px_0_rgba(255,255,255,0.18)] transition hover:bg-accent-600"
        >
          <Download className="h-3.5 w-3.5" />
          Export video
        </button>
      </div>
    </header>
  );
}
