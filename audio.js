// ============================================
// XFire Krossfire - Procedural Audio
// The soundtrack: a song for the shared band that
// follows the fight. Nothing is recorded, everything
// is computed in the browser.
// ============================================

// ---------------------------------------------
// MUSIC ENGINE
// One song for the shared band (shared/band.js), D minor, 104 BPM: a lonely guitar,
// strings and hand drums over the desert while it is quiet; drums, bass and low guitars
// join when the shooting starts (battle heat), horns and a lead guitar when it gets bad.
// It is one song all the time, so the change never breaks the groove.
// ---------------------------------------------
Band.songs = {
    krossfire: {
        bpm: 104, pump: 0.3, v: 0.68, form: 'AABACB', echo: 3,
        sec: { A: 'Dm Dm Bb C Dm Dm Gm A', B: 'Bb C Dm Dm Bb C A A', C: 'Dm Eb Dm Eb Gm Bb A A' },
        t: [
            { i: 'strings', as: 'chord', o: 57, p: 'x_______________', v: 0.31, r: 0.5, duck: 1 },
            { i: 'bass', o: 33, p: '0_____________0_ 0_______7___5___', v: 0.41, to: 0.3, r: 0.1 },
            { i: 'shaker', p: 'x-o-x-o-x-o-x-oo', v: 0.8, pan: 0.35, r: 0.1 },
            { i: 'taiko', p: '0.....7...0..7.. 0.....7...0.7.e.', v: 0.18, r: 0.4, pan: -0.2, to: 0.3 },
            { i: 'pluck', as: 'arp', o: 62, p: '0...2...3...2... 0...2...4.3.2...', v: 0.61, pan: 0.4, r: 0.4, d: 0.3, to: 0.6 },
            { i: 'twang', v: 0.81, r: 0.45, d: 0.4, pan: -0.15, l: {
                A: 'a4:6 f4:2 d4:8 | e4:2 f4:2 a4:4 g4:8 | f4:6 d4:2 bb3:8 | c4:4 e4:4 g4:8 | a4:6 d5:2 a4:8 | c5:4 a4:4 f4:8 | g4:4 bb4:4 d5:8 | c#5:6 a4:2 e4:8',
                B: 'd5:8 f5:4 d5:4 | e5:8 g5:4 e5:4 | f5:6 e5:2 d5:8 | a4:12 d5:4 | d5:8 f5:4 bb5:4 | g5:8 e5:4 c5:4 | c#5:8 e5:8 | a5:16' } },
            { i: 'kick', p: 'x..x..x...x..x.. x..x..x...x.x.x.', v: 0.4, at: 0.3 },
            { i: 'snare', p: '....x.......x... ....x.......x..-', f: '....x..x..x.xxxx', v: 0.42, r: 0.16, at: 0.3 },
            { i: 'hat', p: 'x-o-x-o-x-o-x-o-', v: 0.85, pan: 0.25, at: 0.3 },
            { i: 'tom', p: { A: '................', B: '................', C: 'e...7...0...0... e...7...0.0.0.0.' }, f: '........e.e.7700', v: 0.2, r: 0.2, at: 0.3 },
            { i: 'crash', p: 'x...............', ev: 4, v: 0.51, r: 0.2, at: 0.3 },
            { i: 'rise', p: 'x...............', ev: 8, ph: 7, v: 0.36, at: 0.3 },
            { i: 'anvil', p: '............x... ......x.........', v: 0.77, pan: -0.45, r: 0.4, d: 0.2, at: 0.3 },
            { i: 'bass', o: 33, p: { A: '0.00.0.00.00.0.. 0.00.0.0..3_5_3_', B: '0.0.0.0.0.0.0.0.', C: '0.0.000.0.0.000.' }, v: 0.41, at: 0.3 },
            { i: 'chug', o: 38, p: { A: '0.00.0.00.00.0.. 0.00.0.0..3_5_3_', B: '....00.0..00.0.0', C: '0.0.000.0.0.000.' }, v: 0.4, at: 0.3, r: 0.05 },
            { i: 'power', o: 38, p: { B: '0_______________', C: '............0___ ................' }, v: 0.48, at: 0.3, r: 0.1 },
            { i: 'brass', as: 'chord', o: 55, p: { B: 'x_______x___x___', C: 'x__..x__..x_x_..' }, v: 0.5, r: 0.4, at: 0.6, duck: 1 },
            { i: 'choir', as: 'chord', o: 64, p: { A: 'x_______________', C: 'x_______________' }, v: 0.28, r: 0.6, at: 0.6, duck: 1 },
            { i: 'lead', v: 0.84, r: 0.3, d: 0.35, pan: 0.12, at: 0.6, l: {
                B: 'd5:8 f5:4 d5:4 | e5:8 g5:4 e5:4 | f5:6 e5:2 d5:8 | a5:12 d5:4 | d5:8 f5:4 bb5:4 | g5:8 e5:4 c5:4 | c#5:8 e5:8 | a5:16',
                C: 'a4:3 d5:3 a4:2 f5:4 d5:4 | bb4:3 eb5:3 bb4:2 g5:4 eb5:4 | a4:3 d5:3 f5:2 a5:4 f5:4 | g5:6 eb5:2 bb4:8 | d5:3 g5:3 bb5:2 a5:4 g5:4 | f5:3 bb5:3 d6:2 bb5:8 | a5:4 c#6:4 e6:8 | c#6:4 a5:4 e5:8' } }
        ]
    }
};
const MusicEngine = {
    ctx: null,
    musicGain: null,
    band: null,
    playing: false,
    volume: 0.5,
    combat: false,
    _quietSince: 0,

    init(ctx) {
        this.ctx = ctx;
        this.musicGain = ctx.createGain();
        this.musicGain.gain.value = this.volume;
        this.musicGain.connect(ctx.destination);
        this.band = new Band(ctx, this.musicGain, { songs: Band.songs, size: 2.6, bright: 0.4, quiet: () => this.volume <= 0 });
    },

    setVolume(v) {
        this.volume = v;
        if (this.musicGain) {
            this.musicGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
        }
    },

    start() {
        if (!this.ctx || this.playing) return;
        this.playing = true;
        this.combat = false;
        this.band.level(0.1);
        this.band.play('krossfire');
    },

    stop() {
        this.playing = false;
        if (this.band) this.band.stop();
    },

    // Battle heat brings in the players with hysteresis
    setHeat(heat) {
        if (!this.ctx || !this.playing) return;
        const now = performance.now();
        if (heat > (this.combat ? 0.1 : 0.35)) {
            if (!this.combat) { this.combat = true; this.band.level(0.5); }
            this._quietSince = now;
        } else if (this.combat && now - this._quietSince > 8000) {
            this.combat = false;
            this.band.level(0.1, 1.2);
        }
        if (this.combat && heat > 0.7 && this.band.heat < 1) { this.band.level(1); this._hotSince = now; }
        if (heat > 0.5) this._hotSince = now;
        if (this.combat && this.band.heat === 1 && now - this._hotSince > 12000) this.band.level(0.5, 0.9);
    }
};

// Radio voices + announcer now live in sfx.js (VoiceManager)
