/* Asistencia de asesores — app web (asesor + tablero del administrador).
   Datos en Firebase (plan gratuito). Si config.js no está completo, corre en modo vista previa. */
(() => {
'use strict';

// ---------- utilidades ----------
const CFGF = self.FIREBASE_CONFIG || {};
const DEMO = !CFGF.apiKey || /PEGAR/.test(CFGF.apiKey);
const DOMINIO = self.DOMINIO_USUARIOS || 'asesores.app';
const FB = 'https://www.gstatic.com/firebasejs/10.14.1/';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const OFF = 5 * 3600e3; // Ecuador continental: UTC-5, sin horario de verano
const TIPOS = ['entrada', 'almuerzo', 'regreso', 'salida'];
const NOMBRE = { entrada: 'Entrada', almuerzo: 'Salida a almuerzo', regreso: 'Regreso de almuerzo', salida: 'Salida', registro: 'Registro' };
const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DEF = { horario: { entrada: '08:00', almuerzo: '12:00', regreso: '13:00', salida: '17:00' }, tolAntes: 10, tolDespues: 5, dias: [1, 2, 3, 4, 5], verifPorDia: 1, plazoMin: 10, feriados: [] };
const ecP = ms => { const d = new Date(ms - OFF); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds(), wd: d.getUTCDay() }; };
const diaDe = ms => { const p = ecP(ms); return p.y * 1e4 + p.m * 100 + p.d; };
const hora = ms => { if (ms == null) return '—'; const p = ecP(ms); return pad(p.h) + ':' + pad(p.mi); };
const isoDe = dia => Math.floor(dia / 1e4) + '-' + pad(Math.floor(dia / 100) % 100) + '-' + pad(dia % 100);
const diaIso = s => +String(s).replace(/-/g, '');
const fechaCorta = dia => pad(dia % 100) + '/' + pad(Math.floor(dia / 100) % 100) + '/' + Math.floor(dia / 1e4);
const msDe = (dia, hhmm) => { const [h, mi] = String(hhmm).split(':').map(Number); return Date.UTC(Math.floor(dia / 1e4), Math.floor(dia / 100) % 100 - 1, dia % 100, h, mi) + OFF; };
const sumarDias = (dia, n) => diaDe(msDe(dia, '12:00') + n * 864e5);
const wdDe = dia => ecP(msDe(dia, '12:00')).wd;
const distancia = (a, b, c, d) => { const R = 6371e3, r = x => x * Math.PI / 180, dl = r(c - a), dg = r(d - b); const h = Math.sin(dl / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(dg / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const metros = m => m == null ? '—' : m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1).replace('.', ',') + ' km';
const mapsUrl = (lat, lng) => 'https://www.google.com/maps?q=' + Number(lat).toFixed(6) + ',' + Number(lng).toFixed(6);
const LOGO_WEB = 'https://www.ucacue.edu.ec/wp-content/uploads/2021/09/cropped-logo-u-sitioweb.png';
const logo = () => '<img class="logo" src="logo.png" alt="Universidad Católica de Cuenca" data-paso="0">';
// Si falta docs/logo.png se usa el logo del sitio institucional; si tampoco carga, se muestra el nombre.
document.addEventListener('error', e => {
  const i = e.target; if (!(i instanceof HTMLImageElement) || !i.classList.contains('logo')) return;
  if (i.dataset.paso === '0') { i.dataset.paso = '1'; i.src = LOGO_WEB; return; }
  const t = document.createElement('span'); t.className = 'logo-txt'; t.innerHTML = 'Universidad Católica<br>de <b>Cuenca</b>'; i.replaceWith(t);
}, true);
// ---------- apariencia, instalación e íconos ----------
const TEMA_K = 'asistencia_tema';
let tema = 'claro'; try { tema = localStorage.getItem(TEMA_K) || 'claro'; } catch (e) { }
const aplicarTema = t => { const r = document.documentElement; if (t === 'oscuro') r.dataset.theme = 'dark'; else if (t === 'auto') delete r.dataset.theme; else r.dataset.theme = 'light'; };
aplicarTema(tema);
let instalarEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); instalarEvt = e; setTimeout(() => bannerInstalar(), 1500); });
window.addEventListener('appinstalled', () => { instalarEvt = null; $$('.banner-inst').forEach(b => b.remove()); toast('Listo: la app quedó instalada en tu pantalla de inicio.'); });
const esIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const instalada = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
// Identificador de este dispositivo (se crea una vez y queda guardado en el navegador o en la app instalada).
const DISP_K = 'asistencia_dispositivo', MAX_DISP = 2;
const idDispositivo = () => { let id = null; try { id = localStorage.getItem(DISP_K); } catch (e) { } if (!id) { id = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''); try { localStorage.setItem(DISP_K, id); } catch (e) { } } return id; };
const modeloDispositivo = async () => {
  try { if (navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) { const v = await navigator.userAgentData.getHighEntropyValues(['model', 'platform']); const m = [v.platform, v.model].filter(Boolean).join(' ').trim(); if (v.model) return m.slice(0, 120); } } catch (e) { }
  const ua = navigator.userAgent, a = ua.match(/Android [\d.]+; ([^;)]+)/);
  return /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : a && a[1] !== 'K' ? ('Android ' + a[1]).slice(0, 120) : /Android/.test(ua) ? 'Celular Android' : /Windows/.test(ua) ? 'Computadora Windows' : /Mac OS/.test(ua) ? 'Computadora Mac' : 'Otro dispositivo';
};
const permisoUbicacion = async () => { try { return (await navigator.permissions.query({ name: 'geolocation' })).state; } catch (e) { return 'prompt'; } };
const ico = (d, s = 24) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
const I = {
  engrane: 'M19.14 12.94c.04-.3.06-.61.06-.94s-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96a7 7 0 0 0-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84a.47.47 0 0 0-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.48.48 0 0 0-.59.22L2.74 8.87a.47.47 0 0 0 .12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.47.47 0 0 0-.12-.61l-2.01-1.58zM12 15.6a3.6 3.6 0 1 1 0-7.2 3.6 3.6 0 0 1 0 7.2z',
  pin: 'M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z',
  campana: 'M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4a1.5 1.5 0 0 0-3 0v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z',
  cel: 'M17 1H7a2 2 0 0 0-2 2v18a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V3a2 2 0 0 0-2-2zm-5 21a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm5-5H7V4h10v13z',
  reloj: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 11H8v-2h3V6h2v7z',
  check: 'M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z'
};
const PIE = '<footer class="pie">Universidad Católica de Cuenca · Registro de asistencia de asesores comerciales</footer>';
let tt; const toast = (t, err) => { const e = $('#toast'); e.textContent = t; e.className = 'on' + (err ? ' err' : ''); clearTimeout(tt); tt = setTimeout(() => e.className = '', 4000); };
const normCfg = c => ({ ...DEF, ...(c || {}), horario: { ...DEF.horario, ...((c || {}).horario || {}) } });
// Horarios personalizados por asesor (los llena el tablero); si un asesor no tiene, se usa el horario general.
const HORARIOS = {};
const horarioDe = (uid, cfg) => uid && HORARIOS[uid] ? { ...cfg.horario, ...HORARIOS[uid] } : cfg.horario;
const desvio = (m, cfg) => { const h = horarioDe(m.uid, cfg)[m.tipo]; return h ? Math.round((m.ts - msDe(m.dia, h)) / 6e4) : 0; }; // los registros de horario libre no tienen hora fija
const fueraHorario = (m, cfg) => { const d = desvio(m, cfg); return d < -cfg.tolAntes || d > cfg.tolDespues; };
// Llegar antes de la entrada o salir después de la salida no se justifica (no hay horas extras).
const exento = (m, cfg) => { const d = desvio(m, cfg); return (m.tipo === 'entrada' && d < 0) || (m.tipo === 'salida' && d > 0); };
const fuera = (m, cfg) => fueraHorario(m, cfg) && !exento(m, cfg);
const durTxt = n => { n = Math.abs(n); return n >= 60 ? Math.floor(n / 60) + ' h ' + pad(n % 60) + ' min' : n + ' min'; };
const txtDesvio = d => d === 0 ? 'a la hora' : (d > 0 ? '+' : '−') + durTxt(d);
const validas = ms => ms.filter(m => !m.anulada).sort((a, b) => a.ts - b.ts);
const siguiente = ms => { const v = validas(ms); if (!v.length) return 'entrada'; const i = TIPOS.indexOf(v[v.length - 1].tipo); return i < 0 || i >= 3 ? null : TIPOS[i + 1]; };
const laborable = (dia, cfg) => cfg.dias.includes(wdDe(dia)) && !(cfg.feriados || []).includes(isoDe(dia));
// Días de trabajo personalizados por asesor (por ejemplo, solo fines de semana); si no tiene, se usan los generales.
const DIAS_U = {};
const trabaja = (dia, uid, cfg) => laborable(dia, uid && DIAS_U[uid] ? { ...cfg, dias: DIAS_U[uid] } : cfg);
// Huellas de integridad (SRI): el navegador rechaza la librería si alguien la altera en el servidor externo.
const SRI = {
  "https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js": "sha384-ZaR6mWzmJtrRibZ1Vm7SoHFr8OXjyAuGAXalGDKqbxFT18oi/z+oZLIRFkpeNor1",
  "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js": "sha384-I1LYojsZ5RM1cOda44Z2h42Qa6YfsQ1XkXxREnhp4ueYBR/4d1pG1K+NZM537Vsj",
  "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore-compat.js": "sha384-Ke0FJhH7LyRqDxZ0wt+/OXV38yfQVu7g9VPEEGjYmB4RVOY/ta04uecRhsMwT7V3",
  "https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js": "sha384-HY9kcCUNf5iP55Q7dt4qtyKGMq0L6BbtAwNb4LYA6MXDWUL8DRlsj1xhtwKBZ2BL",
  "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js": "sha384-NElt3Op+9NBMCYaef5HxeJmU4Xeard/Lku8ek6hoPTvYkQPh3zLIrJP7KiRocsxO",
  "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css": "sha384-c6Rcwz4e4CITMbu/NBmnNS8yN2sC3cUElMEMfP3vqqKFp7GOYaaBBCqmaWBjmkjb"
};
const cargarScript = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; if (SRI[src]) { s.integrity = SRI[src]; s.crossOrigin = 'anonymous'; } s.onload = ok; s.onerror = () => no(new Error('No se pudo cargar ' + src)); document.head.appendChild(s); });
const ubicacion = () => new Promise(ok => {
  const sim = () => ({ gps: 'ok', lat: -2.8974 + (Math.random() - .5) * .001, lng: -79.0045 + (Math.random() - .5) * .001, acc: 15 }); // solo vista previa
  if (!navigator.geolocation) return ok(DEMO ? sim() : { gps: 'sin', lat: null, lng: null, acc: null });
  navigator.geolocation.getCurrentPosition(
    p => ok({ gps: 'ok', lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy) }),
    e => ok(DEMO ? sim() : { gps: e && e.code === 1 ? 'denegado' : 'sin', lat: null, lng: null, acc: null }),
    { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
});
const descargar = (nombre, filas) => {
  const csv = '﻿' + filas.map(r => r.map(c => { const s = String(c ?? ''); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(';')).join('\r\n');
  try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = nombre; document.body.appendChild(a); a.click(); a.remove(); toast('Archivo descargado: ' + nombre); }
  catch (e) { toast('Tu navegador no permitió la descarga.', true); }
};
const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// ---------- capa de datos: Firebase ----------
async function apiFirebase() {
  for (const f of ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js', 'firebase-messaging-compat.js']) await cargarScript(FB + f);
  const fb = window.firebase; fb.initializeApp(CFGF);
  const auth = fb.auth(), db = fb.firestore(), TS = () => fb.firestore.FieldValue.serverTimestamp();
  // Los asesores entran con un usuario simple; el administrador puede entrar con su correo real.
  const correo = u => { u = String(u).trim().toLowerCase(); return u.includes('@') ? u : u + '@' + DOMINIO; };
  const err = e => { const c = (e && e.code) || ''; return /invalid-credential|wrong-password|user-not-found|invalid-email|invalid-login/.test(c) ? 'Usuario o contraseña incorrectos.' : /too-many-requests/.test(c) ? 'Demasiados intentos. Espera unos minutos.' : /email-already-in-use/.test(c) ? 'Ese usuario ya existe.' : /weak-password/.test(c) ? 'La contraseña debe tener al menos 8 caracteres.' : /network/.test(c) ? 'Sin conexión a internet.' : /permission/.test(c) ? 'No tienes permiso para esta acción.' : (e && e.message) || 'Error inesperado.'; };
  const ms = v => v && v.toMillis ? v.toMillis() : (v ?? null);
  const conv = d => { const x = d.data({ serverTimestamps: 'estimate' }); for (const k of ['ts', 'programada', 'enviada', 'vence', 'respondida', 'anuladaEn']) if (x[k] != null) x[k] = ms(x[k]); return { id: d.id, ...x }; };
  const escuchar = (q, cb) => q.onSnapshot(s => cb(s.docs.map(conv)), e => { console.error(e); toast(err(e), true); });
  let yo = null, msg = null;
  // Cada asesor queda registrado en sus primeros dispositivos (hasta MAX_DISP); desde otro no puede entrar y queda una alerta.
  const revisarDispositivo = async (uid, perfil) => {
    const id = idDispositivo(), regs = perfil.dispositivos || {}, ids = Object.keys(regs);
    if (regs[id]) return { ok: true };
    if (ids.length >= MAX_DISP) {
      db.collection('alertas').add({ uid, tipo: 'otro_dispositivo', ts: TS(), dia: diaDe(Date.now()), disp: id, modelo: await modeloDispositivo() }).catch(() => { });
      const lista = ids.map(k => regs[k].modelo || 'dispositivo').join(' y ');
      return { bloqueado: true, msg: `Tu cuenta ya está registrada en ${MAX_DISP} dispositivos (${lista}) y solo puedes usarla en ellos. Si cambiaste de celular, pide al administrador que quite el anterior.` };
    }
    if (esIOS && !instalada()) return { pendiente: true }; // en iPhone se registra la app instalada, que guarda sus datos aparte de Safari
    const modelo = await modeloDispositivo();
    await db.doc('usuarios/' + uid).update({ ['dispositivos.' + id]: { modelo, registrado: TS() }, ultimoDisp: id });
    return { nuevo: { modelo, registrado: Date.now() } };
  };
  return {
    demo: false,
    onAuth(cb) {
      let vigia = null, motivo = null;
      auth.onAuthStateChanged(async u => {
        if (vigia) { vigia(); vigia = null; }
        if (!u) { yo = null; const m = motivo; motivo = null; return cb(null, m); }
        try {
          const s = await db.doc('usuarios/' + u.uid).get();
          if (!s.exists || !s.data().activo) { motivo = 'Tu usuario no está activo. Habla con tu administrador.'; return auth.signOut(); }
          let perfil = s.data();
          if (perfil.rol === 'asesor') {
            const r = await revisarDispositivo(u.uid, perfil);
            if (r.bloqueado) { motivo = r.msg; return auth.signOut(); }
            if (r.nuevo) perfil = { ...perfil, dispositivos: { ...(perfil.dispositivos || {}), [idDispositivo()]: r.nuevo } };
            perfil.dispPendiente = !!r.pendiente;
            const mio = idDispositivo();
            const registrado = !r.pendiente;
            vigia = db.doc('usuarios/' + u.uid).onSnapshot(x => { const d = x.data() || {}; if (!d.activo) { motivo = 'Tu usuario fue desactivado. Habla con tu administrador.'; auth.signOut(); } else if (registrado && !(d.dispositivos && d.dispositivos[mio])) { motivo = 'El administrador quitó este dispositivo de tu cuenta, así que aquí se cerró la sesión.'; auth.signOut(); } }, () => { });
          }
          yo = { uid: u.uid, ...perfil }; cb(yo);
        } catch (e) { cb(null, err(e)); }
      });
    },
    login: (u, p) => auth.signInWithEmailAndPassword(correo(u), p).then(() => {}, e => { throw new Error(err(e)); }),
    async recuperar(u) {
      if (!String(u).includes('@')) throw new Error('Los asesores deben pedir una cuenta nueva al administrador. Esta opción es solo para el correo del administrador.');
      auth.languageCode = 'es'; try { await auth.sendPasswordResetEmail(correo(u)); } catch (e) { throw new Error(err(e)); }
    },
    logout: () => auth.signOut(),
    config: cb => db.doc('config/general').onSnapshot(s => cb(normCfg(s.exists ? s.data() : null)), () => cb(normCfg())),
    guardarConfig: c => db.doc('config/general').set(c).catch(e => { throw new Error(err(e)); }),
    marcasDe: (uid, a, b, cb) => escuchar(db.collection('marcas').where('uid', '==', uid).where('dia', '>=', a).where('dia', '<=', b), cb),
    marcasRango: (a, b, cb) => escuchar(db.collection('marcas').where('dia', '>=', a).where('dia', '<=', b), cb),
    verifsDe: (uid, dia, cb) => escuchar(db.collection('verificaciones').where('uid', '==', uid).where('visible', '==', true).where('dia', '==', dia), cb),
    verifsRango: (a, b, cb) => escuchar(db.collection('verificaciones').where('dia', '>=', a).where('dia', '<=', b), cb),
    marcar: d => db.collection('marcas').add({ uid: yo.uid, tipo: d.tipo, ts: TS(), dia: diaDe(Date.now()), obs: d.obs || '', lat: d.lat, lng: d.lng, acc: d.acc, gps: d.gps, disp: idDispositivo() }).then(() => {}, e => { throw new Error(/permission/.test(e.code || '') ? (yo.dispositivos && yo.dispositivos[idDispositivo()] ? 'No se pudo guardar. Revisa que la fecha y hora de tu celular sean correctas; si sigue fallando, avisa al administrador.' : 'Este dispositivo no está registrado para tu cuenta.') : err(e)); }),
    responder: (id, p) => db.doc('verificaciones/' + id).update({ respondida: TS(), estado: 'respondida', lat: p.lat, lng: p.lng, acc: p.acc, gps: p.gps, disp: idDispositivo(), ...(p.obs ? { obs: p.obs } : {}) }).catch(e => { throw new Error(/permission/.test(e.code || '') ? 'El plazo de esta verificación ya venció.' : err(e)); }),
    usuarios: cb => escuchar(db.collection('usuarios'), l => cb(l.map(u => ({ ...u, uid: u.id })))),
    alertasRango: (a, b, cb) => escuchar(db.collection('alertas').where('dia', '>=', a).where('dia', '<=', b), cb),
    async quitarDispositivo(uid, id) {
      const B = fb.firestore.FieldValue.delete();
      try {
        await db.doc('usuarios/' + uid).update({ ['dispositivos.' + id]: B });
        const tk = await db.doc('tokens/' + uid).get();
        if (tk.exists) { const t = (tk.data().porDisp || {})[id], c = { ['porDisp.' + id]: B, actualizado: TS() }; if (t) c.lista = fb.firestore.FieldValue.arrayRemove(t); await tk.ref.update(c); }
      } catch (e) { throw new Error(err(e)); }
    },
    tokens: cb => db.collection('tokens').onSnapshot(s => cb(Object.fromEntries(s.docs.map(d => [d.id, (d.data().lista || []).length]))), () => cb({})),
    async crearUsuario(d) {
      if (String(d.clave).length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres.');
      const sec = fb.apps.find(a => a.name === 'secundaria') || fb.initializeApp(CFGF, 'secundaria'), sa = sec.auth();
      try { await sa.setPersistence(fb.auth.Auth.Persistence.NONE); } catch (e) { }
      let uid;
      try { uid = (await sa.createUserWithEmailAndPassword(correo(d.usuario), d.clave)).user.uid; }
      catch (e) {
        if (!/email-already-in-use/.test(e.code || '')) throw new Error(err(e));
        // La cuenta ya existía (por ejemplo, un intento anterior que no terminó): si la contraseña coincide y le falta el perfil, se completa.
        try { uid = (await sa.signInWithEmailAndPassword(correo(d.usuario), d.clave)).user.uid; }
        catch (x) { throw new Error(/too-many-requests/.test(x.code || '') ? err(x) : 'Ese usuario ya existe. Si lo creaste antes y no aparece en la lista, vuelve a intentarlo con la misma contraseña que usaste esa vez; si no la recuerdas, usa otro nombre de usuario.'); }
        const ya = await db.doc('usuarios/' + uid).get();
        if (ya.exists) { await sa.signOut().catch(() => { }); throw new Error('Ese usuario ya existe y está en la lista de asesores.'); }
      }
      await sa.signOut().catch(() => { });
      try { await db.doc('usuarios/' + uid).set({ usuario: d.usuario.toLowerCase(), nombre: d.nombre, rol: 'asesor', activo: true, lugar: d.lugar || null, horario: d.horario || null, horarioLibre: !!d.horarioLibre, dias: d.dias || null, prueba: !!d.prueba, creado: TS() }); }
      catch (e) { throw new Error('La cuenta se creó, pero no se pudo guardar el perfil (' + err(e) + '). Pulsa otra vez «Crear asesor» con el mismo usuario y contraseña para terminar.'); }
    },
    actualizarUsuario: (uid, c) => db.doc('usuarios/' + uid).update(c).catch(e => { throw new Error(err(e)); }),
    marcaManual: d => db.collection('marcas').add({ uid: d.uid, tipo: d.tipo, ts: fb.firestore.Timestamp.fromMillis(d.ts), dia: d.dia, obs: d.obs, lat: null, lng: null, acc: null, gps: 'manual', manual: true, porAdmin: yo.uid }).catch(e => { throw new Error(err(e)); }),
    async verificarAhora(uid, plazoMin) {
      const vence = fb.firestore.Timestamp.fromMillis(Date.now() + plazoMin * 6e4);
      let ref; try { ref = await db.collection('verificaciones').add({ uid, dia: diaDe(Date.now()), programada: TS(), enviada: TS(), vence, visible: true, estado: 'enviada', respondida: null, lat: null, lng: null, acc: null, gps: null, origen: 'manual', porAdmin: yo.uid }); } catch (e) { throw new Error(err(e)); }
      if (!self.MENSAJERO_URL) return { ok: false, error: 'El envío de notificaciones no está configurado.' };
      try { const token = await auth.currentUser.getIdToken(); const r = await fetch(self.MENSAJERO_URL, { method: 'POST', body: JSON.stringify({ token, id: ref.id }) }); return await r.json(); }
      catch (e) { return { ok: false, error: 'No se pudo contactar al servicio de notificaciones.' }; }
    },
    registrarCambio: c => db.collection('cambios').add({ porAdmin: yo.uid, porNombre: yo.nombre || '', ts: TS(), dia: diaDe(Date.now()), accion: String(c.accion).slice(0, 80), detalle: String(c.detalle || '').slice(0, 500), objetivo: c.objetivo || null, antes: c.antes == null ? null : JSON.stringify(c.antes).slice(0, 3000), despues: c.despues == null ? null : JSON.stringify(c.despues).slice(0, 3000) }).catch(() => { }),
    cambiosRango: (a, b, cb) => escuchar(db.collection('cambios').where('dia', '>=', a).where('dia', '<=', b), cb),
    restaurar: id => db.doc('marcas/' + id).update({ anulada: false, motivoAnulacion: 'Restaurada por el administrador principal', anuladaPor: yo.uid, anuladaEn: TS() }).catch(e => { throw new Error(err(e)); }),
    async crearAdmin(d) {
      const sec = fb.apps.find(a => a.name === 'secundaria') || fb.initializeApp(CFGF, 'secundaria'), sa = sec.auth();
      try { await sa.setPersistence(fb.auth.Auth.Persistence.NONE); } catch (e) { }
      const clave = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(36)).join('') + 'Aa1!'; // nadie la conoce: la persona crea la suya con el correo
      let uid; try { uid = (await sa.createUserWithEmailAndPassword(d.correo, clave)).user.uid; } catch (e) { throw new Error(/email-already-in-use/.test(e.code || '') ? 'Ese correo ya tiene una cuenta en la app.' : err(e)); }
      await sa.signOut().catch(() => { });
      try { await db.doc('usuarios/' + uid).set({ usuario: d.correo, nombre: d.nombre, rol: 'admin', activo: true, lugar: null, creado: TS() }); } catch (e) { throw new Error('La cuenta se creó, pero no se pudo guardar el perfil (' + err(e) + ').'); }
      auth.languageCode = 'es';
      await auth.sendPasswordResetEmail(d.correo).catch(e => { throw new Error('La cuenta quedó creada, pero no se pudo enviar el correo (' + err(e) + '). Pídele que use «Olvidé mi contraseña» en el ingreso.'); });
    },
    anular: (id, motivo) => db.doc('marcas/' + id).update({ anulada: true, motivoAnulacion: motivo, anuladaPor: yo.uid, anuladaEn: TS() }).catch(e => { throw new Error(err(e)); }),
    async cambiarClave(actual, nueva) {
      const u = auth.currentUser;
      if (String(nueva).length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres.');
      try { await u.reauthenticateWithCredential(fb.auth.EmailAuthProvider.credential(u.email, actual)); await u.updatePassword(nueva); } catch (e) { throw new Error(err(e)); }
    },
    estadoAvisos() {
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent), inst = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
      if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) return ios && !inst ? 'instalar' : 'no';
      return Notification.permission;
    },
    async activarAvisos(pedir) {
      const ok = await Promise.resolve(fb.messaging.isSupported()).catch(() => false);
      if (!ok) throw new Error('Este navegador no puede recibir notificaciones. Usa Chrome en Android o instala la app en tu iPhone.');
      const reg = await navigator.serviceWorker.register('firebase-messaging-sw.js');
      const p = pedir ? await Notification.requestPermission() : Notification.permission;
      if (p !== 'granted') throw new Error('No se dio permiso para notificaciones.');
      if (!msg) { msg = fb.messaging(); msg.onMessage(m => toast((m.notification && m.notification.title) || 'Nueva verificación de presencia')); }
      const t = await msg.getToken({ vapidKey: self.VAPID_KEY, serviceWorkerRegistration: reg });
      if (!t) throw new Error('No se pudo registrar este equipo para recibir avisos.');
      await db.doc('tokens/' + yo.uid).set({ lista: fb.firestore.FieldValue.arrayUnion(t), porDisp: { [idDispositivo()]: t }, actualizado: TS(), disp: idDispositivo() }, { merge: true }); // solo los dispositivos registrados reciben avisos
    }
  };
}

// ---------- capa de datos: vista previa (solo en este navegador) ----------
function apiDemo() {
  const K = 'asistencia_vista_previa_v1';
  let S = null; try { S = JSON.parse(localStorage.getItem(K)); } catch (e) { }
  if (!S || !S.usuarios) S = semilla();
  const subs = new Set(), auths = [];
  const save = () => { try { localStorage.setItem(K, JSON.stringify(S)); } catch (e) { } subs.forEach(f => f()); };
  const sub = fn => { subs.add(fn); setTimeout(fn); return () => subs.delete(fn); };
  let yo = null;
  if (S.usuarios.admin && S.usuarios.admin.principal === undefined) { S.usuarios.admin.principal = true; S.usuarios.sup = S.usuarios.sup || { usuario: 'supervisora', nombre: 'Supervisora (ejemplo)', rol: 'admin', activo: true, lugar: null }; S.cambios = S.cambios || []; }
  const emitir = () => auths.forEach(c => c(yo));
  const asegurarVerif = () => { // para probar: una verificación pendiente para el asesor que entra
    const hoy = diaDe(Date.now());
    S.prueba = S.prueba || {};
    if (yo && yo.rol === 'asesor' && S.prueba[yo.uid] !== hoy) {
      S.prueba[yo.uid] = hoy; const now = Date.now(); S.verifs = S.verifs.filter(v => !(v.uid === yo.uid && v.dia === hoy)); S.verifs.push({ id: rid(), uid: yo.uid, dia: hoy, programada: now - 60e3, visible: true, estado: 'enviada', enviada: now - 60e3, vence: now + 9 * 60e3, respondida: null }); save();
    }
  };
  return {
    demo: true,
    onAuth(cb) { auths.push(cb); let uid = null; try { uid = sessionStorage.getItem(K + 'u'); } catch (e) { } yo = uid && S.usuarios[uid] ? { uid, ...S.usuarios[uid] } : null; asegurarVerif(); setTimeout(() => cb(yo)); },
    async login(u, p) {
      const e = Object.entries(S.usuarios).find(([, x]) => x.usuario === String(u).trim().toLowerCase());
      if (!e || p !== (S.claves[e[0]] || 'demo')) throw new Error('Usuario o contraseña incorrectos.');
      if (!e[1].activo) throw new Error('Tu usuario no está activo. Habla con tu administrador.');
      yo = { uid: e[0], ...e[1] }; try { sessionStorage.setItem(K + 'u', e[0]); } catch (x) { } asegurarVerif(); emitir();
    },
    async logout() { yo = null; try { sessionStorage.removeItem(K + 'u'); } catch (e) { } emitir(); },
    async recuperar() { throw new Error('En la vista previa no se envían correos.'); },
    config: cb => sub(() => cb(normCfg(S.config))),
    async guardarConfig(c) { S.config = c; save(); },
    marcasDe: (uid, a, b, cb) => sub(() => cb(S.marcas.filter(m => m.uid === uid && m.dia >= a && m.dia <= b))),
    marcasRango: (a, b, cb) => sub(() => cb(S.marcas.filter(m => m.dia >= a && m.dia <= b))),
    verifsDe: (uid, dia, cb) => sub(() => cb(S.verifs.filter(v => v.uid === uid && v.dia === dia && v.visible))),
    verifsRango: (a, b, cb) => sub(() => cb(S.verifs.filter(v => v.dia >= a && v.dia <= b))),
    async marcar(d) { const now = Date.now(); S.marcas.push({ id: rid(), uid: yo.uid, ts: now, dia: diaDe(now), ...d }); save(); },
    async responder(id, p) { const v = S.verifs.find(x => x.id === id); if (!v || v.respondida || Date.now() > v.vence) throw new Error('El plazo de esta verificación ya venció.'); Object.assign(v, { respondida: Date.now(), estado: 'respondida' }, p); save(); },
    usuarios: cb => sub(() => cb(Object.entries(S.usuarios).map(([uid, x]) => ({ uid, ...x })))),
    async verificarAhora(uid, plazoMin) { const now = Date.now(); S.verifs.push({ id: rid(), uid, dia: diaDe(now), programada: now, visible: true, estado: 'enviada', enviada: now, vence: now + plazoMin * 6e4, respondida: null, origen: 'manual' }); save(); return { ok: true, demo: true }; },
    tokens: cb => sub(() => cb(S.tokens || {})),
    alertasRango: (a, b, cb) => sub(() => cb((S.alertas || []).filter(x => x.dia >= a && x.dia <= b))),
    async quitarDispositivo(uid, id) { delete (S.usuarios[uid].dispositivos || {})[id]; save(); },
    async crearUsuario(d) {
      if (Object.values(S.usuarios).some(x => x.usuario === d.usuario.toLowerCase())) throw new Error('Ese usuario ya existe.');
      if (d.clave.length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres.');
      const uid = rid(); S.usuarios[uid] = { usuario: d.usuario.toLowerCase(), nombre: d.nombre, rol: 'asesor', activo: true, lugar: d.lugar || null, horario: d.horario || null, horarioLibre: !!d.horarioLibre, dias: d.dias || null, prueba: !!d.prueba }; S.claves[uid] = d.clave; save();
    },
    async actualizarUsuario(uid, c) { Object.assign(S.usuarios[uid], c); save(); },
    async marcaManual(d) { S.marcas.push({ id: rid(), ...d, lat: null, lng: null, acc: null, gps: 'manual', manual: true, porAdmin: yo.uid }); save(); },
    async registrarCambio(c) { S.cambios = S.cambios || []; S.cambios.push({ id: rid(), porAdmin: yo.uid, porNombre: yo.nombre, ts: Date.now(), dia: diaDe(Date.now()), accion: c.accion, detalle: c.detalle || '', objetivo: c.objetivo || null, antes: c.antes == null ? null : JSON.stringify(c.antes), despues: c.despues == null ? null : JSON.stringify(c.despues) }); save(); },
    cambiosRango: (a, b, cb) => sub(() => cb((S.cambios || []).filter(x => x.dia >= a && x.dia <= b))),
    async restaurar(id) { const m = S.marcas.find(x => x.id === id); Object.assign(m, { anulada: false, motivoAnulacion: 'Restaurada por el administrador principal', anuladaPor: yo.uid, anuladaEn: Date.now() }); save(); },
    async crearAdmin(d) { if (Object.values(S.usuarios).some(x => x.usuario === d.correo)) throw new Error('Ese correo ya tiene una cuenta en la app.'); S.usuarios[rid()] = { usuario: d.correo, nombre: d.nombre, rol: 'admin', activo: true, lugar: null }; save(); },
    async anular(id, motivo) { const m = S.marcas.find(x => x.id === id); Object.assign(m, { anulada: true, motivoAnulacion: motivo, anuladaPor: yo.uid, anuladaEn: Date.now() }); save(); },
    async cambiarClave(a, n) { if (a !== (S.claves[yo.uid] || 'demo')) throw new Error('La contraseña actual no es correcta.'); S.claves[yo.uid] = n; save(); },
    estadoAvisos: () => 'demo',
    async activarAvisos() { throw new Error('En la vista previa no se envían notificaciones.'); }
  };
}

function semilla() {
  const nombres = ['Andrea Vélez', 'Carlos Ortiz', 'María José Calle', 'Diego Pesántez', 'Gabriela Ordóñez', 'Jorge Andrade', 'Paola Sarmiento', 'Luis Guamán', 'Daniela Cordero', 'Fernando Ochoa', 'Valeria Tapia', 'Santiago Crespo', 'Lucía Peña', 'Andrés Jara', 'Karina Molina'];
  const lugares = [{ nombre: 'Oficina matriz', lat: -2.8974, lng: -79.0045, radio: 150 }, { nombre: 'Punto norte', lat: -2.8790, lng: -78.9930, radio: 200 }, { nombre: 'Punto sur', lat: -2.9150, lng: -79.0220, radio: 200 }];
  const S = { usuarios: { admin: { usuario: 'admin', nombre: 'Administración', rol: 'admin', activo: true, lugar: null, principal: true }, sup: { usuario: 'supervisora', nombre: 'Supervisora (ejemplo)', rol: 'admin', activo: true, lugar: null } }, cambios: [], claves: {}, marcas: [], verifs: [], config: DEF, tokens: {} };
  nombres.forEach((n, i) => { const uid = 'a' + (i + 1); S.usuarios[uid] = { usuario: 'asesor' + (i + 1), nombre: n, rol: 'asesor', activo: true, lugar: lugares[i % 3] }; if (i % 4 !== 3) S.tokens[uid] = 1; if (i % 5 !== 4) S.usuarios[uid].dispositivos = { ['demo' + i]: { modelo: ['Android Samsung SM-A155M', 'iPhone', 'Android Xiaomi 23129RAA4G', 'Android motorola moto g54 5G'][i % 4], registrado: Date.now() - (i + 2) * 864e5 } }; if (i % 3 === 2 && S.usuarios[uid].dispositivos) S.usuarios[uid].dispositivos['demob' + i] = { modelo: 'iPad', registrado: Date.now() - 864e5 }; });
  S.alertas = [{ id: rid(), uid: 'a3', tipo: 'otro_dispositivo', ts: Date.now() - 47 * 6e4, dia: diaDe(Date.now()), disp: 'otro', modelo: 'Android Infinix X6525' }];
  let seed = 7; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  const now = Date.now(), hoy = diaDe(now); let dia = hoy, dias = [];
  while (dias.length < 8) { dia = sumarDias(dia, -1); if (laborable(dia, DEF)) dias.push(dia); }
  const obsTarde = ['Tráfico en la vía principal', 'Cita médica, presenté certificado', 'Reunión con cliente se extendió', 'Problema con el transporte'];
  const cerca = (l, f) => ({ lat: l.lat + (rnd() - .5) * 0.002 * f, lng: l.lng + (rnd() - .5) * 0.002 * f, acc: Math.round(8 + rnd() * 30), gps: 'ok' });
  for (const d of [...dias.reverse(), hoy]) {
    Object.entries(S.usuarios).forEach(([uid, u]) => {
      if (u.rol !== 'asesor') return;
      if (rnd() < 0.05) return; // faltó
      for (const t of TIPOS) {
        let ts = msDe(d, DEF.horario[t]) + Math.round((rnd() * 12 - 8) * 6e4), obs = '';
        if (rnd() < 0.08) { ts += Math.round((15 + rnd() * 30) * 6e4); obs = rnd() < 0.8 ? obsTarde[Math.floor(rnd() * 4)] : ''; }
        if (ts > now) break;
        if (fuera({ ts, dia: d, tipo: t }, DEF) && !obs && rnd() < 0.7) obs = 'Salí a visita con cliente';
        S.marcas.push({ id: rid() + uid + t, uid, tipo: t, ts, dia: d, obs, ...cerca(u.lugar, 1) });
      }
      const prog = msDe(d, rnd() < 0.5 ? '09:30' : '14:30') + Math.round(rnd() * 120) * 6e4;
      if (prog > now) { S.verifs.push({ id: rid() + uid, uid, dia: d, programada: prog, visible: false, estado: 'programada', respondida: null }); return; }
      const v = { id: rid() + uid, uid, dia: d, programada: prog, visible: true, estado: 'enviada', enviada: prog + 4 * 6e4, vence: prog + 14 * 6e4, respondida: null }, r = rnd();
      if (r < 0.78) Object.assign(v, { estado: 'respondida', respondida: v.enviada + Math.round(rnd() * 9) * 6e4 }, cerca(u.lugar, 1));
      else if (r < 0.9) Object.assign(v, { estado: 'respondida', respondida: v.enviada + Math.round(rnd() * 9) * 6e4 }, cerca(u.lugar, 6));
      else if (v.vence < now) v.estado = 'sin_respuesta';
      S.verifs.push(v);
    });
  }
  return S;
}

// ---------- estado y arranque ----------
let api, yo = null, cfg = normCfg(), quitar = [], reloj = null;
const limpiar = () => { quitar.forEach(f => { try { f(); } catch (e) { } }); quitar = []; clearInterval(reloj); $$('.banner-inst, .recorrido').forEach(x => x.remove()); };
const app = () => $('#app');

(async () => {
  try { api = DEMO ? apiDemo() : await apiFirebase(); }
  catch (e) { app().innerHTML = `<main class="login"><div class="tarjeta"><h1>Sin conexión</h1><p>${esc(e.message)}. Revisa tu internet y vuelve a abrir la app.</p></div></main>`; return; }
  api.onAuth((u, msg) => { limpiar(); yo = u; if (!u) return vistaLogin(msg); u.rol === 'admin' ? vistaAdmin() : vistaAsesor(); });
})();

function vistaLogin(msg) {
  app().innerHTML = `<main class="login">${logo()}<form class="tarjeta" id="fLogin">
    <h1>Registro de asistencia</h1><p class="mute">Asesores comerciales. Ingresa con el usuario y la contraseña que te entregó tu administrador.</p>
    <label>Usuario o correo<input name="u" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
    <label>Contraseña<input name="p" type="password" autocomplete="current-password" required></label>
    <button class="prim">Ingresar</button><button type="button" id="olvide" style="border:0;background:none;color:var(--mute);font-size:14px;text-decoration:underline">Olvidé mi contraseña (administrador)</button><p class="err" id="lErr">${esc(msg || '')}</p>
    ${DEMO ? '<p class="demo">Vista previa con datos de ejemplo. Entra como <b>admin</b> o como <b>asesor1</b> (hasta asesor15); la contraseña es <b>demo</b>.</p>' : ''}
  </form></main>`;
  $('#fLogin').addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target, b = $('button', f); b.disabled = true; $('#lErr').textContent = '';
    try { await api.login(f.u.value, f.p.value); } catch (x) { $('#lErr').textContent = x.message; b.disabled = false; }
  });
  $('#olvide').addEventListener('click', async () => {
    const u = $('#fLogin').u.value; if (!u) { $('#lErr').textContent = 'Escribe primero el correo del administrador.'; return; }
    try { await api.recuperar(u); toast('Te enviamos un correo para crear una nueva contraseña.'); } catch (x) { $('#lErr').textContent = x.message; }
  });
}

const barra = (rol, tabs) => `${DEMO ? '<div class="banda-demo">Vista previa: los datos son de ejemplo y se guardan solo en este navegador.</div>' : ''}
  <header class="barra"><div class="izq">${logo()}<div class="quien"><b>${esc(yo.nombre)}</b><span>${rol}</span></div></div>
  <nav class="tabs">${tabs.map(([k, t]) => `<button data-tab="${k}">${t}</button>`).join('')}<button id="cfgBtn" class="btn-cfg" aria-label="Configuración">${ico(I.engrane, 18)}<span>Configuración</span></button><button id="salir">Salir</button></nav></header>`;
const activarTabs = (fn) => {
  $$('[data-tab]').forEach(b => b.addEventListener('click', () => { $$('[data-tab]').forEach(x => x.removeAttribute('aria-current')); b.setAttribute('aria-current', 'page'); fn(b.dataset.tab); }));
  $('#salir').addEventListener('click', () => api.logout());
  $('#cfgBtn').addEventListener('click', abrirConfig);
};

// ---------- ventanas emergentes: configuración y tutorial ----------
let refrescarAsesor = null;
function modal(html) {
  const m = document.createElement('div'); m.className = 'modal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
  m.innerHTML = '<div class="caja">' + html + '</div>'; document.body.appendChild(m);
  m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-cerrar]')) cerrarModal(m); });
  return m;
}
const cerrarModal = m => { if (m && m.parentNode) { m.remove(); if (m.alCerrar) m.alCerrar(); } };
document.addEventListener('keydown', e => { if (e.key === 'Escape') { const m = $$('.modal').pop(); if (m) cerrarModal(m); } });
const estadosPermisos = async () => ({ instalada: instalada(), ubic: await permisoUbicacion(), avisos: api.estadoAvisos() });
const filaEstado = (ok, txt, d) => `<div class="estado-fila ${ok ? 'ok' : 'pend'}">${ico(ok ? I.check : d, 20)}<span>${txt}</span></div>`;
const filasEstado = e => filaEstado(e.instalada, e.instalada ? 'App instalada en la pantalla de inicio' : 'App sin instalar en la pantalla de inicio', I.cel)
  + filaEstado(e.ubic === 'granted', e.ubic === 'granted' ? 'Ubicación permitida' : e.ubic === 'denied' ? 'Ubicación bloqueada en el navegador' : 'Ubicación sin permiso todavía', I.pin)
  + filaEstado(e.avisos === 'granted' || e.avisos === 'demo', e.avisos === 'granted' ? 'Notificaciones activas' : e.avisos === 'demo' ? 'Notificaciones (no aplican en la vista previa)' : e.avisos === 'denied' ? 'Notificaciones bloqueadas en el navegador' : 'Notificaciones sin activar', I.campana);

