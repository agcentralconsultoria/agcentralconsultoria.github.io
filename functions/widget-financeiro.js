// Ponte do widget "Meu Caixa" (iPhone do Angelo) com a aba Financeiro.
//
// Como o acesso funciona (nenhuma chave fica escrita no widget nem neste repositorio):
// 1. O widget pede um pareamento e recebe uma chave sorteada (guardada so no iPhone)
//    e um codigo de 6 numeros, valido por 10 minutos.
// 2. O Angelo digita o codigo em Financeiro > Conectar widget, ja logado com senha e
//    Google Authenticator. So ai a chave passa a valer.
// 3. Aqui fica so a impressao digital (SHA-256) da chave. "Desconectar" apaga todas.
// O widget so le o resumo do Financeiro e os nomes dos pacientes, e so cria ou apaga
// lancamento que ele mesmo criou. Nunca altera lancamento feito no CRM.
const { onRequest } = require('firebase-functions/v2/https');
const crypto = require('crypto');
const logger = require('firebase-functions/logger');
const admin = require('firebase-admin');

const REGION = 'southamerica-east1';
const ADMIN_UID = 'uLicObTjbnZS5D3uIRKHLFlxhcO2';
const COLECAO = 'widgetAcessos';
const VALIDADE_MS = 10 * 60 * 1000;
const MAX_PENDENTES = 20;
const MAX_CENTAVOS = 99999999;
const DIA_MS = 86400000;
// as mesmas do CRM, pra quando a lista ainda nao foi gravada
const CATEGORIAS_SAIDA = ['Aluguel', 'Marketing', 'Equipamento', 'Assinaturas/Software', 'Impostos', 'Outro'];
const categoriasSaida = (data) => (Array.isArray(data.categoriasSaida) && data.categoriasSaida.length ? data.categoriasSaida : CATEGORIAS_SAIDA).slice();

const digital = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const centavos = (v) => Math.round((Number(v) || 0) * 100);
const portador = (req) => { const h = req.get('Authorization') || ''; return h.startsWith('Bearer ') ? h.slice(7).trim() : ''; };

class Recusa extends Error { constructor(status, msg) { super(msg); this.status = status; } }

async function exigirAdmin(req) {
  let d = null;
  try { d = await admin.auth().verifyIdToken(portador(req), true); } catch (err) { throw new Recusa(401, 'Sessão expirada. Entre de novo.'); }
  if (d.uid !== ADMIN_UID) throw new Recusa(403, 'Só o administrador pode fazer isso.');
  if (!d.firebase || d.firebase.sign_in_second_factor !== 'totp') throw new Recusa(403, 'Entre com o código do Google Authenticator.');
}

// 'ok' | 'pendente' | 'invalido'
async function situacao(db, chave) {
  if (!/^[\w-]{40,60}$/.test(chave)) return 'invalido';
  const s = await db.collection(COLECAO).doc(digital(chave)).get();
  if (!s.exists) return 'invalido';
  const a = s.data();
  if (a.aprovado === true) return 'ok';
  return a.expiraEm > Date.now() ? 'pendente' : 'invalido';
}

function validarItem(i) {
  const bruto = Number(i && i.bruto), liquido = Number(i && i.liquido);
  const ok = i && /^w[\w-]{6,40}$/.test(String(i.wid)) && (i.tipo === 'entrada' || i.tipo === 'saida')
    && Number.isInteger(bruto) && bruto > 0 && bruto <= MAX_CENTAVOS
    && Number.isInteger(liquido) && liquido > 0 && liquido <= bruto
    && /^\d{4}-\d{2}-\d{2}$/.test(String(i.data)) && typeof i.nome === 'string' && i.nome.trim() && i.nome.length <= 120
    && (i.categoria === undefined || (typeof i.categoria === 'string' && i.categoria.length <= 40));
  if (!ok) throw new Recusa(400, 'Lançamento inválido.');
}

