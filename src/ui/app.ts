import { formatBytes } from '../core/bytes';
import { holdPlanchette, type PlanchetteOutcome } from '../core/seance';
import type { Bytes, ContainerEntry, FormatHandler, SniffContext } from '../core/types';
import { HANDLERS } from '../formats/registry';
import { renderXray } from './xray';
import { createBoard, type Board } from './board';
import { baseName, h, prefersReducedMotion } from './dom';
import { renderRevived, type Rendered } from './render';
import { classifyLiving, type Living, type LivingInput } from '../possess/index';
import { decodeLivingImage, possessionGallery } from './possession';
import { miniPreview } from './preview';
import { filesFromDrop, massSeance, type IncomingFile } from './batch';
import { SpiritSound } from './sound';

interface Summoned {
  name: string;
  bytes: Bytes;
  ctx: SniffContext;
}

/** The word the planchette spells for each spirit. */
function spellingFor(outcome: PlanchetteOutcome): string {
  if (!outcome.ok) return '';
  const { handler, result } = outcome;
  if (handler.id === 'legacy-text') {
    const enc = result.meta.find(([k]) => k === 'Encoding')?.[1] ?? '';
    return enc.startsWith('EBCDIC') ? 'EBCDIC' : enc.startsWith('Mac') ? 'MACROMAN' : enc.startsWith('IBM') ? 'CP437' : 'ASCII';
  }
  return (
    {
      macpaint: 'MACPAINT',
      pcx: 'PCX',
      'iff-ilbm': 'ILBM',
      'zx-scr': 'SPECTRUM',
      koala: 'KOALA',
      netpbm: 'NETPBM',
      xbm: 'XBM',
      write: 'WRITE',
      wordstar: 'WORDSTAR',
      cardfile: 'CARDFILE',
      dbase: 'DBASE',
      ansi: 'ANSI',
      uuencode: 'UUENCODE',
      binhex: 'BINHEX',
      'lotus-wk1': 'LOTUS',
    }[handler.id] ?? handler.id.toUpperCase()
  );
}

function lifespan(f: FormatHandler): string {
  return `${f.born}–${f.died}`;
}

