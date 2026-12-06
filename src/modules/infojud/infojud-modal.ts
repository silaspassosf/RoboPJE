import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { obterPartes, type ParteProcesso } from '@/pje-api/processo';
import { mostrarToast } from '@/ui/toasts-e-progresso';
import { formatarDocumentoBr, type ResultadoCertidaoInfojud } from './decjuiz';
import {
  ECAC_LOGIN_URL,
  InfojudHttpTransport,
  ResultadoConsultaInfojud,
  consultarDocumentoInfojud,
} from './ecac-client';
import { juntarCertidaoInfojudApi } from './index';

export interface AbrirModalInfojudOptions {
  idProcesso?: number | null;
  numeroProcesso?: string;
  client?: PjeApiClient;
  transport?: InfojudHttpTransport;
  shadowRoot?: ShadowRoot;
  onCertidaoJuntada?: (idProcesso: number) => void;
}

const HOST_ID = 'robopje-infojud-host';
const SHADOW_CACHE = new WeakMap<HTMLElement, ShadowRoot>();

const CSS_INFOJUD = `
:host { all: initial; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
.ij-backdrop {
  position: fixed; inset: 0; z-index: 2147483647;
  background: rgba(15, 23, 42, .56); display: flex; align-items: center; justify-content: center; padding: 14px;
}
.ij-card {
  width: 560px; max-width: 96vw; max-height: 86vh; background: #ffffff; color: #0f172a;
  border-radius: 14px; border: 1px solid #cbd5e1; box-shadow: 0 24px 60px rgba(15, 23, 42, .38);
  display: flex; flex-direction: column; overflow: hidden;
}
.ij-head {
  background: #1e3a8a; color: #f8fafc; padding: 10px 14px;
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
}
.ij-title { margin: 0; font: 700 13.5px system-ui; }
.ij-close {
  border: none; background: rgba(255,255,255,.16); color: #fff; border-radius: 7px;
  padding: 4px 8px; cursor: pointer; font: 700 12px system-ui;
}
.ij-body { padding: 12px 14px; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; }
.ij-sec-title {
  font: 700 11px system-ui; text-transform: uppercase; letter-spacing: .04em; color: #475569; margin: 0;
}
.ij-partes {
  display: flex; flex-direction: column; gap: 5px; max-height: 150px; overflow-y: auto;
  border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px; background: #f8fafc;
}
.ij-parte-row {
  display: flex; align-items: center; gap: 8px; font-size: 12px; cursor: pointer;
}
.ij-polo {
  font: 700 10px system-ui; padding: 2px 6px; border-radius: 999px; background: #e2e8f0; color: #334155;
}
.ij-polo[data-polo="PASSIVO"] { background: #fee2e2; color: #991b1b; }
.ij-polo[data-polo="ATIVO"] { background: #dbeafe; color: #1e40af; }
.ij-input {
  width: 100%; box-sizing: border-box; border: 1px solid #cbd5e1; border-radius: 8px;
  padding: 7px 9px; font: 400 12.5px system-ui; resize: vertical; min-height: 44px;
}
.ij-opts { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; font-size: 12px; color: #334155; }
.ij-status {
  font-size: 12px; padding: 7px 9px; border-radius: 8px; background: #f1f5f9; color: #334155;
}
.ij-status[data-tipo="erro"] { background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; }
.ij-status[data-tipo="sucesso"] { background: #f0fdf4; color: #166534; border: 1px solid #bbf7d0; }
.ij-results { display: flex; flex-direction: column; gap: 8px; }
.ij-res-card {
  border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 10px; background: #f8fafc; font-size: 12px;
}
.ij-res-card[data-ok="false"] { border-color: #fecaca; background: #fef2f2; }
.ij-res-name { font-weight: 700; color: #0f172a; margin-bottom: 3px; }
.ij-res-addr { color: #334155; line-height: 1.35; }
.ij-res-socio {
  margin-top: 5px; padding-top: 5px; border-top: 1px dashed #cbd5e1; color: #475569; font-size: 11.5px;
}
.ij-foot {
  padding: 10px 14px; border-top: 1px solid #e2e8f0; background: #f8fafc;
  display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
}
.ij-btn {
  border: 1px solid #cbd5e1; background: #fff; color: #0f172a; border-radius: 8px;
  padding: 7px 11px; font: 700 12px system-ui; cursor: pointer;
}
.ij-btn.primary { background: #1d4ed8; color: #fff; border-color: #1d4ed8; }
.ij-btn.success { background: #15803d; color: #fff; border-color: #15803d; }
.ij-btn:disabled { opacity: .55; cursor: not-allowed; }
`;

