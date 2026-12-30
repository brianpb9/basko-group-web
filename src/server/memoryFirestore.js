// Firestore tiruan di memori untuk mode demo dan tes. Tidak pernah dipakai di produksi.
// Meniru perilaku yang penting: transaksi dengan deteksi konflik + ulang otomatis,
// semua baca harus sebelum tulis, create() gagal bila dokumen sudah ada, undefined ditolak.
import crypto from 'node:crypto';

const MAX_ATTEMPTS = 50;
const tick = () => new Promise((resolve) => setImmediate(resolve));
const clone = (v) => (v === undefined ? undefined : structuredClone(v));
const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date);

function assertDefined(value, where) {
  if (value === undefined) throw new Error(`Nilai undefined tidak didukung Firestore (${where})`);
  if (Array.isArray(value)) value.forEach((v, i) => assertDefined(v, `${where}[${i}]`));
  else if (isPlain(value)) for (const [k, v] of Object.entries(value)) assertDefined(v, `${where}.${k}`);
}

function mergeInto(target, source) {
  const out = { ...target };
  for (const [k, v] of Object.entries(source)) {
    out[k] = isPlain(v) && isPlain(out[k]) ? mergeInto(out[k], v) : v;
  }
  return out;
}

function compare(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

const OPS = {
  '==': (a, b) => a === b,
  '!=': (a, b) => a !== undefined && a !== b,
  in: (a, b) => b.includes(a),
  '<': (a, b) => a !== undefined && a < b,
  '<=': (a, b) => a !== undefined && a <= b,
  '>': (a, b) => a !== undefined && a > b,
  '>=': (a, b) => a !== undefined && a >= b,
  'array-contains': (a, b) => Array.isArray(a) && a.includes(b)
};

class DocSnapshot {
  constructor(ref, data) {
    this.ref = ref;
    this.id = ref.id;
    this.exists = data !== undefined;
    this._data = clone(data);
  }
  data() {
    return clone(this._data);
  }
  get(field) {
    return clone(this._data?.[field]);
  }
}

class QuerySnapshot {
  constructor(docs) {
    this.docs = docs;
    this.size = docs.length;
    this.empty = docs.length === 0;
  }
  forEach(fn) {
    this.docs.forEach(fn);
  }
}

class DocRef {
  constructor(db, col, id) {
    Object.assign(this, { db, col, id, path: `${col}/${id}` });
  }
  async get() {
    await tick();
    return this.db._readDoc(this);
  }
  async set(data, opts) {
    await tick();
    this.db._apply([{ type: 'set', ref: this, data, opts }]);
  }
  async create(data) {
    await tick();
    this.db._apply([{ type: 'create', ref: this, data }]);
  }
  async update(data) {
    await tick();
    this.db._apply([{ type: 'update', ref: this, data }]);
  }
  async delete() {
    await tick();
    this.db._apply([{ type: 'delete', ref: this }]);
  }
}

class Query {
  constructor(db, col, filters = [], order = null, max = Infinity) {
    Object.assign(this, { db, col, filters, order, max });
  }
  where(field, op, value) {
    if (!OPS[op]) throw new Error(`Operator ${op} tidak didukung`);
    return new Query(this.db, this.col, [...this.filters, { field, op, value }], this.order, this.max);
  }
  orderBy(field, dir = 'asc') {
    return new Query(this.db, this.col, this.filters, { field, dir }, this.max);
  }
  limit(n) {
    return new Query(this.db, this.col, this.filters, this.order, n);
  }
  async get() {
    await tick();
    return this.db._runQuery(this);
  }
}

class CollectionRef extends Query {
  doc(id) {
    const docId = id === undefined ? crypto.randomBytes(10).toString('hex') : String(id);
    if (!docId || docId.includes('/')) throw new Error('ID dokumen tidak valid');
    return new DocRef(this.db, this.col, docId);
  }
  async add(data) {
    const ref = this.doc();
    await ref.set(data);
    return ref;
  }
}

class WriteQueue {
  constructor() {
    this.writes = [];
  }
  set(ref, data, opts) {
    this.writes.push({ type: 'set', ref, data: clone(data), opts });
    return this;
  }
  create(ref, data) {
    this.writes.push({ type: 'create', ref, data: clone(data) });
    return this;
  }
  update(ref, data) {
    this.writes.push({ type: 'update', ref, data: clone(data) });
    return this;
  }
  delete(ref) {
    this.writes.push({ type: 'delete', ref });
    return this;
  }
}

class Batch extends WriteQueue {
  constructor(db) {
    super();
    this.db = db;
  }
  async commit() {
    await tick();
    this.db._apply(this.writes);
  }
}

class Transaction extends WriteQueue {
  constructor(db) {
    super();
    this.db = db;
    this.reads = [];
  }
  async get(target) {
    if (this.writes.length) throw new Error('Transaksi Firestore: semua baca harus sebelum tulis');
    await tick();
    const snap = target instanceof DocRef ? this.db._readDoc(target) : this.db._runQuery(target);
    this.reads.push({ target, print: this.db._fingerprint(target) });
    return snap;
  }
}

export class MemoryFirestore {
  constructor() {
    this.cols = new Map();
    this.version = 0;
  }
  collection(name) {
    return new CollectionRef(this, name);
  }
  batch() {
    return new Batch(this);
  }
  async runTransaction(fn) {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const tx = new Transaction(this);
      const result = await fn(tx);
      await tick();
      if (tx.reads.every((r) => this._fingerprint(r.target) === r.print)) {
        this._apply(tx.writes);
        return result;
      }
    }
    throw new Error('Transaksi gagal: terlalu banyak konflik');
  }
  _col(name) {
    if (!this.cols.has(name)) this.cols.set(name, new Map());
    return this.cols.get(name);
  }
  _readDoc(ref) {
    return new DocSnapshot(ref, this._col(ref.col).get(ref.id)?.data);
  }
  _match(q) {
    let rows = [...this._col(q.col).entries()].filter(([, row]) =>
      q.filters.every((f) => OPS[f.op](row.data[f.field], f.value))
    );
    if (q.order) {
      const { field, dir } = q.order;
      rows = rows
        .filter(([, row]) => row.data[field] !== undefined)
        .sort(([, a], [, b]) => compare(a.data[field], b.data[field]) * (dir === 'desc' ? -1 : 1));
    }
    return rows.slice(0, q.max);
  }
  _runQuery(q) {
    return new QuerySnapshot(this._match(q).map(([id, row]) => new DocSnapshot(new DocRef(this, q.col, id), row.data)));
  }
  _fingerprint(target) {
    if (target instanceof DocRef) return String(this._col(target.col).get(target.id)?.version ?? 'none');
    return this._match(target).map(([id, row]) => `${id}@${row.version}`).join('|');
  }
  // Semua tulisan diperiksa dulu, baru diterapkan, supaya batch/transaksi bersifat semua-atau-tidak-sama-sekali.
  _apply(writes) {
    const staged = new Map();
    const current = (ref) => (staged.has(ref.path) ? staged.get(ref.path).data : this._col(ref.col).get(ref.id)?.data);
    for (const w of writes) {
      const existing = current(w.ref);
      if (w.type !== 'delete') assertDefined(w.data, w.ref.path);
      if (w.type === 'create' && existing !== undefined) {
        throw Object.assign(new Error(`Dokumen sudah ada: ${w.ref.path}`), { code: 6 });
      }
      if (w.type === 'update' && existing === undefined) {
        throw Object.assign(new Error(`Dokumen tidak ada: ${w.ref.path}`), { code: 5 });
      }
      let next;
      if (w.type === 'delete') next = undefined;
      else if (w.type === 'update') next = { ...existing, ...clone(w.data) };
      else if (w.opts?.merge && existing) next = mergeInto(existing, clone(w.data));
      else next = clone(w.data);
      staged.set(w.ref.path, { ref: w.ref, data: next });
    }
    for (const { ref, data } of staged.values()) {
      this.version += 1;
      if (data === undefined) this._col(ref.col).delete(ref.id);
      else this._col(ref.col).set(ref.id, { data, version: this.version });
    }
  }
}
