/** 书籍封面的统一视觉：星空蓝底 + 星点，按书名稳定取色。 */

const COVER_GRADIENTS = [
  'linear-gradient(150deg, #1d2b5c 0%, #263f87 55%, #16204a 100%)',
  'linear-gradient(150deg, #2a2a6d 0%, #4338a3 55%, #1e1e50 100%)',
  'linear-gradient(150deg, #163a63 0%, #1d5a8f 55%, #102847 100%)',
  'linear-gradient(150deg, #2b2360 0%, #5b3fa8 55%, #241a52 100%)',
  'linear-gradient(150deg, #143b52 0%, #1f6a8a 55%, #0f2a3f 100%)',
  'linear-gradient(150deg, #252d72 0%, #3f55b8 55%, #191f52 100%)'
]

const COVER_STARS =
  'radial-gradient(circle at 20% 16%, rgba(255, 255, 255, 0.8) 0 1.4px, transparent 2px), ' +
  'radial-gradient(circle at 72% 24%, rgba(255, 255, 255, 0.55) 0 1px, transparent 1.6px), ' +
  'radial-gradient(circle at 38% 62%, rgba(255, 255, 255, 0.45) 0 1px, transparent 1.6px), ' +
  'radial-gradient(circle at 82% 78%, rgba(255, 255, 255, 0.65) 0 1.3px, transparent 1.9px), ' +
  'radial-gradient(circle at 55% 88%, rgba(255, 255, 255, 0.4) 0 0.9px, transparent 1.5px), '

/** Stable per-title cover gradient so covers do not look uniform. */
export function coverStyle(title: string): { backgroundImage: string } {
  let hash = 0
  for (const char of title.trim()) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 997
  return {
    backgroundImage: `${COVER_STARS}${COVER_GRADIENTS[hash % COVER_GRADIENTS.length]}`
  }
}
