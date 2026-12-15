/* Verificador de presencia aleatoria.
   Lo ejecuta GitHub Actions cada 10 minutos durante la jornada:
   1) La primera vez del día sortea las horas de verificación de cada asesor.
   2) Envía la notificación a quien le toca (solo si está en jornada).
   3) Marca "sin respuesta" las que vencieron. */
const { initializeApp, cert, applicationDefault } = require('firebase-admin/app');
const { getFirestore, Timestamp, FieldValue } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');

// Sin llaves: GitHub Actions se identifica ante Google con Workload Identity Federation.
// (Si existiera el secreto FIREBASE_SERVICE_ACCOUNT, se usaría en su lugar.)
const cuenta = process.env.FIREBASE_SERVICE_ACCOUNT;
initializeApp(cuenta
  ? { credential: cert(JSON.parse(cuenta)) }
  : { credential: applicationDefault(), projectId: process.env.FIREBASE_PROJECT_ID || 'asistencia-asesores' });
const db = getFirestore();
const APP_URL = (process.env.APP_URL || '').replace(/\/?$/, '/');

const OFF = 5 * 3600e3; // Ecuador UTC-5
const pad = n => String(n).padStart(2, '0');
const ecP = ms => { const d = new Date(ms - OFF); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), wd: d.getUTCDay() }; };
const diaDe = ms => { const p = ecP(ms); return p.y * 1e4 + p.m * 100 + p.d; };
const msDe = (dia, hhmm) => { const [h, mi] = hhmm.split(':').map(Number); return Date.UTC(Math.floor(dia / 1e4), Math.floor(dia / 100) % 100 - 1, dia % 100, h, mi) + OFF; };
const hora = ms => { const p = ecP(ms); return pad(p.h) + ':' + pad(p.mi); };
const DEF = { horario: { entrada: '08:00', almuerzo: '12:00', regreso: '13:00', salida: '17:00' }, dias: [1, 2, 3, 4, 5], verifPorDia: 1, plazoMin: 10, feriados: [] };
const MARGEN = 15 * 6e4;

async function main() {
  const now = Date.now(), p = ecP(now), dia = diaDe(now), iso = `${p.y}-${pad(p.m)}-${pad(p.d)}`;
  const cs = await db.doc('config/general').get();
  const c = cs.exists ? cs.data() : {};
  const cfg = { ...DEF, ...c, horario: { ...DEF.horario, ...(c.horario || {}) } };
  if ((cfg.feriados || []).includes(iso)) { console.log('Hoy es feriado.'); return; }
  await agendar(dia, cfg, p.wd);
  await enviar(dia, cfg, now);
  await cerrar(dia, now);
}

// Ventanas en las que puede caer una verificación (sin bordes ni almuerzo)
function ventanas(dia, cfg) {
  const h = cfg.horario, plazo = cfg.plazoMin * 6e4;
  return [[msDe(dia, h.entrada) + MARGEN, msDe(dia, h.almuerzo) - MARGEN - plazo], [msDe(dia, h.regreso) + MARGEN, msDe(dia, h.salida) - MARGEN - plazo]].filter(([a, b]) => b > a);
}
function sortear(vs, n) {
  const total = vs.reduce((s, [a, b]) => s + (b - a), 0), out = [];
  for (let intento = 0; out.length < n && intento < 200; intento++) {
    let r = Math.random() * total, t = null;
    for (const [a, b] of vs) { if (r <= b - a) { t = a + r; break; } r -= b - a; }
    if (t == null) continue;
    t = Math.round(t / 6e4) * 6e4;
    if (out.every(x => Math.abs(x - t) >= 45 * 6e4)) out.push(t);
  }
  return out.sort((a, b) => a - b);
}

