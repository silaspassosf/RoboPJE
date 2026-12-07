import {
  PjeApiClient,
  extrairIdProcessoDaUrl,
  pjeClientPadrao,
} from '@/core/http/pje-client';
import { obterPartesPorPolo, obterPeritosProcesso } from '@/pje-api/processo';
import { injetarEstiloUnico } from '@/ui/dialog-kit';
import { mostrarToast } from '@/ui/toasts-e-progresso';
import {
  type DocCheckItem,
  encontrarElementoPorUid,
  filtrarDocsCheck,
  lerTimelineCheck,
  resolverElementoCheck,
  scrollElementoNaTimeline,
  selecionarDocTimeline,
} from './check';
import { extrairDocumentoApi } from './extrator-doc';

export interface NomeConferenciaAlvara {
  nome: string;
  papel: string;
}

export interface NomesConferenciaAlvara {
  ativos: NomeConferenciaAlvara[];
  passivos: NomeConferenciaAlvara[];
}

export interface AnaliseConteudoAlvara {
  ehFgtsSeguro: boolean;
  beneficiario: string | null;
  valor: string | null;
}

export interface ExtracaoBeneficiarioAlvara extends AnaliseConteudoAlvara {
  ok: boolean;
  erro: string | null;
}

export interface ClassificacaoBeneficiarioAlvara {
  conta: boolean;
  categoria: 'fgts_sd' | 'desconhecido' | 'orgao' | 'pagamento' | 'reclamada' | 'outro';
  motivo: string;
}

export interface ItemSaidaPgto extends DocCheckItem {
  _label: string;
  registrado: boolean;
  _semRegistro?: boolean;
  _benef: string | null;
  _motivo: string | null;
  _erroExtra: string | null;
  _valor: string | null;
}

export interface LogBeneficiarioPgto {
  uid: string;
  data: string;
  beneficiario: string | null;
  valor: string | null;
  categoria: string;
  conta: boolean;
  motivo: string;
  erro: string | null;
}

export interface ResultadoConferenciaAlvaras {
  ok: boolean;
  tudoRegistrado: boolean;
  numAlvaras: number;
  numMovs: number;
  numFora: number;
  pendentes: number;
  itens: ItemSaidaPgto[];
  logs: LogBeneficiarioPgto[];
}

export interface ConferirAlvarasOptions {
  idProcesso?: number | string | null;
  client?: PjeApiClient;
  renderDialog?: boolean;
}

const PG_ORGAOS =
  /(inss|instituto nacional do seguro social|\buniao\b|darf|\bgps\b|fazenda nacional|receita federal)/i;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const benefCache = new Map<string, ExtracaoBeneficiarioAlvara>();

export function limparCacheBeneficiariosPgto(): void {
  benefCache.clear();
}

