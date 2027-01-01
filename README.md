# ZONK CAM CRICKET 3D

A 3D international cricket simulator built with **TypeScript**, **Three.js**, **WebGPU** (with automatic **WebGL 2 / WebGL** fallback), and **Vite**.

## Match Formats
Strictly three international formats:
- **T20 International** (20 overs, Powerplay, Super Over)
- **One Day International** (50 overs, ODI Powerplay & bowling spells)
- **Test Cricket** (5 days, 2 innings per team, sessions, declarations, follow-on)

## Development Scripts
```bash
npm install
npm run dev       # Start Vite dev server on http://localhost:5173
npm run typecheck # Run strict TypeScript checking
npm run build     # Type-check and build production bundle
npm run preview   # Preview production build
```

## Architecture
```text
src/
  core/          # Shared types, config presets, event bus, IndexedDB storage
  engine/        # WebGPU/WebGL fallback renderer, engine loop, Phase 1 foundation scene
  graphics/      # Materials, procedural textures, shaders, post-processing (Phase 2+)
  environment/   # Sky, foliage, atmosphere, fog (Phase 2+)
  stadium/       # Stadium geometry, floodlights, scoreboards, crowds (Phase 2+)
  players/       # Shared rigged character appearances (Phase 3+)
  database/      # ~700 verified international players & eligibility JSON (Phase 4+)
  jerseys/       # Format-specific original national uniforms & 3D preview (Phase 3+)
  animations/    # Skeletal batting, bowling, fielding animations (Phase 3+)
  physics/       # Ball flight, swing, seam, spin, bounce, collisions (Phase 5+)
  gameplay/      # Match state machine, batting/bowling/scoring loop (Phase 5+)
  formats/       # Isolated T20, ODI, and Test rule modules (Phase 6+)
  teams/         # Team identity, eligibility, palettes, crests (Phase 4+)
  controls/      # Keyboard, MediaPipe webcam pose, mobile-as-bat (Phase 7+)
  camera/        # Broadcast, bowler, batter, ball-follow, replay cameras (Phase 8+)
  audio/         # Spatial Web Audio SFX & stadium ambience (Phase 8+)
  ui/            # Broadcast HUD, menus, setup flow, diagnostics
  multiplayer/   # WebSocket / WebRTC pairing & session sync (Phase 7+)
  assets/        # Lazy-loaded models, textures, and media
```
