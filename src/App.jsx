import React, { useEffect, useRef, useState } from 'react';
import { navigate } from './nav.js';
import { autoStart, isStarted, onUnlockStateChange, enterLayer, leaveLayer, getBands, setSpeed, setMuted, setPaused } from './audioEngine.js';

const LINKS = ['Graves', 'Espaço', 'Agudos'];
const DESCS = ['Graves e filtro ressonante', 'Ambiência espacial', 'Agudos isolados'];
const COLORS = ['#ff3c8c', '#ff7a45', '#ffc850', '#9dff7a', '#78e6ff', '#b78cff'];
const N = 90;

export default function App() {
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [speed, setSpeedState] = useState(1);
  const [muted, setMutedState] = useState(false);
  const [paused, setPausedState] = useState(false);
  const [file, setFile] = useState(null);
  const [active, setActive] = useState([]); // índices ativos
  const [touch] = useState(() => matchMedia('(hover: none)').matches);

  const [narrow] = useState(() => matchMedia('(max-width: 760px)').matches);
  const setLayer = (i, on) => {
    setActive((a) => (on ? [...new Set([...a, i])] : a.filter((x) => x !== i)));
    on ? enterLayer(i) : leaveLayer(i);
  };
  const canvasRef = useRef(null);
  const linkRefs = useRef([]);
  const partsRef = useRef(null);

  useEffect(() => onUnlockStateChange(setAudioBlocked), []);

  useEffect(() => {
    setPausedState(false);
    autoStart(file);
  }, [file]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!partsRef.current) {
      partsRef.current = Array.from({ length: N }, () => ({
        x: Math.random(), y: Math.random(), vx: (Math.random() - 0.5) * 0.0004,
        vy: (Math.random() - 0.5) * 0.0004, r: 1 + Math.random() * 2,
      }));
    }
    let small = innerWidth < 760;
    const resize = () => { canvas.width = innerWidth; canvas.height = innerHeight; small = innerWidth < 760; };
    resize();
    addEventListener('resize', resize);

    const sm = COLORS.map(() => 0); // energia suavizada por linha
    let intensity = 0, bassSm = 0, prevBass = 0, t = 0, raf, frameN = 0;
    let last = performance.now();
    const rings = [];
    const parts = partsRef.current;

    const frame = (now) => {
      const dt60 = Math.min(2, Math.max(0.25, ((now - last) / 1000) * 60));
      last = now;
      const { voices, bass, mid, treble } = getBands();
      const W = canvas.width, H = canvas.height;
      t += 0.02 * dt60;
      const decayVoice = Math.pow(0.9, dt60);
      const decayBass = Math.pow(0.88, dt60);
      const decayRing = Math.pow(0.96, dt60);
      let avgE = 0;
      for (let i = 0; i < voices.length; i++) {
        const v = voices[i];
        sm[i] = v > sm[i] ? v : sm[i] * decayVoice;
        avgE += sm[i] / sm.length;
      }
      intensity += (avgE - intensity) * (1 - Math.pow(1 - 0.03, dt60)); // "agitação" média, lenta
      bassSm = bass > bassSm ? bass : bassSm * decayBass;
      if (bass - prevBass > 0.12) rings.push({ r: 0, a: 0.7 });
      prevBass = bass;

      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';

      // anéis de impacto (surgem com batidas fortes e só com energia alta)
      for (let k = rings.length - 1; k >= 0; k--) {
        const g = rings[k];
        g.r += (6 + intensity * 14) * dt60; g.a *= decayRing;
        if (g.a < 0.02) { rings.splice(k, 1); continue; }
        if (intensity > 0.25) {
          ctx.beginPath(); ctx.arc(W / 2, H / 2, g.r, 0, 6.283);
          ctx.strokeStyle = `rgba(255,60,140,${g.a * Math.min(1, intensity * 2.5)})`;
          ctx.lineWidth = 2; ctx.stroke();
        }
      }

      // partículas em 1 único path/draw call por frame
      const visible = Math.floor((small ? N / 2 : N) * Math.min(1, intensity * 2.2));
      if (visible > 0) {
        ctx.fillStyle = `rgba(120,230,255,${(0.15 + treble * 0.85).toFixed(2)})`;
        ctx.beginPath();
        const speedMul = (1 + mid * 25) * dt60;
        const rMul = 1 + treble * 2.5;
        for (let k = 0; k < visible; k++) {
          const p = parts[k];
          p.x = (p.x + p.vx * speedMul + 1) % 1;
          p.y = (p.y + p.vy * speedMul + 1) % 1;
          const px = p.x * W;
          const py = p.y * H;
          const pr = p.r * rMul;
          ctx.moveTo(px + pr, py);
          ctx.arc(px, py, pr, 0, 6.283);
        }
        ctx.fill();
      }

      // uma linha por "instrumento": glow em 2 passadas sem shadowBlur (muito mais leve no Skia/Chrome)
      const top = H < 700 && W < 760 ? 110 : 80, span = H - top - 40;
      const step = small ? 10 : 6;
      COLORS.forEach((c, i) => {
        const threshold = i < 2 ? 0 : (i - 1) * 0.045; // as 2 primeiras sempre visíveis
        const vis = i < 2 ? 1 : Math.max(0, Math.min(1, (intensity - threshold) / 0.06));
        if (vis <= 0.01) return;
        const y0 = top + span * ((i + 0.5) / COLORS.length);
        const amp = 6 + sm[i] * 90;
        const freq = 0.006 + i * 0.003;
        ctx.beginPath();
        for (let x = 0; x <= W; x += step) {
          const env = Math.sin((x / W) * Math.PI); // afina nas pontas
          const y = y0 + env * amp * (
            Math.sin(x * freq + t * (1 + i * 0.4)) * 0.6 +
            Math.sin(x * freq * 2.3 - t * 1.7) * 0.4 * sm[i]);
          x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.strokeStyle = c;
        // halo de brilho (substitui shadowBlur)
        ctx.globalAlpha = vis * (0.14 + sm[i] * 0.2);
        ctx.lineWidth = 6 + sm[i] * 10;
        ctx.stroke();
        // núcleo brilhante da linha
        ctx.globalAlpha = vis * (0.45 + sm[i] * 0.55);
        ctx.lineWidth = 1.5 + sm[i] * 3;
        ctx.stroke();
      });
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';

      if (frameN % 4 === 0) {
        const energy = Math.min(1, mid * 0.6 + treble * 0.8).toFixed(2);
        linkRefs.current.forEach((el) => { if (el) el.style.setProperty('--energy', energy); });
      }
      frameN++;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', resize); };
  }, []);

  return (
    <>
      <canvas ref={canvasRef} className="particles" />
      <a href="/" onClick={(e) => { e.preventDefault(); navigate('/'); }}
        style={{ position: 'fixed', right: '1rem', bottom: '.6rem', zIndex: 6, color: '#fff', opacity: 0.35, fontSize: '.7rem', textDecoration: 'none' }}>
        ← home
      </a>
      <div className="scanlines" />

      <header className="topbar on">
        <span className="brand"><span>MARACATU</span></span>
        <nav className="menu">
          {LINKS.map((label, i) => (
            <a
              key={i}
              href="#"
              title={DESCS[i]}
              aria-pressed={active.includes(i)}
              ref={(el) => (linkRefs.current[i] = el)}
              className={active.includes(i) ? 'active' : ''}
              // desktop: hover | celular: toque liga/desliga
              onClick={(e) => { e.preventDefault(); if (touch) setLayer(i, !active.includes(i)); }}
              onMouseEnter={() => { if (!touch) setLayer(i, true); }}
              onMouseLeave={() => { if (!touch) setLayer(i, false); }}
            >{label}</a>
          ))}
          {(touch || narrow) && (
            <button className="reset" disabled={!active.length} onClick={() => active.forEach((i) => setLayer(i, false))}>
              ✕ Sem efeito
            </button>
          )}
        </nav>
        <div className="controls">
          <label className="mute file-btn" title="Testar com seu áudio" aria-label="Testar com seu áudio">
            📁
            <input type="file" accept="audio/*" onChange={(e) => setFile(e.target.files[0] || null)} />
          </label>
          <button
            className="mute"
            title={paused ? 'Reproduzir' : 'Pausar'}
            aria-label={paused ? 'Reproduzir' : 'Pausar'}
            onClick={() => {
              if (audioBlocked || !isStarted()) { setPausedState(false); return; }
              const next = !paused; setPausedState(next); setPaused(next);
            }}
          >
            {paused ? '▶' : '⏸'}
          </button>
          <button
            className="mute"
            title={muted ? 'Ativar som' : 'Silenciar'}
            aria-label={muted ? 'Ativar som' : 'Silenciar'}
            onClick={() => { const next = !muted; setMutedState(next); setMuted(next); }}
          >
            {muted ? '🔇' : '🔊'}
          </button>
          <label className="speed">
            Velocidade <b>{speed.toFixed(2)}x</b>
            <input type="range" min="0.5" max="1.5" step="0.05" value={speed}
              onChange={(e) => { const v = +e.target.value; setSpeedState(v); setSpeed(v); }} />
          </label>
        </div>
      </header>

      {audioBlocked && (
        <button className="audio-pill" type="button">
          🔊 Clique em qualquer lugar para ativar o som
        </button>
      )}
    </>
  );
}






