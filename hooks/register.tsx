import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

import type { Pet, Phase, RemotePet } from '../types'
import { petColors, petSvg } from './art'
import type { Tone } from './art'
import { NAMES, SLOW_MS, clock, drawTile, statusOf } from './pet'
import type { TileModel } from './pet'

const PANE = 'ticket-treadmill'
const TITLE = 'Ticket Treadmill'
const MAIN = 'main'
const STORE_PREFIX = 'sess:'
// A finished agent's pet flexes this long, then leaves the gym.
const LINGER_MS = 2 * 60 * 1000
const DEMO_MS = 90 * 1000
// Another session is shown while it has written within this long.
const STALE_MS = 40 * 1000
const FORGET_MS = 10 * 60 * 1000
const BEAT_MS = 9 * 1000
// How many other sessions the gym shows: the most recently active.
const MAX_OTHERS = 6

// Change a tag when the fields change: it declines what an earlier version
// stored, which outlives a reload.
const pets = atom({ plugin: 'ticket-treadmill', key: 'pets' } as const, [], {
  shape: 'pets-1',
})
const others = atom({ plugin: 'ticket-treadmill', key: 'others' } as const, [], {
  shape: 'others-2',
})
const tick = atom({ plugin: 'ticket-treadmill', key: 'tick' } as const, 0)

type Engine = EngineInterface

function hash(text: string): number {
  let sum = 0

  for (let i = 0; i < text.length; i += 1) {
    sum = (sum * 31 + text.charCodeAt(i)) % 100003
  }

  return sum
}

function baseName(path: string): string {
  const parts = path.split(/[\\/]/).filter(part => part !== '')

  return parts[parts.length - 1] ?? path
}

/** A species and a name no pet in the gym holds yet, where one is left. */
function casting(
  list: readonly Pet[],
  seed: string,
  elsewhere: readonly RemotePet[] = [],
): { species: number; name: string } {
  const taken = new Set([...list, ...elsewhere].map(pet => pet.species))
  let species = hash(seed) % NAMES.length

  for (let i = 0; i < NAMES.length && taken.has(species); i += 1) {
    species = (species + 1) % NAMES.length
  }

  const name = NAMES[species] ?? 'Pet'
  const namesakes = list.filter(pet => pet.species === species).length

  return { species, name: namesakes === 0 ? name : `${name} ${namesakes + 1}` }
}

function shift(pet: Pet, phase: Phase, now: number, note = ''): Pet {
  if (pet.phase === phase && pet.note === note) {
    return pet
  }

  if (pet.phase === phase) {
    return { ...pet, note }
  }

  // A wait in the middle of work does not restart the work's own clock.
  const workStart =
    phase === 'ready'
      ? 0
      : pet.workStart > 0
        ? pet.workStart
        : now

  return {
    ...pet,
    phase,
    note,
    since: now,
    workStart,
    expires: phase === 'ready' && pet.kind === 'agent' ? now + LINGER_MS : pet.kind === 'demo' ? pet.expires : 0,
  }
}

function phaseOfStatus(status: string): { phase: Phase; note: string } {
  switch (status) {
    case 'pending':
    case 'running':
      return { phase: 'working', note: '' }
    case 'waiting':
      return { phase: 'waiting', note: '' }
    case 'failed':
      return { phase: 'ready', note: 'failed' }
    case 'killed':
      return { phase: 'ready', note: 'stopped' }
    default:
      return { phase: 'ready', note: '' }
  }
}

function isRemote(value: unknown): value is RemotePet {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const v = value as Record<string, unknown>

  return (
    typeof v.id === 'string' &&
    typeof v.name === 'string' &&
    typeof v.label === 'string' &&
    typeof v.species === 'number' &&
    (v.phase === 'working' || v.phase === 'waiting' || v.phase === 'ready') &&
    typeof v.note === 'string' &&
    typeof v.since === 'number' &&
    typeof v.workStart === 'number' &&
    typeof v.beat === 'number'
  )
}

// What this copy of the module last saw; a reload starts these over and the
// values in `$.state` fill them again.
const known = new Map<string, Phase>()
const strangers = new Set<string>()
let timer: Timer | undefined
let beats = 0
let isTickWanted = false
let lastWritten = ''
let lastBeatAt = 0
// What the session is about, for the other sessions' gyms: the first ticket
// key its prompts name (PROJ-123), else its folder.
let topic = ''

function ticketOf(text: string): string {
  return /\b[A-Z][A-Z0-9]+-\d+\b/.exec(text)?.[0] ?? ''
}

