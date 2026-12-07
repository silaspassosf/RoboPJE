import { obterSenhaSisbBridge } from '@/core/bridge/companion-client';
import {
  PjeApiClient,
  extrairIdProcessoDaUrl,
  normalizarTexto,
  pjeClientPadrao,
} from '@/core/http/pje-client';
import { secureStorage, storage } from '@/core/storage/store';
import { resolverIdOrgaoJulgador } from '@/pje-api/gigs';
import { obterDadosProcesso, obterPartes, type ParteProcesso } from '@/pje-api/processo';
import { mostrarToast } from '@/ui/toasts-e-progresso';
import {
  copiarHtmlSisbajud,
  decodificarJwtSisbajud,
  obterTokenSisbajudValido,
  requisitarApiSisbajud,
  tokenSisbajudExpirado,
} from './tab-bridge';

const BASE_V1 = 'https://sisbajud.pdpj.jus.br/v1';
const BASE_V2 = 'https://sisbajud.pdpj.jus.br/v2';
const CHAVE_JUIZ = 'pjetools_sisbajud_juiz_cpf';
const CHAVE_SENHA = 'pjeplus_sisb_senha';
const CHAVE_PROT = 'pjetools_sisbajud_chave_prot';
const JUIZ_PADRAO_TERMO = 'otavio augusto';
const CODIGO_ORGAO_PADRAO = '30006';

const P_STYLE =
  'class="corpo" style="font-size:12pt;line-height:1.5;margin-left:0 !important;' +
  'text-align:justify !important;text-indent:4.5cm;"';

export interface AdvogadoReqDados {
  nome: string;
  cpfcnpj: string;
  docFormatado: string;
  oab: string;
}

export interface ParteReqDados {
  nome: string;
  cpfcnpj: string;
  docFormatado: string;
  advogados?: AdvogadoReqDados[];
}

export interface DadosProcessoReqDados {
  idProc: number;
  numero: string;
  autor: { nome: string; cpfcnpj: string };
  passivos: ParteReqDados[];
  ativos: ParteReqDados[];
}

export interface ContaRelacionamentoSisbajud {
  agencia?: string;
  numeroConta?: string;
  cnpjInstituicaoFinanceira?: string;
  nomeInstituicaoFinanceira?: string;
  relacionamentoCCS?: unknown;
  ativo: boolean;
}

export interface PessoaPesquisadaReqDados {
  cpfCnpjPessoaPesquisada: string;
  nomePessoaPesquisada: string;
  tipoPessoaPesquisada: 1 | 2;
  contas: ContaRelacionamentoSisbajud[];
}

export interface ExecutarReqDadosInput {
  dadosProc: DadosProcessoReqDados;
  partesSelecionadas: ParteReqDados[];
  solicitaEndereco?: boolean;
  solicitaSaldo?: boolean;
  solicitaSaldoConsolidado?: boolean;
  solicitaRelacao?: boolean;
  solicitaContaEncerrada?: boolean;
  juizCpf: string;
  juizNome: string;
  codigoOrgao?: string;
  chaveProtocolo?: string;
  client?: PjeApiClient;
  onStatus?: (msg: string) => void;
}

export interface ExecutarReqDadosResultado {
  ok: true;
  codigoMinuta: string | number;
  protocolo: string;
  gigsObs: string;
  gigsOk: boolean;
  html: string;
  textoPlano: string;
  pesquisadas: PessoaPesquisadaReqDados[];
  semRelacionamento: string[];
}

function digitos(v: unknown): string {
  return String(v ?? '').replace(/\D/g, '');
}

function fmtDoc(doc: unknown): string {
  const d = digitos(doc);
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  return String(doc ?? '').trim();
}

