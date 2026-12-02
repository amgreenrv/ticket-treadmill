import type { ClientModule, RenderElement } from 'claude-code'

// One pet's tile. This file is both the surface module a `Client` runs (its
// default export, animated on the surface's own frame clock) and the plain
// drawing the hooks module calls where a surface has no `Client`.

export const TICK_MS = 250
export const SLOW_MS = 2 * 60 * 1000

export type TileModel = {
  id: string
  species: number
  phase: 'working' | 'waiting' | 'ready'
  note: string
  /** How long it has been in `phase`, as of `stamp`. */
  elapsedMs: number
  /** How long the work it is on has run, as of `stamp`; 0 while ready. */
  workMs: number
  /** When the hooks module drew these props. */
  stamp: number
  width: number
}

type Species = { ears: string; l: string; r: string; mouth: string; body: string }

const SPECIES: readonly Species[] = [
  { ears: ' /\\_/\\ ', l: '(', r: ')', mouth: '.', body: '(   )' }, // cat
  { ears: ' (\\ /) ', l: '(', r: ')', mouth: 'x', body: '(   )' }, // bunny
  { ears: ' o---o ', l: '(', r: ')', mouth: '_', body: '(   )' }, // bear
  { ears: ' @---@ ', l: '(', r: ')', mouth: '~', body: '(___)' }, // frog
  { ears: ' __|__ ', l: '[', r: ']', mouth: '_', body: '[___]' }, // robot
  { ears: ' ^___^ ', l: '{', r: '}', mouth: 'v', body: '{   }' }, // owl
  { ears: ' v---v ', l: '(', r: ')', mouth: '@', body: '(   )' }, // pig
  { ears: '  ___  ', l: '(', r: ')', mouth: '>', body: '(| |)' }, // penguin
  { ears: ' /|_|\\ ', l: '(', r: ')', mouth: 'w', body: '(   )' }, // fox
  { ears: ' O___O ', l: '(', r: ')', mouth: 'T', body: '(   )' }, // panda
  { ears: '   ,   ', l: '(', r: ')', mouth: '<', body: '(   )' }, // chick
  { ears: ' ()_() ', l: '(', r: ')', mouth: '.', body: '(   )' }, // mouse
]

export const NAMES: readonly string[] = [
  'Biscuit',
  'Mochi',
  'Bruno',
  'Pickle',
  'Bolt',
  'Hoot',
  'Truffle',
  'Waddle',
  'Ember',
  'Bamboo',
  'Nugget',
  'Pip',
]

const PINK = '#ff5fa2'

export type Status = { color: string; word: string; dot: string }

/** The colour and words of a state; `isPulseOn` is the bright half of a pulse. */
export function statusOf(
  phase: TileModel['phase'],
  workMs: number,
  isPulseOn: boolean,
): Status {
  if (phase === 'waiting') {
    return { color: isPulseOn ? PINK : 'error', word: 'waiting on you', dot: '!' }
  }

  if (phase === 'ready') {
    return { color: 'success', word: 'ready to go', dot: '*' }
  }

  return workMs >= SLOW_MS
    ? { color: 'warning', word: 'still working', dot: '~' }
    : { color: 'suggestion', word: 'in progress', dot: '>' }
}

export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))

  if (s < 60) {
    return `${s}s`
  }

  if (s < 3600) {
    return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`
  }

  return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`
}

function sprite(
  species: number,
  phase: TileModel['phase'],
  tick: number,
  isStill: boolean,
): [string, string, string, string] {
  const sp = SPECIES[Math.abs(species) % SPECIES.length] as Species
  const face = (a: string, b: string) => `${sp.l} ${a}${sp.mouth}${b} ${sp.r}`
  const feet = '    "   "'

  if (phase === 'working') {
    // Running on a treadmill: arms pump, feet stride, the belt slides by.
    const isStride = !isStill && tick % 2 === 1
    const isSweating = !isStill && Math.floor(tick / 2) % 4 === 3

    return isStride
      ? [
          `  ${sp.ears}`,
          `${isSweating ? "'" : ' '} ${face('>', '<')}`,
          `  /${sp.body}\\`,
          ' =-=/-=-\\=-=',
        ]
      : [
          `  ${sp.ears}`,
          `  ${face('o', 'o')}`,
          `  \\${sp.body}/`,
          ' -=-=|-|=-=-',
        ]
  }

  if (phase === 'waiting') {
    // Waves at you, an exclamation mark blinking over its head.
    const isUp = isStill || Math.floor(tick / 2) % 2 === 0

    return isUp
      ? [`  ${sp.ears}  !`, `  ${face('o', 'o')}/`, `  /${sp.body}`, feet]
      : [`  ${sp.ears}`, `  ${face('o', 'o')}_`, `  /${sp.body}`, feet]
  }

  // Flexes proudly.
  const isBig = isStill || Math.floor(tick / 3) % 2 === 0

  return isBig
    ? [`* ${sp.ears} *`, ` \\${face('^', '^')}/`, `   ${sp.body}`, feet]
    : [`  ${sp.ears}`, ` <${face('^', '^')}>`, `   ${sp.body}`, feet]
}

type Tags = {
  Box: (props: any) => RenderElement
  Text: (props: any) => RenderElement
}

/** The tile itself, from a surface's own `Box` and `Text`. */
export function drawTile(
  tags: Tags,
  m: TileModel,
  tick: number,
  isStill: boolean,
): RenderElement {
  const { Box, Text } = tags
  const isPulseOn = m.phase === 'waiting' && !isStill && Math.floor(tick / 2) % 2 === 0
  const status = statusOf(m.phase, m.workMs, isPulseOn)
  const rows = sprite(m.species, m.phase, tick, isStill)
  const time = clock(m.phase === 'working' ? m.workMs : m.elapsedMs)
  const words = m.note === '' ? status.word : m.note

  return (
    <Box
      flexDirection="column"
      width={m.width}
      paddingX={1}
      mono
      borderStyle={isPulseOn ? 'bold' : 'round'}
      borderColor={status.color}
    >
      <Text wrap="truncate">{rows[0]}</Text>
      <Text wrap="truncate">{rows[1]}</Text>
      <Text wrap="truncate">{rows[2]}</Text>
      <Text wrap="truncate">{rows[3]}</Text>
      <Text color={status.color} bold={isPulseOn} wrap="truncate">
        {words} {time}
      </Text>
    </Box>
  )
}

// Where each instance's props stood on the tick they arrived, so the times it
// shows run on between the hooks module's redraws.
const bases = new Map<string, { stamp: number; tick: number }>()

const Pet: ClientModule<TileModel, { tick: number }> = (m, surface) => {
  if (surface.state === undefined) {
    surface.setState({ tick: 0 })
    surface.every(TICK_MS, () => {
      surface.setState({ tick: (surface.state?.tick ?? 0) + 1 })
    })
  }

  const tick = surface.state?.tick ?? 0
  let base = bases.get(m.id)

  if (base === undefined || base.stamp !== m.stamp) {
    base = { stamp: m.stamp, tick }
    bases.set(m.id, base)
  }

  const ran = (tick - base.tick) * TICK_MS

  return drawTile(
    surface.elements,
    {
      ...m,
      elapsedMs: m.elapsedMs + ran,
      workMs: m.workMs === 0 ? 0 : m.workMs + ran,
    },
    tick,
    surface.isMotionReduced,
  )
}

export default Pet
