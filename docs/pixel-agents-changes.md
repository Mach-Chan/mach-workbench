# What Mach changed in Pixel Agents

The people in the office run on source code of [Pixel Agents](https://github.com/pixel-agents-hq/pixel-agents), revision `746663cbc0a35ac7a9ed27b2e5f26f1ad5fe38bc`, MIT, Copyright (c) 2026 Pablo De Lucca. It is the block at the top of [`public/iso.js`](../public/iso.js); each part names the upstream file it comes from. The licence text is in the same place and in [THIRD-PARTY.md](../THIRD-PARTY.md).

TypeScript types were removed, and from some files only the declarations that are needed were taken. Apart from that, these are the only differences.

| Upstream file | Change | Reason |
| --- | --- | --- |
| `core/src/layout/constants.ts` | `TILE_SIZE` is 2 instead of 16 | Mach's furniture does not stand on a grid of 16 pixels |
| `webview-ui/src/constants.ts` | `WALK_SPEED_PX_PER_SEC` is 30 instead of 48 | Seen from the side, feet would slide over the floor |
| `webview-ui/src/constants.ts` | `WALK_FRAME_DURATION_SEC` is 0.14 instead of 0.15 | The room is drawn every 70 milliseconds, so each walking frame lasts exactly two drawings |
| `webview-ui/src/office/engine/characters.ts` | New function `handAt` and a clock for each person (`handClock`). It selects the frame of somebody who is typing or reading; there are three frames instead of two | A few slow strokes, then a pause, and never everybody in step |
| `webview-ui/src/office/sprites/spriteData.ts` | New function `handFrames`. The frames for typing and reading are the still seated figure with one hand moved | Head and body stay still while somebody types |
| `webview-ui/src/office/engine/renderer.ts` | The parameter `dissolving` became `extras`: things drawn by Mach, such as chairs, the cat and glass screens | They are sorted by depth together with the people. The dissolving effect is not used |
| `webview-ui/src/office/engine/renderer.ts` | People are always opaque | Mach has no setting for see-through agents |
| `webview-ui/src/office/engine/renderer.ts` | The effect for people who appear or disappear was left out | Not used |
| `webview-ui/src/office/engine/renderer.ts` | The drawing of pets was left out | Mach draws its own cat |

The character art is in the same file, as palette and run-length data. No furniture, floor, wall, carpet, pet or font file of Pixel Agents is used; the room is drawn by Mach.