// Funcao pura: aplica o que veio do widget na lista do CRM. Reenvio do mesmo wid nao duplica.
function aplicar(data, pacientes, itens, remover, agora) {
  const lista = Array.isArray(data.lancamentos) ? data.lancamentos.slice() : [];
  const fora = new Set(remover.map(String));
  const apagados = lista.filter((l) => l.origem === 'widget' && fora.has(l.wid));
  const nova = lista.filter((l) => apagados.indexOf(l) === -1);
  const criados = [], catsSaida = categoriasSaida(data);
  // id pelo relogio: nao colide com um lancamento feito ao mesmo tempo num CRM aberto (que usa maior id + 1)
  let id = nova.reduce((m, l) => Math.max(m, Number(l.id) || 0), agora);
  itens.forEach((i) => {
    if (fora.has(i.wid) || nova.some((l) => l.wid === i.wid)) return;
    const saida = i.tipo === 'saida', nome = i.nome.trim();
    const cats = saida ? catsSaida : data.categoriasEntrada || [];
    const pedida = saida ? String(i.categoria || '').trim() : '';
    let cat = cats.find((c) => String(c).toLowerCase() === (pedida || nome).toLowerCase());
    if (pedida && !cat) { cat = pedida; catsSaida.push(cat); } // categoria criada no widget entra na lista do CRM
    const pac = saida || i.pacienteId === null || i.pacienteId === undefined ? null : pacientes.find((p) => String(p.id) === String(i.pacienteId));
    id += 1;
    const l = {
      id, tipo: i.tipo, categoria: cat || (saida && cats.indexOf('Outro') !== -1 ? 'Outro' : ''),
      descricao: pac ? pac.nome : nome, data: i.data, formaPagamento: '',
      valorBruto: i.bruto / 100, valorLiquido: (saida ? i.bruto : i.liquido) / 100,
      pacienteId: pac ? pac.id : null, origem: 'widget', wid: i.wid,
    };
    nova.push(l); criados.push(l);
  });
  return { nova, criados, apagados, catsSaida };
}

