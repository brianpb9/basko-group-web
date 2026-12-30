import { useEffect, useRef } from 'react';

// Esc menutup jendela dan halaman di belakangnya tidak ikut tergulir.
export function useDialog(onClose) {
  const latest = useRef(onClose);
  latest.current = onClose;
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && latest.current?.();
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, []);
}
