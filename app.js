// DSXxx - cliente (vanilla JS). El @usuario NUNCA se muestra en público.
'use strict';
const $ = s => document.querySelector(s);
const app = $('#app');
let me = null, isOwner = false, token = localStorage.getItem('ds_token') || '';
let adCode = '', adPublisher = '';

const api = async (path, opts = {}) => {
  const r = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(opts.headers || {}) } });
  return r.json().catch(() => ({ ok: false, error: 'Error de red.' }));
};
const apiForm = async (path, formData) => {
  const r = await fetch(path, { method: 'POST', body: formData, headers: token ? { Authorization: 'Bearer ' + token } : {} });
  return r.json().catch(() => ({ ok: false, error: 'Error de red.' }));
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const timeAgo = iso => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 3600) return Math.max(1, Math.floor(s / 60)) + ' min';
  if (s < 86400) return Math.floor(s / 3600) + ' h';
  if (s < 2592000) return Math.floor(s / 86400) + ' días';
  return new Date(iso).toLocaleDateString('es-ES');
};
const fmtDur = sec => { sec = sec || 0; const m = Math.floor(sec / 60), s = Math.floor(sec % 60); return m + ':' + String(s).padStart(2, '0'); };
const likePct = v => (v.views + v.likes) === 0 ? '0%' : Math.round(v.likes / (v.views + v.likes) * 100) + '%';
const badge = u => u ? (u.isOwner ? `<span class="badge-verified gold" title="Dueño de la página">✔</span>` : u.verified ? '<span class="badge-verified" title="Cuenta verificada">✔</span>' : '') + (u.isOwner ? '<span class="owner-chip">👑 Dueño de la página</span>' : '') : '';
const adHTML = () => adCode ? `<div class="ad-slot-inner">${adCode}</div>` : '<div class="ad-placeholder">Espacio publicitario — el dueño configura los anuncios en Configuración de Anuncios.</div>';

async function loadMe() {
  const d = await api('/api/me');
  me = d.user; isOwner = !!d.isOwner;
  $('#menu-ads').classList.toggle('hidden', !(isOwner || (me && !d.ownerExists))); // sin dueño todavía, cualquiera con cuenta puede reclamarlo guardando los anuncios
  $('#menu-owner').classList.toggle('hidden', !isOwner);
  $('#menu-mychannel').classList.toggle('hidden', !me);
  $('#menu-verify').classList.toggle('hidden', !isOwner); // Verificación solo la ve el dueño
  $('#menu-auth').innerHTML = me
    ? `<p style="color:#aaa;padding:10px">Hola, ${esc(me.name)} ${badge(me)}</p><a href="#" id="logout-link">🚪 Cerrar sesión</a>`
    : `<a href="#" data-nav="login">🔑 Entrar</a><a href="#" data-nav="register">📝 Crear cuenta</a>`;
  bindNav($('#menu-auth'));
  const lo = $('#logout-link'); if (lo) lo.onclick = async e => { e.preventDefault(); await api('/api/logout', { method: 'POST' }); token = ''; localStorage.removeItem('ds_token'); me = null; go('home'); };
  const ads = await api('/api/ads'); adCode = ads.code || ''; adPublisher = ads.publisherId || '';
  $('#ad-top').innerHTML = adHTML();
}

// ---------- vistas ----------
function videoCard(v) {
  const thumb = v.thumbnail ? `<img src="${v.thumbnail}" alt="">` : `<div style="width:100%;height:100%;background:#222;display:flex;align-items:center;justify-content:center;font-size:48px">▶️</div>`;
  return `<article class="video-card">
    <a class="thumb" href="#" data-video="${v.id}">${thumb}<span class="duration-badge">${fmtDur(v.duration)}</span></a>
    <div class="video-meta">
      <a class="uploader-name" href="#" data-channel="${v.uploader.id}">${esc(v.uploader.name)}</a> ${badge(v.uploader)}
      <a class="video-title" href="#" data-video="${v.id}">${esc(v.title)}</a>
      <div class="video-sub"><span>${fmtDur(v.duration)} - ${esc(v.quality)}</span><span>👁 ${v.views} &nbsp; 👍 ${likePct(v)}</span></div>
    </div></article>`;
}
function bindCards(root) {
  root.querySelectorAll('[data-video]').forEach(el => el.onclick = e => { e.preventDefault(); showVideo(el.dataset.video); });
  root.querySelectorAll('[data-channel]').forEach(el => el.onclick = e => { e.preventDefault(); showChannel(el.dataset.channel); });
}

