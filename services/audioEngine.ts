
import { Weapon } from '../types';

// Adaptive Procedural Audio Engine
// Profiles: 
// 1. Deep Circuit (Industrial Tech) - Main Game
// 2. Solar Plains (Tribal/Organic) - Level Up / Menu

const BPM = 132;
const SECONDS_PER_BEAT = 60.0 / BPM;
const SCHEDULE_AHEAD_TIME = 0.2; 
const LOOKAHEAD_MS = 100.0; 

// E, G, A, D (Hz) - Base Roots
const ROOT_FREQS = [329.63, 392.00, 440.00, 293.66];
// Pentatonic Multipliers
const PENTATONIC_SCALE = [1.0, 1.2, 1.5, 1.6, 2.0];

type AudioProfile = 'INDUSTRIAL' | 'TRIBAL';

interface WeaponMix {
  spiritLance: number; // Sonar/Melody
  drumEcho: number;    // Snare/Toms
  voidAura: number;    // Bass Atmosphere
  naniteSwarm: number; // 16th Hats
  solarChakram: number; // Offbeat Hats
  cyberKora: number;   // Arpeggios
  ancestralResonance: number; // Impact/Kick
  voidWake: number;    // Polyrhythmic Synth Pulse
}

class AudioEngine {
  ctx: AudioContext | null = null;
  masterGain: GainNode | null = null;
  compressor: DynamicsCompressorNode | null = null;
  analyser: AnalyserNode | null = null;
  duckingNode: GainNode | null = null; // Bus for music/sfx that gets ducked
  
  // Sequencing
  nextNoteTime: number = 0.0;
  current16thNote: number = 0;
  measureCount: number = 0;
  isPlaying: boolean = false;
  
  // Global Rhythm Counter for Gameplay Sync
  total16thNotes: number = 0;
  
  // Boss Audio State
  isBossActive: boolean = false;
  bossIntensity: number = 0; // 0.0 to 1.0, interpolated

  timerID: number | undefined;

  // Wave State
  currentWave: number = 1;

  // Weapon Mix State (0.0 to 1.0 intensity)
  weaponMix: WeaponMix = {
    spiritLance: 0,
    drumEcho: 0,
    voidAura: 0,
    naniteSwarm: 0,
    solarChakram: 0,
    cyberKora: 0,
    ancestralResonance: 0,
    voidWake: 0
  };

  // Crossfade State
  targetMix: number = 0; // 0.0 = Industrial, 1.0 = Tribal
  startMix: number = 0;
  transitionStartTime: number = 0;
  readonly TRANSITION_DURATION = 2.0;

  // Synthesis State
  noiseBuffer: AudioBuffer | null = null;
  
  constructor() {}

  init() {
    if (this.ctx) return;

    const AudioContextClass = (window.AudioContext || (window as any).webkitAudioContext);
    this.ctx = new AudioContextClass();

    if (!this.ctx) return;

    // Master Bus Chain
    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.setValueAtTime(-24, this.ctx.currentTime);
    this.compressor.knee.setValueAtTime(30, this.ctx.currentTime);
    this.compressor.ratio.setValueAtTime(12, this.ctx.currentTime);
    this.compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
    this.compressor.release.setValueAtTime(0.25, this.ctx.currentTime);

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.5;

    // Ducking Bus (Everything except massive explosions)
    this.duckingNode = this.ctx.createGain();
    this.duckingNode.gain.value = 1.0;

    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 256;

    // Routing: Instruments -> DuckingNode -> Compressor -> MasterGain -> Analyser -> Dest
    this.duckingNode.connect(this.compressor);
    this.compressor.connect(this.masterGain);
    this.masterGain.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);

    // Generate White Noise Buffer
    const bufferSize = this.ctx.sampleRate * 2; 
    this.noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  start() {
    this.init();
    this.resume();
    if (this.isPlaying) return;

    this.isPlaying = true;
    this.current16thNote = 0;
    this.total16thNotes = 0;
    this.measureCount = 0;
    this.currentWave = 1;
    this.isBossActive = false;
    this.bossIntensity = 0;
    
    this.targetMix = 0;
    this.startMix = 0;
    this.transitionStartTime = 0;

    if (this.ctx) {
        this.nextNoteTime = this.ctx.currentTime + 0.1;
        this.scheduler();
    }
  }

  stop() {
    this.isPlaying = false;
    window.clearTimeout(this.timerID);
  }

