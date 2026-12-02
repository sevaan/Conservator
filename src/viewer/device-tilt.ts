// Tilting the phone tilts the painting. The browser must be asked, and on
// iOS the asking has to happen inside a tap.

export interface DeviceTilt {
  stop(): void;
}

type OrientationEventClass = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<'granted' | 'denied'>;
};

export function deviceTiltAvailable(): boolean {
  return typeof DeviceOrientationEvent !== 'undefined' && matchMedia('(pointer: coarse)').matches;
}

const GAIN = 0.6; // degrees of painting per degree of phone
const RECENTRE = 5; // seconds for a held pose to become the new rest

/**
 * Call from a tap. Resolves to null if the player or the browser says no.
 * `onTilt` receives degrees about the horizontal and vertical axes.
 */
export async function startDeviceTilt(onTilt: (x: number, y: number) => void): Promise<DeviceTilt | null> {
  if (!deviceTiltAvailable()) return null;
  const Events = DeviceOrientationEvent as OrientationEventClass;
  if (typeof Events.requestPermission === 'function') {
    try {
      if ((await Events.requestPermission()) !== 'granted') return null;
    } catch {
      return null;
    }
  }

  let rest: { beta: number; gamma: number } | null = null;
  let last = 0;
  const onOrientation = (e: DeviceOrientationEvent) => {
    if (e.beta === null || e.gamma === null) return;
    // beta is front-to-back and gamma side-to-side for a phone held upright;
    // turned on its side they swap.
    const angle = screen.orientation?.angle ?? 0;
    const beta = angle === 90 ? -e.gamma : angle === 270 ? e.gamma : e.beta;
    const gamma = angle === 90 ? e.beta : angle === 270 ? -e.beta : e.gamma;
    const now = e.timeStamp / 1000;
    if (!rest) rest = { beta, gamma };
    // However the phone is held becomes "level" after a few seconds, so
    // only movement tilts the picture.
    const k = last ? 1 - Math.exp(-(now - last) / RECENTRE) : 0;
    last = now;
    rest.beta += (beta - rest.beta) * k;
    rest.gamma += (gamma - rest.gamma) * k;
    onTilt((beta - rest.beta) * GAIN, (gamma - rest.gamma) * GAIN);
  };
  window.addEventListener('deviceorientation', onOrientation);
  return {
    stop() {
      window.removeEventListener('deviceorientation', onOrientation);
      onTilt(0, 0);
    },
  };
}
