import { h, prefersReducedMotion, sleep, svg } from './dom';

const VB_W = 1000;
const VB_H = 640;

interface Point {
  x: number;
  y: number;
}

/** Positions (in viewBox units) of every symbol the planchette can visit. */
const positions = new Map<string, Point>();
const labels = new Map<string, SVGTextElement>();

function arcLetters(group: SVGGElement, letters: string, radius: number, from: number, to: number, size: number): void {
  const cx = VB_W / 2;
  const cy = 900;
  [...letters].forEach((ch, i) => {
    const t = letters.length === 1 ? 0.5 : i / (letters.length - 1);
    const angle = from + (to - from) * t; // degrees; 270 is straight up
    const rad = (angle * Math.PI) / 180;
    const x = cx + Math.cos(rad) * radius;
    const y = cy + Math.sin(rad) * radius;
    const text = svg('text', { x, y, 'font-size': size, transform: `rotate(${angle + 90} ${x} ${y})`, class: 'board-glyph' }, ch);
    group.append(text);
    positions.set(ch, { x, y: y - size * 0.32 });
    labels.set(ch, text);
  });
}

function buildSvg(): SVGSVGElement {
  const root = svg('svg', { viewBox: `0 0 ${VB_W} ${VB_H}`, class: 'board-svg', 'aria-hidden': 'true', focusable: 'false' });
  const defs = svg('defs');
  defs.innerHTML = `
    <linearGradient id="wood" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#7a4424"/><stop offset=".45" stop-color="#5a2f18"/><stop offset="1" stop-color="#3a1c0e"/>
    </linearGradient>
    <radialGradient id="candle" cx=".5" cy=".42" r=".65">
      <stop offset="0" stop-color="#ffcf7a" stop-opacity=".28"/><stop offset=".6" stop-color="#ffcf7a" stop-opacity=".05"/><stop offset="1" stop-color="#000" stop-opacity=".35"/>
    </radialGradient>
    <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".012 .45" numOctaves="3" seed="7"/><feColorMatrix values="0 0 0 0 .2  0 0 0 0 .1  0 0 0 0 .05  0 0 0 .35 0"/><feComposite in2="SourceGraphic" operator="in"/></filter>`;
  root.append(defs);
  root.append(svg('rect', { x: 6, y: 6, width: VB_W - 12, height: VB_H - 12, rx: 46, fill: 'url(#wood)' }));
  root.append(svg('rect', { x: 6, y: 6, width: VB_W - 12, height: VB_H - 12, rx: 46, fill: '#000', filter: 'url(#grain)' }));
  root.append(svg('rect', { x: 6, y: 6, width: VB_W - 12, height: VB_H - 12, rx: 46, fill: 'url(#candle)' }));
  root.append(svg('rect', { x: 26, y: 26, width: VB_W - 52, height: VB_H - 52, rx: 32, fill: 'none', class: 'board-rule' }));
  root.append(svg('rect', { x: 34, y: 34, width: VB_W - 68, height: VB_H - 68, rx: 26, fill: 'none', class: 'board-rule thin' }));

  // Sun (YES side) and moon (NO side).
  const sun = svg('g', { class: 'board-ornament', transform: 'translate(92 98)' });
  sun.append(svg('circle', { r: 22 }));
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    sun.append(svg('line', { x1: Math.cos(a) * 30, y1: Math.sin(a) * 30, x2: Math.cos(a) * 42, y2: Math.sin(a) * 42 }));
  }
  const moon = svg('g', { class: 'board-ornament', transform: 'translate(908 98)' });
  moon.append(svg('path', { d: 'M 10 -30 A 32 32 0 1 0 10 30 A 24 24 0 1 1 10 -30 Z' }));
  root.append(sun, moon);

  const glyphs = svg('g', { class: 'board-glyphs' });
  const word = (ch: string, x: number, y: number, size: number) => {
    const t = svg('text', { x, y, 'font-size': size, class: 'board-glyph board-word' }, ch);
    glyphs.append(t);
    positions.set(ch, { x, y: y - size * 0.32 });
    labels.set(ch, t);
  };
  word('YES', 196, 122, 52);
  word('NO', 804, 122, 52);
  arcLetters(glyphs, 'ABCDEFGHIJKLM', 680, 235, 305, 58);
  arcLetters(glyphs, 'NOPQRSTUVWXYZ', 590, 235, 305, 54);
  '1234567890'.split('').forEach((d, i) => {
    const x = 311 + i * 42;
    const t = svg('text', { x, y: 482, 'font-size': 40, class: 'board-glyph' }, d);
    glyphs.append(t);
    positions.set(d, { x, y: 469 });
    labels.set(d, t);
  });
  word('GOOD BYE', 500, 592, 40);
  root.append(glyphs);
  return root;
}

