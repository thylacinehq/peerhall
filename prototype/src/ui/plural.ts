/** "1 file", "2 files". English copy only; pass the plural for irregular words ("copy", "copies"). */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