  setWave(waveIndex: number) { 
      this.currentWave = waveIndex;
  }
  
  setBossMode(isActive: boolean) { 
    this.isBossActive = isActive;
  }

  updateWeaponMix(weapons: Weapon[]) {
      const getIntensity = (id: string) => {
          const w = weapons.find(w => w.id === id);
          if (!w) return 0;
          return Math.min(1.0, w.level / 8.0);
      };

      this.weaponMix = {
          spiritLance: getIntensity('spirit_lance'),
          drumEcho: getIntensity('drum_echo'),
          voidAura: getIntensity('void_aura'),
          naniteSwarm: getIntensity('nanite_swarm'),
          solarChakram: getIntensity('solar_chakram'),
          cyberKora: getIntensity('cyber_kora'),
          ancestralResonance: getIntensity('ancestral_resonance'),
          voidWake: getIntensity('void_wake')
      };
  }

  setProfile(profile: AudioProfile) {
      if (!this.ctx) return;
      const newTarget = profile === 'TRIBAL' ? 1.0 : 0.0;
      if (Math.abs(newTarget - this.targetMix) > 0.01) {
          this.startMix = this.getMixAtTime(this.ctx.currentTime);
          this.targetMix = newTarget;
          this.transitionStartTime = this.ctx.currentTime;
      }
  }

  getMixAtTime(time: number): number {
      const elapsed = time - this.transitionStartTime;
      if (elapsed >= this.TRANSITION_DURATION) return this.targetMix;
      if (elapsed <= 0) return this.startMix;
      const t = elapsed / this.TRANSITION_DURATION;
      return this.startMix + (this.targetMix - this.startMix) * (t * t * (3 - 2 * t));
  }

  // --- SOUND EFFECTS ---

  triggerDucking() {
      if (!this.ctx || !this.duckingNode) return;
      const time = this.ctx.currentTime;
      const gain = this.duckingNode.gain;
      
      // Hard cut volume for impact
      gain.cancelScheduledValues(time);
      gain.setValueAtTime(gain.value, time);
      gain.linearRampToValueAtTime(0.1, time + 0.05); // Rapid drop
      // Slow recovery to let the explosion tail breathe
      gain.exponentialRampToValueAtTime(1.0, time + 2.5);
  }

  playExplosion() {
      if (!this.ctx || !this.compressor || !this.noiseBuffer) return;
      const time = this.ctx.currentTime;
      
      // 1. Trigger Ducking on Music/SFX Bus
      this.triggerDucking();

      // 2. Play Explosion directly to Compressor (Bypassing Ducking Node)
      
      // Rumble (Lowpass Noise)
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const nFilter = this.ctx.createBiquadFilter();
      nFilter.type = 'lowpass';
      nFilter.frequency.setValueAtTime(1200, time);
      nFilter.frequency.exponentialRampToValueAtTime(40, time + 1.5);
      
      const nGain = this.createGain(1.2, time); // Loud
      nGain.gain.exponentialRampToValueAtTime(0.01, time + 1.5);
      
      noise.connect(nFilter);
      nFilter.connect(nGain);
      nGain.connect(this.compressor); // Direct to compressor
      
      noise.start(time);
      noise.stop(time + 1.5);

      // Impact (Sub Drop)
      const osc = this.createOsc('sawtooth', 80, time); 
      osc.frequency.exponentialRampToValueAtTime(10, time + 1.0);
      
      const oFilter = this.ctx.createBiquadFilter();
      oFilter.type = 'lowpass';
      oFilter.frequency.setValueAtTime(250, time);
      oFilter.frequency.linearRampToValueAtTime(0, time + 0.8);

      const oGain = this.createGain(1.0, time);
      oGain.gain.exponentialRampToValueAtTime(0.01, time + 1.0);
      
      osc.connect(oFilter);
      oFilter.connect(oGain);
      oGain.connect(this.compressor); // Direct to compressor
      
      osc.start(time);
      osc.stop(time + 1.0);
  }

