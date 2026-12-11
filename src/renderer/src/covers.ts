/** 书籍封面的统一视觉：低饱和的纸张与墨色，按书名稳定取色。 */

const COVER_GRADIENTS = [
  'linear-gradient(160deg, #4b5560 0%, #333b44 100%)',
  'linear-gradient(160deg, #4d5c54 0%, #36423b 100%)',
  'linear-gradient(160deg, #5b5048 0%, #423a33 100%)',
  'linear-gradient(160deg, #4a5568 0%, #353e4c 100%)',
  'linear-gradient(160deg, #55505f 0%, #3c3745 100%)',
  'linear-gradient(160deg, #4c595d 0%, #364144 100%)',
  'linear-gradient(160deg, #5d5545 0%, #443e32 100%)',
  'linear-gradient(160deg, #47525a 0%, #323a40 100%)'
]

const COVER_SHEEN = 'radial-gradient(120% 85% at 15% 0%, rgba(255, 255, 255, 0.1), transparent 58%)'

/** Stable per-title cover gradient so covers do not look uniform. */
export function coverStyle(title: string): { backgroundImage: string } {
  let hash = 0
  for (const char of title.trim()) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 997
  return {
    backgroundImage: `${COVER_SHEEN}, ${COVER_GRADIENTS[hash % COVER_GRADIENTS.length]}`
  }
}
