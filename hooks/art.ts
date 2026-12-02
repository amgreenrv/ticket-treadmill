// Pixel-art pets as SVG, for the surfaces that draw an `Svg` (the editor, the
// mobile app). The picture animates itself (SMIL), so one source per state is
// drawn and left alone. Every loop is one second or a whole fraction of it:
// if a surface restarts the picture on a redraw a second later, nothing jumps.

type Look = {
  body: string
  belly: string
  ears: readonly [string, string, string, string]
}

const OUTLINE = '#33333d'
const INK = '#1c1c22'
const BLUSH = '#ff9db5'

const LOOKS: readonly Look[] = [
  {
    // cat
    body: '#f6a04d',
    belly: '#fde2bd',
    ears: [
      '................',
      '...X........X...',
      '..XBX......XBX..',
      '..XBPX....XPBX..',
    ],
  },
  {
    // bunny
    body: '#ece7dd',
    belly: '#ffffff',
    ears: [
      '....XX....XX....',
      '...XBPX..XPBX...',
      '...XBPX..XPBX...',
      '...XBPX..XPBX...',
    ],
  },
  {
    // bear
    body: '#b07a4f',
    belly: '#e3c3a0',
    ears: [
      '................',
      '..XXX......XXX..',
      '.XBPBX....XBPBX.',
      '.XBBBX....XBBBX.',
    ],
  },
  {
    // frog
    body: '#6cc04a',
    belly: '#d6f2b8',
    ears: [
      '................',
      '..XXXX....XXXX..',
      '.XBBBBX..XBBBBX.',
      '.XBBBBX..XBBBBX.',
    ],
  },
  {
    // robot
    body: '#9aa7b8',
    belly: '#dfe6ee',
    ears: [
      '.......PP.......',
      '.......PP.......',
      '.......XX.......',
      '.......XX.......',
    ],
  },
  {
    // owl
    body: '#8d6ad9',
    belly: '#dccdf7',
    ears: [
      '................',
      '.XX..........XX.',
      '.XBX........XBX.',
      '.XBBX......XBBX.',
    ],
  },
  {
    // pig
    body: '#f7a8b8',
    belly: '#fdd9e0',
    ears: [
      '................',
      '..XX........XX..',
      '.XBBX......XBBX.',
      '.XBPX......XPBX.',
    ],
  },
  {
    // penguin
    body: '#4a5568',
    belly: '#ffffff',
    ears: [
      '................',
      '................',
      '................',
      '......XXXX......',
    ],
  },
  {
    // fox
    body: '#d9532b',
    belly: '#fff1e0',
    ears: [
      '..X..........X..',
      '.XBX........XBX.',
      '.XBBX......XBBX.',
      '.XBWBX....XBWBX.',
    ],
  },
  {
    // panda
    body: '#f2f2f2',
    belly: '#ffffff',
    ears: [
      '................',
      '.XXXX......XXXX.',
      '.XXXXX....XXXXX.',
      '.XXXXX....XXXXX.',
    ],
  },
  {
    // chick
    body: '#ffd84a',
    belly: '#fff3b0',
    ears: [
      '.......X........',
      '......XBX.......',
      '.......XBX......',
      '......XBX.......',
    ],
  },
  {
    // mouse
    body: '#b8b8c4',
    belly: '#ececf2',
    ears: [
      '.XXXX......XXXX.',
      'XBPPBX....XBPPBX',
      'XBPPBX....XBPPBX',
      '.XBBBX....XBBBX.',
    ],
  },
]

const HEAD_OPEN: readonly string[] = [
  '...XXXXXXXXXX...',
  '..XBBBBBBBBBBX..',
  '.XBBBBBBBBBBBBX.',
  '.XBBWKBBBBWKBBX.',
  '.XBBKKBBBBKKBBX.',
  '.XBPBBBKKBBBPBX.',
]

// Eyes squeezed shut in a grin.
const HEAD_HAPPY: readonly string[] = [
  '...XXXXXXXXXX...',
  '..XBBBBBBBBBBX..',
  '.XBBBBBBBBBBBBX.',
  '.XBBKKBBBBKKBBX.',
  '.XBKBBKBBKBBKBX.',
  '.XBPBBBKKBBBPBX.',
]

const TORSO: readonly string[] = [
  '.XBBBBBBBBBBBBX.',
  '..XBBBBBBBBBBX..',
  '..XBLLLLLLLLBX..',
  '..XBLLLLLLLLBX..',
  '..XBLLLLLLLLBX..',
  '..XBBBBBBBBBBX..',
  '...XXBBXXBBXX...',
  '...XXXX..XXXX...',
]

