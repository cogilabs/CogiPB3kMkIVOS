import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readSchedule } from './schedule.mjs';

const playlistPath = process.argv[2];
if (!playlistPath) throw new Error('Usage: node radio/server.mjs <playlist.json>');

const { epochMs, tracks } = readSchedule(JSON.parse(await readFile(playlistPath, 'utf8')));
const playlist = { version: 1, epochMs, tracks: tracks.map(({ id, durationMs }) => ({ id, durationMs })) };
const host = process.env.PIPBOY_RADIO_HOST || '127.0.0.1';
const port = Number(process.env.PIPBOY_RADIO_PORT ?? 8588);
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid radio port');

const server = createServer({ headersTimeout: 5000, requestTimeout: 5000 }, (request, response) => {
  if (request.method !== 'GET' || request.url !== '/station') {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify({ serverTimeMs: Date.now(), ...playlist }));
});

server.listen(port, host, () => {
  console.log(`Pip-Boy radio listening on ${host}:${server.address().port}`);
});
