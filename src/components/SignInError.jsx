import React from 'react';
import { ExternalLink } from 'lucide-react';
import { getStandaloneUrl } from '../firebase.js';

// Kotak pesan gagal. error boleh berupa teks atau Error dari ensureSignedIn().
export default function SignInError({ error, style }) {
  if (!error) return null;
  return (
    <div className="alert-box alert-error" role="alert" style={style}>
      <div>{typeof error === 'string' ? error : error.message}</div>
      {error.popupBlocked && (
        <a href={getStandaloneUrl()} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm" style={{ marginTop: 10 }}>
          <ExternalLink size={14} /> Buka di tab baru
        </a>
      )}
    </div>
  );
}
