import { readSchedule, trackAt } from './schedule.mjs';

const pollIntervalMs = 20_000;
const playbackCheckMs = 250;

export function startSyncedRadio(audio, localTracks, fetchStation, onSync) {
  const files = new Map(localTracks.map(({ id, url }) => [id, url]));
  let reference;
  let slot;
  let seekOnLoad = false;
  let playbackTimer;
  let starting = false;

  function updatePlayback() {
    clearTimeout(playbackTimer);
    if (!reference || document.documentElement.classList.contains('powering-off')) return;

    const now = reference.serverTimeMs + performance.now() - reference.localTimeMs;
    const track = trackAt(reference.schedule, now);
    const url = files.get(track.id);
    if (slot?.startsAt !== track.startsAt || slot?.id !== track.id) {
      slot = track;
      seekOnLoad = true;
      audio.playbackRate = 1;
      if (!url) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      } else if (audio.src !== url) {
        audio.src = url;
      }
    }

    const expected = track.positionMs / 1000;
    if (url && audio.readyState >= 1 && !audio.error && expected < audio.duration) {
      const drift = expected - audio.currentTime;
      if (seekOnLoad || Math.abs(drift) > 0.25) {
        audio.currentTime = expected;
        audio.playbackRate = 1;
        seekOnLoad = false;
      } else {
        audio.playbackRate = Math.abs(drift) < 0.04 ? 1 : 1 + Math.max(-0.005, Math.min(0.005, drift / 12));
      }
      if (audio.paused && !starting) {
        starting = true;
        audio.play().catch(() => {}).finally(() => { starting = false; });
      }
    }

    const untilNextTrack = Math.max(5, track.endsAt - now);
    playbackTimer = setTimeout(updatePlayback, Math.min(playbackCheckMs, untilNextTrack));
  }

  async function poll() {
    let best;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const begin = performance.now();
        const response = await fetchStation();
        const end = performance.now();
        if (!Number.isSafeInteger(response?.serverTimeMs)) throw new Error('Invalid radio clock');
        const rtt = end - begin;
        if (!best || rtt < best.rtt) {
          best = {
            rtt,
            localTimeMs: (begin + end) / 2,
            serverTimeMs: response.serverTimeMs,
            schedule: readSchedule(response),
          };
        }
      } catch {
        if (!best) break;
      }
    }
    setTimeout(poll, pollIntervalMs);
    if (best) {
      const firstSync = !reference;
      reference = best;
      if (firstSync) onSync();
      updatePlayback();
    }
  }

  audio.addEventListener('loadedmetadata', updatePlayback);
  // An unsuccessful shutdown removes the class so the schedule can resume.
  const observer = new MutationObserver(updatePlayback);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  void poll();
}