async function showHome(sort = 'recent', q = '', hashtag = '') {
  const params = new URLSearchParams({ sort }); if (q) params.set('q', q); if (hashtag) params.set('hashtag', hashtag);
  const d = await api('/api/videos?' + params);
  const t = await api('/api/trending');
  app.innerHTML = `
    ${hashtag ? `<h2>Videos con ${esc(hashtag)}</h2>` : ''}
    <div class="sort-row">
      <button class="btn-small ${sort === 'recent' ? 'active' : ''}" data-sort="recent">Más recientes</button>
      <button class="btn-small ${sort === 'views' ? 'active' : ''}" data-sort="views">Más vistos</button>
      <button class="btn-small ${sort === 'likes' ? 'active' : ''}" data-sort="likes">Más gustados</button>
    </div>
    ${!q && !hashtag && t.videos && t.videos.length ? `<h2 class="section-title">🔥 En tendencia / Viral</h2>${t.videos.slice(0, 3).map(videoCard).join('')}` : ''}
    ${!q && !hashtag && t.hashtags && t.hashtags.length ? `<h3>Hashtags en tendencia</h3><div>${t.hashtags.map(h => `<span class="trend-tag" data-tag="${esc(h.tag)}">${esc(h.tag)} (${h.count})</span>`).join('')}</div>` : ''}
    <h2 class="section-title">${q ? 'Resultados de la búsqueda' : 'Videos'}</h2>
    ${d.videos && d.videos.length ? d.videos.map(videoCard).join('') : '<p>No hay videos todavía. ¡Sube el primero desde tu canal!</p>'}`;
  app.querySelectorAll('[data-sort]').forEach(b => b.onclick = () => showHome(b.dataset.sort, q, hashtag));
  app.querySelectorAll('[data-tag]').forEach(b => b.onclick = () => showHome('recent', '', b.dataset.tag));
  bindCards(app);
}

