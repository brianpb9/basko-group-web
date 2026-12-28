import React, { useState } from 'react';
import { addDoc, collection } from 'firebase/firestore';
import { X, CheckCircle2, ExternalLink } from 'lucide-react';
import {
  auth,
  db,
  OperationType,
  handleFirestoreError,
  signInWithGoogle,
  getStandaloneUrl,
  isEmbeddedPreview
} from '../firebase.js';

export default function InquiryModal({ defaultType, defaultProperty, user, onClose }) {
  const [inquiryType, setInquiryType] = useState(defaultType || 'ballroom_wedding');
  const [propertyName, setPropertyName] = useState(defaultProperty || 'Grand Basko Hotel — Grand Ballroom');
  const [contactName, setContactName] = useState(user?.displayName || '');
  const [contactEmail, setContactEmail] = useState(user?.email || '');
  const [contactPhone, setContactPhone] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [estimatedGuests, setEstimatedGuests] = useState(300);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [popupFallback, setPopupFallback] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg('');
    setPopupFallback(false);

    if (!contactName.trim() || !contactEmail.trim() || !contactPhone.trim() || !notes.trim()) {
      setErrorMsg('Mohon lengkapi nama, email, nomor WhatsApp, dan detail kebutuhan Anda.');
      return;
    }

    setSubmitting(true);
    try {
      let currentUser = auth.currentUser;
      if (!currentUser) {
        try {
          currentUser = await signInWithGoogle();
          if (!currentUser) {
            setSubmitting(false);
            return;
          }
        } catch (authErr) {
          const code = authErr?.code || '';
          if (
            isEmbeddedPreview() ||
            code === 'auth/popup-blocked' ||
            code === 'auth/popup-closed-by-user' ||
            code === 'auth/cancelled-popup-request' ||
            code === 'auth/unauthorized-domain'
          ) {
            setPopupFallback(true);
            setErrorMsg('Masuk dengan Google diperlukan agar tim kami dapat melacak pengajuan Anda.');
          } else {
            setErrorMsg('Gagal masuk dengan Google. Silakan coba lagi.');
          }
          setSubmitting(false);
          return;
        }
      }

      const payload = {
        ownerId: currentUser.uid,
        inquiryType,
        propertyName,
        contactName: contactName.trim().slice(0, 120),
        contactEmail: contactEmail.trim().slice(0, 160),
        contactPhone: contactPhone.trim().slice(0, 32),
        eventDate: eventDate || '',
        estimatedGuests: Math.max(0, Math.min(5000, Math.trunc(Number(estimatedGuests) || 0))),
        notes: notes.trim().slice(0, 800),
        status: 'received',
        createdAt: new Date().toISOString()
      };

      try {
        await addDoc(collection(db, 'inquiries'), payload);
        setSubmitted(true);
      } catch (fsErr) {
        handleFirestoreError(fsErr, OperationType.CREATE, 'inquiries');
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal mengirim permintaan.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <div>
            <h3>Permintaan Ballroom, MICE & Leasing Mall</h3>
            <div style={{ fontSize: 13, color: 'var(--muted)' }}>
              Tim Sales & Leasing Basko Group akan menghubungi Anda dalam 1×24 jam
            </div>
          </div>
          <button type="button" className="icon-close" onClick={onClose} aria-label="Tutup">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {submitted ? (
            <div style={{ textAlign: 'center', padding: '24px 12px' }}>
              <CheckCircle2 size={44} color="var(--emerald-ink)" style={{ margin: '0 auto 12px' }} />
              <h4 style={{ margin: '0 0 8px', fontSize: 20, fontWeight: 800 }}>Permintaan Berhasil Dikirim</h4>
              <p style={{ margin: '0 0 22px', color: 'var(--muted)', fontSize: 14 }}>
                Terima kasih, {contactName}. Tim {propertyName} telah menerima permintaan Anda dan akan menghubungi melalui WhatsApp atau email.
              </p>
              <button type="button" className="btn btn-primary" onClick={onClose}>
                Tutup
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit}>
              {errorMsg && (
                <div className="alert-box alert-error" role="alert">
                  <div>{errorMsg}</div>
                  {popupFallback && (
                    <a
                      href={getStandaloneUrl()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-outline btn-sm"
                      style={{ marginTop: 10 }}
                    >
                      <ExternalLink size={14} /> Open in Browser to Sign In
                    </a>
                  )}
                </div>
              )}

              <div className="form-grid">
                <div className="form-field">
                  <label htmlFor="inq-type">Jenis Kebutuhan</label>
                  <select id="inq-type" value={inquiryType} onChange={(e) => setInquiryType(e.target.value)}>
                    <option value="ballroom_wedding">Pernikahan & Grand Ballroom</option>
                    <option value="corporate_mice">Konferensi / Rapat Korporasi (MICE)</option>
                    <option value="mall_leasing">Sewa Gerai / Leasing Tenant Mall</option>
                  </select>
                </div>
                <div className="form-field">
                  <label htmlFor="inq-prop">Properti Tujuan</label>
                  <select id="inq-prop" value={propertyName} onChange={(e) => setPropertyName(e.target.value)}>
                    <option value="Grand Basko Hotel — Grand Ballroom">Grand Basko Hotel — Grand Ballroom</option>
                    <option value="Basko City Resort — Event & Sky Lounge">Basko City Resort — Event & Sky Lounge</option>
                    <option value="Basko City Mall — Leasing & Atrium Event">Basko City Mall — Leasing & Atrium Event</option>
                    <option value="Basko Grand Mall — Leasing & Atrium Event">Basko Grand Mall — Leasing & Atrium Event</option>
                  </select>
                </div>
                <div className="form-field">
                  <label htmlFor="inq-name">Nama Lengkap / PIC</label>
                  <input
                    id="inq-name"
                    type="text"
                    required
                    maxLength={120}
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Nama lengkap atau perusahaan"
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="inq-phone">No. WhatsApp</label>
                  <input
                    id="inq-phone"
                    type="tel"
                    required
                    maxLength={32}
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="0812-xxxx-xxxx"
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="inq-email">Email</label>
                  <input
                    id="inq-email"
                    type="email"
                    required
                    maxLength={160}
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="pic@perusahaan.com"
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="inq-date">Perkiraan Tanggal / Estimasi Tamu</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 110px', gap: 8 }}>
                    <input
                      id="inq-date"
                      type="date"
                      value={eventDate}
                      onChange={(e) => setEventDate(e.target.value)}
                    />
                    <input
                      type="number"
                      min={0}
                      max={5000}
                      value={estimatedGuests}
                      onChange={(e) => setEstimatedGuests(e.target.value)}
                      placeholder="Tamu"
                    />
                  </div>
                </div>
                <div className="form-field full">
                  <label htmlFor="inq-notes">Detail Kebutuhan Acara atau Brand Tenant</label>
                  <textarea
                    id="inq-notes"
                    rows={4}
                    required
                    maxLength={800}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ceritakan konsep acara, jumlah peserta, atau kategori gerai/luas m² yang Anda butuhkan..."
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 22, gap: 10 }}>
                <button type="button" className="btn btn-outline" onClick={onClose}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary btn-lg" disabled={submitting}>
                  {submitting ? 'Mengirim...' : user ? 'Kirim Permintaan' : 'Masuk Google & Kirim'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
