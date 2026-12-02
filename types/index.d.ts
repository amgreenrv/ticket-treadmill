export type Phase = 'working' | 'waiting' | 'ready'

/** A pet of this session: its main conversation, one of its agents, or a demo. */
export type Pet = {
  /** `main`, an agent's id, or `demo-<n>`. */
  id: string
  kind: 'main' | 'agent' | 'demo'
  name: string
  /** What it stands for: "this session", or the agent's name and type. */
  label: string
  species: number
  phase: Phase
  /** A few words on why it waits or how it ended; '' for none. */
  note: string
  /** When it entered `phase`, ms since the epoch. */
  since: number
  /** When the work it is on began (kept through a wait); 0 while ready. */
  workStart: number
  /** The main pet: whether a turn of the main conversation is under way. */
  inTurn: boolean
  /** When to take the pet out of the gym; 0 for never. */
  expires: number
}

/** Another session's pet, as that session last wrote it to the store. */
export type RemotePet = {
  id: string
  name: string
  label: string
  species: number
  phase: Phase
  note: string
  since: number
  workStart: number
  /** Where that session is drawn (`vscode`, `terminal`, ...); '' if unknown. */
  surface: string
  /** When that session last wrote, ms since the epoch. */
  beat: number
}

declare module 'claude-code' {
  interface PluginState {
    'ticket-treadmill': {
      pets: Shaped<Pet[]>
      others: Shaped<RemotePet[]>
      tick: number
    }
  }
}
