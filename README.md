# Ticket Treadmill

A Claude Code mod that shows what every one of your sessions is doing, at a glance. Each session and subagent gets a little pet in a pane beside the chat: it runs on a treadmill while the agent works, waves when it needs you, and flexes when it is done.

![Six pets: two running on treadmills, one waving, two flexing](assets/preview.png)

## What the pets tell you

| The pet is | Tile colour | It means |
| --- | --- | --- |
| Running on a treadmill | Blue | In progress: the agent just started and tools are firing |
| Still running | Amber | Still working: it has been at it for 2 minutes or more |
| Waving, with a blinking `!` | Pink, pulsing | Waiting on you: a permission prompt or a question |
| Flexing | Green | Ready to go: finished, the result is waiting for you |

Under each pet: its name, what it stands for, its status and how long it has been in that state.

- **Your current session** is labelled `active`.
- **Your other sessions** are labelled with the first ticket key their prompts mention (`PROJ-123`), or the folder name when there is none. The six that changed state most recently are shown.
- **Subagents** of the current session get a pet each while they run, and leave two minutes after they finish.
- **Every pet is one of a kind.** There are twelve (Biscuit the cat, Mochi the bunny, Bruno the bear, Pickle the frog, Bolt the robot, Hoot the owl, Truffle the pig, Waddle the penguin, Ember the fox, Bamboo the panda, Nugget the chick, Pip the mouse), and sessions that pick the same one sort it out between themselves. Each pet's name sits on a bubble of its own colour, so you can tell windows apart by colour.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install ticket-treadmill --marketplace amgreenrv/ticket-treadmill
```

Answer `y` to add the marketplace, then pick the user scope so every session loads it.

From a shell:

```
claude plugin install ticket-treadmill --marketplace amgreenrv/ticket-treadmill
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `amgreenrv/ticket-treadmill`, then Add plugin.

Sessions that were already open pick the mod up when they restart. In VS Code, reload the window once your agents are idle.

## Use

- `/treadmill` opens the pane.
- `/treadmill demo` adds four demo pets for 90 seconds, one in each state, so you can check the colours. Run it again to send them home.

## Good to know

- **A session only shows up while it is running with the mod loaded.** A closed session has no pet.
- **VS Code and the mobile app** draw pixel-art pets. **The terminal** draws text-art pets, and docks the pane beside the chat in the fullscreen layout from 144 columns; otherwise `/treadmill` opens it above the prompt.
- **Jumping:** in the terminal, click a pet's name to jump to that subagent's transcript or back to the main conversation. Nothing switches you to another session: no call a mod can make brings another session's tab forward, so you switch windows yourself.
- **What it stores:** each session writes a small record (its pet, its label, its status) to the mod's own store on your machine, which is how sessions see each other. Nothing leaves your computer.
- **Early access:** mods are an early-access part of Claude Code and the API moves between releases. This was built on Claude Code 2.1.334.
