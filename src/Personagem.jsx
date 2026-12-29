import React, { useEffect, useRef, useState } from 'react';
import { autoStart, onUnlockStateChange, getBands } from './audioEngine.js';
import { navigate } from './nav.js';
import { createPersonagemRenderer, COLORS } from './personagemCanvas.js';
import './personagem.css';

const lerp = (a, b, t) => a + (b - a) * t;

export default function Personagem() {
  const [audioBlocked, setAudioBlocked] = useState(false);

  const charCanvasRef = useRef(null);
  const charRendererRef = useRef(null);
  const mouse = useRef({ x: 0, y: 0, active: false });

  useEffect(() => onUnlockStateChange(setAudioBlocked), []);

  useEffect(() => {
    autoStart(null);
  }, []);

  useEffect(() => {
    const move = (e) => {
      mouse.current = { x: (e.clientX / innerWidth) * 2 - 1, y: (e.clientY / innerHeight) * 2 - 1, active: true };
    };
    addEventListener('pointermove', move);
    return () => removeEventListener('pointermove', move);
  }, []);

  useEffect(() => {
    if (charCanvasRef.current && !charRendererRef.current) {
      charRendererRef.current = createPersonagemRenderer(charCanvasRef.current);
    }
    const charRenderer = charRendererRef.current;
    const resize = () => charRenderer?.resize();
    resize();
    addEventListener('resize', resize);

    let raf, t = 0, cx = 0, cy = 0, level = 0, bassSm = 0;
    let last = performance.now();
    const sm = COLORS.map(() => 0);
    const loop = (now) => {
      const dt60 = Math.min(2, Math.max(0.25, ((now - last) / 1000) * 60));
      last = now;
      t += 0.016 * dt60;
      const m = mouse.current;
      // sem mouse/toque: balanço suave automático
      const tx = m.active ? m.x : Math.sin(t * 0.6) * 0.6;
      const ty = m.active ? m.y : Math.sin(t * 0.4) * 0.25;
      const faceK = 1 - Math.pow(1 - 0.08, dt60);
      cx = lerp(cx, tx, faceK); cy = lerp(cy, ty, faceK);

      // música: líquido sobe de baixo para cima conforme a energia média dos "instrumentos";
      // graves aumentam a ondulação da superfície
      const b = getBands();
      const decayVoice = Math.pow(0.95, dt60);
      const decayBass = Math.pow(0.9, dt60);
      let e = 0;
      for (let i = 0; i < b.voices.length; i++) {
        const x = b.voices[i];
        sm[i] = x > sm[i] ? x : sm[i] * decayVoice;
        e += sm[i] / sm.length;
      }
      bassSm = b.bass > bassSm ? b.bass : bassSm * decayBass;
      level = lerp(level, Math.min(1, e * 2.2), 1 - Math.pow(1 - 0.03, dt60));
      charRenderer?.draw(cx, cy, level, bassSm, t);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', resize); };
  }, []);

  return (
    <>
      <div className="pstage">
        <canvas ref={charCanvasRef} role="img" aria-label="Personagem" />
      </div>

      {audioBlocked && (
        <button className="audio-pill" type="button">
          🔊 Clique em qualquer lugar para ativar o som
        </button>
      )}

      <a className="pback" href="/" onClick={(e) => { e.preventDefault(); navigate('/'); }}>← home</a>
    </>
  );
}
