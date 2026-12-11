// Labels file: one CSV, page RANGES not single pages.
//   file,page_from,page_to,module,topic          (optional 6th column: subject)
//   daa-greedy.pdf,1,3,M3,Fractional knapsack
// Lines starting with # and blank lines are ignored. A header row is optional.
// module: M1..M4 (also accepts "3" or "daa-m3"), or "none" for pages outside the syllabus.
// topic: exact name from the syllabus, or empty if you only know the module.

export function splitCsvLine(line) {
  const out = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

export function normalizeModule(raw) {
  const s = String(raw).trim().toLowerCase();
  if (s === 'none' || s === '') return s === 'none' ? 'none' : null;
  const m = /(?:^|-)m?([1-4])$/.exec(s);
  return m ? `M${m[1]}` : null;
}

/** Parse CSV text into rows. Throws one Error listing every bad line. */
export function parseLabels(text) {
  const rows = [], errors = [];
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  lines.forEach((raw, idx) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const c = splitCsvLine(line);
    if (c[0].toLowerCase() === 'file' && /page/i.test(c[1] ?? '')) return; // header
    const where = `line ${idx + 1}`;
    if (c.length < 4) return errors.push(`${where}: need at least file,page_from,page_to,module`);
    const from = Number(c[1]);
    const to = c[2] === '' ? from : Number(c[2]);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from) return errors.push(`${where}: bad page range "${c[1]}-${c[2]}"`);
    const module = normalizeModule(c[3]);
    if (!module) return errors.push(`${where}: module "${c[3]}" is not M1-M4 or none`);
    rows.push({ file: c[0], from, to, module, topic: c[4] ?? '', subject: c[5] || null });
  });
  if (errors.length) throw new Error(errors.join('\n'));
  const seen = new Map();
  for (const r of rows) for (let p = r.from; p <= r.to; p++) {
    const k = `${r.file}#${p}`;
    if (seen.has(k)) throw new Error(`page ${p} of ${r.file} is labelled twice`);
    seen.set(k, r);
  }
  return rows;
}

/** Expand ranges to a Map page -> label for one file. */
export function labelsForFile(rows, file) {
  const m = new Map();
  for (const r of rows.filter((x) => x.file === file)) for (let p = r.from; p <= r.to; p++) m.set(p, r);
  return m;
}