  playEnemyDeath() {
      if (!this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
      const time = this.ctx.currentTime;

      // "Ghost Snare": High-pitched, snappy, noisy, dry.
      // Adjustment: Deeper pitch, 25% volume (0.02).

      // --- 1. The Wire (White Noise Burst) ---
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      
      // Highpass to simulate snare wires (removing low rumble, keeping the hiss)
      const noiseFilter = this.ctx.createBiquadFilter();
      noiseFilter.type = 'highpass';
      noiseFilter.frequency.setValueAtTime(2000, time); 

      // Volume reduced to 0.02 (was 0.04)
      const noiseGain = this.createGain(0.02, time); 
      noiseGain.gain.setValueAtTime(0.02, time);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, time + 0.1); // Short, tight decay

      noise.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(this.duckingNode!); // Route to Ducking
      
      noise.start(time);
      noise.stop(time + 0.1);

      // --- 2. The Body (Spectral Pop) ---
      // Triangle wave gives a hollow but punchy sound
      // Lowered Pitch: 120-140Hz
      const baseFreq = 120 + Math.random() * 20; 

      const osc = this.createOsc('triangle', baseFreq, time);
      
      // Pitch Envelope: Sharp snap (stick impact simulation)
      // Starts high (~480Hz) and drops instantly to body freq
      osc.frequency.setValueAtTime(baseFreq * 4, time); 
      osc.frequency.exponentialRampToValueAtTime(baseFreq, time + 0.08);

      // Volume reduced to 0.02 (was 0.04)
      const oscGain = this.createGain(0.02, time); 
      oscGain.gain.setValueAtTime(0.02, time);
      oscGain.gain.exponentialRampToValueAtTime(0.001, time + 0.08); 

      // Slight Lowpass to remove digital harshness from triangle wave
      const toneFilter = this.ctx.createBiquadFilter();
      toneFilter.type = 'lowpass';
      toneFilter.frequency.value = 3000;

      osc.connect(toneFilter);
      toneFilter.connect(oscGain);
      oscGain.connect(this.duckingNode!); // Route to Ducking
      
      osc.start(time);
      osc.stop(time + 0.08);
  }

  // --- SCHEDULER ---

  nextNote() {
    const secondsPerBeat = 60.0 / BPM;
    this.nextNoteTime += 0.25 * secondsPerBeat;
    this.current16thNote++;
    this.total16thNotes++; // Global monotonic counter
    if (this.current16thNote === 16) {
        this.current16thNote = 0;
        this.measureCount++;
    }
  }

  scheduler() {
    if (!this.ctx || !this.compressor) return;

    // Smooth Boss Transition Logic
    // Step towards target intensity (0.0 or 1.0)
    // 0.015 step per 25ms tick -> ~1.6 seconds transition
    const targetIntensity = this.isBossActive ? 1.0 : 0.0;
    const step = 0.015;
    if (Math.abs(this.bossIntensity - targetIntensity) > 0.001) {
        if (this.bossIntensity < targetIntensity) {
            this.bossIntensity = Math.min(targetIntensity, this.bossIntensity + step);
        } else {
            this.bossIntensity = Math.max(targetIntensity, this.bossIntensity - step);
        }
    } else {
        this.bossIntensity = targetIntensity;
    }

    while (this.nextNoteTime < this.ctx.currentTime + SCHEDULE_AHEAD_TIME) {
        this.scheduleNote(this.current16thNote, this.nextNoteTime);
        this.nextNote();
    }
    
    this.timerID = window.setTimeout(() => this.scheduler(), 25);
  }

