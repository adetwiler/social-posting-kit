// media.mjs - reading a video's size with ffprobe, and finding ffmpeg/ffprobe on any machine.
//
// ffmpeg is only needed for two things: the 4K check on YouTube uploads (if you turn it on) and
// making the 1080x1920 Instagram copy. Everything else works without it.
//
// Install:  Windows  winget install --id Gyan.FFmpeg -e     (then open a NEW terminal)
//           macOS    brew install ffmpeg
// Or point FFMPEG_PATH / FFPROBE_PATH in .env at the .exe files.
import { spawnSync } from 'node:child_process'
import { key } from './env.mjs'

const exe = (name) => (process.platform === 'win32' ? `${name}.exe` : name)

export function tool(name) {
  return key(`${name.toUpperCase()}_PATH`) || exe(name)
}

/** True when the tool runs. */
export function haveTool(name) {
  const r = spawnSync(tool(name), ['-version'], { encoding: 'utf8', windowsHide: true })
  return r.status === 0
}

export const INSTALL_HINT = process.platform === 'win32'
  ? 'Install it with: winget install --id Gyan.FFmpeg -e   then close and reopen your terminal.'
  : 'Install it with: brew install ffmpeg'

/** { width, height, seconds } of the first video stream, or throws with a plain reason. */
export function probeVideo(file) {
  const r = spawnSync(tool('ffprobe'), ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', file], { encoding: 'utf8', windowsHide: true })
  if (r.error && r.error.code === 'ENOENT') throw new Error(`ffprobe was not found. ${INSTALL_HINT}`)
  if (r.status !== 0) throw new Error(`ffprobe could not read ${file}: ${(r.stderr || '').trim() || 'no output'}`)
  const j = JSON.parse(r.stdout || '{}')
  const s = j.streams?.[0] || {}
  return { width: Number(s.width) || 0, height: Number(s.height) || 0, seconds: Number(j.format?.duration) || 0 }
}

export const MIME = {
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mkv': 'video/x-matroska',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
}