async function showVideo(id) {
  const d = await api('/api/videos/' + id);
  if (!d.ok) { app.innerHTML = '<p>Video no encontrado.</p>'; return; }
  const v = d.video;
  await api('/api/videos/' + id + '/view', { method: 'POST' });
  const c = await api('/api/videos/' + id + '/comments');
  app.innerHTML = `
    <div class="player-wrap">
      <div class="preroll" id="preroll"><p>📢 Anuncio</p><div>${adHTML()}</div><p class="count" id="preroll-count">Puedes saltar el anuncio en 5 segundos…</p><button id="skip-ad" class="btn-primary hidden">Saltar anuncio</button></div>
      <video id="player" src="${v.file}" controls preload="metadata"></video>
    </div>
    <h2>${esc(v.title)}</h2>
    <p><a class="uploader-name" href="#" data-channel="${v.uploader.id}">${esc(v.uploader.name)}</a> ${badge(v.uploader)}</p>
    <p class="note">👁 ${v.views} visitas · subido el ${new Date(v.created_at).toLocaleString('es-ES')} · ${esc(v.category)}</p>
    <div class="video-actions">
      <button class="btn-small" id="like-btn">👍 Me gusta (${v.likes})</button>
      <button class="btn-small" id="save-btn">💾 ${v.saved ? 'Guardado' : 'Guardar'}</button>
      <button class="btn-small" id="follow-btn">Seguir al canal</button>
    </div>
    <p>${esc(v.description)}</p>
    <p>${(v.hashtags || []).map(h => `<span class="hashtag" data-tag="${esc(h)}">${esc(h)}</span>`).join('')}</p>
    <div class="ad-slot">${adHTML()}</div>
    <h3>💬 Comentarios (${c.comments ? c.comments.length : 0})</h3>
    <div id="comments"></div>
    ${me ? `<form id="comment-form" class="std-form"><textarea name="text" rows="2" placeholder="Escribe un comentario…" required></textarea><button class="btn-primary">Comentar</button></form>` : '<p><a href="#" data-nav="login">Entra</a> para comentar.</p>'}`;
  bindCards(app);
  app.querySelectorAll('[data-tag]').forEach(b => b.onclick = () => showHome('recent', '', b.dataset.tag));
  // Pre-roll: saltar a los 5 segundos
  let left = 5; const sk = $('#skip-ad'), cnt = $('#preroll-count');
  const timer = setInterval(() => { left--; if (left <= 0) { clearInterval(timer); cnt.textContent = 'Ya puedes saltar el anuncio.'; sk.classList.remove('hidden'); } else cnt.textContent = `Puedes saltar el anuncio en ${left} segundos…`; }, 1000);
  sk.onclick = () => { clearInterval(timer); $('#preroll').remove(); $('#player').play().catch(() => {}); };
  const likeBtn = $('#like-btn'); if (likeBtn) likeBtn.onclick = async () => { if (!me) return alert('Entra para dar Me gusta.'); const r = await api('/api/videos/' + id + '/like', { method: 'POST' }); if (r.ok) showVideo(id); };
  const saveBtn = $('#save-btn'); if (saveBtn) saveBtn.onclick = async () => { if (!me) return alert('Entra para guardar.'); const r = await api('/api/videos/' + id + '/save', { method: 'POST' }); if (r.ok) showVideo(id); };
  const followBtn = $('#follow-btn'); if (followBtn) followBtn.onclick = async () => { if (!me) return alert('Entra para seguir.'); const r = await api('/api/channels/' + v.uploader.id + '/follow', { method: 'POST' }); if (r.ok) alert(r.following ? 'Ahora sigues a este canal.' : 'Dejaste de seguir a este canal.'); };
  const renderComments = list => list.map(cm => `
    <div class="comment"><b>${esc(cm.user.name)}</b> ${badge(cm.user)} <small>· ${timeAgo(cm.created_at)}</small>
      <p>${esc(cm.text)}</p>
      <button class="btn-small" data-clike="${cm.id}">👍 ${cm.likes}</button>
      ${me ? `<button class="btn-small" data-reply="${cm.id}">Responder</button>` : ''}
      ${me && (me.id === cm.user.id || me.id === v.uploader.id || isOwner) ? `<button class="btn-small" data-cdel="${cm.id}">🗑 Borrar</button>` : ''}
      <div class="reply">${renderComments(cm.replies || [])}</div>
    </div>`).join('');
  $('#comments').innerHTML = renderComments(c.comments || []);
  app.querySelectorAll('[data-clike]').forEach(b => b.onclick = async () => { await api('/api/comments/' + b.dataset.clike + '/like', { method: 'POST' }); showVideo(id); });
  app.querySelectorAll('[data-cdel]').forEach(b => b.onclick = async () => { if (confirm('¿Borrar este comentario?')) { await api('/api/comments/' + b.dataset.cdel, { method: 'DELETE' }); showVideo(id); } });
  app.querySelectorAll('[data-reply]').forEach(b => b.onclick = () => {
    const f = $('#comment-form textarea'); f.focus(); f.dataset.parent = b.dataset.reply; f.placeholder = 'Respondiendo… (envía para responder)';
  });
  const cf = $('#comment-form'); if (cf) cf.onsubmit = async e => { e.preventDefault(); const t = cf.text.value; const pid = cf.text.dataset.parent || null; const r = await api('/api/videos/' + id + '/comments', { method: 'POST', body: JSON.stringify({ text: t, parent_id: pid }) }); if (r.ok) showVideo(id); else alert(r.error || 'Error'); };
}

