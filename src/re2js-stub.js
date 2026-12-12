// Pengganti ringan untuk 're2js' (hanya dipakai fitur Firestore Pipelines yang tidak digunakan AEIN).
export const RE2JS = {
  compile(p) {
    const r = new RegExp(p);
    return { matches: (s) => new RegExp('^(?:' + p + ')$').test(s), test: (s) => r.test(s) };
  },
};
export default { RE2JS };
