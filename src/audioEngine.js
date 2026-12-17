import * as Tone from 'tone';

/**
 * Motor de áudio — FASE 1: faixa única + efeitos.
 *
 * Cadeia:  fonte -> EQ3 -> Filter(HP) -> Filter(LP) -> Reverb(wet) -> master -> Analyser -> destino
 *
 * ── FASE 2 (stems) ──────────────────────────────────────────────
 * Cada "camada" (layer) abaixo expõe enter()/leave(). Para migrar para stems:
 *   1. Troque o Player único por N Players (um por stem), todos com .sync().start(0)
 *      (ou player.start(Tone.now() + 0.1, 0) para todos no mesmo instante).
 *   2. Cada stem vai para um Tone.Volume/Gain começando em -Infinity.
 *   3. Reimplemente enter()/leave() como stemVolume.volume.rampTo(0, 0.3) / rampTo(-Infinity, 0.5).
 * A UI (App.jsx) não precisa mudar.
 */

export const DEFAULT_URL = '/assets/audio/base.mp3';

const IN = 0.3; // rampa de entrada (s)
const OUT = 0.5; // rampa de saída (s)

let nodes = null;
let source = null; // { stop(), dispose() }
let preloadedBuffer = null; // Tone.ToneAudioBuffer pré-carregado
/** true se o áudio já foi iniciado. */
export function isStarted() { return !!source; }

/** Para o áudio ao trocar de tela, para que cada tela tenha seu próprio load + início. */
export function stop() {
  if (source) { source.stop(); source.dispose(); source = null; }
}

/** Pré-carrega o áudio padrão (ou arquivo) e inicializa a cadeia DSP (incl. IR do Reverb) durante o load. */
export async function preload(file) {
  if (!nodes) nodes = buildChain();
  const url = file ? URL.createObjectURL(file) : DEFAULT_URL;
  try {
    if (!file) {
      const head = await fetch(url, { method: 'HEAD' });
      const type = head.headers.get('content-type') || '';
      if (!head.ok || type.includes('text/html')) throw new Error('mp3 ausente');
    }
    const buf = new Tone.ToneAudioBuffer();
    await Promise.all([buf.load(url), nodes.reverb.ready]);
    preloadedBuffer = { key: file || DEFAULT_URL, buf };
  } catch {
    await nodes.reverb.ready;
    preloadedBuffer = null; // usará fallback sintético no start()
  }
}

const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function buildChain() {
  const eq = new Tone.EQ3({ low: 0, mid: 0, high: 0, lowFrequency: 250, highFrequency: 3500 });
  const highpass = new Tone.Filter({ type: 'highpass', frequency: 20, Q: 0.7 });
  const lowpass = new Tone.Filter({ type: 'lowpass', frequency: 20000, Q: 0.7 });
  const reverb = new Tone.Reverb({ decay: 5, wet: 0 });
  const master = new Tone.Gain(0.9);
  const analyser = new Tone.Analyser('fft', 128);

  eq.chain(highpass, lowpass, reverb, master, analyser);
  if (!IS_IOS) master.toDestination(); // no iOS a saída vai por um <audio> (ver routeViaAudioElement)
  return { input: eq, eq, highpass, lowpass, reverb, master, analyser };
}

async function loadSource(file) {
  // 1) Buffer já pré-carregado no load  2) Arquivo/URL  3) fallback sintético
  const key = file || DEFAULT_URL;
  try {
    let player;
    if (preloadedBuffer && preloadedBuffer.key === key) {
      player = new Tone.Player({ url: preloadedBuffer.buf, loop: true });
    } else {
      const url = file ? URL.createObjectURL(file) : DEFAULT_URL;
      if (!file) {
        const head = await fetch(url, { method: 'HEAD' });
        const type = head.headers.get('content-type') || '';
        if (!head.ok || type.includes('text/html')) throw new Error('mp3 ausente');
      }
      player = new Tone.Player({ url, loop: true });
      await Tone.loaded();
    }
    player.connect(nodes.input);
    player.start();
    const dur = player.buffer.duration;
    let offset = 0, startedAt = Tone.now(), playing = true;
    return {
      label: '',
      setRate: (r) => {
        if (playing) {
          const now = Tone.now();
          offset = (offset + (now - startedAt) * player.playbackRate) % dur;
          startedAt = now;
        }
        player.playbackRate = r;
      },
      pause: () => {
        if (!playing) return;
        offset = (offset + (Tone.now() - startedAt) * player.playbackRate) % dur;
        playing = false;
        player.stop();
      },
      resume: () => {
        if (playing) return;
        startedAt = Tone.now();
        playing = true;
        player.start(undefined, offset);
      },
      stop: () => { playing = false; player.stop(); },
      dispose: () => player.dispose(),
    };
  } catch (e) {
    console.warn('Usando batida sintética:', e.message);
    return { label: '', ...startFallback() };
  }
}

