import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { obterPartesPorPolo, type PartesPorPolo } from '@/pje-api/processo';
import { injetarEstiloUnico } from '@/ui/dialog-kit';
import { mostrarToast } from '@/ui/toasts-e-progresso';
import {
  ModoBuscaSiscon,
  ResultadoConsultaSisconContas,
  SISCON_CONTAS_BASE,
  SisconContasHttpTransport,
  consultarContasCadastradasSiscon,
  formatarDocumentoSiscon,
  formatarTextoContaSisconAud,
} from './siscon-contas';

export interface AbrirModalSisconContasOptions {
  idProcesso?: number | null;
  numeroProcesso?: string;
  documentoInicial?: string;
  client?: PjeApiClient;
  transport?: SisconContasHttpTransport;
  shadowRoot?: ShadowRoot;
  onInserirNaAta?: (html: string, textoPlano: string) => void;
}

const HOST_ID = 'robopje-siscon-contas-host';
const SHADOW_CACHE = new WeakMap<HTMLElement, ShadowRoot>();
let fecharModalSisconAtivo: (() => void) | null = null;

const CSS_SISCON = `
:host { all: initial; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
.sc-backdrop {
  position: fixed; inset: 0; z-index: 2147483647;
  background: rgba(15, 23, 42, .56); display: flex; align-items: center; justify-content: center; padding: 14px;
}
.sc-card {
  width: 560px; max-width: 96vw; max-height: 86vh; background: #ffffff; color: #0f172a;
  border-radius: 14px; border: 1px solid #cbd5e1; box-shadow: 0 24px 60px rgba(15, 23, 42, .38);
  display: flex; flex-direction: column; overflow: hidden;
}
.sc-head {
  background: #6b21a8; color: #f8fafc; padding: 10px 14px;
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
}
.sc-title { margin: 0; font: 700 13.5px system-ui; }
.sc-close {
  border: none; background: rgba(255,255,255,.16); color: #fff; border-radius: 7px;
  padding: 4px 8px; cursor: pointer; font: 700 12px system-ui;
}
.sc-body { padding: 12px 14px; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; }
.sc-sec { font: 700 11px system-ui; text-transform: uppercase; letter-spacing: .04em; color: #475569; margin: 0; }
.sc-chips { display: flex; flex-wrap: wrap; gap: 5px; max-height: 115px; overflow-y: auto; }
.sc-chip {
  border: 1px solid #d8b4fe; background: #faf5ff; color: #581c87; border-radius: 7px;
  padding: 4px 8px; font: 600 11.5px system-ui; cursor: pointer;
}
.sc-chip:hover { background: #f3e8ff; }
.sc-row { display: flex; gap: 6px; align-items: center; }
.sc-input {
  flex: 1; border: 1px solid #cbd5e1; border-radius: 8px; padding: 7px 9px; font: 400 12.5px system-ui;
}
.sc-status {
  font-size: 12px; padding: 7px 9px; border-radius: 8px; background: #f1f5f9; color: #334155;
}
.sc-status[data-tipo="erro"] { background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; }
.sc-status[data-tipo="aviso"] { background: #fffbeb; color: #92400e; border: 1px solid #fde68a; }
.sc-status[data-tipo="sucesso"] { background: #f0fdf4; color: #166534; border: 1px solid #bbf7d0; }
.sc-res {
  border: 1px solid #c084fc; border-radius: 9px; padding: 10px 12px; background: #faf5ff;
  font-size: 12.5px; line-height: 1.45; display: flex; flex-direction: column; gap: 5px;
}
.sc-alt {
  margin-top: 4px; padding-top: 5px; border-top: 1px dashed #d8b4fe; font-size: 11.5px; color: #475569;
}
.sc-link { color: #6b21a8; font-weight: 700; text-decoration: underline; cursor: pointer; }
.sc-foot {
  padding: 10px 14px; border-top: 1px solid #e2e8f0; background: #f8fafc;
  display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
}
.sc-btn {
  border: 1px solid #cbd5e1; background: #fff; color: #0f172a; border-radius: 8px;
  padding: 7px 11px; font: 700 12px system-ui; cursor: pointer;
}
.sc-btn.primary { background: #7e22ce; color: #fff; border-color: #7e22ce; }
.sc-btn:disabled { opacity: .55; cursor: not-allowed; }
`;

