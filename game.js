// =============================================================================
// OMEGA PROTOCOL: TITAN SLAYER — WebGL2 Enhanced Edition
// Full gameplay loop, articulated 3D mech, 4 enemy archetypes + 2-phase Titan Boss,
// tactical cover pillars, upgrades, chain lightning, cryo slow, pickups & VFX.
// =============================================================================

'use strict';

(() => {
    const canvas = document.getElementById('game-canvas');
    const engine = new Engine3D(canvas);
    const audio = new SoundEngine();
    const cloud = new OmegaCloud();

    // -------- Constants & Dynamic Expanding Open Arena (no pillars) --------
    const BASE_ARENA_R = 26.0;    // Starts at 52 x 52 units
    const MAX_ARENA_R = 40.0;     // Stops growing at 80 x 80 units (Wave 15) so it never gets too huge
    const AGGRO_RANGE = 16.5;     // Enemies stay idle/patrol until the mech comes in sight (or shoots them)
    let ARENA_R = BASE_ARENA_R;
    const MECH_Y = 0.9;
    let PILLARS = [];             // Pillars removed for open-arena combat

    function rebuildArenaGeometry(radius) {
        ARENA_R = Math.min(MAX_ARENA_R, radius);
        PILLARS = [];
    }
    rebuildArenaGeometry(BASE_ARENA_R);

    // Background distant skyline monoliths for depth
    const SKYLINE = [];
    {
        let s = 42;
        const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
        for (let i = 0; i < 36; i++) {
            const ang = (i / 36) * Math.PI * 2 + rnd() * 0.1;
            const dist = 46 + rnd() * 22;
            const w = 2.6 + rnd() * 4.5;
            const d = 2.6 + rnd() * 4.5;
            const h = 8 + rnd() * 22;
            SKYLINE.push({
                x: Math.cos(ang) * dist,
                z: Math.sin(ang) * dist,
                w, d, h,
                lightY: 2 + rnd() * (h - 4),
                col: rnd() > 0.35 ? [0.0, 0.72, 1.0] : [1.0, 0.55, 0.12]
            });
        }
    }

    // Upgrade Pool (10 tactical upgrades)
    const UPGRADES = [
        {
            id: 'firerate', tag: 'WEAPON', title: 'RAPID CYCLING',
            desc: '+24% fire rate & faster barrel cooling',
            stat: 'FIRE RATE', color: '#22e6ff',
            apply: p => { p.fireRate = Math.max(0.045, p.fireRate * 0.805); }
        },
        {
            id: 'damage', tag: 'WEAPON', title: 'SUPERHEATED PLASMA',
            desc: '+8 plasma damage & heavier impact bolts',
            stat: 'DAMAGE', color: '#ff9d2e',
            apply: p => { p.damage += 8; }
        },
        {
            id: 'multishot', tag: 'WEAPON', title: 'SPLIT-BARREL ARRAY',
            desc: '+1 simultaneous plasma bolt per shot',
            stat: 'MULTISHOT', color: '#ffd83d',
            apply: p => { p.multishot = Math.min(5, p.multishot + 1); }
        },
        {
            id: 'pierce', tag: 'WEAPON', title: 'PIERCING RAILS',
            desc: 'Plasma bolts pierce +1 additional enemy',
            stat: 'PIERCE', color: '#61f2ff',
            apply: p => { p.pierce += 1; }
        },
        {
            id: 'chain', tag: 'TECH', title: 'ARC COIL RELAY',
            desc: 'Hits arc lightning to nearby foes (55% dmg)',
            stat: 'CHAIN ARC', color: '#b47cff',
            apply: p => { p.chainArc += 1; }
        },
        {
            id: 'cryo', tag: 'TECH', title: 'CRYO-FLUX ROUNDS',
            desc: 'Bolts chill & slow hit enemies by 40%',
            stat: 'CRYO SLOW', color: '#47b8ff',
            apply: p => { p.cryoLevel += 1; }
        },
        {
            id: 'armor', tag: 'CHASSIS', title: 'TITAN PLATING',
            desc: '+35 max armor & full emergency repair',
            stat: 'ARMOR', color: '#2fff8a',
            apply: p => { p.maxHp += 35; p.hp = p.maxHp; }
        },
        {
            id: 'shield', tag: 'CHASSIS', title: 'AEGIS CAPACITOR',
            desc: '+25 max shield & +40% faster recharge',
            stat: 'SHIELD', color: '#38c8ff',
            apply: p => { p.maxShield += 25; p.shield = p.maxShield; p.shieldRegen += 6; }
        },
        {
            id: 'speed', tag: 'MOBILITY', title: 'CHRONO THRUSTERS',
            desc: '+14% move speed & -20% dash cooldown',
            stat: 'MOBILITY', color: '#22e6ff',
            apply: p => { p.moveSpeed *= 1.14; p.dashMaxCd = Math.max(0.32, p.dashMaxCd * 0.8); }
        },
        {
            id: 'nova', tag: 'CORE', title: 'CORE REACTOR',
            desc: '+28% overdrive gain & +30% nova power',
            stat: 'OVERDRIVE', color: '#ffd83d',
            apply: p => { p.odGain *= 1.28; p.novaPower *= 1.3; p.overdrive = Math.min(100, p.overdrive + 25); }
        }
    ];

    // Difficulty modes (includes Titan Mode honoring the original script's giant HP!)
    const DIFFICULTIES = {
        standard: { label: 'STANDARD', hp: 100, shield: 50, enemyHpMult: 1.0, enemyDmgMult: 1.0 },
        veteran:  { label: 'VETERAN',  hp: 75,  shield: 35, enemyHpMult: 1.3, enemyDmgMult: 1.25 },
        titan:    { label: 'TITAN MODE', hp: 999999, shield: 50000, enemyHpMult: 1.0, enemyDmgMult: 1.0 },
    };

    // -------- DOM References --------
    const dom = {
        titleScreen: document.getElementById('title-screen'),
        hud: document.getElementById('hud'),
        pauseOverlay: document.getElementById('pause-overlay'),
        upgradeOverlay: document.getElementById('upgrade-overlay'),
        upgradeCards: document.getElementById('upgrade-cards'),
        upgradeWaveTitle: document.getElementById('upgrade-wave-title'),
        gameoverOverlay: document.getElementById('gameover-overlay'),
        banner: document.getElementById('wave-banner'),
        bannerText: document.getElementById('wave-banner-text'),
        bannerSub: document.getElementById('wave-banner-sub'),
        hpFill: document.getElementById('hp-fill'),
        hpGhost: document.getElementById('hp-ghost'),
        hpText: document.getElementById('hp-text'),
        shieldFill: document.getElementById('shield-fill'),
        shieldText: document.getElementById('shield-text'),
        odFill: document.getElementById('od-fill'),
        odText: document.getElementById('od-text'),
        odWrap: document.getElementById('od-wrap'),
        dashFill: document.getElementById('dash-fill'),
        dashText: document.getElementById('dash-text'),
        specWrap: document.getElementById('spec-wrap'),
        specFill: document.getElementById('spec-fill'),
        specText: document.getElementById('spec-text'),
        waveText: document.getElementById('wave-text'),
        waveEnemies: document.getElementById('wave-enemies'),
        scoreText: document.getElementById('score-text'),
        bestText: document.getElementById('best-text'),
        goldText: document.getElementById('gold-text'),
        goldBox: document.getElementById('gold-box'),
        keyText: document.getElementById('key-text'),
        dailyBtn: document.getElementById('daily-btn'),
        titleDailyBtn: document.getElementById('title-daily-btn'),
        goDailyBtn: document.getElementById('go-daily-btn'),
        dailyOverlay: document.getElementById('daily-overlay'),
        dailyKeysSub: document.getElementById('daily-keys-sub'),
        dailyList: document.getElementById('daily-list'),
        dailyCloseBtn: document.getElementById('daily-close-btn'),
        reviveBtn: document.getElementById('revive-btn'),
        reviveInfo: document.getElementById('revive-info'),
        shopBtn: document.getElementById('shop-btn'),
        shopOverlay: document.getElementById('shop-overlay'),
        shopGoldText: document.getElementById('shop-gold-text'),
        shopCards: document.getElementById('shop-cards'),
        shopCloseBtn: document.getElementById('shop-close-btn'),
        shopTabUpgrades: document.getElementById('shop-tab-upgrades'),
        shopTabMechs: document.getElementById('shop-tab-mechs'),
        shopTabSkins: document.getElementById('shop-tab-skins'),
        upgradeShopBtn: document.getElementById('upgrade-shop-btn'),
        comboWrap: document.getElementById('combo-wrap'),
        comboMult: document.getElementById('combo-mult'),
        comboBar: document.getElementById('combo-bar'),
        bossWrap: document.getElementById('boss-wrap'),
        bossName: document.getElementById('boss-name'),
        bossFill: document.getElementById('boss-fill'),
        bossGhost: document.getElementById('boss-ghost'),
        bossHpText: document.getElementById('boss-hp-text'),
        radarCanvas: document.getElementById('radar-canvas'),
        muteBtn: document.getElementById('mute-btn'),
        pauseBtn: document.getElementById('pause-btn'),
        touchControls: document.getElementById('touch-controls'),
        touchMove: document.getElementById('touch-move'),
        touchMovePad: document.getElementById('touch-move-pad'),
        touchMoveKnob: document.getElementById('touch-move-knob'),
        touchAim: document.getElementById('touch-aim'),
        touchAimPad: document.getElementById('touch-aim-pad'),
        touchAimKnob: document.getElementById('touch-aim-knob'),
        touchDash: document.getElementById('touch-dash'),
        touchSpec: document.getElementById('touch-spec'),
        touchNova: document.getElementById('touch-nova'),
        autofireBtn: document.getElementById('autofire-btn'),
        automoveBtn: document.getElementById('automove-btn'),
        pauseAutofireBtn: document.getElementById('pause-autofire-btn'),
        pauseAutomoveBtn: document.getElementById('pause-automove-btn'),
        pauseControlsBtn: document.getElementById('pause-controls-btn'),
        pauseShakeBtn: document.getElementById('pause-shake-btn'),
        controlsOverlay: document.getElementById('controls-overlay'),
        layoutJoyBtn: document.getElementById('layout-joy-btn'),
        layoutMcpeBtn: document.getElementById('layout-mcpe-btn'),
        swapHandsBtn: document.getElementById('swap-hands-btn'),
        slMoveSens: document.getElementById('sl-move-sens'),
        slAimSens: document.getElementById('sl-aim-sens'),
        slCtrlScale: document.getElementById('sl-ctrl-scale'),
        valMoveSens: document.getElementById('val-move-sens'),
        valAimSens: document.getElementById('val-aim-sens'),
        valCtrlScale: document.getElementById('val-ctrl-scale'),
        ctrlAutofireBtn: document.getElementById('ctrl-autofire-btn'),
        ctrlAutomoveBtn: document.getElementById('ctrl-automove-btn'),
        bindGrid: document.getElementById('bind-grid'),
        ctrlResetBtn: document.getElementById('ctrl-reset-btn'),
        ctrlCloseBtn: document.getElementById('ctrl-close-btn'),
        openHudEditorBtn: document.getElementById('open-hud-editor-btn'),
        hudEditorBar: document.getElementById('hud-editor-bar'),
        hedSelected: document.getElementById('hed-selected'),
        hedSize: document.getElementById('hed-size'),
        hedSizeVal: document.getElementById('hed-size-val'),
        hedOpacity: document.getElementById('hed-opacity'),
        hedOpacityVal: document.getElementById('hed-opacity-val'),
        hedSensRow: document.getElementById('hed-sens-row'),
        hedSens: document.getElementById('hed-sens'),
        hedSensVal: document.getElementById('hed-sens-val'),
        hedResetBtn: document.getElementById('hed-reset-btn'),
        hedDoneBtn: document.getElementById('hed-done-btn'),
        hudEditables: document.querySelectorAll('.hud-editable'),
        dpadBtns: document.querySelectorAll('#mcpe-dpad .dpad-btn'),
        worldOverlay: document.getElementById('world-overlay'),
        reticle: document.getElementById('reticle'),
        goScore: document.getElementById('go-score'),
        goBest: document.getElementById('go-best'),
        goWave: document.getElementById('go-wave'),
        goKills: document.getElementById('go-kills'),
        goCombo: document.getElementById('go-combo'),
        goBadge: document.getElementById('go-badge'),
        diffBtns: document.querySelectorAll('.diff-btn'),
        deployBtn: document.getElementById('deploy-btn'),
        resumeBtn: document.getElementById('resume-btn'),
        restartBtnPause: document.getElementById('restart-btn-pause'),
        rebootBtn: document.getElementById('reboot-btn'),
        menuBtnGo: document.getElementById('menu-btn-go'),
        activeStats: document.getElementById('active-stats'),
        titleAccountBtn: document.getElementById('title-account-btn'),
        titleLbBtn: document.getElementById('title-lb-btn'),
        titleCloudStatus: document.getElementById('title-cloud-status'),
        pauseAccountBtn: document.getElementById('pause-account-btn'),
        pauseLbBtn: document.getElementById('pause-lb-btn'),
        goLbBtn: document.getElementById('go-lb-btn'),
        goCloudStatus: document.getElementById('go-cloud-status'),
        accountOverlay: document.getElementById('account-overlay'),
        authFormView: document.getElementById('auth-form-view'),
        authProfileView: document.getElementById('auth-profile-view'),
        authTabIn: document.getElementById('auth-tab-in'),
        authTabUp: document.getElementById('auth-tab-up'),
        authName: document.getElementById('auth-name'),
        authEmail: document.getElementById('auth-email'),
        authPass: document.getElementById('auth-pass'),
        authMsg: document.getElementById('auth-msg'),
        authSubmitBtn: document.getElementById('auth-submit-btn'),
        profName: document.getElementById('prof-name'),
        profScore: document.getElementById('prof-score'),
        profWave: document.getElementById('prof-wave'),
        profKills: document.getElementById('prof-kills'),
        profMsg: document.getElementById('prof-msg'),
        profSaveBtn: document.getElementById('prof-save-btn'),
        profLoadBtn: document.getElementById('prof-load-btn'),
        profSignoutBtn: document.getElementById('prof-signout-btn'),
        accountCloseBtn: document.getElementById('account-close-btn'),
        lbOverlay: document.getElementById('lb-overlay'),
        lbSub: document.getElementById('lb-sub'),
        lbList: document.getElementById('lb-list'),
        lbRefreshBtn: document.getElementById('lb-refresh-btn'),
        lbCloseBtn: document.getElementById('lb-close-btn'),
    };

    // -------- Game State --------
    let state = 'title'; // 'title' | 'playing' | 'upgrade' | 'shop' | 'paused' | 'gameover'
    let shopReturnState = 'playing';
    let shopTab = 'upgrades'; // 'upgrades' | 'mechs' | 'skins'
    let difficulty = 'standard';
    let bestScore = Number(localStorage.getItem('omega_protocol_best') || 0);
    let bestWave = Number(localStorage.getItem('omega_best_wave') || 1);
    let totalKills = Number(localStorage.getItem('omega_total_kills') || 0);

    // Revive Keys (escalating continue cost per run: 1, 2, 3, 4...) & Daily Objectives
    let reviveKeys = Number(localStorage.getItem('omega_revive_keys'));
    if (Number.isNaN(reviveKeys) || localStorage.getItem('omega_revive_keys') === null) {
        reviveKeys = 1; // 1 starter key
        localStorage.setItem('omega_revive_keys', '1');
    }
    let revivesUsedThisRun = 0;

    function getTodayKey() {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    const DAILY_DEFS = [
        { id: 'd_kills', title: 'SLAY 15 HOSTILES', target: 15, reward: 1, field: 'kills' },
        { id: 'd_wave',  title: 'REACH WAVE 3',     target: 3,  reward: 1, field: 'wave' },
        { id: 'd_gold',  title: 'COLLECT 150 GOLD', target: 150, reward: 2, field: 'gold' },
    ];
    let dailyState = { date: getTodayKey(), kills: 0, wave: 1, gold: 0, claimed: {} };
    function loadDailyState() {
        const today = getTodayKey();
        try {
            const raw = JSON.parse(localStorage.getItem('omega_daily_v1') || 'null');
            if (raw && raw.date === today) dailyState = raw;
            else dailyState = { date: today, kills: 0, wave: 1, gold: 0, claimed: {} };
        } catch (_) {
            dailyState = { date: today, kills: 0, wave: 1, gold: 0, claimed: {} };
        }
        localStorage.setItem('omega_daily_v1', JSON.stringify(dailyState));
    }
    function saveDailyState() {
        localStorage.setItem('omega_daily_v1', JSON.stringify(dailyState));
    }
    function saveKeys() {
        localStorage.setItem('omega_revive_keys', String(Math.max(0, reviveKeys)));
    }
    function hasClaimableDaily() {
        return DAILY_DEFS.some(d => !dailyState.claimed[d.id] && (dailyState[d.field] || 0) >= d.target);
    }
    function renderDailyModal() {
        dom.dailyKeysSub.textContent = `🔑 ${reviveKeys} REVIVE KEY${reviveKeys === 1 ? '' : 'S'} OWNED`;
        dom.dailyList.innerHTML = '';
        DAILY_DEFS.forEach(def => {
            const val = Math.min(def.target, dailyState[def.field] || 0);
            const pct = Math.max(0, Math.min(100, (val / def.target) * 100));
            const done = val >= def.target;
            const claimed = !!dailyState.claimed[def.id];
            const card = document.createElement('div');
            card.className = 'daily-card' + (done && !claimed ? ' done' : '');
            card.innerHTML = `
                <div class="daily-top">
                    <span>${def.title}</span>
                    <span style="color:#ffd83d">+${def.reward} 🔑</span>
                </div>
                <div class="daily-prog-track"><div class="daily-prog-fill" style="width:${pct}%"></div></div>
                <div style="display:flex; justify-content:space-between; align-items:center;">
                    <span style="font-family:var(--font-mono); font-size:11px; color:#9dc7ea;">${val} / ${def.target}</span>
                    <button class="daily-claim-btn" ${(!done || claimed) ? 'disabled' : ''}>${claimed ? 'CLAIMED ✓' : (done ? `CLAIM +${def.reward} KEY` : 'IN PROGRESS')}</button>
                </div>
            `;
            const btn = card.querySelector('.daily-claim-btn');
            if (done && !claimed) {
                btn.addEventListener('click', () => {
                    dailyState.claimed[def.id] = true;
                    reviveKeys += def.reward;
                    saveDailyState();
                    saveKeys();
                    audio.upgrade();
                    renderDailyModal();
                    updateHUD();
                    if (state === 'gameover') refreshReviveUI();
                });
            }
            dom.dailyList.appendChild(card);
        });
    }
    function refreshReviveUI() {
        const needed = revivesUsedThisRun + 1;
        if (isGodMode()) {
            dom.reviveBtn.classList.add('hidden');
            dom.reviveInfo.textContent = '';
            return;
        }
        dom.reviveBtn.classList.remove('hidden');
        dom.reviveBtn.textContent = `🔑 CONTINUE (${needed} KEY${needed === 1 ? '' : 'S'})`;
        dom.reviveBtn.disabled = reviveKeys < needed;
        dom.reviveInfo.textContent = `YOU HAVE ${reviveKeys} KEY${reviveKeys === 1 ? '' : 'S'} • USED THIS RUN: ${revivesUsedThisRun}×`;
    }
    function revivePlayer() {
        if (state !== 'gameover' || isGodMode()) return;
        const needed = revivesUsedThisRun + 1;
        if (reviveKeys < needed) return;
        reviveKeys -= needed;
        revivesUsedThisRun++;
        saveKeys();

        // Restore full health/shield, clear enemy bullets & grant brief invulnerability!
        player.hp = player.maxHp;
        player.shield = player.maxShield;
        player.invulnTimer = 3.2;
        player.hitFlash = 0;
        bullets = bullets.filter(b => !b.isEnemy);
        mortars = [];
        telegraphs = [];
        engine.damageFlash = 0;
        engine.novaFlash = 0.85;
        audio.nova();
        spawnShockRing(player.x, player.z, [0.15, 0.95, 1.0], 14, 24, 0.55);
        spawnBurst(player.x, player.y + 0.6, player.z, [1.0, 0.85, 0.2], 32, 12, 0.24);
        spawnPopup(player.x, 2.2, player.z, 'REVIVED!', '#ffd83d', 1.3);

        dom.gameoverOverlay.classList.add('hidden');
        state = 'playing';
        if (!isTouchDevice) {
            document.body.classList.add('playing-cursor');
            dom.reticle.classList.remove('hidden');
        }
        audio.setIntensity(enemies.some(e => e.kind === 'titan') ? 2 : 1);
        updateHUD();
    }
    loadDailyState();

    let authMode = 'signin';
    let globalTime = 0;

    // Unlockable Paint Skins (apply to ANY mech!)
    const SKINS = [
        { id: 'factory', name: 'STANDARD ISSUE', tag: 'DEFAULT', cost: 0, desc: 'Signature factory armor colors for each mech.', hull: null, shoulder: null, trim: null, accent: '#8fcfff' },
        { id: 'arctic',  name: 'ARCTIC PHANTOM', tag: 'FROST', cost: 50, desc: 'Glacial white chassis with ice-cyan optics.', hull: [0.92, 0.96, 1.0], shoulder: [0.42, 0.56, 0.72], trim: [0.35, 0.95, 1.0], accent: '#62f2ff' },
        { id: 'crimson', name: 'CRIMSON VORTEX', tag: 'STEALTH', cost: 75, desc: 'Obsidian black plating & blazing crimson energy.', hull: [0.12, 0.12, 0.16], shoulder: [0.28, 0.08, 0.1], trim: [1.0, 0.16, 0.28], accent: '#ff3855' },
        { id: 'hazmat',  name: 'TOXIC HAZMAT', tag: 'BIO', cost: 90, desc: 'Matte tactical olive with neon acid-green trim.', hull: [0.22, 0.26, 0.18], shoulder: [0.14, 0.16, 0.12], trim: [0.38, 1.0, 0.22], accent: '#6eff3e' },
        { id: 'royal',   name: 'ROYAL GOLD', tag: 'PRESTIGE', cost: 140, desc: 'Imperial navy hull trimmed in molten gold.', hull: [0.12, 0.14, 0.26], shoulder: [0.78, 0.58, 0.14], trim: [1.0, 0.85, 0.22], accent: '#ffd83d' },
        { id: 'cyber',   name: 'PLASMA CYBER', tag: 'NEON', cost: 160, desc: 'Chrome violet armor with hot-magenta neon rails.', hull: [0.22, 0.12, 0.36], shoulder: [0.1, 0.28, 0.42], trim: [1.0, 0.22, 0.92], accent: '#ff4be8' },
    ];
    let unlockedSkins = new Set(['factory']);
    try {
        const ss = JSON.parse(localStorage.getItem('omega_unlocked_skins') || '[]');
        if (Array.isArray(ss)) ss.forEach(id => unlockedSkins.add(id));
    } catch (_) {}
    let selectedSkinId = localStorage.getItem('omega_selected_skin') || 'factory';
    if (!unlockedSkins.has(selectedSkinId)) selectedSkinId = 'factory';

    function getCurrentSkin() {
        return SKINS.find(s => s.id === selectedSkinId) || SKINS[0];
    }

    // Unlockable 3D Mechs (each has a UNIQUE 3D silhouette, LV.1->5 upgrades & [Q] Special!)
    const MECHS = [
        {
            id: 'vanguard', name: 'MK-I VANGUARD', tag: 'BALANCED', cost: 0,
            desc: 'Bipedal assault frame with twin side plasma cannons.',
            specialName: 'CONCUSSION BLAST', specialDesc: 'Projects a wide shockwave blast forward',
            specialBaseCd: 5.5,
            hull: [0.88, 0.94, 1.0], shoulder: [0.22, 0.3, 0.45], trim: [0.05, 0.92, 1.0],
            scaleW: 1.0, scaleH: 1.0, chassis: 'vanguard',
            hpMult: 1.0, shdMult: 1.0, speed: 6.8, fireRate: 0.28, dmg: 16,
            multi: 1, pierce: 0, dashCd: 0.85, odGain: 1.0, accent: '#22e6ff',
            upgBase: 45, upgStep: 35
        },
        {
            id: 'spectre', name: 'RX-9 SPECTRE', tag: 'ASSASSIN', cost: 120,
            desc: 'Delta stealth jet-mech with swept wings & needle blasters.',
            specialName: 'PHANTOM BARRAGE', specialDesc: 'Fires a sweeping multi-needle fan volley',
            specialBaseCd: 5.0,
            hull: [0.16, 0.17, 0.24], shoulder: [0.32, 0.16, 0.48], trim: [0.76, 0.32, 1.0],
            scaleW: 0.94, scaleH: 0.92, chassis: 'spectre',
            hpMult: 0.88, shdMult: 0.92, speed: 8.4, fireRate: 0.21, dmg: 15,
            multi: 1, pierce: 0, dashCd: 0.58, odGain: 1.12, accent: '#c06bff',
            upgBase: 55, upgStep: 40
        },
        {
            id: 'bastion', name: 'BR-7 BASTION', tag: 'JUGGERNAUT', cost: 180,
            desc: 'Heavy siege fortress with exhaust stacks & front ram plate.',
            specialName: 'METEOR SALVO', specialDesc: 'Calls multiple explosive mortar blasts ahead',
            specialBaseCd: 6.5,
            hull: [0.28, 0.33, 0.26], shoulder: [0.46, 0.32, 0.14], trim: [1.0, 0.62, 0.12],
            scaleW: 1.24, scaleH: 1.14, chassis: 'bastion',
            hpMult: 1.75, shdMult: 1.9, speed: 5.8, fireRate: 0.34, dmg: 26,
            multi: 1, pierce: 0, dashCd: 0.95, odGain: 1.0, accent: '#ff9d2e',
            upgBase: 65, upgStep: 45
        },
        {
            id: 'seraphim', name: 'OM-X SERAPHIM', tag: 'APEX MYTHIC', cost: 320,
            desc: 'Crowned winged apex frame with double halo & pylon pods.',
            specialName: 'SOLAR JUDGMENT', specialDesc: 'Orbital piercing beam + radial golden star burst',
            specialBaseCd: 6.0,
            hull: [0.95, 0.88, 0.62], shoulder: [0.22, 0.2, 0.28], trim: [1.0, 0.82, 0.2],
            scaleW: 1.1, scaleH: 1.08, chassis: 'seraphim',
            hpMult: 1.5, shdMult: 2.0, speed: 7.6, fireRate: 0.23, dmg: 30,
            multi: 2, pierce: 1, dashCd: 0.65, odGain: 1.35, accent: '#ffd83d',
            upgBase: 85, upgStep: 55
        }
    ];

    let unlockedMechs = new Set(['vanguard']);
    try {
        const saved = JSON.parse(localStorage.getItem('omega_unlocked_mechs') || '[]');
        if (Array.isArray(saved)) saved.forEach(id => unlockedMechs.add(id));
    } catch (_) {}
    let mechLevels = { vanguard: 1, spectre: 1, bastion: 1, seraphim: 1 };
    try {
        const savedLv = JSON.parse(localStorage.getItem('omega_mech_levels') || '{}');
        if (savedLv && typeof savedLv === 'object') {
            for (const m of MECHS) mechLevels[m.id] = Math.max(1, Math.min(5, Number(savedLv[m.id] || 1)));
        }
    } catch (_) {}
    let selectedMechId = localStorage.getItem('omega_selected_mech') || 'vanguard';
    if (!unlockedMechs.has(selectedMechId)) selectedMechId = 'vanguard';

    function getCurrentMech() {
        return MECHS.find(m => m.id === selectedMechId) || MECHS[0];
    }
    function getMechLevel(id) {
        return Math.max(1, Math.min(5, mechLevels[id] || 1));
    }
    function mechUpgradeCost(m) {
        const lv = getMechLevel(m.id);
        return m.upgBase + m.upgStep * (lv - 1);
    }

    function applyMechToPlayer(p, mechDef, resetVitals = false) {
        const d = DIFFICULTIES[difficulty] || DIFFICULTIES.standard;
        const lv = getMechLevel(mechDef.id);
        const lvBonus = lv - 1; // 0..4
        const newMaxHp = d.hp >= 100000 ? d.hp : Math.round(d.hp * mechDef.hpMult) + lvBonus * 20;
        const newMaxShd = d.shield >= 10000 ? d.shield : Math.round(d.shield * mechDef.shdMult) + lvBonus * 12;
        const dmgLv = shopLevels['s_dmg'] || 0;
        const frLv = shopLevels['s_fr'] || 0;
        const spdLv = shopLevels['s_spd'] || 0;
        const multiLv = (shopLevels['s_double'] ? 1 : 0) + (shopLevels['s_triple'] ? 1 : 0) + (shopLevels['s_multi'] || 0);
        const pierceLv = shopLevels['s_pierce'] || 0;
        const hpLv = shopLevels['s_hp'] || 0;
        const shLv = shopLevels['s_shield'] || 0;

        p.maxHp = newMaxHp + hpLv * 25;
        p.maxShield = newMaxShd + shLv * 20;
        p.hp = resetVitals ? p.maxHp : Math.min(p.maxHp, Math.max(p.hp, Math.round(p.maxHp * 0.85)));
        p.shield = resetVitals ? p.maxShield : p.maxShield;
        p.shieldRegen = 14 + shLv * 4 + lvBonus * 2;
        p.moveSpeed = mechDef.speed + lvBonus * 0.4 + spdLv * 0.85;
        p.fireRate = Math.max(0.055, mechDef.fireRate * Math.pow(0.92, lvBonus) * Math.pow(0.82, frLv));
        p.damage = mechDef.dmg + lvBonus * 4 + dmgLv * 6;
        p.multishot = Math.min(5, Math.max(mechDef.multi, mechDef.multi + multiLv));
        p.pierce = mechDef.pierce + (lv >= 5 && mechDef.id === 'seraphim' ? 1 : 0) + pierceLv;
        p.dashMaxCd = Math.max(0.32, mechDef.dashCd * Math.pow(0.93, lvBonus));
        p.odGain = mechDef.odGain + lvBonus * 0.06;
        p.specialMaxCd = Math.max(2.6, mechDef.specialBaseCd - lvBonus * 0.48);
    }

    let player = createDefaultPlayer();
    let waveNum = 1;
    let score = 0;
    let gold = 0;
    let goldFlash = 0;
    let shopLevels = {};
    let kills = 0;
    let combo = 1;
    let comboTimer = 0;
    let maxCombo = 1;
    let bannerTimer = 0;
    let hitstopTimer = 0;
    let slowmoTimer = 0;
    let shakeAmt = 0;
    let camPos = [0, 23, 18];
    let camLook = [0, 0, 0];

    let ghostHpRatio = 1;
    let ghostBossRatio = 1;

    let bullets = [];
    let enemies = [];
    let particles = [];
    let beams = [];
    let afterimages = [];
    let pickups = [];
    let telegraphs = [];
    let mortars = [];
    let playerMortars = [];
    let blastWaves = [];
    let scorches = [];
    let popups = [];
    let ambientMotes = [];
    let nova = { active: false, x: 0, z: 0, radius: 0, maxRadius: 42, hitSet: new Set() };
    let upgradeChoices = [];
    let enemyIdCounter = 1;

    // Gold Armory Shop items (includes dedicated Move Speed, Fire Speed, Double & Triple Fire!)
    const SHOP_ITEMS = [
        {
            id: 's_fr', tag: 'SPEED', title: 'FIRE SPEED', desc: '+22% faster plasma fire rate per level',
            base: 35, step: 25, maxLv: 9, color: '#22e6ff',
            apply: p => { p.fireRate = Math.max(0.055, p.fireRate * 0.82); }
        },
        {
            id: 's_spd', tag: 'MOBILITY', title: 'MOVE SPEED', desc: '+0.85 mech movement speed per level',
            base: 30, step: 25, maxLv: 8, color: '#61f2ff',
            apply: p => { p.moveSpeed += 0.85; }
        },
        {
            id: 's_double', tag: 'MULTI-FIRE', title: 'DOUBLE FIRE (2×)', desc: 'Fire 2 plasma bolts together!',
            base: 60, step: 0, maxLv: 1, color: '#ffd83d',
            check: p => p.multishot < 2,
            apply: p => { p.multishot = Math.max(2, p.multishot); }
        },
        {
            id: 's_triple', tag: 'MULTI-FIRE', title: 'TRIPLE FIRE (3×)', desc: 'Upgrade to 3 simultaneous plasma bolts!',
            base: 120, step: 0, maxLv: 1, color: '#ff9d2e',
            check: p => p.multishot < 3,
            apply: p => { p.multishot = Math.max(3, p.multishot); }
        },
        {
            id: 's_dmg', tag: 'WEAPON', title: 'PLASMA CORE', desc: '+6 plasma damage per level',
            base: 40, step: 30, maxLv: 15, color: '#ff9d2e',
            apply: p => { p.damage += 6; }
        },
        {
            id: 's_pierce', tag: 'WEAPON', title: 'PIERCING RAILS', desc: 'Bolts pierce +1 extra enemy',
            base: 100, step: 90, maxLv: 5, color: '#c06bff',
            apply: p => { p.pierce += 1; }
        },
        {
            id: 's_hp', tag: 'CHASSIS', title: 'TITAN PLATING', desc: '+25 max armor & full repair',
            base: 45, step: 30, maxLv: 10, color: '#2fff8a',
            apply: p => { p.maxHp += 25; p.hp = p.maxHp; }
        },
        {
            id: 's_shield', tag: 'CHASSIS', title: 'AEGIS CAPACITOR', desc: '+20 max shield & +4 regen',
            base: 50, step: 35, maxLv: 8, color: '#38c8ff',
            apply: p => { p.maxShield += 20; p.shield = p.maxShield; p.shieldRegen += 4; }
        },
        {
            id: 's_repair', tag: 'INSTANT', title: 'REPAIR NANITES', desc: 'Restore 50% armor & full shield',
            base: 30, step: 0, maxLv: 999, color: '#42ffa2', repeatable: true,
            check: p => p.hp < p.maxHp || p.shield < p.maxShield,
            apply: p => { p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.5)); p.shield = p.maxShield; }
        }
    ];

    function shopCost(item) {
        const lv = shopLevels[item.id] || 0;
        return item.base + item.step * lv;
    }

    function canAffordAnyShopItem() {
        const canUpg = SHOP_ITEMS.some(it => {
            const lv = shopLevels[it.id] || 0;
            if (!it.repeatable && lv >= it.maxLv) return false;
            if (it.check && !it.check(player)) return false;
            return gold >= shopCost(it);
        });
        const canMech = MECHS.some(m => {
            if (!unlockedMechs.has(m.id)) return gold >= m.cost;
            return getMechLevel(m.id) < 5 && gold >= mechUpgradeCost(m);
        });
        return canUpg || canMech;
    }

    function renderShop() {
        dom.shopGoldText.textContent = isGodMode() ? '0 (GOD MODE — NO REWARDS)' : formatNum(gold);
        dom.shopTabUpgrades.classList.toggle('active', shopTab === 'upgrades');
        dom.shopTabMechs.classList.toggle('active', shopTab === 'mechs');
        dom.shopTabSkins.classList.toggle('active', shopTab === 'skins');
        dom.shopCards.innerHTML = '';

        if (shopTab === 'skins') {
            SKINS.forEach((sk, idx) => {
                const owned = unlockedSkins.has(sk.id);
                const active = selectedSkinId === sk.id;
                const afford = !owned && gold >= sk.cost;
                const card = document.createElement('button');
                card.className = 'shop-card' + ((afford || (owned && !active)) ? ' afford' : '') + (active ? ' maxed' : '');
                card.style.setProperty('--accent', sk.accent);
                card.disabled = (!owned && !afford) || active;
                const hullCol = sk.hull || getCurrentMech().hull;
                const shdCol = sk.shoulder || getCurrentMech().shoulder;
                const trimCol = sk.trim || getCurrentMech().trim;
                const swHull = `rgb(${Math.round(hullCol[0]*255)},${Math.round(hullCol[1]*255)},${Math.round(hullCol[2]*255)})`;
                const swShd = `rgb(${Math.round(shdCol[0]*255)},${Math.round(shdCol[1]*255)},${Math.round(shdCol[2]*255)})`;
                const swTrim = `rgb(${Math.round(trimCol[0]*255)},${Math.round(trimCol[1]*255)},${Math.round(trimCol[2]*255)})`;
                card.innerHTML = `
                    <div class="shop-top">
                        <span class="upg-tag" style="margin:0">${sk.tag}</span>
                        <span class="shop-key">[${idx + 1}] ${active ? 'ACTIVE' : (owned ? 'OWNED' : 'LOCKED')}</span>
                    </div>
                    <div style="display:flex; gap:6px; margin-bottom:9px;">
                        <span style="width:26px; height:18px; border-radius:3px; background:${swHull}; border:1px solid rgba(255,255,255,0.28);"></span>
                        <span style="width:26px; height:18px; border-radius:3px; background:${swShd}; border:1px solid rgba(255,255,255,0.28);"></span>
                        <span style="width:26px; height:18px; border-radius:3px; background:${swTrim}; box-shadow:0 0 10px ${swTrim};"></span>
                    </div>
                    <div class="shop-title">${sk.name}</div>
                    <div class="shop-desc">${sk.desc}</div>
                    <div class="shop-price">${active ? 'EQUIPPED' : (owned ? 'CLICK TO EQUIP' : `● ${sk.cost} G`)}</div>
                `;
                card.addEventListener('click', () => buyOrEquipSkin(idx));
                dom.shopCards.appendChild(card);
            });
            return;
        }

        if (shopTab === 'mechs') {
            MECHS.forEach((m, idx) => {
                const owned = unlockedMechs.has(m.id);
                const active = selectedMechId === m.id;
                const lv = getMechLevel(m.id);
                const upgCost = mechUpgradeCost(m);
                const canBuy = !owned && gold >= m.cost;
                const canUpg = owned && lv < 5 && gold >= upgCost;
                const card = document.createElement('div');
                card.className = 'shop-card' + ((canBuy || canUpg || (owned && !active)) ? ' afford' : '') + (active ? ' maxed' : '');
                card.style.setProperty('--accent', m.accent);
                const hexTrim = `rgb(${Math.round(m.trim[0]*255)},${Math.round(m.trim[1]*255)},${Math.round(m.trim[2]*255)})`;
                const hexHull = `rgb(${Math.round(m.hull[0]*255)},${Math.round(m.hull[1]*255)},${Math.round(m.hull[2]*255)})`;
                const pips = Array.from({ length: 5 }, (_, i) =>
                    `<span class="lv-pip${i < lv ? ' filled' : ''}"></span>`
                ).join('');
                const d = DIFFICULTIES[difficulty] || DIFFICULTIES.standard;
                const curHp = d.hp >= 100000 ? d.hp : Math.round(d.hp * m.hpMult) + (lv - 1) * 20;
                const curShd = d.shield >= 10000 ? d.shield : Math.round(d.shield * m.shdMult) + (lv - 1) * 12;
                const curDmg = m.dmg + (lv - 1) * 4;
                const curSpd = (m.speed + (lv - 1) * 0.4).toFixed(1);

                card.innerHTML = `
                    <div class="shop-top">
                        <span class="upg-tag" style="margin:0">${m.tag}</span>
                        <span class="shop-key">[${idx + 1}] ${owned ? `LV.${lv}/5` : 'LOCKED'}</span>
                    </div>
                    <div style="display:flex; align-items:center; gap:9px; margin-bottom:5px;">
                        <span style="width:20px; height:20px; border-radius:4px; background:${hexHull}; border:2px solid ${hexTrim}; box-shadow:0 0 10px ${hexTrim}; flex-shrink:0;"></span>
                        <span class="shop-title" style="margin:0">${m.name}</span>
                    </div>
                    <div class="lv-pips">${pips}</div>
                    <div style="font-family:var(--font-mono); font-size:10px; letter-spacing:0.05em; color:#d7ecff; margin:4px 0 3px;">
                        HP ${curHp} • SHD ${curShd} • DMG ${curDmg} • SPD ${curSpd}${lv >= 5 ? ' • MAX!' : ''}
                    </div>
                    <div style="font-family:var(--font-mono); font-size:10px; color:${m.accent}; margin-bottom:9px;">
                        <b>[Q] ${m.specialName}</b>: ${m.specialDesc}
                    </div>
                    <div class="mech-actions"></div>
                `;
                const act = card.querySelector('.mech-actions');
                if (!owned) {
                    const bBuy = document.createElement('button');
                    bBuy.className = 'mech-btn' + (canBuy ? ' primary' : '');
                    bBuy.disabled = !canBuy;
                    bBuy.textContent = `BUY • ${m.cost} G`;
                    bBuy.addEventListener('click', () => buyOrEquipMech(idx));
                    act.appendChild(bBuy);
                } else {
                    const bEq = document.createElement('button');
                    bEq.className = 'mech-btn' + (!active ? ' equip' : '');
                    bEq.disabled = active;
                    bEq.textContent = active ? 'EQUIPPED' : 'EQUIP';
                    bEq.addEventListener('click', () => buyOrEquipMech(idx));
                    act.appendChild(bEq);

                    const bUp = document.createElement('button');
                    bUp.className = 'mech-btn' + (canUpg ? ' gold' : '');
                    bUp.disabled = !canUpg;
                    bUp.textContent = lv >= 5 ? 'MAX LV.5' : `LV.${lv}→${lv + 1} • ${upgCost}G`;
                    bUp.addEventListener('click', () => upgradeMech(idx));
                    act.appendChild(bUp);
                }
                dom.shopCards.appendChild(card);
            });
            return;
        }

        SHOP_ITEMS.forEach((it, idx) => {
            const lv = shopLevels[it.id] || 0;
            const maxed = (!it.repeatable && lv >= it.maxLv) || (it.id === 's_multi' && player.multishot >= 5);
            const blocked = it.check && !it.check(player);
            const cost = shopCost(it);
            const afford = !maxed && !blocked && gold >= cost;

            const card = document.createElement('button');
            card.className = 'shop-card' + (afford ? ' afford' : '') + (maxed ? ' maxed' : '');
            card.style.setProperty('--accent', it.color);
            card.disabled = !afford;
            const badge = it.repeatable ? 'USE' : (maxed ? 'MAX' : `LV.${lv}`);
            card.innerHTML = `
                <div class="shop-top">
                    <span class="upg-tag" style="margin:0">${it.tag}</span>
                    <span class="shop-key">[${idx + 1}] ${badge}</span>
                </div>
                <div class="shop-title">${it.title}</div>
                <div class="shop-desc">${it.desc}</div>
                <div class="shop-price">${maxed ? 'MAXED OUT' : blocked ? 'FULL ARMOR' : `● ${cost} G`}</div>
            `;
            card.addEventListener('click', () => buyShopItem(idx));
            dom.shopCards.appendChild(card);
        });
    }

    function buyOrEquipSkin(index) {
        const sk = SKINS[index];
        if (!sk || state !== 'shop') return;
        if (!unlockedSkins.has(sk.id)) {
            if (isGodMode() || gold < sk.cost) return;
            gold -= sk.cost;
            unlockedSkins.add(sk.id);
            localStorage.setItem('omega_unlocked_skins', JSON.stringify([...unlockedSkins]));
        }
        selectedSkinId = sk.id;
        if (!isGodMode()) {
            localStorage.setItem('omega_selected_skin', sk.id);
            syncCloudNow();
        }
        audio.upgrade();
        spawnBurst(player.x, player.y + 0.6, player.z, sk.trim || getCurrentMech().trim, 22, 9, 0.2);
        spawnPopup(player.x, 2.1, player.z, sk.name, sk.accent, 1.15);
        renderShop();
        updateHUD();
    }

    function upgradeMech(index) {
        const m = MECHS[index];
        if (!m || state !== 'shop' || !unlockedMechs.has(m.id) || isGodMode()) return;
        const lv = getMechLevel(m.id);
        if (lv >= 5) return;
        const cost = mechUpgradeCost(m);
        if (gold < cost) return;
        gold -= cost;
        mechLevels[m.id] = lv + 1;
        localStorage.setItem('omega_mech_levels', JSON.stringify(mechLevels));
        if (selectedMechId === m.id) applyMechToPlayer(player, m, false);
        syncCloudNow();
        audio.upgrade();
        spawnShockRing(player.x, player.z, m.trim, 7.2, 20, 0.42);
        spawnBurst(player.x, player.y + 0.6, player.z, [1.0, 0.85, 0.2], 28, 11, 0.24);
        spawnPopup(player.x, 2.2, player.z, `${m.name} LV.${lv + 1}!`, '#ffd83d', 1.25);
        renderShop();
        updateHUD();
    }

    function buyOrEquipMech(index) {
        const m = MECHS[index];
        if (!m || state !== 'shop') return;
        const owned = unlockedMechs.has(m.id);
        if (!owned) {
            if (isGodMode() || gold < m.cost) return;
            gold -= m.cost;
            unlockedMechs.add(m.id);
            localStorage.setItem('omega_unlocked_mechs', JSON.stringify([...unlockedMechs]));
        }
        selectedMechId = m.id;
        if (!isGodMode()) {
            localStorage.setItem('omega_selected_mech', m.id);
            syncCloudNow();
        }
        applyMechToPlayer(player, m, false);
        audio.upgrade();
        spawnShockRing(player.x, player.z, m.trim, 6.2, 18, 0.38);
        spawnBurst(player.x, player.y + 0.6, player.z, m.trim, 26, 10, 0.22);
        spawnPopup(player.x, 2.2, player.z, `${m.name}`, m.accent, 1.2);
        renderShop();
        updateHUD();
    }

    function openShop() {
        if (state !== 'playing' && state !== 'upgrade' && state !== 'paused') return;
        shopReturnState = state === 'paused' ? 'playing' : state;
        state = 'shop';
        document.body.classList.remove('playing-cursor');
        dom.reticle.classList.add('hidden');
        dom.pauseOverlay.classList.add('hidden');
        dom.upgradeOverlay.classList.add('hidden');
        mouseDown = false;
        renderShop();
        dom.shopOverlay.classList.remove('hidden');
    }

    function closeShop() {
        if (state !== 'shop') return;
        dom.shopOverlay.classList.add('hidden');
        if (shopReturnState === 'upgrade') {
            state = 'upgrade';
            dom.upgradeOverlay.classList.remove('hidden');
        } else {
            upgradeLockTimer = 0;
            dashBuffer = 0;
            state = 'playing';
            document.body.classList.add('playing-cursor');
            dom.reticle.classList.remove('hidden');
        }
        updateHUD();
    }

    function buyShopItem(index) {
        const it = SHOP_ITEMS[index];
        if (!it || state !== 'shop') return;
        const lv = shopLevels[it.id] || 0;
        if (!it.repeatable && lv >= it.maxLv) return;
        if (it.check && !it.check(player)) return;
        const cost = shopCost(it);
        if (gold < cost) return;

        gold -= cost;
        if (!it.repeatable) shopLevels[it.id] = lv + 1;
        it.apply(player);
        audio.upgrade();
        spawnBurst(player.x, player.y + 0.6, player.z, [1.0, 0.86, 0.2], 18, 8.5, 0.2);
        spawnPopup(player.x, 2.0, player.z, it.title, it.color, 1.15);
        renderShop();
        updateHUD();
    }

    // Seed ambient floating motes
    for (let i = 0; i < 42; i++) {
        ambientMotes.push({
            x: (Math.random() - 0.5) * 40,
            y: Math.random() * 10,
            z: (Math.random() - 0.5) * 40,
            speed: 0.35 + Math.random() * 0.7,
            phase: Math.random() * Math.PI * 2,
            col: Math.random() > 0.3 ? [0.0, 0.85, 1.0] : [1.0, 0.75, 0.25]
        });
    }

    // Comfort, Sensitivity, Control Layout (Joystick / MCPE D-Pad), Custom Keybinds & Auto-Move
    const DEFAULT_BINDS = {
        up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD',
        dash: 'Space', special: 'KeyQ', nova: 'KeyE',
        autofire: 'KeyF', automove: 'KeyG', shop: 'KeyB'
    };
    const BIND_LABELS = {
        up: 'MOVE UP', down: 'MOVE DOWN', left: 'MOVE LEFT', right: 'MOVE RIGHT',
        dash: 'DASH', special: 'SPECIAL', nova: 'NOVA',
        autofire: 'AUTO-FIRE', automove: 'AUTO-MOVE', shop: 'SHOP'
    };
    let binds = { ...DEFAULT_BINDS };
    try {
        const sb = JSON.parse(localStorage.getItem('omega_binds') || '{}');
        if (sb && typeof sb === 'object') Object.keys(DEFAULT_BINDS).forEach(k => { if (sb[k]) binds[k] = sb[k]; });
    } catch (_) {}
    let rebindingAction = null;

    let autoFire = localStorage.getItem('omega_v3_autofire') !== '0';
    let autoMove = localStorage.getItem('omega_automove') === '1';
    let shakeEnabled = localStorage.getItem('omega_shake') !== '0';
    let touchLayout = localStorage.getItem('omega_touch_layout') || 'joystick'; // 'joystick' | 'mcpe'
    let swapHands = localStorage.getItem('omega_swap_hands') === '1';
    let moveSens = Math.max(0.5, Math.min(2.0, Number(localStorage.getItem('omega_move_sens') || 1.0)));
    let aimSens = Math.max(0.5, Math.min(2.2, Number(localStorage.getItem('omega_aim_sens') || 1.0)));
    let ctrlScale = Math.max(0.75, Math.min(1.35, Number(localStorage.getItem('omega_ctrl_scale') || 1.0)));
    const dpadState = { up: false, down: false, left: false, right: false };
    let dashBuffer = 0;
    let upgradeLockTimer = 0;

    function formatKey(code) {
        return String(code || '').replace(/^Key/, '').replace(/^Digit/, '').replace(/^Arrow/, 'ARR-').toUpperCase();
    }

    function renderBindGrid() {
        dom.bindGrid.innerHTML = '';
        Object.keys(DEFAULT_BINDS).forEach(action => {
            const btn = document.createElement('button');
            btn.className = 'bind-btn' + (rebindingAction === action ? ' listening' : '');
            btn.innerHTML = `<span>${BIND_LABELS[action]}</span><kbd>${rebindingAction === action ? 'PRESS KEY...' : formatKey(binds[action])}</kbd>`;
            btn.addEventListener('click', () => {
                rebindingAction = (rebindingAction === action) ? null : action;
                renderBindGrid();
            });
            dom.bindGrid.appendChild(btn);
        });
    }

    function syncComfortUI() {
        const afText = autoFire ? 'AUTO-FIRE ON [F]' : 'AUTO-FIRE OFF [F]';
        const amText = autoMove ? 'AUTO-MOVE ON [G]' : 'AUTO-MOVE OFF [G]';
        const shText = shakeEnabled ? 'SCREEN SHAKE ON' : 'SCREEN SHAKE OFF';
        dom.autofireBtn.textContent = afText;
        dom.autofireBtn.classList.toggle('on', autoFire);
        dom.pauseAutofireBtn.textContent = afText;
        dom.pauseAutofireBtn.classList.toggle('on', autoFire);
        dom.ctrlAutofireBtn.textContent = afText;
        dom.ctrlAutofireBtn.classList.toggle('on', autoFire);

        dom.automoveBtn.textContent = amText;
        dom.automoveBtn.classList.toggle('on', autoMove);
        dom.automoveBtn.classList.toggle('automove', autoMove);
        dom.pauseAutomoveBtn.textContent = amText;
        dom.pauseAutomoveBtn.classList.toggle('on', autoMove);
        dom.pauseAutomoveBtn.classList.toggle('automove', autoMove);
        dom.ctrlAutomoveBtn.textContent = amText;
        dom.ctrlAutomoveBtn.classList.toggle('on', autoMove);
        dom.ctrlAutomoveBtn.classList.toggle('automove', autoMove);

        dom.pauseShakeBtn.textContent = shText;
        dom.pauseShakeBtn.classList.toggle('on', shakeEnabled);

        document.body.classList.toggle('layout-mcpe', touchLayout === 'mcpe');
        document.body.classList.toggle('swap-hands', swapHands);
        document.documentElement.style.setProperty('--ctrl-scale', String(ctrlScale));

        dom.layoutJoyBtn.classList.toggle('active', touchLayout === 'joystick');
        dom.layoutMcpeBtn.classList.toggle('active', touchLayout === 'mcpe');
        dom.swapHandsBtn.classList.toggle('active', swapHands);
        dom.slMoveSens.value = String(moveSens);
        dom.slAimSens.value = String(aimSens);
        dom.slCtrlScale.value = String(ctrlScale);
        dom.valMoveSens.textContent = `${moveSens.toFixed(2)}×`;
        dom.valAimSens.textContent = `${aimSens.toFixed(2)}×`;
        dom.valCtrlScale.textContent = `${Math.round(ctrlScale * 100)}%`;
        renderBindGrid();
    }
    syncComfortUI();

    function toggleAutoFire() {
        autoFire = !autoFire;
        localStorage.setItem('omega_v3_autofire', autoFire ? '1' : '0');
        syncComfortUI();
    }
    function toggleAutoMove() {
        autoMove = !autoMove;
        localStorage.setItem('omega_automove', autoMove ? '1' : '0');
        syncComfortUI();
    }
    function toggleShake() {
        shakeEnabled = !shakeEnabled;
        localStorage.setItem('omega_shake', shakeEnabled ? '1' : '0');
        if (!shakeEnabled) shakeAmt = 0;
        syncComfortUI();
    }

    function rayEnemyDist(ox, oz, dx, dz, maxDist) {
        let best = maxDist;
        let hitEnemy = null;
        for (const e of enemies) {
            if (e.hp <= 0) continue;
            const fx = ox - e.x, fz = oz - e.z;
            const b = 2 * (fx * dx + fz * dz);
            const r = e.r + 0.15;
            const c = fx * fx + fz * fz - r * r;
            const disc = b * b - 4 * c;
            if (disc >= 0) {
                const t = (-b - Math.sqrt(disc)) * 0.5;
                if (t > 0.1 && t < best) {
                    best = t;
                    hitEnemy = e;
                }
            }
        }
        return { dist: best, enemy: hitEnemy };
    }

    // Input state (desktop + multi-touch virtual twin-stick)
    const keys = {};
    let mouseX = window.innerWidth / 2;
    let mouseY = window.innerHeight / 2;
    let mouseDown = false;
    let mouseAimActive = false;
    let aimWorld = { x: 0, z: -5 };

    let isTouchDevice = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) ||
                        (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    const touchMoveVec = { x: 0, z: 0 };
    let moveTouchId = null;
    let aimTouchId = null;
    let moveOrigin = { x: 0, y: 0 };
    let aimOrigin = { x: 0, y: 0 };

    function enableTouchUI() {
        if (document.body.classList.contains('touch-mode')) return;
        isTouchDevice = true;
        document.body.classList.add('touch-mode');
        dom.reticle.classList.add('hidden');
    }
    if (isTouchDevice) document.body.classList.add('touch-mode');

    function updateJoystick(zoneEl, knobEl, touch, origin, maxR) {
        const dx = touch.clientX - origin.x;
        const dy = touch.clientY - origin.y;
        const dist = Math.hypot(dx, dy);
        const clamped = Math.min(maxR, dist);
        const nx = dist > 0.001 ? dx / dist : 0;
        const ny = dist > 0.001 ? dy / dist : 0;
        knobEl.style.transform = `translate(${nx * clamped}px, ${ny * clamped}px)`;
        // Optimized deadzone + sensitivity scaling!
        const sensFactor = (zoneEl === dom.touchAim) ? aimSens : moveSens;
        const rawNorm = dist < 5 ? 0 : (clamped / (maxR * 0.65)) * sensFactor;
        const norm = Math.min(1, rawNorm);
        return { x: nx * norm, y: ny * norm, dist };
    }

    function bindTouchControls() {
        const maxR = 46;
        const resetZonePos = (el) => {
            el.classList.remove('active');
            applyHudLayout();
        };

        // Full left-half floating Move joystick — thumb never misses!
        dom.touchMovePad.addEventListener('touchstart', e => {
            if (state !== 'playing' || editingHud) return;
            e.preventDefault();
            audio.init();
            enableTouchUI();
            if (moveTouchId !== null) return;
            const t = e.changedTouches[0];
            moveTouchId = t.identifier;
            moveOrigin = { x: t.clientX, y: t.clientY };
            dom.touchMove.style.left = `${t.clientX}px`;
            dom.touchMove.style.top = `${t.clientY}px`;
            dom.touchMove.classList.add('active');
            dom.touchMoveKnob.style.transform = 'translate(0px, 0px)';
            touchMoveVec.x = 0; touchMoveVec.z = 0;
        }, { passive: false });

        dom.touchMovePad.addEventListener('touchmove', e => {
            if (state !== 'playing') return;
            e.preventDefault();
            for (const t of e.changedTouches) {
                if (t.identifier === moveTouchId) {
                    const res = updateJoystick(dom.touchMove, dom.touchMoveKnob, t, moveOrigin, maxR);
                    touchMoveVec.x = res.x; touchMoveVec.z = res.y;
                }
            }
        }, { passive: false });

        const endMove = e => {
            for (const t of e.changedTouches) {
                if (t.identifier === moveTouchId) {
                    moveTouchId = null;
                    touchMoveVec.x = 0; touchMoveVec.z = 0;
                    dom.touchMoveKnob.style.transform = 'translate(0px, 0px)';
                    resetZonePos(dom.touchMove, true);
                }
            }
        };
        dom.touchMovePad.addEventListener('touchend', endMove);
        dom.touchMovePad.addEventListener('touchcancel', endMove);

        // Full right-half floating 360° Aim joystick — stays locked where you last aimed!
        dom.touchAimPad.addEventListener('touchstart', e => {
            if (state !== 'playing' || editingHud) return;
            e.preventDefault();
            audio.init();
            enableTouchUI();
            if (aimTouchId !== null) return;
            const t = e.changedTouches[0];
            aimTouchId = t.identifier;
            aimOrigin = { x: t.clientX, y: t.clientY };
            dom.touchAim.style.left = `${t.clientX}px`;
            dom.touchAim.style.top = `${t.clientY}px`;
            dom.touchAim.classList.add('active');
            dom.touchAimKnob.style.transform = 'translate(0px, 0px)';
            mouseAimActive = false;
        }, { passive: false });

        dom.touchAimPad.addEventListener('touchmove', e => {
            if (state !== 'playing') return;
            e.preventDefault();
            for (const t of e.changedTouches) {
                if (t.identifier === aimTouchId) {
                    const res = updateJoystick(dom.touchAim, dom.touchAimKnob, t, aimOrigin, maxR);
                    if (res.dist > 6) player.yaw = Math.atan2(res.x, res.y);
                    mouseAimActive = false;
                }
            }
        }, { passive: false });

        const endAim = e => {
            for (const t of e.changedTouches) {
                if (t.identifier === aimTouchId) {
                    aimTouchId = null;
                    dom.touchAimKnob.style.transform = 'translate(0px, 0px)';
                    resetZonePos(dom.touchAim, false);
                }
            }
        };
        dom.touchAimPad.addEventListener('touchend', endAim);
        dom.touchAimPad.addEventListener('touchcancel', endAim);

        dom.touchDash.addEventListener('touchstart', e => { if (editingHud) return; e.preventDefault(); e.stopPropagation(); audio.init(); triggerDash(); }, { passive: false });
        dom.touchSpec.addEventListener('touchstart', e => { if (editingHud) return; e.preventDefault(); e.stopPropagation(); audio.init(); triggerSpecial(); }, { passive: false });
        dom.touchNova.addEventListener('touchstart', e => { if (editingHud) return; e.preventDefault(); e.stopPropagation(); audio.init(); triggerNova(); }, { passive: false });

        // Bind Minecraft PE Style D-Pad (multi-touch press & slide friendly!)
        dom.dpadBtns.forEach(btn => {
            const dir = btn.dataset.dir;
            btn.addEventListener('touchstart', e => {
                if (editingHud) return;
                e.preventDefault(); e.stopPropagation(); audio.init(); enableTouchUI();
                if (dir === 'dash') { triggerDash(); btn.classList.add('pressed'); return; }
                dpadState[dir] = true;
                btn.classList.add('pressed');
            }, { passive: false });
            const endD = () => {
                if (dir !== 'dash') dpadState[dir] = false;
                btn.classList.remove('pressed');
            };
            btn.addEventListener('touchend', endD);
            btn.addEventListener('touchcancel', endD);
        });

        window.addEventListener('touchstart', () => enableTouchUI(), { once: true, passive: true });
    }
    bindTouchControls();

    function createDefaultPlayer() {
        const d = DIFFICULTIES[difficulty] || DIFFICULTIES.standard;
        const m = getCurrentMech();
        const lvBonus = getMechLevel(m.id) - 1;
        const hpVal = d.hp >= 100000 ? d.hp : Math.round(d.hp * m.hpMult) + lvBonus * 20;
        const shVal = d.shield >= 10000 ? d.shield : Math.round(d.shield * m.shdMult) + lvBonus * 12;
        return {
            x: 0, z: 6.5, vx: 0, vz: 0,
            yaw: Math.PI, // Fixed straight UP (-Z)
            walkPhase: 0,
            moveSpeed: m.speed + lvBonus * 0.4,
            hp: hpVal, maxHp: hpVal,
            shield: shVal, maxShield: shVal,
            shieldDelay: 0, shieldRegen: 14 + lvBonus * 2,
            overdrive: 35, odGain: m.odGain + lvBonus * 0.06, novaPower: 1.0,
            fireRate: Math.max(0.04, m.fireRate * Math.pow(0.92, lvBonus)), fireTimer: 0, barrelToggle: 1,
            recoilL: 0, recoilR: 0, muzzleFlash: 0, muzzleX: 0, muzzleZ: 0,
            damage: m.dmg + lvBonus * 4,
            multishot: Math.min(5, m.multi + (lvBonus >= 4 ? 1 : 0)),
            pierce: m.pierce + (lvBonus >= 4 && m.id === 'seraphim' ? 1 : 0),
            chainArc: 0, cryoLevel: 0,
            dashTimer: 0, dashCd: 0, dashMaxCd: Math.max(0.32, m.dashCd * Math.pow(0.93, lvBonus)), dashDirX: 0, dashDirZ: -1,
            specialCd: 0, specialMaxCd: Math.max(2.6, m.specialBaseCd - lvBonus * 0.48),
            afterimageTimer: 0,
            invulnTimer: 0, shieldFlash: 0,
            hitFlash: 0,
        };
    }

    // -------- Helpers --------
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const lerp = (a, b, t) => a + (b - a) * t;
    const dist2 = (x1, z1, x2, z2) => Math.hypot(x2 - x1, z2 - z1);

    function formatNum(n) {
        if (n >= 100000) return Math.round(n).toLocaleString('en-US');
        return String(Math.round(n));
    }

    function resolvePillars(x, z, r) {
        for (const p of PILLARS) {
            const dx = x - p.x;
            const dz = z - p.z;
            const minD = p.r + r;
            const d = Math.hypot(dx, dz);
            if (d < minD) {
                if (d > 0.0001) {
                    x = p.x + (dx / d) * minD;
                    z = p.z + (dz / d) * minD;
                } else {
                    x = p.x + minD;
                }
            }
        }
        return { x, z };
    }

    function pointHitsPillar(x, z, r = 0.2) {
        for (const p of PILLARS) {
            if (Math.hypot(x - p.x, z - p.z) < p.r + r) return true;
        }
        return false;
    }

    function rayPillarDist(ox, oz, dx, dz, maxDist) {
        let best = maxDist;
        for (const p of PILLARS) {
            const fx = ox - p.x, fz = oz - p.z;
            const b = 2 * (fx * dx + fz * dz);
            const c = fx * fx + fz * fz - (p.r + 0.05) * (p.r + 0.05);
            const disc = b * b - 4 * c;
            if (disc >= 0) {
                const t = (-b - Math.sqrt(disc)) * 0.5;
                if (t > 0.05 && t < best) best = t;
            }
        }
        // Arena walls
        if (dx > 0.0001) best = Math.min(best, (ARENA_R - ox) / dx);
        if (dx < -0.0001) best = Math.min(best, (-ARENA_R - ox) / dx);
        if (dz > 0.0001) best = Math.min(best, (ARENA_R - oz) / dz);
        if (dz < -0.0001) best = Math.min(best, (-ARENA_R - oz) / dz);
        return Math.max(0.2, best);
    }

    function showBanner(text, sub = '', duration = 2.0) {
        dom.bannerText.textContent = text;
        dom.bannerSub.textContent = sub;
        dom.banner.classList.add('show');
        bannerTimer = duration;
    }

    function spawnPopup(x, y, z, text, color = '#4ff3ff', scale = 1.0) {
        const el = document.createElement('div');
        el.className = 'dmg-pop';
        el.textContent = text;
        el.style.color = color;
        el.style.fontSize = `${Math.round(14 * scale)}px`;
        dom.worldOverlay.appendChild(el);
        popups.push({ el, x: x + (Math.random() - 0.5) * 0.6, y, z: z + (Math.random() - 0.5) * 0.4, life: 0.65, maxLife: 0.65, vy: 2.3 + Math.random() * 0.8 });
    }

    function spawnBurst(x, y, z, color, count = 14, speed = 8, size = 0.22, glow = true) {
        for (let i = 0; i < count; i++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = speed * (0.35 + Math.random() * 0.85);
            particles.push({
                x, y, z,
                vx: Math.cos(ang) * spd,
                vy: (0.4 + Math.random() * 1.1) * speed * 0.72,
                vz: Math.sin(ang) * spd,
                rx: Math.random() * 6, ry: Math.random() * 6,
                rvx: (Math.random() - 0.5) * 14, rvy: (Math.random() - 0.5) * 14,
                size: size * (0.6 + Math.random() * 0.85),
                color,
                glow,
                life: 0.3 + Math.random() * 0.32,
                maxLife: 0.62
            });
        }
    }

    function spawnShockRing(x, z, color, maxR = 4.5, speed = 18, thickness = 0.35) {
        telegraphs.push({
            kind: 'ringfx', x, z, r: 0.3, maxR, speed, color, life: maxR / speed, maxLife: maxR / speed, thickness
        });
    }

    function spawnScorch() {
        // Intentionally empty — keeps arena floor clean after enemies are defeated
    }

    function spawnBeam(x1, y1, z1, x2, y2, z2, color, life = 0.12, thickness = 0.12) {
        beams.push({ x1, y1, z1, x2, y2, z2, color, life, maxLife: life, thickness });
    }

    function isGodMode() {
        return difficulty === 'titan';
    }

    function addComboKill(pts, x, y, z) {
        if (isGodMode()) {
            spawnPopup(x, y + 1.2, z, 'PRACTICE', '#8fcfff', 0.95);
            return;
        }
        kills++;
        totalKills++;
        localStorage.setItem('omega_total_kills', String(totalKills));
        dailyState.kills = (dailyState.kills || 0) + 1;
        saveDailyState();
        combo = Math.min(8, combo + 1);
        comboTimer = 3.6;
        if (combo > maxCombo) maxCombo = combo;
        const awarded = Math.round(pts * combo);
        score += awarded;
        if (score > bestScore) {
            bestScore = score;
            localStorage.setItem('omega_protocol_best', String(bestScore));
        }
        spawnPopup(x, y + 1.2, z, combo > 1 ? `+${awarded}  ×${combo}` : `+${awarded}`, '#ffd942', 1.15);
    }

    // -------- Enemy Spawning --------
    function clearEnemyDOM() {
        for (const e of enemies) {
            if (e.hpEl) e.hpEl.remove();
        }
        for (const p of popups) p.el.remove();
        popups = [];
    }

    function createMiniHpBar(kind) {
        if (kind === 'titan') return null; // Boss has top bar
        const el = document.createElement('div');
        el.className = 'enemy-hp';
        const inner = document.createElement('div');
        inner.className = 'enemy-hp-fill';
        el.appendChild(inner);
        dom.worldOverlay.appendChild(el);
        return el;
    }

    function spawnEnemy(kind = 'drone', x = null, z = null) {
        const d = DIFFICULTIES[difficulty] || DIFFICULTIES.standard;
        if (x === null || z === null) {
            const r = ARENA_R - 2.6;
            // Spread enemies across the entire large open map, safely away from player
            for (let tries = 0; tries < 25; tries++) {
                const cx = (Math.random() * 2 - 1) * r;
                const cz = (Math.random() * 2 - 1) * r;
                if (dist2(cx, cz, player.x, player.z) >= 12.5) {
                    x = cx; z = cz; break;
                }
            }
            if (x === null || z === null) {
                x = (player.x > 0 ? -1 : 1) * (r * 0.75);
                z = (player.z > 0 ? -1 : 1) * (r * 0.75);
            }
        }

        const wScale = 1 + (waveNum - 1) * 0.14;
        let hp = 40, spd = 5.5, r = 0.85, y = 0.85, shootCd = 1.6, pts = 100;

        if (kind === 'drone') {
            hp = Math.round(32 * wScale * d.enemyHpMult);
            spd = 6.12 + Math.min(2.8, (waveNum - 1) * 0.25); // 10% slower than Vanguard's 6.8 base speed
            r = 0.85; y = 0.9; pts = 100;
        } else if (kind === 'sniper') {
            hp = Math.round(50 * wScale * d.enemyHpMult);
            spd = 5.4 + Math.min(1.6, (waveNum - 1) * 0.16);
            r = 0.95; y = 1.0; shootCd = 2.3 + Math.random() * 0.8; pts = 250;
        } else if (kind === 'brute') {
            hp = Math.round(110 * wScale * d.enemyHpMult);
            spd = 5.0 + Math.min(1.6, (waveNum - 1) * 0.15);
            r = 1.25; y = 1.1; shootCd = 2.4 + Math.random() * 0.7; pts = 350;
        } else if (kind === 'mortar') {
            hp = Math.round(82 * wScale * d.enemyHpMult);
            spd = 4.4 + Math.min(1.2, (waveNum - 1) * 0.12);
            r = 1.15; y = 1.05; shootCd = 2.7 + Math.random() * 0.8; pts = 320;
        } else if (kind === 'titan') {
            x = 0; z = -ARENA_R + 4.5;
            hp = Math.round((680 + waveNum * 220) * d.enemyHpMult);
            spd = 4.6 + Math.min(1.4, (waveNum - 1) * 0.14);
            r = 2.5; y = 2.0; shootCd = 1.6; pts = 2000;
        }

        const enemy = {
            id: enemyIdCounter++,
            kind, x, y, z, yaw: 0,
            hp, maxHp: hp, spd, r, pts,
            shootCd,
            aimTimer: 0, aimDuration: 1.05, aimX: 0, aimZ: 0,
            flashTimer: 0, cryoTimer: 0,
            phase: 1, patternIdx: 0, spiralAngle: 0,
            spawnAnim: 0.45,
            bobPhase: Math.random() * Math.PI * 2,
            alerted: false,
            patrolAngle: Math.random() * Math.PI * 2,
            patrolTimer: 1.5 + Math.random() * 2.5,
            hpEl: createMiniHpBar(kind)
        };
        enemies.push(enemy);
        spawnShockRing(x, z, kind === 'titan' ? [1.0, 0.25, 0.1] : [1.0, 0.25, 0.4], kind === 'titan' ? 6.0 : 2.2, 10, 0.22);
    }

    function startWave(w) {
        waveNum = w;
        if (!isGodMode() && w > (dailyState.wave || 1)) {
            dailyState.wave = w;
            saveDailyState();
        }
        // Expand arena by +1 unit radius per wave (stops automatically at MAX_ARENA_R so it never gets too huge!)
        const targetR = Math.min(MAX_ARENA_R, BASE_ARENA_R + (w - 1) * 1.0);
        const expanded = targetR > ARENA_R + 0.05;
        const atCap = targetR >= MAX_ARENA_R && w > 1;
        rebuildArenaGeometry(targetR);

        const isBoss = (w % 3 === 0);
        if (isBoss) {
            audio.setIntensity(2);
            audio.bossAlert();
            showBanner(`OMEGA TITAN — WAVE ${w}`, expanded ? `ARENA ${Math.round(ARENA_R * 2)}×${Math.round(ARENA_R * 2)} • TITAN DETECTED` : 'MAX SECTOR • TITAN DETECTED', 2.8);
            spawnEnemy('titan');
            for (let i = 0; i < 3 + w; i++) spawnEnemy(i % 4 === 0 ? 'sniper' : 'drone');
            ghostBossRatio = 1;
        } else {
            audio.setIntensity(1);
            const sub = expanded ? `SECTOR EXPANDED (${Math.round(ARENA_R * 2)}×${Math.round(ARENA_R * 2)})`
                      : atCap ? `MAX SECTOR (${Math.round(ARENA_R * 2)}×${Math.round(ARENA_R * 2)}) • CLEAR ALL HOSTILES`
                      : 'HUNT & CLEAR ALL HOSTILES';
            showBanner(`WAVE ${w}`, sub, 2.0);
            const total = 6 + w * 3;
            for (let i = 0; i < total; i++) {
                let kind = 'drone';
                if (w >= 4 && i % 5 === 0) kind = 'mortar';
                else if (w >= 2 && i % 4 === 1) kind = 'brute';
                else if (w >= 2 && i % 3 === 0) kind = 'sniper';
                spawnEnemy(kind);
            }
        }
        if (expanded) {
            spawnShockRing(player.x, player.z, [0.1, 0.9, 1.0], 14, 24, 0.35);
        }
    }

    function resetGame() {
        rebuildArenaGeometry(BASE_ARENA_R);
        clearEnemyDOM();
        bullets = [];
        enemies = [];
        particles = [];
        beams = [];
        afterimages = [];
        pickups = [];
        telegraphs = [];
        mortars = [];
        playerMortars = [];
        blastWaves = [];
        scorches = [];
        nova = { active: false, x: 0, z: 0, radius: 0, maxRadius: 42, hitSet: new Set() };

        player = createDefaultPlayer();
        ghostHpRatio = 1;
        ghostBossRatio = 1;
        score = 0;
        gold = 0;
        goldFlash = 0;
        shopLevels = {};
        kills = 0;
        revivesUsedThisRun = 0;
        combo = 1;
        comboTimer = 0;
        maxCombo = 1;
        hitstopTimer = 0;
        slowmoTimer = 0;
        shakeAmt = 0;
        waveNum = 1;
        engine.damageFlash = 0;
        engine.novaFlash = 0;
        engine.chromatic = 0;

        upgradeLockTimer = 0;
        dashBuffer = 0;
        mouseAimActive = false;
        state = 'playing';
        document.body.classList.add('playing-cursor');
        dom.titleScreen.classList.add('hidden');
        dom.pauseOverlay.classList.add('hidden');
        dom.upgradeOverlay.classList.add('hidden');
        dom.shopOverlay.classList.add('hidden');
        dom.gameoverOverlay.classList.add('hidden');
        dom.hud.classList.remove('hidden');
        dom.reticle.classList.remove('hidden');

        audio.init();
        startWave(1);
        updateHUD();
    }

    function openUpgradeScreen() {
        if (!isGodMode() && waveNum > bestWave) {
            bestWave = waveNum;
            localStorage.setItem('omega_best_wave', String(bestWave));
        }
        if (!isGodMode()) syncCloudNow(true);
        state = 'upgrade';
        upgradeLockTimer = 0.35;
        document.body.classList.remove('playing-cursor');
        dom.reticle.classList.add('hidden');
        mouseDown = false;
        audio.waveClear();
        dom.upgradeWaveTitle.textContent = `WAVE ${waveNum} CLEARED`;

        // Pick 3 random distinct upgrades
        const pool = [...UPGRADES];
        upgradeChoices = [];
        for (let i = 0; i < 3; i++) {
            const idx = Math.floor(Math.random() * pool.length);
            upgradeChoices.push(pool.splice(idx, 1)[0]);
        }

        dom.upgradeCards.innerHTML = '';
        upgradeChoices.forEach((u, i) => {
            const card = document.createElement('button');
            card.className = 'upgrade-card';
            card.style.setProperty('--accent', u.color);
            card.innerHTML = `
                <div class="upg-key">[${i + 1}]</div>
                <div class="upg-tag">${u.tag}</div>
                <div class="upg-title">${u.title}</div>
                <div class="upg-desc">${u.desc}</div>
                <div class="upg-stat">${u.stat}</div>
            `;
            card.addEventListener('click', () => chooseUpgrade(i));
            dom.upgradeCards.appendChild(card);
        });

        dom.upgradeOverlay.classList.remove('hidden');
    }

    function chooseUpgrade(index) {
        if (state !== 'upgrade' || upgradeLockTimer > 0 || !upgradeChoices[index]) return;
        const u = upgradeChoices[index];
        u.apply(player);
        audio.upgrade();
        dom.upgradeOverlay.classList.add('hidden');
        upgradeLockTimer = 0;
        dashBuffer = 0;
        state = 'playing';
        document.body.classList.add('playing-cursor');
        dom.reticle.classList.remove('hidden');
        spawnBurst(player.x, player.y + 0.6, player.z, [0.15, 0.95, 1.0], 22, 10, 0.22);
        spawnShockRing(player.x, player.z, [0.15, 0.95, 1.0], 6.5, 18, 0.35);
        spawnPopup(player.x, 2.0, player.z, u.title, u.color, 1.25);
        startWave(waveNum + 1);
    }

    function triggerGameOver() {
        if (state === 'gameover') return;
        state = 'gameover';
        document.body.classList.remove('playing-cursor');
        dom.reticle.classList.add('hidden');
        mouseDown = false;
        audio.setIntensity(0);
        audio.explosion(2.5);
        shakeAmt = 1.4;
        engine.chromatic = 1.0;
        engine.damageFlash = 0.85;
        spawnBurst(player.x, player.y + 0.6, player.z, [1.0, 0.42, 0.12], 55, 16, 0.28);
        spawnShockRing(player.x, player.z, [1.0, 0.35, 0.1], 14, 24, 0.6);
        spawnScorch(player.x, player.z, 3.2);

        dom.goScore.textContent = formatNum(score);
        dom.goBest.textContent = formatNum(bestScore);
        dom.goWave.textContent = String(waveNum);
        dom.goKills.textContent = String(kills);
        dom.goCombo.textContent = `×${maxCombo}`;
        dom.goBadge.classList.toggle('hidden', isGodMode() || score < bestScore || score === 0);
        refreshReviveUI();
        if (!isGodMode()) {
            if (waveNum > bestWave) {
                bestWave = waveNum;
                localStorage.setItem('omega_best_wave', String(bestWave));
            }
            if (cloud.isLoggedIn()) {
                dom.goCloudStatus.textContent = 'SYNCING TO GLOBAL RANK...';
                syncCloudNow(false).then(ok => {
                    dom.goCloudStatus.textContent = ok ? 'CLOUD SAVE & GLOBAL RANK UPDATED' : 'OFFLINE — SAVED LOCALLY';
                });
            } else {
                dom.goCloudStatus.textContent = 'SIGN IN TO SAVE PROGRESS & JOIN GLOBAL RANK';
            }
        } else {
            dom.goCloudStatus.textContent = 'TITAN MODE — NO REWARDS OR RANK SUBMITTED';
        }
        dom.gameoverOverlay.classList.remove('hidden');
    }

    function damagePlayer(rawDmg) {
        if (player.invulnTimer > 0 || state !== 'playing') return;
        const d = DIFFICULTIES[difficulty] || DIFFICULTIES.standard;
        let dmg = Math.round(rawDmg * d.enemyDmgMult);
        player.shieldDelay = 4.0;
        player.invulnTimer = 0.32;
        shakeAmt = Math.max(shakeAmt, 0.52);
        engine.chromatic = Math.max(engine.chromatic, 0.45);

        if (player.shield > 0) {
            const absorbed = Math.min(player.shield, dmg);
            player.shield -= absorbed;
            dmg -= absorbed;
            player.shieldFlash = 0.35;
            audio.playerHit(dmg === 0);
            spawnBurst(player.x, player.y + 0.4, player.z, [0.2, 0.85, 1.0], 10, 7, 0.16);
        } else {
            audio.playerHit(false);
        }

        if (dmg > 0) {
            player.hp = Math.max(0, player.hp - dmg);
            player.hitFlash = 0.22;
            engine.damageFlash = Math.min(1, engine.damageFlash + 0.72);
            spawnBurst(player.x, player.y + 0.5, player.z, [1.0, 0.2, 0.28], 14, 8.5, 0.2);
            spawnPopup(player.x, 1.9, player.z, `-${dmg}`, '#ff4d63', 1.1);
            if (player.hp <= 0) {
                triggerGameOver();
            }
        }
    }

    function triggerDash() {
        if (state !== 'playing') return;
        if (player.dashCd > 0) {
            dashBuffer = 0.16; // Queue dash so it fires the instant cooldown finishes
            return;
        }
        dashBuffer = 0;
        const ix = ((keys[binds.right] || keys['ArrowRight'] || dpadState.right) ? 1 : 0) - ((keys[binds.left] || keys['ArrowLeft'] || dpadState.left) ? 1 : 0) + touchMoveVec.x;
        const iz = ((keys[binds.down] || keys['ArrowDown'] || dpadState.down) ? 1 : 0) - ((keys[binds.up] || keys['ArrowUp'] || dpadState.up) ? 1 : 0) + touchMoveVec.z;
        if (ix !== 0 || iz !== 0) {
            const l = Math.hypot(ix, iz);
            player.dashDirX = ix / l;
            player.dashDirZ = iz / l;
        } else {
            player.dashDirX = Math.sin(player.yaw);
            player.dashDirZ = Math.cos(player.yaw);
        }
        player.dashTimer = 0.17;
        player.dashCd = player.dashMaxCd;
        player.invulnTimer = Math.max(player.invulnTimer, 0.28);
        audio.dash();
        spawnBurst(player.x, player.y + 0.2, player.z, [0.1, 0.95, 1.0], 14, 7.5, 0.18);
        spawnShockRing(player.x, player.z, [0.0, 0.95, 1.0], 3.0, 18, 0.22);
    }

    function triggerSpecial() {
        if (state !== 'playing' || player.specialCd > 0) return;
        const m = getCurrentMech();
        const lv = getMechLevel(m.id);
        player.specialCd = player.specialMaxCd;
        const fx = Math.sin(player.yaw), fz = Math.cos(player.yaw);
        audio.special(m.id);
        shakeAmt = Math.max(shakeAmt, 0.72);
        engine.chromatic = Math.max(engine.chromatic, 0.48);
        spawnPopup(player.x, 2.2, player.z, `${m.specialName}!`, m.accent, 1.2);

        if (m.id === 'vanguard') {
            // Projected expanding forward shockwave blast wall!
            const dmg = 95 + (lv - 1) * 38;
            blastWaves.push({
                x: player.x + fx * 1.4, z: player.z + fz * 1.4,
                vx: fx * 26, vz: fz * 26, yaw: player.yaw,
                r: 2.6 + (lv - 1) * 0.45, dmg, life: 0.95, maxLife: 0.95,
                color: m.trim, hitIds: new Set()
            });
            spawnShockRing(player.x, player.z, m.trim, 4.5, 18, 0.3);
        } else if (m.id === 'spectre') {
            // Sweeping multi-needle piercing fan barrage!
            const count = 7 + lv * 2;
            const span = 58 * Math.PI / 180;
            const dmg = 26 + (lv - 1) * 10;
            for (let i = 0; i < count; i++) {
                const a = player.yaw - span * 0.5 + (i / (count - 1)) * span;
                bullets.push({
                    x: player.x + Math.sin(a) * 1.4, y: MECH_Y, z: player.z + Math.cos(a) * 1.4,
                    vx: Math.sin(a) * 44, vz: Math.cos(a) * 44, yaw: a,
                    dmg, isEnemy: false, life: 1.05, pierceLeft: 2 + Math.floor(lv / 2), hitIds: new Set(),
                    color: m.trim, size: 1.25
                });
            }
            spawnBurst(player.x, MECH_Y, player.z, m.trim, 20, 10, 0.18);
        } else if (m.id === 'bastion') {
            // Multiple explosive mortar blasts forward!
            const count = 3 + lv;
            const dmg = 90 + (lv - 1) * 30;
            for (let i = 0; i < count; i++) {
                const spread = (i - (count - 1) * 0.5) * 2.4;
                const dist = 7.5 + (i % 2) * 3.8 + Math.random() * 2.0;
                const rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);
                const tx = clamp(player.x + fx * dist + rx * spread, -ARENA_R + 2, ARENA_R - 2);
                const tz = clamp(player.z + fz * dist + rz * spread, -ARENA_R + 2, ARENA_R - 2);
                playerMortars.push({
                    sx: player.x, sz: player.z, tx, tz, x: player.x, y: 1.5, z: player.z,
                    t: 0, duration: 0.55 + i * 0.08, r: 3.6 + (lv - 1) * 0.35, dmg
                });
            }
        } else {
            // OM-X SERAPHIM: Colossal Orbital Piercing Beam + Radial Star Burst!
            const beamLen = 38;
            const bx2 = player.x + fx * beamLen, bz2 = player.z + fz * beamLen;
            spawnBeam(player.x + fx * 1.2, MECH_Y, player.z + fz * 1.2, bx2, MECH_Y, bz2, m.trim, 0.36, 1.35 + lv * 0.15);
            spawnBeam(player.x + fx * 1.2, MECH_Y, player.z + fz * 1.2, bx2, MECH_Y, bz2, [1, 1, 1], 0.24, 0.55);
            const bDmg = 145 + (lv - 1) * 52;
            const beamHalfW = 1.9 + (lv - 1) * 0.28;
            for (const e of enemies) {
                if (e.hp <= 0) continue;
                const vx = e.x - player.x, vz = e.z - player.z;
                const proj = vx * fx + vz * fz;
                if (proj > 0 && proj < beamLen) {
                    const perp = Math.abs(vx * fz - vz * fx);
                    if (perp <= beamHalfW + e.r) {
                        damageEnemy(e, bDmg, player.x, player.z, false);
                        spawnBurst(e.x, e.y + 0.4, e.z, m.trim, 14, 10, 0.22);
                    }
                }
            }
            const stars = 6 + lv * 2;
            for (let k = 0; k < stars; k++) {
                const a = (k / stars) * Math.PI * 2;
                bullets.push({
                    x: player.x + Math.sin(a) * 1.5, y: MECH_Y, z: player.z + Math.cos(a) * 1.5,
                    vx: Math.sin(a) * 32, vz: Math.cos(a) * 32, yaw: a,
                    dmg: 38 + (lv - 1) * 12, isEnemy: false, life: 1.0, pierceLeft: 2, hitIds: new Set(),
                    color: m.trim, size: 1.4
                });
            }
            spawnShockRing(player.x, player.z, m.trim, 9.0, 22, 0.45);
        }
    }

    function triggerNova() {
        if (state !== 'playing' || player.overdrive < 100 || nova.active) return;
        player.overdrive = 0;
        nova.active = true;
        nova.x = player.x;
        nova.z = player.z;
        nova.radius = 0.8;
        nova.maxRadius = 40 * (player.novaPower > 1.2 ? 1.2 : 1.0);
        nova.hitSet.clear();
        slowmoTimer = 0.42;
        shakeAmt = 1.25;
        engine.novaFlash = 1.0;
        engine.chromatic = 0.95;
        audio.nova();
        spawnBurst(player.x, 1.0, player.z, [0.1, 0.95, 1.0], 40, 15, 0.26);
        spawnScorch(player.x, player.z, 3.8);
    }

    function damageEnemy(e, dmg, sourceX, sourceZ, fromChain = false) {
        if (e.hp <= 0) return;
        // Taking damage immediately alerts the enemy so it fights back!
        if (!e.alerted) {
            e.alerted = true;
            spawnShockRing(e.x, e.z, [1.0, 0.32, 0.25], e.r + 1.8, 12, 0.2);
        }
        e.hp -= dmg;
        e.flashTimer = 0.085;
        if (player.cryoLevel > 0) e.cryoTimer = 1.2 + player.cryoLevel * 0.5;
        if (!fromChain) {
            audio.hit(combo);
            spawnPopup(e.x, e.y + 1.0, e.z, `${Math.round(dmg)}`, player.cryoLevel > 0 ? '#7ad7ff' : '#4ff3ff', e.kind === 'titan' ? 1.15 : 0.95);
        } else {
            spawnPopup(e.x, e.y + 0.9, e.z, `${Math.round(dmg)}`, '#c68cff', 0.9);
        }

        // Chain Arc lightning to nearby enemy
        if (!fromChain && player.chainArc > 0) {
            let remaining = player.chainArc;
            let lastX = e.x, lastZ = e.z;
            const visited = new Set([e.id]);
            while (remaining > 0) {
                let best = null, bestD = 7.5;
                for (const other of enemies) {
                    if (other.hp <= 0 || visited.has(other.id)) continue;
                    const d = dist2(lastX, lastZ, other.x, other.z);
                    if (d < bestD) { bestD = d; best = other; }
                }
                if (!best) break;
                visited.add(best.id);
                spawnBeam(lastX, e.y + 0.2, lastZ, best.x, best.y + 0.2, best.z, [0.72, 0.48, 1.0], 0.16, 0.13);
                damageEnemy(best, dmg * 0.55, lastX, lastZ, true);
                lastX = best.x; lastZ = best.z;
                remaining--;
            }
        }
    }

    function killEnemy(e) {
        const isTitan = e.kind === 'titan';
        addComboKill(e.pts, e.x, e.y, e.z);
        player.overdrive = Math.min(100, player.overdrive + (isTitan ? 50 : 12) * player.odGain);
        audio.explosion(isTitan ? 2.8 : e.kind === 'brute' ? 1.45 : 1.0);
        shakeAmt = Math.max(shakeAmt, isTitan ? 1.35 : e.kind === 'brute' ? 0.45 : 0.22);
        if (isTitan) {
            hitstopTimer = 0.085;
            slowmoTimer = 0.65;
            engine.chromatic = 0.9;
            spawnShockRing(e.x, e.z, [1.0, 0.55, 0.15], 16, 26, 0.65);
            spawnScorch(e.x, e.z, 3.8);
            spawnBurst(e.x, e.y + 0.8, e.z, [1.0, 0.45, 0.1], 56, 17, 0.34);
            spawnBurst(e.x, e.y + 0.5, e.z, [1.0, 0.9, 0.25], 28, 12, 0.26);
        } else {
            const col = e.kind === 'sniper' ? [0.9, 0.2, 1.0]
                      : e.kind === 'brute' ? [1.0, 0.52, 0.12]
                      : e.kind === 'mortar' ? [0.95, 0.82, 0.22]
                      : [1.0, 0.22, 0.36];
            spawnShockRing(e.x, e.z, col, e.kind === 'brute' ? 4.8 : 3.2, 14, 0.28);
            spawnScorch(e.x, e.z, e.kind === 'brute' ? 1.9 : 1.25);
            spawnBurst(e.x, e.y, e.z, col, e.kind === 'brute' ? 24 : 16, 9.5, 0.22);
        }

        // Drops: EXACTLY 1 scaled gold coin per regular enemy, 3 giant coins for Titan Boss!
        // Plus occasional random Health & Armor drops. (No gold coins dropped in God/Practice Mode!)
        if (isTitan) {
            if (!isGodMode()) {
                for (let c = 0; c < 3; c++) {
                    const a = (c / 3) * Math.PI * 2 + Math.random() * 0.3;
                    spawnPickup(clamp(e.x + Math.cos(a) * 1.4, -ARENA_R + 1, ARENA_R - 1), clamp(e.z + Math.sin(a) * 1.4, -ARENA_R + 1, ARENA_R - 1), 'coin', 100, 1.32);
                }
            }
            spawnPickup(e.x - 1.2, e.z + 0.8, 'heal');
            spawnPickup(e.x + 1.2, e.z + 0.8, 'armor');
        } else {
            if (!isGodMode()) {
                const coinVal = (e.kind === 'brute' || e.kind === 'mortar') ? 40 : (e.kind === 'sniper' ? 25 : 10);
                const coinScale = (e.kind === 'brute' || e.kind === 'mortar') ? 1.02 : (e.kind === 'sniper' ? 0.80 : 0.58);
                spawnPickup(e.x, e.z, 'coin', coinVal, coinScale);
            }

            const roll = Math.random();
            if (roll < 0.14) spawnPickup(clamp(e.x + 0.7, -ARENA_R + 1, ARENA_R - 1), e.z, 'heal');
            else if (roll < 0.25) spawnPickup(clamp(e.x - 0.7, -ARENA_R + 1, ARENA_R - 1), e.z, 'armor');
            else if (roll < 0.31) spawnPickup(e.x, clamp(e.z + 0.7, -ARENA_R + 1, ARENA_R - 1), 'od');
        }

        if (e.hpEl) e.hpEl.remove();
    }

    function spawnPickup(x, z, kind, value = 10, scale = 1.0) {
        pickups.push({ x, z, kind, value, scale, life: kind === 'coin' ? 18 : 14, phase: Math.random() * Math.PI * 2 });
    }

    function firePlayerWeapon() {
        player.fireTimer = player.fireRate;
        player.barrelToggle *= -1;
        const side = player.barrelToggle;
        if (side < 0) player.recoilL = 0.42;
        else player.recoilR = 0.42;

        const fx = Math.sin(player.yaw), fz = Math.cos(player.yaw);
        const rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);

        // Visual muzzle flash sits on the recoiling alternating barrel
        player.muzzleFlash = 0.055;
        player.muzzleX = player.x + rx * (0.78 * side) + fx * 1.45;
        player.muzzleZ = player.z + rz * (0.78 * side) + fz * 1.45;

        // Spawn projectile strictly along the center laser line so aim is 100% straight & true
        const spawnX = player.x + fx * 1.35;
        const spawnZ = player.z + fz * 1.35;

        const count = player.multishot;
        const spreadDeg = count === 1 ? 0 : 6.8;
        for (let i = 0; i < count; i++) {
            const offset = count === 1 ? 0 : (i - (count - 1) * 0.5) * (spreadDeg * Math.PI / 180);
            const a = player.yaw + offset;
            const bx = Math.sin(a), bz = Math.cos(a);
            const spd = 42;
            bullets.push({
                x: spawnX, y: MECH_Y, z: spawnZ,
                vx: bx * spd, vz: bz * spd,
                yaw: a,
                dmg: player.damage,
                isEnemy: false,
                life: 1.15,
                pierceLeft: player.pierce,
                hitIds: new Set(),
                color: player.cryoLevel > 0 ? [0.35, 0.85, 1.0] : [0.08, 0.98, 1.0],
                size: 1 + Math.min(0.45, (player.damage - 16) * 0.015)
            });
        }
        audio.shoot(player.damage - 16);
        shakeAmt = Math.max(shakeAmt, 0.04);
    }

    // -------- Input Handlers --------
    window.addEventListener('keydown', e => {
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
            if (e.code === 'Escape') {
                dom.accountOverlay.classList.add('hidden');
                dom.lbOverlay.classList.add('hidden');
            }
            return;
        }
        if (rebindingAction) {
            e.preventDefault();
            if (e.code === 'Escape') { rebindingAction = null; renderBindGrid(); return; }
            binds[rebindingAction] = e.code;
            localStorage.setItem('omega_binds', JSON.stringify(binds));
            rebindingAction = null;
            renderBindGrid();
            return;
        }
        if (e.code === 'Escape') {
            if (editingHud) { closeHudEditor(); return; }
            if (!dom.dailyOverlay.classList.contains('hidden')) { dom.dailyOverlay.classList.add('hidden'); return; }
            if (!dom.controlsOverlay.classList.contains('hidden')) { dom.controlsOverlay.classList.add('hidden'); return; }
            if (!dom.accountOverlay.classList.contains('hidden')) { dom.accountOverlay.classList.add('hidden'); return; }
            if (!dom.lbOverlay.classList.contains('hidden')) { dom.lbOverlay.classList.add('hidden'); return; }
        }
        keys[e.code] = true;
        if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
            e.preventDefault();
        }
        if (e.code === 'KeyM') {
            const m = audio.toggleMute();
            dom.muteBtn.textContent = m ? 'AUDIO OFF [M]' : 'AUDIO ON [M]';
        } else if (e.code === binds.autofire) {
            toggleAutoFire();
        } else if (e.code === binds.automove) {
            toggleAutoMove();
        } else if (e.code === binds.shop) {
            if (state === 'shop') closeShop();
            else if (state === 'playing' || state === 'upgrade' || state === 'paused') openShop();
        }
        if (e.code === binds.dash || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
            if (!e.repeat) triggerDash();
        } else if (e.code === binds.special) {
            triggerSpecial();
        } else if (e.code === binds.nova) {
            triggerNova();
        } else if (e.code === 'KeyP' || e.code === 'Escape') {
            if (state === 'shop') {
                closeShop();
            } else if (state === 'playing') {
                state = 'paused';
                document.body.classList.remove('playing-cursor');
                dom.reticle.classList.add('hidden');
                mouseDown = false;
                dom.pauseOverlay.classList.remove('hidden');
            } else if (state === 'paused') {
                upgradeLockTimer = 0;
                dashBuffer = 0;
                state = 'playing';
                document.body.classList.add('playing-cursor');
                dom.reticle.classList.remove('hidden');
                dom.pauseOverlay.classList.add('hidden');
            }
        } else if (state === 'shop') {
            const m = /^Digit([1-9])$/.exec(e.code);
            if (m) {
                const idx = Number(m[1]) - 1;
                if (shopTab === 'mechs') buyOrEquipMech(idx);
                else if (shopTab === 'skins') buyOrEquipSkin(idx);
                else buyShopItem(idx);
            }
        } else if (state === 'upgrade') {
            if (e.code === 'Digit1') chooseUpgrade(0);
            if (e.code === 'Digit2') chooseUpgrade(1);
            if (e.code === 'Digit3') chooseUpgrade(2);
        } else if (state === 'gameover' && e.code === 'KeyR') {
            resetGame();
        }
    });

    window.addEventListener('keyup', e => {
        keys[e.code] = false;
    });

    window.addEventListener('mousemove', e => {
        mouseX = e.clientX;
        mouseY = e.clientY;
        dom.reticle.style.transform = `translate(${mouseX}px, ${mouseY}px)`;
        if (state === 'playing') mouseAimActive = true;
    });

    window.addEventListener('mousedown', e => {
        if (e.target.closest('button') || e.target.closest('.upgrade-card')) return;
        audio.init();
        if (e.button === 0) mouseDown = true;
        if (e.button === 2) triggerNova();
    });

    window.addEventListener('mouseup', e => {
        if (e.button === 0) mouseDown = false;
    });

    window.addEventListener('contextmenu', e => e.preventDefault());
    window.addEventListener('resize', () => engine.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => engine.resize(), 120));
    window.addEventListener('blur', () => {
        for (const k in keys) keys[k] = false;
        mouseDown = false;
        touchMoveVec.x = 0; touchMoveVec.z = 0;
    });
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            for (const k in keys) keys[k] = false;
            mouseDown = false;
        }
    });

    // UI button bindings
    dom.diffBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            dom.diffBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            difficulty = btn.dataset.diff;
        });
    });
    dom.deployBtn.addEventListener('click', resetGame);
    dom.resumeBtn.addEventListener('click', () => {
        upgradeLockTimer = 0;
        dashBuffer = 0;
        state = 'playing';
        document.body.classList.add('playing-cursor');
        dom.reticle.classList.remove('hidden');
        dom.pauseOverlay.classList.add('hidden');
    });
    dom.restartBtnPause.addEventListener('click', resetGame);
    dom.rebootBtn.addEventListener('click', resetGame);
    dom.menuBtnGo.addEventListener('click', () => {
        clearEnemyDOM();
        enemies = [];
        bullets = [];
        state = 'title';
        document.body.classList.remove('playing-cursor');
        audio.setIntensity(0);
        dom.gameoverOverlay.classList.add('hidden');
        dom.hud.classList.add('hidden');
        dom.reticle.classList.add('hidden');
        dom.titleScreen.classList.remove('hidden');
    });
    dom.muteBtn.addEventListener('click', () => {
        audio.init();
        const m = audio.toggleMute();
        dom.muteBtn.textContent = m ? 'AUDIO OFF [M]' : 'AUDIO ON [M]';
    });
    if (dom.pauseBtn) {
        dom.pauseBtn.addEventListener('click', () => {
            if (state === 'playing') {
                state = 'paused';
                document.body.classList.remove('playing-cursor');
                dom.reticle.classList.add('hidden');
                mouseDown = false;
                dom.pauseOverlay.classList.remove('hidden');
            } else if (state === 'paused') {
                upgradeLockTimer = 0;
                dashBuffer = 0;
                state = 'playing';
                if (!isTouchDevice) {
                    document.body.classList.add('playing-cursor');
                    dom.reticle.classList.remove('hidden');
                }
                dom.pauseOverlay.classList.add('hidden');
            }
        });
    }
    dom.autofireBtn.addEventListener('click', toggleAutoFire);
    dom.automoveBtn.addEventListener('click', toggleAutoMove);
    dom.pauseAutofireBtn.addEventListener('click', toggleAutoFire);
    dom.pauseAutomoveBtn.addEventListener('click', toggleAutoMove);
    dom.ctrlAutofireBtn.addEventListener('click', toggleAutoFire);
    dom.ctrlAutomoveBtn.addEventListener('click', toggleAutoMove);
    dom.pauseShakeBtn.addEventListener('click', toggleShake);
    dom.pauseControlsBtn.addEventListener('click', () => { syncComfortUI(); dom.controlsOverlay.classList.remove('hidden'); });
    dom.ctrlCloseBtn.addEventListener('click', () => { rebindingAction = null; dom.controlsOverlay.classList.add('hidden'); });
    dom.layoutJoyBtn.addEventListener('click', () => { touchLayout = 'joystick'; localStorage.setItem('omega_touch_layout', touchLayout); syncComfortUI(); });
    dom.layoutMcpeBtn.addEventListener('click', () => { touchLayout = 'mcpe'; localStorage.setItem('omega_touch_layout', touchLayout); syncComfortUI(); });
    dom.swapHandsBtn.addEventListener('click', () => { swapHands = !swapHands; localStorage.setItem('omega_swap_hands', swapHands ? '1' : '0'); syncComfortUI(); });
    dom.slMoveSens.addEventListener('input', () => { moveSens = Number(dom.slMoveSens.value); localStorage.setItem('omega_move_sens', String(moveSens)); dom.valMoveSens.textContent = `${moveSens.toFixed(2)}×`; });
    dom.slAimSens.addEventListener('input', () => { aimSens = Number(dom.slAimSens.value); localStorage.setItem('omega_aim_sens', String(aimSens)); dom.valAimSens.textContent = `${aimSens.toFixed(2)}×`; });
    dom.slCtrlScale.addEventListener('input', () => { ctrlScale = Number(dom.slCtrlScale.value); localStorage.setItem('omega_ctrl_scale', String(ctrlScale)); document.documentElement.style.setProperty('--ctrl-scale', String(ctrlScale)); dom.valCtrlScale.textContent = `${Math.round(ctrlScale * 100)}%`; });
    // Per-control custom HUD layout (drag position, size, opacity & joystick sensitivity — saved in localStorage!)
    const HUD_DEFAULTS = {
        move: { x: null, y: null, scale: 1.0, opacity: 0.72 },
        aim:  { x: null, y: null, scale: 1.0, opacity: 0.72 },
        dpad: { x: null, y: null, scale: 1.0, opacity: 0.85 },
        dash: { x: null, y: null, scale: 1.0, opacity: 0.92 },
        spec: { x: null, y: null, scale: 1.0, opacity: 0.92 },
        nova: { x: null, y: null, scale: 1.0, opacity: 0.92 },
    };
    let hudLayout = JSON.parse(JSON.stringify(HUD_DEFAULTS));
    try {
        const savedHL = JSON.parse(localStorage.getItem('omega_hud_layout_v1') || '{}');
        Object.keys(HUD_DEFAULTS).forEach(id => {
            if (savedHL[id]) hudLayout[id] = { ...HUD_DEFAULTS[id], ...savedHL[id] };
        });
    } catch (_) {}
    let editingHud = false;
    let selectedHudId = 'move';
    let dragInfo = null;

    function applyHudLayout() {
        dom.hudEditables.forEach(el => {
            const id = el.dataset.ctrl;
            const cfg = hudLayout[id];
            if (!cfg) return;
            if (cfg.x !== null && cfg.y !== null) {
                el.style.left = `${cfg.x}%`;
                el.style.top = `${cfg.y}%`;
                el.style.right = 'auto';
                el.style.bottom = 'auto';
            } else {
                el.style.left = '';
                el.style.top = '';
                el.style.right = '';
                el.style.bottom = '';
            }
            el.style.setProperty('--btn-scale', String(cfg.scale));
            el.style.opacity = String(cfg.opacity);
            el.classList.toggle('selected', editingHud && id === selectedHudId);
        });
    }

    function saveHudLayout() {
        localStorage.setItem('omega_hud_layout_v1', JSON.stringify(hudLayout));
    }

    function selectHudControl(id) {
        selectedHudId = id;
        const el = [...dom.hudEditables].find(n => n.dataset.ctrl === id);
        const cfg = hudLayout[id];
        if (!cfg) return;
        dom.hedSelected.textContent = el ? el.dataset.label : id.toUpperCase();
        dom.hedSize.value = String(cfg.scale);
        dom.hedSizeVal.textContent = `${Math.round(cfg.scale * 100)}%`;
        dom.hedOpacity.value = String(cfg.opacity);
        dom.hedOpacityVal.textContent = `${Math.round(cfg.opacity * 100)}%`;
        const isJoy = (id === 'move' || id === 'aim');
        dom.hedSensRow.classList.toggle('hidden', !isJoy);
        if (isJoy) {
            const s = id === 'move' ? moveSens : aimSens;
            dom.hedSens.value = String(s);
            dom.hedSensVal.textContent = `${s.toFixed(2)}×`;
        }
        applyHudLayout();
    }

    function openHudEditor() {
        editingHud = true;
        document.body.classList.add('editing-hud');
        dom.controlsOverlay.classList.add('hidden');
        dom.pauseOverlay.classList.add('hidden');
        selectHudControl('move');
    }

    function closeHudEditor() {
        editingHud = false;
        dragInfo = null;
        document.body.classList.remove('editing-hud');
        saveHudLayout();
        applyHudLayout();
        dom.pauseOverlay.classList.remove('hidden');
    }

    function bindHudEditorDrag() {
        dom.hudEditables.forEach(el => {
            const id = el.dataset.ctrl;
            const startDrag = (clientX, clientY, e) => {
                if (!editingHud) return;
                e.preventDefault(); e.stopPropagation();
                selectHudControl(id);
                const rect = el.getBoundingClientRect();
                const cx = rect.left + rect.width * 0.5;
                const cy = rect.top + rect.height * 0.5;
                dragInfo = { id, el, dx: cx - clientX, dy: cy - clientY };
            };
            el.addEventListener('pointerdown', e => startDrag(e.clientX, e.clientY, e));
        });
        window.addEventListener('pointermove', e => {
            if (!editingHud || !dragInfo) return;
            e.preventDefault();
            const nx = Math.max(6, Math.min(94, ((e.clientX + dragInfo.dx) / window.innerWidth) * 100));
            const ny = Math.max(12, Math.min(92, ((e.clientY + dragInfo.dy) / window.innerHeight) * 100));
            hudLayout[dragInfo.id].x = Number(nx.toFixed(2));
            hudLayout[dragInfo.id].y = Number(ny.toFixed(2));
            applyHudLayout();
        });
        window.addEventListener('pointerup', () => {
            if (dragInfo) { saveHudLayout(); dragInfo = null; }
        });
    }
    bindHudEditorDrag();

    dom.openHudEditorBtn.addEventListener('click', openHudEditor);
    dom.hedDoneBtn.addEventListener('click', closeHudEditor);
    dom.hedSize.addEventListener('input', () => {
        hudLayout[selectedHudId].scale = Number(dom.hedSize.value);
        dom.hedSizeVal.textContent = `${Math.round(hudLayout[selectedHudId].scale * 100)}%`;
        applyHudLayout();
        saveHudLayout();
    });
    dom.hedOpacity.addEventListener('input', () => {
        hudLayout[selectedHudId].opacity = Number(dom.hedOpacity.value);
        dom.hedOpacityVal.textContent = `${Math.round(hudLayout[selectedHudId].opacity * 100)}%`;
        applyHudLayout();
        saveHudLayout();
    });
    dom.hedSens.addEventListener('input', () => {
        const v = Number(dom.hedSens.value);
        if (selectedHudId === 'move') { moveSens = v; localStorage.setItem('omega_move_sens', String(v)); }
        else if (selectedHudId === 'aim') { aimSens = v; localStorage.setItem('omega_aim_sens', String(v)); }
        dom.hedSensVal.textContent = `${v.toFixed(2)}×`;
        syncComfortUI();
    });
    dom.hedResetBtn.addEventListener('click', () => {
        hudLayout = JSON.parse(JSON.stringify(HUD_DEFAULTS));
        localStorage.removeItem('omega_hud_layout_v1');
        selectHudControl(selectedHudId);
    });
    applyHudLayout();

    dom.ctrlResetBtn.addEventListener('click', () => {
        binds = { ...DEFAULT_BINDS };
        moveSens = 1.0; aimSens = 1.0; ctrlScale = 1.0; touchLayout = 'joystick'; swapHands = false;
        localStorage.removeItem('omega_binds');
        localStorage.setItem('omega_move_sens', '1.0');
        localStorage.setItem('omega_aim_sens', '1.0');
        localStorage.setItem('omega_ctrl_scale', '1.0');
        localStorage.setItem('omega_touch_layout', 'joystick');
        localStorage.setItem('omega_swap_hands', '0');
        rebindingAction = null;
        syncComfortUI();
    });
    dom.shopBtn.addEventListener('click', () => {
        if (state === 'shop') closeShop();
        else openShop();
    });
    dom.shopCloseBtn.addEventListener('click', closeShop);
    dom.shopTabUpgrades.addEventListener('click', () => { shopTab = 'upgrades'; renderShop(); });
    dom.shopTabMechs.addEventListener('click', () => { shopTab = 'mechs'; renderShop(); });
    dom.shopTabSkins.addEventListener('click', () => { shopTab = 'skins'; renderShop(); });
    dom.upgradeShopBtn.addEventListener('click', openShop);

    // -------- Simulation Update --------
    function update(rawDt) {
        globalTime += rawDt;
        // Toggle in-game class so touch controls ONLY appear during active combat (never blocking modals/menus!)
        document.body.classList.toggle('in-game', state === 'playing');
        engine.time = globalTime;

        // Always decay post FX smoothly
        engine.damageFlash = Math.max(0, engine.damageFlash - rawDt * 2.1);
        engine.novaFlash = Math.max(0, engine.novaFlash - rawDt * 2.4);
        engine.chromatic = Math.max(0, engine.chromatic - rawDt * 2.5);
        shakeAmt = Math.max(0, shakeAmt - rawDt * 3.1);

        if (bannerTimer > 0) {
            bannerTimer -= rawDt;
            if (bannerTimer <= 0) dom.banner.classList.remove('show');
        }

        // Update floating ambient motes
        for (const m of ambientMotes) {
            m.y += m.speed * rawDt;
            if (m.y > 10.5) {
                m.y = 0.2;
                m.x = (Math.random() - 0.5) * 40;
                m.z = (Math.random() - 0.5) * 40;
            }
        }

        // Particles & popups animate even during title/pause-free endings
        for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.life -= rawDt;
            if (p.life <= 0) { particles.splice(i, 1); continue; }
            p.vy -= 22 * rawDt;
            p.x += p.vx * rawDt;
            p.y += p.vy * rawDt;
            p.z += p.vz * rawDt;
            if (p.y < 0.08) {
                p.y = 0.08;
                p.vy *= -0.45;
                p.vx *= 0.72;
                p.vz *= 0.72;
            }
            p.rx += p.rvx * rawDt;
            p.ry += p.rvy * rawDt;
        }
        for (let i = beams.length - 1; i >= 0; i--) {
            beams[i].life -= rawDt;
            if (beams[i].life <= 0) beams.splice(i, 1);
        }
        for (let i = afterimages.length - 1; i >= 0; i--) {
            afterimages[i].life -= rawDt;
            if (afterimages[i].life <= 0) afterimages.splice(i, 1);
        }
        for (let i = scorches.length - 1; i >= 0; i--) {
            scorches[i].life -= rawDt;
            if (scorches[i].life <= 0) scorches.splice(i, 1);
        }
        for (let i = popups.length - 1; i >= 0; i--) {
            const p = popups[i];
            p.life -= rawDt;
            p.y += p.vy * rawDt;
            p.vy *= 0.94;
            if (p.life <= 0) {
                p.el.remove();
                popups.splice(i, 1);
                continue;
            }
            const proj = engine.projectToScreen(p.x, p.y, p.z);
            if (proj) {
                p.el.style.transform = `translate(${proj.x}px, ${proj.y}px) translate(-50%, -50%)`;
                p.el.style.opacity = String(clamp(p.life / 0.35, 0, 1));
            }
        }

        // Title screen cinematic orbiting camera
        if (state === 'title') {
            const a = globalTime * 0.22;
            camPos = [Math.sin(a) * 24, 15.5 + Math.sin(globalTime * 0.4) * 1.2, Math.cos(a) * 24];
            camLook = [0, 1.0, 0];
            player.yaw = Math.sin(globalTime * 0.5) * 0.8 + Math.PI;
            return;
        }

        if (state === 'paused' || state === 'upgrade' || state === 'shop' || state === 'gameover') {
            if (upgradeLockTimer > 0) upgradeLockTimer = Math.max(0, upgradeLockTimer - rawDt);
            // Keep smooth hover camera during pause/upgrade/shop/gameover
            updateCamera(rawDt);
            return;
        }

        // Hitstop micro-freeze for juicy impacts
        if (hitstopTimer > 0) {
            hitstopTimer -= rawDt;
            updateCamera(rawDt);
            return;
        }

        // Slow-mo time dilation during Nova / Boss kill
        let timeScale = 1.0;
        if (slowmoTimer > 0) {
            slowmoTimer -= rawDt;
            timeScale = 0.42;
        }
        const dt = rawDt * timeScale;

        // Aim: Smooth 360° mouse raycast (straight center laser, zero auto-aim, never changed by WASD)
        if (mouseAimActive) {
            const hit = engine.screenToGround(mouseX, mouseY, MECH_Y);
            if (hit) {
                aimWorld.x = hit.x;
                aimWorld.z = hit.z;
                const dx = hit.x - player.x;
                const dz = hit.z - player.z;
                if (Math.hypot(dx, dz) > 0.2) player.yaw = Math.atan2(dx, dz);
            }
        }

        // Player timers
        if (player.dashCd > 0) player.dashCd = Math.max(0, player.dashCd - dt);
        if (player.specialCd > 0) player.specialCd = Math.max(0, player.specialCd - dt);
        if (dashBuffer > 0) {
            dashBuffer = Math.max(0, dashBuffer - rawDt);
            if (player.dashCd <= 0) triggerDash();
        }
        if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - dt);
        if (player.shieldFlash > 0) player.shieldFlash = Math.max(0, player.shieldFlash - rawDt);
        if (player.hitFlash > 0) player.hitFlash = Math.max(0, player.hitFlash - rawDt);
        if (player.muzzleFlash > 0) player.muzzleFlash = Math.max(0, player.muzzleFlash - rawDt);
        player.recoilL = lerp(player.recoilL, 0, Math.min(1, rawDt * 18));
        player.recoilR = lerp(player.recoilR, 0, Math.min(1, rawDt * 18));

        // Shield regeneration
        if (player.shieldDelay > 0) {
            player.shieldDelay -= dt;
        } else if (player.shield < player.maxShield) {
            player.shield = Math.min(player.maxShield, player.shield + player.shieldRegen * dt);
        }

        // Combo decay
        if (combo > 1) {
            comboTimer -= dt;
            if (comboTimer <= 0) combo = 1;
        }

        // Player movement: Custom Keybinds + Arrow Keys + Joystick + MCPE D-Pad + optional Smart Auto-Move [G]
        const keyRight = (keys[binds.right] || keys['ArrowRight'] || dpadState.right) ? 1 : 0;
        const keyLeft  = (keys[binds.left]  || keys['ArrowLeft']  || dpadState.left)  ? 1 : 0;
        const keyDown  = (keys[binds.down]  || keys['ArrowDown']  || dpadState.down)  ? 1 : 0;
        const keyUp    = (keys[binds.up]    || keys['ArrowUp']    || dpadState.up)    ? 1 : 0;
        let ix = (keyRight - keyLeft) + touchMoveVec.x;
        let iz = (keyDown - keyUp) + touchMoveVec.z;

        // Smart Auto-Move [G]: dodges bullets, collects pickups & orbits enemies cleanly when no manual input is held
        if (autoMove && Math.hypot(ix, iz) < 0.1) {
            let ax = 0, az = 0;
            // Dodge nearby enemy bullets & mortars
            for (const b of bullets) {
                if (!b.isEnemy) continue;
                const dx = player.x - b.x, dz = player.z - b.z;
                const d = Math.hypot(dx, dz);
                if (d < 5.5 && d > 0.05) {
                    const push = (5.5 - d) * 1.4;
                    ax += (dx / d) * push;
                    az += (dz / d) * push;
                }
            }
            // Pull toward nearby safe pickups
            for (const pk of pickups) {
                const dx = pk.x - player.x, dz = pk.z - player.z;
                const d = Math.hypot(dx, dz);
                if (d < 9.5 && d > 0.5) {
                    ax += (dx / d) * 1.25;
                    az += (dz / d) * 1.25;
                }
            }
            // Orbit / hunt nearest enemy at comfortable combat range
            let near = null, nearD = Infinity;
            for (const e of enemies) {
                if (e.hp <= 0) continue;
                const d = dist2(player.x, player.z, e.x, e.z);
                if (d < nearD) { nearD = d; near = e; }
            }
            if (near) {
                const dx = near.x - player.x, dz = near.z - player.z;
                const d = nearD || 1;
                const ideal = near.kind === 'titan' ? 11.5 : 8.5;
                if (d > ideal + 2.0) { ax += (dx / d) * 1.1; az += (dz / d) * 1.1; }
                else if (d < ideal - 2.0) { ax -= (dx / d) * 1.3; az -= (dz / d) * 1.3; }
                // Gentle strafe orbit so player stays hard to hit
                ax += (-dz / d) * 0.65;
                az += (dx / d) * 0.65;
            }
            // Soft pull back inside arena edges
            const edge = ARENA_R - 4.5;
            if (player.x > edge) ax -= 2.0;
            if (player.x < -edge) ax += 2.0;
            if (player.z > edge) az -= 2.0;
            if (player.z < -edge) az += 2.0;
            ix = ax; iz = az;
        }

        let mx = ix, mz = iz;
        const mlen = Math.hypot(mx, mz);
        if (mlen > 0) { mx /= mlen; mz /= mlen; }

        if (player.dashTimer > 0) {
            player.dashTimer -= rawDt;
            const dSpd = player.moveSpeed * 3.1;
            player.x += player.dashDirX * dSpd * rawDt;
            player.z += player.dashDirZ * dSpd * rawDt;
            player.afterimageTimer -= rawDt;
            if (player.afterimageTimer <= 0) {
                player.afterimageTimer = 0.028;
                afterimages.push({ x: player.x, z: player.z, yaw: player.yaw, life: 0.24, maxLife: 0.24 });
            }
        } else {
            player.vx = lerp(player.vx, mx * player.moveSpeed, Math.min(1, dt * 24));
            player.vz = lerp(player.vz, mz * player.moveSpeed, Math.min(1, dt * 24));
            player.x += player.vx * dt;
            player.z += player.vz * dt;
        }

        // Clamp arena + slide around cover pillars
        player.x = clamp(player.x, -ARENA_R + 0.9, ARENA_R - 0.9);
        player.z = clamp(player.z, -ARENA_R + 0.9, ARENA_R - 0.9);
        const resolvedP = resolvePillars(player.x, player.z, 0.9);
        player.x = resolvedP.x;
        player.z = resolvedP.z;

        const moveSpdNow = Math.hypot(player.vx, player.vz);
        if (moveSpdNow > 0.6) player.walkPhase += moveSpdNow * dt * 1.15;

        // Shooting (Auto-Fire ON by default, toggleable with [F]; holding Left-Click also fires)
        player.fireTimer = Math.max(0, player.fireTimer - dt);
        const wantFire = mouseDown || (autoFire && enemies.length > 0);
        dom.reticle.classList.toggle('firing', wantFire);
        dom.reticle.classList.toggle('od-ready', player.overdrive >= 100);
        if (wantFire && player.fireTimer <= 0) {
            firePlayerWeapon();
        }

        // Expanding Overdrive Nova
        if (nova.active) {
            nova.radius += 44 * rawDt;
            for (const e of enemies) {
                if (e.hp <= 0 || nova.hitSet.has(e.id)) continue;
                if (dist2(e.x, e.z, nova.x, nova.z) <= nova.radius) {
                    nova.hitSet.add(e.id);
                    const nDmg = (e.kind === 'titan' ? 280 : 320) * player.novaPower;
                    damageEnemy(e, nDmg, nova.x, nova.z, false);
                    spawnBurst(e.x, e.y + 0.3, e.z, [0.15, 0.95, 1.0], 14, 10, 0.22);
                }
            }
            // Clear enemy bullets caught inside the nova ring!
            for (let i = bullets.length - 1; i >= 0; i--) {
                const b = bullets[i];
                if (b.isEnemy && dist2(b.x, b.z, nova.x, nova.z) <= nova.radius) {
                    spawnBurst(b.x, b.y, b.z, [0.2, 0.95, 1.0], 4, 4, 0.14);
                    bullets.splice(i, 1);
                }
            }
            if (nova.radius >= nova.maxRadius) {
                nova.active = false;
            }
        }

        // Update bullets
        for (let i = bullets.length - 1; i >= 0; i--) {
            const b = bullets[i];
            b.life -= dt;
            b.x += b.vx * dt;
            b.z += b.vz * dt;

            if (b.life <= 0 || Math.abs(b.x) > ARENA_R + 0.5 || Math.abs(b.z) > ARENA_R + 0.5) {
                spawnBurst(clamp(b.x, -ARENA_R, ARENA_R), b.y, clamp(b.z, -ARENA_R, ARENA_R), b.color, 3, 4.5, 0.12);
                bullets.splice(i, 1);
                continue;
            }
            if (pointHitsPillar(b.x, b.z, b.isEnemy ? 0.26 : 0.18)) {
                spawnBurst(b.x, b.y, b.z, b.color, 5, 5.5, 0.13);
                bullets.splice(i, 1);
                continue;
            }

            if (b.isEnemy) {
                if (dist2(b.x, b.z, player.x, player.z) < 0.92 + (b.hitR || 0.2)) {
                    damagePlayer(b.dmg);
                    spawnBurst(b.x, b.y, b.z, b.color, 6, 5, 0.14);
                    bullets.splice(i, 1);
                }
            } else {
                let consumed = false;
                for (const e of enemies) {
                    if (e.hp <= 0 || b.hitIds.has(e.id)) continue;
                    if (dist2(b.x, b.z, e.x, e.z) < e.r + 0.28) {
                        b.hitIds.add(e.id);
                        damageEnemy(e, b.dmg, b.x, b.z, false);
                        spawnBurst(b.x, b.y, b.z, b.color, 5, 5.5, 0.13);
                        if (b.pierceLeft > 0) {
                            b.pierceLeft--;
                        } else {
                            consumed = true;
                            break;
                        }
                    }
                }
                if (consumed) bullets.splice(i, 1);
            }
        }

        // Update player projected blast waves (Vanguard [Q])
        for (let i = blastWaves.length - 1; i >= 0; i--) {
            const bw = blastWaves[i];
            bw.life -= dt;
            bw.x += bw.vx * dt;
            bw.z += bw.vz * dt;
            if (bw.life <= 0 || Math.abs(bw.x) > ARENA_R + 2 || Math.abs(bw.z) > ARENA_R + 2) {
                blastWaves.splice(i, 1); continue;
            }
            for (const e of enemies) {
                if (e.hp <= 0 || bw.hitIds.has(e.id)) continue;
                if (dist2(bw.x, bw.z, e.x, e.z) < bw.r + e.r) {
                    bw.hitIds.add(e.id);
                    damageEnemy(e, bw.dmg, bw.x, bw.z, false);
                    // Knockback!
                    const kx = (e.x - bw.x) / (dist2(bw.x, bw.z, e.x, e.z) || 1);
                    const kz = (e.z - bw.z) / (dist2(bw.x, bw.z, e.x, e.z) || 1);
                    const kb = e.kind === 'titan' ? 1.2 : 3.6;
                    e.x = clamp(e.x + kx * kb, -ARENA_R + e.r, ARENA_R - e.r);
                    e.z = clamp(e.z + kz * kb, -ARENA_R + e.r, ARENA_R - e.r);
                    spawnBurst(e.x, e.y + 0.3, e.z, bw.color, 12, 9, 0.2);
                }
            }
        }

        // Update player mortar salvo (Bastion [Q])
        for (let i = playerMortars.length - 1; i >= 0; i--) {
            const pm = playerMortars[i];
            pm.t += dt;
            const p = clamp(pm.t / pm.duration, 0, 1);
            pm.x = lerp(pm.sx, pm.tx, p);
            pm.z = lerp(pm.sz, pm.tz, p);
            pm.y = 1.6 + Math.sin(p * Math.PI) * 10.5;
            if (p >= 1) {
                audio.explosion(1.4);
                shakeAmt = Math.max(shakeAmt, 0.5);
                spawnShockRing(pm.tx, pm.tz, [1.0, 0.62, 0.12], pm.r * 1.15, 22, 0.45);
                spawnBurst(pm.tx, 0.5, pm.tz, [1.0, 0.6, 0.1], 24, 12, 0.24);
                spawnScorch(pm.tx, pm.tz, pm.r * 0.72);
                for (const e of enemies) {
                    if (e.hp > 0 && dist2(e.x, e.z, pm.tx, pm.tz) < pm.r + e.r) {
                        damageEnemy(e, pm.dmg, pm.tx, pm.tz, false);
                    }
                }
                playerMortars.splice(i, 1);
            }
        }

        // Update mortar arcs
        for (let i = mortars.length - 1; i >= 0; i--) {
            const m = mortars[i];
            m.t += dt;
            const p = clamp(m.t / m.duration, 0, 1);
            m.x = lerp(m.sx, m.tx, p);
            m.z = lerp(m.sz, m.tz, p);
            m.y = 1.4 + Math.sin(p * Math.PI) * 9.5;
            if (p >= 1) {
                // Explode!
                audio.explosion(1.3);
                shakeAmt = Math.max(shakeAmt, 0.36);
                spawnBurst(m.tx, 0.5, m.tz, [1.0, 0.65, 0.12], 22, 10, 0.24);
                spawnShockRing(m.tx, m.tz, [1.0, 0.55, 0.1], m.r, 18, 0.38);
                spawnScorch(m.tx, m.tz, m.r * 0.72);
                if (dist2(player.x, player.z, m.tx, m.tz) < m.r + 0.45) {
                    damagePlayer(22);
                }
                mortars.splice(i, 1);
            }
        }

        // Update telegraphs (ringfx + titan slam warnings)
        for (let i = telegraphs.length - 1; i >= 0; i--) {
            const t = telegraphs[i];
            if (t.kind === 'ringfx') {
                t.life -= rawDt;
                t.r += t.speed * rawDt;
                if (t.life <= 0) telegraphs.splice(i, 1);
            } else if (t.kind === 'slam') {
                t.t += dt;
                if (t.t >= t.duration) {
                    audio.bossSlam();
                    shakeAmt = Math.max(shakeAmt, 0.95);
                    engine.chromatic = Math.max(engine.chromatic, 0.55);
                    spawnShockRing(t.x, t.z, [1.0, 0.3, 0.08], t.r * 1.15, 22, 0.65);
                    spawnBurst(t.x, 0.4, t.z, [1.0, 0.4, 0.1], 34, 14, 0.3);
                    spawnScorch(t.x, t.z, t.r * 0.65);
                    if (dist2(player.x, player.z, t.x, t.z) < t.r + 0.3) {
                        damagePlayer(26);
                    }
                    telegraphs.splice(i, 1);
                }
            }
        }

        // Update Enemies & AI
        for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            if (e.hp <= 0) {
                killEnemy(e);
                enemies.splice(i, 1);
                continue;
            }
            if (e.spawnAnim > 0) e.spawnAnim = Math.max(0, e.spawnAnim - dt);
            if (e.flashTimer > 0) e.flashTimer = Math.max(0, e.flashTimer - rawDt);
            if (e.cryoTimer > 0) e.cryoTimer = Math.max(0, e.cryoTimer - dt);
            const spdMult = e.cryoTimer > 0 ? 0.58 : 1.0;

            const dx = player.x - e.x;
            const dz = player.z - e.z;
            const d = Math.hypot(dx, dz) || 0.001;
            const nx = dx / d, nz = dz / d;

            // Sight-based Aggro: stay calm/patrolling until mech comes into sight range!
            const sightRange = e.kind === 'titan' ? 22.0 : AGGRO_RANGE;
            if (!e.alerted) {
                if (d <= sightRange) {
                    e.alerted = true;
                    spawnShockRing(e.x, e.z, [1.0, 0.3, 0.25], e.r + 1.9, 13, 0.22);
                    spawnPopup(e.x, e.y + 1.25, e.z, '!', '#ff5c6c', 1.1);
                } else {
                    // Gentle idle patrol around spawn area
                    e.patrolTimer -= dt;
                    if (e.patrolTimer <= 0) {
                        e.patrolAngle += (Math.random() - 0.5) * 2.2;
                        e.patrolTimer = 1.8 + Math.random() * 2.4;
                    }
                    const px = Math.cos(e.patrolAngle), pz = Math.sin(e.patrolAngle);
                    e.yaw = Math.atan2(px, pz);
                    e.x = clamp(e.x + px * e.spd * 0.24 * dt, -ARENA_R + e.r, ARENA_R - e.r);
                    e.z = clamp(e.z + pz * e.spd * 0.24 * dt, -ARENA_R + e.r, ARENA_R - e.r);
                    continue;
                }
            }

            e.yaw = Math.atan2(nx, nz);

            // Soft separation from other enemies
            let sx = 0, sz = 0;
            for (const o of enemies) {
                if (o.id === e.id) continue;
                const odx = e.x - o.x, odz = e.z - o.z;
                const od = Math.hypot(odx, odz);
                const minD = e.r + o.r + 0.3;
                if (od > 0.001 && od < minD) {
                    const push = (minD - od) * 3.5;
                    sx += (odx / od) * push;
                    sz += (odz / od) * push;
                }
            }

            if (e.kind === 'drone') {
                e.x += (nx * e.spd * spdMult + sx) * dt;
                e.z += (nz * e.spd * spdMult + sz) * dt;
                if (d < e.r + 0.72) damagePlayer(14);
            } else if (e.kind === 'sniper') {
                if (e.aimTimer > 0) {
                    e.aimTimer -= dt * spdMult;
                    e.aimX = player.x;
                    e.aimZ = player.z;
                    if (e.aimTimer <= 0) {
                        audio.sniperFire();
                        const sspd = 30;
                        bullets.push({
                            x: e.x + nx * 1.3, y: 1.0, z: e.z + nz * 1.3,
                            vx: nx * sspd, vz: nz * sspd,
                            yaw: e.yaw, dmg: 18, isEnemy: true, life: 2.0, hitR: 0.22,
                            color: [1.0, 0.2, 0.95], size: 1.15
                        });
                        e.shootCd = 2.0 + Math.random() * 0.6;
                    }
                } else {
                    const pref = 12.5;
                    if (d > pref + 1.5) {
                        e.x += (nx * e.spd * spdMult + sx) * dt;
                        e.z += (nz * e.spd * spdMult + sz) * dt;
                    } else if (d < pref - 3.0) {
                        e.x += (-nx * e.spd * 0.75 * spdMult + sx) * dt;
                        e.z += (-nz * e.spd * 0.75 * spdMult + sz) * dt;
                    } else {
                        e.x += sx * dt; e.z += sz * dt;
                    }
                    e.shootCd -= dt * spdMult;
                    if (e.shootCd <= 0) {
                        e.aimTimer = e.aimDuration;
                        e.aimX = player.x;
                        e.aimZ = player.z;
                        audio.sniperCharge();
                    }
                }
            } else if (e.kind === 'brute') {
                if (d > 5.2) {
                    e.x += (nx * e.spd * spdMult + sx) * dt;
                    e.z += (nz * e.spd * spdMult + sz) * dt;
                } else {
                    e.x += sx * dt; e.z += sz * dt;
                }
                if (d < e.r + 0.85) damagePlayer(18);
                e.shootCd -= dt * spdMult;
                if (e.shootCd <= 0) {
                    e.shootCd = 2.05;
                    for (const deg of [-16, 0, 16]) {
                        const a = e.yaw + deg * Math.PI / 180;
                        bullets.push({
                            x: e.x + Math.sin(a) * 1.4, y: 1.0, z: e.z + Math.cos(a) * 1.4,
                            vx: Math.sin(a) * 16.5, vz: Math.cos(a) * 16.5,
                            yaw: a, dmg: 14, isEnemy: true, life: 2.3, hitR: 0.25,
                            color: [1.0, 0.55, 0.1], size: 1.15
                        });
                    }
                }
            } else if (e.kind === 'mortar') {
                if (d > 14.5) {
                    e.x += (nx * e.spd * spdMult + sx) * dt;
                    e.z += (nz * e.spd * spdMult + sz) * dt;
                } else {
                    e.x += sx * dt; e.z += sz * dt;
                }
                e.shootCd -= dt * spdMult;
                if (e.shootCd <= 0) {
                    e.shootCd = 2.9;
                    const tx = clamp(player.x + (Math.random() - 0.5) * 1.8, -ARENA_R + 2, ARENA_R - 2);
                    const tz = clamp(player.z + (Math.random() - 0.5) * 1.8, -ARENA_R + 2, ARENA_R - 2);
                    mortars.push({
                        sx: e.x, sz: e.z, tx, tz, x: e.x, y: 1.5, z: e.z,
                        t: 0, duration: 1.25, r: 2.85
                    });
                }
            } else if (e.kind === 'titan') {
                // Phase 2 trigger at 50% HP!
                if (e.phase === 1 && e.hp <= e.maxHp * 0.5) {
                    e.phase = 2;
                    e.spd *= 1.28;
                    audio.bossAlert();
                    shakeAmt = 1.0;
                    showBanner('TITAN OVERDRIVE', 'PHASE 2 ENGAGED — EVASIVE MANEUVERS', 2.2);
                    spawnShockRing(e.x, e.z, [1.0, 0.35, 0.05], 12, 22, 0.6);
                    spawnEnemy('drone', clamp(e.x - 4, -ARENA_R + 2, ARENA_R - 2), e.z);
                    spawnEnemy('drone', clamp(e.x + 4, -ARENA_R + 2, ARENA_R - 2), e.z);
                }

                e.x += nx * e.spd * spdMult * dt;
                e.z += nz * e.spd * spdMult * dt;
                if (d < e.r + 0.85) damagePlayer(22);

                e.shootCd -= dt * spdMult;
                if (e.shootCd <= 0) {
                    const pat = e.patternIdx % 3;
                    e.patternIdx++;
                    if (pat === 0) {
                        // Fan plasma barrage
                        const fan = e.phase === 2 ? [-36, -24, -12, 0, 12, 24, 36] : [-28, -14, 0, 14, 28];
                        for (const deg of fan) {
                            const a = e.yaw + deg * Math.PI / 180;
                            bullets.push({
                                x: e.x + Math.sin(a) * 2.6, y: 1.4, z: e.z + Math.cos(a) * 2.6,
                                vx: Math.sin(a) * 16.5, vz: Math.cos(a) * 16.5,
                                yaw: a, dmg: 16, isEnemy: true, life: 2.9, hitR: 0.34,
                                color: e.phase === 2 ? [1.0, 0.45, 0.08] : [1.0, 0.22, 0.14], size: 1.45
                            });
                        }
                        e.shootCd = e.phase === 2 ? 1.1 : 1.45;
                    } else if (pat === 1) {
                        // Radial nova spiral volley
                        const count = e.phase === 2 ? 14 : 10;
                        e.spiralAngle += 0.32;
                        for (let k = 0; k < count; k++) {
                            const a = e.spiralAngle + (k / count) * Math.PI * 2;
                            bullets.push({
                                x: e.x + Math.sin(a) * 2.5, y: 1.35, z: e.z + Math.cos(a) * 2.5,
                                vx: Math.sin(a) * 13.5, vz: Math.cos(a) * 13.5,
                                yaw: a, dmg: 15, isEnemy: true, life: 3.0, hitR: 0.32,
                                color: [1.0, 0.65, 0.12], size: 1.35
                            });
                        }
                        e.shootCd = e.phase === 2 ? 1.0 : 1.35;
                    } else {
                        // Telegraphed seismic ground slam!
                        telegraphs.push({
                            kind: 'slam', x: e.x, z: e.z, r: e.phase === 2 ? 8.2 : 6.8, t: 0, duration: 1.05
                        });
                        e.shootCd = e.phase === 2 ? 1.6 : 1.95;
                    }
                }
            }

            e.x = clamp(e.x, -ARENA_R + e.r, ARENA_R - e.r);
            e.z = clamp(e.z, -ARENA_R + e.r, ARENA_R - e.r);
            const res = resolvePillars(e.x, e.z, e.r);
            e.x = res.x; e.z = res.z;
        }

        // Pickups with smooth magnetic pull
        for (let i = pickups.length - 1; i >= 0; i--) {
            const pk = pickups[i];
            pk.life -= dt;
            if (pk.life <= 0) { pickups.splice(i, 1); continue; }
            const d = dist2(pk.x, pk.z, player.x, player.z);
            const magR = pk.kind === 'coin' ? 7.2 : 5.5;
            if (d < magR) {
                const pull = (1 - d / magR) * (pk.kind === 'coin' ? 21 : 16) * dt;
                pk.x += ((player.x - pk.x) / (d || 1)) * pull;
                pk.z += ((player.z - pk.z) / (d || 1)) * pull;
            }
            if (d < 1.35) {
                audio.pickup(pk.kind);
                if (pk.kind === 'coin') {
                    if (isGodMode()) { pickups.splice(i, 1); continue; }
                    const val = pk.value || 10;
                    gold += val;
                    goldFlash = 0.25;
                    dailyState.gold = (dailyState.gold || 0) + val;
                    saveDailyState();
                    spawnPopup(player.x, 1.9, player.z, `+${val}G`, '#ffd83d', 1.05);
                    spawnBurst(player.x, 0.9, player.z, [1.0, 0.85, 0.18], 6, 5, 0.13);
                } else if (pk.kind === 'heal') {
                    const heal = Math.round(player.maxHp * 0.25 > 30 ? Math.min(2000, player.maxHp * 0.2) : 30);
                    player.hp = Math.min(player.maxHp, player.hp + heal);
                    spawnPopup(player.x, 1.9, player.z, `+${heal} HP`, '#2fff8a', 1.15);
                    spawnBurst(player.x, 1.0, player.z, [0.18, 1.0, 0.52], 12, 6, 0.16);
                } else if (pk.kind === 'armor') {
                    player.shield = player.maxShield;
                    player.hp = Math.min(player.maxHp, player.hp + 15);
                    spawnPopup(player.x, 1.9, player.z, 'ARMOR FULL', '#49e0ff', 1.18);
                    spawnBurst(player.x, 1.0, player.z, [0.25, 0.85, 1.0], 16, 7, 0.18);
                } else if (pk.kind === 'od') {
                    player.overdrive = Math.min(100, player.overdrive + 22);
                    spawnPopup(player.x, 1.9, player.z, '+22% NOVA', '#22e6ff', 1.15);
                    spawnBurst(player.x, 1.0, player.z, [0.05, 0.92, 1.0], 12, 6, 0.16);
                } else {
                    if (isGodMode()) { pickups.splice(i, 1); continue; }
                    const bonus = 300 * combo;
                    score += bonus;
                    if (score > bestScore) {
                        bestScore = score;
                        localStorage.setItem('omega_protocol_best', String(bestScore));
                    }
                    spawnPopup(player.x, 1.9, player.z, `+${bonus} DATA`, '#ffd83d', 1.2);
                    spawnBurst(player.x, 1.0, player.z, [1.0, 0.85, 0.2], 12, 6, 0.16);
                }
                pickups.splice(i, 1);
            }
        }

        // Check wave clear
        if (enemies.length === 0 && state === 'playing') {
            openUpgradeScreen();
        }

        updateCamera(rawDt);
        updateHUD();
    }

    function updateCamera(rawDt) {
        // Closer, lower cinematic 3/4 action angle — adapts cleanly for portrait mobile & widescreen!
        const aspect = window.innerWidth / Math.max(1, window.innerHeight);
        const pullBack = aspect < 0.8 ? 3.2 : (aspect > 1.9 ? -0.6 : 0.0);
        const targetX = player.x * 0.88;
        const targetZ = player.z * 0.88 - 1.4;
        camLook[0] = lerp(camLook[0], targetX, Math.min(1, rawDt * 8));
        camLook[1] = 0.7;
        camLook[2] = lerp(camLook[2], targetZ, Math.min(1, rawDt * 8));

        const sAmt = shakeEnabled ? shakeAmt : 0;
        const shakeX = (Math.random() - 0.5) * sAmt * 1.2;
        const shakeZ = (Math.random() - 0.5) * sAmt * 1.2;
        camPos[0] = camLook[0] + shakeX;
        camPos[1] = 11.8 + pullBack * 0.85;
        camPos[2] = camLook[2] + 13.6 + pullBack + shakeZ;
    }

    function updateHUD() {
        const hpRatio = clamp(player.hp / player.maxHp, 0, 1);
        ghostHpRatio = lerp(ghostHpRatio, hpRatio, 0.08);
        dom.hpFill.style.width = `${hpRatio * 100}%`;
        dom.hpGhost.style.width = `${ghostHpRatio * 100}%`;
        dom.hpText.textContent = `${formatNum(player.hp)} / ${formatNum(player.maxHp)}`;

        const shRatio = clamp(player.shield / player.maxShield, 0, 1);
        dom.shieldFill.style.width = `${shRatio * 100}%`;
        dom.shieldText.textContent = `${formatNum(player.shield)} / ${formatNum(player.maxShield)}`;

        const odRatio = clamp(player.overdrive / 100, 0, 1);
        dom.odFill.style.width = `${odRatio * 100}%`;
        const odReady = player.overdrive >= 100;
        dom.odWrap.classList.toggle('ready', odReady);
        dom.odText.textContent = odReady ? 'OVERDRIVE NOVA READY [E / R-CLICK]' : `OVERDRIVE NOVA ${Math.floor(player.overdrive)}%`;

        const dashReady = player.dashCd <= 0;
        const dashRatio = dashReady ? 1 : clamp(1 - player.dashCd / player.dashMaxCd, 0, 1);
        dom.dashFill.style.width = `${dashRatio * 100}%`;
        dom.dashText.textContent = dashReady ? 'DASH READY [SPACE]' : 'RECHARGING...';

        const curM = getCurrentMech();
        const specReady = player.specialCd <= 0;
        const specRatio = specReady ? 1 : clamp(1 - player.specialCd / player.specialMaxCd, 0, 1);
        dom.specFill.style.width = `${specRatio * 100}%`;
        dom.specWrap.classList.toggle('ready', specReady);
        dom.specText.textContent = specReady
            ? `${curM.specialName} [Q] • LV.${getMechLevel(curM.id)}`
            : `${curM.specialName} (${player.specialCd.toFixed(1)}s)`;

        // Sync touch action button readiness glow
        if (dom.touchDash) dom.touchDash.classList.toggle('ready', dashReady);
        if (dom.touchSpec) dom.touchSpec.classList.toggle('ready', specReady);
        if (dom.touchNova) dom.touchNova.classList.toggle('ready', odReady);

        dom.waveText.textContent = `WAVE ${waveNum}`;
        dom.waveEnemies.textContent = `${enemies.length} HOSTILE${enemies.length === 1 ? '' : 'S'}`;
        dom.scoreText.textContent = isGodMode() ? 'SANDBOX' : String(score).padStart(7, '0');
        dom.bestText.textContent = isGodMode() ? 'NO REWARDS • FUN ONLY' : `BEST ${String(bestScore).padStart(7, '0')}`;
        dom.goldText.textContent = isGodMode() ? '0' : formatNum(gold);
        dom.keyText.textContent = String(reviveKeys);
        const claimReady = hasClaimableDaily();
        dom.dailyBtn.classList.toggle('can-buy', claimReady);
        dom.titleDailyBtn.classList.toggle('active', claimReady);
        if (goldFlash > 0) {
            goldFlash = Math.max(0, goldFlash - 0.04);
            dom.goldBox.classList.add('flash');
        } else {
            dom.goldBox.classList.remove('flash');
        }
        dom.shopBtn.classList.toggle('can-buy', canAffordAnyShopItem());

        // Active upgrades summary pill
        const tags = [];
        if (player.multishot > 1) tags.push(`×${player.multishot} BOLT`);
        if (player.pierce > 0) tags.push(`PIERCE ${player.pierce}`);
        if (player.chainArc > 0) tags.push(`ARC ${player.chainArc}`);
        if (player.cryoLevel > 0) tags.push(`CRYO`);
        dom.activeStats.textContent = tags.join('  •  ');

        // Combo HUD
        if (combo > 1) {
            dom.comboWrap.classList.add('show');
            dom.comboMult.textContent = `×${combo}`;
            dom.comboBar.style.width = `${clamp(comboTimer / 3.6, 0, 1) * 100}%`;
        } else {
            dom.comboWrap.classList.remove('show');
        }

        // Boss bar (only displays once Boss is spotted/engaged or nearby)
        const boss = enemies.find(e => e.kind === 'titan');
        if (boss) {
            dom.bossWrap.classList.add('show');
            const br = clamp(boss.hp / boss.maxHp, 0, 1);
            ghostBossRatio = lerp(ghostBossRatio, br, 0.08);
            dom.bossFill.style.width = `${br * 100}%`;
            dom.bossGhost.style.width = `${ghostBossRatio * 100}%`;
            dom.bossName.textContent = boss.phase === 2 ? 'OMEGA TITAN // OVERDRIVE PHASE II' : 'OMEGA TITAN // DREADNOUGHT';
            dom.bossHpText.textContent = `${formatNum(Math.max(0, boss.hp))} / ${formatNum(boss.maxHp)}`;
        } else {
            dom.bossWrap.classList.remove('show');
        }

        // Update Tactical Minimap Radar (so you can spot dormant enemies on the huge arena!)
        drawRadar();
    }

    function drawRadar() {
        const cv = dom.radarCanvas;
        if (!cv) return;
        const ctx = cv.getContext('2d');
        const w = cv.width, h = cv.height;
        const half = w * 0.5;
        ctx.clearRect(0, 0, w, h);

        // Background + grid
        ctx.fillStyle = 'rgba(4, 10, 20, 0.85)';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = 'rgba(34, 230, 255, 0.18)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(half, 0); ctx.lineTo(half, h);
        ctx.moveTo(0, half); ctx.lineTo(w, half);
        ctx.stroke();

        // Sight range ring around player
        const scale = (half - 6) / ARENA_R;
        const px = half + player.x * scale;
        const pz = half + player.z * scale;
        ctx.strokeStyle = 'rgba(34, 230, 255, 0.22)';
        ctx.beginPath();
        ctx.arc(px, pz, AGGRO_RANGE * scale, 0, Math.PI * 2);
        ctx.stroke();

        // Enemies (bright red if alerted/chasing, amber dim dot if dormant)
        for (const e of enemies) {
            const ex = half + e.x * scale;
            const ez = half + e.z * scale;
            ctx.beginPath();
            const dotR = e.kind === 'titan' ? 4.2 : 2.3;
            ctx.arc(ex, ez, dotR, 0, Math.PI * 2);
            ctx.fillStyle = e.kind === 'titan' ? '#ff2442'
                          : e.alerted ? '#ff4757'
                          : 'rgba(255, 198, 65, 0.72)';
            ctx.fill();
        }

        // Player dot + aim direction tick
        ctx.strokeStyle = '#22e6ff';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px, pz);
        ctx.lineTo(px + Math.sin(player.yaw) * 8, pz + Math.cos(player.yaw) * 8);
        ctx.stroke();
        ctx.fillStyle = '#42ffa2';
        ctx.beginPath();
        ctx.arc(px, pz, 2.8, 0, Math.PI * 2);
        ctx.fill();

        // Crisp border
        ctx.strokeStyle = 'rgba(34, 230, 255, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(0.75, 0.75, w - 1.5, h - 1.5);
    }

    // -------- 3D Scene Rendering --------
    function renderArena() {
        // Main cyber-deck floor (scales smoothly with expanding ARENA_R!)
        engine.draw('plane', 0, 0, 0, 0, 0, 0, ARENA_R * 2 + 4, 1, ARENA_R * 2 + 4, {
            color: [1.0, 1.0, 1.0],
            roughness: 0.48,
            metalness: 0.38,
            useFloorTex: true,
            texScale: Math.max(10.0, (ARENA_R * 2 + 4) * 0.255),
            castShadow: false,
            receiveShadow: true
        });

        // Distant lower abyss plane
        engine.draw('plane', 0, -2.5, 0, 0, 0, 0, 130, 1, 130, {
            color: [0.02, 0.04, 0.08], roughness: 0.9, metalness: 0.1, castShadow: false, receiveShadow: false
        });

        // Distant skyline monoliths
        for (const s of SKYLINE) {
            engine.draw('box', s.x, -2.5 + s.h * 0.5, s.z, 0, 0, 0, s.w, s.h, s.d, {
                color: [0.04, 0.065, 0.12], roughness: 0.7, metalness: 0.4, castShadow: false, receiveShadow: false
            });
            engine.draw('box', s.x, -2.5 + s.lightY, s.z, 0, 0, 0, s.w + 0.12, 0.25, s.d + 0.12, {
                color: s.col, emissive: s.col, emissiveStrength: 1.5, unlit: true, castShadow: false
            });
        }

        // Glowing Perimeter Energy Walls
        const wallH = 1.15;
        const wallLen = ARENA_R * 2 + 1.8;
        const walls = [
            [0, wallH * 0.5, -ARENA_R - 0.5, wallLen, wallH, 0.45],
            [0, wallH * 0.5,  ARENA_R + 0.5, wallLen, wallH, 0.45],
            [-ARENA_R - 0.5, wallH * 0.5, 0, 0.45, wallH, wallLen],
            [ ARENA_R + 0.5, wallH * 0.5, 0, 0.45, wallH, wallLen],
        ];
        for (const [wx, wy, wz, sx, sy, sz] of walls) {
            // Solid dark steel base rail
            engine.draw('box', wx, 0.28, wz, 0, 0, 0, sx, 0.56, sz, {
                color: [0.1, 0.14, 0.22], roughness: 0.4, metalness: 0.85, castShadow: false
            });
            // Glowing neon top energy strip
            engine.draw('box', wx, 0.92, wz, 0, 0, 0, sx * 0.99, 0.18, sz * 0.99, {
                color: [0.0, 0.85, 1.0], emissive: [0.0, 0.9, 1.0], emissiveStrength: 1.85, unlit: true, castShadow: false
            });
        }

        // Corner Energy Pylons (multi-part glowing towers)
        const pulse = 0.8 + 0.2 * Math.sin(globalTime * 3.5);
        for (const cx of [-ARENA_R - 0.4, ARENA_R + 0.4]) {
            for (const cz of [-ARENA_R - 0.4, ARENA_R + 0.4]) {
                engine.draw('cylinder', cx, 0.5, cz, 0, 0, 0, 2.5, 1.0, 2.5, {
                    color: [0.1, 0.15, 0.24], roughness: 0.35, metalness: 0.85
                });
                engine.draw('box', cx, 3.0, cz, 0, Math.PI * 0.25, 0, 1.15, 4.6, 1.15, {
                    color: [0.12, 0.18, 0.28], roughness: 0.32, metalness: 0.88
                });
                engine.draw('box', cx, 3.0, cz, 0, 0, 0, 1.32, 0.35, 1.32, {
                    color: [0.0, 0.9, 1.0], emissive: [0.0, 0.92, 1.0], emissiveStrength: 1.8 * pulse, unlit: true, castShadow: false
                });
                engine.draw('octa', cx, 6.2 + Math.sin(globalTime * 2 + cx) * 0.25, cz, 0, globalTime * 1.4, 0, 1.25, 1.8, 1.25, {
                    color: [0.2, 0.95, 1.0], emissive: [0.0, 0.95, 1.0], emissiveStrength: 2.3 * pulse, unlit: true, castShadow: false
                });
                engine.addLight(cx, 5.5, cz, 0.0, 0.82, 1.0, 1.8 * pulse, 14);
            }
        }

        // 4 Tactical Cover Pillars
        for (const p of PILLARS) {
            engine.draw('cylinder', p.x, 0.22, p.z, 0, 0, 0, p.r * 2.15, 0.44, p.r * 2.15, {
                color: [0.13, 0.17, 0.25], roughness: 0.45, metalness: 0.8
            });
            engine.draw('box', p.x, p.h * 0.5, p.z, 0, Math.PI * 0.25, 0, p.r * 1.5, p.h, p.r * 1.5, {
                color: [0.18, 0.24, 0.34], roughness: 0.38, metalness: 0.82, rimColor: [0.0, 0.7, 1.0], rimStrength: 0.25
            });
            // Top cap & glowing amber hazard trim
            engine.draw('box', p.x, p.h + 0.18, p.z, 0, Math.PI * 0.25, 0, p.r * 1.65, 0.36, p.r * 1.65, {
                color: [0.24, 0.30, 0.42], roughness: 0.3, metalness: 0.88
            });
            engine.draw('box', p.x, p.h - 0.18, p.z, 0, Math.PI * 0.25, 0, p.r * 1.62, 0.14, p.r * 1.62, {
                color: [1.0, 0.65, 0.12], emissive: [1.0, 0.58, 0.08], emissiveStrength: 1.75, unlit: true, castShadow: false
            });
        }

        // Scorched crater decals removed so defeated enemies leave no lingering shadows on the floor

        // Ambient floating motes
        for (const m of ambientMotes) {
            const sway = Math.sin(globalTime * 1.5 + m.phase) * 0.3;
            engine.draw('octa', m.x + sway, m.y, m.z, globalTime, globalTime * 0.8, 0, 0.14, 0.14, 0.14, {
                color: m.col, emissive: m.col, emissiveStrength: 1.9, unlit: true, additive: true, castShadow: false
            });
        }
    }

    function renderMech() {
        if (state === 'gameover') return;
        const p = player;
        const yaw = p.yaw;
        const fx = Math.sin(yaw), fz = Math.cos(yaw);
        const rx = Math.cos(yaw), rz = -Math.sin(yaw);

        const stride = Math.sin(p.walkPhase) * 0.35;
        const bob = Math.abs(Math.sin(p.walkPhase)) * 0.09;
        const md = getCurrentMech();
        const sk = getCurrentSkin();
        const sw = md.scaleW || 1.0, sh = md.scaleH || 1.0;
        const baseHull = sk.hull || md.hull;
        const baseShoulder = sk.shoulder || md.shoulder;
        const baseTrim = sk.trim || md.trim;
        const hitCol = p.hitFlash > 0 ? [1.0, 0.25, 0.25] : baseHull;
        const trimCol = p.overdrive >= 100 ? [1.0, 0.82, 0.15] : baseTrim;

        // Ground contact shadow & aura ring
        engine.draw('disc', p.x, 0.03, p.z, 0, 0, 0, 1.3 * sw, 1, 1.3 * sw, {
            color: [0, 0, 0], alpha: 0.45, unlit: true, castShadow: false
        });
        engine.draw('ringThin', p.x, 0.04, p.z, 0, 0, 0, 1.25 * sw, 1, 1.25 * sw, {
            color: trimCol, emissive: trimCol, emissiveStrength: 1.4, alpha: 0.55, unlit: true, additive: true, castShadow: false
        });

        const ty = MECH_Y + bob;
        const ch = md.chassis || 'vanguard';

        // Legs (scaled per chassis)
        for (const s of [-1, 1]) {
            const legOff = s * stride;
            const lx = p.x + rx * (0.44 * s * sw) + fx * legOff;
            const lz = p.z + rz * (0.44 * s * sw) + fz * legOff;
            engine.draw('box', lx, 0.36 * sh + Math.max(0, legOff * 0.15), lz, 0, yaw, 0, (ch === 'bastion' ? 0.46 : 0.32) * sw, 0.72 * sh, 0.54 * sw, {
                color: [0.16, 0.2, 0.28], roughness: 0.4, metalness: 0.85
            });
        }

        if (ch === 'spectre') {
            // RX-9 SPECTRE: Sleek delta stealth interceptor!
            engine.draw('octa', p.x, ty, p.z, 0.18, yaw, 0, 1.25 * sw, 0.78 * sh, 1.95 * sw, {
                color: hitCol, roughness: 0.22, metalness: 0.82, rimColor: trimCol, rimStrength: 0.85
            });
            // Dorsal glowing spine ridge
            engine.draw('box', p.x - fx * 0.1, ty + 0.38, p.z - fz * 0.1, 0, yaw, 0, 0.18, 0.16, 1.35, {
                color: trimCol, emissive: trimCol, emissiveStrength: 2.3, unlit: true, castShadow: false
            });
            // Sharp swept stealth wings
            for (const s of [-1, 1]) {
                engine.draw('box', p.x + rx * (1.22 * s) - fx * 0.32, ty + 0.1, p.z + rz * (1.22 * s) - fz * 0.32, 0.08, yaw + s * -0.58, s * -0.18, 1.45, 0.12, 0.62, {
                    color: baseShoulder, roughness: 0.28, metalness: 0.85, rimColor: trimCol, rimStrength: 0.6
                });
                engine.draw('box', p.x + rx * (1.42 * s) - fx * 0.38, ty + 0.12, p.z + rz * (1.42 * s) - fz * 0.38, 0.08, yaw + s * -0.58, s * -0.18, 1.1, 0.06, 0.14, {
                    color: trimCol, emissive: trimCol, emissiveStrength: 2.2, unlit: true, castShadow: false
                });
            }
            // Razor eye visor
            engine.draw('box', p.x + fx * 0.52, ty + 0.26, p.z + fz * 0.52, 0.12, yaw, 0, 0.62, 0.13, 0.22, {
                color: trimCol, emissive: trimCol, emissiveStrength: 2.8, unlit: true, castShadow: false
            });
        } else if (ch === 'bastion') {
            // BR-7 BASTION: Heavy armored fortress dreadnought!
            engine.draw('box', p.x, ty + 0.06, p.z, 0, yaw, 0, 1.65 * sw, 1.05 * sh, 1.38 * sw, {
                color: hitCol, roughness: 0.42, metalness: 0.78, rimColor: trimCol, rimStrength: 0.5
            });
            // Front angled bulldozer/ram bumper with amber hazard bar
            engine.draw('box', p.x + fx * 0.88, ty - 0.12, p.z + fz * 0.88, 0.22, yaw, 0, 1.85, 0.48, 0.36, {
                color: [0.18, 0.2, 0.24], roughness: 0.35, metalness: 0.9
            });
            engine.draw('box', p.x + fx * 1.05, ty - 0.12, p.z + fz * 1.05, 0.22, yaw, 0, 1.65, 0.16, 0.12, {
                color: trimCol, emissive: trimCol, emissiveStrength: 2.2, unlit: true, castShadow: false
            });
            // Twin dorsal industrial exhaust stacks
            for (const s of [-1, 1]) {
                engine.draw('cylinder', p.x + rx * (0.58 * s) - fx * 0.55, ty + 0.82, p.z + rz * (0.58 * s) - fz * 0.55, -0.15, yaw, 0, 0.34, 0.95, 0.34, {
                    color: [0.16, 0.18, 0.22], roughness: 0.35, metalness: 0.92
                });
                engine.draw('box', p.x + rx * (1.02 * s), ty + 0.28, p.z + rz * (1.02 * s), 0, yaw, s * -0.1, 0.62, 0.72, 1.15, {
                    color: baseShoulder, roughness: 0.36, metalness: 0.82, rimColor: trimCol, rimStrength: 0.45
                });
            }
            // Armored bunker visor slit
            engine.draw('box', p.x + fx * 0.74, ty + 0.38, p.z + fz * 0.74, 0, yaw, 0, 0.92, 0.18, 0.2, {
                color: trimCol, emissive: trimCol, emissiveStrength: 2.6, unlit: true, castShadow: false
            });
        } else if (ch === 'seraphim') {
            // OM-X SERAPHIM: Crowned winged apex mythic titan-slayer!
            engine.draw('box', p.x, ty + 0.05, p.z, 0, yaw, 0, 1.25 * sw, 0.96 * sh, 1.15 * sw, {
                color: hitCol, roughness: 0.24, metalness: 0.78, rimColor: trimCol, rimStrength: 0.85
            });
            // Royal horned crown crest
            engine.draw('box', p.x + fx * 0.12, ty + 0.62 * sh, p.z + fz * 0.12, 0.1, yaw, 0, 0.68, 0.38, 0.62, {
                color: baseShoulder, roughness: 0.22, metalness: 0.88
            });
            for (const s of [-1, 1]) {
                engine.draw('cone', p.x + rx * (0.36 * s) + fx * 0.05, ty + 0.96 * sh, p.z + rz * (0.36 * s) + fz * 0.05, -0.25, yaw, s * -0.32, 0.2, 0.65, 0.2, {
                    color: trimCol, emissive: trimCol, emissiveStrength: 2.2, unlit: true, castShadow: false
                });
                // Multi-blade angel energy wings (upper & lower pair)
                engine.draw('box', p.x + rx * (1.42 * s) - fx * 0.42, ty + 0.48, p.z + rz * (1.42 * s) - fz * 0.42, 0.18, yaw + s * -0.36, s * -0.38, 1.55, 0.12, 0.44, {
                    color: trimCol, emissive: trimCol, emissiveStrength: 2.2, alpha: 0.92, unlit: true, castShadow: false
                });
                engine.draw('box', p.x + rx * (1.18 * s) - fx * 0.52, ty + 0.08, p.z + rz * (1.18 * s) - fz * 0.52, 0.12, yaw + s * -0.5, s * -0.2, 1.15, 0.1, 0.36, {
                    color: [1.0, 0.96, 0.72], emissive: trimCol, emissiveStrength: 1.85, alpha: 0.8, unlit: true, castShadow: false
                });
                // Orbiting shoulder pylon bits
                const pyOff = Math.sin(globalTime * 4 + s) * 0.14;
                engine.draw('octa', p.x + rx * (1.1 * s) + fx * 0.4, ty + 0.72 + pyOff, p.z + rz * (1.1 * s) + fz * 0.4, globalTime * 2, yaw, 0, 0.34, 0.52, 0.34, {
                    color: trimCol, emissive: trimCol, emissiveStrength: 2.6, unlit: true, castShadow: false
                });
            }
            // Counter-rotating double energy halo
            engine.draw('torusThin', p.x - fx * 0.48, ty + 0.92, p.z - fz * 0.48, Math.PI * 0.5, yaw, globalTime * 1.8, 1.05, 1.05, 1.05, {
                color: trimCol, emissive: trimCol, emissiveStrength: 2.4, alpha: 0.88, unlit: true, additive: true, castShadow: false
            });
            engine.draw('torusThin', p.x - fx * 0.48, ty + 0.92, p.z - fz * 0.48, Math.PI * 0.5, yaw, -globalTime * 1.2, 0.68, 0.68, 0.68, {
                color: [1, 1, 1], emissive: trimCol, emissiveStrength: 2.0, alpha: 0.7, unlit: true, additive: true, castShadow: false
            });
            // Bright chest core & visor
            engine.draw('box', p.x + fx * 0.42, ty + 0.62 * sh, p.z + fz * 0.42, 0, yaw, 0, 0.54, 0.16, 0.18, {
                color: trimCol, emissive: trimCol, emissiveStrength: 2.7, unlit: true, castShadow: false
            });
            engine.draw('sphere', p.x + fx * 0.62, ty + 0.1, p.z + fz * 0.62, 0, yaw, 0, 0.46, 0.46, 0.25, {
                color: trimCol, emissive: trimCol, emissiveStrength: 2.8, unlit: true, castShadow: false
            });
        } else {
            // MK-I VANGUARD: Balanced bipedal assault frame
            engine.draw('box', p.x, ty, p.z, 0, yaw, 0, 1.18 * sw, 0.82 * sh, 1.08 * sw, {
                color: hitCol, roughness: 0.28, metalness: 0.65, rimColor: trimCol, rimStrength: 0.55
            });
            engine.draw('box', p.x + fx * 0.12, ty + 0.52 * sh, p.z + fz * 0.12, 0.15, yaw, 0, 0.72 * sw, 0.38 * sh, 0.68 * sw, {
                color: [0.14, 0.19, 0.28], roughness: 0.25, metalness: 0.85
            });
            engine.draw('box', p.x + fx * 0.42, ty + 0.52 * sh, p.z + fz * 0.42, 0.1, yaw, 0, 0.56 * sw, 0.14, 0.18, {
                color: trimCol, emissive: trimCol, emissiveStrength: 2.4, unlit: true, castShadow: false
            });
            engine.draw('sphere', p.x + fx * 0.52 * sw, ty + 0.05, p.z + fz * 0.52 * sw, 0, yaw, 0, 0.38, 0.38, 0.22, {
                color: trimCol, emissive: trimCol, emissiveStrength: 2.5, unlit: true, castShadow: false
            });
            for (const s of [-1, 1]) {
                engine.draw('box', p.x + rx * (0.76 * s * sw), ty + 0.18, p.z + rz * (0.76 * s * sw), 0, yaw, s * -0.18, 0.46 * sw, 0.46 * sh, 0.92 * sw, {
                    color: baseShoulder, roughness: 0.3, metalness: 0.78, rimColor: trimCol, rimStrength: 0.4
                });
                engine.draw('box', p.x + rx * (0.98 * s * sw), ty + 0.18, p.z + rz * (0.98 * s * sw), 0, yaw, s * -0.18, 0.08, 0.18, 0.72 * sw, {
                    color: trimCol, emissive: trimCol, emissiveStrength: 1.9, unlit: true, castShadow: false
                });
            }
        }

        // Twin Recoiling Plasma Cannons
        for (const s of [-1, 1]) {
            const rec = s < 0 ? p.recoilL : p.recoilR;
            const gx = p.x + rx * (0.82 * s) + fx * (0.55 - rec);
            const gz = p.z + rz * (0.82 * s) + fz * (0.55 - rec);
            engine.draw('box', gx, ty - 0.04, gz, 0, yaw, 0, 0.26, 0.26, 1.45, {
                color: [0.22, 0.28, 0.38], roughness: 0.28, metalness: 0.9
            });
            // Glowing barrel rail
            engine.draw('box', gx + fx * 0.22, ty + 0.08, gz + fz * 0.22, 0, yaw, 0, 0.1, 0.08, 1.05, {
                color: trimCol, emissive: trimCol, emissiveStrength: 2.1, unlit: true, castShadow: false
            });
        }

        // Back Jet Thrusters + Plumes
        const dashBoost = p.dashTimer > 0 ? 2.4 : 1.0;
        const plumeLen = (0.48 + 0.22 * Math.sin(globalTime * 42)) * dashBoost;
        for (const s of [-1, 1]) {
            const tx = p.x + rx * (0.34 * s) - fx * 0.65;
            const tz = p.z + rz * (0.34 * s) - fz * 0.65;
            engine.draw('box', tx, ty + 0.05, tz, 0, yaw, 0, 0.28, 0.36, 0.32, {
                color: [0.15, 0.2, 0.28], roughness: 0.35, metalness: 0.85
            });
            engine.draw('cone', tx - fx * (0.18 + plumeLen * 0.45), ty + 0.02, tz - fz * (0.18 + plumeLen * 0.45), -Math.PI * 0.5, yaw, 0, 0.24, plumeLen, 0.24, {
                color: [0.15, 0.92, 1.0], emissive: [0.1, 0.95, 1.0], emissiveStrength: 2.4, alpha: 0.85, unlit: true, additive: true, castShadow: false
            });
        }

        // Aiming laser sight removed for a cleaner view (reticle still shows exact aim point)

        // Muzzle Flash Orb + Dynamic Light
        if (p.muzzleFlash > 0) {
            engine.draw('sphereLow', p.muzzleX, ty, p.muzzleZ, 0, 0, 0, 0.85, 0.85, 0.85, {
                color: [0.65, 1.0, 1.0], emissive: [0.25, 0.98, 1.0], emissiveStrength: 3.4, alpha: 0.9, unlit: true, additive: true, castShadow: false
            });
            engine.addLight(p.muzzleX, ty + 0.4, p.muzzleZ, 0.2, 0.95, 1.0, 3.8, 11);
        }

        // Shield Bubble Shimmer on hit
        if (p.shieldFlash > 0) {
            const a = (p.shieldFlash / 0.35) * 0.55;
            engine.draw('sphere', p.x, ty, p.z, 0, 0, 0, 2.7, 2.7, 2.7, {
                color: [0.15, 0.88, 1.0], emissive: [0.1, 0.88, 1.0], emissiveStrength: 2.0, alpha: a, unlit: true, additive: true, castShadow: false
            });
        }

        // Mech ambient cyan light
        engine.addLight(p.x, ty + 1.0, p.z, trimCol[0], trimCol[1], trimCol[2], 1.55, 8.5);

        // Dash Afterimages
        for (const ai of afterimages) {
            const a = (ai.life / ai.maxLife) * 0.42;
            engine.draw('box', ai.x, MECH_Y, ai.z, 0, ai.yaw, 0, 1.15, 0.95, 1.05, {
                color: [0.0, 0.9, 1.0], emissive: [0.0, 0.95, 1.0], emissiveStrength: 2.2, alpha: a, unlit: true, additive: true, castShadow: false
            });
        }
    }

    function renderEnemies() {
        for (const e of enemies) {
            const bob = Math.sin(globalTime * 5 + e.bobPhase) * 0.14;
            const scaleIn = 1.0 - Math.max(0, e.spawnAnim / 0.45) * 0.65;
            const flash = e.flashTimer > 0;
            const cryo = e.cryoTimer > 0;
            const fx = Math.sin(e.yaw), fz = Math.cos(e.yaw);
            const rx = Math.cos(e.yaw), rz = -Math.sin(e.yaw);

            // Contact shadow
            engine.draw('disc', e.x, 0.03, e.z, 0, 0, 0, e.r * 1.15, 1, e.r * 1.15, {
                color: [0, 0, 0], alpha: 0.42, unlit: true, castShadow: false
            });

            if (e.kind === 'drone') {
                // Detailed Crimson Swarm Interceptor
                const bodyCol = flash ? [1, 1, 1] : cryo ? [0.22, 0.65, 1.0] : [0.82, 0.08, 0.16];
                const eyeCol = flash ? [1, 1, 1] : (e.alerted ? [1.0, 0.85, 0.12] : [1.0, 0.52, 0.18]);
                const ey = e.y + bob;
                engine.draw('octa', e.x, ey, e.z, 0.22, e.yaw, 0, 1.18 * scaleIn, 0.74 * scaleIn, 1.42 * scaleIn, {
                    color: bodyCol, emissive: flash ? [1,1,1] : [0.55, 0.04, 0.08], emissiveStrength: 1.0, roughness: 0.26, metalness: 0.82, rimColor: [1.0, 0.22, 0.3], rimStrength: 0.65
                });
                // Dorsal sensor fin
                engine.draw('box', e.x - fx * 0.2, ey + 0.42 * scaleIn, e.z - fz * 0.2, -0.35, e.yaw, 0, 0.12 * scaleIn, 0.44 * scaleIn, 0.62 * scaleIn, {
                    color: [0.16, 0.14, 0.2], roughness: 0.3, metalness: 0.88
                });
                // Forward mandibles + side jet pods + thruster glow
                for (const s of [-1, 1]) {
                    engine.draw('box', e.x + rx * (0.34 * s) + fx * 0.62, ey - 0.08, e.z + rz * (0.34 * s) + fz * 0.62, 0, e.yaw + s * 0.18, 0, 0.14 * scaleIn, 0.16 * scaleIn, 0.68 * scaleIn, {
                        color: [0.22, 0.14, 0.18], roughness: 0.28, metalness: 0.9
                    });
                    engine.draw('box', e.x + rx * (0.72 * s), ey, e.z + rz * (0.72 * s), 0, e.yaw + s * -0.45, s * 0.22, 0.58 * scaleIn, 0.14, 0.9 * scaleIn, {
                        color: [0.14, 0.15, 0.22], roughness: 0.3, metalness: 0.88
                    });
                    engine.draw('sphereLow', e.x + rx * (0.64 * s) - fx * 0.46, ey, e.z + rz * (0.64 * s) - fz * 0.46, 0, 0, 0, 0.22 * scaleIn, 0.22 * scaleIn, 0.28 * scaleIn, {
                        color: [1.0, 0.55, 0.1], emissive: [1.0, 0.42, 0.08], emissiveStrength: 2.2, unlit: true, additive: true, castShadow: false
                    });
                }
                // Dark visor socket + bright optic eye
                engine.draw('box', e.x + fx * 0.45, ey + 0.08, e.z + fz * 0.45, 0, e.yaw, 0, 0.52 * scaleIn, 0.28 * scaleIn, 0.24 * scaleIn, {
                    color: [0.06, 0.06, 0.1], roughness: 0.2, metalness: 0.9
                });
                engine.draw('sphereLow', e.x + fx * 0.55, ey + 0.08, e.z + fz * 0.55, 0, 0, 0, 0.34 * scaleIn, 0.34 * scaleIn, 0.34 * scaleIn, {
                    color: eyeCol, emissive: eyeCol, emissiveStrength: 2.6, unlit: true, castShadow: false
                });
            } else if (e.kind === 'sniper') {
                // Detailed Violet Rail-Assassin Turret
                const bodyCol = flash ? [1, 1, 1] : cryo ? [0.38, 0.72, 1.0] : [0.52, 0.1, 0.78];
                const accent = [1.0, 0.2, 0.96];
                const ey = e.y + 0.18 + bob * 0.6;
                engine.draw('cylinder', e.x, ey, e.z, 0, e.yaw, 0, 1.28 * scaleIn, 1.1 * scaleIn, 1.28 * scaleIn, {
                    color: bodyCol, roughness: 0.3, metalness: 0.8, rimColor: accent, rimStrength: 0.6
                });
                // Rear stabilizer fins
                for (const s of [-1, 1]) {
                    engine.draw('box', e.x + rx * (0.68 * s) - fx * 0.42, ey + 0.22, e.z + rz * (0.68 * s) - fz * 0.42, 0.2, e.yaw + s * 0.35, s * -0.25, 0.2 * scaleIn, 0.92 * scaleIn, 0.52 * scaleIn, {
                        color: [0.18, 0.14, 0.28], roughness: 0.3, metalness: 0.88
                    });
                }
                // Long rail barrel + glowing charge coil rings
                engine.draw('box', e.x + fx * 1.05, ey + 0.12, e.z + fz * 1.05, 0, e.yaw, 0, 0.28 * scaleIn, 0.3 * scaleIn, 1.95 * scaleIn, {
                    color: [0.2, 0.22, 0.32], roughness: 0.24, metalness: 0.92
                });
                for (const co of [0.75, 1.28, 1.65]) {
                    engine.draw('torusThin', e.x + fx * co, ey + 0.12, e.z + fz * co, Math.PI * 0.5, e.yaw, 0, 0.26 * scaleIn, 0.26 * scaleIn, 0.26 * scaleIn, {
                        color: accent, emissive: accent, emissiveStrength: 2.2, unlit: true, castShadow: false
                    });
                }
                engine.draw('sphereLow', e.x + fx * 1.95, ey + 0.12, e.z + fz * 1.95, 0, 0, 0, 0.34, 0.34, 0.34, {
                    color: accent, emissive: accent, emissiveStrength: 2.8, unlit: true, castShadow: false
                });
                if (e.aimTimer > 0) {
                    const charge = 1 - e.aimTimer / e.aimDuration;
                    const thick = 0.05 + (1 - charge) * 0.16;
                    engine.drawBeam(e.x + fx * 1.7, ey + 0.12, e.z + fz * 1.7, e.aimX, 0.9, e.aimZ, thick, accent, 1.8 + charge * 2.2, 0.45 + charge * 0.55, true);
                }
            } else if (e.kind === 'brute') {
                // Detailed Heavy Aegis Juggernaut
                const bodyCol = flash ? [1, 1, 1] : cryo ? [0.35, 0.72, 1.0] : [0.85, 0.38, 0.08];
                const accent = [1.0, 0.62, 0.12];
                // Heavy steel legs/treads
                for (const s of [-1, 1]) {
                    engine.draw('box', e.x + rx * (0.72 * s), 0.42, e.z + rz * (0.72 * s), 0, e.yaw, 0, 0.55 * scaleIn, 0.84, 1.55 * scaleIn, {
                        color: [0.16, 0.16, 0.2], roughness: 0.45, metalness: 0.85
                    });
                    // Shoulder armor & exhaust stack
                    engine.draw('box', e.x + rx * (1.1 * s), e.y + 0.35, e.z + rz * (1.1 * s), 0, e.yaw, s * -0.15, 0.62 * scaleIn, 0.95 * scaleIn, 1.35 * scaleIn, {
                        color: [0.28, 0.2, 0.14], roughness: 0.38, metalness: 0.86
                    });
                    engine.draw('cylinder', e.x + rx * (0.68 * s) - fx * 0.65, e.y + 0.92, e.z + rz * (0.68 * s) - fz * 0.65, 0, 0, 0, 0.28, 0.75, 0.28, {
                        color: [0.18, 0.18, 0.22], roughness: 0.35, metalness: 0.9
                    });
                }
                engine.draw('box', e.x, e.y, e.z, 0, e.yaw, 0, 1.82 * scaleIn, 1.48 * scaleIn, 1.65 * scaleIn, {
                    color: bodyCol, roughness: 0.34, metalness: 0.8, rimColor: accent, rimStrength: 0.5
                });
                // Wide glowing front energy shield + solid frame edges
                engine.draw('box', e.x + fx * 1.05, e.y + 0.05, e.z + fz * 1.05, 0, e.yaw, 0, 2.32 * scaleIn, 1.28 * scaleIn, 0.18 * scaleIn, {
                    color: accent, emissive: accent, emissiveStrength: 1.55, alpha: 0.52, unlit: true, additive: true, castShadow: false
                });
                engine.draw('box', e.x + fx * 1.05, e.y + 0.68, e.z + fz * 1.05, 0, e.yaw, 0, 2.36 * scaleIn, 0.14, 0.22, {
                    color: accent, emissive: accent, emissiveStrength: 2.3, unlit: true, castShadow: false
                });
                engine.draw('box', e.x + fx * 0.82, e.y + 0.42, e.z + fz * 0.82, 0, e.yaw, 0, 0.95 * scaleIn, 0.22, 0.2, {
                    color: [1.0, 0.92, 0.2], emissive: [1.0, 0.85, 0.15], emissiveStrength: 2.4, unlit: true, castShadow: false
                });
            } else if (e.kind === 'mortar') {
                // Detailed Siege Tripod Mortar Walker
                const bodyCol = flash ? [1, 1, 1] : cryo ? [0.38, 0.74, 1.0] : [0.58, 0.52, 0.16];
                const accent = [1.0, 0.88, 0.22];
                // 3 splayed mechanical legs
                for (let k = 0; k < 3; k++) {
                    const la = e.yaw + (k / 3) * Math.PI * 2;
                    const lx = Math.sin(la), lz = Math.cos(la);
                    engine.draw('box', e.x + lx * 0.95, 0.46, e.z + lz * 0.95, 0.48, la, 0, 0.34, 1.15, 0.34, {
                        color: [0.22, 0.22, 0.2], roughness: 0.42, metalness: 0.85
                    });
                }
                engine.draw('cylinder', e.x, 0.85, e.z, 0, e.yaw, 0, 1.92 * scaleIn, 0.88, 1.92 * scaleIn, {
                    color: bodyCol, roughness: 0.38, metalness: 0.8
                });
                // Side glowing ammo drum
                engine.draw('cylinder', e.x + rx * 1.02, 1.02, e.z + rz * 1.02, Math.PI * 0.5, e.yaw, 0, 0.65, 0.65, 0.65, {
                    color: accent, emissive: accent, emissiveStrength: 1.7, unlit: true, castShadow: false
                });
                // Angled heavy mortar tube + glowing lip ring
                engine.draw('cylinder', e.x, 1.72, e.z, -0.52, e.yaw, 0, 0.76 * scaleIn, 1.55 * scaleIn, 0.76 * scaleIn, {
                    color: [0.2, 0.22, 0.26], roughness: 0.28, metalness: 0.92
                });
                engine.draw('torusThin', e.x + fx * 0.36, 2.35, e.z + fz * 0.36, -0.52, e.yaw, 0, 0.44, 0.44, 0.44, {
                    color: accent, emissive: accent, emissiveStrength: 2.3, unlit: true, castShadow: false
                });
                engine.draw('ring', e.x, 0.12, e.z, 0, 0, 0, 1.28 * scaleIn, 1, 1.28 * scaleIn, {
                    color: accent, emissive: accent, emissiveStrength: 1.5, alpha: 0.5, unlit: true, additive: true, castShadow: false
                });
            } else if (e.kind === 'titan') {
                // Massive Detailed OMEGA TITAN Boss Dreadnought
                const p2 = e.phase === 2;
                const bodyCol = flash ? [1, 1, 1] : cryo ? [0.4, 0.65, 1.0] : (p2 ? [0.45, 0.08, 0.08] : [0.24, 0.1, 0.16]);
                const coreCol = p2 ? [1.0, 0.68, 0.12] : [1.0, 0.18, 0.22];
                const by = 2.1 + Math.sin(globalTime * 2.8) * 0.18;

                // Armored dreadnought legs
                for (const s of [-1, 1]) {
                    engine.draw('box', e.x + rx * (1.35 * s), 0.78, e.z + rz * (1.35 * s), 0, e.yaw, 0, 1.1, 1.55, 1.9, {
                        color: [0.14, 0.12, 0.18], roughness: 0.38, metalness: 0.88
                    });
                }
                engine.draw('box', e.x, by, e.z, 0, e.yaw, 0, 3.8 * scaleIn, 2.9 * scaleIn, 3.6 * scaleIn, {
                    color: bodyCol, roughness: 0.32, metalness: 0.85, rimColor: coreCol, rimStrength: 0.85
                });
                // Dorsal crown crest fins
                for (const s of [-1, 0, 1]) {
                    engine.draw('cone', e.x + rx * (s * 1.15) - fx * 0.5, by + 2.05, e.z + rz * (s * 1.15) - fz * 0.5, -0.2, e.yaw, 0, 0.62, 1.45, 0.62, {
                        color: coreCol, emissive: coreCol, emissiveStrength: 2.0, unlit: true, castShadow: false
                    });
                }
                for (const s of [-1, 1]) {
                    engine.draw('box', e.x + rx * (2.55 * s), by + 0.55, e.z + rz * (2.55 * s), 0, e.yaw, s * -0.1, 1.45, 1.9, 2.6, {
                        color: [0.16, 0.14, 0.22], roughness: 0.3, metalness: 0.9, rimColor: coreCol, rimStrength: 0.55
                    });
                    engine.draw('cylinder', e.x + rx * (2.55 * s) + fx * 1.9, by + 0.1, e.z + rz * (2.55 * s) + fz * 1.9, Math.PI * 0.5, e.yaw, 0, 0.72, 2.6, 0.72, {
                        color: [0.24, 0.22, 0.28], roughness: 0.25, metalness: 0.95
                    });
                    engine.draw('sphereLow', e.x + rx * (2.55 * s) + fx * 3.25, by + 0.1, e.z + rz * (2.55 * s) + fz * 3.25, 0, 0, 0, 0.52, 0.52, 0.52, {
                        color: coreCol, emissive: coreCol, emissiveStrength: 2.6, unlit: true, castShadow: false
                    });
                }
                engine.draw('sphere', e.x + fx * 1.82, by + 0.2, e.z + fz * 1.82, 0, 0, 0, 1.72, 1.72, 1.05, {
                    color: coreCol, emissive: coreCol, emissiveStrength: 3.0, unlit: true, castShadow: false
                });
                engine.draw('torusThin', e.x, by + 0.3, e.z, globalTime * 1.2, globalTime * 0.8, 0, 3.45, 3.45, 3.45, {
                    color: coreCol, emissive: coreCol, emissiveStrength: 2.2, alpha: 0.78, unlit: true, additive: true, castShadow: false
                });
                engine.draw('torusThin', e.x, by + 0.3, e.z, -globalTime * 0.9, 0.7, globalTime * 1.1, 3.92, 3.92, 3.92, {
                    color: [1.0, 0.85, 0.2], emissive: [1.0, 0.82, 0.18], emissiveStrength: 1.8, alpha: 0.52, unlit: true, additive: true, castShadow: false
                });
                engine.addLight(e.x + fx * 1.5, by + 0.5, e.z + fz * 1.5, coreCol[0], coreCol[1], coreCol[2], p2 ? 4.2 : 3.0, 16);
            }

            // Update mini floating enemy health bar
            if (e.hpEl) {
                const proj = engine.projectToScreen(e.x, e.y + (e.kind === 'brute' ? 1.55 : 1.15), e.z);
                if (proj && e.hp < e.maxHp) {
                    e.hpEl.style.display = 'block';
                    e.hpEl.style.transform = `translate(${proj.x}px, ${proj.y}px) translate(-50%, -50%)`;
                    e.hpEl.firstChild.style.width = `${clamp(e.hp / e.maxHp, 0, 1) * 100}%`;
                } else {
                    e.hpEl.style.display = 'none';
                }
            }
        }
    }

    function renderFX() {
        // Bullets (player elongated cyan plasma + enemy glowing orbs)
        let bLightCount = 0;
        for (const b of bullets) {
            if (b.isEnemy) {
                const s = 0.6 * (b.size || 1);
                engine.draw('sphereLow', b.x, b.y, b.z, 0, 0, 0, s, s, s, {
                    color: [1, 0.92, 0.88], emissive: b.color, emissiveStrength: 2.8, unlit: true, castShadow: false
                });
                if (bLightCount < 3) {
                    engine.addLight(b.x, b.y, b.z, b.color[0], b.color[1], b.color[2], 1.2, 5.5);
                    bLightCount++;
                }
            } else {
                const s = b.size || 1;
                engine.draw('box', b.x, b.y, b.z, 0, b.yaw, 0, 0.19 * s, 0.18 * s, 1.35 * s, {
                    color: [0.85, 1.0, 1.0], emissive: b.color, emissiveStrength: 3.1, unlit: true, castShadow: false
                });
            }
        }

        // Player projected blast waves (Vanguard [Q])
        for (const bw of blastWaves) {
            const a = clamp(bw.life / bw.maxLife, 0, 1);
            engine.draw('box', bw.x, MECH_Y, bw.z, 0, bw.yaw, 0, bw.r * 2.0, 1.15, 0.72, {
                color: [0.85, 1.0, 1.0], emissive: bw.color, emissiveStrength: 3.1, alpha: a * 0.85, unlit: true, additive: true, castShadow: false
            });
            engine.draw('ring', bw.x, 0.14, bw.z, 0, 0, 0, bw.r, 1, bw.r, {
                color: bw.color, emissive: bw.color, emissiveStrength: 2.3, alpha: a * 0.75, unlit: true, additive: true, castShadow: false
            });
            engine.addLight(bw.x, 1.4, bw.z, bw.color[0], bw.color[1], bw.color[2], 3.2 * a, 9.5);
        }

        // Player mortar salvo (Bastion [Q])
        for (const pm of playerMortars) {
            const p = clamp(pm.t / pm.duration, 0, 1);
            engine.draw('sphereLow', pm.x, pm.y, pm.z, 0, 0, 0, 0.85, 0.85, 0.85, {
                color: [1.0, 0.96, 0.6], emissive: [1.0, 0.62, 0.12], emissiveStrength: 3.0, unlit: true, castShadow: false
            });
            engine.draw('ring', pm.tx, 0.08, pm.tz, 0, 0, 0, pm.r, 1, pm.r, {
                color: [1.0, 0.68, 0.12], emissive: [1.0, 0.62, 0.12], emissiveStrength: 2.2, alpha: 0.75, unlit: true, additive: true, castShadow: false
            });
            engine.draw('disc', pm.tx, 0.07, pm.tz, 0, 0, 0, pm.r * p, 1, pm.r * p, {
                color: [1.0, 0.62, 0.1], emissive: [1.0, 0.55, 0.08], emissiveStrength: 1.5, alpha: 0.22 + p * 0.28, unlit: true, additive: true, castShadow: false
            });
        }

        // Mortar shells + ground target reticles
        for (const m of mortars) {
            const p = clamp(m.t / m.duration, 0, 1);
            engine.draw('sphereLow', m.x, m.y, m.z, 0, 0, 0, 0.72, 0.72, 0.72, {
                color: [1.0, 0.95, 0.6], emissive: [1.0, 0.55, 0.08], emissiveStrength: 2.8, unlit: true, castShadow: false
            });
            engine.draw('ring', m.tx, 0.06, m.tz, 0, 0, 0, m.r, 1, m.r, {
                color: [1.0, 0.3, 0.1], emissive: [1.0, 0.3, 0.1], emissiveStrength: 2.0, alpha: 0.75, unlit: true, additive: true, castShadow: false
            });
            engine.draw('disc', m.tx, 0.05, m.tz, 0, 0, 0, m.r * p, 1, m.r * p, {
                color: [1.0, 0.38, 0.08], emissive: [1.0, 0.32, 0.08], emissiveStrength: 1.4, alpha: 0.28 + p * 0.22, unlit: true, additive: true, castShadow: false
            });
        }

        // Telegraphs (Titan slams & shockwave rings)
        for (const t of telegraphs) {
            if (t.kind === 'ringfx') {
                const a = clamp(t.life / t.maxLife, 0, 1);
                engine.draw('ring', t.x, 0.12, t.z, 0, 0, 0, t.r, 1, t.r, {
                    color: t.color, emissive: t.color, emissiveStrength: 2.4, alpha: a * 0.9, unlit: true, additive: true, castShadow: false
                });
            } else if (t.kind === 'slam') {
                const p = clamp(t.t / t.duration, 0, 1);
                engine.draw('ring', t.x, 0.08, t.z, 0, 0, 0, t.r, 1, t.r, {
                    color: [1.0, 0.22, 0.08], emissive: [1.0, 0.22, 0.08], emissiveStrength: 2.5, alpha: 0.85, unlit: true, additive: true, castShadow: false
                });
                engine.draw('disc', t.x, 0.07, t.z, 0, 0, 0, t.r * p, 1, t.r * p, {
                    color: [1.0, 0.25, 0.06], emissive: [1.0, 0.25, 0.06], emissiveStrength: 1.6, alpha: 0.2 + p * 0.38, unlit: true, additive: true, castShadow: false
                });
            }
        }

        // Overdrive Nova expanding wall + ring
        if (nova.active) {
            const fade = clamp(1 - nova.radius / nova.maxRadius, 0, 1);
            engine.draw('torusThin', nova.x, 0.55, nova.z, 0, 0, 0, nova.radius, 3.2, nova.radius, {
                color: [0.2, 0.96, 1.0], emissive: [0.1, 0.95, 1.0], emissiveStrength: 3.8, alpha: fade * 0.95, unlit: true, additive: true, castShadow: false
            });
            engine.draw('ring', nova.x, 0.16, nova.z, 0, 0, 0, nova.radius, 1, nova.radius, {
                color: [0.2, 0.96, 1.0], emissive: [0.05, 0.92, 1.0], emissiveStrength: 3.0, alpha: fade * 0.7, unlit: true, additive: true, castShadow: false
            });
            engine.addLight(nova.x, 2.2, nova.z, 0.15, 0.95, 1.0, 5.5 * fade, nova.radius + 10);
        }

        // Pickups (tier-scaled spinning Gold Coins + Health & Armor drops)
        for (const pk of pickups) {
            const py = 0.68 + Math.sin(globalTime * 4.5 + pk.phase) * 0.2;
            const sc = pk.scale || 1.0;
            if (pk.kind === 'coin') {
                const col = [1.0, 0.84, 0.16];
                engine.draw('cylinder', pk.x, py, pk.z, Math.PI * 0.5, globalTime * 4.2 + pk.phase, 0, 0.78 * sc, 0.15 * Math.max(0.75, sc), 0.78 * sc, {
                    color: [1.0, 0.78, 0.1], emissive: col, emissiveStrength: 2.05, roughness: 0.2, metalness: 0.92, castShadow: false
                });
                engine.draw('ringThin', pk.x, 0.08, pk.z, 0, 0, 0, 0.66 * sc, 1, 0.66 * sc, {
                    color: col, emissive: col, emissiveStrength: 1.5, alpha: 0.6, unlit: true, additive: true, castShadow: false
                });
            } else if (pk.kind === 'armor') {
                const col = [0.28, 0.78, 1.0];
                engine.draw('box', pk.x, py, pk.z, 0.35, globalTime * 2.8 + pk.phase, 0.35, 0.62, 0.72, 0.28, {
                    color: [0.45, 0.88, 1.0], emissive: col, emissiveStrength: 2.1, roughness: 0.25, metalness: 0.9, castShadow: false
                });
                engine.draw('ringThin', pk.x, 0.08, pk.z, 0, 0, 0, 0.8, 1, 0.8, {
                    color: col, emissive: col, emissiveStrength: 1.6, alpha: 0.7, unlit: true, additive: true, castShadow: false
                });
            } else {
                const col = pk.kind === 'heal' ? [0.18, 1.0, 0.52]
                          : pk.kind === 'od' ? [0.08, 0.92, 1.0]
                          : [1.0, 0.86, 0.2];
                engine.draw('octa', pk.x, py, pk.z, 0, globalTime * 3.0 + pk.phase, 0, 0.65, 0.85, 0.65, {
                    color: col, emissive: col, emissiveStrength: 2.3, unlit: true, castShadow: false
                });
                engine.draw('ringThin', pk.x, 0.08, pk.z, 0, 0, 0, 0.75, 1, 0.75, {
                    color: col, emissive: col, emissiveStrength: 1.5, alpha: 0.65, unlit: true, additive: true, castShadow: false
                });
            }
        }

        // Lightning / arc beams
        for (const bm of beams) {
            const a = clamp(bm.life / bm.maxLife, 0, 1);
            engine.drawBeam(bm.x1, bm.y1, bm.z1, bm.x2, bm.y2, bm.z2, bm.thickness * a, bm.color, 3.0, a, true);
        }

        // Particles (sparks & debris)
        for (const p of particles) {
            const a = clamp(p.life / 0.35, 0, 1);
            const s = p.size * (0.35 + a * 0.65);
            engine.draw('box', p.x, p.y, p.z, p.rx, p.ry, 0, s, s, s, {
                color: p.color, emissive: p.glow ? p.color : [0, 0, 0], emissiveStrength: 2.2, alpha: a, unlit: p.glow, additive: p.glow, castShadow: false
            });
        }
    }

    // -------- Main Loop --------
    let lastTs = performance.now();
    function frame(ts) {
        const rawDt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
        lastTs = ts;

        update(rawDt);

        engine.camPos[0] = camPos[0];
        engine.camPos[1] = camPos[1];
        engine.camPos[2] = camPos[2];
        engine.camTarget[0] = camLook[0];
        engine.camTarget[1] = camLook[1];
        engine.camTarget[2] = camLook[2];

        engine.beginFrame();
        renderArena();
        renderMech();
        renderEnemies();
        renderFX();
        engine.render();

        requestAnimationFrame(frame);
    }

    // -------- Cloud Account, Save Sync & Global Leaderboard --------
    function updateCloudUI() {
        const u = cloud.getUser();
        if (u) {
            dom.titleAccountBtn.textContent = `PILOT: ${u.username.toUpperCase()}`;
            dom.titleAccountBtn.classList.add('active');
            dom.titleCloudStatus.textContent = `SIGNED IN AS ${u.username.toUpperCase()} • AUTO-SAVE ACTIVE`;
            dom.authFormView.classList.add('hidden');
            dom.authProfileView.classList.remove('hidden');
            dom.profName.textContent = u.username.toUpperCase();
            dom.profScore.textContent = formatNum(bestScore);
            dom.profWave.textContent = String(bestWave);
            dom.profKills.textContent = formatNum(totalKills);
        } else {
            dom.titleAccountBtn.textContent = 'SIGN IN / ACCOUNT';
            dom.titleAccountBtn.classList.remove('active');
            dom.titleCloudStatus.textContent = 'GUEST MODE • SIGN IN TO SAVE & RANK';
            dom.authFormView.classList.remove('hidden');
            dom.authProfileView.classList.add('hidden');
        }
    }

    function applyCloudSave(row) {
        if (!row) return;
        if (Array.isArray(row.unlocked_mechs)) {
            row.unlocked_mechs.forEach(id => { if (MECHS.some(m => m.id === id)) unlockedMechs.add(id); });
            localStorage.setItem('omega_unlocked_mechs', JSON.stringify([...unlockedMechs]));
        }
        if (Array.isArray(row.unlocked_skins)) {
            row.unlocked_skins.forEach(id => { if (SKINS.some(s => s.id === id)) unlockedSkins.add(id); });
            localStorage.setItem('omega_unlocked_skins', JSON.stringify([...unlockedSkins]));
        }
        if (row.mech_levels && typeof row.mech_levels === 'object') {
            for (const m of MECHS) {
                const cloudLv = Math.max(1, Math.min(5, Number(row.mech_levels[m.id] || 1)));
                mechLevels[m.id] = Math.max(getMechLevel(m.id), cloudLv);
            }
            localStorage.setItem('omega_mech_levels', JSON.stringify(mechLevels));
        }
        if (row.selected_mech && unlockedMechs.has(row.selected_mech)) {
            selectedMechId = row.selected_mech;
            localStorage.setItem('omega_selected_mech', selectedMechId);
        }
        if (row.selected_skin && unlockedSkins.has(row.selected_skin)) {
            selectedSkinId = row.selected_skin;
            localStorage.setItem('omega_selected_skin', selectedSkinId);
        }
        if (Number(row.best_score || 0) > bestScore) {
            bestScore = Number(row.best_score);
            localStorage.setItem('omega_protocol_best', String(bestScore));
        }
        if (Number(row.best_wave || 1) > bestWave) {
            bestWave = Number(row.best_wave);
            localStorage.setItem('omega_best_wave', String(bestWave));
        }
        if (Number(row.total_kills || 0) > totalKills) {
            totalKills = Number(row.total_kills);
            localStorage.setItem('omega_total_kills', String(totalKills));
        }
        dom.bestText.textContent = `BEST ${String(bestScore).padStart(7, '0')}`;
        updateCloudUI();
    }

    async function syncCloudNow() {
        if (!cloud.isLoggedIn() || isGodMode()) return false;
        try {
            await cloud.pushSave({
                best_score: bestScore,
                best_wave: bestWave,
                total_kills: totalKills,
                unlocked_mechs: [...unlockedMechs],
                mech_levels: mechLevels,
                selected_mech: selectedMechId,
                unlocked_skins: [...unlockedSkins],
                selected_skin: selectedSkinId
            });
            if (bestScore > 0 || bestWave > 1) {
                await cloud.pushLeaderboard({
                    best_score: bestScore,
                    best_wave: bestWave,
                    total_kills: totalKills,
                    mech_name: getCurrentMech().name
                });
            }
            return true;
        } catch (_) {
            return false;
        }
    }

    function openAccountModal() {
        dom.authMsg.textContent = '';
        dom.authMsg.className = 'auth-msg';
        dom.profMsg.textContent = '';
        updateCloudUI();
        dom.accountOverlay.classList.remove('hidden');
    }

    async function openLeaderboardModal() {
        dom.lbOverlay.classList.remove('hidden');
        dom.lbList.innerHTML = '<div style="padding:20px; text-align:center; font-family:var(--font-mono); color:#8fcfff;">LOADING GLOBAL RANKINGS...</div>';
        try {
            const rows = await cloud.fetchLeaderboard(50);
            const myId = cloud.getUser() ? cloud.getUser().id : null;
            let html = '<div class="lb-row head"><div>#</div><div>PILOT</div><div>SCORE</div><div>WAVE</div><div class="lb-mech-col">MECH</div></div>';
            if (!rows || rows.length === 0) {
                html += '<div style="padding:24px; text-align:center; font-family:var(--font-mono); color:#9dc7ea;">NO RANKED PILOTS YET — BE THE FIRST!</div>';
                dom.lbSub.textContent = 'TOP 50 PILOTS WORLDWIDE';
            } else {
                let myRank = -1;
                rows.forEach((r, i) => {
                    const rank = i + 1;
                    if (myId && r.user_id === myId) myRank = rank;
                    const cls = rank <= 3 ? `lb-rank-${rank}` : '';
                    const safeName = String(r.username || 'PILOT').replace(/[<>&"]/g, '');
                    const safeMech = String(r.mech_name || 'VANGUARD').replace(/[<>&"]/g, '').replace('MK-I ', '').replace('RX-9 ', '').replace('BR-7 ', '').replace('OM-X ', '');
                    html += `<div class="lb-row${myId && r.user_id === myId ? ' me' : ''}">
                        <div class="${cls}">${rank}</div>
                        <div class="${cls}">${safeName}</div>
                        <div style="color:#ffd83d; font-weight:700;">${formatNum(r.best_score)}</div>
                        <div>W${r.best_wave}</div>
                        <div class="lb-mech-col" style="color:#8dc2e8; font-size:10px;">${safeMech}</div>
                    </div>`;
                });
                dom.lbSub.textContent = myRank > 0 ? `YOUR GLOBAL RANK: #${myRank} OF ${rows.length}` : 'TOP 50 PILOTS WORLDWIDE';
            }
            dom.lbList.innerHTML = html;
        } catch (_) {
            dom.lbList.innerHTML = '<div style="padding:20px; text-align:center; font-family:var(--font-mono); color:#ff6b81;">COULD NOT REACH LEADERBOARD (OFFLINE?)</div>';
        }
    }

    // Bind Account & Leaderboard UI
    dom.titleAccountBtn.addEventListener('click', openAccountModal);
    dom.pauseAccountBtn.addEventListener('click', openAccountModal);
    dom.titleLbBtn.addEventListener('click', openLeaderboardModal);
    dom.pauseLbBtn.addEventListener('click', openLeaderboardModal);
    dom.goLbBtn.addEventListener('click', openLeaderboardModal);
    dom.lbRefreshBtn.addEventListener('click', openLeaderboardModal);
    dom.accountCloseBtn.addEventListener('click', () => dom.accountOverlay.classList.add('hidden'));
    dom.lbCloseBtn.addEventListener('click', () => dom.lbOverlay.classList.add('hidden'));
    const openDaily = () => { renderDailyModal(); dom.dailyOverlay.classList.remove('hidden'); };
    dom.dailyBtn.addEventListener('click', openDaily);
    dom.titleDailyBtn.addEventListener('click', openDaily);
    dom.goDailyBtn.addEventListener('click', openDaily);
    dom.dailyCloseBtn.addEventListener('click', () => dom.dailyOverlay.classList.add('hidden'));
    dom.reviveBtn.addEventListener('click', revivePlayer);

    dom.authTabIn.addEventListener('click', () => {
        authMode = 'signin';
        dom.authTabIn.classList.add('active');
        dom.authTabUp.classList.remove('active');
        dom.authName.classList.add('hidden');
        dom.authSubmitBtn.textContent = 'SIGN IN';
        dom.authMsg.textContent = '';
    });
    dom.authTabUp.addEventListener('click', () => {
        authMode = 'signup';
        dom.authTabUp.classList.add('active');
        dom.authTabIn.classList.remove('active');
        dom.authName.classList.remove('hidden');
        dom.authSubmitBtn.textContent = 'CREATE ACCOUNT';
        dom.authMsg.textContent = '';
    });
    dom.authSubmitBtn.addEventListener('click', async () => {
        dom.authMsg.className = 'auth-msg';
        dom.authMsg.textContent = 'CONNECTING...';
        dom.authSubmitBtn.disabled = true;
        try {
            if (authMode === 'signup') {
                const res = await cloud.signUp(dom.authEmail.value, dom.authPass.value, dom.authName.value);
                if (res.needsConfirm) {
                    dom.authMsg.className = 'auth-msg ok';
                    dom.authMsg.textContent = 'Account created! Check your email to confirm, then sign in.';
                    return;
                }
            } else {
                await cloud.signIn(dom.authEmail.value, dom.authPass.value);
            }
            const existing = await cloud.fetchSave().catch(() => null);
            if (existing) applyCloudSave(existing);
            await syncCloudNow();
            updateCloudUI();
            dom.profMsg.textContent = 'CLOUD SYNCED & READY!';
        } catch (err) {
            dom.authMsg.className = 'auth-msg';
            dom.authMsg.textContent = err.message || 'Authentication error.';
        } finally {
            dom.authSubmitBtn.disabled = false;
        }
    });
    dom.profSaveBtn.addEventListener('click', async () => {
        dom.profMsg.textContent = 'SAVING...';
        const ok = await syncCloudNow();
        dom.profMsg.className = ok ? 'auth-msg ok' : 'auth-msg';
        dom.profMsg.textContent = ok ? 'SAVED TO CLOUD & RANK UPDATED!' : 'SAVE FAILED (OR GOD MODE ACTIVE).';
    });
    dom.profLoadBtn.addEventListener('click', async () => {
        dom.profMsg.textContent = 'LOADING...';
        try {
            const row = await cloud.fetchSave();
            if (row) {
                applyCloudSave(row);
                dom.profMsg.className = 'auth-msg ok';
                dom.profMsg.textContent = 'CLOUD SAVE LOADED!';
            } else {
                dom.profMsg.className = 'auth-msg';
                dom.profMsg.textContent = 'NO CLOUD SAVE FOUND YET.';
            }
        } catch (_) {
            dom.profMsg.className = 'auth-msg';
            dom.profMsg.textContent = 'FAILED TO LOAD CLOUD SAVE.';
        }
    });
    dom.profSignoutBtn.addEventListener('click', async () => {
        await cloud.signOut();
        updateCloudUI();
    });

    // Restore & sync existing signed-in session silently on load
    updateCloudUI();
    if (cloud.isLoggedIn()) {
        cloud.fetchSave().then(row => { if (row) applyCloudSave(row); }).catch(() => {});
    }

    // Initial UI values
    dom.bestText.textContent = `BEST ${String(bestScore).padStart(7, '0')}`;
    requestAnimationFrame(frame);
})();
