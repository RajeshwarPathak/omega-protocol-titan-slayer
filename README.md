# OMEGA PROTOCOL: TITAN SLAYER

A zero-dependency **WebGL2 3D tactical mech arena shooter** built with custom HDR bloom post-processing, ACES tone mapping, PCF soft shadows, procedural Web Audio synthesis, and full desktop / tablet / mobile touch support.

**Created by Raj Pathak**

## Features
- **Custom WebGL2 3D Engine:** Procedural cyber-deck floor textures, linear-space lighting, real-time soft shadow maps, dynamic point lights, Fresnel rim lighting, and multi-pass HDR bloom.
- **4 Distinct Playable Mechs (with `LV.1 → LV.5` upgrades & unique `[Q]` Specials):**
  - **MK-I VANGUARD** — `CONCUSSION BLAST` (projected shockwave wall + knockback)
  - **RX-9 SPECTRE** — `PHANTOM BARRAGE` (sweeping multi-needle piercing fan volley)
  - **BR-7 BASTION** — `METEOR SALVO` (explosive mortar barrage)
  - **OM-X SERAPHIM** — `SOLAR JUDGMENT` (piercing orbital beam + radial star burst)
- **6 Unlockable Paint Skins** saved in `localStorage`.
- **Expanding Open Arena:** Starts at `52×52`, expands each wave up to `80×80`, with sight-based patrolling enemies and a live tactical **RADAR**.
- **Detailed Enemy Roster:** Swarm Drones, Rail Snipers, Aegis Brutes, Mortar Walkers, and the 2-phase **OMEGA TITAN** Boss.
- **Gold Coin Economy & Armory Shop (`[B]`):** Scaled 1-coin drops per regular enemy, 3 giant coins per Boss, random Health & Armor pickups, Fire Speed, Move Speed, Double Fire (`2×`), Triple Fire (`3×`), Damage, Pierce, Plating, Shield, and Repair Nanites.
- **Multi-Device Controls:** Desktop (`WASD` + Mouse 360° Aim + Auto-Fire), Tablets, Mobile Touch Screens (dual virtual joysticks + `DASH` / `SPEC` / `NOVA` buttons), and big/ultrawide monitors.

## Play Locally
- Open [index.html](index.html) directly in Chrome, Edge, or Firefox, **or**
- Run `python launch_game.py` to serve locally and open automatically in your browser.

## Controls
| Action | Desktop | Touch |
| --- | --- | --- |
| Move | `WASD` / `Arrow Keys` | Left Joystick |
| Aim | Mouse (360°) | Right Joystick |
| Auto-Fire Toggle | `F` (ON by default) | `AUTO-FIRE` button |
| Phase Dash | `Space` / `Shift` | `DASH` button |
| Mech Special | `Q` | `SPEC` button |
| Overdrive Nova | `E` / `Right-Click` | `NOVA` button |
| Armory & Mech Hangar | `B` | `SHOP` button |
| Pause / Mute | `P` / `Esc` · `M` | Top-right buttons |

## Credits
Created and designed by **Raj Pathak**.
