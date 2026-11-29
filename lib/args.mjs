// args.mjs - a tiny flag reader shared by every command. No packages.
//
//   const a = parseArgs(process.argv.slice(2))
//   a.flag('title')         value after --title, or null
//   a.has('dry-run')        true when --dry-run is present
//   a.all('playlist')       every value of a repeated flag
//   a.positional            the words that are not flags or flag values
//
// Unknown flags are refused when `known` is given, because a typo in a safety flag
// (--dryrun instead of --dry-run) must never turn into a real post.
export function parseArgs(argv, { known = null, booleans = [], exitOnError = true } = {}) {
  const bools = new Set(booleans)
  const pos = []
  const vals = new Map()
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--') { pos.push(...argv.slice(i + 1)); break }
    if (a.startsWith('--')) {
      let [name, inline] = a.slice(2).split(/=(.*)/s, 2)
      if (known && !known.includes(name)) {
        const msg = `Unknown option --${name}. Run with --help to see the options.`
        if (!exitOnError) throw new Error(msg)
        console.error(`ERROR: ${msg}`)
        process.exit(2)
      }
      let v = true
      if (inline !== undefined) v = inline
      else if (!bools.has(name) && i + 1 < argv.length && !argv[i + 1].startsWith('--')) v = argv[++i]
      if (!vals.has(name)) vals.set(name, [])
      vals.get(name).push(v)
    } else pos.push(a)
  }
  return {
    positional: pos,
    has: (n) => vals.has(n),
    flag: (n, d = null) => { const v = vals.get(n); if (!v) return d; const last = v[v.length - 1]; return last === true ? d : last },
    all: (n) => (vals.get(n) || []).filter((v) => v !== true),
  }
}

/** Print help and exit when --help or -h is given. */
export function helpIf(argv, text) {
  if (argv.includes('--help') || argv.includes('-h')) { console.log(text.trim()); process.exit(0) }
}

/** Run an async main and print a clean error instead of a stack trace for expected failures. */
export function run(main) {
  main().catch((e) => {
    console.error(`\nERROR: ${e.message}`)
    if (process.env.SOCIAL_KIT_DEBUG) console.error(e.stack)
    process.exit(1)
  })
}
