/* ============================================================================
   Editor de fotos — controles flotantes sobre la imagen.
   La barra de herramientas y el panel de controles se muestran como ventanas
   ENCIMA de la foto. Cada ventana se puede:
     · mover   → arrastrando su barra superior,
     · agrandar/achicar → arrastrando la esquina inferior derecha,
     · minimizar → botón «–» (queda solo la barra),
   y con «Fijar controles» vuelven a su lugar de siempre (al costado en PC,
   debajo en el celular). Posición, tamaño y modo se recuerdan en el equipo.
   Funciona con mouse y con el dedo (Pointer Events).
   ========================================================================== */
(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const work = $('edWork');
  const layer = $('edFloatLayer');
  const rail = document.querySelector('#appEditor .ed-rail');
  const panel = document.querySelector('#appEditor .ed-panel');
  const toggle = $('edFloatToggle');
  if (!work || !layer || !rail || !panel || !toggle) return;

  const KEY = 'edFloat:v3';
  const MIN_H = 70;
  // La tira de herramientas es angosta (una columna); el panel, más ancho.
  const minW = id => (id === 'rail' ? 48 : 120);
  const altoBarra = id => (id === 'rail' ? 22 : 34);
  const TIRA = 52;   // ancho de la tira de herramientas: una sola columna

  let estado = {};
  try { estado = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (_) { estado = {}; }
  const guardar = () => { try { localStorage.setItem(KEY, JSON.stringify(estado)); } catch (_) {} };

  // Lugar original de cada bloque, para devolverlo al fijar los controles.
  const origen = new Map();
  [rail, panel].forEach(el => origen.set(el, { parent: el.parentNode, next: el.nextSibling }));

  // La barra superior (Guardar, deshacer, rehacer, Original, Otra foto, Fijar)
  // queda SIEMPRE fija arriba. En la tira solo va el zoom (− 100% +), para
  // recorrer la foto sin que un panel lo tape.
  const tiraAcciones = document.createElement('div');
  tiraAcciones.className = 'ed-float-acts';
  // El zoom (− 100% +) también va en la tira, para recorrer la foto sin que
  // un panel lo tape.
  const zoomBox = document.querySelector('#appEditor .ed-zoom');
  const zoomOrigen = zoomBox ? { parent: zoomBox.parentNode, next: zoomBox.nextSibling } : null;

  // Botones rápidos flotando en la esquina superior derecha de la foto, solo
  // con ícono: Otra foto, deshacer, rehacer y Guardar. «Original» y «Fijar
  // controles» van en la tira. Al fijar, todos vuelven a la barra de arriba.
  const barraAcciones = document.querySelector('#appEditor .ed-actions');
  const accionesOrig = barraAcciones ? [...barraAcciones.children] : [];
  const otraFoto = accionesOrig.find(b => !b.id);
  const rapidos = [otraFoto, $('edUndo'), $('edRedo'), $('edExport')].filter(Boolean);
  const enTira = [$('edCompare'), $('edFloatToggle')].filter(Boolean);
  const esquina = document.createElement('div');
  esquina.className = 'ed-float-quick';

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const esMovil = () => layer.clientWidth < 600;
  // Celular girado (horizontal): poca altura y más ancho que alto.
  const esHorizontal = () => !esMovil() && layer.clientHeight < 520 && layer.clientWidth > layer.clientHeight;
  // Cada formato recuerda su propia distribución: al girar el celular las
  // ventanas pasan a la del nuevo formato y al volver recuperan la anterior.
  const perfil = () => (esMovil() ? 'm' : esHorizontal() ? 'h' : 'd');

  // Posiciones iniciales pensadas para cada tamaño de pantalla.
  function porDefecto(id) {
    const W = layer.clientWidth, H = layer.clientHeight;
    if (esHorizontal()) {
      // Horizontal: tira a la izquierda (alto completo) y panel angosto a la
      // derecha, debajo de los botones de la esquina.
      if (id === 'rail') return { x: 6, y: 6, w: TIRA, h: H - 12, min: false };
      const w = Math.min(300, Math.round(W * 0.36));
      return { x: W - w - 6, y: 56, w, h: H - 62, min: false };
    }
    if (esMovil()) {
      // Tira vertical a la izquierda y controles abajo, al lado de la tira.
      if (id === 'rail') return { x: 6, y: 6, w: TIRA, h: H - 12, min: false };
      const h = Math.round(H * 0.38);
      return { x: TIRA + 12, y: H - h - 6, w: W - TIRA - 18, h, min: false };
    }
    if (id === 'rail') return { x: 10, y: 10, w: TIRA, h: Math.min(H - 20, 860), min: false };
    const w = Math.min(320, Math.round(W * 0.4));
    return { x: W - w - 10, y: 62, w, h: H - 72, min: false };
  }

  const ventanas = {};

  function crearVentana(id, titulo, contenido) {
    const win = document.createElement('div');
    win.className = 'ed-float';
    win.dataset.id = id;
    win.innerHTML = `
      <div class="ed-float-head" title="Arrastra para mover">
        <span class="ed-float-grip" aria-hidden="true">⠿</span>
        <span class="ed-float-title">${titulo}</span>
        <button type="button" class="ed-float-btn" data-act="min" title="Minimizar" aria-label="Minimizar ${titulo}">–</button>
      </div>
      <div class="ed-float-body"></div>
      <div class="ed-float-resize" title="Arrastra para cambiar el tamaño" aria-hidden="true"></div>`;
    const body = win.querySelector('.ed-float-body');
    ventanas[id] = { win, body, contenido };

    // Mover arrastrando la barra superior.
    const head = win.querySelector('.ed-float-head');
    arrastre(head, (dx, dy, ini) => {
      const r = rect(id);
      r.x = clamp(ini.x + dx, 0, Math.max(0, layer.clientWidth - 60));
      r.y = clamp(ini.y + dy, 0, Math.max(0, layer.clientHeight - altoBarra(id)));
      aplicar(id);
    }, id);

    // Cambiar tamaño desde la esquina.
    const grip = win.querySelector('.ed-float-resize');
    arrastre(grip, (dx, dy, ini) => {
      const r = rect(id);
      r.w = clamp(ini.w + dx, minW(id), layer.clientWidth - r.x);
      r.h = clamp(ini.h + dy, MIN_H, layer.clientHeight - r.y);
      r.min = false;
      aplicar(id);
    }, id);

    win.querySelector('[data-act="min"]').addEventListener('click', () => {
      const r = rect(id);
      r.min = !r.min;
      aplicar(id);
      guardar();
    });
    // Doble toque en la barra: minimizar / restaurar.
    head.addEventListener('dblclick', e => {
      if (e.target.closest('.ed-float-btn')) return;
      const r = rect(id); r.min = !r.min; aplicar(id); guardar();
    });
    // La ventana tocada pasa al frente.
    win.addEventListener('pointerdown', () => alFrente(id), true);
    return win;
  }

  let zTop = 3;
  function alFrente(id) { ventanas[id].win.style.zIndex = ++zTop; }

  function rect(id) {
    const p = perfil();
    estado[p] = estado[p] || {};
    if (!estado[p][id]) estado[p][id] = porDefecto(id);
    return estado[p][id];
  }

  function aplicar(id) {
    const v = ventanas[id]; if (!v) return;
    const W = layer.clientWidth, H = layer.clientHeight;
    if (!W || !H) return;
    const r = rect(id);
    // Que la ventana nunca quede fuera de la foto (p. ej. al girar el celular).
    r.w = clamp(r.w, minW(id), W);
    r.h = clamp(r.h, MIN_H, H);
    r.x = clamp(r.x, 0, Math.max(0, W - Math.min(r.w, 60)));
    r.y = clamp(r.y, 0, Math.max(0, H - altoBarra(id)));
    if (r.x + r.w > W) r.x = Math.max(0, W - r.w);
    if (!r.min && r.y + r.h > H) r.y = Math.max(0, H - r.h);
    const s = v.win.style;
    s.left = r.x + 'px'; s.top = r.y + 'px'; s.width = r.w + 'px';
    s.height = r.min ? altoBarra(id) + 'px' : r.h + 'px';
    v.win.classList.toggle('minimized', !!r.min);
    const b = v.win.querySelector('[data-act="min"]');
    b.textContent = r.min ? '▢' : '–';
    b.title = r.min ? 'Restaurar' : 'Minimizar';
  }

  // Arrastre con mouse o dedo: llama a mover(dx, dy, rectInicial).
  function arrastre(el, mover, id) {
    el.addEventListener('pointerdown', e => {
      if (e.button > 0 || e.target.closest('.ed-float-btn')) return;
      e.preventDefault();
      const ini = Object.assign({}, rect(id));
      const sx = e.clientX, sy = e.clientY;
      el.setPointerCapture(e.pointerId);
      ventanas[id].win.classList.add('moving');
      const mv = ev => { if (ev.pointerId === e.pointerId) mover(ev.clientX - sx, ev.clientY - sy, ini); };
      const up = ev => {
        if (ev.pointerId !== e.pointerId) return;
        el.removeEventListener('pointermove', mv);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        ventanas[id].win.classList.remove('moving');
        guardar();
      };
      el.addEventListener('pointermove', mv);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    });
  }

  crearVentana('rail', 'Herramientas', rail);
  crearVentana('panel', 'Controles', panel);

  let flotando = false;
  function setFlotante(on) {
    flotando = !!on;
    estado.flotante = flotando;
    guardar();
    work.classList.toggle('ed-floating', flotando);
    bloquearScroll();
    toggle.setAttribute('aria-pressed', String(flotando));
    const txt = $('edFloatToggleTxt');
    if (txt) txt.textContent = flotando ? 'Fijar controles' : 'Controles sobre la foto';
    toggle.title = flotando
      ? 'Fijar las herramientas y controles al costado'
      : 'Mostrar las herramientas y controles flotando sobre la foto';
    if (flotando) {
      enTira.forEach(b => tiraAcciones.appendChild(b));
      if (zoomBox) tiraAcciones.appendChild(zoomBox);
      rapidos.forEach(b => esquina.appendChild(b));
      layer.appendChild(esquina);
      ventanas.rail.body.appendChild(tiraAcciones);
      Object.keys(ventanas).forEach(id => {
        const v = ventanas[id];
        v.body.appendChild(v.contenido);
        layer.appendChild(v.win);
      });
      requestAnimationFrame(() => Object.keys(ventanas).forEach(aplicar));
    } else {
      Object.keys(ventanas).forEach(id => {
        const v = ventanas[id];
        const o = origen.get(v.contenido);
        o.parent.insertBefore(v.contenido, o.next && o.next.parentNode === o.parent ? o.next : null);
        if (v.win.parentNode) v.win.parentNode.removeChild(v.win);
      });
      if (zoomBox && zoomOrigen) zoomOrigen.parent.insertBefore(zoomBox, zoomOrigen.next && zoomOrigen.next.parentNode === zoomOrigen.parent ? zoomOrigen.next : null);
      if (tiraAcciones.parentNode) tiraAcciones.parentNode.removeChild(tiraAcciones);
      if (barraAcciones) accionesOrig.forEach(b => barraAcciones.appendChild(b));
      if (esquina.parentNode) esquina.parentNode.removeChild(esquina);
    }
  }

  toggle.addEventListener('click', () => setFlotante(!flotando));

  // Mientras el editor ocupa la pantalla, la página de atrás no se desplaza.
  const vista = document.getElementById('appEditor');
  function bloquearScroll() {
    const activo = flotando && !work.hidden && vista && vista.offsetParent !== null;
    document.documentElement.classList.toggle('ed-lock', !!activo);
  }
  new MutationObserver(bloquearScroll).observe(work, { attributes: true, attributeFilter: ['hidden'] });
  if (vista) new MutationObserver(bloquearScroll).observe(vista, { attributes: true, attributeFilter: ['class', 'hidden', 'style'] });

  // Al cambiar el tamaño de la foto (girar el celular, achicar la ventana…)
  // las ventanas se reacomodan dentro de ella.
  if (window.ResizeObserver) new ResizeObserver(() => { if (flotando) Object.keys(ventanas).forEach(aplicar); }).observe(layer);
  else window.addEventListener('resize', () => { if (flotando) Object.keys(ventanas).forEach(aplicar); });


  // Por defecto los controles van SOBRE la foto (salvo que el usuario los fije).
  setFlotante(estado.flotante !== false);
})();