  scheduleNote(beatNumber: number, time: number) {
    if (!this.ctx || !this.compressor) return;

    const phraseIndex = Math.floor(this.measureCount / 8) % 4;
    const rootFreq = ROOT_FREQS[phraseIndex];
    const tribalMix = this.getMixAtTime(time);
    const industrialMix = 1.0 - tribalMix;
    const THRESHOLD = 0.01;
    const wMix = this.weaponMix;
    
    // Smooth intensity based on interpolated bossIntensity
    // Normal: 1.0, Boss Max: 1.5
    const intensityMult = 1.0 + (this.bossIntensity * 0.5); 

    // --- INDUSTRIAL LAYER ---
    if (industrialMix > THRESHOLD) {
        // 1. KICK (Ancestral Resonance adds power)
        if (beatNumber % 4 === 0) {
            // Mix: Base volume + Resonance bonus + Boss Intensity
            const vol = industrialMix * 0.7 * intensityMult; 
            // Max impact during boss smoothly blended
            const impact = Math.max(wMix.ancestralResonance, this.bossIntensity); 
            this.playKick(time, vol, impact);
        }

        // 2. SNARE (Drum Echo adds fills)
        const drumEchoLvl = Math.max(wMix.drumEcho, this.bossIntensity * 0.5);
        if (this.currentWave >= 3 || drumEchoLvl > 0) {
            // Standard Backbeat
            if (beatNumber === 4 || beatNumber === 12) {
                this.playSnare(time, industrialMix * 0.5 * intensityMult);
            }
            // Drum Echo Fills / Boss Chaos
            if (drumEchoLvl > 0) {
                // Ghost notes
                const ghostChance = Math.max(wMix.drumEcho, this.bossIntensity * 0.4);
                if (beatNumber === 15 && Math.random() < ghostChance) {
                    this.playSnare(time, industrialMix * 0.3 * intensityMult);
                }
                // Toms
                const tomChance = Math.max(wMix.drumEcho * 0.5, this.bossIntensity * 0.5);
                if (beatNumber === 14 && Math.random() < tomChance) {
                     this.playTomKick(time, industrialMix * 0.4 * intensityMult);
                }
            }
        }

        // 3. HATS
        const isOffbeat8th = beatNumber % 4 === 2;
        const is16th = beatNumber % 2 !== 0;

        // Solar Chakram (Offbeats/Open Hats)
        if (isOffbeat8th) {
            const chakramEffect = Math.max(wMix.solarChakram, this.bossIntensity * 0.8);
            const isOpen = (beatNumber === 10 || (this.currentWave >= 5 && beatNumber === 2) || chakramEffect > 0.5);
            // Weapon adds volume
            const vol = industrialMix * 0.2 * (1.0 + chakramEffect);
            this.playHiHat(time, isOpen, vol);
        } 
        // Nanite Swarm (Driving 16ths)
        else if (is16th) {
            let vol = (this.currentWave >= 4) ? 0.1 : 0.0;
            const swarmEffect = Math.max(wMix.naniteSwarm * 0.3, this.bossIntensity * 0.5);
            if (swarmEffect > 0 || vol > 0) {
                vol = Math.max(vol, 0.1 + swarmEffect);
            }
            if (vol > 0) {
                this.playHiHat(time, false, industrialMix * vol);
            }
        }

        // 4. BASS (Void Aura)
        if (beatNumber % 4 !== 0) {
            const auraDepth = Math.max(wMix.voidAura, this.bossIntensity); 
            // Void Aura adds saturation and depth to the bass
            const bassVol = industrialMix * 0.6 * (1.0 + this.bossIntensity * 0.3);
            this.playBass(time, rootFreq / 4, bassVol, auraDepth);
        }
        
        // 5. SPIRIT CHIME (Spirit Lance)
        const lanceLvl = wMix.spiritLance;
        // Environmental presence (Ambience)
        let envLvl = 0;
        if (this.currentWave >= 3) envLvl = 0.2;
        if (this.currentWave >= 6) envLvl = 0.4;
        
        // Smoothly boost ambience for boss
        if (this.bossIntensity > 0) {
            envLvl = Math.max(envLvl, 0.6 * this.bossIntensity);
        }
        
        const activity = Math.max(lanceLvl, envLvl);

        if (activity > 0) {
             let activePatterns = [0]; // Always play on 1
             if (activity > 0.2) activePatterns.push(6, 12);
             if (activity > 0.5) activePatterns.push(3, 9);
             if (activity > 0.8) activePatterns.push(14, 15);
             
             if (activePatterns.includes(beatNumber)) {
                 // Scale: Minor Pentatonic + 4th (Dorian feel)
                 const scale = [1.0, 1.2, 1.33, 1.5, 1.78, 2.0]; 
                 
                 // Algorithmic Melody Selection
                 const bar = this.measureCount % 4;
                 let noteIdx = 0;
                 
                 if (beatNumber < 4) noteIdx = 0; // Root area
                 else if (beatNumber < 8) noteIdx = 1; // m3 area
                 else if (beatNumber < 12) noteIdx = 3; // 5th area
                 else noteIdx = 2; // 4th (Resolve)

                 if (bar === 1) noteIdx += 1; // Rise
                 if (bar === 2) noteIdx += 2; // Peak
                 if (bar === 3) noteIdx = 5 - noteIdx; // Invert/Descend

                 noteIdx = Math.max(0, Math.min(noteIdx, scale.length - 1));
                 
                 let noteFreq = rootFreq * scale[noteIdx];
                 
                 if (bar === 2 && beatNumber % 2 !== 0) noteFreq *= 2; 
                 if (bar === 3 && beatNumber === 0) noteFreq *= 0.5; 
                 
                 if (activity > 0.8 && Math.random() < 0.2) noteFreq *= 1.5;
                 
                 let vel = 0.15 + (activity * 0.25);
                 if (beatNumber % 4 !== 0) vel *= 0.7; 
                 
                 this.playSonar(time, noteFreq, industrialMix * vel);
             }
        }

        // 6. FM PERC (Boss Chaos Hits - formerly circuit breaker)
        if (this.bossIntensity > 0 && Math.random() < 0.25 * this.bossIntensity && beatNumber % 2 !== 0) {
             this.playFMPerc(time, rootFreq * 6, industrialMix * 0.4, 1.0);
        }

        // 7. ARPEGGIOS (Cyber Kora)
        const koraLvl = Math.max(wMix.cyberKora, 0.6 * this.bossIntensity);
        if (koraLvl > 0) {
             if (beatNumber % 2 === 0) {
                 const noteIndex = (beatNumber + phraseIndex) % PENTATONIC_SCALE.length;
                 const freq = rootFreq * 2 * PENTATONIC_SCALE[noteIndex];
                 this.playArp(time, freq, industrialMix * koraLvl * 0.3);
             }
        }

        // 8. VOID PULSE (Void Wake) - Polyrhythmic Synth
        // Plays on every 3rd 16th note (0, 3, 6, 9, 12, 15...) creating a 4 against 3 feel
        const wakeLvl = wMix.voidWake;
        if (wakeLvl > 0) {
            if (beatNumber % 3 === 0) {
                // Low, resonant saw pluck
                // Freq tuned to 0.25 (1 Octave lower than base 0.5, but higher than 0.125)
                const freq = rootFreq * 0.25; 
                // Modulate frequency slightly per step for "unstable" feel
                const detune = 1.0 + (Math.random() - 0.5) * 0.05 * wakeLvl;
                this.playVoidPulse(time, freq * detune, industrialMix * wakeLvl * 0.6); // Boosted volume
            }
        }
    }

    // --- TRIBAL LAYER ---
    if (tribalMix > THRESHOLD) {
        if (beatNumber % 4 === 0) this.playTomKick(time, tribalMix * 0.8);
        if (beatNumber % 4 === 2) this.playTribalShaker(time, tribalMix * 0.5);
        if (beatNumber % 4 !== 0) this.playTribalBass(time, rootFreq / 4, tribalMix * 0.7);
        if (beatNumber === 0) this.playPad(time, rootFreq, tribalMix * 0.4);
        if (beatNumber === 0 || beatNumber === 3 || beatNumber === 6) {
            const scale = PENTATONIC_SCALE;
            const idx = (beatNumber / 3) % scale.length;
            const noteFreq = rootFreq * 2 * scale[idx];
            this.playTribalFlute(time, noteFreq, tribalMix * 0.4);
        }
        if (beatNumber === 11 || beatNumber === 14) this.playTribalPerc(time, tribalMix * 0.5);
    }
  }