export function mountApp(root: HTMLElement): void {
  const board: Board = createBoard();
  const sound = new SpiritSound();
  board.onStep = (symbol, isAnswer) => {
    if (!isAnswer) sound.scrape(420);
    else if (symbol === 'YES') sound.yes();
    else sound.no();
  };
  const soundButton = h('button', { type: 'button', class: 'chip sound-toggle', 'aria-pressed': 'false' }, 'Sound off');
  soundButton.addEventListener('click', async () => {
    await sound.setEnabled(!sound.enabled);
    soundButton.setAttribute('aria-pressed', String(sound.enabled));
    soundButton.textContent = sound.enabled ? 'Sound on' : 'Sound off';
  });
  const fileInput = h('input', { type: 'file', id: 'file-input', class: 'sr-only', tabindex: -1, multiple: true });
  const chooseButton = h('button', { type: 'button', class: 'button button-primary' }, 'Choose a file');
  const skipButton = h('button', { type: 'button', class: 'chip skip', hidden: true }, 'Skip the ritual');
  const announcer = h('p', { class: 'sr-only', 'aria-live': 'assertive' });
  board.prompt.append(
    h('p', { class: 'prompt-title' }, 'Drop any file on the board'),
    h('p', { class: 'prompt-sub' }, 'Dead formats come back to life. Living files get possessed by dead machines. Drop a whole folder for a mass séance. Nothing leaves your browser.'),
    h('div', { class: 'prompt-actions' }, chooseButton, skipButton),
  );

  const result = h('section', { id: 'resurrection', class: 'resurrection', 'aria-labelledby': 'result-title', hidden: true });
  const trail: Summoned[] = [];
  let current: Rendered | undefined;
  let busy = false;

  const sampleCache = new Map<string, Promise<Bytes>>();
  const fetchSample = (path: string): Promise<Bytes> => {
    let p = sampleCache.get(path);
    if (!p) {
      p = fetch(`./samples/${path}`).then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        return new Uint8Array(await res.arrayBuffer());
      });
      p.catch(() => sampleCache.delete(path));
      sampleCache.set(path, p);
    }
    return p;
  };
  const spirits = buildSpirits((f) => summonSample(f.sample!), fetchSample);
  const livingSection = buildLiving((path) => summonSample(path));

  root.append(
    h(
      'header',
      { class: 'masthead' },
      h('div', { class: 'wordmark' }, h('h1', null, 'Planchette'), h('p', { class: 'tagline' }, 'Speak with the files the future forgot.')),
      h(
        'nav',
        { 'aria-label': 'Sections' },
        h('a', { href: '#spirits' }, 'The spirits'),
        h('a', { href: '#possession' }, 'Possess the living'),
        h('a', { href: '#ritual' }, 'How it works'),
        h('a', { href: 'https://github.com/KayraYavuz/planchette', rel: 'noopener' }, 'Source code'),
        soundButton,
      ),
    ),
    h('main', null, h('section', { class: 'altar', 'aria-label': 'spirit board: drop or choose a file' }, board.element, fileInput, announcer), result, spirits, livingSection, buildRitual()),
    h(
      'footer',
      { class: 'colophon' },
      h('p', null, 'Planchette runs entirely in your browser. Files you open are never uploaded, stored or tracked, and it keeps working offline.'),
      h('p', null, 'Made for the Kiroween 2026 hackathon. Open source under the MIT licence.'),
    ),
  );

  chooseButton.addEventListener('click', () => fileInput.click());
  skipButton.addEventListener('click', () => board.skip());
  fileInput.addEventListener('change', async () => {
    const files = [...(fileInput.files ?? [])];
    fileInput.value = '';
    await intake(files.map((file) => ({ path: file.name, file })));
  });

  // Drag and drop anywhere on the page, with the board as the visual target.
  let depth = 0;
  window.addEventListener('dragenter', (e) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    depth++;
    board.setDragging(true);
  });
  window.addEventListener('dragleave', () => {
    depth = Math.max(0, depth - 1);
    if (!depth) board.setDragging(false);
  });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', async (e) => {
    e.preventDefault();
    depth = 0;
    board.setDragging(false);
    if (e.dataTransfer) await intake(await filesFromDrop(e.dataTransfer));
  });

  /** One file gets a full séance; several (or a folder) get a mass séance. */
  async function intake(files: IncomingFile[]): Promise<void> {
    if (files.length === 1) await openFile(files[0]!.file.name, new Uint8Array(await files[0]!.file.arrayBuffer()), {});
    else if (files.length > 1) await showMass(files);
  }

  async function showMass(files: IncomingFile[]): Promise<void> {
    if (busy) board.skip();
    busy = true;
    trail.length = 0;
    announcer.textContent = `The spirits count ${files.length} files.`;
    skipButton.hidden = prefersReducedMotion();
    board.element.classList.add('summoning');
    await board.spell(String(files.length), 'YES');
    board.element.classList.remove('summoning');
    skipButton.hidden = true;
    resetResult();
    result.append(
      h(
        'div',
        { class: 'result-head' },
        h('h2', { id: 'result-title', tabindex: -1 }, `${files.length} files at the séance`),
        h('p', null, 'Every file is identified by its bytes and checksummed with SHA-256. Open any of them for a full séance, or take everything home: one ZIP with the modern renditions of every resurrected file and a manifest for your records.'),
      ),
      massSeance(files, (name, bytes) => void openFile(name, bytes, {})),
    );
    focusTitle();
    busy = false;
  }

  async function summonSample(path: string): Promise<void> {
    try {
      const bytes = await fetchSample(path);
      board.element.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
      await openFile(path.replace(/^.*\//, ''), bytes, {});
    } catch {
      announcer.textContent = `The sample ${path} could not be loaded.`;
    }
  }

  async function openFile(name: string, bytes: Bytes, ctx: SniffContext, opts: { nested?: boolean; forceId?: string } = {}): Promise<void> {
    if (busy) board.skip();
    busy = true;
    if (!opts.nested) trail.length = 0;
    const summoned: Summoned = { name, bytes, ctx: { ...ctx, filename: name } };
    if (!opts.forceId) trail.push(summoned);
    const t0 = performance.now();
    const outcome = holdPlanchette(bytes, summoned.ctx, opts.forceId);
    const ms = performance.now() - t0;
    const living = outcome.ok || opts.forceId ? null : classifyLiving(bytes, name);
    const word = living ? 'ALIVE' : spellingFor(outcome);
    announcer.textContent = outcome.ok ? `The spirits spell ${word.split('').join(' ')}.` : living ? 'The spirits spell A L I V E, and answer no: this file is not dead.' : 'The spirits answer no.';
    skipButton.hidden = prefersReducedMotion();
    board.element.classList.add('summoning');
    await board.spell(word, outcome.ok ? 'YES' : 'NO');
    board.element.classList.remove('summoning');
    skipButton.hidden = true;
    if (living) await showLiving(summoned, living);
    else showResult(summoned, outcome, ms);
    busy = false;
  }

  function resetResult(): void {
    current?.dispose?.();
    current = undefined;
    result.hidden = false;
    result.replaceChildren();
    if (trail.length > 1) result.append(breadcrumbs());
  }

  function breadcrumbs(): HTMLElement {
    const crumbs = h('nav', { class: 'crumbs', 'aria-label': 'Nested files' });
    trail.forEach((t, i) => {
      if (i) crumbs.append(h('span', { 'aria-hidden': 'true' }, ' › '));
      crumbs.append(
        i === trail.length - 1
          ? h('span', { 'aria-current': 'page' }, t.name)
          : h('button', {
              type: 'button',
              class: 'link',
              onclick: () => {
                trail.length = i;
                void openFile(t.name, t.bytes, t.ctx, { nested: true });
              },
            }, t.name),
      );
    });
    return crumbs;
  }

  async function showLiving(s: Summoned, living: Living): Promise<void> {
    let input: LivingInput;
    try {
      input =
        living.kind === 'image'
          ? { kind: 'image', name: s.name, rgba: await decodeLivingImage(s.bytes), bytes: s.bytes }
          : { kind: living.kind, name: s.name, text: new TextDecoder().decode(s.bytes), bytes: s.bytes };
    } catch {
      showResult(s, holdPlanchette(s.bytes, s.ctx), 0);
      return;
    }
    showPossession(
      `${s.name} is still alive`,
      `It is ${living.label}, so there is nothing to resurrect. Planchette can possess it instead: each machine below rewrites it under its real limits, and every file is read back by Planchette's own decoder to prove it.`,
      input,
    );
  }

  function showPossession(title: string, lede: string, input: LivingInput, excludeHandler?: string): void {
    resetResult();
    result.append(
      h('div', { class: 'result-head living' }, h('h2', { id: 'result-title', tabindex: -1 }, title), h('p', { class: 'lede' }, lede)),
      possessionGallery(input, (fileName, bytes) => void openFile(fileName, bytes, {}, { nested: true }), excludeHandler),
    );
    focusTitle();
  }

  function showResult(s: Summoned, outcome: PlanchetteOutcome, ms: number): void {
    resetResult();

    if (!outcome.ok) {
      result.append(
        h(
          'div',
          { class: 'result-head silent' },
          h('h2', { id: 'result-title', tabindex: -1 }, `${s.name} did not answer`),
          h('p', { class: 'lede' }, outcome.reason),
          h('p', null, 'Planchette can only speak with the spirits listed below. If you think this file belongs to one of them, ask that spirit directly; the X-ray shows what the bytes look like.'),
          askOthers(s, outcome, undefined),
          askAny(s),
        ),
        renderXray(s.bytes, [], outcome.stats),
      );
      focusTitle();
      return;
    }

    const { handler, result: res, confidence } = outcome;
    const rendered = renderRevived(res.revived, {
      base: baseName(s.name),
      onNested: (entry: ContainerEntry) => void openFile(entry.name, entry.bytes, entry.macType ? { macType: entry.macType } : {}, { nested: true }),
    });
    current = rendered;

    const revived = res.revived;
    const transmigrate =
      revived.kind === 'image'
        ? h(
            'button',
            {
              type: 'button',
              class: 'button',
              onclick: () =>
                showPossession(
                  `${s.name}, transmigrated`,
                  `The resurrected ${handler.name} picture, possessed by other dead machines. Each one rewrites it under its own limits.`,
                  { kind: 'image', name: s.name, rgba: { width: revived.width, height: revived.height, data: revived.rgba } },
                  handler.id,
                ),
            },
            'Possess it into other machines',
          )
        : null;
    const exportsList = rendered.exports.length
      ? h('div', { class: 'exports' }, rendered.exports.map((x) => h('button', { type: 'button', class: 'button', onclick: x.run }, x.label)), transmigrate)
      : h('p', { class: 'hint' }, 'Open a buried file to bring it back.');

    const certificate = h(
      'aside',
      { class: 'certificate', 'aria-labelledby': 'cert-title' },
      h('h3', { id: 'cert-title' }, 'Death certificate'),
      h(
        'dl',
        null,
        h('dt', null, 'Format'), h('dd', null, handler.name),
        h('dt', null, 'Lived'), h('dd', null, lifespan(handler)),
        h('dt', null, 'Born to'), h('dd', null, handler.origin),
        h('dt', null, 'Cause of death'), h('dd', null, handler.causeOfDeath),
      ),
      h('p', { class: 'epitaph' }, handler.epitaph),
      h('h4', null, 'This file'),
      h('dl', null, h('dt', null, 'Name'), h('dd', null, s.name), h('dt', null, 'Size'), h('dd', null, formatBytes(s.bytes.length)), res.meta.flatMap(([k, v]) => [h('dt', null, k), h('dd', null, v)])),
      res.warnings.length ? h('ul', { class: 'warnings' }, res.warnings.map((w) => h('li', null, w))) : null,
      h('h4', null, 'Bring it into the present'),
      exportsList,
      askOthers(s, outcome, handler),
    );

    result.append(
      h(
        'div',
        { class: 'result-head' },
        h('h2', { id: 'result-title', tabindex: -1 }, `${s.name} has returned`),
        h('p', { class: 'lede' }, `Recognised as ${handler.name} with ${Math.round(confidence * 100)}% confidence and decoded in ${ms < 1 ? 'under a millisecond' : `${Math.round(ms)} ms`}, without leaving this tab.`),
      ),
      h('div', { class: 'result-grid' }, h('div', { class: `stage kind-${res.revived.kind}` }, rendered.stage), certificate),
      renderXray(s.bytes, res.regions, outcome.stats),
    );
    focusTitle();
  }

  function askOthers(s: Summoned, outcome: PlanchetteOutcome, chosen: FormatHandler | undefined): HTMLElement | null {
    const others = outcome.candidates.filter((c) => c.handler !== chosen).slice(0, 4);
    if (!others.length) return null;
    return h(
      'div',
      { class: 'others' },
      h('h4', null, chosen ? 'Other spirits that answered' : 'Spirits that stirred'),
      h(
        'ul',
        null,
        others.map((c) =>
          h(
            'li',
            null,
            h('button', { type: 'button', class: 'link', onclick: () => void openFile(s.name, s.bytes, s.ctx, { nested: true, forceId: c.handler.id }) }, `Ask ${c.handler.name}`),
            h('span', { class: 'hint' }, ` ${Math.round(c.confidence * 100)}% sure`),
          ),
        ),
      ),
    );
  }

  function askAny(s: Summoned): HTMLElement {
    const select = h('select', { id: 'force-spirit', class: 'select' }, HANDLERS.map((f) => h('option', { value: f.id }, f.name)));
    return h(
      'div',
      { class: 'ask-any' },
      h('label', { for: 'force-spirit' }, 'Ask a specific spirit'),
      select,
      h('button', { type: 'button', class: 'button', onclick: () => void openFile(s.name, s.bytes, s.ctx, { nested: true, forceId: select.value }) }, 'Ask'),
    );
  }

  function focusTitle(): void {
    const title = result.querySelector<HTMLElement>('#result-title');
    result.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    title?.focus({ preventScroll: true });
  }
}

/** The spirits: one Victorian cabinet card per dead format, with a portrait of its sample. */
function buildSpirits(onSummon: (f: FormatHandler) => void, fetchSample: (path: string) => Promise<Bytes>): HTMLElement {
  const list = h('ul', { class: 'spirit-cards' });
  const portraits = new Map<Element, FormatHandler>();
  for (const f of HANDLERS) {
    const portrait = h('div', { class: 'portrait', 'aria-hidden': 'true' }, h('span', { class: 'portrait-wait' }, f.born));
    portraits.set(portrait, f);
    list.append(
      h(
        'li',
        { class: `spirit family-${f.family}` },
        portrait,
        h('h3', null, f.name),
        h('p', { class: 'dates' }, lifespan(f)),
        h('p', { class: 'spirit-epitaph' }, f.epitaph),
        h('p', { class: 'spirit-ext' }, f.extensions.map((e) => `.${e}`).join('  ')),
        f.sample ? h('button', { type: 'button', class: 'button', onclick: () => onSummon(f), 'aria-label': `Summon a ${f.name} sample` }, 'Summon a sample') : null,
      ),
    );
  }
  // Paint each portrait from its real sample file when the card scrolls into view.
  const paint = async (el: Element) => {
    const f = portraits.get(el);
    if (!f?.sample) return;
    try {
      const bytes = await fetchSample(f.sample);
      const out = holdPlanchette(bytes, { filename: f.sample });
      if (out.ok) el.replaceChildren(miniPreview(out.result.revived));
    } catch {
      /* keep the placeholder */
    }
  };
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            io.unobserve(e.target);
            void paint(e.target);
          }
        }
      },
      { rootMargin: '200px' },
    );
    portraits.forEach((_f, el) => io.observe(el));
  } else portraits.forEach((_f, el) => void paint(el));

  return h(
    'section',
    { id: 'spirits', class: 'spirits', 'aria-labelledby': 'spirits-title' },
    h('h2', { id: 'spirits-title' }, 'The spirits'),
    h('p', { class: 'section-intro' }, `${HANDLERS.length} dead file formats answer this board. Each portrait is a real file made for this séance, decoded live in your browser. Summon one to watch it come back.`),
    list,
  );
}