function planchetteSvg(): SVGSVGElement {
  const p = svg('svg', { viewBox: '0 0 120 150', class: 'planchette-svg', 'aria-hidden': 'true' });
  p.innerHTML = `
    <defs><radialGradient id="lens" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".5" stop-color="#cfd6ea" stop-opacity=".12"/><stop offset="1" stop-color="#cfd6ea" stop-opacity=".02"/></radialGradient></defs>
    <path d="M60 4 C 100 4 116 40 116 70 C 116 108 86 134 60 146 C 34 134 4 108 4 70 C 4 40 20 4 60 4 Z" class="planchette-body"/>
    <path d="M60 12 C 94 12 108 42 108 70 C 108 104 82 126 60 137 C 38 126 12 104 12 70 C 12 42 26 12 60 12 Z" class="planchette-inlay"/>
    <circle cx="60" cy="52" r="24" class="planchette-ring"/>
    <circle cx="60" cy="52" r="20" fill="url(#lens)"/>
    <circle cx="28" cy="118" r="4" class="planchette-foot"/><circle cx="92" cy="118" r="4" class="planchette-foot"/><circle cx="60" cy="140" r="3" class="planchette-foot"/>`;
  return p;
}

export interface Board {
  element: HTMLElement;
  /** Element that holds the call to action in the centre of the board. */
  prompt: HTMLElement;
  /** Spell a word, then land on YES or NO. Resolves when finished or skipped. */
  spell(word: string, answer: 'YES' | 'NO'): Promise<void>;
  skip(): void;
  rest(): void;
  setDragging(on: boolean): void;
  /** Called on every planchette move (for sound). */
  onStep?: (symbol: string, isAnswer: boolean) => void;
}

export function createBoard(): Board {
  const svgEl = buildSvg();
  const planchette = h('div', { class: 'planchette' });
  planchette.append(planchetteSvg());
  const prompt = h('div', { class: 'board-prompt' });
  const surface = h('div', { class: 'board-surface' }, svgEl, planchette);
  const element = h('div', { class: 'board' }, surface, prompt);
  let skipToken = 0;

  const moveTo = (pt: Point, wobble = 0) => {
    planchette.style.left = `${(pt.x / VB_W) * 100}%`;
    planchette.style.top = `${(pt.y / VB_H) * 100}%`;
    planchette.style.setProperty('--tilt', `${wobble}deg`);
  };
  const rest = () => {
    moveTo({ x: 840, y: 520 }, -14);
    labels.forEach((l) => l.classList.remove('lit'));
  };
  rest();

  const board: Board = {
    element,
    prompt,
    rest,
    skip() {
      skipToken++;
    },
    setDragging(on) {
      element.classList.toggle('dragging', on);
    },
    async spell(word, answer) {
      const token = ++skipToken;
      element.classList.add('channelling');
      labels.forEach((l) => l.classList.remove('lit'));
      const stops = [...word.toUpperCase()].filter((c) => positions.has(c));
      if (!prefersReducedMotion()) {
        for (const [i, ch] of [...stops, answer].entries()) {
          if (token !== skipToken) break;
          moveTo(positions.get(ch)!, i % 2 ? 7 : -7);
          board.onStep?.(ch, false);
          await sleep(ch === answer ? 520 : 430);
          if (ch === answer) board.onStep?.(ch, true);
          if (token !== skipToken) break;
          const label = labels.get(ch)!;
          label.classList.add('lit');
          setTimeout(() => label.classList.remove('lit'), 900);
          await sleep(ch === answer ? 700 : 160);
        }
      }
      if (prefersReducedMotion()) board.onStep?.(answer, true);
      moveTo(positions.get(answer)!, 0);
      labels.get(answer)!.classList.add('lit');
      element.classList.remove('channelling');
    },
  };
  return board;
}