interface ParteDocumentoItem {
  polo: string;
  nome: string;
  documento: string;
  digitos: string;
}

function extrairDocumentosDasPartes(partes: Record<string, ParteProcesso[] | undefined>): ParteDocumentoItem[] {
  const saida: ParteDocumentoItem[] = [];
  const vistos = new Set<string>();
  const ordem = ['PASSIVO', 'ATIVO', 'TERCEIROS'];
  for (const polo of ordem) {
    const lista = partes[polo] ?? [];
    for (const p of lista) {
      const raw = p.documento || p.cpf || p.cnpj || '';
      const digitos = String(raw).replace(/\D/g, '');
      if (digitos.length !== 11 && digitos.length !== 14) continue;
      if (vistos.has(digitos)) continue;
      vistos.add(digitos);
      saida.push({
        polo,
        nome: String(p.nome ?? 'Parte').trim(),
        documento: formatarDocumentoBr(digitos),
        digitos,
      });
    }
  }
  return saida;
}

export function extrairDocumentosLivres(texto: string): string[] {
  const tokens = String(texto ?? '')
    .split(/[\n,;]+/)
    .map((t) => t.replace(/\D/g, ''))
    .filter((d) => d.length === 11 || d.length === 14);
  return [...new Set(tokens)];
}

function obterContainerInfojud(shadowRoot?: ShadowRoot): ShadowRoot {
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

export function abrirModalInfojud(opts: AbrirModalInfojudOptions = {}): { fechar: () => void } {
  const container = obterContainerInfojud(opts.shadowRoot);
  container.querySelector('.ij-backdrop')?.remove();

  if (!container.querySelector('style[data-ij-style]')) {
    const st = document.createElement('style');
    st.dataset.ijStyle = '1';
    st.textContent = CSS_INFOJUD;
    container.appendChild(st);
  }

  const client = opts.client ?? pjeClientPadrao;
  const idProcesso = Number(opts.idProcesso ?? 0) > 0 ? Number(opts.idProcesso) : null;

  const backdrop = document.createElement('div');
  backdrop.className = 'ij-backdrop';

  const card = document.createElement('div');
  card.className = 'ij-card';

  const head = document.createElement('div');
  head.className = 'ij-head';

  const title = document.createElement('h3');
  title.className = 'ij-title';
  title.textContent = idProcesso
    ? `🏛️ Infojud (API e-CAC) — Processo #${idProcesso}${opts.numeroProcesso ? ` (${opts.numeroProcesso})` : ''}`
    : '🏛️ Infojud (API e-CAC) — Consulta Direta';

  const btnClose = document.createElement('button');
  btnClose.type = 'button';
  btnClose.className = 'ij-close';
  btnClose.textContent = '✕';

  head.append(title, btnClose);

  const body = document.createElement('div');
  body.className = 'ij-body';

  const partesTitle = document.createElement('p');
  partesTitle.className = 'ij-sec-title';
  partesTitle.textContent = 'Partes do processo';

  const partesBox = document.createElement('div');
  partesBox.className = 'ij-partes';

  const manualTitle = document.createElement('p');
  manualTitle.className = 'ij-sec-title';
  manualTitle.textContent = 'CPF / CNPJ manual (um por linha ou separados por vírgula)';

  const inputDocs = document.createElement('textarea');
  inputDocs.className = 'ij-input';
  inputDocs.dataset.role = 'infojud-docs-input';
  inputDocs.placeholder = 'Ex.: 000.000.000-00, 00.000.000/0001-00';

  const optsRow = document.createElement('div');
  optsRow.className = 'ij-opts';
  const lblSocio = document.createElement('label');
  const chkSocio = document.createElement('input');
  chkSocio.type = 'checkbox';
  chkSocio.checked = true;
  lblSocio.append(chkSocio, document.createTextNode(' Consultar sócio responsável (CNPJ)'));
  optsRow.appendChild(lblSocio);

  const statusEl = document.createElement('div');
  statusEl.className = 'ij-status';
  statusEl.textContent = 'Selecione as partes ou informe CPF/CNPJ e clique em Consultar.';

  const resultsBox = document.createElement('div');
  resultsBox.className = 'ij-results';

  if (idProcesso) {
    body.append(partesTitle, partesBox);
  }
  body.append(manualTitle, inputDocs, optsRow, statusEl, resultsBox);

  const foot = document.createElement('div');
  foot.className = 'ij-foot';

  const leftBtns = document.createElement('div');
  leftBtns.style.display = 'flex';
  leftBtns.style.gap = '6px';

  const btnEcac = document.createElement('button');
  btnEcac.type = 'button';
  btnEcac.className = 'ij-btn';
  btnEcac.textContent = '🔐 Abrir e-CAC';
  btnEcac.addEventListener('click', () => {
    window.open(ECAC_LOGIN_URL, '_blank', 'noopener,noreferrer');
  });
  leftBtns.appendChild(btnEcac);

  const rightBtns = document.createElement('div');
  rightBtns.style.display = 'flex';
  rightBtns.style.gap = '6px';

  const btnConsultar = document.createElement('button');
  btnConsultar.type = 'button';
  btnConsultar.className = 'ij-btn primary';
  btnConsultar.dataset.role = 'infojud-consultar';
  btnConsultar.textContent = '🔍 Consultar (API)';

  const btnJuntar = document.createElement('button');
  btnJuntar.type = 'button';
  btnJuntar.className = 'ij-btn success';
  btnJuntar.dataset.role = 'infojud-juntar';
  btnJuntar.textContent = '📎 Juntar Certidão (API)';
  btnJuntar.disabled = true;

  rightBtns.append(btnConsultar, btnJuntar);
  foot.append(leftBtns, rightBtns);

  card.append(head, body, foot);
  backdrop.appendChild(card);
  container.appendChild(backdrop);

  const checkboxesPartes: Array<{ chk: HTMLInputElement; digitos: string }> = [];
  let ultimosItensCertidao: ResultadoCertidaoInfojud[] = [];

  function setStatus(texto: string, tipo: 'info' | 'sucesso' | 'erro' = 'info') {
    statusEl.textContent = texto;
    statusEl.dataset.tipo = tipo;
  }

  function renderResultados(lista: ResultadoConsultaInfojud[]) {
    resultsBox.replaceChildren();
    ultimosItensCertidao = [];

    for (const r of lista) {
      const item = document.createElement('div');
      item.className = 'ij-res-card';
      item.dataset.ok = String(r.ok);

      const name = document.createElement('div');
      name.className = 'ij-res-name';
      name.textContent = r.ok && r.certidaoItem
        ? `${r.certidaoItem.nome} (${r.documento})`
        : `${r.documento} — ${r.motivo ?? 'Não encontrado'}`;
      item.appendChild(name);

      if (r.ok && r.certidaoItem) {
        ultimosItensCertidao.push(r.certidaoItem);
        const addr = document.createElement('div');
        addr.className = 'ij-res-addr';
        addr.textContent = r.certidaoItem.endereco || '(sem endereço)';
        item.appendChild(addr);

        if (r.socio) {
          const socioEl = document.createElement('div');
          socioEl.className = 'ij-res-socio';
          socioEl.textContent = `Sócio: ${r.socio.nome} (${r.socio.cpf}) — ${r.socio.endereco || '(sem endereço)'}`;
          item.appendChild(socioEl);
        }
      }

      resultsBox.appendChild(item);
    }

    btnJuntar.disabled = !(idProcesso && ultimosItensCertidao.length > 0);
  }

  if (idProcesso) {
    partesBox.textContent = 'Carregando partes via API...';
    void obterPartes(idProcesso, client)
      .then((partes) => {
        const docs = extrairDocumentosDasPartes(partes);
        partesBox.replaceChildren();
        if (docs.length === 0) {
          partesBox.textContent = 'Nenhuma parte com CPF/CNPJ encontrada via API.';
          return;
        }
        for (const d of docs) {
          const row = document.createElement('label');
          row.className = 'ij-parte-row';
          const chk = document.createElement('input');
          chk.type = 'checkbox';
          chk.checked = d.polo === 'PASSIVO';
          checkboxesPartes.push({ chk, digitos: d.digitos });

          const badge = document.createElement('span');
          badge.className = 'ij-polo';
          badge.dataset.polo = d.polo;
          badge.textContent = d.polo;

          const txt = document.createElement('span');
          txt.textContent = `${d.nome} — ${d.documento}`;

          row.append(chk, badge, txt);
          partesBox.appendChild(row);
        }
      })
      .catch(() => {
        partesBox.textContent = 'Não foi possível carregar partes via API. Informe o CPF/CNPJ manualmente abaixo.';
      });
  }

  btnConsultar.addEventListener('click', async () => {
    const selecionados = checkboxesPartes.filter((c) => c.chk.checked).map((c) => c.digitos);
    const manuais = extrairDocumentosLivres(inputDocs.value);
    const docs = [...new Set([...selecionados, ...manuais])];

    if (docs.length === 0) {
      setStatus('Selecione ao menos uma parte ou digite um CPF/CNPJ válido.', 'erro');
      return;
    }

    btnConsultar.disabled = true;
    btnJuntar.disabled = true;
    const resultados: ResultadoConsultaInfojud[] = [];

    try {
      for (let i = 0; i < docs.length; i++) {
        const doc = docs[i]!;
        setStatus(`Consultando ${i + 1}/${docs.length}: ${formatarDocumentoBr(doc)}...`);
        const res = await consultarDocumentoInfojud(doc, {
          consultarSocio: chkSocio.checked,
          transport: opts.transport,
        });
        resultados.push(res);
        if (res.sessaoExpirada) {
          setStatus(
            'Sessão do e-CAC expirada. Clique em "🔐 Abrir e-CAC", faça login e tente novamente.',
            'erro',
          );
          break;
        }
      }
      renderResultados(resultados);
      if (!resultados.some((r) => r.sessaoExpirada)) {
        const okCount = resultados.filter((r) => r.ok).length;
        setStatus(
          `Consulta concluída: ${okCount}/${resultados.length} documento(s) encontrado(s).`,
          okCount > 0 ? 'sucesso' : 'info',
        );
      }
    } catch (err) {
      setStatus(`Erro na consulta Infojud: ${err instanceof Error ? err.message : String(err)}`, 'erro');
    } finally {
      btnConsultar.disabled = false;
    }
  });

  btnJuntar.addEventListener('click', async () => {
    if (!idProcesso || ultimosItensCertidao.length === 0) return;
    btnJuntar.disabled = true;
    setStatus('Juntando certidão INFOJUD via API...');
    try {
      await juntarCertidaoInfojudApi(idProcesso, ultimosItensCertidao, client);
      setStatus('Certidão INFOJUD juntada com sucesso via API!', 'sucesso');
      mostrarToast('Certidão INFOJUD juntada via API.', { tipo: 'sucesso' });
      opts.onCertidaoJuntada?.(idProcesso);
    } catch (err) {
      setStatus(`Erro ao juntar certidão: ${err instanceof Error ? err.message : String(err)}`, 'erro');
      btnJuntar.disabled = false;
    }
  });

  function fechar() {
    backdrop.remove();
  }

  btnClose.addEventListener('click', fechar);
  backdrop.addEventListener('click', (ev) => {
    if (ev.target === backdrop) fechar();
  });

  return { fechar };
}
