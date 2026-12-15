import { EditorMode } from './components/Editor/EditorMode';
import { RecorderMode } from './components/Recorder/RecorderMode';
import { useEditor } from './context/EditorContext';

export default function App() {
  const { mode } = useEditor();
  return mode === 'editor' ? <EditorMode /> : <RecorderMode />;
}