// The torso of a pet that runs: its legs are drawn apart, so they can stride.
const TORSO_RUN: readonly string[] = [...TORSO.slice(0, 6), '...XXXXXXXXXX...']

const PX = 4
const OX = 24
const OY = 8
// The shoulders, where the arms turn.
const RIGHT = { x: OX + 13 * PX + 2, y: OY + 13 * PX }
const LEFT = { x: OX + 3 * PX - 2, y: OY + 13 * PX }

export const TONES = {
  blue: '#3b82f6',
  amber: '#f59e0b',
  pink: '#ff4f9a',
  green: '#22c55e',
} as const

export type Tone = keyof typeof TONES

function pixels(rows: readonly string[], look: Look): string {
  const fill: Record<string, string> = {
    X: OUTLINE,
    B: look.body,
    L: look.belly,
    K: INK,
    W: '#ffffff',
    P: BLUSH,
  }
  let out = ''

  rows.forEach((row, y) => {
    let x = 0

    while (x < row.length) {
      const ch = row[x] as string
      let end = x + 1

      while (end < row.length && row[end] === ch) {
        end += 1
      }

      const color = fill[ch]

      if (color !== undefined) {
        out += `<rect x="${OX + x * PX}" y="${OY + y * PX}" width="${(end - x) * PX}" height="${PX}" fill="${color}"/>`
      }

      x = end
    }
  })

  return out
}

const LOOP = 'repeatCount="indefinite"'
const EASE = 'calcMode="spline" keyTimes="0;0.5;1" keySplines="0.4 0 0.6 1;0.4 0 0.6 1"'

function turn(at: { x: number; y: number }, from: number, to: number, dur: string): string {
  return `<animateTransform attributeName="transform" type="rotate" values="${from} ${at.x} ${at.y};${to} ${at.x} ${at.y};${from} ${at.x} ${at.y}" dur="${dur}" ${EASE} ${LOOP}/>`
}

function arm(side: 'left' | 'right', look: Look, inner: string, angle: number): string {
  const at = side === 'right' ? RIGHT : LEFT
  const x = side === 'right' ? at.x - 2 : at.x - 16

  return `<g transform="rotate(${angle} ${at.x} ${at.y})">${inner}<rect x="${x}" y="${at.y - 3}" width="18" height="6" rx="2" fill="${look.body}" stroke="${OUTLINE}" stroke-width="1.5"/></g>`
}

/** A pet's own colour, and the ink that reads on it: for its name's bubble. */
export function petColors(species: number): { fill: string; ink: string } {
  const fill = (LOOKS[Math.abs(species) % LOOKS.length] as Look).body
  const part = (at: number) => parseInt(fill.slice(at, at + 2), 16)
  const light = (part(1) * 299 + part(3) * 587 + part(5) * 114) / 1000

  return { fill, ink: light > 140 ? INK : '#ffffff' }
}

/** The pet's name on a bubble of its own colour, under its tile. */
function nameplate(species: number, caption: string): string {
  const paint = petColors(species)
  const words = (caption.length > 19 ? `${caption.slice(0, 18)}…` : caption)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')

  return (
    `<g shape-rendering="geometricPrecision"><rect x="2" y="91" width="108" height="19" rx="9.5" fill="${paint.fill}"/>` +
    `<text x="56" y="104.5" text-anchor="middle" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif" font-size="10.5" font-weight="700" fill="${paint.ink}">${words}</text></g>`
  )
}

const made = new Map<string, string>()

