// Aviso diario no celular (so o Angelo): a meia-noite de Sao Paulo, resume o que tem pra fazer no dia.
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { defineSecret } = require('firebase-functions/params');
const logger = require('firebase-functions/logger');
const admin = require('firebase-admin');
const webpush = require('web-push');

const VAPID_PRIVATE = defineSecret('VAPID_PRIVATE');
// chave publica (nao e segredo); a mesma vai no index.html
const VAPID_PUBLIC = 'BD9xRyGWBkRO6zuCNOmrduVAXfXuzQfm2cxVePxHOMJTPG6uLHQ9Q66jKq680hOmLXwfbDRMgXD6YumOaiuDPWE';
const REGION = 'southamerica-east1';

function hojeSaoPaulo() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
}
function contar(lista, hoje) {
  let feitos = 0, atrasadas = 0;
  (lista || []).forEach((x) => {
    if (!x.jornada || !Array.isArray(x.jornada.tarefas)) return;
    x.jornada.tarefas.forEach((t) => {
      if (t.arquivado || t.concluido || !t.dataAlvo || t.dataAlvo > hoje) return;
      feitos++;
      if (t.dataAlvo < hoje) atrasadas++;
    });
  });
  return { total: feitos, atrasadas };
}
function resumo(captacao, pacientes, hoje) {
  const l = contar(captacao.leads, hoje);
  const pa = contar(captacao.parcerias, hoje);
  const mmdd = hoje.slice(5);
  const aniversarios = (pacientes || []).filter((p) => p.nascimento && String(p.nascimento).slice(5) === mmdd).length;
  const total = l.total + pa.total + aniversarios;
  const partes = [];
  if (l.total) partes.push(l.total + (l.total === 1 ? ' ação de lead' : ' ações de leads'));
  if (pa.total) partes.push(pa.total + (pa.total === 1 ? ' de parceria' : ' de parcerias'));
  if (aniversarios) partes.push(aniversarios + (aniversarios === 1 ? ' aniversário' : ' aniversários'));
  const atrasadas = l.atrasadas + pa.atrasadas;
  return { total, corpo: partes.join(', ') + (atrasadas ? ' (' + atrasadas + ' atrasada' + (atrasadas > 1 ? 's' : '') + ')' : '') };
}

exports.pushDiario = onSchedule({
  schedule: '1 0 * * *', timeZone: 'America/Sao_Paulo', region: REGION, secrets: [VAPID_PRIVATE], timeoutSeconds: 120,
}, async () => {
  const db = admin.firestore();
  const [capSnap, pacSnap, subs] = await Promise.all([
    db.doc('crmData/captacao').get(), db.doc('crmData/patients').get(), db.collection('pushInscricoes').get(),
  ]);
  if (subs.empty) return;
  const r = resumo((capSnap.data() || {}).data || {}, (pacSnap.data() || {}).list || [], hojeSaoPaulo());
  if (!r.total) { logger.info('pushDiario: nada para hoje'); return; }
  webpush.setVapidDetails('mailto:contato@agcentral.com.br', VAPID_PUBLIC, VAPID_PRIVATE.value());
  const msg = JSON.stringify({ titulo: 'Você tem ' + r.total + (r.total === 1 ? ' item para hoje' : ' itens para hoje'), corpo: r.corpo, total: r.total });
  let ok = 0, removidas = 0;
  await Promise.all(subs.docs.map(async (d) => {
    try {
      await webpush.sendNotification(d.data().sub, msg);
      ok++;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) { await d.ref.delete(); removidas++; }
      else logger.warn('pushDiario: falha', e.statusCode);
    }
  }));
  logger.info('pushDiario: enviados ' + ok + ', removidas ' + removidas);
});