// Funcao pura: o que o widget mostra. Valores em centavos.
function resumo(lancamentos, pacientes, categorias, mes, hoje) {
  const t = [0, 0, 0];
  lancamentos.forEach((l) => {
    if (String(l.data || '').slice(0, 7) !== mes) return;
    const bruto = centavos(l.valorBruto);
    if (l.tipo === 'saida') t[2] += bruto;
    else { t[0] += bruto; t[1] += l.valorLiquido === undefined || l.valorLiquido === null ? bruto : centavos(l.valorLiquido); }
  });
  const corte = new Date(new Date(hoje + 'T12:00:00Z').getTime() - 60 * DIA_MS).toISOString().slice(0, 10);
  const ultimos = lancamentos.filter((l) => l.data && l.data <= hoje).map((l, n) => ({ l, n }))
    .sort((a, b) => String(b.l.data).localeCompare(String(a.l.data)) || b.n - a.n).slice(0, 40)
    .map(({ l }) => ({ id: l.wid || 'c' + l.id, meu: l.origem === 'widget', tipo: l.tipo, data: l.data, bruto: centavos(l.valorBruto),
      liquido: centavos(l.tipo === 'saida' || l.valorLiquido === undefined || l.valorLiquido === null ? l.valorBruto : l.valorLiquido),
      nome: String(l.descricao || l.categoria || (l.tipo === 'saida' ? 'Saída' : 'Entrada')).slice(0, 60) }));
  return { status: 'ok', mes, totais: t, ultimos, categorias,
    pacientes: pacientes.filter((p) => p.nome && (!p.vencimento || p.vencimento >= corte)).map((p) => ({ id: p.id, nome: String(p.nome).slice(0, 60) }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).slice(0, 80) };
}

const hojeBrasil = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

exports.widgetFinanceiro = onRequest({ region: REGION, timeoutSeconds: 30, memory: '256MiB', maxInstances: 5 }, async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.set('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') { res.status(204).send(''); return; }
  const db = admin.firestore(), acessos = db.collection(COLECAO), b = req.body || {};
  const finRef = db.doc('crmData/financeiro'), pacRef = db.doc('crmData/patients');
  const lista = (s) => (s.exists && Array.isArray(s.data().list) ? s.data().list : []);
  try {
    if (req.method === 'POST' && b.acao === 'parear') {
      const pend = await acessos.where('aprovado', '==', false).limit(200).get();
      const agora = Date.now(), vivos = [];
      await Promise.all(pend.docs.map((d) => { if (d.data().expiraEm > agora) { vivos.push(d.data().codigo); return null; } return d.ref.delete(); }));
      if (vivos.length >= MAX_PENDENTES) throw new Recusa(429, 'Muitos pedidos. Tente em 10 minutos.');
      let codigo;
      do { codigo = String(crypto.randomInt(0, 1000000)).padStart(6, '0'); } while (vivos.indexOf(codigo) !== -1);
      const chave = crypto.randomBytes(32).toString('base64url');
      await acessos.doc(digital(chave)).set({ codigo, aprovado: false, criadoEm: agora, expiraEm: agora + VALIDADE_MS });
      res.json({ chave, codigo, expiraEm: agora + VALIDADE_MS });
      return;
    }
    if (req.method === 'POST' && b.acao === 'aprovar') {
      await exigirAdmin(req);
      const pend = await acessos.where('aprovado', '==', false).limit(200).get();
      const alvo = pend.docs.filter((d) => d.data().codigo === String(b.codigo || '').replace(/\D/g, '') && d.data().expiraEm > Date.now());
      if (alvo.length !== 1) throw new Recusa(404, 'Código não encontrado ou vencido. Gere outro no widget.');
      await alvo[0].ref.update({ aprovado: true, aprovadoEm: Date.now(), codigo: '' });
      res.json({ ok: true });
      return;
    }
    if (req.method === 'POST' && b.acao === 'desconectar') {
      await exigirAdmin(req);
      const todos = await acessos.limit(400).get();
      await Promise.all(todos.docs.map((d) => d.ref.delete()));
      res.json({ ok: true });
      return;
    }
    if (req.method !== 'GET' && b.acao !== 'lancar') throw new Recusa(400, 'Pedido inválido.');
    const st = await situacao(db, portador(req));
    if (st !== 'ok') { res.json({ status: st }); return; }
    const hoje = hojeBrasil(), mes = hoje.slice(0, 7);
    if (req.method === 'GET') {
      const [f, p] = await Promise.all([finRef.get(), pacRef.get()]);
      const data = (f.exists && f.data().data) || {};
      res.json(resumo(data.lancamentos || [], lista(p), categoriasSaida(data), mes, hoje));
      return;
    }
    const itens = Array.isArray(b.itens) ? b.itens : [], remover = Array.isArray(b.remover) ? b.remover : [];
    if (itens.length > 100 || remover.length > 100) throw new Recusa(400, 'Pedido inválido.');
    itens.forEach(validarItem);
    const saida = await db.runTransaction(async (tx) => {
      const f = await tx.get(finRef), p = await tx.get(pacRef);
      const data = Object.assign({}, (f.exists && f.data().data) || {}), pacientes = lista(p);
      const r = aplicar(data, pacientes, itens, remover, Date.now());
      if (r.criados.length || r.apagados.length) {
        data.lancamentos = r.nova;
        data.categoriasSaida = r.catsSaida;
        tx.set(finRef, { data }, { merge: true });
        const log = (acao, l) => tx.create(db.collection('auditoria').doc(), { em: Date.now(), uid: ADMIN_UID, usuario: 'Angelo Garcia (widget)', funcionario: false,
          tabela: 'Financeiro · lancamentos', acao, registroId: String(l.id), registroNome: l.descricao, antes: acao === 'exclusao' ? l : {}, depois: acao === 'exclusao' ? {} : l });
        r.criados.forEach((l) => log('criacao', l));
        r.apagados.forEach((l) => log('exclusao', l));
      }
      return resumo(r.nova, pacientes, r.catsSaida, mes, hoje);
    });
    res.json(saida);
  } catch (err) {
    if (err instanceof Recusa) { res.status(err.status).json({ erro: err.message }); return; }
    logger.error('widgetFinanceiro falhou', err);
    res.status(500).json({ erro: 'Não foi possível agora. Tente de novo.' });
  }
});