interface CandidatoDoc {
  label: string;
  digitos: string;
  modo: ModoBuscaSiscon;
}

function extrairCandidatosProcesso(partes: PartesPorPolo): CandidatoDoc[] {
  const lista: CandidatoDoc[] = [];
  const vistos = new Set<string>();
  const grupos = [
    { polo: 'ATIVO' as const, itens: partes.ativo },
    { polo: 'PASSIVO' as const, itens: partes.passivo },
    { polo: 'TERCEIROS' as const, itens: partes.terceiros },
  ];
  for (const { polo, itens } of grupos) {
    for (const p of itens) {
      for (const rep of p.representantes ?? []) {
        const d = String(rep.cpf || rep.documento || '').replace(/\D+/g, '');
        if (d.length === 11 && !vistos.has(`adv:${d}`)) {
          vistos.add(`adv:${d}`);
          lista.push({
            label: `⚖️ Adv. ${rep.nome || 'Representante'} (${formatarDocumentoSiscon(d).display})`,
            digitos: d,
            modo: 'advogado',
          });
        }
      }
      const dParte = String(p.documento || p.cpf || p.cnpj || '').replace(/\D+/g, '');
      if ((dParte.length === 11 || dParte.length === 14) && !vistos.has(`p:${dParte}`)) {
        vistos.add(`p:${dParte}`);
        lista.push({
          label: `${polo === 'ATIVO' ? '👤' : '🏢'} ${p.nome || polo} (${formatarDocumentoSiscon(dParte).display})`,
          digitos: dParte,
          modo: dParte.length === 14 ? 'cnpj' : 'parte',
        });
      }
    }
  }
  return lista;
}

