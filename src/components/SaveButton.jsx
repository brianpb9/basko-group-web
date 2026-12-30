import React from 'react';
import { Heart } from 'lucide-react';
import { toggleSaved, useSaved } from '../lib/saved.js';

export default function SaveButton({ kind, id, name }) {
  const on = useSaved()[kind].includes(id);
  return (
    <button type="button" className="save-btn" aria-pressed={on} aria-label={`Simpan ${name}`} title={on ? 'Tersimpan' : 'Simpan'} onClick={() => toggleSaved(kind, id)}>
      <Heart size={20} aria-hidden="true" />
    </button>
  );
}
