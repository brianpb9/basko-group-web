// Saat rilis baru, Cloud Run mengirim SIGTERM lalu menunggu 10 detik.
// Permintaan yang sedang berjalan diselesaikan dulu, baru server berhenti.
export function stopGracefully(server, { graceMs = 8000 } = {}) {
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), graceMs).unref();
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