async function showChannel(id, tab = 'recent') {
  const d = await api('/api/channels/' + id);
  if (!d.ok) { app.innerHTML = '<p>Canal no encontrado.</p>'; return; }
  const ch = d.channel;
  const sort = tab === 'popular' ? 'views' : tab === 'old' ? 'recent' : 'recent';
  const vd = await api('/api/videos?user_id=' + id + '&sort=' + sort);
  let list = vd.videos || [];
  if (tab === 'old') list = [...list].reverse();
  if (tab === 'popular') list = [...list].sort((a, b) => b.likes - a.likes);
  const desc = ch.description || '';
  const short = desc.length > 120 ? desc.slice(0, 120) + '…más' : desc;
  const mine = me && me.id === ch.id;
  app.innerHTML = `
    <div class="channel-head">
      ${ch.photo ? `<img class="channel-photo" src="/uploads/${esc(ch.photo)}" alt="">` : `<span class="channel-photo-fallback">${esc(ch.name[0] || 'D')}</span>`}
      <h2>${esc(ch.name)} ${badge(ch)} ${mine && isOwner ? '<span class="owner-chip">👑 Dueño de la página</span>' : ''}</h2>
      <p class="counts">${ch.videos} videos · ${ch.followers} seguidores · ${ch.totalViews || 0} visitas · ${ch.totalLikes || 0} me gusta · ${ch.totalComments || 0} comentarios</p>
      <p><button class="btn-small" id="stats-btn">📊 Estadísticas</button></p>
      <p class="channel-desc" id="ch-desc">${esc(short)}</p>
      ${desc.length > 120 ? `<button class="btn-small" id="desc-more">…más</button>` : ''}
      <div class="channel-actions">
        ${mine ? `<button class="btn-small" id="edit-channel-btn">✏️ Edita el canal</button><button class="btn-small" id="stats-btn">📊 Estadísticas</button><button class="btn-primary" id="upload-btn">＋ Subir video</button>`
          : `<button class="btn-small" id="follow-btn2">${ch.isFollowing ? '✓ Siguiendo' : '＋ Seguir'}</button>`}
      </div>
    </div>
    <div class="tabs">
      <button data-tab="recent" class="${tab === 'recent' ? 'active' : ''}">Más recientes</button>
      <button data-tab="popular" class="${tab === 'popular' ? 'active' : ''}">Popular</button>
      <button data-tab="old" class="${tab === 'old' ? 'active' : ''}">Más antiguos</button>
    </div>
    <div id="channel-videos">${list.length ? list.map(videoCard).join('') : '<p>Este canal todavía no tiene videos.</p>'}</div>
    ${ch.followersList && ch.followersList.length ? `<h3>Seguidores</h3>${ch.followersList.map(f => `<p>👤 ${esc(f.name)} ${badge(f)}</p>`).join('')}` : ''}`;
  bindCards(app);
  app.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => showChannel(id, b.dataset.tab));
  const dm = $('#desc-more'); if (dm) dm.onclick = () => { $('#ch-desc').textContent = desc; dm.remove(); };
  const fb = $('#follow-btn2'); if (fb) fb.onclick = async () => { if (!me) return alert('Entra para seguir.'); await api('/api/channels/' + id + '/follow', { method: 'POST' }); showChannel(id, tab); };
  const eb = $('#edit-channel-btn'); if (eb) eb.onclick = () => showEditChannel();
  const sb = $('#stats-btn'); if (sb) sb.onclick = () => { alert(`Estadísticas de ${ch.name}:\nVideos: ${ch.videos}\nSeguidores: ${ch.followers}\nVisitas: ${ch.totalViews || 0}\nMe gusta: ${ch.totalLikes || 0}\nComentarios: ${ch.totalComments || 0}`); };
  const ub = $('#upload-btn'); if (ub) ub.onclick = () => showUpload();
}

function showEditChannel() {
  app.innerHTML = `<h2>Edita el canal</h2><p class="note">El nombre del canal es único: si otra persona ya lo usa, no se podrá guardar.</p>
  <form id="edit-form" class="std-form" enctype="multipart/form-data">
    <label>Nombre del canal</label><input name="name" value="${esc(me.name)}" required>
    <label>Descripción</label><textarea name="description" rows="4">${esc(me.description || '')}</textarea>
    <label>Foto de perfil</label><input type="file" name="photo" accept="image/*">
    <button class="btn-primary">Guardar cambios</button><p id="edit-err" class="error"></p></form>`;
  $('#edit-form').onsubmit = async e => { e.preventDefault(); const r = await apiForm('/api/channel/edit', new FormData(e.target)); if (r.ok) { me = r.user; showChannel(me.id); } else $('#edit-err').textContent = r.error || 'Error'; };
}

