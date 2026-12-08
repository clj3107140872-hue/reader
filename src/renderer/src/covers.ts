/** 书籍封面的统一视觉：深蓝到靛紫的平滑渐变，按书名稳定取色。 */

const COVER_GRADIENTS = [
  'linear-gradient(155deg, #2a427e 0%, #3c63b0 52%, #1a2a55 100%)',
  'linear-gradient(155deg, #34306d 0%, #5548a6 52%, #221f4d 100%)',
  'linear-gradient(155deg, #1c4568 0%, #2f6c96 52%, #142f4b 100%)',
  'linear-gradient(155deg, #352a66 0%, #6048a4 52%, #241a4c 100%)',
  'linear-gradient(155deg, #1a475c 0%, #2b728c 52%, #12313f 100%)',
  'linear-gradient(155deg, #2c3478 0%, #475cba 52%, #1e2450 100%)',
  'linear-gradient(155deg, #223f6e 0%, #3a5f9e 52%, #16294a 100%)',
  'linear-gradient(155deg, #3a2b5e 0%, #5a4688 52%, #271c44 100%)'
]

const COVER_SHEEN = 'radial-gradient(120% 85% at 15% 0%, rgba(255, 255, 255, 0.16), transparent 58%)'

/** Stable per-title cover gradient so covers do not look uniform. */
export function coverStyle(title: string): { backgroundImage: string } {
  let hash = 0
  for (const char of title.trim()) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 997
  return {
    backgroundImage: `${COVER_SHEEN}, ${COVER_GRADIENTS[hash % COVER_GRADIENTS.length]}`
  }
}
