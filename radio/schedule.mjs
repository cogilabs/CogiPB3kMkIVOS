export function readSchedule(value) {
  if (value?.version !== 1 || !Number.isSafeInteger(value.epochMs) ||
      !Array.isArray(value.tracks) || value.tracks.length < 1 || value.tracks.length > 1000) {
    throw new Error('Invalid radio schedule');
  }

  let totalMs = 0;
  const tracks = value.tracks.map(track => {
    if (typeof track?.id !== 'string' || !/^[0-9a-f]{64}$/.test(track.id) ||
        !Number.isInteger(track.durationMs) || track.durationMs < 1 || track.durationMs > 86_400_000) {
      throw new Error('Invalid radio track');
    }
    const startMs = totalMs;
    totalMs += track.durationMs;
    return { id: track.id, durationMs: track.durationMs, startMs };
  });
  return { epochMs: value.epochMs, tracks, totalMs };
}

export function trackAt(schedule, timeMs) {
  const elapsedMs = timeMs - schedule.epochMs;
  const cycleStart = schedule.epochMs + Math.floor(elapsedMs / schedule.totalMs) * schedule.totalMs;
  const track = schedule.tracks.find(track => timeMs - cycleStart < track.startMs + track.durationMs);
  const startsAt = cycleStart + track.startMs;
  return { id: track.id, startsAt, endsAt: startsAt + track.durationMs, positionMs: timeMs - startsAt };
}