function escapeHtmlBasic(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function obterContainer(shadowRoot?: ShadowRoot): ShadowRoot {
  if (shadowRoot) return shadowRoot;
  let host = document.getElementById(HOST_ID);
  if (!host) {
    host = document.createElement('div');
    host.id = HOST_ID;
    const shadow = host.attachShadow({ mode: 'closed' });
    SHADOW_CACHE.set(host, shadow);
    document.body.appendChild(host);
    return shadow;
  }
  const cached = SHADOW_CACHE.get(host);
  if (cached) return cached;
  host.remove();
  const novo = document.createElement('div');
  novo.id = HOST_ID;
  const shadow = novo.attachShadow({ mode: 'closed' });
  SHADOW_CACHE.set(novo, shadow);
  document.body.appendChild(novo);
  return shadow;
}

export function abrirModalSisconContas(opts: AbrirModalSisconContasOptions = {}): { fechar: () => void } {
  fecharModalSisconAtivo?.();
  const container = obterContainer(opts.shadowRoot);
  container.querySelector('.sc-backdrop')?.remove();

  injetarEstiloUnico('rp-siscon-modal', CSS_SISCON, container);

  const client = opts.client ?? pjeClientPadrao;
  const idProcesso = Number(opts.idProcesso ?? 0) > 0 ? Number(opts.idProcesso) : null;

  const backdrop = document.createElement('div');
  backdrop.className = 'sc-backdrop';

  const card = document.createElement('div');
  card.className = 'sc-card';

  const head = document.createElement('div');
  head.className = 'sc-head';
  const title = document.createElement('h3');
  title.className = 'sc-title';
  title.textContent = '🏦 Contas Cadastradas SISCON (TRT-2)';

  const btnClose = document.createElement('button');
  btnClose.type = 'button';
  btnClose.className = 'sc-close';
  btnClose.textContent = '✕';
  head.append(title, btnClose);

  const body = document.createElement('div');
  body.className = 'sc-body';

  const secPartes = document.createElement('p');
  secPartes.className = 'sc-sec';
  secPartes.textContent = 'Advogados e partes do processo (clique para consultar)';
  const chipsBox = document.createElement('div');
  chipsBox.className = 'sc-chips';

  const rowInput = document.createElement('div');
  rowInput.className = 'sc-row';
  const inpDoc = document.createElement('input');
  inpDoc.type = 'text';
  inpDoc.className = 'sc-input';
  inpDoc.dataset.role = 'siscon-doc-input';
  inpDoc.placeholder = 'CPF (11 dígitos) ou CNPJ (14 dígitos)';
  inpDoc.value = opts.documentoInicial ?? '';

  const btnBuscar = document.createElement('button');
  btnBuscar.type = 'button';
  btnBuscar.className = 'sc-btn primary';
  btnBuscar.dataset.role = 'siscon-buscar';
  btnBuscar.textContent = '🔍 Buscar';

  rowInput.append(inpDoc, btnBuscar);

  const statusEl = document.createElement('div');
  statusEl.className = 'sc-status';
  statusEl.textContent = 'Informe um CPF/CNPJ ou clique em um advogado/parte acima.';

  const resBox = document.createElement('div');
  resBox.className = 'sc-res';
  resBox.hidden = true;

  if (idProcesso) {
    body.append(secPartes, chipsBox);
  }
  body.append(rowInput, statusEl, resBox);

  const foot = document.createElement('div');
  foot.className = 'sc-foot';

  const btnPortal = document.createElement('button');
  btnPortal.type = 'button';
  btnPortal.className = 'sc-btn';
  btnPortal.textContent = '🌐 Abrir SISCON';
  btnPortal.addEventListener('click', () => {
    window.open(`${SISCON_CONTAS_BASE}/index`, '_blank', 'noopener,noreferrer');
  });

  const rightBtns = document.createElement('div');
  rightBtns.style.display = 'flex';
  rightBtns.style.gap = '6px';

  const btnCopiar = document.createElement('button');
  btnCopiar.type = 'button';
  btnCopiar.className = 'sc-btn';
  btnCopiar.textContent = '📋 Copiar';
  btnCopiar.disabled = true;

  const btnInserirAta = document.createElement('button');
  btnInserirAta.type = 'button';
  btnInserirAta.className = 'sc-btn primary';
  btnInserirAta.textContent = '📝 Inserir na Ata';
  btnInserirAta.hidden = !opts.onInserirNaAta;
  btnInserirAta.disabled = true;

  rightBtns.append(btnCopiar, btnInserirAta);
  foot.append(btnPortal, rightBtns);

  card.append(head, body, foot);
  backdrop.appendChild(card);
  container.appendChild(backdrop);

  let ultimoTexto = '';
  let ultimoHtml = '';

  function setStatus(texto: string, tipo: 'info' | 'sucesso' | 'aviso' | 'erro' = 'info') {
    statusEl.textContent = texto;
    statusEl.dataset.tipo = tipo;
  }

  function renderResultado(res: ResultadoConsultaSisconContas, docOriginal: string) {
    resBox.replaceChildren();
    resBox.hidden = false;

    if (res.status === 'empty' || !res.data) {
      ultimoTexto = '';
      ultimoHtml = '';
      btnCopiar.disabled = true;
      btnInserirAta.disabled = true;

      const msg = document.createElement('div');
      msg.textContent = `Nenhuma conta bancária cadastrada no SISCON (${res.origem}). `;
      const a = document.createElement('a');
      a.className = 'sc-link';
      a.textContent = 'abrir busca manual';
      a.addEventListener('click', () => {
        window.open(res.searchLink, '_blank', 'noopener,noreferrer');
      });
      msg.appendChild(a);
      resBox.appendChild(msg);
      return;
    }

    const texto = formatarTextoContaSisconAud(res, docOriginal);
    ultimoTexto = texto;
    const linhas = texto.split('\n');
    ultimoHtml = `<p>${linhas.map(escapeHtmlBasic).join('<br>')}</p>`;

    for (const l of linhas) {
      const div = document.createElement('div');
      div.textContent = l;
      resBox.appendChild(div);
    }

    if (res.detailUrl) {
      const linkRow = document.createElement('div');
      const a = document.createElement('a');
      a.className = 'sc-link';
      a.textContent = '🔗 Confirmar na página do SISCON';
      a.addEventListener('click', () => {
        window.open(res.detailUrl, '_blank', 'noopener,noreferrer');
      });
      linkRow.appendChild(a);
      resBox.appendChild(linkRow);
    }

    if (res.data.alternativas.length > 0) {
      const alt = document.createElement('div');
      alt.className = 'sc-alt';
      alt.textContent = `Outras contas cadastradas (${res.data.alternativas.length}): ${res.data.alternativas
        .map((b) => `${b.banco} Ag ${b.agencia} Cc ${b.conta}`)
        .join(' | ')}`;
      resBox.appendChild(alt);
    }

    btnCopiar.disabled = false;
    btnInserirAta.disabled = false;
  }

  async function executarBusca(docRaw: string, modo?: ModoBuscaSiscon) {
    const norm = formatarDocumentoSiscon(docRaw);
    if (norm.kind === 'invalid') {
      setStatus('Digite um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.', 'erro');
      return;
    }
    inpDoc.value = norm.display;
    btnBuscar.disabled = true;
    btnCopiar.disabled = true;
    btnInserirAta.disabled = true;
    resBox.hidden = true;
    setStatus(`Consultando SISCON (${norm.display})...`);

    try {
      const res = await consultarContasCadastradasSiscon(norm.raw, {
        modo,
        transport: opts.transport,
      });
      renderResultado(res, norm.raw);
      if (res.status === 'found') {
        setStatus(
          res.atencao
            ? `Conta encontrada (${res.origem}) — ATENÇÃO: ${res.atencao}`
            : `Conta encontrada (${res.origem}).`,
          res.atencao ? 'aviso' : 'sucesso',
        );
      } else {
        setStatus(`Nenhum cadastro encontrado (${res.origem}).`, 'aviso');
      }
    } catch (err) {
      setStatus(`Erro na consulta SISCON: ${err instanceof Error ? err.message : String(err)}`, 'erro');
    } finally {
      btnBuscar.disabled = false;
    }
  }

  if (idProcesso) {
    chipsBox.textContent = 'Carregando advogados/partes via API...';
    void obterPartesPorPolo(idProcesso, client)
      .then((partes) => {
        const cands = extrairCandidatosProcesso(partes);
        chipsBox.replaceChildren();
        if (cands.length === 0) {
          chipsBox.textContent = 'Nenhum CPF/CNPJ encontrado nas partes/advogados.';
          return;
        }
        for (const c of cands) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'sc-chip';
          b.textContent = c.label;
          b.addEventListener('click', () => {
            void executarBusca(c.digitos, c.modo);
          });
          chipsBox.appendChild(b);
        }
      })
      .catch(() => {
        chipsBox.textContent = 'Não foi possível carregar partes via API. Digite o CPF/CNPJ abaixo.';
      });
  }

  btnBuscar.addEventListener('click', () => void executarBusca(inpDoc.value));
  inpDoc.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      void executarBusca(inpDoc.value);
    }
  });

  btnCopiar.addEventListener('click', async () => {
    if (!ultimoTexto) return;
    try {
      await navigator.clipboard?.writeText(ultimoTexto);
      mostrarToast('Dados bancários SISCON copiados.', { tipo: 'sucesso' });
    } catch {
      mostrarToast(ultimoTexto, { tipo: 'info' });
    }
  });

  btnInserirAta.addEventListener('click', () => {
    if (!ultimoHtml || !opts.onInserirNaAta) return;
    opts.onInserirNaAta(ultimoHtml, ultimoTexto);
    fechar();
  });

  if (opts.documentoInicial?.trim()) {
    void executarBusca(opts.documentoInicial);
  }

  let fechado = false;
  const onKeyDown = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') {
      ev.stopPropagation();
      fechar();
    }
  };

  function fechar() {
    if (fechado) return;
    fechado = true;
    window.removeEventListener('keydown', onKeyDown, true);
    if (fecharModalSisconAtivo === fechar) fecharModalSisconAtivo = null;
    backdrop.remove();
  }

  fecharModalSisconAtivo = fechar;
  window.addEventListener('keydown', onKeyDown, true);

  btnClose.addEventListener('click', fechar);
  backdrop.addEventListener('click', (ev) => {
    if (ev.target === backdrop) fechar();
  });

  return { fechar };
}