function normNomePgto(s: unknown): string {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseMandadoPagamento(
  doc: Pick<DocCheckItem, 'texto' | 'desc'>,
): { nome: string; valor: string } | null {
  const t = `${doc.texto || ''} ${doc.desc || ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const mVal = t.match(/r\$\s*([\d.]+,\d{2})/i);
  if (!mVal?.[1]) return null;
  const nome = t
    .replace(/[()]/g, ' ')
    .replace(/r\$\s*[\d.,]+/gi, ' ')
    .replace(/^.*?\balvara\b/, ' ')
    .replace(/\b(siscondj|jt|certidao|mandado|pagamento|diverso)\b/g, ' ')
    .replace(/[-/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return { nome, valor: mVal[1] };
}

function nomeMatchPgto(
  nomeDesc: string,
  nomes: NomeConferenciaAlvara[],
): NomeConferenciaAlvara | null {
  const a = normNomePgto(nomeDesc);
  if (!a || a.length < 5) return null;
  for (const n of nomes) {
    const b = normNomePgto(n.nome);
    if (!b || b.length < 5) continue;
    if (a.includes(b) || b.includes(a)) return n;
  }
  return null;
}

function dataCurtaParaNum(d: string): number {
  const m = (d || '').match(/(\d{2})\/(\d{2})\/(\d{2})/);
  if (!m) return 0;
  return (
    Number.parseInt(m[3]!, 10) * 10000 +
    Number.parseInt(m[2]!, 10) * 100 +
    Number.parseInt(m[1]!, 10)
  );
}

function limparNomeExtraido(s: string): string {
  return String(s || '')
    .replace(/(?:nome\s+do\s+autor|cpf|cnpj|oab|pis|ctps|endere[cç]o)\b.*$/i, '')
    .replace(/\bou\s+seu\s+procurador.*$/i, '')
    .replace(/\ba\s+(levantar|receber|sacar)\b.*$/i, '')
    .replace(/\s{2,}.*$/, '')
    .replace(/^[\s,.:;\-]+|[\s,.:;\-]+$/g, '')
    .trim();
}

export function analisarConteudoAlvara(bruto: string): AnaliseConteudoAlvara {
  const texto = String(bruto || '').replace(/\u00a0/g, ' ');
  const norm = texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  const temFgtsOuSd =
    /alvara\s+para\s+saque\s+do\s+fgts/.test(norm) ||
    /recebimento\s+do\s+seguro[\s-]+desemprego/.test(norm) ||
    /saque\s+do\s+fgts/.test(norm) ||
    (/conta\s+vinculada\s+do\s+fgts/.test(norm) && /seguro[\s-]+desemprego/.test(norm)) ||
    (/libera[cç]ao\s+do\s+fgts|levantamento\s+do\s+fgts/.test(norm) &&
      !/deposito\s+judicial\s+trabalhista/.test(norm));

  let beneficiario: string | null = null;
  const padroesBenef = [
    /(?:^|\n)\s*benefici[áa]rio[s]?\s*\.+\s*:\s*([^\n]{3,110})/i,
    /(?:^|\n)\s*benefici[áa]rio[s]?\s*[:\-]\s*([^\n]{3,110})/i,
    /autorizo\s+o\(a\)\s+sr\(a\)\.?\s+([^\n]{3,140}?)(?=\s+(?:cpf|cnpj|ou\s+seu|a\s+levantar|a\s+receber|a\s+sacar)|\n|$)/i,
    /(?:^|\n)\s*favorecido\s*\.+\s*:\s*([^\n]{3,110})/i,
    /favorecido\s*[:\-]\s*([^\n]{3,110})/i,
    /em\s+favor\s+de\s+([^\n]{3,110}?)(?=\s+(?:cpf|cnpj|oab|,|\.)|\n|$)/i,
  ];
  for (const rx of padroesBenef) {
    const m = texto.match(rx);
    if (m?.[1]) {
      const limpo = limparNomeExtraido(m[1]);
      if (limpo.length >= 3 && !/^[\d./\-]+$/.test(limpo)) {
        beneficiario = limpo;
        break;
      }
    }
  }

  let valor: string | null = null;
  if (!temFgtsOuSd) {
    const padroesVal = [
      /(?:^|\n)\s*valor\s*\.+\s*:\s*(?:R\$\s*)?([\d.]+,\d{2})/i,
      /levantar\s+o\s+importe\s+de\s+R\$\s*([\d.]+,\d{2})/i,
      /valor\s+(?:total|l[ií]quido|principal|a\s+liberar)\s*[.\s]*[:\-]?\s*(?:R\$\s*)?([\d.]+,\d{2})/i,
      /R\$\s*([\d.]+,\d{2})/i,
    ];
    for (const rx of padroesVal) {
      const m = texto.match(rx);
      if (m?.[1]) {
        valor = m[1];
        break;
      }
    }
  }

  return { ehFgtsSeguro: temFgtsOuSd, beneficiario, valor };
}

export function classificarBeneficiarioAlvara(
  infoExt: AnaliseConteudoAlvara | null | undefined,
  nomesConf: NomesConferenciaAlvara,
): ClassificacaoBeneficiarioAlvara {
  const ativos = nomesConf.ativos || [];
  const passivos = nomesConf.passivos || [];
  const benef = infoExt?.beneficiario ?? null;

  if (infoExt?.ehFgtsSeguro) {
    return {
      conta: false,
      categoria: 'fgts_sd',
      motivo: 'Não é pagamento (FGTS / Seguro-Desemprego)',
    };
  }
  if (!benef) {
    return { conta: true, categoria: 'desconhecido', motivo: 'desconhecido' };
  }
  if (PG_ORGAOS.test(benef)) {
    return { conta: true, categoria: 'orgao', motivo: 'órgão (INSS/UNIÃO/DARF/GPS)' };
  }
  const quemAtivo = nomeMatchPgto(benef, ativos);
  if (quemAtivo) {
    return { conta: true, categoria: 'pagamento', motivo: quemAtivo.papel };
  }
  const quemPassivo = nomeMatchPgto(benef, passivos);
  if (quemPassivo) {
    return { conta: false, categoria: 'reclamada', motivo: 'Reclamada (não pagamento)' };
  }
  return { conta: false, categoria: 'outro', motivo: 'não listado no polo ativo' };
}

async function obterNomesConferencia(
  idProcesso: number,
  client: PjeApiClient,
): Promise<NomesConferenciaAlvara> {
  const ativos: NomeConferenciaAlvara[] = [];
  const passivos: NomeConferenciaAlvara[] = [];

  try {
    const partes = await obterPartesPorPolo(idProcesso, client);
    for (const p of partes.ativo) {
      if (p?.nome) ativos.push({ nome: p.nome, papel: 'Autor' });
      for (const r of p?.representantes ?? []) {
        if (r?.nome) ativos.push({ nome: r.nome, papel: 'Advogado do autor' });
      }
    }
    for (const p of partes.passivo) {
      if (p?.nome) passivos.push({ nome: p.nome, papel: 'Reclamada' });
      for (const r of p?.representantes ?? []) {
        if (r?.nome) passivos.push({ nome: r.nome, papel: 'Advogado da reclamada' });
      }
    }
  } catch {
    // ignore
  }

  try {
    const peritos = await obterPeritosProcesso(idProcesso, client);
    for (const p of peritos) {
      const nome =
        typeof p === 'string'
          ? p
          : p && typeof p === 'object'
            ? (p.nome ??
              p.nomePerito ??
              (p as { pessoa?: { nome?: string } }).pessoa?.nome ??
              '')
            : '';
      if (nome) ativos.push({ nome, papel: 'Perito' });
    }
  } catch {
    // ignore
  }

  return { ativos, passivos };
}

async function extrairBeneficiarioAlvara(
  alv: DocCheckItem,
  idProcesso: number,
  client: PjeApiClient,
): Promise<ExtracaoBeneficiarioAlvara> {
  const cached = benefCache.get(alv.id);
  if (cached) return cached;

  let res: ExtracaoBeneficiarioAlvara;
  try {
    const ext = await extrairDocumentoApi(alv.id, { idProcesso, client });
    if (ext.sucesso && ext.conteudo_bruto) {
      const analise = analisarConteudoAlvara(ext.conteudo_bruto);
      const achou = Boolean(analise.beneficiario || analise.ehFgtsSeguro);
      res = {
        beneficiario: analise.beneficiario,
        ehFgtsSeguro: analise.ehFgtsSeguro,
        valor: analise.valor,
        ok: achou,
        erro: achou ? null : 'beneficiário não encontrado no documento',
      };
    } else {
      res = {
        beneficiario: null,
        ehFgtsSeguro: false,
        valor: null,
        ok: false,
        erro: ext.erro || ext.aviso || 'extração sem conteúdo',
      };
    }
  } catch (e) {
    res = {
      beneficiario: null,
      ehFgtsSeguro: false,
      valor: null,
      ok: false,
      erro: e instanceof Error ? e.message : String(e),
    };
  }

  benefCache.set(alv.id, res);
  return res;
}

// ── Dialog de controle arrastável ───────────────────────────────

export function fecharDialogPgto(): void {
  document.getElementById('listaPgtoDialog')?.remove();
}

function tornarArrastavel(dlg: HTMLElement, handle: HTMLElement): void {
  let arrastando = false;
  let sx = 0;
  let sy = 0;
  let ox = 0;
  let oy = 0;

  const down = (e: PointerEvent) => {
    const target = e.target as Element | null;
    if (target?.closest('button, a, summary, input')) return;
    arrastando = true;
    sx = e.clientX;
    sy = e.clientY;
    const r = dlg.getBoundingClientRect();
    ox = r.left;
    oy = r.top;
    dlg.style.right = 'auto';
    dlg.style.bottom = 'auto';
    e.preventDefault();
  };
  const move = (e: PointerEvent) => {
    if (!arrastando) return;
    dlg.style.left = `${Math.max(4, Math.min(window.innerWidth - 80, ox + e.clientX - sx))}px`;
    dlg.style.top = `${Math.max(4, Math.min(window.innerHeight - 40, oy + e.clientY - sy))}px`;
  };
  const up = () => {
    arrastando = false;
  };

  handle.addEventListener('pointerdown', down);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);

  const obs = new MutationObserver(() => {
    if (!document.getElementById('listaPgtoDialog')) {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      obs.disconnect();
    }
  });
  if (document.documentElement) {
    obs.observe(document.documentElement, { childList: true, subtree: true });
  }
}

const PGTO_DIALOG_CSS = `
#listaPgtoDialog {
  position: fixed;
  bottom: 20px;
  left: 20px;
  z-index: 999999999;
  background: #fff;
  border-radius: 10px;
  box-shadow: 0 10px 40px rgba(0, 0, 0, .28);
  width: 620px;
  max-width: 95vw;
  max-height: 75vh;
  overflow: auto;
  font-family: sans-serif;
  font-size: 12px;
  color: #222;
  pointer-events: auto;
}
#listaPgtoDialog table {
  width: 100%;
  border-collapse: collapse;
}
`;

function renderDialogPgto(
  saidaPgto: ItemSaidaPgto[],
  st: {
    titulo: string;
    tudoRegistrado: boolean;
    numAlvaras: number;
    numMovs: number;
    numFora: number;
    pendentes: number;
  },
  logs: LogBeneficiarioPgto[],
): HTMLDivElement {
  injetarEstiloUnico('rp-processo-pgto', PGTO_DIALOG_CSS, document);
  fecharDialogPgto();
  const corBorda = st.tudoRegistrado ? '#28a745' : '#9c27b0';

  const dlg = document.createElement('div');
  dlg.id = 'listaPgtoDialog';
  dlg.setAttribute('data-pjetools-panel', 'true');
  dlg.style.cssText =
    `position:fixed;bottom:20px;left:20px;z-index:999999999;background:#fff;` +
    `border:2px solid ${corBorda};border-radius:10px;box-shadow:0 10px 40px rgba(0,0,0,.28);` +
    `width:620px;max-width:95vw;max-height:75vh;overflow:auto;font-family:sans-serif;font-size:12px;` +
    `color:#222;pointer-events:auto;`;

  const hdr = document.createElement('div');
  hdr.style.cssText =
    'position:sticky;top:0;background:#fff;border-bottom:1px solid #eee;' +
    'display:flex;align-items:center;gap:8px;padding:8px 12px;cursor:move;user-select:none;';
  const ttl = document.createElement('span');
  ttl.style.cssText = `font-weight:bold;font-size:13px;color:${corBorda};flex:1;`;
  ttl.textContent = st.titulo;
  const btnX = document.createElement('button');
  btnX.type = 'button';
  btnX.textContent = '✕';
  btnX.style.cssText =
    'background:#dc3545;color:#fff;border:none;border-radius:50%;width:22px;height:22px;cursor:pointer;';
  btnX.onclick = (e) => {
    e.stopPropagation();
    fecharDialogPgto();
  };
  hdr.append(ttl, btnX);
  dlg.appendChild(hdr);
  tornarArrastavel(dlg, hdr);

  const resumo = document.createElement('div');
  resumo.style.cssText = `padding:8px 12px;background:${st.tudoRegistrado ? '#e8f5e9' : '#fff8e1'};`;
  resumo.innerHTML =
    `<div style="font-weight:bold;margin-bottom:4px">` +
    `${st.tudoRegistrado ? '✅ Provavelmente tudo registrado' : '⚠️ Provavelmente falta registro'}` +
    `</div><div style="display:flex;flex-wrap:wrap;gap:12px">` +
    `<span>Alvarás (contam): <b>${st.numAlvaras}</b></span>` +
    `<span>Movimentos: <b>${st.numMovs}</b></span>` +
    `<span>Sem registro esperado: <b>${st.numFora}</b></span>` +
    `<span>Pendentes: <b>${st.pendentes}</b></span>` +
    `</div>`;
  dlg.appendChild(resumo);

  const tbl = document.createElement('table');
  tbl.style.cssText = 'width:100%;border-collapse:collapse;';
  const thead = document.createElement('thead');
  const trh = document.createElement('tr');
  for (const h of ['Data', 'Id', 'Beneficiário', 'Valor esperado', 'Situação']) {
    const th = document.createElement('th');
    th.style.cssText =
      'text-align:left;padding:5px 6px;border-bottom:2px solid #ddd;background:#fafafa;';
    th.textContent = h;
    trh.appendChild(th);
  }
  thead.appendChild(trh);
  tbl.appendChild(thead);

  const tbody = document.createElement('tbody');
  for (const d of saidaPgto) {
    const tr = document.createElement('tr');
    tr.style.cssText = 'border-top:1px solid #eee;cursor:pointer;';
    tr.style.backgroundColor = d.registrado
      ? '#e8f5e9'
      : d._semRegistro
        ? '#f0f0f0'
        : '#ffebee';

    const celulas = [
      d.data || '—',
      (d.id || '').slice(0, 8),
      '',
      d._valor ? `R$ ${d._valor}` : '—',
      d._label,
    ];
    celulas.forEach((tx, i) => {
      const td = document.createElement('td');
      td.style.cssText = 'padding:5px 6px;vertical-align:top;';
      if (i === 2) {
        const nome = document.createElement('div');
        nome.textContent = d._benef || '(não extraído)';
        nome.style.fontWeight = d._benef ? 'bold' : 'normal';
        const sub = document.createElement('div');
        sub.textContent =
          `${d._semRegistro ? '⚪ ' : ''}${d._motivo || ''}${d._erroExtra ? ` — ${d._erroExtra}` : ''}`;
        sub.style.cssText = 'color:#777;font-size:11px;';
        td.append(nome, sub);
      } else {
        td.textContent = String(tx ?? '');
      }
      tr.appendChild(td);
    });

    tr.title = 'Clique para focar e selecionar o documento na timeline';
    tr.onclick = (e) => {
      e.stopPropagation();
      void selecionarDocTimeline(d).catch(() => {
        const el = resolverElementoCheck(d) || encontrarElementoPorUid(d.id, d.idDoc);
        if (el) scrollElementoNaTimeline(el, false);
      });
    };
    tbody.appendChild(tr);
  }
  tbl.appendChild(tbody);
  dlg.appendChild(tbl);

  const det = document.createElement('details');
  det.style.cssText = 'margin:8px 12px 12px;';
  const sum = document.createElement('summary');
  sum.style.cursor = 'pointer';
  sum.textContent = `📜 Logs de extração (${logs.length})`;
  const pre = document.createElement('div');
  pre.style.cssText =
    'max-height:220px;overflow:auto;background:#f8f9fa;border:1px solid #e0e0e0;' +
    'border-radius:6px;padding:6px;font-family:monospace;font-size:11px;white-space:pre-wrap;';
  pre.textContent =
    logs
      .map(
        (l) =>
          `[${l.uid}] ${l.data || 's/ data'} | benef: ${l.beneficiario || '(não encontrado)'}` +
          ` | conta: ${l.conta ? 'sim' : 'não'} (${l.motivo})` +
          (l.erro ? ` | erro: ${l.erro}` : ''),
      )
      .join('\n') || '(nenhuma extração registrada)';
  det.append(sum, pre);
  dlg.appendChild(det);

  document.body.appendChild(dlg);
  return dlg;
}