/** One pet in one state, as a whole `<svg>` document. */
export function petSvg(
  species: number,
  phase: 'working' | 'waiting' | 'ready',
  tone: Tone,
  caption: string,
): string {
  const index = Math.abs(species) % LOOKS.length
  const key = `${index}:${phase}:${tone}:${caption}`
  const kept = made.get(key)

  if (kept !== undefined) {
    return kept
  }

  const look = LOOKS[index] as Look
  const color = TONES[tone]
  const body = pixels(
    [
      ...look.ears,
      ...(phase === 'ready' ? HEAD_HAPPY : HEAD_OPEN),
      ...(phase === 'working' ? TORSO_RUN : TORSO),
    ],
    look,
  )
  let tile = `<rect x="2" y="2" width="108" height="84" rx="10" fill="${color}" fill-opacity="0.14" stroke="${color}" stroke-width="2.5">`
  let arms = ''
  let extras = ''
  let bob = ''

  let legs = ''

  if (phase === 'working') {
    // Running on a treadmill: legs stride, arms pump, the body bounces, the
    // belt slides by, and a drop of sweat falls now and then.
    const hipY = OY + 17 * PX - 2
    const leg = (x: number, from: number, to: number) =>
      `<g>${turn({ x: x + 3, y: hipY }, from, to, '0.5s')}` +
      `<rect x="${x}" y="${hipY}" width="6" height="10" rx="2" fill="${look.body}" stroke="${OUTLINE}" stroke-width="1.5"/>` +
      `<rect x="${x - 1}" y="${hipY + 8}" width="9" height="4" rx="1.5" fill="${OUTLINE}"/></g>`
    legs = leg(OX + 5 * PX - 1, 32, -32) + leg(OX + 9 * PX + 1, -32, 32)
    arms =
      `<g>${turn(LEFT, -40, -95, '0.5s')}${arm('left', look, '', 0)}</g>` +
      `<g>${turn(RIGHT, 40, 95, '0.5s')}${arm('right', look, '', 0)}</g>`
    bob = `<animateTransform attributeName="transform" type="translate" values="0 -4;0 -6;0 -4" dur="0.5s" ${EASE} ${LOOP}/>`
    extras =
      // The treadmill: a post and console, the belt, and its marks sliding back.
      `<path d="M97 80L101 54" stroke="#9aa0aa" stroke-width="3" stroke-linecap="round"/>` +
      `<rect x="92" y="48" width="14" height="8" rx="2" fill="#4a505c" stroke="${OUTLINE}" stroke-width="1"/>` +
      `<rect x="12" y="77" width="88" height="7" rx="3.5" fill="#4a505c" stroke="${OUTLINE}" stroke-width="1"/>` +
      `<path d="M18 80.5H94" stroke="#c9ced6" stroke-width="2" stroke-dasharray="6 6">` +
      `<animate attributeName="stroke-dashoffset" values="0;-12" dur="0.25s" ${LOOP}/></path>` +
      `<rect x="20" y="24" width="3.5" height="6" rx="1.75" fill="#7cc7ff" opacity="0">` +
      `<animate attributeName="opacity" values="0;0;1;0" keyTimes="0;0.45;0.6;1" dur="1s" ${LOOP}/>` +
      `<animate attributeName="y" values="24;24;34" keyTimes="0;0.45;1" dur="1s" ${LOOP}/></rect>`
  } else if (phase === 'waiting') {
    // The tile pulses, the pet waves, and a "!" blinks over its head.
    tile +=
      `<animate attributeName="fill-opacity" values="0.10;0.36;0.10" dur="1s" ${LOOP}/>` +
      `<animate attributeName="stroke-width" values="2;5;2" dur="1s" ${LOOP}/>`
    arms =
      arm('left', look, '', -60) +
      `<g>${turn(RIGHT, -25, -70, '0.5s')}${arm('right', look, '', 0)}</g>`
    extras =
      `<g fill="${color}"><rect x="97" y="12" width="5" height="12" rx="1.5"/><rect x="97" y="27" width="5" height="5" rx="1.5"/>` +
      `<animate attributeName="opacity" values="1;0.15;1" dur="1s" ${LOOP}/></g>`
  } else {
    // Both arms up in a flex, bouncing, with a sparkle either side.
    arms = arm('left', look, '', 55) + arm('right', look, '', -55)
    bob = `<animateTransform attributeName="transform" type="translate" values="0 0;0 -3;0 0" dur="1s" ${EASE} ${LOOP}/>`
    const spark = (x: number, y: number, begin: string) =>
      `<path d="M${x} ${y - 5}v10M${x - 5} ${y}h10" stroke="${color}" stroke-width="2.5" stroke-linecap="round">` +
      `<animate attributeName="opacity" values="1;0.1;1" dur="1s" begin="${begin}" ${LOOP}/></path>`
    extras = spark(14, 22, '0s') + spark(99, 30, '-0.5s')
  }

  tile += '</rect>'
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 112 112" width="112" height="112" shape-rendering="crispEdges">` +
    nameplate(index, caption) +
    `<g shape-rendering="geometricPrecision">${tile}</g>` +
    `<g>${bob}<g shape-rendering="geometricPrecision">${legs}${arms}</g>${body}</g>` +
    `<g shape-rendering="geometricPrecision">${extras}</g></svg>`
  made.set(key, svg)

  return svg
}