/** Applies `fn` to this session's pets, writing only when it changed them. */
async function change($: Engine, fn: (list: Pet[]) => Pet[]): Promise<void> {
  const before = await read($, pets)

  if (fn(before) === before) {
    remember(before)

    return
  }

  await update($, pets, fn)
  remember(await read($, pets))
  await publish($)
}

function remember(list: readonly Pet[]): void {
  known.clear()

  for (const pet of list) {
    known.set(pet.id, pet.phase)
  }
}

function each(list: Pet[], id: string, fn: (pet: Pet) => Pet): Pet[] {
  let isChanged = false
  const out = list.map(pet => {
    if (pet.id !== id) {
      return pet
    }

    const next = fn(pet)
    isChanged = isChanged || next !== pet

    return next
  })

  return isChanged ? out : list
}

/** Writes this session's summary where the other sessions' gyms read it. */
async function publish($: Engine): Promise<void> {
  const list = (await read($, pets)).filter(pet => pet.kind !== 'demo')
  const main = list.find(pet => pet.kind === MAIN)

  if (main === undefined) {
    return
  }

  // The session as one pet: it needs you if anything in it does, and works
  // while anything in it works.
  const lead =
    list.find(pet => pet.phase === 'waiting') ??
    list.find(pet => pet.phase === 'working') ??
    main
  const now = await $.clock.now()
  const id = await $.session.id()
  const body = {
    id,
    name: main.name,
    label: topic !== '' ? topic : baseName(await $.session.cwd()),
    species: main.species,
    phase: lead.phase,
    note: lead.note,
    since: lead.since,
    workStart: lead.workStart,
    surface: (await $.session.surface()) ?? '',
  }
  const written = JSON.stringify(body)

  if (written === lastWritten && now - lastBeatAt < BEAT_MS) {
    return
  }

  lastWritten = written
  lastBeatAt = now
  const record: RemotePet = { ...body, beat: now }
  await $.store.set(STORE_PREFIX + id, record)
}

/** Reads the other sessions' pets, forgetting sessions long gone quiet. */
async function listen($: Engine): Promise<void> {
  const now = await $.clock.now()
  const mine = STORE_PREFIX + (await $.session.id())
  const found: RemotePet[] = []

  for (const key of await $.store.keys()) {
    if (!key.startsWith(STORE_PREFIX) || key === mine) {
      continue
    }

    const value: unknown = await $.store.get(key)

    if (!isRemote(value) || now - value.beat > FORGET_MS) {
      await $.store.delete(key)
      continue
    }

    if (now - value.beat <= STALE_MS) {
      // A session on an earlier version of the mod wrote no surface.
      found.push({ ...value, surface: typeof value.surface === 'string' ? value.surface : '' })
    }
  }

  // The sessions that last changed state come first, and only a handful show.
  found.sort((a, b) => b.since - a.since || (a.id < b.id ? -1 : 1))
  found.length = Math.min(found.length, MAX_OTHERS)
  // The beat moves every few seconds: compare what is drawn.
  const drawn = (list: readonly RemotePet[]) =>
    JSON.stringify(list.map(pet => ({ ...pet, beat: 0 })))

  if (drawn(found) !== drawn(await read($, others))) {
    await update($, others, () => found)
  }
}

/** Brings the agents' pets in line with `$.agent.list()`, and prunes. */
async function sync($: Engine): Promise<void> {
  const now = await $.clock.now()
  const before = await read($, pets)
  const isAnyLive = before.some(pet => pet.kind === 'agent' && pet.phase !== 'ready')
  const agents = isAnyLive ? await $.agent.list() : []
  const byId = new Map(agents.map(agent => [agent.id, agent]))

  await change($, list => {
    let isChanged = false
    const out: Pet[] = []

    for (const pet of list) {
      if (pet.expires > 0 && now > pet.expires) {
        isChanged = true
        continue
      }

      if (pet.kind !== 'agent' || pet.phase === 'ready' || !isAnyLive) {
        out.push(pet)
        continue
      }

      const agent = byId.get(pet.id)
      const to = agent === undefined ? { phase: 'ready' as Phase, note: '' } : phaseOfStatus(agent.status)
      const next = shift(pet, to.phase, now, to.note)
      isChanged = isChanged || next !== pet
      out.push(next)
    }

    return isChanged ? out : list
  })
}

