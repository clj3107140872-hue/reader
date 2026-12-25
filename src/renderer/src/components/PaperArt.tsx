import { memo } from 'react'

const icons = {
  shelf: <><path fill="currentColor" stroke="none" d="M1 4C6 4 9 5 11 7V21C8 19 5 18 1 18ZM13 7Q16 4 23 4V18Q17 18 13 21Z" /><path d="M13 4q2-2 6-3" /></>,
  search: <><circle cx="10.5" cy="10.5" r="6.8" /><path d="m16 16 5 5" /></>,
  plus: <path d="M12 4v16M4 12h16" />,
  more: <path strokeWidth="3" d="M4 12h.1m7.9 0h.1m7.9 0h.1" />,
  arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
  down: <path d="m6 9 6 6 6-6" />,
  close: <path d="m6 6 12 12M6 18 18 6" />,
  done: <><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></>,
  mark: <path fill="currentColor" d="M6 3h12v18l-6-4-6 4Z" />,
  warn: <><circle cx="12" cy="12" r="9" /><path d="M12 7v6m0 3v.2" /></>,
  check: <path d="m5 12 5 5 9-10" strokeWidth="2.3" />
}

export function PaperIcon({ name, size = 17 }: { name: keyof typeof icons; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {icons[name]}
    </svg>
  )
}

const pine = 'M0 -60L-4 -42L-2 -43L-8 -33L-3 -34L-11 -24L-6 -26L-14 -15L-7 -18L-16 -7L-1 -11V0H1V-10L14 -7L8 -16L12 -14L5 -26L10 -23L4 -35L7 -32L2 -45L4 -43Z'
const birds = 'M0 0Q5 0 7 4Q8 1 13 -1M18 -5Q21 -6 24 -3Q25 -6 29 -7M31 4Q35 3 37 6Q38 3 42 3'

function forest(n: number, x: number, y: number, dx: number, dy: number, base: number, spread: number) {
  return Array.from({ length: n }, (_, i) => {
    const h = base + spread * (0.3 + i / n) * Math.abs(Math.sin(i * 31.73))
    return <path key={i} d={pine} transform={`translate(${x + dx * i} ${y + dy * i}) scale(${h / 60})`} />
  })
}

const ridge = Array.from({ length: 181 }, (_, i) => {
  const x = 4 * i
  const y = 129 - x * .086 + 12 * Math.sin(x / 42) + 6 * Math.sin(x / 19)
    + 3 * Math.sin(x / 7.6) + 1.4 * Math.sin(x / 3) + .7 * Math.sin(x * 4)
  return `L${x} ${y.toFixed(1)}`
}).join('')

export const PaperLandscape = memo(function PaperLandscape() {
  return (
    <svg className="paper-landscape" aria-hidden="true" viewBox="0 0 720 205" preserveAspectRatio="xMaxYMid slice">
      <defs>
        <filter id="paper-grain">
          <feTurbulence type="fractalNoise" baseFrequency=".65" numOctaves="3" stitchTiles="stitch" />
        </filter>
      </defs>
      <circle cx="455" cy="63" r="30" fill="var(--sun)" />
      <g fill="none" stroke="var(--ink)" strokeWidth="1.3">
        <path d={birds} transform="translate(342 45) scale(1.1)" />
        <path d={birds} transform="translate(300 65) scale(.54)" />
      </g>
      <path d={`M0 138${ridge}V146H0Z`} fill="var(--mist)" />
      <path d="M112 142L224 114L276 124L355 100L408 123L487 112L542 86L572 81L591 61L617 49L639 69L676 57L722 21V146Z" fill="var(--hill)" />
      <path d="M186 143Q236 127 295 135T435 139L560 121L720 92V158H360Z" fill="var(--mist)" />
      <path d="M0 151L128 123L196 137L240 127L317 146L388 152L313 155H0ZM380 149Q477 138 528 119L590 96L645 103L720 66V157Z" fill="var(--bank)" />
      <path d="M0 151Q299 161 720 149V205H0Z" fill="var(--lake)" />
      <g strokeWidth=".85">
        {Array.from({ length: 55 }, (_, i) =>
          <path key={i} d={`M${260 + (i * 91) % 460} ${152 + (i * 19) % 53}h${5 + i % 18}`} stroke="var(--glint)" />
        )}
        {Array.from({ length: 15 }, (_, i) =>
          <path key={i} d={`M${444 + 8 * Math.sin(i * 78)} ${155 + 2.6 * i}h${4 + (i * 3) % 19}`} stroke="var(--sun)" opacity=".6" />
        )}
      </g>
      <g fill="var(--ink)">
        <path d="M392 161L500 149L580 132L642 128L720 88V160L654 158L603 163Z" />
        {forest(92, 500, 151, 2.5, -.34, 6, 24)}
        {forest(12, 631, 136, 9, -2.5, 28, 61)}
        <path d="M277 192Q333 187 360 199L414 205H0V160L157 156Z" fill="var(--bank)" />
        <path d="M470 210Q563 197 596 193L653 178L677 166L720 140V210Z" />
        {forest(21, 585, 204, 7, -2.4, 8, 52)}
        <path d="M366 174Q390 179 409 173L402 179H374Z" />
        <path d="M392 174V149M377 171L370 180" stroke="var(--ink)" strokeWidth="1.2" />
        <path d="M390 151L390 172L375 172Z" fill="#f9f1dc" />
      </g>
      <rect width="720" height="205" opacity=".13" filter="url(#paper-grain)" style={{ mixBlendMode: 'multiply' }} />
    </svg>
  )
})