function showUpload() {
  app.innerHTML = `<h2>Subir video</h2>
  <form id="upload-form" class="std-form" enctype="multipart/form-data">
    <label>Archivo de video *</label><input type="file" name="video" accept="video/*" required id="video-file">
    <label>Título *</label><input name="title" required maxlength="120">
    <label>Descripción</label><textarea name="description" rows="3"></textarea>
    <label>Categoría</label><select name="category"><option>Entretenimiento</option><option>Música</option><option>Educación</option><option>Estilo de vida</option><option>Otros</option></select>
    <label>Etiquetas (separadas por coma, usa # para hashtags)</label><input name="tags" placeholder="#ejemplo, #video">
    <label>Miniatura personalizada (opcional)</label><input type="file" name="thumbnail" accept="image/*">
    <label>Visibilidad</label><select name="visibility"><option value="public">Público</option><option value="private">Privado (solo tú lo ves)</option></select>
    <input type="hidden" name="duration" id="duration-field" value="0">
    <input type="hidden" name="quality" id="quality-field" value="720p">
    <button class="btn-primary">Publicar video</button><p id="up-err" class="error"></p><p id="up-ok" class="ok-msg"></p></form>`;
  $('#video-file').onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    const v = document.createElement('video'); v.preload = 'metadata';
    v.onloadedmetadata = () => { $('#duration-field').value = Math.round(v.duration || 0); $('#quality-field').value = (v.videoHeight >= 1080 ? '1080p' : v.videoHeight >= 720 ? '720p' : '480p'); URL.revokeObjectURL(v.src); };
    v.src = URL.createObjectURL(f);
  };
  $('#upload-form').onsubmit = async e => { e.preventDefault(); $('#up-err').textContent = ''; const r = await apiForm('/api/videos', new FormData(e.target)); if (r.ok) { $('#up-ok').textContent = '¡Video publicado!'; setTimeout(() => showChannel(me.id), 800); } else $('#up-err').textContent = r.error || 'Error al subir.'; };
}

async function showChannels() {
  const d = await api('/api/channels');
  app.innerHTML = `<h2>📺 Canales</h2>${(d.channels || []).map(c => `
    <div class="channel-row">
      ${c.photo ? `<img src="/uploads/${esc(c.photo)}" alt="">` : `<span class="channel-photo-fallback" style="width:56px;height:56px;font-size:24px">${esc(c.name[0] || 'D')}</span>`}
      <div style="flex:1"><b>${esc(c.name)}</b> ${badge(c)}<br><small>${c.videos} videos · ${c.followers} seguidores · ${c.totalViews || 0} visitas</small><br><small>${esc((c.description || '').slice(0, 80))}</small></div>
      <button class="btn-small" data-channel="${c.id}">Ver canal</button>
    </div>`).join('') || '<p>No hay canales todavía.</p>'}`;
  bindCards(app);
}

async function showSaved() {
  if (!me) return showLogin();
  const d = await api('/api/saved');
  app.innerHTML = `<h2>💾 Guardados / Ver más tarde</h2>${(d.videos || []).length ? d.videos.map(videoCard).join('') : '<p>No tienes videos guardados.</p>'}`;
  bindCards(app);
}

function showLogin() {
  app.innerHTML = `<h2>Entrar</h2><form id="login-form" class="auth-form">
    <input type="email" name="email" placeholder="Correo" required>
    <input type="password" name="password" placeholder="Contraseña" required>
    <button class="btn-primary">Entrar</button><p id="login-err" class="error"></p>
    <p>¿No tienes cuenta? <a href="#" data-nav="register">Crear cuenta</a></p></form>`;
  bindNav(app);
  $('#login-form').onsubmit = async e => { e.preventDefault(); const fd = new FormData(e.target); const r = await api('/api/login', { method: 'POST', body: JSON.stringify({ email: fd.get('email'), password: fd.get('password') }) }); if (r.ok) { token = r.token; localStorage.setItem('ds_token', token); await loadMe(); go('home'); } else $('#login-err').textContent = r.error; };
}
function showRegister() {
  app.innerHTML = `<h2>Crear cuenta</h2><p class="note">Al crear tu cuenta se crea automáticamente tu canal. Debes tener 18 años o más.</p>
  <form id="reg-form" class="auth-form">
    <input name="name" placeholder="Nombre del canal" required>
    <input type="email" name="email" placeholder="Correo" required>
    <input type="date" name="birthdate" required>
    <input type="password" name="password" placeholder="Contraseña (mínimo 8, letras y números)" required>
    <button class="btn-primary">Crear mi cuenta y mi canal</button><p id="reg-err" class="error"></p></form>`;
  $('#reg-form').onsubmit = async e => { e.preventDefault(); const fd = new FormData(e.target); const r = await api('/api/register', { method: 'POST', body: JSON.stringify({ name: fd.get('name'), email: fd.get('email'), birthdate: fd.get('birthdate'), password: fd.get('password') }) }); if (r.ok) { token = r.token; localStorage.setItem('ds_token', token); await loadMe(); go('home'); } else $('#reg-err').textContent = r.error; };
}

