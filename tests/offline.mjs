// npm scripts each receive their own environment on Windows and Unix.
process.env.PORTABLE = '1'
process.env.BROWSER = process.env.OFFLINE_BROWSER || 'msedge'
await import('./browser.mjs')