function esc(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function normalizarParte(p: ParteProcesso): ParteReqDados {
  const doc = digitos(p.documento ?? p.cpf ?? p.cnpj ?? '');
  const repsRaw = Array.isArray(p.representantes) ? p.representantes : [];
  const advs: AdvogadoReqDados[] = [];
  const seenAdv = new Set<string>();
  for (const r of repsRaw) {
    if (!r || typeof r !== 'object') continue;
    const dAdv = digitos(r.documento ?? r.cpf ?? '');
    const nAdv = String(r.nome ?? '').trim();
    if (!nAdv || !dAdv || seenAdv.has(dAdv)) continue;
    seenAdv.add(dAdv);
    advs.push({
      nome: nAdv,
      cpfcnpj: dAdv,
      docFormatado: fmtDoc(dAdv),
      oab: String(r.numeroOab ?? '').trim(),
    });
  }
  return {
    nome: String(p.nome ?? '').trim(),
    cpfcnpj: doc,
    docFormatado: fmtDoc(doc),
    advogados: advs,
  };
}

async function carregarDadosProcessoPje(
  idProcesso: number,
  client: PjeApiClient,
): Promise<DadosProcessoReqDados> {
  const [proc, partes] = await Promise.all([
    obterDadosProcesso(idProcesso, client),
    obterPartes(idProcesso, client),
  ]);
  const ativosRaw = Array.isArray(partes.ATIVO) ? partes.ATIVO : [];
  const passivosRaw = Array.isArray(partes.PASSIVO) ? partes.PASSIVO : [];

  const autor0 = ativosRaw[0];
  const docAutor = digitos(autor0?.documento ?? autor0?.cpf ?? autor0?.cnpj ?? '');

  return {
    idProc: idProcesso,
    numero: String(proc.numero ?? (proc.numeroProcesso as string | undefined) ?? '').trim(),
    autor: { nome: String(autor0?.nome ?? '').trim(), cpfcnpj: docAutor },
    passivos: passivosRaw.map(normalizarParte).filter((p) => Boolean(p.nome && p.cpfcnpj)),
    ativos: ativosRaw.map(normalizarParte).filter((p) => Boolean(p.nome && p.cpfcnpj)),
  };
}

async function obterSenhaSisbajudReqDados(): Promise<{ senha: string; origem: string }> {
  try {
    const res = await obterSenhaSisbBridge();
    if (res.ok && res.senha) {
      return { senha: res.senha, origem: res.origem === 'keyring' ? 'bridge/env' : 'tampermonkey' };
    }
  } catch {
    // Fallback direto
  }
  const salva = String(
    secureStorage.get<string>(CHAVE_SENHA, '') ||
      secureStorage.get<string>('BP_PASS', '') ||
      secureStorage.get<string>('sisbajud_senha', '') ||
      secureStorage.get<string>(CHAVE_PROT, '') ||
      '',
  ).trim();
  return salva ? { senha: salva, origem: 'tampermonkey' } : { senha: '', origem: '' };
}

interface JuizSisbajud {
  cpf?: string;
  nome?: string;
}

async function obterJuizesEOrgao(token: string): Promise<{
  juizes: JuizSisbajud[];
  juizPadrao: JuizSisbajud | null;
  codigoOrgao: string;
}> {
  const jwt = decodificarJwtSisbajud(token) ?? {};
  const cpfOp = digitos(jwt.preferred_username ?? jwt.cpf ?? jwt.sub ?? '');
  const urlJuiz = `${BASE_V1}/delegacao-protocolizacao/ativa/juiz${cpfOp ? `?cpfAssessor=${cpfOp}` : ''}`;
  const rJuiz = await requisitarApiSisbajud<JuizSisbajud[] | { content?: JuizSisbajud[] }>({
    method: 'GET',
    url: urlJuiz,
    token,
    priorizarAba: true,
  }).catch(() => ({ ok: false, status: 0, text: '', data: null }));

  const data = rJuiz.data;
  const juizes: JuizSisbajud[] = Array.isArray(data)
    ? data
    : data && Array.isArray(data.content)
      ? data.content
      : [];
  const juizSalvo = digitos(storage.get<string>(CHAVE_JUIZ, ''));
  const juizPadrao =
    (juizSalvo ? juizes.find((j) => digitos(j.cpf) === juizSalvo) : undefined) ??
    juizes.find((j) => normalizarTexto(j.nome).includes(JUIZ_PADRAO_TERMO)) ??
    juizes[0] ??
    null;

  return { juizes, juizPadrao, codigoOrgao: CODIGO_ORGAO_PADRAO };
}

function extrairProtocoloDeObj(obj: unknown): string {
  if (!obj) return '';
  if (Array.isArray(obj)) {
    for (const item of obj) {
      const p = extrairProtocoloDeObj(item);
      if (p) return p;
    }
    return '';
  }
  if (typeof obj === 'object') {
    const rec = obj as Record<string, unknown>;
    const campos = [
      'protocolo',
      'numeroProtocolo',
      'codigoProtocolo',
      'numero_protocolo',
      'protocoloOrdem',
    ];
    for (const k of campos) {
      const v = rec[k];
      if (v && String(v).trim()) return String(v).trim();
    }
    if (rec.content) {
      const pc = extrairProtocoloDeObj(rec.content);
      if (pc) return pc;
    }
    if (rec.resultado) {
      const pr = extrairProtocoloDeObj(rec.resultado);
      if (pr) return pr;
    }
  }
  const m = String(typeof obj === 'string' ? obj : JSON.stringify(obj)).match(/\b(20\d{12,20})\b/);
  return m?.[1] ?? '';
}

function montarRelatorioHtml(params: {
  numero: string;
  protocolo: string;
  itensReq: string[];
  pesquisadas: PessoaPesquisadaReqDados[];
  semRelacionamento: string[];
}): { html: string; textoPlano: string } {
  const titulo = 'Dados da Requisição de Informações (SISBAJUD):';
  const linhas: string[] = [
    `<p ${P_STYLE}><strong>${esc(titulo)}</strong></p>`,
    `<p ${P_STYLE}>Número do processo: <strong>${esc(params.numero)}</strong></p>`,
    `<p ${P_STYLE}>Protocolo: <strong>${esc(params.protocolo || '')}</strong></p>`,
    `<p ${P_STYLE}>Informações requisitadas: <strong>${esc(params.itensReq.join(', '))}</strong></p>`,
    `<p ${P_STYLE}><strong>Partes pesquisadas:</strong></p>`,
  ];
  for (const pp of params.pesquisadas) {
    const df = fmtDoc(pp.cpfCnpjPessoaPesquisada);
    linhas.push(
      `<p ${P_STYLE}><strong>${esc(pp.nomePessoaPesquisada)}${df ? ` - ${esc(df)}` : ''}</strong></p>`,
    );
  }
  linhas.push(`<p ${P_STYLE}>Notas:</p>`);
  linhas.push(`<p ${P_STYLE}>-Por padrão é consultado CNPJ raiz.</p>`);
  if (params.semRelacionamento.length) {
    linhas.push(
      `<p ${P_STYLE}>-Excluída(s) da ordem por não ter relacionamento bancário: ${esc(params.semRelacionamento.join(', '))}</p>`,
    );
  }
  const html = linhas.join('');
  let textoPlano = html.replace(/<[^>]+>/g, '\n');
  if (typeof document !== 'undefined') {
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    textoPlano = Array.from(tmp.querySelectorAll('p'))
      .map((p) => (p.textContent ?? '').trim())
      .join('\n');
  }
  return { html, textoPlano };
}

function calcularDataPrazoDiasUteis(dias: number): string {
  const d = new Date();
  let restantes = Math.max(1, dias);
  while (restantes > 0) {
    d.setDate(d.getDate() + 1);
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6) restantes--;
  }
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T23:59:59`;
}

async function criarAtividadeGigsPrazo2(
  idProcesso: number,
  observacao: string,
  client: PjeApiClient,
): Promise<boolean> {
  try {
    const idOrgaoJulgador = await resolverIdOrgaoJulgador(idProcesso, client);
    let idTipoAtividade = 1;
    try {
      const resTipos = await client.request<Array<{ id?: number; descricao?: string; nome?: string }>>(
        '/pje-gigs-api/api/tiposatividades',
      );
      const lista = Array.isArray(resTipos.data) ? resTipos.data : [];
      const achado =
        lista.find((t) => normalizarTexto(t.descricao ?? t.nome ?? '').includes('prazo')) ??
        lista[0];
      if (achado?.id) idTipoAtividade = Number(achado.id);
    } catch {
      // Fallback id 1
    }

    await client.request('/pje-gigs-api/api/atividade', {
      method: 'POST',
      body: {
        idProcesso: Number(idProcesso),
        tipoAtividade: { id: idTipoAtividade },
        tipoDiaPrazo: 'U',
        quantidadeDiasPrazo: 2,
        dataPrazo: calcularDataPrazoDiasUteis(2),
        observacao,
        destaque: false,
        reabrir: false,
        idOrgaoJulgador,
      },
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Executa a Requisição de Informações SISBAJUD (`tipoOrdem: 2`) 100% via API:
 * consulta relacionamentos bancários, salva minuta, protocola com senha, cria GIGS `xs inff {protocolo}`
 * e copia o relatório HTML ao clipboard.
 */
export async function executarRequisicaoDadosSisbajud(
  input: ExecutarReqDadosInput,
): Promise<ExecutarReqDadosResultado> {
  const {
    dadosProc,
    partesSelecionadas,
    solicitaEndereco = true,
    solicitaSaldo = false,
    solicitaSaldoConsolidado = true,
    solicitaRelacao = false,
    solicitaContaEncerrada = false,
    juizCpf,
    juizNome,
    codigoOrgao = CODIGO_ORGAO_PADRAO,
    chaveProtocolo = '',
    client = pjeClientPadrao,
    onStatus,
  } = input;

  const st = (m: string) => onStatus?.(m);

  const token = await obterTokenSisbajudValido(1800);
  if (!token) {
    throw new Error('Token SISBAJUD ausente. Abra o SISBAJUD logado em outra aba e tente novamente.');
  }
  if (tokenSisbajudExpirado(token)) {
    throw new Error('Token SISBAJUD expirado. Atualize/reabra a aba do SISBAJUD para renovar o login.');
  }

  const jwt = decodificarJwtSisbajud(token) ?? {};
  const cpfOperador = digitos(jwt.preferred_username ?? jwt.cpf ?? jwt.sub ?? '');
  const nomeOperador = String(jwt.name ?? jwt.nome ?? 'Operador').trim();
  if (!cpfOperador) {
    throw new Error('CPF do operador não identificado no token SISBAJUD.');
  }
  if (!partesSelecionadas.length) {
    throw new Error('Selecione ao menos uma parte.');
  }
  if (!solicitaEndereco && !solicitaSaldo && !solicitaRelacao) {
    throw new Error('Selecione ao menos um tipo de informação (Endereços, Saldo ou Agências/Contas).');
  }

  st(`Consultando relacionamentos bancários (${partesSelecionadas.length} parte(s))...`);
  const pessoasPesquisadas: PessoaPesquisadaReqDados[] = [];
  const semRelacionamento: string[] = [];
  const errosRelacionamento: string[] = [];

  for (const p of partesSelecionadas) {
    const doc = digitos(p.cpfcnpj);
    const chaves = doc.length === 14 ? [doc.slice(0, 8), doc] : [doc];
    let contasRaw: Array<Record<string, unknown>> = [];
    let erroHttpParte = '';

    for (const chaveRel of chaves) {
      const urlRel = `${BASE_V1}/relacionamento/ativo/${chaveRel}?cpfUsuarioSolicitante=${cpfOperador}`;
      const rRel = await requisitarApiSisbajud<{
        contas?: Array<Record<string, unknown>>;
        relacionamentos?: Array<Record<string, unknown>>;
      }>({
        method: 'GET',
        url: urlRel,
        token,
        priorizarAba: true,
      });

      if (rRel.status === 401 || rRel.status === 403) {
        throw new Error(
          `Sessão SISBAJUD expirada ou sem permissão (HTTP ${rRel.status}). Atualize (F5) a aba do SISBAJUD e tente novamente.`,
        );
      }
      if (rRel.ok && rRel.data && typeof rRel.data === 'object') {
        const listaC = Array.isArray(rRel.data.contas)
          ? rRel.data.contas
          : Array.isArray(rRel.data.relacionamentos)
            ? rRel.data.relacionamentos
            : [];
        if (listaC.length > 0) {
          contasRaw = listaC;
          erroHttpParte = '';
          break;
        }
      } else if (rRel.status >= 400 && rRel.status !== 404) {
        erroHttpParte = `HTTP ${rRel.status}: ${rRel.text.slice(0, 140)}`;
      }
    }

    if (erroHttpParte && !contasRaw.length) {
      errosRelacionamento.push(`${p.nome} (${erroHttpParte})`);
      continue;
    }
    if (!contasRaw.length) {
      semRelacionamento.push(p.nome);
      continue;
    }

    const contas: ContaRelacionamentoSisbajud[] = contasRaw.map((c) => ({
      agencia: typeof c.agencia === 'string' ? c.agencia : undefined,
      numeroConta: typeof c.numeroConta === 'string' ? c.numeroConta : undefined,
      cnpjInstituicaoFinanceira:
        typeof c.cnpjInstituicaoFinanceira === 'string' ? c.cnpjInstituicaoFinanceira : undefined,
      nomeInstituicaoFinanceira:
        typeof c.nomeInstituicaoFinanceira === 'string' ? c.nomeInstituicaoFinanceira : undefined,
      relacionamentoCCS: c.relacionamentoCCS,
      ativo: c.ativo !== false,
    }));

    pessoasPesquisadas.push({
      cpfCnpjPessoaPesquisada: doc,
      nomePessoaPesquisada: p.nome,
      tipoPessoaPesquisada: doc.length === 11 ? 1 : 2,
      contas,
    });
  }

  if (!pessoasPesquisadas.length) {
    if (errosRelacionamento.length) {
      throw new Error(`Erro ao consultar relacionamentos no SISBAJUD: ${errosRelacionamento.join('; ')}`);
    }
    throw new Error('Nenhuma parte selecionada possui relacionamento bancário ativo.');
  }

  st('Salvando minuta de Requisição de Informações via API...');
  let cpfAutorEfetivo = digitos(dadosProc.autor?.cpfcnpj);
  let nomeAutorEfetivo = String(dadosProc.autor?.nome ?? '').trim();
  const docsPesquisados = new Set(pessoasPesquisadas.map((pp) => digitos(pp.cpfCnpjPessoaPesquisada)));

  if (cpfAutorEfetivo && docsPesquisados.has(cpfAutorEfetivo)) {
    const recSubst =
      dadosProc.passivos.find((r) => digitos(r.cpfcnpj) && !docsPesquisados.has(digitos(r.cpfcnpj))) ??
      dadosProc.passivos[0];
    if (recSubst && digitos(recSubst.cpfcnpj)) {
      cpfAutorEfetivo = digitos(recSubst.cpfcnpj);
      nomeAutorEfetivo = String(recSubst.nome ?? '').trim();
    }
  }

  const payload = {
    ordemSigilosa: false,
    cpfUsuarioOperador: cpfOperador,
    nomeUsuarioOperador: nomeOperador,
    tipoOrdem: 2,
    nomeTribunal: 'Tribunal Regional do Trabalho da 2ª Região',
    codProcesso: dadosProc.numero,
    tipoAcao: 1,
    cpfCnpjAutor: cpfAutorEfetivo,
    nomeAutor: nomeAutorEfetivo,
    codJuiz: digitos(juizCpf),
    nomeJuiz: String(juizNome || '').trim(),
    codAssessor: cpfOperador,
    nomeAssessor: nomeOperador,
    codigoOrgaoCnj: String(codigoOrgao || '').trim(),
    solicitaEndereco: Boolean(solicitaEndereco),
    solicitaSaldo: Boolean(solicitaSaldo),
    solicitaSaldoConsolidado: Boolean(solicitaSaldo && solicitaSaldoConsolidado),
    valorLimiteSaldo: null,
    solicitaRelacao: Boolean(solicitaRelacao),
    solicitaContaEncerrada: Boolean(solicitaContaEncerrada),
    pessoasPesquisadas,
  };

  const rSave = await requisitarApiSisbajud<{
    codigoMinuta?: string | number;
    hashControleEntidade?: string;
  }>({
    method: 'POST',
    url: `${BASE_V1}/ordem/minuta`,
    token,
    body: payload,
    priorizarAba: true,
  });

  if (!rSave.ok || !rSave.data?.codigoMinuta) {
    throw new Error(`Falha ao salvar minuta (HTTP ${rSave.status}): ${rSave.text.slice(0, 220)}`);
  }

  const codigoMinuta = rSave.data.codigoMinuta;
  const hashEntidade = rSave.data.hashControleEntidade;
  let protocolo = '';

  if (chaveProtocolo) {
    st(`Protocolando minuta ${codigoMinuta} via API...`);
    const rProt = await requisitarApiSisbajud<unknown>({
      method: 'PATCH',
      url: `${BASE_V2}/ordem/protocolo-resposta`,
      token,
      body: [{ idMinuta: codigoMinuta, hashControleEntidade: hashEntidade }],
      extraHeaders: { cpf: cpfOperador, chave: chaveProtocolo },
      priorizarAba: true,
    });
    if (!rProt.ok) {
      throw new Error(
        `Minuta salva (${codigoMinuta}), mas falha ao protocolar (HTTP ${rProt.status}): ${rProt.text.slice(0, 220)}`,
      );
    }
    protocolo = extrairProtocoloDeObj(rProt.data) || extrairProtocoloDeObj(rProt.text);

    if (!protocolo) {
      st('Consultando protocolo gerado...');
      const rDet = await requisitarApiSisbajud<unknown>({
        method: 'GET',
        url: `${BASE_V1}/ordem/minuta/${codigoMinuta}`,
        token,
        priorizarAba: true,
      }).catch(() => ({ ok: false, status: 0, text: '', data: null }));
      if (rDet.ok) protocolo = extrairProtocoloDeObj(rDet.data);
    }
    if (!protocolo) {
      const cnjDig = digitos(dadosProc.numero);
      const urlOrd = `${BASE_V1}/ordem?pageIndex=0&colunaAtiva=dataProtocolo&ordenacaoAsc=false&codProcesso=${encodeURIComponent(
        cnjDig,
      )}&tipoOrdemInicial=2`;
      const rOrd = await requisitarApiSisbajud<unknown>({
        method: 'GET',
        url: urlOrd,
        token,
        priorizarAba: true,
      }).catch(() => ({ ok: false, status: 0, text: '', data: null }));
      if (rOrd.ok) protocolo = extrairProtocoloDeObj(rOrd.data);
    }
  }

  const itensReq: string[] = [];
  if (solicitaEndereco) itensReq.push('Endereços');
  if (solicitaSaldo) itensReq.push(`Saldo${solicitaSaldoConsolidado ? ' (consolidado)' : ''}`);
  if (solicitaRelacao) {
    itensReq.push(`Relação de agências e contas${solicitaContaEncerrada ? ' (com encerradas)' : ''}`);
  }

  const rel = montarRelatorioHtml({
    numero: dadosProc.numero,
    protocolo,
    itensReq,
    pesquisadas: pessoasPesquisadas,
    semRelacionamento,
  });
  await copiarHtmlSisbajud(rel.html, rel.textoPlano);

  const gigsObs = protocolo ? `xs inff ${protocolo}` : 'xs inff';
  st(`Criando GIGS 2,,${gigsObs}...`);
  const gigsOk = await criarAtividadeGigsPrazo2(dadosProc.idProc, gigsObs, client);

  return {
    ok: true,
    codigoMinuta,
    protocolo,
    gigsObs,
    gigsOk,
    html: rel.html,
    textoPlano: rel.textoPlano,
    pesquisadas: pessoasPesquisadas,
    semRelacionamento,
  };
}

export interface AbrirModalReqDadosOpcoes {
  idProcesso?: number | null;
  shadowRoot?: ShadowRoot | null;
  client?: PjeApiClient;
}

/**
 * Abre o modal de Requisição de Informações SISBAJUD (Endereços / Saldo / Agências-Contas) no `/detalhe`.
 */
export async function abrirModalRequisicaoDadosSisbajud(
  opcoes: AbrirModalReqDadosOpcoes = {},
): Promise<void> {
  const client = opcoes.client ?? pjeClientPadrao;
  const mount: HTMLElement | ShadowRoot = opcoes.shadowRoot ?? document.body;
  const ID_MOD = 'pjeactions-sisb-dados-modal';
  mount.querySelector(`#${ID_MOD}`)?.remove();

  const token = await obterTokenSisbajudValido(1800);
  if (!token) {
    mostrarToast('⚠️ Token SISBAJUD não encontrado. Abra/logue no SISBAJUD em uma aba primeiro.', {
      tipo: 'aviso',
      duracaoMs: 5500,
    });
    return;
  }

  const idProc = opcoes.idProcesso ?? extrairIdProcessoDaUrl();
  if (!idProc) {
    mostrarToast('Abra um processo no PJe (/detalhe) para usar SISBAJUD Req. Dados.', {
      tipo: 'aviso',
    });
    return;
  }

  let dadosProc: DadosProcessoReqDados;
  try {
    dadosProc = await carregarDadosProcessoPje(idProc, client);
  } catch (err) {
    mostrarToast(`❌ ${err instanceof Error ? err.message : String(err)}`, { tipo: 'erro' });
    return;
  }

  const [metaSisb, credSenha] = await Promise.all([
    obterJuizesEOrgao(token),
    obterSenhaSisbajudReqDados(),
  ]);

  const overlay = document.createElement('div');
  overlay.id = ID_MOD;
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:2147483645;background:rgba(15,23,42,.64);backdrop-filter:blur(2px);' +
    'display:flex;align-items:center;justify-content:center;padding:16px;font-family:system-ui,-apple-system,sans-serif;';
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.remove();
  });

  const box = document.createElement('div');
  box.style.cssText =
    'width:540px;max-width:96vw;max-height:90vh;background:#fff;border-radius:12px;' +
    'box-shadow:0 24px 60px rgba(0,0,0,.4);display:flex;flex-direction:column;overflow:hidden;' +
    'border:1px solid #cbd5e1;color:#0f172a;';

  const hdr = document.createElement('div');
  hdr.style.cssText =
    'background:#0f172a;color:#fff;padding:12px 16px;display:flex;align-items:center;justify-content:space-between;';
  hdr.innerHTML =
    '<div style="font-weight:700;font-size:13.5px;">📋 SISBAJUD — DADOS (Requisição de Informações)</div>';
  const btnX = document.createElement('button');
  btnX.type = 'button';
  btnX.textContent = '✕';
  btnX.style.cssText =
    'background:transparent;border:none;color:#94a3b8;font-size:16px;cursor:pointer;';
  btnX.onclick = () => overlay.remove();
  hdr.appendChild(btnX);

  const body = document.createElement('div');
  body.style.cssText =
    'padding:14px 16px;overflow-y:auto;display:flex;flex-direction:column;gap:12px;font-size:12.5px;';

  const infoProc = document.createElement('div');
  infoProc.style.cssText =
    'background:#f1f5f9;border:1px solid #e2e8f0;border-radius:8px;padding:8px 10px;font-size:12px;';
  infoProc.innerHTML = `<strong>Processo:</strong> ${esc(dadosProc.numero)} &nbsp;|&nbsp; <strong>Autor:</strong> ${esc(dadosProc.autor.nome || '—')}`;
  body.appendChild(infoProc);

  const mkChk = (id: string, label: string, checked: boolean) => {
    const wrap = document.createElement('label');
    wrap.style.cssText = 'display:flex;align-items:center;gap:7px;cursor:pointer;font-size:12.5px;';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.id = id;
    cb.checked = checked;
    wrap.append(cb, document.createTextNode(label));
    return { wrap, cb };
  };

  // 1) Quais dados requisitar
  const secDados = document.createElement('div');
  secDados.style.cssText =
    'border:1px solid #e2e8f0;border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:6px;';
  secDados.innerHTML =
    '<div style="font-weight:700;color:#1e293b;margin-bottom:2px;">1. Informações a requisitar</div>';
  const chkEnd = mkChk('sisb-req-end', 'Endereços', true);
  const chkSaldo = mkChk('sisb-req-saldo', 'Saldo (consolidado)', false);
  const chkRel = mkChk('sisb-req-rel', 'Relação de agências e contas', false);
  const chkEnc = mkChk('sisb-req-enc', 'Incluir contas encerradas', false);
  secDados.append(chkEnd.wrap, chkSaldo.wrap, chkRel.wrap, chkEnc.wrap);
  body.appendChild(secDados);

  // 2) Partes e Advogados
  const secPartes = document.createElement('div');
  secPartes.style.cssText =
    'border:1px solid #e2e8f0;border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:6px;';
  const hdrPartes = document.createElement('div');
  hdrPartes.style.cssText = 'display:flex;align-items:center;justify-content:space-between;';
  hdrPartes.innerHTML = `<span style="font-weight:700;color:#1e293b;">2. Partes e Advogados (${dadosProc.passivos.length} recl. / ${dadosProc.ativos.length} autor)</span>`;
  const grpToggle = document.createElement('div');
  grpToggle.style.cssText = 'display:flex;gap:6px;';
  const bAll = document.createElement('button');
  bAll.type = 'button';
  bAll.textContent = 'Reclamadas';
  bAll.style.cssText =
    'font-size:11px;padding:2px 7px;border:1px solid #cbd5e1;border-radius:4px;background:#fff;cursor:pointer;';
  const bNone = document.createElement('button');
  bNone.type = 'button';
  bNone.textContent = 'Nenhuma';
  bNone.style.cssText =
    'font-size:11px;padding:2px 7px;border:1px solid #cbd5e1;border-radius:4px;background:#fff;cursor:pointer;';
  grpToggle.append(bAll, bNone);
  hdrPartes.appendChild(grpToggle);
  secPartes.appendChild(hdrPartes);

  const listPartes = document.createElement('div');
  listPartes.style.cssText =
    'max-height:210px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;padding-top:4px;';

  const cbsPartes: Array<{ cb: HTMLInputElement; parte: ParteReqDados; ehPassivo: boolean }> = [];

  const adicionarBlocoParte = (
    p: ParteReqDados,
    prefixoId: string,
    checkedPadrao: boolean,
    ehPassivo: boolean,
  ) => {
    const bloco = document.createElement('div');
    bloco.style.cssText = 'display:flex;flex-direction:column;gap:3px;';
    const item = mkChk(prefixoId, `${p.nome} — ${p.docFormatado}`, checkedPadrao);
    cbsPartes.push({ cb: item.cb, parte: p, ehPassivo });
    bloco.appendChild(item.wrap);

    if (p.advogados && p.advogados.length) {
      const det = document.createElement('details');
      det.style.cssText = 'margin-left:20px;font-size:11.5px;color:#475569;';
      const sum = document.createElement('summary');
      sum.textContent = `Advogados (${p.advogados.length})`;
      sum.style.cssText = 'cursor:pointer;user-select:none;color:#0369a1;font-weight:600;';
      det.appendChild(sum);
      const advList = document.createElement('div');
      advList.style.cssText = 'display:flex;flex-direction:column;gap:3px;padding:4px 0 2px 10px;';
      p.advogados.forEach((adv, aIdx) => {
        const rotAdv = `${adv.nome} — ${adv.docFormatado}${adv.oab ? ` (OAB ${adv.oab})` : ''}`;
        const itAdv = mkChk(`${prefixoId}-adv-${aIdx}`, rotAdv, false);
        itAdv.wrap.style.fontSize = '11.5px';
        cbsPartes.push({ cb: itAdv.cb, parte: adv, ehPassivo: false });
        advList.appendChild(itAdv.wrap);
      });
      det.appendChild(advList);
      bloco.appendChild(det);
    }
    listPartes.appendChild(bloco);
  };

  dadosProc.passivos.forEach((p, idx) => adicionarBlocoParte(p, `sisb-pass-${idx}`, true, true));

  if (dadosProc.ativos.length) {
    const sepAtivo = document.createElement('div');
    sepAtivo.textContent = 'Polo Ativo (Autor)';
    sepAtivo.style.cssText =
      'margin-top:6px;padding-top:6px;border-top:1px dashed #cbd5e1;font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:.3px;';
    listPartes.appendChild(sepAtivo);
    dadosProc.ativos.forEach((p, idx) => adicionarBlocoParte(p, `sisb-ativ-${idx}`, false, false));
  }

  bAll.onclick = () => cbsPartes.forEach((x) => { x.cb.checked = x.ehPassivo; });
  bNone.onclick = () => cbsPartes.forEach((x) => { x.cb.checked = false; });
  secPartes.appendChild(listPartes);
  body.appendChild(secPartes);

  // 3) Juiz + Senha
  const secAuth = document.createElement('div');
  secAuth.style.cssText =
    'border:1px solid #e2e8f0;border-radius:8px;padding:10px;display:grid;grid-template-columns:1fr 1fr;gap:8px;';

  const wJuiz = document.createElement('label');
  wJuiz.style.cssText =
    'display:flex;flex-direction:column;gap:4px;font-size:11.5px;font-weight:600;color:#334155;';
  wJuiz.textContent = 'Juiz Solicitante';
  const selJuiz = document.createElement('select');
  selJuiz.style.cssText =
    'padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;background:#fff;color:#0f172a;';
  for (const j of metaSisb.juizes) {
    const o = document.createElement('option');
    o.value = digitos(j.cpf ?? '');
    o.textContent = j.nome || j.cpf || 'Juiz';
    if (metaSisb.juizPadrao && digitos(j.cpf ?? '') === digitos(metaSisb.juizPadrao.cpf ?? '')) {
      o.selected = true;
    }
    selJuiz.appendChild(o);
  }
  wJuiz.appendChild(selJuiz);

  const wChave = document.createElement('label');
  wChave.style.cssText =
    'display:flex;flex-direction:column;gap:4px;font-size:11.5px;font-weight:600;color:#334155;';
  wChave.textContent = credSenha.origem
    ? `Senha SISBAJUD (✓ carregada via ${credSenha.origem})`
    : 'Senha SISBAJUD (protocolar)';
  const inpChave = document.createElement('input');
  inpChave.type = 'password';
  inpChave.value = credSenha.senha;
  inpChave.placeholder = credSenha.origem
    ? 'Carregada automaticamente'
    : 'Digite 1x (salva no Tampermonkey)';
  inpChave.style.cssText =
    'padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;color:#0f172a;';
  wChave.appendChild(inpChave);
  secAuth.append(wJuiz, wChave);
  body.appendChild(secAuth);

  const statusBox = document.createElement('div');
  statusBox.style.cssText =
    'display:none;padding:8px 10px;border-radius:8px;font-size:12px;white-space:pre-wrap;line-height:1.45;';
  body.appendChild(statusBox);

  const ftr = document.createElement('div');
  ftr.style.cssText =
    'padding:10px 16px;background:#f8fafc;border-top:1px solid #e2e8f0;display:flex;justify-content:flex-end;gap:8px;';
  const btnFechar = document.createElement('button');
  btnFechar.type = 'button';
  btnFechar.textContent = 'Fechar';
  btnFechar.style.cssText =
    'padding:7px 14px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;color:#334155;font-size:12px;font-weight:600;cursor:pointer;';
  btnFechar.onclick = () => overlay.remove();

  const btnExec = document.createElement('button');
  btnExec.type = 'button';
  btnExec.textContent = '🚀 Criar e Protocolar via API';
  btnExec.style.cssText =
    'padding:7px 14px;border:none;border-radius:6px;background:#0284c7;color:#fff;font-size:12px;font-weight:700;cursor:pointer;';

  btnExec.onclick = async () => {
    const seenDocs = new Set<string>();
    const selecionadas: ParteReqDados[] = [];
    for (const x of cbsPartes) {
      if (!x.cb.checked) continue;
      const d = digitos(x.parte.cpfcnpj);
      if (!d || seenDocs.has(d)) continue;
      seenDocs.add(d);
      selecionadas.push(x.parte);
    }
    const optJuiz = selJuiz.options[selJuiz.selectedIndex];
    const jCpf = optJuiz?.value ?? '';
    const jNome = optJuiz?.textContent ?? '';
    const chave = inpChave.value.trim();

    if (!chave) {
      statusBox.style.display = 'block';
      statusBox.style.background = '#fef2f2';
      statusBox.style.border = '1px solid #fecaca';
      statusBox.style.color = '#991b1b';
      statusBox.textContent =
        '⚠️ Informe a senha do SISBAJUD (1x) para protocolar automaticamente. Ela ficará salva no Tampermonkey.';
      inpChave.focus();
      return;
    }

    if (jCpf) storage.set(CHAVE_JUIZ, jCpf);
    secureStorage.set(CHAVE_SENHA, chave);
    secureStorage.set(CHAVE_PROT, chave);

    btnExec.disabled = true;
    btnExec.style.opacity = '0.6';
    statusBox.style.display = 'block';
    statusBox.style.background = '#eff6ff';
    statusBox.style.border = '1px solid #bfdbfe';
    statusBox.style.color = '#1e3a8a';
    statusBox.textContent = '⏳ Iniciando requisição via API SISBAJUD...';

    try {
      const res = await executarRequisicaoDadosSisbajud({
        dadosProc,
        partesSelecionadas: selecionadas,
        solicitaEndereco: chkEnd.cb.checked,
        solicitaSaldo: chkSaldo.cb.checked,
        solicitaSaldoConsolidado: true,
        solicitaRelacao: chkRel.cb.checked,
        solicitaContaEncerrada: chkEnc.cb.checked,
        juizCpf: jCpf,
        juizNome: jNome,
        codigoOrgao: metaSisb.codigoOrgao,
        chaveProtocolo: chave,
        client,
        onStatus: (m) => {
          statusBox.textContent = `⏳ ${m}`;
        },
      });
      statusBox.style.background = '#f0fdf4';
      statusBox.style.border = '1px solid #bbf7d0';
      statusBox.style.color = '#14532d';
      statusBox.textContent =
        (res.protocolo
          ? `✅ Protocolada! Protocolo: ${res.protocolo}${res.gigsOk ? ` | GIGS criado: 2,,${res.gigsObs}` : ''} (relatório copiado)\n\n`
          : `✅ Minuta salva (código ${res.codigoMinuta}${res.gigsOk ? ` | GIGS: 2,,${res.gigsObs}` : ''}; relatório copiado)\n\n`) +
        res.textoPlano;
      mostrarToast(
        res.protocolo
          ? `✅ SISBAJUD DADOS protocolado: ${res.protocolo}`
          : `✅ SISBAJUD DADOS salvo: ${res.codigoMinuta}`,
        { tipo: 'sucesso', duracaoMs: 5500 },
      );
    } catch (err) {
      statusBox.style.background = '#fef2f2';
      statusBox.style.border = '1px solid #fecaca';
      statusBox.style.color = '#991b1b';
      statusBox.textContent = `❌ ${err instanceof Error ? err.message : String(err)}`;
    } finally {
      btnExec.disabled = false;
      btnExec.style.opacity = '1';
    }
  };

  ftr.append(btnFechar, btnExec);
  box.append(hdr, body, ftr);
  overlay.appendChild(box);
  mount.appendChild(overlay);
}