async function abrirConfig() {
  const asesor = yo && yo.rol === 'asesor';
  const m = modal(`<div class="cab-modal">${ico(I.engrane, 26)}<h2>Configuración</h2></div>
    <fieldset><legend>Apariencia</legend>${[['claro', 'Claro (fondo blanco)'], ['oscuro', 'Oscuro'], ['auto', 'Automático, como mi dispositivo']].map(([v, t]) => `<label class="opc"><input type="radio" name="tema" value="${v}" ${tema === v ? 'checked' : ''}>${t}</label>`).join('')}</fieldset>
    ${instalada() ? '' : '<button id="cfgInst">' + ico(I.cel, 18) + ' Instalar la app en este dispositivo</button>'}
    ${asesor ? '<fieldset><legend>Este dispositivo</legend><div id="cfgEstado" class="small mute">Revisando…</div></fieldset><button id="verTut">Ver el tutorial y activar permisos</button>' : ''}
    <div class="pie-modal"><span></span><button class="prim" data-cerrar>Listo</button></div>`);
  if ($('#cfgInst', m)) $('#cfgInst', m).addEventListener('click', () => { cerrarModal(m); instalarApp(); });
  $$('input[name=tema]', m).forEach(i => i.addEventListener('change', () => { tema = i.value; try { localStorage.setItem(TEMA_K, tema); } catch (e) { } aplicarTema(tema); }));
  if (asesor) {
    $('#verTut', m).addEventListener('click', () => { cerrarModal(m); tutorial(0); });
    const box = $('#cfgEstado', m); const e = await estadosPermisos(); if (box) box.innerHTML = filasEstado(e);
  }
}

