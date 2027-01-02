// The bundled demo sample PDFs (prototype/public/samples, made by prototype/scripts/make-sample-pdfs.mjs): the only
// files explain-page sends to the FREE Gemini key unless FREE_KEY_REAL_CONTENT=1 (see logic.ts, demoOnly).
//
// A file counts as a demo sample when BOTH hold:
// 1. its files.sha256 is one of these. That column is written once at upload (r2-sign) and the UPDATE grant does not
//    list it, so a student's notes cannot drift into the set later; matching one means the very bytes of a sample.
// 2. the page sent carries the sample footer every sample page prints. This catches a stale list: a sample rebuilt with
//    new text must also match its new hash (tests/explain-free-key.test.js recomputes these from the PDFs).
// Neither is a secret: the sha256 is the uploader's own claim, so this guards against mistakes (a team member opening
// Explain on real notes), not against a team member set on forging a hash. The free key is team only either way.
export const DEMO_SAMPLE_SHA256: ReadonlySet<string> = new Set([
  'e026fd21dff1257535d41dfa34fb3086e58dee1a1689290d61a2a4548990681c', // r-ai-m3.pdf
  '928d950f0350cc7ddaf0da93f8a4793649210641b41b17e3551c77b13fa55844', // r-cn-lab.pdf
  'b4ee5e2ba988449c5ac628fc180bb65a185e16664c82da136151381c01535be8', // r-cn-m2-notes.pdf
  '997b468be5831b60d44f4792412731cf88a596c9443b2d0180de484eaac27160', // r-cn-m3.pdf
  'f4a1c7bb4b177e14ab5f1c1f3cfa7cd89cbbcb27b85dfcb200733bebd2cfcfdb', // r-cn-qp23.pdf
  'f567b509237037f8f117a8fdfbda62ed624a989c32c12ed1d9d679e21cc27b42', // r-daa-dp-photos.pdf
  '1e3d2d19c4970fb8c9ee3906f2cc552bbde674c29dfbe1138cee57ffaed6781a', // r-daa-greedy.pdf
  '1c424ac7c3e6fc0ac652785a648daed6a32ea21e5b15f4940326a584ea9c7552', // r-daa-m1-ppt.pdf
  '6ec62f7e4d24a266c01dd918de1c14ede7646a84087ab7821bb8a8cb1738c31d', // r-daa-qp24.pdf
  '7e2f679a2b82a8725fcefa961b9878293739ba57761e734457cd6b3fe305bb35', // r-dbms-norm.pdf
  '0c077eacd204a723d52cfcb4eaf25a1091f975b07d421241c3b0a07d2219f3f4', // r-dsa-trees.pdf
  '18b3911c99889c4155e6767a7909ac6bdf2312786eae6fd921b73f9b01b7c3c5', // r-mc-m3.pdf
  'fc7a1bfdf82f0d6f499745943563644ed48e696389b0114ce970fca1169fc627', // r-ml-svm.pdf
  '98ccc519ed1652ad782830478e93ebd4f611da512907683a6d6a7fdd27f8d70a', // r-os-sched.pdf
  '738b70d69ac0a95cede72e1461324717ef698db0aea3ce9dc58f68a780d6a403', // r-series-tt.pdf
]);

/** The footer on every sample page (make-sample-pdfs.mjs). */
export const DEMO_FOOTER = 'Peerhall demo sample. Generated text, not real course material.';