// Small, local prints. Mount each drawing only once, even on a large shelf.
const prints = [
  <g fill="#e9d9b9">
    <rect width="72" height="100" />
    <path d="M-4 97Q16 66 24 33L39 -4M19 48L54 29M22 37L14 12M11 69L51 53L74 24M44 56L69 66" fill="none" stroke="#514d32" strokeWidth="1.6" />
    {[[12,17],[21,26],[33,14],[27,42],[48,29],[52,23],[57,52],[64,40],[8,57],[37,58],[48,71],[62,65],[14,77]].map(([x,y],i) =>
      <ellipse key={i} cx={x} cy={y} rx="4" ry="10" transform={`rotate(${i * 54 - 41} ${x} ${y})`} fill={i % 2 ? '#767654' : '#41594b'} />
    )}
    <circle cx="28" cy="50" r="8" fill="#c95432" /><circle cx="39" cy="45" r="7" fill="#dc7443" />
    <circle cx="60" cy="72" r="8" fill="#c85638" /><circle cx="12" cy="29" r="6" fill="#dd7443" />
  </g>,
  <g>
    <rect width="72" height="100" fill="#b5cbcf" />
    <circle cx="50" cy="20" r="12" fill="#fff4d3" />
    <path d="M0 50L12 42L22 46L50 35L72 49V70H0Z" fill="#7394a1" />
    <path d="M0 59L20 49L40 55L72 42V80H0Z" fill="#305668" />
    {Array.from({ length: 15 }, (_, i) =>
      <path key={i} d={`M-3 ${64 + i * 3}q18 -12 38 0t40 -5v55H0Z`} fill={['#ebe4ca','#456f82','#183b4b','#275368','#72929b'][i % 5]} />
    )}
    <path d={birds} stroke="#283d44" fill="none" transform="translate(12 29) scale(.55)" />
  </g>,
  <g>
    <rect width="72" height="100" fill="#354f53" />
    <circle cx="49" cy="33" r="20" fill="#68807b" />
    <path d="M-4 56L19 33L41 51V100H-4ZM38 69L60 50L78 63V100H38Z" fill="#142f32" />
    <path d="M12 54H27V74H12ZM49 68H62V81H49Z" fill="#fbc177" />
    <path d="M20 54V74M12 62H27M55 68V81" stroke="#1e3538" strokeWidth="1.3" />
    {Array.from({ length: 57 }, (_, i) =>
      <path key={i} d={`M${(i * 17) % 75} ${(i * 41) % 100}l-3 9`} stroke="#bed0c977" strokeWidth=".6" />
    )}
    <path d="M10 83h17M14 86h12M17 89h8M14 92h7M18 95h4" stroke="#e99c56" />
  </g>,
  <g>
    <rect width="72" height="100" fill="#243247" />
    {Array.from({ length: 69 }, (_, i) =>
      <circle key={i} cx={i * 17 % 72} cy={i * i * 7 % 97} r={(i % 3 + 1) * .22} fill="#d9d5b6" />
    )}
    <path d="M10 22L22 27L29 41L41 44L59 36L58 19L43 24L41 44" stroke="#e7c48f" strokeWidth=".6" fill="none" />
    {[[10,22],[22,27],[29,41],[41,44],[59,36],[58,19],[43,24]].map(([x,y]) =>
      <circle key={x} cx={x} cy={y} r="1.45" fill="#ffe8aa" />
    )}
    <path d="M-4 86L17 57L24 63L31 48L39 61L43 58L55 73L64 57L77 71V110H0Z" fill="#526680" />
    <path d="M0 75L27 84L43 71L56 78L75 60V110H0Z" fill="#122338" />
    <path d={pine} transform="translate(18 97) scale(.5)" fill="#0b1b2b" />
  </g>,
  <g>
    <rect width="72" height="100" fill="#d4dac5" />
    <circle cx="44" cy="18" r="11" fill="#f2ddad" />
    <path d="M0 46Q8 40 13 30T26 36Q41 0 52 41Q64 14 72 39V100H0Z" fill="#8fae96" />
    <path d="M0 64Q16 8 25 56T54 47Q68 24 72 38V101H0Z" fill="#47796d" />
    <path d="M0 65Q52 56 64 64T13 78Q1 86 72 89V104H19Q-7 80 27 76T0 68Z" fill="#e9d8b0" />
    <path d={pine} transform="translate(13 103) scale(.9)" fill="#204c43" />
    <path d={pine} transform="translate(69 93) scale(.72)" fill="#234c40" />
    <path d={birds} transform="translate(9 16) scale(.4)" fill="none" stroke="#455644" />
  </g>,
  <g>
    <rect width="72" height="100" fill="#375148" />
    <circle cx="33" cy="41" r="25" fill="#edcd89" />
    <path d="M2 121Q48 72 44 -5M21 81L13 50M38 51L68 35M43 31L26 11" stroke="#162d29" strokeWidth="2" fill="none" />
    {[[44,18],[45,19],[40,41],[41,40],[39,40],[20,78],[22,74],[16,61],[58,40],[54,42],[66,39],[15,58],[35,24],[33,22],[32,23]].map(([x,y],i) =>
      <path key={i} transform={`translate(${x} ${y}) rotate(${i * 71 % 290})`} d="M0 0Q7 -10 24 -9Q12 -8 0 0" fill="#162d29" />
    )}
  </g>,
  <g>
    <rect width="72" height="100" fill="#dbe1df" />
    <circle cx="21" cy="24" r="11" fill="#d56e51" />
    <path d="M0 62L15 47L33 57L57 44L72 54V90H0Z" fill="#93a6a9" />
    <path d="M0 60Q30 68 72 56V100H0Z" fill="#fcf9ee" />
    <path d={pine} transform="translate(54 77) scale(.9)" fill="#476160" />
    <path d={pine} transform="translate(65 71) scale(.53)" fill="#697a77" />
    {Array.from({ length: 42 }, (_, i) =>
      <circle key={i} cx={i * 29 % 73} cy={i * i * 3 % 95} r=".68" fill="#fffef3" />
    )}
    <circle cx="26" cy="75" r="1.7" fill="#49382c" />
    <path d="M26 76L22 85H30Z" fill="#b03e26" /><path d="M26 84V88" stroke="#604841" />
  </g>,
  <g>
    <rect width="72" height="100" fill="#d88a56" />
    <circle cx="37" cy="42" r="23" fill="#fae1a5" />
    <path d={birds} transform="translate(9 17) scale(.58)" stroke="#4e4234" fill="none" />
    <path d="M0 52L12 42L33 54L59 40L72 48V110H0Z" fill="#ad5131" />
    <path d="M0 62Q18 49 39 61T72 55V110H0Z" fill="#7f4637" />
    <path d="M-4 72Q27 82 53 70T76 73V110H0Z" fill="#263e3d" />
    <path d="M30 55Q70 59 33 71T68 101H29Q-1 82 27 71T30 55" fill="#fada9d" />
  </g>,
  <g>
    <rect width="72" height="100" fill="#ece2cc" />
    <circle cx="47" cy="28" r="14" fill="#c46847" />
    <path d="M0 62L39 37L58 54L80 30V110H0Z" fill="#8aa498" />
    <path d="M0 54L25 68L55 60L72 52V105H0Z" fill="#50756b" />
    <path d="M0 76Q38 96 72 67V105H0Z" fill="#31534c" />
    <g fill="#223f36">{forest(8, 4, 104, 5, -1, 24, 40)}</g>
  </g>
]

export const printCount = prints.length

export const PaperPrints = memo(function PaperPrints() {
  return (
    <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}>
      <defs>
        {prints.map((art, i) =>
          <symbol id={`paper-print-${i}`} viewBox="0 0 72 100" key={i}>{art}</symbol>
        )}
      </defs>
    </svg>
  )
})