function startFallback() {
  const kick = new Tone.MembraneSynth({ pitchDecay: 0.04, octaves: 6 }).connect(nodes.input);
  const hat = new Tone.NoiseSynth({ envelope: { attack: 0.001, decay: 0.05, sustain: 0 } });
  const hatVol = new Tone.Volume(-18).connect(nodes.input);
  hat.connect(hatVol);
  const bass = new Tone.MonoSynth({ oscillator: { type: 'sawtooth' }, envelope: { release: 0.2 } });
  const bassVol = new Tone.Volume(-10).connect(nodes.input);
  bass.connect(bassVol);
  const lead = new Tone.PluckSynth().connect(nodes.input);

  Tone.Transport.bpm.value = 118;
  const notes = ['A1', 'A1', 'C2', 'E2'];
  let i = 0;
  const seq = new Tone.Loop((time) => {
    const step = i % 16;
    if (step % 4 === 0) kick.triggerAttackRelease('C1', '8n', time);
    if (step % 2 === 1) hat.triggerAttackRelease('32n', time);
    if (step % 4 === 2) bass.triggerAttackRelease(notes[(i / 4 | 0) % 4], '8n', time);
    if (step % 8 === 6) lead.triggerAttack(['A4', 'C5', 'E5'][(i / 8 | 0) % 3], time);
    i++;
  }, '16n').start(0);
  Tone.Transport.start();

  return {
    setRate: (r) => { Tone.Transport.bpm.value = 118 * r; },
    pause: () => Tone.Transport.pause(),
    resume: () => Tone.Transport.start(),
    stop: () => { Tone.Transport.stop(); seq.stop(); },
    dispose: () => [seq, kick, hat, hatVol, bass, bassVol, lead].forEach((n) => n.dispose()),
  };
}

let rate = 1;
export function setSpeed(r) { rate = r; if (source) source.setRate(r); }
export function setMuted(m) { if (nodes) nodes.master.gain.rampTo(m ? 0 : 0.9, 0.1); }
export function setPaused(p) { if (source) p ? source.pause() : source.resume(); }

/**
 * iOS: o Web Audio é tratado como "som ambiente" e fica mudo com o botão lateral
 * em silencioso. Pedimos a categoria "playback" (iOS 17+) e, como fallback,
 * tocamos um <audio> silencioso, o que muda a categoria da sessão de áudio.
 * Precisa ser chamado dentro do gesto do usuário (clique).
 */
function unlockIOSAudio() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* ignore */ }
  try {
    const a = document.createElement('audio');
    a.setAttribute('playsinline', '');
    a.loop = true;
    a.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';
    a.play().catch(() => {});
  } catch { /* ignore */ }
}

/**
 * iOS: envia a saída do Web Audio para um <audio> via MediaStream. Assim o som toca como
 * mídia (ignora o botão de silencioso). O play() precisa ocorrer dentro do gesto do usuário.
 */
let routed = false;
function routeViaAudioElement() {
  const raw = Tone.getContext().rawContext;
  const dest = raw.createMediaStreamDestination();
  Tone.connect(nodes.master, dest);
  const el = document.createElement('audio');
  el.setAttribute('playsinline', '');
  el.srcObject = dest.stream;
  document.body.appendChild(el);
  el.play().catch((e) => console.warn('audio element:', e));
}

export async function start(file) {
  unlockIOSAudio();
  if (!nodes) nodes = buildChain(); // criar antes do await mantém o gesto do usuário válido
  if (IS_IOS && !routed) { routed = true; routeViaAudioElement(); }
  await Tone.start(); // libera o AudioContext (autoplay policy)
  if (source) { source.stop(); source.dispose(); source = null; }
  source = await loadSource(file);
  source.setRate(rate);
  return source.label;
}

/** Camadas disparadas pelos links. Fase 2: trocar por volume de stems. */
export const layers = [
  { // Link 1 — graves + filtro ressonante
    enter: () => { nodes.eq.low.rampTo(9, IN); nodes.lowpass.Q.rampTo(6, IN); nodes.lowpass.frequency.rampTo(900, IN); },
    leave: () => { nodes.eq.low.rampTo(0, OUT); nodes.lowpass.Q.rampTo(0.7, OUT); nodes.lowpass.frequency.rampTo(20000, OUT); },
  },
  { // Link 2 — ambiência espacial
    enter: () => nodes.reverb.wet.rampTo(0.7, IN),
    leave: () => nodes.reverb.wet.rampTo(0, OUT),
  },
  { // Link 3 — isola agudos
    enter: () => { nodes.highpass.frequency.rampTo(2500, IN); nodes.eq.high.rampTo(5, IN); },
    leave: () => { nodes.highpass.frequency.rampTo(20, OUT); nodes.eq.high.rampTo(0, OUT); },
  },
];

export function enterLayer(i) { if (nodes) layers[i].enter(); }
export function leaveLayer(i) { if (nodes) layers[i].leave(); }

/** Retorna energia 0..1 de graves, médios e agudos. */
const OUT_BANDS = { bass: 0, mid: 0, treble: 0, voices: [0, 0, 0, 0, 0, 0] }; // reaproveitado (sem alocar por frame)
export function getBands() {
  if (!nodes) { OUT_BANDS.bass = OUT_BANDS.mid = OUT_BANDS.treble = 0; OUT_BANDS.voices.fill(0); return OUT_BANDS; }
  const data = nodes.analyser.getValue(); // dB, 128 bins (~0-22kHz)
  const avg = (a, b) => {
    let s = 0;
    for (let i = a; i < b; i++) s += Math.min(1, Math.max(0, (data[i] + 100) / 70));
    return s / (b - a);
  };
  OUT_BANDS.bass = avg(0, 4); OUT_BANDS.mid = avg(4, 32); OUT_BANDS.treble = avg(32, 100);
  for (let i = 0; i < VOICES.length; i++) OUT_BANDS.voices[i] = avg(VOICES[i][0], VOICES[i][1]);
  return OUT_BANDS;
}

/**
 * "Instrumentos" simulados: faixas de frequência do mix.
 * FASE 2: quando houver stems, troque por um Tone.Meter por stem.
 */
export const VOICES = [
  [0, 1],   // kick / sub
  [1, 3],   // baixo
  [3, 6],   // corpo / graves-médios
  [6, 14],  // voz / base
  [14, 36], // presença / guitarras
  [36, 100], // pratos / ar
];