const TUT_K = () => 'asistencia_tutorial_' + (yo ? yo.uid : '');
const PASOS_IOS = '<ol class="tut-lista"><li>Toca el botón <b>Compartir</b> de Safari (el cuadrado con la flecha hacia arriba).</li><li>Elige <b>«Agregar a pantalla de inicio»</b> y luego <b>Agregar</b>.</li><li>Cierra Safari y abre la app desde el <b>ícono nuevo</b>.</li></ol>';
const PASOS_MENU = '<ol class="tut-lista"><li>Abre el menú <b>⋮</b> del navegador, arriba a la derecha.</li><li>Elige <b>«Instalar app»</b> o <b>«Agregar a la pantalla principal»</b>.</li><li>Confirma con <b>Instalar</b>.</li></ol>';

// Abre la confirmación de instalación del propio navegador; si no la ofrece, muestra los pasos.
async function instalarApp() {
  if (instalarEvt) {
    const ev = instalarEvt; instalarEvt = null;
    try { ev.prompt(); const r = await ev.userChoice; $$('.banner-inst').forEach(b => b.remove()); if (r.outcome !== 'accepted') toast('No se instaló. Puedes hacerlo cuando quieras desde Configuración.', true); return r.outcome === 'accepted'; } catch (e) { }
  }
  modal(`<div class="cab-modal">${ico(I.cel, 26)}<h2>Instalar la app</h2></div>${instalada() ? '<p>Ya estás usando la app instalada.</p>' : esIOS ? '<p>En iPhone se instala desde Safari:</p>' + PASOS_IOS : PASOS_MENU}<div class="pie-modal"><span></span><button class="prim" data-cerrar>Entendido</button></div>`);
  return false;
}

// Ventana de instalación que aparece sola, como en otras aplicaciones web.
const INST_K = 'asistencia_instalar_no';
function bannerInstalar() {
  if (!yo || instalada() || $('.banner-inst') || $('.recorrido') || $('.modal')) return;
  if (!instalarEvt && !esIOS) return;
  let no = 0; try { no = +localStorage.getItem(INST_K) || 0; } catch (e) { }
  if (Date.now() - no < 2 * 864e5) return;
  const b = document.createElement('div'); b.className = 'banner-inst'; b.setAttribute('role', 'dialog'); b.setAttribute('aria-label', 'Instalar la aplicación');
  b.innerHTML = `<img src="icono.svg" alt="" width="48" height="48"><div><b>Instala Asistencia de asesores</b><span>${esIOS ? 'Agrégala a tu pantalla de inicio para abrirla con un toque y recibir las verificaciones.' : 'Ábrela con un toque desde tu pantalla de inicio y recibe bien las verificaciones.'}</span></div><div class="acc"><button data-no>Ahora no</button><button class="prim" data-si>${esIOS ? 'Ver cómo' : 'Instalar'}</button></div>`;
  document.body.appendChild(b);
  $('[data-no]', b).addEventListener('click', () => { try { localStorage.setItem(INST_K, String(Date.now())); } catch (e) { } b.remove(); });
  $('[data-si]', b).addEventListener('click', () => { b.remove(); instalarApp(); });
}

