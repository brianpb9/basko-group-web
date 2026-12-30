import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
import './life.css';
import { setupInstall } from './lib/install.js';
import { currentTheme } from './lib/theme.js';

document.documentElement.dataset.theme = currentTheme();
setupInstall();

// Setelah rilis baru, tab lama meminta berkas yang sudah tidak ada. Muat ulang sekali agar memakai versi baru.
window.addEventListener('vite:preloadError', (event) => {
  let last = 0;
  try {
    last = Number(sessionStorage.getItem('basko_reload_at')) || 0;
    if (Date.now() - last < 30000) return;
    sessionStorage.setItem('basko_reload_at', String(Date.now()));
  } catch {
    return; // Tanpa penyimpanan kita tidak bisa mencegah muat ulang berulang.
  }
  event.preventDefault();
  window.location.reload();
});

class ErrorBoundary extends React.Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main style={{ maxWidth: 420, margin: '20vh auto', padding: 20, textAlign: 'center' }}>
        <h1 style={{ fontSize: 22 }}>Halaman gagal dimuat</h1>
        <p>Pesanan yang sudah tersimpan tetap aman. Muat ulang untuk melanjutkan.</p>
        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Muat ulang</button>
      </main>
    );
  }
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
