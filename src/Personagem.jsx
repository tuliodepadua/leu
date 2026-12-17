import React, { useEffect, useRef, useState } from 'react';
import { start, stop, preload, getBands } from './audioEngine.js';
import { navigate } from './nav.js';
import { SIL, P_BASE, P_EYES, P_NOSE, P_MOUTH } from './personagemPaths.js';
import './personagem.css';

// Mesmas 6 cores/"instrumentos" da página principal (VOICES do audioEngine)
const COLORS = ['#ff3c8c', '#ff7a45', '#ffc850', '#9dff7a', '#78e6ff', '#b78cff'];
const ZB = 560, ZT = 23; // faixa vertical da personagem

const lerp = (a, b, t) => a + (b - a) * t;

export default function Personagem() {
  const [started, setStarted] = useState(false);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [file, setFile] = useState(null);

  const eyes = useRef(null), nose = useRef(null), mouth = useRef(null);
  const wave1 = useRef(null), wave2 = useRef(null);
  const mouse = useRef({ x: 0, y: 0, active: false });

  useEffect(() => {
    let dead = false;
    stop(); // para qualquer áudio anterior até o load desta tela terminar e o usuário iniciar
    setReady(false);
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

  useEffect(() => {
    const move = (e) => {
      mouse.current = { x: (e.clientX / innerWidth) * 2 - 1, y: (e.clientY / innerHeight) * 2 - 1, active: true };
    };
    addEventListener('pointermove', move);
    return () => removeEventListener('pointermove', move);
  }, []);

  useEffect(() => {
    if (!started) return;
    let raf, t = 0, cx = 0, cy = 0, level = 0, bassSm = 0;
    const sm = COLORS.map(() => 0);
    const tr = (el, k, x, y) => el && el.setAttribute('transform', `translate(${(x * k).toFixed(2)} ${(y * k * 0.55).toFixed(2)})`);
    const loop = () => {
      t += 0.016;
      const m = mouse.current;
      // sem mouse/toque: balanço suave automático
      const tx = m.active ? m.x : Math.sin(t * 0.6) * 0.6;
      const ty = m.active ? m.y : Math.sin(t * 0.4) * 0.25;
      cx = lerp(cx, tx, 0.08); cy = lerp(cy, ty, 0.08);
      tr(eyes.current, 8, cx, cy);
      tr(nose.current, 10, cx, cy);
      tr(mouth.current, 8, cx, cy);

      // música: líquido sobe de baixo para cima conforme a energia média dos "instrumentos";
      // graves aumentam a ondulação da superfície
      const b = getBands();
      let e = 0;
      b.voices.forEach((x, i) => { sm[i] = x > sm[i] ? x : sm[i] * 0.95; e += sm[i] / sm.length; });
      bassSm = b.bass > bassSm ? b.bass : bassSm * 0.9;
      level = lerp(level, Math.min(1, e * 2.2), 0.03);
      const top = ZB - level * (ZB - ZT);
      const amp = 3 + bassSm * 10;
      const surf = (ph, a) => {
        let d = `M300 ${ZB + 20}L300 ${top.toFixed(1)}`;
        for (let x = 300; x <= 780; x += 20) d += `L${x} ${(top + Math.sin(x * 0.035 + t * 2.2 + ph) * a).toFixed(1)}`;
        return `${d}L780 ${ZB + 20}Z`;
      };
      wave1.current?.setAttribute('d', surf(0, amp));
      wave2.current?.setAttribute('d', surf(2.1, amp * 0.8));
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [started]);

  async function begin() {
    if (!ready) return;
    setLoading(true);
    await start(file);
    setLoading(false);
    setStarted(true);
  }

  return (
    <>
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

          {/* vetor puro (de ref/mulher.svg) separado em camadas independentes, sem máscaras */}
          <g fill="#fff">
            <path d={P_BASE} />
            <path ref={eyes} d={P_EYES} />
            <path ref={nose} d={P_NOSE} />
            <path ref={mouth} d={P_MOUTH} />
          </g>
        </svg>
      </div>

      <a className="pback" href="/" onClick={(e) => { e.preventDefault(); navigate('/'); }}>← home</a>

      <section className={`splash ${started ? 'hide' : ''}`}>
        <h1 className="title"><span>MARACATU</span></h1>
        {(!ready || loading) ? (
          <div className="loader" role="status" aria-live="polite">
            <div className="spinner" />
            <span>Carregando recursos…</span>
          </div>
        ) : (
          <button className="start" onClick={begin}>
            Iniciar teste da personagem
          </button>
        )}
        <label className="file">
          ou teste com seu áudio:
          <input type="file" accept="audio/*" onChange={(e) => setFile(e.target.files[0] || null)} />
        </label>
        <p className="tip">🎧 mexa o mouse para ela virar o rosto</p>
      </section>
    </>
  );
}