  // --- INSTRUMENTS ---

  createOsc(type: OscillatorType, freq: number, time: number) {
      const osc = this.ctx!.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, time);
      return osc;
  }

  createGain(vol: number, time: number) {
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(vol, time);
      return g;
  }

  playKick(time: number, vol: number, intensity: number) {
      // Base Kick (Standard)
      const osc = this.createOsc('sine', 150, time);
      osc.frequency.exponentialRampToValueAtTime(0.01, time + 0.5);
      const gain = this.createGain(vol, time);
      gain.gain.exponentialRampToValueAtTime(0.01, time + 0.5);
      osc.connect(gain);
      gain.connect(this.duckingNode!); // Route to Ducking
      osc.start(time);
      osc.stop(time + 0.5);

      // Impact Layer (Ancestral Resonance) - The "Heavy" Upgrade
      if (intensity > 0.0) {
          // 1. The Snap (High punch transient)
          const click = this.createOsc('square', 60, time);
          // Increased volume for the snap
          const clickGain = this.createGain(vol * intensity * 0.8, time);
          clickGain.gain.exponentialRampToValueAtTime(0.01, time + 0.1);
          click.connect(clickGain);
          clickGain.connect(this.duckingNode!); // Route to Ducking
          click.start(time);
          click.stop(time + 0.1);

          // 2. The Thunder (Sawtooth Sub-Drop) - NEW
          // This adds massive weight and a "tearing" sound to the kick
          const rumble = this.createOsc('sawtooth', 80, time);
          rumble.frequency.exponentialRampToValueAtTime(10, time + 0.4);
          
          // Lowpass filter to keep it deep but gritty
          const rFilter = this.ctx!.createBiquadFilter();
          rFilter.type = 'lowpass';
          rFilter.frequency.setValueAtTime(400, time);
          rFilter.frequency.linearRampToValueAtTime(50, time + 0.3);

          const rumbleGain = this.createGain(vol * intensity * 0.7, time);
          rumbleGain.gain.setValueAtTime(vol * intensity * 0.7, time);
          rumbleGain.gain.exponentialRampToValueAtTime(0.001, time + 0.4);

          rumble.connect(rFilter);
          rFilter.connect(rumbleGain);
          rumbleGain.connect(this.duckingNode!); // Route to Ducking
          
          rumble.start(time);
          rumble.stop(time + 0.4);
      }
  }

  playSnare(time: number, vol: number) {
      if (!this.noiseBuffer) return;
      // Noise
      const noise = this.ctx!.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx!.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(1000, time);
      const nGain = this.createGain(vol, time);
      nGain.gain.exponentialRampToValueAtTime(0.01, time + 0.2);
      noise.connect(filter); filter.connect(nGain); nGain.connect(this.duckingNode!); // Route to Ducking
      noise.start(time); noise.stop(time + 0.2);
      
      // Tone
      const osc = this.createOsc('triangle', 200, time);
      osc.frequency.exponentialRampToValueAtTime(100, time + 0.1);
      const tGain = this.createGain(vol * 0.5, time);
      tGain.gain.exponentialRampToValueAtTime(0.01, time + 0.15);
      osc.connect(tGain); tGain.connect(this.duckingNode!); // Route to Ducking
      osc.start(time); osc.stop(time + 0.15);
  }

  playHiHat(time: number, isOpen: number | boolean, vol: number) {
      if (!this.noiseBuffer) return;
      const noise = this.ctx!.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx!.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(8000, time);
      const gain = this.createGain(vol, time);
      const decay = isOpen ? 0.3 : 0.05;
      gain.gain.exponentialRampToValueAtTime(0.01, time + decay);
      noise.connect(filter); filter.connect(gain); gain.connect(this.duckingNode!); // Route to Ducking
      noise.start(time); noise.stop(time + decay);
  }

  playBass(time: number, freq: number, vol: number, atmosphere: number) {
      // Boost volume if Void Aura is active
      const boost = atmosphere > 0 ? 1.0 : 1.0; 
      
      // 1. Primary Bass (Sawtooth) - The "Bite"
      const osc = this.createOsc('sawtooth', freq, time);
      const filter = this.ctx!.createBiquadFilter();
      filter.type = 'lowpass';
      
      // Filter Envelope: "Wub" sound
      // If atmosphere (Void Aura) is high, make it more resonant and open
      const baseCutoff = freq * 2;
      const modCutoff = freq * (2 + atmosphere * 6); 
      
      filter.frequency.setValueAtTime(baseCutoff, time);
      filter.frequency.exponentialRampToValueAtTime(modCutoff, time + 0.1);
      filter.frequency.exponentialRampToValueAtTime(baseCutoff, time + 0.3);
      filter.Q.value = 1 + atmosphere * 4; 
      
      const gain = this.createGain(vol * boost, time);
      gain.gain.setValueAtTime(vol * boost, time);
      gain.gain.linearRampToValueAtTime(0, time + 0.3);
      
      osc.connect(filter); filter.connect(gain); gain.connect(this.duckingNode!); // Route to Ducking
      osc.start(time); osc.stop(time + 0.3);

      // 2. Sub Bass (Sine/Triangle) - The "Weight"
      // Use Triangle if atmosphere is high for more harmonics in sub
      const subType = atmosphere > 0.1 ? 'triangle' : 'sine';
      const sub = this.createOsc(subType, freq / 2, time); // Octave down
      // Sub volume scales with atmosphere to provide heavy foundation
      const subVol = vol * (0.4 + atmosphere * 0.5); 
      const subGain = this.createGain(subVol, time);
      
      subGain.gain.setValueAtTime(subVol, time);
      subGain.gain.linearRampToValueAtTime(0, time + 0.4); // Longer sustain
      
      // Add a dedicated lowpass for sub to keep it clean if using triangle
      if (subType === 'triangle') {
          const subFilter = this.ctx!.createBiquadFilter();
          subFilter.type = 'lowpass';
          subFilter.frequency.value = freq; // Cut above fundamental
          sub.connect(subFilter); subFilter.connect(subGain);
      } else {
          sub.connect(subGain);
      }
      subGain.connect(this.duckingNode!); // Route to Ducking
      sub.start(time); sub.stop(time + 0.4);

      // 3. Void Growl (Detuned Layer) - The "Heavy"
      if (atmosphere > 0) {
          const detune = this.createOsc('sawtooth', freq * 1.01, time); // Slight detune
          const dFilter = this.ctx!.createBiquadFilter();
          dFilter.type = 'bandpass';
          dFilter.frequency.setValueAtTime(freq * 2, time);
          dFilter.Q.value = 2;
          
          const dGain = this.createGain(vol * atmosphere * 0.4, time);
          dGain.gain.setValueAtTime(0, time);
          dGain.gain.linearRampToValueAtTime(dGain.gain.value, time + 0.05);
          dGain.gain.linearRampToValueAtTime(0, time + 0.3);
          
          detune.connect(dFilter); dFilter.connect(dGain); dGain.connect(this.duckingNode!); // Route to Ducking
          detune.start(time); detune.stop(time + 0.3);
      }
  }

  playSonar(time: number, freq: number, vol: number) {
      // Harmonic Spirit Tone (Tri-Oscillator)
      
      // Layer 1: Fundamental (Triangle) - Warmth
      const osc1 = this.createOsc('triangle', freq, time);
      const gain1 = this.createGain(vol * 0.6, time);
      
      gain1.gain.setValueAtTime(0, time);
      gain1.gain.linearRampToValueAtTime(vol * 0.6, time + 0.05); 
      gain1.gain.exponentialRampToValueAtTime(0.001, time + 0.6);
      
      osc1.connect(gain1); 
      gain1.connect(this.duckingNode!); // Route to Ducking
      osc1.start(time); 
      osc1.stop(time + 0.6);

      // Layer 2: Sub-Harmonic (Sine) - Depth
      const osc2 = this.createOsc('sine', freq * 0.5, time);
      const gain2 = this.createGain(vol * 0.4, time);

      gain2.gain.setValueAtTime(0, time);
      gain2.gain.linearRampToValueAtTime(vol * 0.4, time + 0.05);
      gain2.gain.exponentialRampToValueAtTime(0.001, time + 0.8);

      osc2.connect(gain2);
      gain2.connect(this.duckingNode!); // Route to Ducking
      osc2.start(time);
      osc2.stop(time + 0.8);

      // Layer 3: Upper Harmonic (Sine) - Chime/Air (New)
      const osc3 = this.createOsc('sine', freq * 2, time);
      const gain3 = this.createGain(vol * 0.15, time);
      
      gain3.gain.setValueAtTime(0, time);
      gain3.gain.linearRampToValueAtTime(vol * 0.15, time + 0.02);
      gain3.gain.exponentialRampToValueAtTime(0.001, time + 0.4);
      
      osc3.connect(gain3);
      gain3.connect(this.duckingNode!); // Route to Ducking
      osc3.start(time);
      osc3.stop(time + 0.4);
  }

  playFMPerc(time: number, freq: number, vol: number, intensity: number) {
      const carrier = this.createOsc('sine', freq, time);
      const mod = this.createOsc('square', freq * 2.5, time);
      const modGain = this.createGain(freq * (1 + intensity * 5), time);
      
      modGain.gain.exponentialRampToValueAtTime(0.01, time + 0.1);
      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      
      const outGain = this.createGain(vol, time);
      outGain.gain.exponentialRampToValueAtTime(0.01, time + 0.1);
      
      carrier.connect(outGain); outGain.connect(this.duckingNode!); // Route to Ducking
      carrier.start(time); carrier.stop(time + 0.1);
      mod.start(time); mod.stop(time + 0.1);
  }

  playArp(time: number, freq: number, vol: number) {
      const osc = this.createOsc('sawtooth', freq, time);
      const filter = this.ctx!.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(freq * 4, time);
      filter.frequency.exponentialRampToValueAtTime(freq, time + 0.1);
      
      const gain = this.createGain(vol, time);
      gain.gain.exponentialRampToValueAtTime(0.01, time + 0.2);
      
      osc.connect(filter); filter.connect(gain); gain.connect(this.duckingNode!); // Route to Ducking
      osc.start(time); osc.stop(time + 0.2);
  }

  playVoidPulse(time: number, freq: number, vol: number) {
      const osc = this.createOsc('sawtooth', freq, time);
      
      const filter = this.ctx!.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 5; // Resonant peak
      
      // Filter envelope: Quick "Zwap"
      filter.frequency.setValueAtTime(freq * 2, time);
      filter.frequency.exponentialRampToValueAtTime(freq * 8, time + 0.1);
      filter.frequency.exponentialRampToValueAtTime(freq * 2, time + 0.2);

      const gain = this.createGain(vol, time);
      // Volume envelope: Short pluck
      gain.gain.setValueAtTime(0, time);
      gain.gain.linearRampToValueAtTime(vol, time + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.3);

      osc.connect(filter); 
      filter.connect(gain); 
      gain.connect(this.duckingNode!); // Route to Ducking
      
      osc.start(time); 
      osc.stop(time + 0.3);
  }

  // --- Tribal Instruments ---
  playTomKick(time: number, vol: number) {
      const osc = this.createOsc('sine', 100, time);
      osc.frequency.exponentialRampToValueAtTime(50, time + 0.1);
      const gain = this.createGain(vol, time);
      gain.gain.exponentialRampToValueAtTime(0.01, time + 0.15);
      osc.connect(gain); gain.connect(this.duckingNode!); // Route to Ducking
      osc.start(time); osc.stop(time + 0.15);
  }

  playTribalShaker(time: number, vol: number) {
      if(!this.noiseBuffer) return;
      const src = this.ctx!.createBufferSource();
      src.buffer = this.noiseBuffer;
      const f = this.ctx!.createBiquadFilter();
      f.type = 'bandpass'; f.frequency.value = 4000; f.Q.value = 1;
      const g = this.createGain(vol, time);
      g.gain.exponentialRampToValueAtTime(0.01, time + 0.05);
      src.connect(f); f.connect(g); g.connect(this.duckingNode!); // Route to Ducking
      src.start(time); src.stop(time + 0.05);
  }
  
  playTribalBass(time: number, freq: number, vol: number) {
      const osc = this.createOsc('triangle', freq, time);
      const g = this.createGain(vol, time);
      g.gain.exponentialRampToValueAtTime(0.01, time + 0.3);
      osc.connect(g); g.connect(this.duckingNode!); // Route to Ducking
      osc.start(time); osc.stop(time + 0.3);
  }
  
  playPad(time: number, freq: number, vol: number) {
      const osc = this.createOsc('sine', freq, time);
      const g = this.createGain(vol * 0.5, time);
      g.gain.setValueAtTime(0, time);
      g.gain.linearRampToValueAtTime(vol * 0.5, time + 1);
      g.gain.linearRampToValueAtTime(0, time + 4);
      osc.connect(g); g.connect(this.duckingNode!); // Route to Ducking
      osc.start(time); osc.stop(time + 4);
  }
  
  playTribalFlute(time: number, freq: number, vol: number) {
      const osc = this.createOsc('sine', freq, time);
      const g = this.createGain(vol, time);
      g.gain.setValueAtTime(0, time);
      g.gain.linearRampToValueAtTime(vol, time + 0.05);
      g.gain.linearRampToValueAtTime(0, time + 0.2);
      
      const vib = this.createOsc('sine', 6, time);
      const vibG = this.createGain(10, time);
      vib.connect(vibG); vibG.connect(osc.frequency);
      
      osc.connect(g); g.connect(this.duckingNode!); // Route to Ducking
      osc.start(time); osc.stop(time + 0.2);
      vib.start(time); vib.stop(time + 0.2);
  }
  
  playTribalPerc(time: number, vol: number) {
      const osc = this.createOsc('square', 800, time);
      const f = this.ctx!.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.setValueAtTime(2000, time);
      f.frequency.exponentialRampToValueAtTime(200, time + 0.05);
      const g = this.createGain(vol * 0.5, time);
      g.gain.exponentialRampToValueAtTime(0.01, time + 0.05);
      osc.connect(f); f.connect(g); g.connect(this.duckingNode!); // Route to Ducking
      osc.start(time); osc.stop(time + 0.05);
  }
}

export const audioEngine = new AudioEngine();