function showVerify() {
  if (!isOwner) { app.innerHTML = '<p>Solo el dueño de la página puede ver la verificación.</p>'; return; }
  if (!me) return showLogin();
  app.innerHTML = `<h2>✔️ Verificación</h2>
    <p>Las cuentas verificadas tienen una insignia azul ✔ junto al nombre. La cuenta del dueño tiene la misma insignia, pero <b style="color:#ffd700">dorada ✔</b>.</p>
    ${me.verified ? '<p class="ok-msg">Tu cuenta ya está verificada.</p>' : `<button class="btn-primary" id="req-verify">Solicitar verificación</button><p id="verify-msg"></p>`}
    <p class="note">El dueño revisa las solicitudes y las aprueba. Nadie puede verificarse a sí mismo.</p>`;
  const b = $('#req-verify'); if (b) b.onclick = async () => { const r = await api('/api/verification/request', { method: 'POST' }); $('#verify-msg').textContent = r.ok ? 'Solicitud enviada. El dueño la revisará.' : (r.error || 'Error'); };
}
async function showAds() {
  const meData = await api('/api/me');
  if (!isOwner && meData.ownerExists) { app.innerHTML = '<p>Solo el dueño de la página puede ver esta sección.</p>'; return; }
  if (!me) return showLogin();
  const d = await api('/api/ads/config');
  app.innerHTML = `<h2>📢 Configuración de Anuncios</h2>
    <p class="note">Solo tú, el dueño, ves esta sección. Los anuncios salen en TODOS los videos, los suba quien los suba. Nadie más puede elegir ni cambiar anuncios.</p>
    <form id="ads-form" class="std-form">
      <label>Código de ExoClick (pégalo completo, tal como te lo da ExoClick)</label>
      <textarea name="code" rows="4" placeholder="<script ...></script>">${esc(d.code || '')}</textarea>
      <label>ID de publicador (opcional)</label><input name="publisherId" value="${esc(d.publisherId || '')}">
      <button class="btn-primary">Guardar anuncios</button><p id="ads-msg" class="ok-msg"></p></form>
    <p class="note">Cómo conseguir el código: crea tu cuenta en ExoClick como Publisher, agrega tu sitio, crea un espacio publicitario y copia el código que te den. Pégalo aquí y guarda.</p>`;
  $('#ads-form').onsubmit = async e => { e.preventDefault(); const fd = new FormData(e.target); const r = await api('/api/ads/config', { method: 'POST', body: JSON.stringify({ code: fd.get('code'), publisherId: fd.get('publisherId') }) }); $('#ads-msg').textContent = r.ok ? 'Anuncios guardados. Ya eres el dueño de la página.' : (r.error || 'Error'); await loadMe(); };
}
async function showOwner() {
  if (!isOwner) { app.innerHTML = '<p>Solo el dueño de la página puede ver esta sección.</p>'; return; }
  const s = await api('/api/stats'); const reqs = await api('/api/verification/requests');
  app.innerHTML = `<h2>👑 Panel del dueño</h2>
    ${s.ok ? `<p>Usuarios: ${s.stats.users} · Videos: ${s.stats.videos} · Visitas: ${s.stats.views} · Me gusta: ${s.stats.likes} · Comentarios: ${s.stats.comments}</p>` : ''}
    <h3>💾 Copia de seguridad diaria</h3>
    <p class="note">La página hace una copia de seguridad automática todos los días (cuentas, videos, likes, comentarios, seguidores y configuración de anuncios). Solo tú, el dueño, puedes descargarla.</p>
    <p><button class="btn-primary" id="backup-btn">⬇️ Descargar copia de seguridad de hoy</button> <span id="backup-msg"></span></p>
    <p id="backup-list" class="note"></p>
    <h3>♻️ Restaurar copia</h3>
    <p class="note">Si Render borró las cuentas al actualizar, sube aquí tu última copia de seguridad y se restauran las cuentas, videos, likes y comentarios.</p>
    <p><input type="file" id="restore-file" accept=".json"><button class="btn-primary" id="restore-btn">Restaurar copia</button> <span id="restore-msg"></span></p>
    <h3>Solicitudes de verificación pendientes</h3>
    ${(reqs.requests || []).length ? reqs.requests.map(r => `<div class="channel-row"><div style="flex:1"><b>${esc(r.user.name)}</b> ${badge(r.user)}</div><button class="btn-small" data-approve="${r.id}">Aprobar</button><button class="btn-small" data-reject="${r.id}">Rechazar</button></div>`).join('') : '<p>No hay solicitudes pendientes.</p>'}`;
  const bb = $('#backup-btn'); if (bb) bb.onclick = async () => { const r = await fetch('/api/backup', { headers: token ? { Authorization: 'Bearer ' + token } : {} }); if (!r.ok) { $('#backup-msg').textContent = 'No se pudo descargar la copia.'; return; } const blob = await r.blob(); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'ds-xxx-backup-' + new Date().toISOString().slice(0,10) + '.json'; a.click(); $('#backup-msg').textContent = 'Descargando… guarda ese archivo en un lugar seguro.'; };
  const rb = $('#restore-btn'); if (rb) rb.onclick = async () => { const f = $('#restore-file').files[0]; if (!f) { $('#restore-msg').textContent = 'Elige primero el archivo de la copia.'; return; } let data; try { data = JSON.parse(await f.text()); } catch (e) { $('#restore-msg').textContent = 'Ese archivo no es una copia válida.'; return; } const r = await api('/api/restore', { method: 'POST', body: JSON.stringify(data) }); $('#restore-msg').textContent = r.ok ? 'Copia restaurada. Recarga la página.' : (r.error || 'Error al restaurar.'); };
  const bl = await api('/api/backups'); if (bl.ok && bl.backups) $('#backup-list').textContent = 'Copias guardadas: ' + (bl.backups.join(', ') || 'ninguna todavía');
  app.querySelectorAll('[data-approve]').forEach(b => b.onclick = async () => { await api('/api/verification/' + b.dataset.approve + '/approve', { method: 'POST' }); showOwner(); });
  app.querySelectorAll('[data-reject]').forEach(b => b.onclick = async () => { await api('/api/verification/' + b.dataset.reject + '/reject', { method: 'POST' }); showOwner(); });
}