/** Possess the living: the séance in reverse, with three living samples to try. */
function buildLiving(onTry: (path: string) => void): HTMLElement {
  const samples: [string, string, string][] = [
    ['living/moonlit-pumpkins.png', 'Possess a photo', 'A PNG becomes a ZX Spectrum screen, a C64 picture, Amiga HAM, MacPaint, VGA PCX and ANSI art.'],
    ['living/letter-to-the-future.txt', 'Possess a letter', 'Plain text becomes WordStar, Microsoft Write and a deck of EBCDIC punched cards.'],
    ['living/haunted-places.csv', 'Possess a spreadsheet', 'A CSV becomes a dBase III table with typed fields.'],
  ];
  return h(
    'section',
    { id: 'possession', class: 'possession-intro', 'aria-labelledby': 'possession-title' },
    h('h2', { id: 'possession-title' }, 'Possess the living'),
    h('p', { class: 'section-intro' }, 'The séance also runs the other way. Drop a modern photo, text or CSV and Planchette rewrites it for machines that died decades ago, under their real limits: two colours per cell on the Spectrum, sixteen base colours on the Amiga, black and white on the first Mac. You get genuine files for emulators and old hardware.'),
    h(
      'ul',
      { class: 'living-samples' },
      samples.map(([path, label, text]) => h('li', null, h('button', { type: 'button', class: 'button', onclick: () => onTry(path) }, label), h('p', null, text))),
    ),
  );
}

