# Maracatu — Experiência Sonora

Experiência audiovisual interativa inspirada na era Flash. Uma única faixa toca em loop, linhas animadas reagem às frequências e os botões do menu modulam o som em tempo real.

**Stack:** React 19 · Vite · Tone.js

## Rodando localmente

```bash
npm install
npm run dev            # http://localhost:5173
npm run dev -- --host  # para testar no celular (mesma rede Wi‑Fi)
npm run build          # gera dist/
```

## Funcionalidades

- **Splash** com botão de início (necessário pela política de autoplay) e seletor de áudio local para testes.
- **Áudio:** `public/assets/audio/base.mp3` em loop. Sem o arquivo nem upload, toca uma batida sintética.
- **Efeitos no menu:**
  | Botão | Efeito |
  |---|---|
  | Graves | graves +9 dB e lowpass ressonante |
  | Espaço | reverb |
  | Agudos | highpass + brilho |
  
  No desktop: passe o mouse. No celular: toque para ligar/desligar; "✕ Sem efeito" desliga todos.
- **Visual:** uma linha por faixa de frequência (kick, baixo, corpo, voz, presença, ar). Quanto mais agitada a música, mais linhas, partículas e anéis aparecem.
- **Controles:** mudo e velocidade (0,5x–1,5x).

## Estrutura

```
public/assets/audio/base.mp3   faixa principal
src/audioEngine.js             cadeia de áudio, efeitos, análise de bandas
src/App.jsx                    UI e animação em canvas
src/style.css                  estilos
```

## Deploy na Vercel

1. Suba o repositório no GitHub e importe em vercel.com/new.
2. A Vercel detecta Vite sozinha: Build `npm run build`, Output `dist`. Nenhuma configuração extra é necessária.
3. Ou via CLI: `npx vercel`.

## Evoluindo para stems (Fase 2)

Em `src/audioEngine.js`, cada botão usa `layers[i].enter()/leave()`. Troque o `Tone.Player` único por N players sincronizados (`start(Tone.now() + 0.1)`), cada um com um `Tone.Volume` em `-Infinity`, e faça `enter/leave` animarem esse volume. Para as linhas do visual, substitua `VOICES` por um `Tone.Meter` por stem. Stems podem ser gerados com [Demucs](https://github.com/facebookresearch/demucs).



