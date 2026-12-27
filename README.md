# OMEGA PROTOCOL: TITAN SLAYER

A zero-dependency **WebGL2 3D tactical mech arena shooter** built with custom HDR bloom post-processing, ACES tone mapping, PCF soft shadows, procedural Web Audio synthesis, and full desktop / tablet / mobile touch support.

**Created by Raj Pathak**

## Features
- **Custom WebGL2 3D Engine:** Procedural cyber-deck floor textures, linear-space lighting, real-time soft shadow maps, dynamic point lights, Fresnel rim lighting, and multi-pass HDR bloom.
- **4 Distinct Playable Mechs (`LV.1 → LV.5` upgrades & unique `[Q]` Specials):**
  - **MK-I VANGUARD** — `CONCUSSION BLAST` (projected shockwave wall + knockback)
  - **RX-9 SPECTRE** — `PHANTOM BARRAGE` (sweeping multi-needle piercing fan volley)
  - **BR-7 BASTION** — `METEOR SALVO` (explosive mortar barrage)
  - **OM-X SERAPHIM** — `SOLAR JUDGMENT` (piercing orbital beam + radial star burst)
- **6 Unlockable Paint Skins** saved in `localStorage`.
- **Expanding Open Arena:** Starts at `52×52`, expands each wave up to `80×80`, with sight-based patrolling enemies and a live tactical **RADAR**.
- **Detailed Enemy Roster:** Swarm Drones, Rail Snipers, Aegis Brutes, Mortar Walkers, and the 2-phase **OMEGA TITAN** Boss.
- **Gold Coin Economy & Armory Shop (`[B]`):** Scaled 1-coin drops per regular enemy, 3 giant coins per Boss, random Health & Armor pickups, Fire Speed, Move Speed, Double Fire (`2×`), Triple Fire (`3×`), Damage, Pierce, Plating, Shield, and Repair Nanites.
- **Multi-Device Controls:** Desktop (`WASD` + Mouse 360° Aim + Auto-Fire), Tablets, Mobile Touch Screens (dual virtual joysticks + `DASH` / `SPEC` / `NOVA` buttons), and big/ultrawide monitors.

## Downloads & Platform Builds
Every tag push (`v*`) or manual **GitHub Actions → Build Multi-Platform Releases** run automatically builds and publishes:
- **Windows:** `OMEGA-PROTOCOL-Windows-1.0.0.exe` (portable executable)
- **Linux:** `OMEGA-PROTOCOL-Linux-1.0.0.AppImage` (`chmod +x` and run)
- **Ubuntu / Debian:** `OMEGA-PROTOCOL-Ubuntu-1.0.0.deb` (`sudo dpkg -i OMEGA-PROTOCOL-Ubuntu-1.0.0.deb`)
- **Android:** `OMEGA-PROTOCOL-Android.apk` (installable debug APK via Capacitor)
- **iOS (iPhone / iPad):**
  - **Option A — Instant Offline App (Recommended, no Mac/fee needed):** Open the hosted URL in Safari → tap **Share → Add to Home Screen** (installs full-screen offline via PWA manifest & service worker!).
  - **Option B — Unsigned `.ipa`:** Download `OMEGA-PROTOCOL-iOS-unsigned.ipa` from Releases / Actions and sideload with **AltStore**, **Sideloadly**, or sign in **Xcode** *(Apple requires a paid Developer certificate for App Store-signed IPAs)*.

## Play Locally
- Open [index.html](index.html) directly in Chrome, Edge, or Firefox, **or**
- Run `python launch_game.py` to serve locally and open automatically in your browser.

## Credits
Created and designed by **Raj Pathak**.
