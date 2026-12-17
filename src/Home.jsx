import React, { useEffect, useRef, useState } from 'react';
import { navigate } from './nav.js';
import { start, stop, preload, enterLayer, leaveLayer, getBands, setSpeed, setMuted, setPaused } from './audioEngine.js';
import { SIL, P_BASE, P_EYES, P_NOSE, P_MOUTH } from './personagemPaths.js';
import './personagem.css';

const LINKS = ['Graves', 'Espaço', 'Agudos'];
const DESCS = ['Graves e filtro ressonante', 'Ambiência espacial', 'Agudos isolados'];
const COLORS = ['#ff3c8c', '#ff7a45', '#ffc850', '#9dff7a', '#78e6ff', '#b78cff'];
const N = 90;
const ZB = 560, ZT = 23; // faixa vertical da personagem

const lerp = (a, b, t) => a + (b - a) * t;

export default function Home() {
  const [started, setStarted] = useState(false);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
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

  const eyes = useRef(null), nose = useRef(null), mouth = useRef(null);
  const wave1 = useRef(null), wave2 = useRef(null);
  const mouse = useRef({ x: 0, y: 0, active: false });

  useEffect(() => {
    const move = (e) => {
      mouse.current = { x: (e.clientX / innerWidth) * 2 - 1, y: (e.clientY / innerHeight) * 2 - 1, active: true };
    };
    addEventListener('pointermove', move);
    return () => removeEventListener('pointermove', move);
  }, []);

  useEffect(() => {
    let dead = false;
    stop(); // garante que música não toque antes do load desta tela
    setReady(false);

    const canvas = canvasRef.current;
    if (canvas) {
      canvas.width = innerWidth;
      canvas.height = innerHeight;
    }
    if (!partsRef.current) {
      partsRef.current = Array.from({ length: N }, () => ({
        x: Math.random(), y: Math.random(), vx: (Math.random() - 0.5) * 0.0004,
        vy: (Math.random() - 0.5) * 0.0004, r: 1 + Math.random() * 2,
      }));
    }

    const domReady = new Promise((res) => {
      const done = () => requestAnimationFrame(() => requestAnimationFrame(res));
      if (document.readyState === 'complete') done();
      else addEventListener('load', done, { once: true });
    });
    const fontsReady = document.fonts ? document.fonts.ready : Promise.resolve();

    Promise.all([preload(file), domReady, fontsReady]).then(() => {
      if (!dead) setReady(true);
    });
    return () => { dead = true; };
  }, [file]);

  async function begin() {
    if (!ready) return;
    setLoading(true);
    await start(file);
    setPausedState(false);
    setLoading(false);
    setStarted(true);
  }

  useEffect(() => {
    if (!started) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const resize = () => { canvas.width = innerWidth; canvas.height = innerHeight; };
    const small = innerWidth < 760;
    resize();
    addEventListener('resize', resize);

    const sm = COLORS.map(() => 0); // energia suavizada por instrumento
    let intensity = 0, bassSm = 0, prevBass = 0, t = 0, raf, frameN = 0;
    let cx = 0, cy = 0, level = 0;
    const rings = [];
    const parts = partsRef.current;
    const tr = (el, k, x, y) => el && el.setAttribute('transform', `translate(${(x * k).toFixed(2)} ${(y * k * 0.55).toFixed(2)})`);

    const frame = () => {
      const { voices, bass, mid, treble } = getBands();
      const W = canvas.width, H = canvas.height;
      t += 0.02;
      let avgE = 0;
      voices.forEach((v, i) => {
        sm[i] = v > sm[i] ? v : sm[i] * 0.92;
        avgE += sm[i] / sm.length;
      });
      intensity += (avgE - intensity) * 0.03; // "agitação" média, lenta
      bassSm = bass > bassSm ? bass : bassSm * 0.88;
      if (bass - prevBass > 0.12) rings.push({ r: 0, a: 0.7 });
      prevBass = bass;

      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';

      // anéis de impacto circulares (surgem com batidas fortes e energia alta)
      for (let k = rings.length - 1; k >= 0; k--) {
        const g = rings[k];
        g.r += 6 + intensity * 14; g.a *= 0.96;
        if (g.a < 0.02) { rings.splice(k, 1); continue; }
        if (intensity > 0.25) {
          ctx.beginPath(); ctx.arc(W / 2, H / 2, g.r, 0, 6.283);
          ctx.strokeStyle = `rgba(255,60,140,${g.a * Math.min(1, intensity * 2.5)})`;
          ctx.lineWidth = 2; ctx.stroke();
        }
      }

      // partículas: mais delas surgem quanto mais agitada a música
      const visible = Math.floor((small ? N / 2 : N) * Math.min(1, intensity * 2.2));
      ctx.fillStyle = `rgba(120,230,255,${(0.15 + treble * 0.85).toFixed(2)})`;
      for (let k = 0; k < visible; k++) {
        const p = parts[k];
        p.x = (p.x + p.vx * (1 + mid * 25) + 1) % 1;
        p.y = (p.y + p.vy * (1 + mid * 25) + 1) % 1;
        ctx.beginPath();
        ctx.arc(p.x * W, p.y * H, p.r * (1 + treble * 2.5), 0, 6.283);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';

      // Personagem ao centro: parallax do rosto seguindo o mouse + preenchimento líquido
      const m = mouse.current;
      const tx = m.active ? m.x : Math.sin(t * 0.5) * 0.6;
      const ty = m.active ? m.y : Math.sin(t * 0.35) * 0.25;
      cx = lerp(cx, tx, 0.08); cy = lerp(cy, ty, 0.08);
      tr(eyes.current, 8, cx, cy);
      tr(nose.current, 10, cx, cy);
      tr(mouth.current, 8, cx, cy);

      level = lerp(level, Math.min(1, avgE * 2.2), 0.03);
      const top = ZB - level * (ZB - ZT);
      const amp = 3 + bassSm * 10;
      const surf = (ph, a) => {
        let d = `M300 ${ZB + 20}L300 ${top.toFixed(1)}`;
        for (let x = 300; x <= 780; x += 20) d += `L${x} ${(top + Math.sin(x * 0.035 + t * 2.2 + ph) * a).toFixed(1)}`;
        return `${d}L780 ${ZB + 20}Z`;
      };
      wave1.current?.setAttribute('d', surf(0, amp));
      wave2.current?.setAttribute('d', surf(2.1, amp * 0.8));

      linkRefs.current.forEach((el) => {
        if (el && frameN % 4 === 0) el.style.setProperty('--energy', (mid * 0.6 + treble * 0.8).toFixed(2));
      });
      frameN++;
      raf = requestAnimationFrame(frame);
    };
    frame();
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', resize); };
  }, [started]);

  return (
    <>
      <canvas ref={canvasRef} className="particles" />

      <div className="pstage">
        <svg viewBox="0 0 1024 575" role="img" aria-label="Personagem">
          <defs>
            <clipPath id="sil"><path d={SIL} /></clipPath>
            <linearGradient id="liquid" gradientUnits="userSpaceOnUse" x1="0" y1={ZB} x2="0" y2={ZT}>
              {COLORS.map((c, i) => <stop key={i} offset={i / (COLORS.length - 1)} stopColor={c} />)}
            </linearGradient>
          </defs>

          {/* preenchimento pela música: líquido com degradê das 6 cores */}
          <g clipPath="url(#sil)" opacity=".9">
            <path ref={wave2} fill="url(#liquid)" opacity=".55" d="" />
            <path ref={wave1} fill="url(#liquid)" d="" />
          </g>

          {/* vetor puro (de ref/mulher.svg) separado em camadas independentes */}
          <g fill="#fff">
            <path d={P_BASE} />
            <path ref={eyes} d={P_EYES} />
            <path ref={nose} d={P_NOSE} />
            <path ref={mouth} d={P_MOUTH} />
          </g>
        </svg>
      </div>

      <div className="scanlines" />

      <header className={`topbar ${started ? 'on' : ''}`}>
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
          <button
            className="mute"
            title={paused ? 'Reproduzir' : 'Pausar'}
            aria-label={paused ? 'Reproduzir' : 'Pausar'}
            onClick={() => { const next = !paused; setPausedState(next); setPaused(next); }}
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

      <div style={{ position: 'fixed', right: '1rem', bottom: '.6rem', zIndex: 6, display: 'flex', gap: '.8rem', fontSize: '.7rem' }}>
        <a href="/step1" onClick={(e) => { e.preventDefault(); navigate('/step1'); }} style={{ color: '#fff', opacity: 0.35, textDecoration: 'none' }}>step1</a>
        <a href="/step2" onClick={(e) => { e.preventDefault(); navigate('/step2'); }} style={{ color: '#fff', opacity: 0.35, textDecoration: 'none' }}>step2</a>
      </div>

      <section className={`splash ${started ? 'hide' : ''}`}>
        <h1 className="title"><span>MARACATU</span></h1>
        {(!ready || loading) ? (
          <div className="loader" role="status" aria-live="polite">
            <div className="spinner" />
            <span>Carregando recursos…</span>
          </div>
        ) : (
          <button className="start" onClick={begin}>
            Iniciar Experiência Sonora
          </button>
        )}
        <label className="file">
          ou teste com seu áudio:
          <input type="file" accept="audio/*" onChange={(e) => setFile(e.target.files[0] || null)} />
        </label>
        <p className="tip">🎧 use fones para melhor experiência</p>
      </section>
    </>
  );
}