async function agendar(dia, cfg, wd) {
  const ref = db.doc('agenda/' + dia);
  if ((await ref.get()).exists) return;
  const n = Math.max(0, Math.min(3, cfg.verifPorDia | 0));
  const us = await db.collection('usuarios').where('rol', '==', 'asesor').where('activo', '==', true).get();
  await db.runTransaction(async t => {
    if ((await t.get(ref)).exists) return;
    let total = 0;
    for (const u of us.docs) {
      // Solo los asesores a los que les toca trabajar hoy (días personalizados o los generales).
      const dias = (u.data().dias && u.data().dias.length) ? u.data().dias : cfg.dias;
      if (!dias.includes(wd) || u.data().horarioLibre || u.data().prueba) continue; // usuarios de prueba: sin control // con horario libre no hay ventanas fijas: solo «Verificar ahora»
      // Cada asesor usa su horario personalizado si lo tiene; si no, el general.
      const vs = ventanas(dia, { ...cfg, horario: { ...cfg.horario, ...(u.data().horario || {}) } });
      for (const ms of (n && vs.length ? sortear(vs, n) : [])) {
      t.set(db.collection('verificaciones').doc(), { uid: u.id, dia, programada: Timestamp.fromMillis(ms), visible: false, estado: 'programada', enviada: null, vence: null, respondida: null, lat: null, lng: null, acc: null, gps: null });
      total++;
      }
    }
    t.set(ref, { creada: FieldValue.serverTimestamp(), total });
    console.log('Agenda del día preparada.');
  });
}

async function enviar(dia, cfg, now) {
  const pend = (await db.collection('verificaciones').where('dia', '==', dia).where('visible', '==', false).get()).docs
    .filter(d => d.data().estado === 'programada' && d.data().programada.toMillis() <= now);
  if (!pend.length) return;
  const ultima = {}; let enviadas = 0, sinEquipo = 0;
  (await db.collection('marcas').where('dia', '==', dia).get()).docs.map(d => d.data()).filter(m => !m.anulada)
    .sort((a, b) => a.ts.toMillis() - b.ts.toMillis()).forEach(m => { ultima[m.uid] = m.tipo; });
  for (const d of pend) {
    const v = d.data(), u = ultima[v.uid];
    if (u !== 'entrada' && u !== 'regreso') {
      await d.ref.update({ estado: 'omitida', motivo: !u ? 'No había marcado entrada' : u === 'almuerzo' ? 'Estaba en almuerzo' : 'Ya había marcado salida' });
      continue;
    }
    const vence = now + cfg.plazoMin * 6e4;
    await d.ref.update({ visible: true, estado: 'enviada', enviada: Timestamp.fromMillis(now), vence: Timestamp.fromMillis(vence) });
    const tk = await db.doc('tokens/' + v.uid).get(), lista = tk.exists ? (tk.data().lista || []) : [];
    if (!lista.length) { sinEquipo++; continue; }
    const r = await getMessaging().sendEachForMulticast({
      tokens: lista,
      webpush: {
        headers: { Urgency: 'high', TTL: String(cfg.plazoMin * 60) },
        notification: { title: 'Verificación de presencia', body: `Abre la app y confirma tu ubicación antes de las ${hora(vence)}.`, icon: APP_URL + 'icono.svg', requireInteraction: true, tag: 'verificacion' },
        ...(APP_URL.startsWith('https://') ? { fcmOptions: { link: APP_URL } } : {})
      }
    });
    const malos = lista.filter((_, i) => !r.responses[i].success && /registration-token-not-registered|invalid-registration-token|invalid-argument/.test((r.responses[i].error || {}).code || ''));
    if (malos.length) await tk.ref.update({ lista: FieldValue.arrayRemove(...malos) });
    enviadas++;
  }
  // Registro público mínimo: solo totales, sin identificadores ni horas.
  console.log(`Verificaciones enviadas: ${enviadas}. Sin notificaciones activas: ${sinEquipo}.`);
}

async function cerrar(dia, now) {
  const q = await db.collection('verificaciones').where('dia', '==', dia).where('estado', '==', 'enviada').get();
  for (const d of q.docs) { const v = d.data(); if (!v.respondida && v.vence && v.vence.toMillis() < now) await d.ref.update({ estado: 'sin_respuesta' }); }
}

main().then(() => process.exit(0), e => { console.error(e); process.exit(1); });