function buildRitual(): HTMLElement {
  return h(
    'section',
    { id: 'ritual', class: 'ritual', 'aria-labelledby': 'ritual-title' },
    h('h2', { id: 'ritual-title' }, 'How the séance works'),
    h(
      'ol',
      null,
      h('li', null, h('h3', null, 'Every spirit is asked'), h('p', null, 'Sixteen decoders look at the first bytes for magic numbers and plausible structure, and each says how sure it is. File names only break ties. If nobody answers and the file is a modern one, the planchette spells ALIVE.')),
      h('li', null, h('h3', null, 'The body is read'), h('p', null, 'The most confident decoder unpacks the bytes: PackBits runs, Amiga bitplanes, Spectrum screen thirds, EBCDIC punched cards. If it fails, the next spirit tries.')),
      h('li', null, h('h3', null, 'It crosses over'), h('p', null, 'Dead files come back as PNG, CSV, HTML or text, with a death certificate and an X-ray of the bytes. Living files cross the other way, into dead formats, and are read back to prove they are real.')),
    ),
    h('p', { class: 'section-intro' }, 'Every decoder is paired with an encoder and checked by property-based tests: random pictures, tables and documents are buried and resurrected thousands of times, and random noise is thrown at every decoder to prove it never crashes.'),
  );
}
