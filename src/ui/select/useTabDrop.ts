import { useEffect, useRef, useState } from 'react';

// Files dragged from the desktop, anywhere over the window. Returns true while they hang over it.
export function useTabDrop(onDrop: (files: File[]) => void, blocked: () => boolean): boolean {
  const [over, setOver] = useState(false);
  const latest = useRef({ onDrop, blocked });
  useEffect(() => {
    latest.current = { onDrop, blocked };
  });

  useEffect(() => {
    let depth = 0; // every child the pointer crosses sends its own enter and leave
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false;
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      if (!latest.current.blocked()) setOver(true);
    };
    const move = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault(); // or the browser would open the file
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setOver(false);
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setOver(false);
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length > 0 && !latest.current.blocked()) latest.current.onDrop(files);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragover', move);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragover', move);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, []);

  return over;
}