/** A pet for an agent the gym has not met, when the engine lists it. */
async function adopt($: Engine, agentId: string): Promise<boolean> {
  if (known.has(agentId)) {
    return true
  }

  if (strangers.has(agentId)) {
    return false
  }

  const agent = (await $.agent.list()).find(one => one.id === agentId)

  if (agent === undefined) {
    // A workflow's agent or one of the engine's own forks: no list names it.
    strangers.add(agentId)

    return false
  }

  const now = await $.clock.now()
  const far = await read($, others)
  const label = `${agent.name ?? agent.description} (${agent.type})`

  await change($, list => {
    if (list.some(pet => pet.id === agentId)) {
      return list
    }

    const cast = casting(list, agentId, far)

    return [
      ...list,
      {
        id: agentId,
        kind: 'agent',
        name: cast.name,
        label,
        species: cast.species,
        phase: 'working',
        note: '',
        since: now,
        workStart: now,
        inTurn: false,
        expires: 0,
      },
    ]
  })

  return true
}

async function ensureMain($: Engine): Promise<void> {
  const now = await $.clock.now()
  const id = await $.session.id()
  const far = await read($, others)

  await change($, list => {
    if (list.some(pet => pet.kind === MAIN)) {
      return list
    }

    const cast = casting(list, id, far)

    return [
      {
        id: MAIN,
        kind: 'main',
        name: cast.name,
        label: 'active',
        species: cast.species,
        phase: 'ready',
        note: '',
        since: now,
        workStart: 0,
        inTurn: false,
        expires: 0,
      },
      ...list,
    ]
  })
}

/**
 * Keeps every pet in the gym one of a kind: where one of this session's pets
 * looks like another session's, one of the two becomes someone else. Two
 * sessions' own pets settle it by id, so only one of them changes; an agent's
 * pet always gives way.
 */
async function settle($: Engine): Promise<void> {
  const far = await read($, others)

  if (far.length === 0) {
    return
  }

  const mine = await $.session.id()
  const owners = new Map(far.map(pet => [pet.species, pet.id]))

  await change($, list => {
    let out = list

    for (const pet of list) {
      const rival = owners.get(pet.species)

      if (rival === undefined || pet.kind === 'demo' || (pet.kind === MAIN && mine < rival)) {
        continue
      }

      const cast = casting(
        out.filter(one => one.id !== pet.id),
        `${mine}:${pet.id}`,
        far,
      )

      // With every look taken there is nobody else to become.
      if (owners.has(cast.species) || cast.species === pet.species) {
        continue
      }

      out = out.map(one =>
        one.id === pet.id ? { ...one, species: cast.species, name: cast.name } : one,
      )
    }

    return out
  })
}

async function beat($: Engine): Promise<void> {
  beats += 1

  if (isTickWanted) {
    // A surface with no `Client` is drawing: this write is its next frame.
    isTickWanted = false
    await update($, tick, n => (n + 1) % 1_000_000)
  }

  if (beats % 3 === 0) {
    await sync($)
    await publish($)
    await listen($)
    await settle($)
  }
}

