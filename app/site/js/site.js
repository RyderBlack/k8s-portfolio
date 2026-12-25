'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const TAU = Math.PI * 2;

  /* ---------- En-tête ---------- */
  const solid = () => $('top').classList.toggle('solid', scrollY > innerHeight * .5);
  addEventListener('scroll', solid, { passive: true }); solid();

  /* ---------- Plongée : fondu entre l'étang et la suite ---------- */
  const pond = $('hero'), texts = pond.querySelectorAll('.copy, .controls'), profil = $('profil');
  const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  let shown = true, covered = true; // covered : l'étang opaque cache encore le câble
  function dive() {
    // Si l'étang dépasse l'écran, il défile d'abord jusqu'à son bord inférieur
    const extra = Math.max(0, pond.offsetHeight - innerHeight);
    pond.style.setProperty('--stick', -extra + 'px');
    const p = (scrollY - extra) / (innerHeight || 1);
    covered = p <= .1;
    for (const t of texts) t.style.opacity = 1 - smooth(.02, .3, p);
    pond.style.opacity = 1 - smooth(.1, .8, p);
    pond.style.pointerEvents = p > .4 ? 'none' : '';
    profil.style.opacity = smooth(.2, .6, p);
    if (shown !== p < .8) { shown = !shown; document.dispatchEvent(new CustomEvent('pond:visible', { detail: shown })); }
  }
  addEventListener('scroll', dive, { passive: true });
  new ResizeObserver(dive).observe(pond); addEventListener('resize', dive); dive();
  const surface = () => scrollTo(0, 0);
  // Au clavier, revenir sur un bouton de l'étang le fait réapparaître
  pond.addEventListener('focusin', () => { if (!shown || +pond.style.opacity < .6) surface(); });
  document.querySelector('footer a').addEventListener('click', e => { e.preventDefault(); surface(); });

  /* ---------- Inception : redémarrage des services ---------- */
  const stack = $('stack'), stackState = $('stack-state');
  stack.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b || b.classList.contains('down')) return;
    b.classList.add('down'); stack.classList.add('broken');
    stackState.textContent = `${b.dataset.name} est tombé. Docker le relance.`;
    await wait(1800);
    b.classList.remove('down');
    if (!stack.querySelector('.down')) { stack.classList.remove('broken'); stackState.textContent = 'Tous les services répondent.'; }
  });

  /* ---------- Labo : détection d'un scan de ports ---------- */
  const PORTS = [21, 22, 23, 25, 53, 80, 110, 111, 135, 139, 143, 389, 443, 445, 587, 993, 1433, 2049, 3306, 3389, 5432, 6379, 8080, 9200];
  const ports = $('ports'), limit = $('limit'), state = $('scan-state'), run = $('scan-run');
  ports.append(...PORTS.map(p => { const i = document.createElement('i'); i.textContent = p; return i; }));
  limit.addEventListener('input', () => { $('limit-out').textContent = limit.value; });
  run.addEventListener('click', async () => {
    const cells = [...ports.children], max = +limit.value;
    run.disabled = limit.disabled = true; ports.classList.remove('alert');
    cells.forEach(c => { c.className = ''; });
    state.textContent = 'Une machine teste les ports un par un.';
    for (let n = 0; n < max; n++) { cells[n].className = 'hit'; await wait(130); }
    ports.classList.add('alert'); cells.slice(max).forEach(c => { c.className = 'blocked'; });
    state.textContent = `Alerte : ${max} ports testés par la même source. Les ${PORTS.length - max} suivants sont bloqués.`;
    run.disabled = limit.disabled = false;
  });

  /* ---------- Contact ---------- */
  // Adresse assemblée au clic pour gêner les robots les plus simples
  const address = () => ['ryhad.boughanmi', 'gmail.com'].join('@');
  $('mail').addEventListener('click', e => {
    const a = document.createElement('a'); a.href = 'mailto:' + address(); a.textContent = address();
    e.target.replaceWith(a); a.focus();
  });

  /* ---------- Terminal ---------- */
  const out = $('term-out'), input = $('term-in'), past = [];
  let at = 0;
  const go = id => { $(id).scrollIntoView(); return `Direction ${id}.`; };
  const COMMANDS = {
    aide: () => 'whoami     qui je suis\nprofil     me voir en photo\nprojets    voir les projets\nlabo       le prochain projet\nparcours   expérience et formation\ncontact    mon e-mail\ncv         ouvrir mon CV\nnourrir    un repas pour les koïs\nclear      vider l\'écran',
    whoami: () => 'Ryhad Boughanmi, étudiant à 42 Marseille.\nSystèmes, réseaux, cybersécurité. Prochaine rive : le cloud.\nJe cherche un stage de 6 mois, dès début 2027.',
    profil: () => go('profil'), projets: () => go('projets'), labo: () => go('labo'), parcours: () => go('parcours'),
    contact: () => address(),
    cv: () => { location.href = document.querySelector('.cv').href; return 'Ouverture du CV.'; },
    nourrir: () => { surface(); $('feed').click(); return 'Les koïs te remercient.'; },
    sudo: () => 'visiteur n\'est pas dans le fichier sudoers. Bien tenté.',
    ls: () => 'profil  projets  labo  parcours  contact  cv'
  };
  COMMANDS.help = COMMANDS.aide;
  const print = (t, cls) => { const p = document.createElement('p'); p.textContent = t; if (cls) p.className = cls; out.append(p); while (out.childElementCount > 200) out.firstChild.remove(); };
  $('term-form').addEventListener('submit', e => {
    e.preventDefault();
    const line = input.value.trim(); input.value = '';
    if (!line) return;
    past.push(line); if (past.length > 50) past.shift(); at = past.length;
    const cmd = line.split(/\s+/)[0].toLowerCase();
    if (cmd === 'clear') { out.replaceChildren(); return; }
    print('$ ' + line, 'cmd');
    print(Object.hasOwn(COMMANDS, cmd) ? COMMANDS[cmd]() : `${cmd} : commande inconnue. Tape « aide ».`);
    out.scrollTop = out.scrollHeight;
  });
  input.addEventListener('keydown', e => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault(); at = Math.max(0, Math.min(past.length, at + (e.key === 'ArrowUp' ? -1 : 1)));
    input.value = past[at] || '';
  });

  /* ---------- Descente : le câble et la koï guide ---------- */
  const cv = $('depth'), c = cv.getContext('2d'), hero = $('hero');
  if (!window.Pond) return;
  let W = 0, H = 0, end = 0, top = 0, nodes = [], paused = Pond.paused, raf = 0, last = 0, next = 0, time = 0;
  const lane = y => W * (W < 820 ? .9 : .885) + Math.sin(y / 290) * W * .042 + Math.sin(y / 130) * W * .01;
  const motes = Array.from({ length: 34 }, () => ({ x: Math.random(), y: Math.random(), r: .8 + Math.random() * 2, d: .3 + Math.random() * .7 }));
  let guide = null;

  function measure() {
    if (!innerWidth || !innerHeight) return;
    const turned = W !== innerWidth;
    W = innerWidth; H = innerHeight;
    const d = Math.min(devicePixelRatio || 1, 1.5);
    cv.width = W * d; cv.height = H * d; c.setTransform(d, 0, 0, d, 0, 0);
    top = hero.offsetHeight - 40;
    nodes = [...document.querySelectorAll('.deep h2')].map(h => h.getBoundingClientRect().top + scrollY + 30);
    end = nodes[nodes.length - 1];
    if (turned || !guide) guide = Pond.makeFish(lane(top), top, W < 820 ? 110 : 150, '#fbf1e2', [[2, .07, .07, '#ff6a35'], [6, .1, .08, '#ff6a35'], [10, .06, .06, '#ff6a35']], 60);
    draw(); wake();
  }
  function draw() {
    c.clearRect(0, 0, W, H);
    const y0 = scrollY;
    if (covered || y0 + H < top) return;
    c.save(); c.translate(0, -y0);
    c.fillStyle = 'rgba(190,225,220,.3)';
    for (const m of motes) {
      const y = y0 + ((m.y * H - y0 * m.d * .35 - time * 7 * m.d) % H + H) % H;
      if (y > top + 60) { c.beginPath(); c.arc(m.x * W + Math.sin(time * .4 + m.y * 9) * 12, y, m.r, 0, TAU); c.fill(); }
    }
    const a = Math.max(top, y0 - 20), b = Math.min(end, y0 + H + 20);
    if (b > a) {
      c.strokeStyle = '#4c8274'; c.lineWidth = 6; c.lineCap = 'round'; c.beginPath();
      for (let y = a; y <= b; y += 12) c[y === a ? 'moveTo' : 'lineTo'](lane(y), y);
      c.stroke();
      for (let y = Math.floor(a / 210) * 210 + (time * 95) % 210; y < b; y += 210) {
        if (y < a) continue;
        c.fillStyle = 'rgba(255,205,120,.2)'; c.beginPath(); c.arc(lane(y), y, 12, 0, TAU); c.fill();
        c.fillStyle = '#ffe3ae'; c.beginPath(); c.arc(lane(y), y, 4, 0, TAU); c.fill();
      }
    }
    for (const y of nodes) {
      if (y < y0 - 60 || y > y0 + H + 60) continue;
      const lit = y < y0 + H * .62, x = lane(y);
      c.fillStyle = lit ? '#ff7a45' : '#2f5a55'; c.beginPath(); c.arc(x, y, 13, 0, TAU); c.fill();
      c.fillStyle = '#071a25'; c.beginPath(); c.arc(x, y, 6, 0, TAU); c.fill();
      if (lit) { c.strokeStyle = 'rgba(255,122,69,.45)'; c.lineWidth = 2; c.beginPath(); c.arc(x, y, 20 + Math.sin(time * 2) * 3, 0, TAU); c.stroke(); }
    }
    if (!paused) { Pond.drawFish(c, guide, true); Pond.drawFish(c, guide, false); }
    c.restore();
  }
  function step(dt) {
    time += dt;
    const h = guide.pts[0], y = Math.max(top + 90, Math.min(end + 40, scrollY + H * .5));
    if (Math.abs(h.y - y) > H * 1.4) {
      const s = Math.sign(y - h.y), ny = y - s * H * .8;
      guide.pts.forEach((p, i) => { p.x = lane(ny); p.y = ny - s * i * 9; }); guide.a = s * Math.PI / 2;
    }
    const tx = lane(y) + Math.cos(time * .75) * W * .055, ty = y + Math.sin(time * .75) * 95;
    const d = Math.hypot(tx - h.x, ty - h.y);
    Pond.moveFish(guide, tx, ty, Math.max(45, Math.min(1100, d * 1.9)), dt, d > 200 ? 7 : 3.2);
  }
  function frame(now) {
    raf = 0;
    if (!guide) return;
    if (paused || document.hidden || covered || scrollY + H < top) { draw(); return; }
    if (now >= next - 4) {
      next = Math.max(next + 1000 / 60, now);
      try { step(Math.max(0, Math.min(.04, (now - last) / 1000))); last = now; draw(); } catch (e) { console.error(e); return; }
    }
    raf = requestAnimationFrame(frame);
  }
  function wake() { if (!raf) { last = next = performance.now(); raf = requestAnimationFrame(frame); } }
  const setStill = v => { paused = v; document.documentElement.classList.toggle('still', v); wake(); };
  addEventListener('scroll', wake, { passive: true });
  document.addEventListener('visibilitychange', wake);
  document.addEventListener('pond:pause', e => setStill(e.detail));
  new ResizeObserver(measure).observe(document.body);
  // Barre d'adresse mobile : la hauteur change sans que la page change
  addEventListener('resize', measure);
  measure(); setStill(paused);
})();
