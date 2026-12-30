// Pembantu kecil yang dipakai banyak jalur API.

export const adminLabelOf = (req) => req.user?.email || 'admin-api';

export const docsOf = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

export const newestFirst = (key = 'createdAt') => (a, b) => String(b[key] || '').localeCompare(String(a[key] || ''));

export const byCmsOrder = (a, b) =>
  Number(a.sortOrder ?? 99) - Number(b.sortOrder ?? 99) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));

export function csvSafeCell(val) {
  let s = String(val ?? '');
  // Prevent CSV formula injection in Excel / Google Sheets
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}