// Recorrido guiado sobre la pantalla real del asesor; al final deja listos los permisos.
function tutorial(inicio) {
  if ($('.recorrido')) return;
  $$('.modal').forEach(x => x.remove()); $$('.banner-inst').forEach(x => x.remove());
  const tm = $('[data-tab=marcar]'); if (tm && tm.getAttribute('aria-current') !== 'page') tm.click();
  const h = cfg.horario;
  const pasos = [
    { id: 'hola', ic: I.reloj, t: 'Te mostramos la app', x: '<p>En un minuto recorremos tu pantalla: dónde ves la hora, cómo marcas y dónde aparecen las verificaciones. Al final dejamos tu celular listo.</p><p>Tu cuenta queda registrada en este dispositivo. Puedes usarla en hasta 2 (por ejemplo, tu celular y una tablet); en un tercero no podrá entrar.</p>' },
    { id: 'reloj', sel: '.reloj', t: 'La hora oficial', x: '<p>Con esta hora se registran tus marcas. La pone el servidor, no tu celular.</p>' },
    { id: 'linea', sel: '.linea', t: yo.horarioLibre ? 'Tus registros del día' : 'Tus cuatro marcas del día', x: yo.horarioLibre ? '<p>Tienes horario libre: no hay horas fijas. Aquí aparece cada marcación que registres, con su hora.</p>' : `<p>Entrada <b>${esc(h.entrada)}</b>, salida a almuerzo <b>${esc(h.almuerzo)}</b>, regreso <b>${esc(h.regreso)}</b> y salida <b>${esc(h.salida)}</b>. Cuando marcas, aquí aparece la hora registrada.</p>` },
    { id: 'boton', sel: '#bMarca', alt: '.cerrado', t: yo.horarioLibre ? 'Registra cada visita' : 'Marca con un toque', x: yo.horarioLibre ? '<p>En cada visita escribe el colegio o lugar y toca «Registrar marcación». Se guardan la hora y tu ubicación.</p>' : `<p>El botón muestra siempre la marca que te toca. Si marcas fuera de horario te pedirá el motivo.</p><p>Llegar antes de las ${esc(h.entrada)} o salir después de las ${esc(h.salida)} <b>no necesita justificación</b>.</p>` },
    { id: 'verif', sel: '#verifBox .verif', alt: '.reloj', t: 'Verificación de presencia', x: `<p>Una vez al día, a una hora al azar, o cuando el administrador lo pida, te llega un aviso y la verificación aparece aquí con una cuenta regresiva.</p><p>Tienes <b>${esc(cfg.plazoMin)} minutos</b> para tocar «Estoy aquí».</p>` },
    { id: 'historial', sel: '[data-tab=historial]', t: 'Mi historial', x: '<p>Aquí revisas tus marcas de días anteriores, con sus horas y observaciones.</p>' },
    { id: 'config', sel: '#cfgBtn', t: 'Configuración', x: '<p>Cambia entre fondo blanco u oscuro, revisa los permisos de tu celular y repite este recorrido cuando quieras.</p>' },
    { id: 'instalar' }, { id: 'ubicacion' }, { id: 'avisos' }, { id: 'listo' }];
  let i = typeof inicio === 'string' ? Math.max(0, pasos.findIndex(p => p.id === inicio)) : (inicio || 0);
  const r = document.createElement('div'); r.className = 'recorrido';
  r.innerHTML = '<div class="foco"></div><div class="globo" role="dialog" aria-modal="true" aria-label="Recorrido por la app"></div>';
  document.body.appendChild(r);
  const foco = $('.foco', r), globo = $('.globo', r);
  let objetivo = null;
  const ubicar = () => {
    const w = Math.min(360, innerWidth - 24); globo.style.width = w + 'px';
    if (!objetivo || !objetivo.isConnected) { r.classList.add('centro'); globo.style.left = (innerWidth - w) / 2 + 'px'; globo.style.top = Math.max(12, (innerHeight - globo.offsetHeight) / 2) + 'px'; return; }
    r.classList.remove('centro');
    const b = objetivo.getBoundingClientRect(), m = 6, gh = globo.offsetHeight;
    Object.assign(foco.style, { left: b.left - m + 'px', top: b.top - m + 'px', width: b.width + 2 * m + 'px', height: b.height + 2 * m + 'px' });
    let top = b.bottom + 14;
    if (top + gh > innerHeight - 12) top = b.top - gh - 14;
    if (top < 12) top = Math.max(12, innerHeight - gh - 12);
    globo.style.top = top + 'px';
    globo.style.left = Math.min(Math.max(12, b.left + b.width / 2 - w / 2), innerWidth - w - 12) + 'px';
  };
  const tecla = e => { if (e.key === 'Escape') cerrar(); };
  const cerrar = () => {
    r.remove(); removeEventListener('resize', ubicar); removeEventListener('scroll', ubicar, true); document.removeEventListener('keydown', tecla);
    try { localStorage.setItem(TUT_K(), '1'); } catch (e) { }
    if (refrescarAsesor) refrescarAsesor();
    setTimeout(bannerInstalar, 1500);
  };
  addEventListener('resize', ubicar); addEventListener('scroll', ubicar, true); document.addEventListener('keydown', tecla);
  const msg = (ok, t) => `<p class="${ok ? 'ok-linea' : 'mal-linea'}">${t}</p>`;
  const pintar = async () => {
    const p = pasos[i];
    objetivo = p.sel ? ($(p.sel) || (p.alt && $(p.alt)) || null) : null;
    if (objetivo) objetivo.scrollIntoView({ block: 'center', inline: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    let titulo = p.t || '', cuerpo = p.x || '', icono = p.ic || null;
    if (p.id === 'instalar') {
      icono = I.cel; titulo = 'Agrega la app a tu pantalla de inicio';
      if (instalada()) cuerpo = msg(true, 'Listo: estás usando la app instalada.');
      else if (instalarEvt) cuerpo = '<p>Así la abres con un toque, como cualquier otra app, y recibes bien los avisos.</p><button class="prim grande" id="tInstalar">Instalar la app</button><p id="tInstMsg"></p>';
      else if (esIOS) cuerpo = '<p>En iPhone este paso es <b>obligatorio</b> para recibir las verificaciones.</p>' + PASOS_IOS;
      else cuerpo = '<p>Así la abres con un toque y recibes bien los avisos.</p>' + PASOS_MENU;
    } else if (p.id === 'ubicacion') {
      icono = I.pin; titulo = 'Permite tu ubicación';
      const st = await permisoUbicacion();
      cuerpo = '<p>La app guarda tu ubicación únicamente al marcar y al responder una verificación, nunca de forma continua.</p>' + (st === 'granted' ? msg(true, 'Ubicación permitida.') : st === 'denied' ? msg(false, 'La ubicación está bloqueada. Actívala en los ajustes del navegador para este sitio: candado junto a la dirección → Permisos → Ubicación → Permitir.') : '<button class="prim grande" id="tUbic">Permitir ubicación</button>');
    } else if (p.id === 'avisos') {
      icono = I.campana; titulo = 'Activa las notificaciones';
      const st = api.estadoAvisos();
      cuerpo = '<p>Por aquí te llegarán las verificaciones de presencia. Si no las activas, no te enterarás y quedarán «Sin respuesta».</p>' + (st === 'granted' ? msg(true, 'Notificaciones activas.') : st === 'demo' ? '<p class="small mute">En la vista previa no se envían notificaciones.</p>' : st === 'instalar' ? msg(false, 'En iPhone primero agrega la app a la pantalla de inicio (paso anterior) y ábrela desde el ícono nuevo. Al entrar, la app te mostrará el botón para activarlas.') : st === 'denied' ? msg(false, 'Las notificaciones están bloqueadas. Actívalas en los ajustes del navegador para este sitio: candado junto a la dirección → Permisos → Notificaciones → Permitir.') : st === 'no' ? msg(false, 'Este navegador no puede recibir avisos. Abre la app en Google Chrome (Android) o instálala desde Safari (iPhone).') : '<button class="prim grande" id="tAvisos">Activar notificaciones</button>');
    } else if (p.id === 'listo') {
      icono = I.check; titulo = '¡Todo listo!';
      cuerpo = filasEstado(await estadosPermisos()) + '<p class="small mute">Puedes repetir este recorrido cuando quieras desde <b>Configuración</b>.</p>';
    }
    if (pasos[i] !== p) return;
    globo.innerHTML = `<button class="cerrar-x" id="tX" aria-label="Salir del recorrido">×</button>${icono ? `<div class="tut-ico">${ico(icono, 26)}</div>` : ''}<p class="small mute">Paso ${i + 1} de ${pasos.length}</p><h2>${titulo}</h2>${cuerpo}
      <div class="puntos">${pasos.map((_, k) => `<span class="${k === i ? 'on' : ''}"></span>`).join('')}</div>
      <div class="pie-modal">${i > 0 ? '<button id="tAtras">Atrás</button>' : '<button id="tOmitir">Omitir</button>'}<button class="prim" id="tSig">${i === pasos.length - 1 ? 'Empezar' : 'Siguiente'}</button></div>`;
    ubicar(); setTimeout(ubicar, 350); setTimeout(ubicar, 750);
    $('#tSig', globo).focus({ preventScroll: true });
    $('#tSig', globo).addEventListener('click', () => { if (i === pasos.length - 1) cerrar(); else { i++; pintar(); } });
    $('#tX', globo).addEventListener('click', cerrar);
    if ($('#tOmitir', globo)) $('#tOmitir', globo).addEventListener('click', cerrar);
    if ($('#tAtras', globo)) $('#tAtras', globo).addEventListener('click', () => { i--; pintar(); });
    if ($('#tInstalar', globo)) $('#tInstalar', globo).addEventListener('click', async () => { const ok = await instalarApp(); if (ok) { i++; } pintar(); });
    if ($('#tUbic', globo)) $('#tUbic', globo).addEventListener('click', async e => { e.target.disabled = true; e.target.textContent = 'Esperando tu permiso…'; const q = await ubicacion(); if (q.gps === 'ok') { toast('Ubicación permitida.'); i++; } else toast(q.gps === 'denegado' ? 'Bloqueaste la ubicación; actívala en los ajustes del navegador.' : 'No se pudo obtener la ubicación. Revisa que el GPS esté encendido.', true); pintar(); });
    if ($('#tAvisos', globo)) $('#tAvisos', globo).addEventListener('click', async e => { e.target.disabled = true; e.target.textContent = 'Esperando tu permiso…'; try { await api.activarAvisos(true); toast('Notificaciones activadas.'); i++; } catch (x) { toast(x.message, true); } pintar(); });
  };
  pintar();
}

// ---------- ASESOR ----------
function vistaAsesor() {
  document.body.className = 'asesor';
  app().innerHTML = barra('Asesor', [['marcar', 'Marcar'], ['historial', 'Mi historial'], ['clave', 'Contraseña']]) + '<div class="cuerpo"><div id="verifBox"></div><div id="vista"></div></div>' + PIE;
  let hoy = diaDe(Date.now()), marcas = [], verifs = [], subVista = null, enviando = false, tab = 'marcar', lejos = null;
  // ¿La ubicación está fuera del radio del lugar asignado (o no se pudo obtener)? Si es así, se pide una observación.
  const fueraDeZona = p => { const l = yo.lugar; if (!l || l.lat == null) return null; if (p.gps !== 'ok') return { sinGps: true }; const dist = distancia(p.lat, p.lng, l.lat, l.lng); return dist > (l.radio || 150) ? { dist } : null; };
  const txtLejos = z => z.sinGps ? 'No pudimos obtener tu ubicación. Activa el GPS o escribe el motivo.' : `Estás a ${metros(z.dist)} de ${yo.lugar.nombre || 'tu lugar asignado'} (radio permitido: ${yo.lugar.radio || 150} m). Escribe el motivo.`;
  quitar.push(api.config(c => { cfg = { ...c, ...(yo.dias && yo.dias.length ? { dias: yo.dias } : {}), horario: { ...c.horario, ...(yo.horario || {}) } }; pintarMarcar(); }));
  quitar.push(api.marcasDe(yo.uid, hoy, hoy, l => { marcas = l; pintarMarcar(); }));
  quitar.push(api.verifsDe(yo.uid, hoy, l => { verifs = l; pintarVerif(); }));
  if (api.estadoAvisos() === 'granted') api.activarAvisos(false).catch(() => { });
  refrescarAsesor = () => { if (tab === 'marcar') pintarMarcar(); };
  if (!DEMO && 'serviceWorker' in navigator) navigator.serviceWorker.register('firebase-messaging-sw.js').catch(() => { });
  setTimeout(() => { let visto = null; try { visto = localStorage.getItem(TUT_K()); } catch (e) { } if ($('.modal') || $('.recorrido')) return; if (!visto) tutorial(0); else if (instalada() && api.estadoAvisos() === 'default') tutorial('avisos'); else bannerInstalar(); }, 900);
  activarTabs(t => { tab = t; if (subVista) { subVista(); subVista = null; } t === 'marcar' ? pintarMarcar(true) : t === 'historial' ? pintarHistorial() : pintarClave(); });
  $('[data-tab=marcar]').setAttribute('aria-current', 'page');

  reloj = setInterval(() => {
    if (diaDe(Date.now()) !== hoy) { limpiar(); vistaAsesor(); return; }
    const p = ecP(Date.now()), h = $('#hora'); if (h) { h.innerHTML = pad(p.h) + ':' + pad(p.mi) + '<small>' + pad(p.s) + '</small>'; }
    revisarObs(); pintarCuenta();
  }, 1000);

  function pintarVerif() {
    const now = Date.now(), box = $('#verifBox'); if (!box) return;
    const pend = verifs.filter(v => !v.respondida && v.vence && now <= v.vence);
    const hecha = verifs.filter(v => v.respondida).sort((a, b) => b.respondida - a.respondida)[0];
    box.innerHTML = pend.map(v => `<section class="verif" data-v="${esc(v.id)}"><h3>Verificación de presencia</h3>
      <div>Confirma que estás en tu lugar de trabajo. Tienes hasta las <b>${hora(v.vence)}</b>.</div>
      <div><div class="small">Tiempo restante</div><div class="cuenta" data-vence="${v.vence}"></div></div><button data-resp="${esc(v.id)}">Estoy aquí</button></section>`).join('')
      + (!pend.length && hecha ? `<div class="okverif">Verificación de hoy confirmada a las ${hora(hecha.respondida)}.</div>` : '');
    $$('[data-resp]', box).forEach(b => b.addEventListener('click', async () => {
      b.disabled = true; b.textContent = 'Obteniendo tu ubicación…';
      const p = await ubicacion(), z = fueraDeZona(p);
      if (z) {
        const obs = await new Promise(ok => {
          const m = modal(`<div class="cab-modal">${ico(I.pin, 26)}<h2>Estás fuera de tu zona</h2></div><p>${esc(txtLejos(z))}</p><label>Motivo (obligatorio)<textarea id="vObs" maxlength="300" placeholder="Ej.: visita a un cliente en otra dirección"></textarea></label><div class="pie-modal"><span></span><button class="prim" id="vEnv">Enviar verificación</button></div>`);
          m.alCerrar = () => { if (!m.dataset.listo) ok(null); };
          $('#vObs', m).focus();
          $('#vEnv', m).addEventListener('click', () => { const t = $('#vObs', m).value.trim(); if (t.length < 5) { toast('Escribe el motivo.', true); return; } m.dataset.listo = '1'; ok(t); cerrarModal(m); });
        });
        if (!obs) { b.disabled = false; b.textContent = 'Estoy aquí'; return; }
        p.obs = obs;
      }
      try { await api.responder(b.dataset.resp, p); toast(p.gps === 'ok' ? 'Verificación confirmada.' : 'Verificación confirmada, pero sin ubicación. Activa el GPS la próxima vez.', p.gps !== 'ok'); }
      catch (e) { toast(e.message, true); b.disabled = false; b.textContent = 'Estoy aquí'; }
    }));
    pintarCuenta();
  }
  function pintarCuenta() {
    let vencio = false;
    $$('.cuenta[data-vence]').forEach(c => { const r = +c.dataset.vence - Date.now(); if (r <= 0) vencio = true; else c.textContent = pad(Math.floor(r / 6e4)) + ':' + pad(Math.floor(r / 1e3) % 60); });
    if (vencio) pintarVerif();
  }

  function pintarMarcar(forzar) {
    if (tab !== 'marcar') return;
    const v = $('#vista'); if (!v) return;
    const conserva = $('#obs') ? $('#obs').value : '';
    const lab = laborable(hoy, cfg), sig = siguiente(marcas), val = validas(marcas);
    const est = api.estadoAvisos();
    const aviso = est === 'granted' ? '' : est === 'demo' ? '<div class="aviso"><b>Notificaciones</b>En la app real, aquí activas los avisos para recibir las verificaciones de presencia.</div>'
      : est === 'instalar' ? '<div class="aviso"><b>Instala la app para recibir las verificaciones</b><ol><li>Toca el botón Compartir de Safari.</li><li>Elige «Agregar a pantalla de inicio».</li><li>Abre la app desde el ícono nuevo y vuelve a esta pantalla para activar los avisos.</li></ol></div>'
      : est === 'denied' ? '<div class="aviso"><b>Las notificaciones están bloqueadas</b>Actívalas en los ajustes del navegador para este sitio; sin ellas no te llegarán las verificaciones de presencia.</div>'
      : est === 'no' ? '<div class="aviso"><b>Este navegador no recibe avisos</b>Abre la app en Google Chrome (Android) o instálala en tu iPhone desde Safari.</div>'
      : '<div class="aviso"><b>Activa las notificaciones</b>Las necesitas para recibir las verificaciones de presencia durante el día.<button class="prim" id="activar">Activar notificaciones</button></div>';
    if (yo.horarioLibre) return pintarLibre(aviso, conserva, lab);
    v.innerHTML = `<section class="reloj"><div class="hora num" id="hora"></div><div class="fecha">${(() => { const p = ecP(Date.now()); return DIAS[p.wd] + ' ' + p.d + ' de ' + MESES[p.m - 1]; })()}${lab ? '' : ' · día no laborable'}</div></section>
      <ol class="linea">${TIPOS.map(t => { const m = val.find(x => x.tipo === t); const d = m ? desvio(m, cfg) : 0;
        return `<li class="${m ? 'hecha' : ''}${t === sig ? ' sig' : ''}"><span class="prog">${esc(cfg.horario[t])}</span><span><b>${NOMBRE[t]}</b>${m ? `<span class="obs">${fuera(m, cfg) ? `<span class="tag a">${txtDesvio(d)}</span>` : fueraHorario(m, cfg) ? `<span class="tag">${txtDesvio(d)}</span>` : ''}${m.manual ? '<span class="tag">registrada por el administrador</span>' : ''}${m.gps !== 'ok' && !m.manual ? '<span class="tag w">sin GPS</span>' : ''}${esc(m.obs || '')}</span>` : ''}</span><span class="real">${m ? hora(m.ts) : ''}</span></li>`; }).join('')}</ol>
      ${yo.dispPendiente ? '<div class="aviso"><b>Instala la app para marcar</b>En iPhone, tu cuenta se registra en la app instalada. Toca Compartir → «Agregar a pantalla de inicio» y abre la app desde el ícono nuevo.</div>' : sig ? `<form class="accion" id="fMarca"><button class="prim grande" id="bMarca">Marcar ${NOMBRE[sig].toLowerCase()}</button>
        <div id="obsBox" hidden><div class="alerta" id="obsTxt"></div><label><span id="obsLbl">Observación (obligatoria)</span><textarea id="obs" maxlength="300" placeholder="Explica el motivo"></textarea></label></div></form>`
        : '<div class="cerrado">Jornada completa. Ya registraste tus cuatro marcas de hoy.</div>'}
      ${aviso}<p class="nota">La app registra tu ubicación solo cuando marcas y cuando respondes una verificación de presencia. La hora la pone el servidor.</p>`;
    if ($('#obs')) $('#obs').value = conserva;
    const p = ecP(Date.now()); $('#hora').innerHTML = pad(p.h) + ':' + pad(p.mi) + '<small>' + pad(p.s) + '</small>';
    revisarObs();
    $('#activar') && $('#activar').addEventListener('click', async e => { e.target.disabled = true; try { await api.activarAvisos(true); toast('Notificaciones activadas.'); } catch (x) { toast(x.message, true); } pintarMarcar(); });
    $('#fMarca') && $('#fMarca').addEventListener('submit', async e => {
      e.preventDefault(); if (enviando) return;
      const t = siguiente(marcas), req = necesitaObs(t), obs = $('#obs').value.trim();
      if (req && obs.length < 5) { toast('Escribe una observación: estás marcando fuera del horario.', true); $('#obs').focus(); return; }
      if (lejos && lejos.tipo === t && obs.length < 5) { toast('Escribe una observación: estás lejos de tu lugar asignado.', true); $('#obs').focus(); return; }
      enviando = true; const b = $('#bMarca'); b.disabled = true; b.textContent = 'Obteniendo tu ubicación…'; $('#obs').value = '';
      const pos = await ubicacion();
      const z = fueraDeZona(pos);
      if (z && obs.length < 5) { lejos = { tipo: t, ...z }; enviando = false; pintarMarcar(); toast(txtLejos(z), true); const o = $('#obs'); if (o) o.focus(); return; }
      try { await api.marcar({ tipo: t, obs, ...pos }); lejos = null; toast(NOMBRE[t] + ' registrada' + (pos.gps === 'ok' ? '.' : ', sin ubicación. Activa el GPS.'), pos.gps !== 'ok'); }
      catch (x) { toast(x.message, true); enviando = false; pintarMarcar(); const o = $('#obs'); if (o) o.value = obs; return; }
      enviando = false; pintarMarcar();
    });
  }
  // Horario libre: sin horas fijas; el asesor registra una marcación en cada visita (por ejemplo, a colegios).
  function pintarLibre(aviso, conserva, lab) {
    const v = $('#vista'), regs = validas(marcas);
    v.innerHTML = `<section class="reloj"><div class="hora num" id="hora"></div><div class="fecha">${(() => { const p = ecP(Date.now()); return DIAS[p.wd] + ' ' + p.d + ' de ' + MESES[p.m - 1]; })()}${lab ? ' · horario libre' : ' · no es tu día de trabajo'}</div></section>
      <ol class="linea">${regs.length ? regs.map(m => `<li class="hecha"><span class="prog">${hora(m.ts)}</span><span><b>${NOMBRE[m.tipo] || 'Registro'}</b><span class="obs">${m.manual ? '<span class="tag">registrada por el administrador</span>' : ''}${m.gps !== 'ok' && !m.manual ? '<span class="tag w">sin GPS</span>' : ''}${m.obs ? esc(m.obs) : ''}</span></span></li>`).join('') : '<li><span class="prog">—</span><span><b>Sin registros hoy</b><span class="obs">Registra una marcación en cada visita.</span></span></li>'}</ol>
      ${yo.dispPendiente ? '<div class="aviso"><b>Instala la app para marcar</b>En iPhone, tu cuenta se registra en la app instalada. Toca Compartir → «Agregar a pantalla de inicio» y abre la app desde el ícono nuevo.</div>' : `<form class="accion" id="fReg"><p class="small mute" style="margin:0">No tienes horas fijas: registra una marcación en cada visita. Se guardan la hora y tu ubicación.</p>
        <label>${lab ? 'Colegio o lugar de la visita' : 'Motivo (hoy no es tu día de trabajo)'}<textarea id="obs" maxlength="300" placeholder="Ej.: Unidad Educativa…"></textarea></label><button class="prim grande" id="bMarca">Registrar marcación</button></form>`}
      ${aviso}<p class="nota">La app registra tu ubicación solo cuando marcas y cuando respondes una verificación de presencia. La hora la pone el servidor.</p>`;
    if ($('#obs')) $('#obs').value = conserva;
    const p = ecP(Date.now()); $('#hora').innerHTML = pad(p.h) + ':' + pad(p.mi) + '<small>' + pad(p.s) + '</small>';
    $('#activar') && $('#activar').addEventListener('click', async e => { e.target.disabled = true; try { await api.activarAvisos(true); toast('Notificaciones activadas.'); } catch (x) { toast(x.message, true); } pintarMarcar(); });
    $('#fReg') && $('#fReg').addEventListener('submit', async e => {
      e.preventDefault(); if (enviando) return; const obs = $('#obs').value.trim();
      if (!lab && obs.length < 5) { toast('Hoy no es tu día de trabajo: escribe el motivo.', true); $('#obs').focus(); return; }
      enviando = true; const b = $('#bMarca'); b.disabled = true; b.textContent = 'Obteniendo tu ubicación…';
      const pos = await ubicacion();
      try { await api.marcar({ tipo: 'registro', obs, ...pos }); $('#obs').value = ''; toast('Marcación registrada' + (pos.gps === 'ok' ? '.' : ', sin ubicación. Activa el GPS.'), pos.gps !== 'ok'); }
      catch (x) { toast(x.message, true); }
      enviando = false; pintarMarcar();
    });
  }
  function necesitaObs(t) {
    if (!t) return false; if (!laborable(hoy, cfg)) return true;
    return fuera({ tipo: t, dia: hoy, ts: Date.now() }, cfg);
  }
  function opcionalObs(t) { return !!t && laborable(hoy, cfg) && !necesitaObs(t) && fueraHorario({ tipo: t, dia: hoy, ts: Date.now() }, cfg); }
  function revisarObs() {
    const box = $('#obsBox'); if (!box) return; const t = siguiente(marcas), lj = lejos && lejos.tipo === t ? lejos : null, req = necesitaObs(t) || !!lj, opc = !req && opcionalObs(t);
    box.hidden = !req && !opc; $('#obs').required = req;
    $('#obsLbl').textContent = req ? 'Observación (obligatoria)' : 'Observación (opcional)';
    $('#obsTxt').className = req ? 'alerta' : 'aviso-suave';
    if (opc) { const d = Math.round((Date.now() - msDe(hoy, cfg.horario[t])) / 6e4); $('#obsTxt').textContent = `Estás marcando tu ${NOMBRE[t].toLowerCase()} ${durTxt(d)} ${d < 0 ? 'antes' : 'después'} de las ${cfg.horario[t]}. No necesitas justificarlo; si quieres, deja una nota.`; }
    if (lj && !necesitaObs(t)) { $('#obsTxt').textContent = txtLejos(lj); return; }
    if (req) $('#obsTxt').textContent = !laborable(hoy, cfg) ? 'Hoy no es un día laborable. Indica el motivo de la marca.' : (d => `Tu hora de ${NOMBRE[t].toLowerCase()} es ${cfg.horario[t]} y estás marcando ${durTxt(d)} ${d < 0 ? 'antes' : 'después'}. Indica el motivo.`)(Math.round((Date.now() - msDe(hoy, cfg.horario[t])) / 6e4));
  }

  function pintarHistorial() {
    const v = $('#vista'), b = hoy, a = sumarDias(hoy, -13);
    v.innerHTML = `<h2>Mi historial</h2><div class="filtros"><label>Desde<input type="date" id="hDe" value="${isoDe(a)}"></label><label>Hasta<input type="date" id="hA" value="${isoDe(b)}"></label></div><div id="hLista"><p class="vacio">Cargando…</p></div>`;
    const cargar = () => {
      if (subVista) subVista(); const de = diaIso($('#hDe').value), aa = diaIso($('#hA').value); if (!de || !aa) return;
      subVista = api.marcasDe(yo.uid, de, aa, l => {
        const g = {}; validas(l).forEach(m => (g[m.dia] = g[m.dia] || []).push(m));
        const ds = Object.keys(g).map(Number).sort((x, y) => y - x);
        $('#hLista').innerHTML = ds.length ? ds.map(d => `<div class="dia"><h3>${DIAS[wdDe(d)]} ${fechaCorta(d)}</h3>${g[d].map(m => `<div class="fila"><span>${NOMBRE[m.tipo]}${m.obs ? `<span class="obs mute small" style="display:block">${esc(m.obs)}</span>` : ''}</span><span class="n">${fuera(m, cfg) ? `<span class="tag a">${txtDesvio(desvio(m, cfg))}</span>` : fueraHorario(m, cfg) ? `<span class="tag">${txtDesvio(desvio(m, cfg))}</span>` : ''}<b>${hora(m.ts)}</b></span></div>`).join('')}</div>`).join('') : '<p class="vacio">No hay marcas en estas fechas.</p>';
      });
    };
    $('#hDe').addEventListener('change', cargar); $('#hA').addEventListener('change', cargar); cargar();
  }
  function pintarClave() {
    $('#vista').innerHTML = `<h2>Cambiar contraseña</h2><form class="form" id="fClave" style="margin-top:16px">
      <label>Contraseña actual<input type="password" name="a" autocomplete="current-password" required></label>
      <label>Nueva contraseña (mínimo 8)<input type="password" name="n" minlength="8" autocomplete="new-password" required></label>
      <label>Repite la nueva contraseña<input type="password" name="r" minlength="8" autocomplete="new-password" required></label>
      <button class="prim">Guardar</button><p class="err" id="cErr"></p></form>`;
    $('#fClave').addEventListener('submit', async e => {
      e.preventDefault(); const f = e.target; $('#cErr').textContent = '';
      if (f.n.value !== f.r.value) { $('#cErr').textContent = 'Las contraseñas nuevas no coinciden.'; return; }
      if (f.n.value.length < 8) { $('#cErr').textContent = 'La contraseña debe tener al menos 8 caracteres.'; return; }
      try { await api.cambiarClave(f.a.value, f.n.value); f.reset(); toast('Contraseña actualizada.'); } catch (x) { $('#cErr').textContent = x.message; }
    });
  }
}

// ---------- ADMINISTRADOR ----------
function vistaAdmin() {
  document.body.className = 'admin';
  const principal = !!(yo && yo.principal);
  app().innerHTML = barra(principal ? 'Administrador principal' : 'Administrador', [['hoy', 'Hoy'], ['marcas', 'Marcaciones'], ['verifs', 'Verificaciones'], ['resumen', 'Resumen mensual'], ['asesores', 'Asesores'], ['ajustes', 'Ajustes']].concat(principal ? [['control', 'Control']] : [])) + '<div class="cuerpo" id="vista"></div>' + PIE;
  const registrar = (accion, detalle, objetivo, antes, despues) => api.registrarCambio({ accion, detalle, objetivo, antes, despues });
  let hoy = diaDe(Date.now()), us = [], toks = {}, mHoy = [], vHoy = [], tab = 'hoy', subR = [], mapa = null, capa = null, leyenda = null, aHoy = [];
  const asesores = () => us.filter(u => u.rol === 'asesor').sort((a, b) => a.nombre.localeCompare(b.nombre));
  const nom = uid => (us.find(u => u.uid === uid) || {}).nombre || 'Usuario eliminado';
  const msReg = d => d && d.registrado ? (d.registrado.toMillis ? d.registrado.toMillis() : +d.registrado) : null;
  const celDisp = u => { const ds = Object.entries(u.dispositivos || {}).sort((a, b) => (msReg(a[1]) || 0) - (msReg(b[1]) || 0));
    return ds.length ? `<span class="small mute">${ds.length} de ${MAX_DISP}</span>` + ds.map(([id, d]) => `<div class="disp-fila"><span>${esc(d.modelo || 'Dispositivo')}<span class="small mute" style="display:block">${msReg(d) ? 'desde el ' + fechaCorta(diaDe(msReg(d))) : ''}</span></span><button class="mini" data-quitar="${esc(u.uid)}" data-id="${esc(id)}">Quitar</button></div>`).join('') : '<span class="tag a">sin registrar</span>'; };
  const PALETA = ['#1f6feb', '#f28e2b', '#2ca02c', '#8e44ad', '#8c564b', '#e377c2', '#17becf', '#b5a300', '#0b2e6b', '#00a884', '#f1c40f', '#6b6b6b', '#7cb342', '#ff9da7', '#111111'];
  const creadoMs = u => (u.creado && u.creado.toMillis ? u.creado.toMillis() : +u.creado) || 0;
  const colorDe = uid => { const l = us.filter(u => u.rol === 'asesor').sort((a, b) => creadoMs(a) - creadoMs(b) || a.nombre.localeCompare(b.nombre)); const i = l.findIndex(u => u.uid === uid); return i < 0 ? '#999999' : PALETA[i % PALETA.length]; };
  const punto = uid => `<i class="punto" style="background:${colorDe(uid)}" aria-hidden="true"></i>`;
  const lugarDe = uid => (us.find(u => u.uid === uid) || {}).lugar;
  const distLugar = m => { const l = lugarDe(m.uid); return m.lat != null && l && l.lat != null ? distancia(m.lat, m.lng, l.lat, l.lng) : null; };
  const libreU = uid => !!(us.find(x => x.uid === uid) || {}).horarioLibre;
  const lejosM = m => { const l = lugarDe(m.uid), d = distLugar(m); return !libreU(m.uid) && d != null && d > (l.radio || 150); }; // con horario libre visitan otros lugares
  const cortarR = () => { subR.forEach(f => f()); subR = []; };
  quitar.push(cortarR);
  quitar.push(api.config(c => { cfg = c; pintar(); }));
  quitar.push(api.usuarios(l => { us = l; for (const k in HORARIOS) delete HORARIOS[k]; for (const k in DIAS_U) delete DIAS_U[k]; l.forEach(u => { if (u.horario) HORARIOS[u.uid] = u.horario; if (u.dias && u.dias.length) DIAS_U[u.uid] = u.dias; }); pintar(); }));
  quitar.push(api.tokens(t => { toks = t; if (tab === 'asesores') pintar(); }));
  quitar.push(api.marcasRango(hoy, hoy, l => { mHoy = l; if (tab === 'hoy') pintar(); }));
  quitar.push(api.verifsRango(hoy, hoy, l => { vHoy = l; if (tab === 'hoy') pintar(); }));
  quitar.push(api.alertasRango(hoy, hoy, l => { aHoy = l; if (tab === 'hoy') pintar(); }));
  reloj = setInterval(() => { if (diaDe(Date.now()) !== hoy) { limpiar(); vistaAdmin(); } }, 60000);
  activarTabs(t => { tab = t; cortarR(); mapa = null; pintar(true); });
  $('[data-tab=hoy]').setAttribute('aria-current', 'page');

  function estadoV(v) {
    const now = Date.now(), l = lugarDe(v.uid);
    if (v.estado === 'omitida') return { t: 'No enviada', c: '', d: v.motivo || 'Fuera de jornada' };
    if (!v.enviada) return v.programada > now ? { t: 'Programada', c: 't' } : { t: 'Por enviar', c: 't' };
    if (!v.respondida) return now > v.vence ? { t: 'Sin respuesta', c: 'w', alerta: 1 } : { t: 'Esperando respuesta', c: 'a' };
    if (v.lat == null) return { t: 'Respondió sin GPS', c: 'w', alerta: 1 };
    if (!l || l.lat == null) return { t: 'Respondió', c: 'ok', d: 'Sin lugar asignado' };
    const d = distancia(v.lat, v.lng, l.lat, l.lng);
    return d <= (l.radio || 150) ? { t: 'En zona', c: 'ok', dist: d } : { t: 'Fuera de zona', c: 'w', dist: d, alerta: 1 };
  }
  const celdaMarca = m => {
    if (!m) return '<span class="mute">—</span>';
    const f = fuera(m, cfg);
    return `<span class="celda"><b>${hora(m.ts)}</b>${f ? ` <span class="tag ${m.obs ? 'a' : 'w'}">${txtDesvio(desvio(m, cfg))}${m.obs ? '' : ' · sin observación'}</span>` : fueraHorario(m, cfg) ? ` <span class="tag">${txtDesvio(desvio(m, cfg))}</span>` : ''}${m.gps !== 'ok' && !m.manual ? ' <span class="tag w">sin GPS</span>' : ''}${lejosM(m) ? ` <span class="tag ${m.obs ? 'a' : 'w'}">a ${metros(distLugar(m))}</span>` : ''}${m.manual ? ' <span class="tag">manual</span>' : ''}${m.obs ? `<span class="obs">${esc(m.obs)}</span>` : ''}</span>`;
  };
  const rango = (a, b, cb) => { cortarR(); let M = [], V = []; subR.push(api.marcasRango(a, b, l => { M = l; cb(M, V); })); subR.push(api.verifsRango(a, b, l => { V = l; cb(M, V); })); };

  function pintar(nuevo) {
    const v = $('#vista'); if (!v) return;
    if (tab === 'hoy') return pintarHoy();
    if (!nuevo) { if (tab === 'asesores') pintarAsesores(); if (tab === 'control' && $('#tAdm')) pintarAdmins(); return; }
    ({ marcas: pintarMarcas, verifs: pintarVerifs, resumen: pintarResumen, asesores: pintarAsesores, ajustes: pintarAjustes, control: pintarControl })[tab]();
  }

  function pintarHoy() {
    const v = $('#vista'), now = Date.now();
    const porU = uid => validas(mHoy.filter(m => m.uid === uid));
    const A = asesores().filter(u => u.activo && !u.prueba && (trabaja(hoy, u.uid, cfg) || porU(u.uid).length)), libres = asesores().filter(u => u.activo && !u.prueba && !A.includes(u)); // los usuarios de prueba no se controlan
    const ent = A.filter(u => porU(u.uid).some(m => m.tipo === 'entrada' || (u.horarioLibre && m.tipo === 'registro'))), sinEnt = A.filter(u => !u.horarioLibre && !ent.includes(u)).length;
    const tarde = ent.filter(u => { const m = porU(u.uid).find(x => x.tipo === 'entrada'); return !!m && desvio(m, cfg) > cfg.tolDespues; });
    const est = vHoy.map(x => ({ x, e: estadoV(x) }));
    const enZona = est.filter(o => o.e.t === 'En zona' || o.e.t === 'Respondió').length, alertas = est.filter(o => o.e.alerta).length;
    const lab = A.length > 0;
    if (!$('#tHoy')) v.innerHTML = `<div class="cab"><h2 id="tit"></h2><span class="mute small" id="sub"></span></div><div class="kpis" id="k"></div><div id="alDisp"></div><div class="dos"><div class="scroll"><table class="stack"><thead><tr><th>Asesor</th><th>Entrada</th><th>Almuerzo</th><th>Regreso</th><th>Salida</th><th>Verificación</th></tr></thead><tbody id="tHoy"></tbody></table></div><div class="mapa" id="mapa"></div></div><p class="small mute" id="libres"></p>`;
    if (!$('#tHoy').dataset.listo) { $('#tHoy').dataset.listo = '1'; $('#tHoy').addEventListener('click', e => { const b = e.target.closest('[data-verificar]'); if (b) verificarAhora(b.dataset.verificar); }); }
    const p = ecP(now); $('#tit').textContent = DIAS[p.wd] + ' ' + p.d + ' de ' + MESES[p.m - 1];
    $('#sub').textContent = lab ? `Horario ${cfg.horario.entrada} · ${cfg.horario.almuerzo} · ${cfg.horario.regreso} · ${cfg.horario.salida}` : 'Hoy no es día laborable';
    $('#k').innerHTML = [[A.length, 'asesores activos'], [ent.length, 'marcaron entrada'], [tarde.length, 'llegaron tarde', tarde.length], [sinEnt, 'sin marcar entrada', lab && now > msDe(hoy, cfg.horario.entrada) + cfg.tolDespues * 6e4 && sinEnt], [enZona, 'verificaciones confirmadas'], [alertas, 'verificaciones con alerta', alertas]]
      .map(([n, t, w]) => `<div><div class="num${w ? ' w' : ''}">${n}</div><p>${t}</p></div>`).join('');
    $('#libres').textContent = libres.length ? 'Hoy no les toca trabajar: ' + libres.map(u => u.nombre).join(', ') + '.' : '';
    const porUA = {}; aHoy.slice().sort((x, y) => (x.ts || 0) - (y.ts || 0)).forEach(a => (porUA[a.uid] = porUA[a.uid] || []).push(a));
    $('#alDisp').innerHTML = aHoy.length ? `<div class="alerta-disp" role="alert"><b>Intentos de usar una cuenta desde otro dispositivo hoy</b><ul>${Object.entries(porUA).map(([uid, l]) => `<li><b>${esc(nom(uid))}</b>: ${l.length} ${l.length === 1 ? 'intento' : 'intentos'}; el último a las ${hora(l[l.length - 1].ts)} desde ${esc(l[l.length - 1].modelo || 'otro dispositivo')}.</li>`).join('')}</ul></div>` : '';
    $('#tHoy').innerHTML = A.length ? A.map(u => { const ms = porU(u.uid), vs = est.filter(o => o.x.uid === u.uid);
      return `<tr><td>${punto(u.uid)}<b>${esc(u.nombre)}</b>${porUA[u.uid] ? ' <span class="tag w">otro dispositivo</span>' : ''}${u.horarioLibre ? ' <span class="tag">horario libre</span>' : u.horario ? ` <span class="tag" title="Horario personalizado">entra ${esc(u.horario.entrada)}</span>` : ''}<span class="small mute" style="display:block">${esc((u.lugar && u.lugar.nombre) || 'Sin lugar asignado')}</span></td>${u.horarioLibre ? `<td colspan="4">${ms.length ? ms.map(m => celdaMarca(m)).join('') : '<span class="mute">Sin registros todavía</span>'}</td>` : TIPOS.map(t => `<td>${celdaMarca(ms.find(m => m.tipo === t))}</td>`).join('')}<td>${vs.length ? vs.map(o => `<span class="tag ${o.e.c}">${o.e.t}${o.e.dist != null ? ' · ' + metros(o.e.dist) : ''}</span>${o.x.respondida ? `<span class="small mute" style="display:block">${hora(o.x.respondida)}</span>` : o.x.enviada ? `<span class="small mute" style="display:block">enviada ${hora(o.x.enviada)}</span>` : ''}`).join('') : '<span class="mute">—</span>'}${vs.some(o => o.x.estado === 'enviada' && !o.x.respondida && o.x.vence > now) ? '' : `<button class="mini" data-verificar="${esc(u.uid)}">Verificar ahora</button>`}</td></tr>`; }).join('')
      : '<tr><td colspan="6" class="vacio">Aún no hay asesores. Créalos en la pestaña Asesores.</td></tr>';
    pintarMapa(mHoy.filter(m => !m.anulada), vHoy);
  }

  function verificarAhora(uid) {
    const n = nom(uid);
    const m = modal(`<div class="cab-modal">${ico(I.pin, 26)}<h2>Verificar ahora</h2></div><p>Se enviará una verificación de presencia a <b>${esc(n)}</b>. Tendrá <b>${esc(cfg.plazoMin)} minutos</b> para tocar «Estoy aquí» y se guardará su ubicación.</p><div class="pie-modal"><button data-cerrar>Cancelar</button><button class="prim" id="vSi">Enviar verificación</button></div>`);
    $('#vSi', m).addEventListener('click', async e => {
      e.target.disabled = true; e.target.textContent = 'Enviando…';
      try {
        const r = await api.verificarAhora(uid, cfg.plazoMin); cerrarModal(m); registrar('Envió una verificación inmediata', n, uid, null, null);
        if (r.demo) toast('Verificación enviada a ' + n + '. En la vista previa no se envían notificaciones.');
        else if (r.ok && r.enviados > 0) toast('Verificación enviada a ' + n + '. La notificación llegó a su celular.');
        else if (r.ok) toast('Verificación creada, pero ' + n + ' no tiene notificaciones activas: la verá cuando abra la app.', true);
        else toast('Verificación creada, pero no se pudo avisar por notificación. ' + (r.error || ''), true);
      } catch (x) { toast(x.message, true); e.target.disabled = false; e.target.textContent = 'Enviar verificación'; }
    });
  }

  async function pintarMapa(ms, vs) {
    const el = $('#mapa'); if (!el) return;
    try {
      if (!window.L) await (window.__cargaLeaflet = window.__cargaLeaflet || (() => {
        const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css'; if (SRI[l.href]) { l.integrity = SRI[l.href]; l.crossOrigin = 'anonymous'; } document.head.appendChild(l);
        return cargarScript('https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js').catch(e => { window.__cargaLeaflet = null; throw e; });
      })());
      if (el !== $('#mapa')) return;
      if (!mapa || mapa.getContainer() !== el) {
        mapa = L.map(el, { scrollWheelZoom: false }).setView([-2.9, -79.0], 12); capa = L.layerGroup().addTo(mapa);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(mapa);
      }
      capa.clearLayers(); const pts = [];
      const lugares = {}; asesores().forEach(u => { if (u.lugar && u.lugar.lat != null) lugares[u.lugar.lat + ',' + u.lugar.lng] = u.lugar; });
      Object.values(lugares).forEach(l => { L.circle([l.lat, l.lng], { radius: l.radio || 150, color: '#e20613', weight: 1, fillOpacity: .06 }).bindTooltip(l.nombre || 'Lugar asignado').addTo(capa); pts.push([l.lat, l.lng]); });
      const porA = {}; const anota = (uid, p) => { (porA[uid] = porA[uid] || []).push(p); pts.push(p); };
      ms.filter(m => m.lat != null).forEach(m => { L.circleMarker([m.lat, m.lng], { radius: 6, color: '#ffffff', fillColor: colorDe(m.uid), fillOpacity: .95, weight: 1.5 }).bindTooltip(nom(m.uid) + ' · ' + NOMBRE[m.tipo] + ' ' + hora(m.ts)).addTo(capa); anota(m.uid, [m.lat, m.lng]); });
      vs.filter(x => x.lat != null).forEach(x => { const e = estadoV(x); L.circleMarker([x.lat, x.lng], { radius: 10, color: e.alerta ? '#e20613' : '#ffffff', fillColor: colorDe(x.uid), fillOpacity: .95, weight: e.alerta ? 4 : 3 }).bindTooltip(nom(x.uid) + ' · verificación ' + hora(x.respondida) + ' · ' + e.t).addTo(capa); anota(x.uid, [x.lat, x.lng]); });
      try { if (leyenda) leyenda.remove(); } catch (e) { } leyenda = null;
      const conPuntos = asesores().filter(u => porA[u.uid]);
      if (conPuntos.length) {
        leyenda = L.control({ position: 'bottomleft' });
        leyenda.onAdd = () => { const d = L.DomUtil.create('div', 'leyenda'); L.DomEvent.disableClickPropagation(d); L.DomEvent.disableScrollPropagation(d);
          d.innerHTML = `<b>Asesores</b><ul>${conPuntos.map(u => `<li><button type="button" data-ver="${esc(u.uid)}" title="Ver sus puntos en el mapa">${punto(u.uid)}${esc(u.nombre)}</button></li>`).join('')}</ul><p>Punto pequeño: marcación · grande: verificación · borde rojo: alerta</p>${conPuntos.length > 1 ? '<button type="button" data-ver="" class="todos">Ver todos</button>' : ''}`;
          d.addEventListener('click', ev => { const b = ev.target.closest('[data-ver]'); if (!b) return; const p = b.dataset.ver ? porA[b.dataset.ver] : pts; if (p && p.length) mapa.fitBounds(p, { padding: [40, 40], maxZoom: 17 }); });
          return d; };
        leyenda.addTo(mapa);
      }
      if (pts.length) mapa.fitBounds(pts, { padding: [30, 30], maxZoom: 16 }); else mapa.setView([-2.9, -79.0], 12);
      setTimeout(() => mapa.invalidateSize(), 50);
    } catch (e) { el.innerHTML = '<p class="vacio">No se pudo cargar el mapa.</p>'; }
  }

  const filtrosHtml = (a, b, extra = '') => `<div class="filtros"><label>Desde<input type="date" id="fDe" value="${isoDe(a)}"></label><label>Hasta<input type="date" id="fA" value="${isoDe(b)}"></label><label>Asesor<select id="fU"><option value="">Todos</option>${asesores().map(u => `<option value="${esc(u.uid)}">${esc(u.nombre)}</option>`).join('')}</select></label>${extra}</div>`;

  function pintarMarcas() {
    const v = $('#vista'), a = hoy;
    v.innerHTML = `<div class="cab"><h2>Marcaciones</h2><button id="csv" class="prim">Descargar Excel (CSV)</button></div>
      ${filtrosHtml(a, hoy, '<label>Mostrar<select id="fS"><option value="">Todas</option><option value="fuera">Fuera de horario</option><option value="sinobs">Fuera de horario sin observación</option><option value="singps">Sin GPS</option><option value="lejos">Fuera de zona</option><option value="anul">Anuladas</option></select></label>')}
      <details><summary>Agregar una marca manual</summary><form class="rejilla" id="fMan">
        <label>Asesor<select name="u" required>${asesores().map(u => `<option value="${esc(u.uid)}">${esc(u.nombre)}</option>`).join('')}</select></label>
        <label>Marca<select name="t">${TIPOS.map(t => `<option value="${t}">${NOMBRE[t]}</option>`).join('')}</select></label>
        <label>Fecha<input type="date" name="f" value="${isoDe(hoy)}" required></label><label>Hora<input type="time" name="h" required></label>
        <label>Motivo<input name="o" maxlength="300" placeholder="Ej.: el celular no tenía batería" required></label><button class="prim">Guardar marca</button></form></details>
      <div class="scroll" style="margin-top:16px"><table class="stack"><thead><tr><th>Fecha</th><th>Asesor</th><th>Marca</th><th class="n">Hora</th><th class="n">Desvío</th><th>Observación</th><th>Ubicación</th><th></th></tr></thead><tbody id="tb"></tbody></table></div>`;
    let M = [], filas = [];
    const render = () => {
      const u = $('#fU').value, s = $('#fS').value;
      filas = M.filter(m => (!u || m.uid === u) && (s === 'anul' ? m.anulada : !m.anulada) && (!s || s === 'anul' || (s === 'fuera' && fuera(m, cfg)) || (s === 'sinobs' && fuera(m, cfg) && !m.obs) || (s === 'singps' && m.gps !== 'ok' && !m.manual) || (s === 'lejos' && lejosM(m))))
        .sort((x, y) => y.ts - x.ts);
      $('#tb').innerHTML = filas.length ? filas.map(m => { const d = desvio(m, cfg), f = fuera(m, cfg), l = lugarDe(m.uid), dist = m.lat != null && l && l.lat != null ? distancia(m.lat, m.lng, l.lat, l.lng) : null;
        return `<tr><td>${fechaCorta(m.dia)}</td><td>${esc(nom(m.uid))}</td><td>${NOMBRE[m.tipo] || esc(m.tipo)}${m.manual ? ' <span class="tag">manual</span>' : ''}${m.anulada ? ` <span class="tag w">anulada</span><span class="small mute" style="display:block">${esc(m.motivoAnulacion || '')}</span>` : ''}</td><td class="n"><b>${hora(m.ts)}</b></td><td class="n">${m.tipo === 'registro' ? '<span class="mute">—</span>' : f ? `<span class="tag ${m.obs ? 'a' : 'w'}">${txtDesvio(d)}</span>` : `<span class="mute">${txtDesvio(d)}</span>`}</td><td>${m.obs ? esc(m.obs) : f ? '<span class="tag w">falta observación</span>' : ''}</td><td>${m.lat != null ? `<a href="${mapsUrl(m.lat, m.lng)}" target="_blank" rel="noopener">${dist != null ? metros(dist) + ' del lugar' : 'Ver en mapa'}</a>${dist != null && dist > (l.radio || 150) && !libreU(m.uid) ? ' <span class="tag w">fuera de zona</span>' : ''}` : m.manual ? '' : '<span class="tag w">sin GPS</span>'}</td><td>${m.anulada ? (principal ? `<button data-restaurar="${esc(m.id)}">Restaurar</button>` : '') : `<button data-anular="${esc(m.id)}">Anular</button>`}</td></tr>`; }).join('')
        : '<tr><td colspan="8" class="vacio">No hay marcaciones con estos filtros.</td></tr>';
      $$('[data-restaurar]').forEach(b => b.addEventListener('click', () => restaurarMarca(b.dataset.restaurar, M.find(x => x.id === b.dataset.restaurar))));
      $$('[data-anular]').forEach(b => b.addEventListener('click', () => {
        const td = b.parentElement; td.innerHTML = '<input placeholder="Motivo de la anulación" maxlength="200"><button class="peligro">Confirmar</button>';
        const i = $('input', td); i.focus(); $('button', td).addEventListener('click', async () => { if (i.value.trim().length < 4) { toast('Escribe el motivo.', true); return; } try { const m = M.find(x => x.id === b.dataset.anular); await api.anular(b.dataset.anular, i.value.trim()); registrar('Anuló una marca', `${nom(m.uid)} · ${NOMBRE[m.tipo]} ${hora(m.ts)} del ${fechaCorta(m.dia)} · motivo: ${i.value.trim()}`, m.id, { anulada: false }, { anulada: true, motivo: i.value.trim() }); toast('Marca anulada.'); } catch (x) { toast(x.message, true); } });
      }));
    };
    const cargar = () => { const de = diaIso($('#fDe').value), aa = diaIso($('#fA').value); if (de && aa) rango(de, aa, m => { M = m; render(); }); };
    ['#fDe', '#fA'].forEach(s => $(s).addEventListener('change', cargar)); ['#fU', '#fS'].forEach(s => $(s).addEventListener('change', render)); cargar();
    $('#csv').addEventListener('click', () => descargar('marcaciones_' + $('#fDe').value + '_a_' + $('#fA').value + '.csv', [['Fecha', 'Asesor', 'Marca', 'Hora', 'Hora programada', 'Desvío (min)', 'Fuera de horario', 'Observación', 'Latitud', 'Longitud', 'Precisión (m)', 'Manual', 'Anulada', 'Motivo anulación']]
      .concat(filas.map(m => [fechaCorta(m.dia), nom(m.uid), NOMBRE[m.tipo], hora(m.ts), horarioDe(m.uid, cfg)[m.tipo], desvio(m, cfg), fuera(m, cfg) ? 'Sí' : 'No', m.obs || '', m.lat ?? '', m.lng ?? '', m.acc ?? '', m.manual ? 'Sí' : 'No', m.anulada ? 'Sí' : 'No', m.motivoAnulacion || '']))));
    $('#fMan').addEventListener('submit', async e => {
      e.preventDefault(); const f = e.target, dia = diaIso(f.f.value);
      try { await api.marcaManual({ uid: f.u.value, tipo: f.t.value, dia, ts: msDe(dia, f.h.value), obs: f.o.value.trim() }); registrar('Agregó una marca manual', `${nom(f.u.value)} · ${NOMBRE[f.t.value]} ${f.h.value} del ${fechaCorta(dia)} · ${f.o.value.trim()}`, null, null, { tipo: f.t.value, hora: f.h.value, dia: fechaCorta(dia), obs: f.o.value.trim() }); f.o.value = ''; toast('Marca manual guardada.'); } catch (x) { toast(x.message, true); }
    });
  }

  function pintarVerifs() {
    const v = $('#vista'), a = sumarDias(hoy, -6);
    v.innerHTML = `<div class="cab"><h2>Verificaciones de presencia</h2><button id="csv" class="prim">Descargar Excel (CSV)</button></div>
      ${filtrosHtml(a, hoy, '<label>Mostrar<select id="fS"><option value="">Todas</option><option value="alerta">Solo alertas</option></select></label>')}
      <p class="small mute">Cada día se sortean ${cfg.verifPorDia} verificación(es) por asesor a una hora al azar. El asesor tiene ${cfg.plazoMin} minutos para responder. No se envían si el asesor no ha marcado entrada, si está en almuerzo o si ya salió.</p>
      <div class="scroll"><table class="stack"><thead><tr><th>Fecha</th><th>Asesor</th><th class="n">Enviada</th><th class="n">Respondió</th><th class="n">Demora</th><th>Estado</th><th>Ubicación</th></tr></thead><tbody id="tb"></tbody></table></div>`;
    let V = [], filas = [];
    const render = () => {
      const u = $('#fU').value, s = $('#fS').value;
      filas = V.filter(x => (!u || x.uid === u)).map(x => ({ x, e: estadoV(x) })).filter(o => !s || o.e.alerta).sort((p, q) => (q.x.enviada || q.x.programada) - (p.x.enviada || p.x.programada));
      $('#tb').innerHTML = filas.length ? filas.map(({ x, e }) => `<tr><td>${fechaCorta(x.dia)}</td><td>${esc(nom(x.uid))}</td><td class="n">${x.enviada ? hora(x.enviada) : `<span class="mute">${e.t === 'Programada' ? 'pendiente' : '—'}</span>`}</td><td class="n">${hora(x.respondida)}</td><td class="n">${x.respondida && x.enviada ? Math.round((x.respondida - x.enviada) / 6e4) + ' min' : '—'}</td><td><span class="tag ${e.c}">${e.t}</span>${x.origen === 'manual' ? '<span class="tag">a pedido</span>' : ''}${x.obs ? `<span class="small" style="display:block">Motivo: ${esc(x.obs)}</span>` : ''}${e.d ? `<span class="small mute" style="display:block">${esc(e.d)}</span>` : ''}</td><td>${x.lat != null ? `<a href="${mapsUrl(x.lat, x.lng)}" target="_blank" rel="noopener">${e.dist != null ? metros(e.dist) + ' del lugar' : 'Ver en mapa'}</a>${x.acc ? `<span class="small mute" style="display:block">precisión ±${x.acc} m</span>` : ''}` : ''}</td></tr>`).join('')
        : '<tr><td colspan="7" class="vacio">No hay verificaciones con estos filtros.</td></tr>';
    };
    const cargar = () => { const de = diaIso($('#fDe').value), aa = diaIso($('#fA').value); if (de && aa) rango(de, aa, (m, vv) => { V = vv; render(); }); };
    ['#fDe', '#fA'].forEach(s => $(s).addEventListener('change', cargar)); ['#fU', '#fS'].forEach(s => $(s).addEventListener('change', render)); cargar();
    $('#csv').addEventListener('click', () => descargar('verificaciones_' + $('#fDe').value + '_a_' + $('#fA').value + '.csv', [['Fecha', 'Asesor', 'Programada', 'Enviada', 'Vence', 'Respondió', 'Demora (min)', 'Estado', 'Distancia al lugar (m)', 'Latitud', 'Longitud', 'Precisión (m)']]
      .concat(filas.map(({ x, e }) => [fechaCorta(x.dia), nom(x.uid), hora(x.programada), x.enviada ? hora(x.enviada) : '', x.vence ? hora(x.vence) : '', x.respondida ? hora(x.respondida) : '', x.respondida && x.enviada ? Math.round((x.respondida - x.enviada) / 6e4) : '', e.t, e.dist != null ? Math.round(e.dist) : '', x.lat ?? '', x.lng ?? '', x.acc ?? '']))));
  }

  function pintarResumen() {
    const v = $('#vista'), p = ecP(Date.now()), mes = p.y + '-' + pad(p.m);
    v.innerHTML = `<div class="cab"><h2>Resumen mensual</h2><button id="csv" class="prim">Descargar Excel (CSV)</button></div>
      <div class="filtros"><label>Mes<input type="month" id="fM" value="${mes}"></label></div>
      <div class="scroll"><table class="stack"><thead><tr><th>Asesor</th><th class="n">Días</th><th class="n">Atrasos</th><th class="n">Fuera de horario</th><th class="n">Sin obs.</th><th class="n">Faltantes</th><th class="n">Verif.</th><th class="n">En zona</th><th class="n">Fuera de zona</th><th class="n">Sin resp.</th></tr></thead><tbody id="tb"></tbody></table></div>
      <p class="small mute">Días: días con entrada. Atrasos: entradas después de la tolerancia. Sin obs.: marcas fuera de horario sin observación. «Faltantes» cuenta, en días laborables ya terminados, las marcas que no se registraron de las cuatro del día.</p>`;
    let filas = [];
    const cargar = () => {
      const [y, m] = $('#fM').value.split('-').map(Number); if (!y) return;
      const a = y * 1e4 + m * 100 + 1, b = sumarDias(m === 12 ? (y + 1) * 1e4 + 101 : y * 1e4 + (m + 1) * 100 + 1, -1);
      rango(a, b, (M, V) => {
        const todos = []; for (let d = a; d <= b && d < hoy; d = sumarDias(d, 1)) todos.push(d);
        filas = asesores().filter(u => !u.prueba).map(u => {
          const ms = validas(M.filter(x => x.uid === u.uid)), vs = V.filter(x => x.uid === u.uid).map(estadoV);
          const ent = ms.filter(x => x.tipo === 'entrada' || (u.horarioLibre && x.tipo === 'registro')), labs = u.horarioLibre ? [] : todos.filter(d => trabaja(d, u.uid, cfg));
          return [u.nombre, new Set(ent.map(x => x.dia)).size, ent.filter(x => desvio(x, cfg) > cfg.tolDespues).length, ms.filter(x => fuera(x, cfg)).length, ms.filter(x => fuera(x, cfg) && !x.obs).length,
            labs.reduce((s, d) => s + Math.max(0, 4 - new Set(ms.filter(x => x.dia === d).map(x => x.tipo)).size), 0),
            vs.filter(e => e.t !== 'No enviada' && e.t !== 'Programada' && e.t !== 'Por enviar').length, vs.filter(e => e.t === 'En zona' || e.t === 'Respondió').length, vs.filter(e => e.t === 'Fuera de zona' || e.t === 'Respondió sin GPS').length, vs.filter(e => e.t === 'Sin respuesta').length];
        });
        $('#tb').innerHTML = filas.length ? filas.map(r => `<tr><td><b>${esc(r[0])}</b></td>${r.slice(1).map((n, i) => `<td class="n">${(i === 1 || i === 3 || i === 4 || i >= 7) && n ? `<span class="tag w">${n}</span>` : n}</td>`).join('')}</tr>`).join('') : '<tr><td colspan="10" class="vacio">No hay asesores.</td></tr>';
      });
    };
    $('#fM').addEventListener('change', cargar); cargar();
    $('#csv').addEventListener('click', () => descargar('resumen_' + $('#fM').value + '.csv', [['Asesor', 'Días con entrada', 'Atrasos de entrada', 'Marcas fuera de horario', 'Fuera de horario sin observación', 'Marcas faltantes', 'Verificaciones enviadas', 'Confirmadas en zona', 'Fuera de zona o sin GPS', 'Sin respuesta']].concat(filas)));
  }

  function pintarAsesores() {
    const v = $('#vista'), abierto = $('#fNuevo') && $('#fNuevo').closest('details') && $('#fNuevo').closest('details').open;
    const keep = $('#fNuevo') ? Object.fromEntries(new FormData($('#fNuevo'))) : null, editando = $('#fNuevo') ? $('#fNuevo').dataset.uid || '' : '';
    v.innerHTML = `<div class="cab"><h2>Asesores</h2><span class="mute small">${asesores().filter(u => u.activo).length} activos de ${asesores().length}</span></div>
      <details ${abierto ? 'open' : ''}><summary id="sumN">Crear un asesor</summary><form class="rejilla" id="fNuevo">
        <label>Nombre completo<input name="nombre" required maxlength="80"></label>
        <label>Usuario<input name="usuario" required pattern="[a-z0-9._-]{3,30}" title="Solo minúsculas, números, punto o guion" autocapitalize="none" placeholder="ej. asesor16"></label>
        <label>Contraseña temporal (mínimo 8)<input name="clave" minlength="8" required></label>
        <label>Lugar asignado<input name="lnom" placeholder="Ej.: Oficina matriz"></label>
        <label>Latitud<input name="lat" inputmode="decimal" placeholder="-2.8974"></label><label>Longitud<input name="lng" inputmode="decimal" placeholder="-79.0045"></label>
        <label>Radio permitido (m)<input name="radio" type="number" min="30" max="5000" value="150"></label>
        <fieldset class="hp"><legend><label class="chk"><input type="checkbox" name="hp"> Horario personalizado</label></legend><label class="chk" style="margin:4px 0 8px"><input type="checkbox" name="hl"> Horario libre: sin horas fijas, solo marcaciones de registro (por ejemplo, visitas a colegios)</label><div class="rejilla">${TIPOS.map(t => `<label>${NOMBRE[t]}<input type="time" name="hp_${t}" value="${cfg.horario[t]}" disabled></label>`).join('')}</div><p class="small mute">Si no lo marcas, el asesor usa el horario general (${TIPOS.map(t => cfg.horario[t]).join(' · ')}).</p></fieldset>
        <fieldset class="hp"><legend><label class="chk"><input type="checkbox" name="dp"> Días de trabajo personalizados</label></legend><div class="dias" style="padding:6px 0">${[1, 2, 3, 4, 5, 6, 0].map(d => `<label><input type="checkbox" name="dd" value="${d}" ${cfg.dias.includes(d) ? 'checked' : ''} disabled>${DIAS[d]}</label>`).join('')}</div><p class="small mute">Por ejemplo, solo sábado y domingo. Los días que no marques, la app no le pide marcas ni se los cuenta como faltas. Si no lo marcas, usa los días generales de Ajustes.</p></fieldset>
        <label class="chk" style="grid-column:1/-1;flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="pr" style="width:auto;min-height:0"> Usuario de prueba: puede usar la app, pero no se controla su asistencia (no aparece en Hoy ni en el Resumen y no recibe verificaciones al azar)</label>
        <button type="button" id="aqui">Usar mi ubicación actual</button><button class="prim" id="gN">Crear asesor</button>
      </form><p class="small mute">Para copiar coordenadas: en Google Maps mantén presionado el lugar y copia los dos números que aparecen. El asesor podrá cambiar su contraseña desde su app.</p></details>
      <div class="scroll" style="margin-top:16px"><table class="stack"><thead><tr><th>Nombre</th><th>Usuario</th><th>Lugar asignado</th><th>Notificaciones</th><th>Dispositivo</th><th>Estado</th><th></th></tr></thead><tbody>
      ${asesores().map(u => `<tr><td><b>${esc(u.nombre)}</b>${u.prueba ? ' <span class="tag">prueba</span>' : ''}</td><td>${esc(u.usuario)}</td><td>${u.lugar && u.lugar.lat != null ? `<a href="${mapsUrl(u.lugar.lat, u.lugar.lng)}" target="_blank" rel="noopener">${esc(u.lugar.nombre || 'Ver')}</a> · ${u.lugar.radio || 150} m` : '<span class="tag a">sin lugar</span>'}${u.horarioLibre ? '<span class="small mute" style="display:block">Horario libre (solo registros)</span>' : u.horario ? `<span class="small mute" style="display:block">Horario propio: ${TIPOS.map(t => esc(u.horario[t])).join(' · ')}</span>` : ''}${u.dias && u.dias.length ? `<span class="small mute" style="display:block">Días: ${[1, 2, 3, 4, 5, 6, 0].filter(d => u.dias.includes(d)).map(d => DIAS[d].slice(0, 3)).join(', ')}</span>` : ''}</td><td>${toks[u.uid] ? '<span class="tag ok">activas</span>' : '<span class="tag w">no activadas</span>'}</td><td>${celDisp(u)}</td><td>${u.activo ? '<span class="tag ok">activo</span>' : '<span class="tag">inactivo</span>'}</td><td style="white-space:nowrap"><button data-ed="${esc(u.uid)}">Editar</button> <button data-act="${esc(u.uid)}">${u.activo ? 'Desactivar' : 'Activar'}</button></td></tr>`).join('') || '<tr><td colspan="7" class="vacio">Todavía no hay asesores.</td></tr>'}
      </tbody></table></div>
      <p class="small mute">Si un asesor olvida su contraseña: desactívalo y créale un usuario nuevo (por ejemplo, «asesor3b»). Su historial anterior se conserva.</p>`;
    const f = $('#fNuevo');
    const ponerHorario = (h, marcar) => { f.hp.checked = !!marcar; TIPOS.forEach(t => { f['hp_' + t].value = (h && h[t]) || cfg.horario[t]; f['hp_' + t].disabled = !marcar; }); };
    f.hp.addEventListener('change', () => { TIPOS.forEach(t => { f['hp_' + t].disabled = !f.hp.checked || f.hl.checked; }); if (!f.hp.checked) f.hl.checked = false; });
    f.hl.addEventListener('change', () => { if (f.hl.checked) f.hp.checked = true; TIPOS.forEach(t => { f['hp_' + t].disabled = f.hl.checked || !f.hp.checked; }); });
    const ponerDias = (ds, marcar) => { f.dp.checked = !!marcar; $$('input[name=dd]', f).forEach(c => { c.checked = (ds || cfg.dias).includes(+c.value); c.disabled = !marcar; }); };
    f.dp.addEventListener('change', () => $$('input[name=dd]', f).forEach(c => { c.disabled = !f.dp.checked; }));
    if (keep) { for (const [k, val] of Object.entries(keep)) if (f[k] && k !== 'hp' && k !== 'hl' && k !== 'dp' && k !== 'dd' && k !== 'pr') f[k].value = val; if (keep.hp) ponerHorario(Object.fromEntries(TIPOS.map(t => [t, keep['hp_' + t]])), true); }
    const modoEditar = uid => { const u = us.find(x => x.uid === uid); f.dataset.uid = uid; ponerHorario(u.horario, !!(u.horario || u.horarioLibre)); f.hl.checked = !!u.horarioLibre; if (u.horarioLibre) TIPOS.forEach(t => { f['hp_' + t].disabled = true; }); ponerDias(u.dias, !!(u.dias && u.dias.length)); f.pr.checked = !!u.prueba; f.closest('details').open = true; $('#sumN').textContent = 'Editar: ' + u.nombre; f.nombre.value = u.nombre; f.usuario.value = u.usuario; f.usuario.disabled = true; f.clave.disabled = true; f.clave.required = false; f.lnom.value = (u.lugar && u.lugar.nombre) || ''; f.lat.value = u.lugar && u.lugar.lat != null ? u.lugar.lat : ''; f.lng.value = u.lugar && u.lugar.lng != null ? u.lugar.lng : ''; f.radio.value = (u.lugar && u.lugar.radio) || 150; $('#gN').textContent = 'Guardar cambios'; f.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
    if (editando) modoEditar(editando);
    $$('[data-ed]').forEach(b => b.addEventListener('click', () => modoEditar(b.dataset.ed)));
    $$('[data-quitar]').forEach(b => b.addEventListener('click', () => {
      const u = us.find(x => x.uid === b.dataset.quitar), id = b.dataset.id, d = (u.dispositivos || {})[id] || {};
      const m = modal(`<div class="cab-modal">${ico(I.cel, 26)}<h2>Quitar dispositivo</h2></div><p>Se quitará <b>${esc(d.modelo || 'este dispositivo')}</b> de la cuenta de <b>${esc(u.nombre)}</b>. Si la app está abierta ahí, se cerrará la sesión y ese dispositivo dejará de recibir las verificaciones.</p><p class="small mute">El espacio queda libre: el próximo dispositivo donde ${esc(u.nombre)} abra la app quedará registrado. Úsalo cuando cambie de celular.</p><div class="pie-modal"><button data-cerrar>Cancelar</button><button class="prim" id="quitSi">Quitar</button></div>`);
      $('#quitSi', m).addEventListener('click', async e => { e.target.disabled = true; try { await api.quitarDispositivo(u.uid, id); registrar('Quitó un dispositivo', `${u.nombre} · ${d.modelo || 'dispositivo'}`, u.uid, { dispositivo: d.modelo || id }, null); cerrarModal(m); toast('Dispositivo quitado. ' + u.nombre + ' puede registrar otro al abrir la app.'); } catch (x) { toast(x.message, true); e.target.disabled = false; } });
    }));
    $$('[data-act]').forEach(b => b.addEventListener('click', async () => { const u = us.find(x => x.uid === b.dataset.act); try { await api.actualizarUsuario(u.uid, { activo: !u.activo }); registrar(u.activo ? 'Desactivó un asesor' : 'Activó un asesor', u.nombre, u.uid, { activo: u.activo }, { activo: !u.activo }); toast(u.activo ? 'Asesor desactivado.' : 'Asesor activado.'); } catch (x) { toast(x.message, true); } }));
    $('#aqui').addEventListener('click', async e => { e.target.disabled = true; const p = await ubicacion(); e.target.disabled = false; if (p.gps !== 'ok') { toast('No se pudo obtener tu ubicación.', true); return; } f.lat.value = p.lat.toFixed(6); f.lng.value = p.lng.toFixed(6); });
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const lat = parseFloat(String(f.lat.value).replace(',', '.')), lng = parseFloat(String(f.lng.value).replace(',', '.'));
      const lugar = isFinite(lat) && isFinite(lng) ? { nombre: f.lnom.value.trim() || 'Lugar asignado', lat, lng, radio: Math.max(30, +f.radio.value || 150) } : null;
      if ((f.lat.value || f.lng.value) && !lugar) { toast('Revisa la latitud y la longitud.', true); return; }
      const horarioLibre = f.hp.checked && f.hl.checked, horario = f.hp.checked && !horarioLibre ? Object.fromEntries(TIPOS.map(t => [t, f['hp_' + t].value])) : null;
      if (horario && !(TIPOS.every(t => /^\d\d:\d\d$/.test(horario[t])) && horario.entrada < horario.almuerzo && horario.almuerzo < horario.regreso && horario.regreso < horario.salida)) { toast('Revisa el horario: cada hora debe ser posterior a la anterior.', true); return; }
      const dias = f.dp.checked ? $$('input[name=dd]:checked', f).map(c => +c.value) : null;
      if (dias && !dias.length) { toast('Marca al menos un día de trabajo.', true); return; }
      $('#gN').disabled = true;
      try {
        if (f.dataset.uid) { const u = us.find(x => x.uid === f.dataset.uid), nuevo = { nombre: f.nombre.value.trim(), lugar, horario, horarioLibre, dias, prueba: f.pr.checked }; await api.actualizarUsuario(f.dataset.uid, nuevo); registrar('Editó un asesor', u.nombre, f.dataset.uid, { nombre: u.nombre, lugar: u.lugar || null, horario: u.horario || null, horarioLibre: !!u.horarioLibre, dias: u.dias || null, prueba: !!u.prueba }, nuevo); toast('Cambios guardados.'); }
        else { const nuevo = { nombre: f.nombre.value.trim(), usuario: f.usuario.value.trim().toLowerCase(), lugar, horario, horarioLibre, dias, prueba: f.pr.checked }; await api.crearUsuario({ ...nuevo, clave: f.clave.value }); registrar('Creó un asesor', nuevo.nombre + ' (' + nuevo.usuario + ')', null, null, nuevo); toast('Asesor creado. Entrégale su usuario y contraseña.'); }
        f.reset(); delete f.dataset.uid; pintarAsesores();
      } catch (x) { toast(x.message, true); $('#gN').disabled = false; }
    });
  }

  function restaurarMarca(id, m) {
    const md = modal(`<div class="cab-modal">${ico(I.reloj, 26)}<h2>Restaurar marca</h2></div><p>La marca${m ? ` de <b>${esc(nom(m.uid))}</b> (${NOMBRE[m.tipo]} ${hora(m.ts)} del ${fechaCorta(m.dia)})` : ''} vuelve a contar como válida.</p><div class="pie-modal"><button data-cerrar>Cancelar</button><button class="prim" id="rSi">Restaurar</button></div>`);
    $('#rSi', md).addEventListener('click', async e => { e.target.disabled = true; try { await api.restaurar(id); registrar('Restauró una marca', m ? `${nom(m.uid)} · ${NOMBRE[m.tipo]} ${hora(m.ts)} del ${fechaCorta(m.dia)}` : id, id, { anulada: true }, { anulada: false }); cerrarModal(md); toast('Marca restaurada.'); } catch (x) { toast(x.message, true); e.target.disabled = false; } });
  }

  function pintarAdmins() {
    const ads = us.filter(u => u.rol === 'admin').sort((a, b) => (b.principal ? 1 : 0) - (a.principal ? 1 : 0) || a.nombre.localeCompare(b.nombre));
    $('#tAdm').innerHTML = ads.map(u => `<tr><td><b>${esc(u.nombre)}</b></td><td>${esc(u.usuario)}</td><td>${u.principal ? '<span class="tag ok">principal</span>' : 'administrador'}</td><td>${u.activo ? '<span class="tag ok">activo</span>' : '<span class="tag w">inactivo</span>'}</td><td>${u.principal ? '' : `<button data-adm="${esc(u.uid)}">${u.activo ? 'Desactivar' : 'Activar'}</button>`}</td></tr>`).join('');
    $$('[data-adm]').forEach(b => b.addEventListener('click', async () => { const u = us.find(x => x.uid === b.dataset.adm); try { await api.actualizarUsuario(u.uid, { activo: !u.activo }); registrar(u.activo ? 'Desactivó un administrador' : 'Activó un administrador', u.nombre + ' (' + u.usuario + ')', u.uid, { activo: u.activo }, { activo: !u.activo }); toast(u.activo ? 'Administrador desactivado: ya no puede entrar.' : 'Administrador activado.'); } catch (x) { toast(x.message, true); } }));
  }

  function pintarControl() {
    const v = $('#vista'), mes = isoDe(hoy).slice(0, 7);
    v.innerHTML = `<div class="cab"><h2>Control</h2><span class="mute small">Solo lo ve el administrador principal</span></div>
      <h3 style="margin-top:20px">Administradores</h3>
      <div class="scroll"><table class="stack"><thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Estado</th><th></th></tr></thead><tbody id="tAdm"></tbody></table></div>
      <details style="margin-top:12px"><summary>Agregar administrador</summary><form class="rejilla" id="fAdm">
        <label>Nombre completo<input name="nombre" required maxlength="80"></label>
        <label>Correo<input name="correo" type="email" required autocapitalize="none" placeholder="nombre.apellido@ucacue.edu.ec"></label>
        <button class="prim" id="gAdm">Crear y enviar el correo</button></form>
        <p class="small mute">Le llegará un correo para crear su propia contraseña. Podrá usar todo el tablero, pero no podrá crear ni cambiar administradores, y todo lo que cambie quedará en el historial de abajo.</p></details>
      <h3 style="margin-top:28px">Historial de cambios</h3>
      <div class="filtros"><label>Mes<input type="month" id="cM" value="${mes}" max="${mes}"></label><label>Quién<select id="cP"><option value="">Todos</option>${us.filter(u => u.rol === 'admin').map(u => `<option value="${esc(u.uid)}">${esc(u.nombre)}</option>`).join('')}</select></label><button id="cCsv">Descargar CSV</button></div>
      <div class="scroll"><table class="stack"><thead><tr><th>Fecha y hora</th><th>Quién</th><th>Acción</th><th>Detalle</th></tr></thead><tbody id="cT"></tbody></table></div>
      <p class="small mute">El historial no se puede editar ni borrar. Las marcas anuladas se pueden restaurar desde aquí o desde Marcaciones (filtro «Anuladas»).</p>`;
    pintarAdmins();
    $('#fAdm').addEventListener('submit', async e => {
      e.preventDefault(); const f = e.target, d = { nombre: f.nombre.value.trim(), correo: f.correo.value.trim().toLowerCase() };
      $('#gAdm').disabled = true;
      try { await api.crearAdmin(d); registrar('Creó un administrador', d.nombre + ' (' + d.correo + ')', null, null, d); f.reset(); toast('Administrador creado. Le enviamos un correo a ' + d.correo + ' para que cree su contraseña.'); }
      catch (x) { toast(x.message, true); }
      $('#gAdm').disabled = false;
    });
    let C = [];
    const leer = j => { try { const o = JSON.parse(j); return o && typeof o === 'object' ? Object.entries(o).map(([k, x]) => `${k}: ${typeof x === 'object' && x !== null ? JSON.stringify(x) : x}`).join('\n') : String(o); } catch (e) { return j; } };
    const tabla = () => {
      const p = $('#cP').value, l = C.filter(c => !p || c.porAdmin === p).sort((a, b) => (b.ts || 0) - (a.ts || 0));
      $('#cT').innerHTML = l.length ? l.map(c => `<tr><td class="n">${fechaCorta(c.dia)} ${hora(c.ts)}</td><td>${esc(c.porNombre || nom(c.porAdmin))}</td><td><b>${esc(c.accion)}</b></td><td>${esc(c.detalle)}${c.antes || c.despues ? `<details><summary class="small">Ver antes y después</summary><div class="cambio"><div><b>Antes</b><pre>${esc(c.antes ? leer(c.antes) : '—')}</pre></div><div><b>Después</b><pre>${esc(c.despues ? leer(c.despues) : '—')}</pre></div></div></details>` : ''}${c.accion === 'Anuló una marca' && c.objetivo ? `<button class="mini" data-rest="${esc(c.objetivo)}">Restaurar marca</button>` : ''}</td></tr>`).join('') : '<tr><td colspan="4" class="vacio">No hay cambios registrados en este mes.</td></tr>';
      $$('[data-rest]').forEach(b => b.addEventListener('click', () => restaurarMarca(b.dataset.rest, null)));
      return l;
    };
    const cargar = () => { cortarR(); const [y, mm] = $('#cM').value.split('-').map(Number); const a = y * 10000 + mm * 100 + 1, b = y * 10000 + mm * 100 + 31; subR.push(api.cambiosRango(a, b, l => { C = l; tabla(); })); };
    $('#cM').addEventListener('change', cargar); $('#cP').addEventListener('change', tabla); cargar();
    $('#cCsv').addEventListener('click', () => descargar('historial_cambios_' + $('#cM').value + '.csv', [['Fecha', 'Hora', 'Quién', 'Acción', 'Detalle', 'Antes', 'Después']].concat(tabla().map(c => [fechaCorta(c.dia), hora(c.ts), c.porNombre || nom(c.porAdmin), c.accion, c.detalle, c.antes || '', c.despues || '']))));
  }

  function pintarAjustes() {
    const v = $('#vista');
    v.innerHTML = `<h2>Ajustes</h2><form id="fAj">
      <details open><summary>Horario de marcación</summary><div class="rejilla">${TIPOS.map(t => `<label>${NOMBRE[t]}<input type="time" name="h_${t}" value="${cfg.horario[t]}" required></label>`).join('')}
        <label>Se permite antes sin observación (min)<input type="number" name="ta" min="0" max="120" value="${cfg.tolAntes}"></label><label>Se permite después sin observación (min)<input type="number" name="td" min="0" max="120" value="${cfg.tolDespues}"></label></div>
        <p class="small mute">Fuera de esa ventana el asesor puede marcar igual, pero la app le pide una observación obligatoria.</p></details>
      <details open><summary>Días laborables y feriados</summary><div class="dias" style="padding:8px 0">${[1, 2, 3, 4, 5, 6, 0].map(d => `<label><input type="checkbox" name="d" value="${d}" ${cfg.dias.includes(d) ? 'checked' : ''}>${DIAS[d]}</label>`).join('')}</div>
        <label style="padding-bottom:16px">Feriados (una fecha por línea, formato AAAA-MM-DD)<textarea name="fer" placeholder="2026-12-25">${esc((cfg.feriados || []).join('\n'))}</textarea></label></details>
      <details open><summary>Verificaciones aleatorias</summary><div class="rejilla"><label>Verificaciones por asesor al día<select name="vp">${[0, 1, 2, 3].map(n => `<option ${cfg.verifPorDia === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>Minutos para responder<input type="number" name="pl" min="5" max="60" value="${cfg.plazoMin}"></label></div>
        <p class="small mute">Las horas se sortean cada mañana entre la entrada y el almuerzo, y entre el regreso y la salida, dejando 15 minutos de margen en cada borde.</p></details>
      <p style="margin-top:16px"><button class="prim">Guardar ajustes</button></p></form>`;
    $('#fAj').addEventListener('submit', async e => {
      e.preventDefault(); const f = e.target;
      const fer = f.fer.value.split(/\s+/).map(s => s.trim()).filter(s => /^\d{4}-\d{2}-\d{2}$/.test(s));
      const c = { horario: Object.fromEntries(TIPOS.map(t => [t, f['h_' + t].value])), tolAntes: Math.max(0, +f.ta.value || 0), tolDespues: Math.max(0, +f.td.value || 0), dias: $$('input[name=d]:checked', f).map(x => +x.value), verifPorDia: +f.vp.value, plazoMin: Math.min(60, Math.max(5, +f.pl.value || 10)), feriados: fer };
      try { const antes = { horario: cfg.horario, tolAntes: cfg.tolAntes, tolDespues: cfg.tolDespues, dias: cfg.dias, verifPorDia: cfg.verifPorDia, plazoMin: cfg.plazoMin, feriados: cfg.feriados || [] }; await api.guardarConfig(c); registrar('Cambió los ajustes', 'Horario, días, feriados o verificaciones', null, antes, c); toast('Ajustes guardados.'); } catch (x) { toast(x.message, true); }
    });
  }
}
})();
