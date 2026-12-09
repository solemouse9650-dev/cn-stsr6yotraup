(function () {
  'use strict';

  /* ================================================================
   * Acceso y datos en la nube (Supabase).
   * La contraseña se verifica en el servidor: la clave publica sola no da acceso a nada.
   * ================================================================ */
  var CFG = window.CN || {};
  var SESSION_KEY = 'cancionero_pw';
  var password = '';

  function api(fn, args) {
    return fetch(CFG.url + '/rest/v1/rpc/' + fn, {
      method: 'POST',
      headers: { 'apikey': CFG.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(args)
    }).then(function (r) {
      return r.text().then(function (t) {
        var data = null;
        try { data = t ? JSON.parse(t) : null; } catch (e) { /* respuesta vacia */ }
        if (!r.ok) {
          var err = new Error((data && data.message) || ('http_' + r.status));
          err.bad = !!(data && data.message === 'bad_password');
          throw err;
        }
        return data;
      });
    });
  }

  /* ================================================================
   * Utilidades
   * ================================================================ */
  function $(id) { return document.getElementById(id); }
  function norm(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  }
  function cmp(a, b) { return a.titulo.localeCompare(b.titulo, 'es', { sensitivity: 'base' }); }
  function slug(s) {
    return norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'cancion';
  }
  var toastTimer;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2400);
  }
  function download(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  /* ================================================================
   * Datos (en la nube)
   * ================================================================ */
  var songs = [];
  var selectedId = null;
  var editingId = null; // null = nueva

  function load() {
    return api('cn_list', { p_pw: password }).then(function (d) { songs = Array.isArray(d) ? d : []; });
  }
  // Si falla un guardado, se vuelve a leer la nube para no mostrar algo que no quedó guardado.
  function failed(e) {
    toast(e && e.bad ? 'La contraseña ya no es válida. Entrá de nuevo.' : 'No se pudo guardar en la nube. Revisá la conexión.');
    load().then(function () { renderList(); if (selectedId && !byId(selectedId)) { selectedId = null; show('empty'); } }, function () {});
  }
  function saveSong(s) {
    return api('cn_save', { p_pw: password, p_song: s })
      .then(function () { return true; }, function (e) { failed(e); return false; });
  }
  function deleteSong(id) {
    return api('cn_delete', { p_pw: password, p_id: id }).catch(failed);
  }
  function byId(id) { for (var i = 0; i < songs.length; i++) if (songs[i].id === id) return songs[i]; return null; }

  /* ================================================================
   * Vistas
   * ================================================================ */
  function show(which) {
    $('viewEmpty').hidden = which !== 'empty';
    $('viewDetail').hidden = which !== 'detail';
    $('viewForm').hidden = which !== 'form';
    $('layout').classList.toggle('show-main', which !== 'empty');
    $('main').scrollTop = 0;
  }

  function renderList() {
    var q = norm($('q').value);
    var items = songs.slice().sort(cmp).filter(function (s) { return !q || norm(s.titulo).indexOf(q) !== -1; });
    var list = $('list');
    list.textContent = '';
    $('count').textContent = q
      ? items.length + ' de ' + songs.length + ' canciones'
      : songs.length + ' canciones';
    if (!items.length) {
      var n = document.createElement('div');
      n.className = 'none';
      n.textContent = songs.length ? 'No hay canciones con ese nombre.' : 'Todavía no hay canciones. Agregá la primera.';
      list.appendChild(n);
      return;
    }
    var last = '';
    items.forEach(function (s) {
      var first = norm(s.titulo).charAt(0).toUpperCase() || '#';
      if (!/[A-Z]/.test(first)) first = '#';
      if (first !== last) {
        last = first;
        var h = document.createElement('div');
        h.className = 'letter';
        h.textContent = first;
        list.appendChild(h);
      }
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'item' + (s.id === selectedId ? ' active' : '');
      b.dataset.id = s.id;
      var t = document.createElement('span'); t.className = 't'; t.textContent = s.titulo;
      var sub = document.createElement('span'); sub.className = 's';
      sub.textContent = [s.ritmo, s.tono].filter(Boolean).join(' · ');
      b.appendChild(t); b.appendChild(sub);
      list.appendChild(b);
    });
  }

  function lineClass(line) {
    if (/^\s*\+/.test(line)) return 'v2';
    if (/^\s*\(.*\)\s*$/.test(line) || /^\(/.test(line)) return 'note';
    if (/^(\d°?(\s+[A-Za-z]+)?|FINAL:?|ÚLTIMA.*|\[.*:)\s*$/i.test(line.trim()) && line.trim().length < 24) return 'sec';
    return '';
  }

  function renderDetail() {
    var s = byId(selectedId);
    if (!s) { show('empty'); return; }
    $('dTitle').textContent = s.titulo;
    $('dMeta').textContent = [s.tono && 'Tono: ' + s.tono, s.ritmo].filter(Boolean).join('  ·  ');
    var box = $('dLetra');
    box.textContent = '';
    String(s.letra || '').split('\n').forEach(function (line) {
      var d = document.createElement('div');
      d.className = 'ln ' + lineClass(line);
      d.textContent = line === '' ? ' ' : line;
      box.appendChild(d);
    });
    $('dFoto').textContent = s.foto ? 'Foto original: ' + s.foto : '';
    show('detail');
  }

  function select(id) {
    selectedId = id;
    renderList();
    renderDetail();
  }

  function openForm(id) {
    editingId = id;
    var s = id ? byId(id) : null;
    $('fHead').textContent = s ? 'Editar canción' : 'Nueva canción';
    $('fTitulo').value = s ? s.titulo : '';
    $('fTono').value = s ? (s.tono || '') : '';
    $('fRitmo').value = s ? (s.ritmo || '') : '';
    $('fLetra').value = s ? (s.letra || '') : '';
    show('form');
    $('fTitulo').focus();
  }

  /* ================================================================
   * Exportar la canción elegida
   * ================================================================ */
  function current() { return byId(selectedId); }

  function wrap(line, max) {
    if (line.length <= max) return [line];
    var out = [], rest = line, pad = '  ';
    while (rest.length > max) {
      var cut = rest.lastIndexOf(' ', max);
      if (cut < max * 0.4) cut = max;
      out.push(rest.slice(0, cut).replace(/\s+$/, ''));
      rest = pad + rest.slice(cut).replace(/^\s+/, '');
    }
    out.push(rest);
    return out;
  }

  function plainText(s) {
    var head = s.titulo + '\n' + [s.tono && 'Tono: ' + s.tono, s.ritmo].filter(Boolean).join('  ·  ');
    return head + '\n\n' + String(s.letra || '') + '\n';
  }

  function exportTxt() {
    var s = current(); if (!s) return;
    download(new Blob(['﻿' + plainText(s).replace(/\n/g, '\r\n')], { type: 'text/plain;charset=utf-8' }), slug(s.titulo) + '.txt');
  }

  // ---- PNG (canvas) ----
  function exportPng() {
    var s = current(); if (!s) return;
    var SCALE = 2, PAD = 48, FS = 22, LH = 36, MAXCH = 78;
    var lines = [];
    String(s.letra || '').split('\n').forEach(function (l) {
      wrap(l, MAXCH).forEach(function (w) { lines.push({ text: w, cls: lineClass(l) }); });
    });
    var mono = '"Cascadia Mono", Consolas, "Courier New", monospace';
    var probe = document.createElement('canvas').getContext('2d');
    probe.font = FS + 'px ' + mono;
    var cw = probe.measureText('M').width;
    var width = Math.ceil(Math.max(cw * MAXCH, 640) + PAD * 2);
    var headH = 96;
    var height = PAD + headH + lines.length * LH + PAD;
    var c = document.createElement('canvas');
    c.width = width * SCALE; c.height = height * SCALE;
    var g = c.getContext('2d');
    g.scale(SCALE, SCALE);
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, width, height);
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#2a2118';
    g.font = 'bold 36px system-ui, "Segoe UI", Arial, sans-serif';
    g.fillText(s.titulo, PAD, PAD + 34);
    g.fillStyle = '#7a6d5c';
    g.font = '20px system-ui, "Segoe UI", Arial, sans-serif';
    g.fillText([s.tono && 'Tono: ' + s.tono, s.ritmo].filter(Boolean).join('  ·  '), PAD, PAD + 64);
    var y = PAD + headH;
    lines.forEach(function (l) {
      var bold = l.cls === 'sec';
      g.font = (bold ? 'bold ' : '') + FS + 'px ' + mono;
      g.fillStyle = l.cls === 'v2' ? '#b3261e' : (l.cls === 'note' ? '#7a6d5c' : '#2a2118');
      g.fillText(l.text, PAD, y);
      y += LH;
    });
    c.toBlob(function (blob) {
      if (!blob) { toast('No se pudo generar la imagen.'); return; }
      download(blob, slug(s.titulo) + '.png');
    }, 'image/png');
  }

  // ---- PDF (generado a mano, sin librerías) ----
  function latin1(str) {
    var map = { '–': '-', '—': '-', '‘': "'", '’': "'", '“': '"', '”': '"',
                '…': '...', '·': '-', '→': '->', '←': '<-', ' ': ' ' };
    var out = '';
    for (var i = 0; i < str.length; i++) {
      var ch = str.charAt(i), code = str.charCodeAt(i);
      if (map[ch] !== undefined) out += map[ch];
      else if (code >= 32 && code <= 255) out += ch;
      else if (ch === '\t') out += '    ';
      else out += '?';
    }
    return out;
  }
  function pdfEsc(str) { return str.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)'); }

  function exportPdf() {
    var s = current(); if (!s) return;
    var PW = 595.28, PH = 841.89, M = 56, FS = 11, LH = 15.5;
    var charW = FS * 0.6;
    var maxCh = Math.floor((PW - 2 * M) / charW);
    var rows = []; // {t, f, size, rgb}
    rows.push({ t: latin1(s.titulo), f: 'F3', size: 20, adv: 26 });
    var meta = latin1([s.tono && 'Tono: ' + s.tono, s.ritmo].filter(Boolean).join('   -   '));
    if (meta) rows.push({ t: meta, f: 'F4', size: 11, adv: 26, rgb: '0.45 0.40 0.35' });
    else rows[0].adv = 30;
    String(s.letra || '').split('\n').forEach(function (l) {
      var cls = lineClass(l);
      wrap(latin1(l), maxCh).forEach(function (w) {
        rows.push({ t: w, f: cls === 'sec' ? 'F2' : (cls === 'note' ? 'F4' : 'F1'), size: FS, adv: LH,
                    rgb: cls === 'v2' ? '0.70 0.15 0.12' : (cls === 'note' ? '0.45 0.40 0.35' : '0 0 0') });
      });
    });

    var pages = [[]], y = PH - M - 10, usable = M + 18;
    rows.forEach(function (r) {
      if (y - r.adv < usable) { pages.push([]); y = PH - M; }
      y -= r.adv;
      pages[pages.length - 1].push({ r: r, y: y });
    });

    var objs = []; // índice 0 -> obj 1
    objs[0] = '<< /Type /Catalog /Pages 2 0 R >>';
    // obj 2 (Pages) se completa después
    var enc = ' /Encoding /WinAnsiEncoding';
    objs[2] = '<< /Type /Font /Subtype /Type1 /BaseFont /Courier' + enc + ' >>';
    objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold' + enc + ' >>';
    objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold' + enc + ' >>';
    objs[5] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica' + enc + ' >>';
    // F1=obj3 Courier, F2=obj4 Courier-Bold, F3=obj5 Helvetica-Bold, F4=obj6 Helvetica
    var fontRes = '/Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >>';
    var kids = [];
    pages.forEach(function (pg, idx) {
      var stream = '';
      pg.forEach(function (it) {
        var r = it.r;
        var x = M;
        stream += 'BT ' + (r.rgb || '0 0 0') + ' rg /' + r.f + ' ' + r.size + ' Tf ' +
                  x.toFixed(2) + ' ' + it.y.toFixed(2) + ' Td (' + pdfEsc(r.t) + ') Tj ET\n';
      });
      var label = (idx + 1) + ' / ' + pages.length;
      stream += 'BT 0.5 0.45 0.4 rg /F4 9 Tf ' + (PW - M - 30).toFixed(2) + ' ' + (M - 20).toFixed(2) +
                ' Td (' + label + ') Tj ET\n';
      var pageNo = objs.length + 1;
      var contNo = pageNo + 1;
      kids.push(pageNo + ' 0 R');
      objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + PW + ' ' + PH + '] /Resources << ' + fontRes +
                ' >> /Contents ' + contNo + ' 0 R >>');
      objs.push('<< /Length ' + stream.length + ' >>\nstream\n' + stream + 'endstream');
    });
    objs[1] = '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + kids.length + ' >>';
    // objs[0..5] ya ocupan 6 lugares; las páginas empiezan en el obj 7 (índice 6)
    // (se rellenaron con push después de asignar el índice 5, así que el orden es correcto)

    var out = '%PDF-1.4\n%âãÏÓ\n';
    var offsets = [];
    for (var i = 0; i < objs.length; i++) {
      offsets.push(out.length);
      out += (i + 1) + ' 0 obj\n' + objs[i] + '\nendobj\n';
    }
    var xref = out.length;
    out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n';
    offsets.forEach(function (o) { out += ('0000000000' + o).slice(-10) + ' 00000 n \n'; });
    out += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF';

    var bytes = new Uint8Array(out.length);
    for (var k = 0; k < out.length; k++) bytes[k] = out.charCodeAt(k) & 0xff;
    download(new Blob([bytes], { type: 'application/pdf' }), slug(s.titulo) + '.pdf');
  }

  /* ================================================================
   * Copias de seguridad
   * ================================================================ */
  function exportBackup() {
    var d = new Date();
    var stamp = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    download(new Blob([JSON.stringify({ app: 'cancionero', version: 1, songs: songs }, null, 2)],
      { type: 'application/json' }), 'cancionero-' + stamp + '.json');
    toast('Copia descargada.');
  }
  function importBackup(file) {
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var data = JSON.parse(fr.result);
        var arr = Array.isArray(data) ? data : data.songs;
        if (!Array.isArray(arr) || !arr.every(function (x) { return x && typeof x.titulo === 'string'; })) throw new Error('formato');
        if (!confirm('Esto reemplaza las ' + songs.length + ' canciones actuales por las ' + arr.length + ' del archivo. ¿Seguir?')) return;
        songs = arr.map(function (x, i) {
          return { id: x.id || ('i' + Date.now() + '_' + i), titulo: x.titulo, tono: x.tono || '', ritmo: x.ritmo || '',
                   foto: x.foto || '', letra: x.letra || '' };
        });
        selectedId = null; renderList(); show('empty'); toast('Importando…');
        api('cn_replace_all', { p_pw: password, p_songs: songs })
          .then(function () { toast('Copia importada.'); }, failed);
      } catch (e) { alert('El archivo no parece una copia válida del cancionero.'); }
    };
    fr.readAsText(file);
  }
  function refreshAll() {
    toast('Actualizando…');
    load().then(function () {
      selectedId = null; $('q').value = ''; renderList(); show('empty'); toast('Lista actualizada desde la nube.');
    }, function () { toast('No se pudo conectar con la nube.'); });
  }

  /* ================================================================
   * Eventos
   * ================================================================ */
  function loginError(msg) {
    var el = $('loginErr');
    el.textContent = msg; el.hidden = false;
    var card = $('loginForm');
    card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
  }
  // Entra con una contraseña: la valida el servidor al pedir la lista.
  function enter(pw, auto) {
    var btn = $('loginForm').querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = 'Verificando…';
    password = pw;
    return load().then(function () {
      try { sessionStorage.setItem(SESSION_KEY, pw); } catch (err) {}
      $('pw').value = '';
      $('loginErr').hidden = true;
      $('login').hidden = true;
      $('app').hidden = false;
      renderList();
      show('empty');
    }, function (e) {
      password = '';
      try { sessionStorage.removeItem(SESSION_KEY); } catch (err) {}
      if (e && e.bad) { if (!auto) { loginError('Contraseña incorrecta.'); $('pw').select(); } }
      else loginError('No se pudo conectar con la nube. Probá de nuevo.');
    }).then(function () { btn.disabled = false; btn.textContent = 'Entrar'; });
  }

  $('loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var pw = $('pw').value;
    if (pw) enter(pw, false);
  });

  $('btnLogout').addEventListener('click', function () {
    try { sessionStorage.removeItem(SESSION_KEY); } catch (e) {}
    password = ''; songs = [];
    $('app').hidden = true;
    $('login').hidden = false;
    $('q').value = '';
    selectedId = null;
    $('pw').focus();
  });

  $('q').addEventListener('input', renderList);
  document.addEventListener('keydown', function (e) {
    var tag = (e.target.tagName || '').toLowerCase();
    if (e.key === '/' && tag !== 'input' && tag !== 'textarea' && !$('app').hidden) { e.preventDefault(); $('q').focus(); }
  });

  $('list').addEventListener('click', function (e) {
    var b = e.target.closest('.item');
    if (b) select(b.dataset.id);
  });

  $('btnNew').addEventListener('click', function () { openForm(null); });
  $('btnEdit').addEventListener('click', function () { if (selectedId) openForm(selectedId); });
  $('btnCancel').addEventListener('click', function () { selectedId && byId(selectedId) ? renderDetail() : show('empty'); });
  function back() { $('layout').classList.remove('show-main'); }
  $('btnBack').addEventListener('click', back);
  $('btnBack2').addEventListener('click', function () { selectedId && byId(selectedId) ? renderDetail() : (show('empty'), back()); });

  $('btnDelete').addEventListener('click', function () {
    var s = current(); if (!s) return;
    if (!confirm('¿Eliminar "' + s.titulo + '"? No se puede deshacer (salvo que tengas una copia).')) return;
    songs = songs.filter(function (x) { return x.id !== s.id; });
    deleteSong(s.id); selectedId = null; renderList(); show('empty'); toast('Canción eliminada.');
  });

  $('viewForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var titulo = $('fTitulo').value.trim();
    if (!titulo) { $('fTitulo').focus(); return; }
    var data = { titulo: titulo, tono: $('fTono').value.trim(), ritmo: $('fRitmo').value.trim(),
                 letra: $('fLetra').value.replace(/\r\n?/g, '\n').replace(/\s+$/, '') };
    var s = editingId ? byId(editingId) : null;
    if (s) { s.titulo = data.titulo; s.tono = data.tono; s.ritmo = data.ritmo; s.letra = data.letra; }
    else { s = data; s.id = 'n' + Date.now().toString(36); songs.push(s); }
    $('q').value = '';
    select(s.id);
    toast('Guardando…');
    saveSong({ id: s.id, titulo: s.titulo, tono: s.tono || '', ritmo: s.ritmo || '', foto: s.foto || '', letra: s.letra || '' })
      .then(function (ok) { if (ok) toast('Guardado en la nube.'); });
    var active = document.querySelector('.item.active');
    if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest' });
  });

  $('btnPrint').addEventListener('click', function () { window.print(); });
  $('btnPdf').addEventListener('click', exportPdf);
  $('btnPng').addEventListener('click', exportPng);
  $('btnTxt').addEventListener('click', exportTxt);

  $('btnExport').addEventListener('click', function () { $('backupMenu').open = false; exportBackup(); });
  $('btnImport').addEventListener('click', function () { $('backupMenu').open = false; $('fileImport').click(); });
  $('btnReset').addEventListener('click', function () { $('backupMenu').open = false; refreshAll(); });
  $('fileImport').addEventListener('change', function () {
    if (this.files && this.files[0]) importBackup(this.files[0]);
    this.value = '';
  });
  document.addEventListener('click', function (e) {
    var m = $('backupMenu');
    if (m.open && !m.contains(e.target)) m.open = false;
  });

  /* ---- Inicio ---- */
  var saved = '';
  try { saved = sessionStorage.getItem(SESSION_KEY) || ''; } catch (e) {}
  if (saved) enter(saved, true); else $('pw').focus();
})();