// ── Conferência de Alvarás ──────────────────────────────────────

export async function executarConferirAlvaras(
  opts: ConferirAlvarasOptions = {},
): Promise<ResultadoConferenciaAlvaras> {
  const client = opts.client ?? pjeClientPadrao;
  const idProcesso = opts.idProcesso ? Number(opts.idProcesso) : extrairIdProcessoDaUrl();

  const btnMovimentos = document.getElementById('exibirMovimentos');
  if (btnMovimentos && btnMovimentos.getAttribute('aria-label') === 'Exibir movimentos.') {
    btnMovimentos.click();
    await sleep(1500);
  }

  const docs = await lerTimelineCheck({ idProcesso, client });
  const filtrados = filtrarDocsCheck(docs);
  const alvaras = filtrados.filter((d) => (d.tipo || '').toLowerCase() === 'alvarás' && d.data);

  if (alvaras.length === 0) {
    mostrarToast('Nenhum Alvará encontrado na timeline.', { tipo: 'info' });
    return {
      ok: true,
      tudoRegistrado: true,
      numAlvaras: 0,
      numMovs: 0,
      numFora: 0,
      pendentes: 0,
      itens: [],
      logs: [],
    };
  }

  const itensTimeline = Array.from(
    document.querySelectorAll<HTMLElement>('li.tl-item-container, .timeline-item'),
  );
  const movimentos = itensTimeline.filter((el) =>
    (el.textContent || '').includes('Efetuado o pagamento de'),
  );

  const nomesConf = idProcesso
    ? await obterNomesConferencia(idProcesso, client)
    : { ativos: [], passivos: [] };
  const nomesAtivos = nomesConf.ativos;

  const logs: LogBeneficiarioPgto[] = [];
  const classif = new Map<
    string,
    ClassificacaoBeneficiarioAlvara & {
      beneficiario: string | null;
      valor: string | null;
      erro: string | null;
    }
  >();

  for (const alv of alvaras) {
    const r = idProcesso
      ? await extrairBeneficiarioAlvara(alv, idProcesso, client)
      : {
          beneficiario: null,
          ehFgtsSeguro: false,
          valor: null,
          ok: false,
          erro: 'ID do processo ausente',
        };
    const c = classificarBeneficiarioAlvara(r, nomesConf);
    classif.set(alv.id, { ...c, beneficiario: r.beneficiario, valor: r.valor, erro: r.erro });
    logs.push({
      uid: alv.id,
      data: alv.data,
      beneficiario: r.beneficiario,
      valor: r.valor,
      categoria: c.categoria,
      conta: c.conta,
      motivo: c.motivo,
      erro: r.erro,
    });
  }

  const alvarasContam = alvaras.filter((a) => classif.get(a.id)?.conta);
  const alvarasFora = alvaras.filter((a) => !classif.get(a.id)?.conta);

  const mandados = docs
    .filter((d) => d.tipo === 'MandadoPagamento')
    .sort((a, b) => dataCurtaParaNum(a.data) - dataCurtaParaNum(b.data));
  const alvarasOrd = alvarasContam
    .slice()
    .sort((a, b) => dataCurtaParaNum(a.data) - dataCurtaParaNum(b.data));

  const valorEsperado = new Map<string, string>();
  for (const mand of mandados) {
    const parsed = parseMandadoPagamento(mand);
    if (!parsed || !parsed.nome || !parsed.valor) continue;
    if (!nomeMatchPgto(parsed.nome, nomesAtivos)) continue;
    const dMand = dataCurtaParaNum(mand.data);
    const alvo = alvarasOrd.find(
      (a) => !valorEsperado.has(a.id) && dataCurtaParaNum(a.data) >= dMand,
    );
    if (alvo) valorEsperado.set(alvo.id, parsed.valor);
  }

  const saidaPgto: ItemSaidaPgto[] = [];
  const elements = Array.from(
    document.querySelectorAll<HTMLElement>('li.tl-item-container, .timeline-item'),
  );

  for (const alv of alvaras) {
    let registrado = false;
    let elemAlv: HTMLElement | null = resolverElementoCheck(alv);
    if (!elemAlv && alv.parentId) {
      elemAlv = encontrarElementoPorUid(alv.parentId);
    }
    if (elemAlv && !elements.includes(elemAlv)) {
      elemAlv =
        elemAlv.closest<HTMLElement>('li.tl-item-container, .timeline-item') ?? elemAlv;
    }
    if (elemAlv) {
      const idx = elements.indexOf(elemAlv);
      if (idx !== -1) {
        for (let i = idx - 1; i >= Math.max(0, idx - 15); i--) {
          const txt = elements[i]?.textContent || '';
          if (txt.includes('Efetuado o pagamento de')) {
            registrado = true;
            break;
          }
        }
      }
    }

    const info = classif.get(alv.id);
    if (info && !info.conta) {
      let labelFora: string;
      if (info.categoria === 'fgts_sd') {
        labelFora = '⚪ Não é pagamento (FGTS / Seguro-Desemprego)';
      } else if (info.categoria === 'reclamada') {
        labelFora = '⚪ Reclamada — não pagamento';
      } else {
        labelFora = `⚪ Sem registro esperado (${info.motivo})`;
      }
      saidaPgto.push({
        ...alv,
        _label: labelFora,
        registrado: false,
        _semRegistro: true,
        _benef: info.beneficiario,
        _motivo: info.motivo,
        _erroExtra: info.erro,
        _valor: info.valor || null,
      });
      continue;
    }

    const valorEsp = valorEsperado.get(alv.id) || info?.valor || null;
    if (!registrado && valorEsp) {
      const digEsp = valorEsp.replace(/\D/g, '');
      registrado = movimentos.some((mv) => {
        const t = mv.textContent || '';
        return t.includes(valorEsp) || (digEsp.length > 0 && t.replace(/\D/g, '').includes(digEsp));
      });
    }

    saidaPgto.push({
      ...alv,
      _label: registrado
        ? valorEsp
          ? `🟢 Registrado — R$ ${valorEsp}`
          : '🟢 Alvará Registrado'
        : valorEsp
          ? `🔴 Pendente — esperado R$ ${valorEsp}`
          : '🔴 Alvará Pendente',
      registrado,
      _benef: info?.beneficiario ?? null,
      _motivo: info?.motivo ?? null,
      _erroExtra: info?.erro ?? null,
      _valor: valorEsp || null,
    });
  }

  const numAlvaras = alvarasContam.length;
  const numFora = alvarasFora.length;
  const numMovs = movimentos.length;
  const tudoRegistrado = numAlvaras <= numMovs;
  const pendentes = saidaPgto.filter((d) => !d.registrado && !d._semRegistro).length;
  const tituloPgto = tudoRegistrado
    ? `💸 Alvarás: ✅ ${numAlvaras} alvará(s) / ${numMovs} pagamento(s) — provavelmente tudo registrado`
    : `💸 Alvarás: ⚠️ ${numAlvaras} alvará(s) / ${numMovs} pagamento(s) — provavelmente falta registro`;

  if (opts.renderDialog !== false) {
    renderDialogPgto(
      saidaPgto,
      { titulo: tituloPgto, tudoRegistrado, numAlvaras, numMovs, numFora, pendentes },
      logs,
    );
  }

  mostrarToast(
    tudoRegistrado
      ? `✅ ${numAlvaras} alvará(s) × ${numMovs} pagamento(s) — provavelmente tudo registrado${numFora ? ` (${numFora} sem registro esperado)` : ''}`
      : `⚠️ ${numAlvaras} alvará(s) × ${numMovs} pagamento(s) — provavelmente falta(m) ${numAlvaras - numMovs} registro(s)${numFora ? ` (${numFora} sem registro esperado)` : ''}`,
    { tipo: tudoRegistrado ? 'sucesso' : 'erro', duracaoMs: 5000 },
  );

  return {
    ok: true,
    tudoRegistrado,
    numAlvaras,
    numMovs,
    numFora,
    pendentes,
    itens: saidaPgto,
    logs,
  };
}
