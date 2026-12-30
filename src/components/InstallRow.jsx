import React, { useState } from 'react';
import { Share, Smartphone, SquarePlus } from 'lucide-react';
import { askInstall, useInstallMode } from '../lib/install.js';
import { LifeRow } from './LifeParts.jsx';

export default function InstallRow() {
  const mode = useInstallMode();
  const [open, setOpen] = useState(false);
  if (mode === 'none') return null;
  return (
    <section className="section-tight install-row">
      <div className="container">
        <div className="lf-card">
          <LifeRow
            icon={Smartphone}
            title="Pasang di HP"
            sub="Buka langsung dari layar utama"
            onClick={() => (mode === 'prompt' ? askInstall() : setOpen((v) => !v))}
            aria-expanded={mode === 'ios' ? open : undefined}
          />
          {mode === 'ios' && open && (
            <ol className="install-steps">
              <li><Share size={18} aria-hidden="true" /> Tekan <b>Bagikan</b> di browser</li>
              <li><SquarePlus size={18} aria-hidden="true" /> Pilih <b>Tambah ke Layar Utama</b></li>
            </ol>
          )}
        </div>
      </div>
    </section>
  );
}
