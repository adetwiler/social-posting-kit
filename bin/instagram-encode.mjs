#!/usr/bin/env node
// Make an Instagram-ready copy of a vertical video: 1080x1920, H.264, AAC, under 300 MB.
// The copy is written next to the original as <name>-ig1080.mp4.
//
//   node bin/instagram-encode.mjs master.mp4
//   node bin/instagram-encode.mjs master.mp4 --out other-folder\clip.mp4
//
// Needs ffmpeg (Windows: winget install --id Gyan.FFmpeg -e, then open a new terminal).
// A video that is not 9:16 is fitted inside 1080x1920 with black bars, never stretched.
import { spawnSync } from 'node:child_process'
import { statSync, existsSync } from 'node:fs'
import { parseArgs, helpIf, run } from '../lib/args.mjs'
import { userPath } from '../lib/paths.mjs'
import { tool, INSTALL_HINT } from '../lib/media.mjs'

const argv = process.argv.slice(2)
helpIf(argv, 'Usage: node bin/instagram-encode.mjs <video> [--out <file.mp4>] [--crf 20]')
const a = parseArgs(argv, { known: ['out', 'crf'] })

const igCopyName = (file) => file.replace(/\.(mp4|mov|m4v|mkv|webm)$/i, '') + '-ig1080.mp4'

run(async () => {
  const src = a.positional[0] ? userPath(a.positional[0]) : null
  if (!src || !existsSync(src)) throw new Error('Which video? node bin/instagram-encode.mjs <video>')
  const out = a.flag('out') ? userPath(a.flag('out')) : igCopyName(src)
  const vf = 'scale=1080:1920:force_original_aspect_ratio=decrease:flags=lanczos,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30'
  const r = spawnSync(tool('ffmpeg'), ['-y', '-hide_banner', '-loglevel', 'error', '-stats', '-i', src, '-vf', vf, '-c:v', 'libx264', '-preset', 'slow', '-crf', String(a.flag('crf', 20)), '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', out], { stdio: 'inherit', windowsHide: true })
  if (r.error?.code === 'ENOENT') throw new Error(`ffmpeg was not found. ${INSTALL_HINT}`)
  if (r.status !== 0) throw new Error('ffmpeg failed (see the lines above).')
  const mb = statSync(out).size / 1e6
  console.log(`\nWrote ${out} (${mb.toFixed(0)} MB)${mb > 300 ? '\nWARNING: still over 300 MB. Run again with --crf 24 (higher number = smaller file).' : ''}`)
})
