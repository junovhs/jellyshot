/**
 * Canonical orthographic perch-camera projection constants and URL parameter parser.
 * Zero Three.js or DOM dependencies so Node tests, scripts, bakers, and runtime share one source of truth.
 */

export const CAMERA_PITCH_DEG = 18;
export const CAMERA_PITCH = Math.PI / 10;
export const BASELINE_PITCH = 0.42;
export const PITCH_SIN = Math.sin(CAMERA_PITCH);
export const PITCH_COS = Math.cos(CAMERA_PITCH);

/**
 * Parse `?pitch=` (radians in (0, pi/2)) or `?pitchDeg=` (degrees in (0, 90)) from a query string.
 * Returns `fallback` when missing, non-numeric, or out of range.
 */
export function parsePitchParam(search, fallback = CAMERA_PITCH) {
  const params = search instanceof URLSearchParams ? search : new URLSearchParams(search || '');
  const rawRad = params.get('pitch');
  if (rawRad !== null && rawRad.trim() !== '') {
    const rad = Number(rawRad);
    if (Number.isFinite(rad) && rad > 0 && rad < Math.PI / 2) return rad;
    return fallback;
  }
  const rawDeg = params.get('pitchDeg');
  if (rawDeg !== null && rawDeg.trim() !== '') {
    const deg = Number(rawDeg);
    if (Number.isFinite(deg) && deg > 0 && deg < 90) return deg * Math.PI / 180;
  }
  return fallback;
}
