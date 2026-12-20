import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve } from 'node:path';
import { readTracks } from './library.mjs';
import { readSchedule } from './schedule.mjs';

const probe = promisify(execFile);
const directory = resolve(process.argv[2] || 'musics');
const epochMs = process.argv[3] === undefined ? Date.now() : Date.parse(process.argv[3]);
const playlist = { version: 1, epochMs, tracks: [] };
for await (const { file, id } of readTracks(directory)) {
  const { stdout } = await probe('ffprobe', [
    '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1', file,
  ]);
  playlist.tracks.push({ id, durationMs: Math.round(Number(stdout.trim()) * 1000) });
}
readSchedule(playlist);
console.log(JSON.stringify(playlist, null, 2));