async function toggleDemo($: Engine): Promise<boolean> {
  const now = await $.clock.now()
  let isOn = false

  await change($, list => {
    if (list.some(pet => pet.kind === 'demo')) {
      return list.filter(pet => pet.kind !== 'demo')
    }

    isOn = true
    const demo = (n: number, phase: Phase, label: string, ranMs: number): Pet => ({
      id: `demo-${n}`,
      kind: 'demo',
      name: NAMES[(n + 1) % NAMES.length] ?? 'Pet',
      label,
      species: (n + 1) % NAMES.length,
      phase,
      note: '',
      since: now - ranMs,
      workStart: phase === 'ready' ? 0 : now - ranMs,
      inTurn: false,
      expires: now + DEMO_MS,
    })

    return [
      ...list,
      demo(1, 'working', 'demo: just started', 4_000),
      demo(2, 'working', 'demo: 2+ min in', 150_000),
      demo(3, 'waiting', 'demo: needs you', 20_000),
      demo(4, 'ready', 'demo: finished', 45_000),
    ]
  })

  return isOn
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'treadmill',
      description: 'Open Ticket Treadmill: a pet per session and agent, running while it works. "/treadmill demo" shows a pet in each status colour.',
    })
    await ensureMain($)

    try {
      // A resumed session already said which ticket it is on.
      for (const row of await $.session.messages()) {
        if (topic === '' && row.role === 'user') {
          topic = ticketOf(row.text)
        }
      }
    } catch {
      // The folder's name stands in.
    }

    timer?.cancel()
    timer = $.clock.every(1000, () => {
      beat($).catch(() => {})
    })
    void $.ui.open({ id: PANE, title: TITLE, columns: 30, rows: 9 })

    return next(e)
  })

  on('session.end', async ($, e, next) => {
    try {
      await $.store.delete(STORE_PREFIX + e.sessionId)
      lastWritten = ''

      if (e.reason === 'clear') {
        const now = await $.clock.now()
        await change($, list =>
          list
            .filter(pet => pet.kind === MAIN)
            .map(pet => ({ ...shift(pet, 'ready', now), inTurn: false })),
        )
      }
    } catch {
      // The gym is decoration: the session ends either way.
    }

    return next(e)
  })

  on('command.run', { command: 'treadmill' }, async ($, e) => {
    await ensureMain($)
    await $.ui.open({ id: PANE, title: TITLE, columns: 30, rows: 9 })

    if (e.args.trim() !== 'demo') {
      return { text: 'Ticket Treadmill opened.' }
    }

    return {
      text: (await toggleDemo($))
        ? 'Four demo pets joined for 90 seconds: blue (in progress), amber (still working), pink and pulsing (waiting on you), green (ready to go). Run /treadmill demo again to send them home.'
        : 'Demo pets sent home.',
    }
  })

  on('turn.start', async ($, e, next) => {
    try {
      const now = await $.clock.now()

      if (e.agentId === undefined) {
        if (topic === '') {
          topic = ticketOf(e.text)
        }

        await ensureMain($)
        await change($, list =>
          each(
            // A new turn of yours: the agents that had finished go home.
            list.some(pet => pet.kind === 'agent' && pet.phase === 'ready')
              ? list.filter(pet => !(pet.kind === 'agent' && pet.phase === 'ready'))
              : list,
            MAIN,
            pet => {
              if (pet.phase === 'working') {
                return pet.inTurn ? pet : { ...pet, inTurn: true }
              }

              return { ...shift({ ...pet, workStart: 0 }, 'working', now), inTurn: true }
            },
          ),
        )
      } else if (await adopt($, e.agentId)) {
        const id = e.agentId
        await change($, list => each(list, id, pet => shift(pet, 'working', now)))
      }
    } catch {
      // Never hold a turn up for a pet.
    }

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    try {
      const now = await $.clock.now()
      const id = e.agentId ?? MAIN

      if (known.has(id)) {
        await change($, list =>
          each(list, id, pet => {
            const moved = shift(pet, 'ready', now)

            return pet.inTurn ? { ...moved, inTurn: false } : moved
          }),
        )
      }
    } catch {
      // Never hold a turn up for a pet.
    }

    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    try {
      const id = e.agentId ?? MAIN

      // The common case costs nothing: the pet is already running.
      if (known.get(id) !== 'working' && (id === MAIN || (await adopt($, id)))) {
        const now = await $.clock.now()
        await change($, list => each(list, id, pet => shift(pet, 'working', now)))
      }
    } catch {
      // Never hold a tool call up for a pet.
    }

    return next(e)
  })

  on('session.state', async ($, e, next) => {
    try {
      const now = await $.clock.now()
      const note =
        e.waitingFor === 'permission prompt'
          ? 'approve?'
          : e.waitingFor === 'input needed'
            ? 'your answer?'
            : ''

      await change($, list =>
        each(list, MAIN, pet => {
          if (e.status === 'waiting') {
            return shift(pet, 'waiting', now, note)
          }

          if (pet.phase !== 'waiting') {
            return pet
          }

          return shift(pet, pet.inTurn ? 'working' : 'ready', now)
        }),
      )
      await sync($)
    } catch {
      // A missed change is caught by the next one or the timer.
    }

    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const tags = $.ui.resolve(e)
    const { Box, Text, Button } = tags
    const now = await $.clock.now()
    const own = await read($, pets)
    const far = await read($, others)
    const hasClient = e.surface === 'terminal' || e.surface === 'desktop'
    let frame = 0

    if (!hasClient) {
      // No frame clock here: the module's own timer writes `tick`, a second
      // apart, for as long as something draws.
      frame = (await read($, tick)) * 2
      isTickWanted = true
    }

    type View = {
      key: string
      kind: Pet['kind'] | 'remote'
      name: string
      label: string
      /** A remote pet: its session's id and where that session is drawn. */
      session: string
      surface: string
      model: TileModel
    }

    const columns = Math.max(18, e.props.bodyColumns)
    const width = Math.min(28, columns)
    const view = (
      kind: View['kind'],
      pet: Pet | RemotePet,
      label: string,
    ): View => ({
      key: kind === 'remote' ? `far-${pet.id}` : pet.id,
      kind,
      name: pet.name,
      label,
      session: kind === 'remote' ? pet.id : '',
      surface: 'surface' in pet ? pet.surface : '',
      model: {
        id: kind === 'remote' ? `far-${pet.id}` : pet.id,
        species: pet.species,
        phase: pet.phase,
        note: pet.note,
        elapsedMs: Math.max(0, now - pet.since),
        workMs: pet.workStart > 0 ? Math.max(1, now - pet.workStart) : 0,
        stamp: now,
        width,
      },
    })
    const views: View[] = [
      // The main pet's label was once stored as other words: say it one way.
      ...own.map(pet => view(pet.kind, pet, pet.kind === 'main' ? 'active' : pet.label)),
      ...far.map(pet => view('remote', pet, pet.label)),
    ]

    const jump = async (v: View): Promise<void> => {
      if (v.kind === 'remote') {
        // No call brings another session's tab forward. The editor's own link
        // was tried: it opened a second window and broke the first.
        $.ui.toast(`${v.name} is ${v.label}: switch to that session yourself.`)

        return
      }

      if (v.kind === 'demo') {
        $.ui.toast(`${v.name} is a demo pet with nowhere to jump to.`)

        return
      }

      const moved = await $.ui.view(v.kind === 'agent' ? { agentId: v.key } : {})

      if (moved.deny !== undefined) {
        $.ui.toast(`Could not jump to ${v.name}: ${moved.deny}`)
      }
    }

    const cut = (text: string, room: number): string =>
      text.length <= room ? text : `${text.slice(0, Math.max(1, room - 1))}…`

    // One line a pet: the widget's glance, and whoever is past the room.
    const line = (v: View) => {
      const status = statusOf(v.model.phase, v.model.workMs, false)
      const time = clock(v.model.phase === 'working' ? v.model.workMs : v.model.elapsedMs)

      return (
        <Button key={`go-${v.key}`} plain onPress={() => jump(v)}>
          <Text color={status.color}>{status.dot}</Text> {v.name}{' '}
          <Text color={status.color}>{status.word}</Text>{' '}
          <Text dimColor>{time}</Text>
        </Button>
      )
    }

    if (e.props.placement === 'widget') {
      return <Box flexDirection="column">{views.map(line)}</Box>
    }

    // A tile is its name row, a border and five rows inside: eight in all.
    const perRow = Math.max(1, Math.floor(columns / (width + 1)))
    const room =
      e.props.placement === 'inline'
        ? perRow
        : Math.max(1, Math.floor((e.props.scroll.bodyRows - 1) / 8)) * perRow
    const tiles = views.slice(0, room)
    const rest = views.slice(room)

    // Where the surface draws pictures, the pet is pixel art that animates
    // itself; the words sit beneath it.
    const Svg = !hasClient && 'Svg' in tags ? tags.Svg : undefined

    const picture = (v: View) => {
      if (Svg === undefined) {
        return null
      }

      const status = statusOf(v.model.phase, v.model.workMs, false)
      const tone: Tone =
        v.model.phase === 'waiting'
          ? 'pink'
          : v.model.phase === 'ready'
            ? 'green'
            : v.model.workMs >= SLOW_MS
              ? 'amber'
              : 'blue'
      const time = clock(v.model.phase === 'working' ? v.model.workMs : v.model.elapsedMs)
      return (
        <Box flexDirection="column" marginRight={2} marginBottom={1}>
          <Svg
            source={petSvg(v.model.species, v.model.phase, tone, `${v.name} · ${v.label}`)}
            alt={`${v.name}: ${status.word}`}
            width={140}
          />
          <Box flexDirection="row">
            <Text color={status.color}>{v.model.note === '' ? status.word : v.model.note}</Text>
            <Text dimColor> {time}</Text>
          </Box>
          {v.kind === 'agent' && (
            <Button key={`go-${v.key}`} plain onPress={() => jump(v)}>
              View {v.name}
            </Button>
          )}
        </Box>
      )
    }

    const tile = (v: View) => {
      if (Svg !== undefined) {
        return picture(v)
      }

      // Go by the surface, not the table: a surface that draws no `Client` may
      // still be handed the name.
      const Client = hasClient && 'Client' in tags ? tags.Client : undefined

      return (
        <Box flexDirection="column" width={width} marginRight={1}>
          <Button key={`go-${v.key}`} plain onPress={() => jump(v)}>
            <Text color={petColors(v.model.species).fill} bold>{v.name}</Text>{' '}
            <Text dimColor>{cut(v.label, width - v.name.length - 1)}</Text>
          </Button>
          {Client !== undefined ? (
            <Client key={`pet-${v.key}`} module="./pet.tsx" props={v.model} />
          ) : (
            drawTile(tags, v.model, frame, false)
          )}
        </Box>
      )
    }

    return (
      <Box flexDirection="column">
        <Box flexDirection="row" flexWrap="wrap">
          {tiles.map(tile)}
        </Box>
        {rest.map(line)}
      </Box>
    )
  })
}
