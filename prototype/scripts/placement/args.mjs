// Tiny argv parser: --flag value, --dry-run and --no-keywords are booleans, the rest are positional.
export function parseArgs(argv) {
  const a = { _: [], provider: 'mock' };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (t === '--dry-run') a.dryRun = true;
    else if (t === '--no-keywords') a.noKeywords = true;
    else if (t.startsWith('--')) a[t.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = argv[++i];
    else a._.push(t);
  }
  return a;
}
