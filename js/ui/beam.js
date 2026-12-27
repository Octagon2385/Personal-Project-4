// How the reading light moves. Lines arrive in bursts, so the light does not follow them step for step:
// it keeps gliding, faster when there is more to catch up on. No DOM here, so the tests can run it.
const TOP_SPEED = 0.9; // photo heights a second
const END = 1.08; // just past the bottom of the photo

// `at` is 0 at the top of the photo and 1 at the bottom. `read` is the share of lines read so far.
export function moveBeam({ at, speed }, { elapsed, found, read }) {
  // It creeps towards a limit while it waits, slower and slower, but never quite arrives.
  const limit = !found ? 0.22 : read < 1 ? 0.97 : END;
  const creep = Math.min(0.06, Math.max(0, limit - at) * 0.25);
  const wanted = read >= 1 ? TOP_SPEED : Math.min(TOP_SPEED, Math.max(creep, (read - at) * 1.2));
  const next = speed + (wanted - speed) * Math.min(1, elapsed * 4);
  return { at: Math.min(END, at + next * elapsed), speed: next };
}