function go(view) {
  $('#side-menu').classList.add('hidden');
  if (view === 'home') showHome();
  else if (view === 'channels') showChannels();
  else if (view === 'saved') showSaved();
  else if (view === 'trending') showHome('trending');
  else if (view === 'mychannel') me ? showChannel(me.id) : showLogin();
  else if (view === 'login') showLogin();
  else if (view === 'register') showRegister();
  else if (view === 'verify') showVerify();
  else if (view === 'ads') showAds();
  else if (view === 'owner') showOwner();
}
function bindNav(root) { root.querySelectorAll('[data-nav]').forEach(a => a.onclick = e => { e.preventDefault(); go(a.dataset.nav); }); }

// Puerta 18+
if (sessionStorage.getItem('ds_adult') === 'yes') $('#age-gate').remove();
else {
  $('#gate-yes').onclick = () => { sessionStorage.setItem('ds_adult', 'yes'); $('#age-gate').remove(); };
  $('#gate-no').onclick = () => { $('#gate-denied').classList.remove('hidden'); };
}
$('#menu-btn').onclick = () => $('#side-menu').classList.remove('hidden');
$('#menu-close').onclick = () => $('#side-menu').classList.add('hidden');
$('#search-btn').onclick = () => $('#search-bar').classList.toggle('hidden');
$('#search-go').onclick = () => showHome('recent', $('#search-input').value.trim());
$('#search-input').addEventListener('keydown', e => { if (e.key === 'Enter') showHome('recent', e.target.value.trim()); });
bindNav(document);
loadMe().then(() => go('home'));
