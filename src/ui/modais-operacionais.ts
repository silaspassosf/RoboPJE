import { PjeApiClient, normalizarTexto, pjeClientPadrao } from '@/core/http/pje-client';
import {
  DestinatarioPec,
  DestinatarioSelecionadoPec,
  PoloPecCodigo,
  executarComunicacaoPec,
  listarDestinatariosProcesso,
} from '@/pje-api/pec';
import { injetarEstiloUnico } from '@/ui/dialog-kit';
import { mostrarToast } from '@/ui/toasts-e-progresso';

export type MeioExpedicaoCodigo = '' | 'J' | 'P' | 'C' | 'E' | 'M' | 'S' | 'T';

export type ModoInsercaoModelo = 'substituir' | 'apos_vistos' | 'anexar_final';

export interface ResultadoModalAnexarPdf {
  nomeArquivo: string;
  conteudoBase64: string;
  tamanho: number;
  tipo: string;
  descricao: string;
  sigilo: string;
}

export interface AbrirModalAnexarPdfOptions {
  titulo?: string;
  tipo?: string;
  descricao?: string;
  sigilo?: string;
  shadowRoot?: ShadowRoot;
}

export interface DestinatarioSelecionado extends DestinatarioSelecionadoPec {
  dest: DestinatarioPec;
  qtd: number;
  meio: MeioExpedicaoCodigo | string | null;
}

export interface AbrirModalEscolherDestinatariosOptions {
  partes: readonly DestinatarioPec[];
  titulo?: string;
  permitirEscolhaMeio?: boolean;
  forcarCorreiosPadrao?: boolean;
  naoBloqueante?: boolean;
  shadowRoot?: ShadowRoot;
}

export interface AcaoCtrlComunicacao {
  id?: string;
  nm_botao?: string;
  nome?: string;
  modelo?: string;
  tipo?: string;
  subtipo?: string;
  tipo_prazo?: string;
  prazo?: string | number;
  descricao?: string;
  sigilo?: string | boolean;
  comandosEspeciais?: string;
  [chave: string]: unknown;
}

export interface ItemLoteCtrlComunicacao {
  acao: AcaoCtrlComunicacao;
  destinatarios: DestinatarioSelecionado[];
}

export interface AbrirCtrlComunicacaoOptions {
  acao: AcaoCtrlComunicacao;
  idProcesso?: number | null;
  partes?: readonly DestinatarioPec[];
  shadowRoot?: ShadowRoot;
  client?: PjeApiClient;
  onExecutarLote?: (itens: ItemLoteCtrlComunicacao[]) => void | Promise<unknown>;
}

export interface AbrirModalEscolherModoModeloOptions {
  titulo?: string;
  shadowRoot?: ShadowRoot;
}

const MODAL_PDF_ID = 'pjeactions-anexar-pdf-modal';
const MODAL_DEST_ID = 'pjeactions-escolher-dest-modal';
const MODAL_CTRL_COM_ID = 'pjeactions-ctrl-comunicacao-modal';
const MODAL_MODO_MODELO_ID = 'pjeactions-modo-modelo-modal';

const MODAIS_OPERACIONAIS_CSS = `
#${MODAL_PDF_ID},
#${MODAL_DEST_ID},
#${MODAL_MODO_MODELO_ID} {
  font-family: system-ui, -apple-system, sans-serif;
  box-sizing: border-box;
}
#${MODAL_CTRL_COM_ID},
[data-pjeactions-escolher-dest="1"] {
  font-family: system-ui, -apple-system, sans-serif;
  box-sizing: border-box;
}
#${MODAL_PDF_ID} *,
#${MODAL_DEST_ID} *,
#${MODAL_CTRL_COM_ID} *,
#${MODAL_MODO_MODELO_ID} *,
[data-pjeactions-escolher-dest="1"] * {
  box-sizing: border-box;
}
`;

function garantirEstiloModaisOperacionais(shadowRoot?: ShadowRoot): void {
  injetarEstiloUnico('rp-modais-operacionais', MODAIS_OPERACIONAIS_CSS, shadowRoot ?? document);
}

const MEIOS_EXPEDICAO: ReadonlyArray<{ codigo: MeioExpedicaoCodigo; label: string }> = [
  { codigo: '', label: 'Padrão do PJe' },
  { codigo: 'J', label: 'J — Domicílio Eletrônico' },
  { codigo: 'P', label: 'P — Diário Eletrônico' },
  { codigo: 'C', label: 'C — Correios / AR' },
  { codigo: 'E', label: 'E — Sistema' },
  { codigo: 'M', label: 'M — Mandado' },
  { codigo: 'S', label: 'S — Em Mãos' },
  { codigo: 'T', label: 'T — Telefone / WhatsApp' },
];

const BADGE_POLO: Record<PoloPecCodigo, { txt: string; bg: string; fg: string }> = {
  A: { txt: 'Ativo', bg: '#dbeafe', fg: '#1d4ed8' },
  P: { txt: 'Passivo', bg: '#fee2e2', fg: '#b91c1c' },
  T: { txt: 'Terceiro', bg: '#fef3c7', fg: '#92400e' },
};

function obterRaizModal(shadowRoot?: ShadowRoot): ParentNode {
  return shadowRoot ?? document.body;
}

function removerExistente(id: string, shadowRoot?: ShadowRoot): void {
  const prev = shadowRoot?.getElementById(id) ?? document.getElementById(id);
  if (prev) prev.remove();
}

function lerArquivoPdfComoBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result ?? '');
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Falha ao ler arquivo PDF local'));
    reader.readAsDataURL(file);
  });
}

function poloDeDestinatario(d: DestinatarioPec): PoloPecCodigo {
  const p = String(d._poloOrigem ?? '').toUpperCase();
  if (p === 'A' || p === 'P' || p === 'T') return p;
  return 'P';
}

function temDomicilioParte(d: DestinatarioPec): boolean {
  return Boolean(d && (d.domicilioEletronico === true || d.ehDomicilioEletronico === true));
}

function meioPadraoParte(d: DestinatarioPec, forcarCorreios = false): MeioExpedicaoCodigo {
  if (forcarCorreios) return 'C';
  if (d?.tipoDestinatario?.representado) return 'P';
  if (temDomicilioParte(d)) return 'J';
  return 'C';
}

function acaoForcaCorreios(acao: AcaoCtrlComunicacao): boolean {
  const nm = normalizarTexto(acao.nm_botao ?? acao.nome ?? '');
  const mod = normalizarTexto(acao.modelo ?? '');
  const desc = normalizarTexto(acao.descricao ?? '');
  return (
    nm.includes('-ar') ||
    mod.startsWith('ar-') ||
    mod.startsWith('arv') ||
    nm === 'exeq' ||
    mod === 'xsexeq' ||
    desc.includes('correio') ||
    desc.includes('pessoal')
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// 1. MODAL ANEXAR PDF (drag-and-drop / file input -> Base64)
// ══════════════════════════════════════════════════════════════════════════════

export function abrirModalAnexarPdf(
  opts: AbrirModalAnexarPdfOptions = {},
): Promise<ResultadoModalAnexarPdf | null> {
  if (typeof document === 'undefined') return Promise.resolve(null);

  return new Promise((resolve) => {
    garantirEstiloModaisOperacionais(opts.shadowRoot);
    const raiz = obterRaizModal(opts.shadowRoot);
    removerExistente(MODAL_PDF_ID, opts.shadowRoot);

    let arquivoSelecionado: File | null = null;
    let encerrado = false;

    const concluir = (val: ResultadoModalAnexarPdf | null) => {
      if (encerrado) return;
      encerrado = true;
      document.removeEventListener('keydown', onKey);
      overlay.remove();
      resolve(val);
    };

    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') concluir(null);
    };
    document.addEventListener('keydown', onKey);

    const overlay = document.createElement('div');
    overlay.id = MODAL_PDF_ID;
    overlay.style.cssText =
      'position:fixed;inset:0;z-index:2147483647;background:rgba(15,23,42,.62);backdrop-filter:blur(2px);' +
      'display:flex;align-items:center;justify-content:center;padding:16px;font-family:system-ui,-apple-system,sans-serif;';
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) concluir(null);
    });

    const box = document.createElement('div');
    box.style.cssText =
      'width:460px;max-width:96vw;background:#fff;border-radius:12px;box-shadow:0 20px 50px rgba(0,0,0,.35);' +
      'overflow:hidden;border:1px solid #cbd5e1;color:#0f172a;';

    const hdr = document.createElement('div');
    hdr.style.cssText =
      'background:#0f172a;color:#fff;padding:12px 16px;display:flex;align-items:center;justify-content:space-between;';
    const tit = document.createElement('div');
    tit.style.cssText = 'font-weight:700;font-size:13.5px;';
    const tituloAcao = opts.titulo?.trim() || 'Anexar PDF';
    tit.textContent = opts.tipo ? `📎 ${tituloAcao} — ${opts.tipo}` : `📎 ${tituloAcao}`;
    const btnX = document.createElement('button');
    btnX.type = 'button';
    btnX.textContent = '✕';
    btnX.style.cssText = 'background:transparent;border:none;color:#94a3b8;font-size:16px;cursor:pointer;padding:0 4px;';
    btnX.onclick = () => concluir(null);
    hdr.append(tit, btnX);

    const body = document.createElement('div');
    body.style.cssText = 'padding:14px 16px;display:flex;flex-direction:column;gap:12px;';

    const dropZone = document.createElement('label');
    dropZone.style.cssText =
      'border:2px dashed #94a3b8;border-radius:10px;padding:18px 12px;text-align:center;cursor:pointer;' +
      'background:#f8fafc;transition:all .15s;display:flex;flex-direction:column;align-items:center;gap:6px;';
    const inpFile = document.createElement('input');
    inpFile.type = 'file';
    inpFile.accept = 'application/pdf,.pdf';
    inpFile.style.display = 'none';
    const dzIcon = document.createElement('div');
    dzIcon.style.cssText = 'font-size:24px;';
    dzIcon.textContent = '📄';
    const dzTxt = document.createElement('div');
    dzTxt.style.cssText = 'font-size:12.5px;font-weight:600;color:#1e293b;';
    dzTxt.textContent = 'Clique para selecionar um arquivo PDF ou arraste aqui';
    const dzSub = document.createElement('div');
    dzSub.style.cssText = 'font-size:11px;color:#64748b;';
    dzSub.textContent = 'Formato aceito: .pdf';
    dropZone.append(inpFile, dzIcon, dzTxt, dzSub);

    const lblTipo = document.createElement('label');
    lblTipo.style.cssText = 'display:flex;flex-direction:column;gap:4px;font-size:11.5px;font-weight:600;color:#334155;';
    lblTipo.textContent = 'Tipo de Documento';
    const selTipo = document.createElement('select');
    selTipo.dataset.role = 'anexar-pdf-tipo';
    selTipo.style.cssText =
      'padding:7px 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:12.5px;color:#0f172a;background:#fff;';
    const tiposPadraoPdf = [
      'Certidão',
      'Planilha de Atualização de Cálculos',
      'Extrato Bancário',
      'Ofício',
      'Mandado',
      'Comprovante',
      'Documento Diverso',
    ];
    const tipoIniRaw = String(opts.tipo ?? '').trim() || 'Certidão';
    const tipoNormIni = normalizarTexto(tipoIniRaw);
    const tipoListaMatch = tiposPadraoPdf.find((t) => normalizarTexto(t) === tipoNormIni);
    const opcoesTipo = tipoListaMatch ? tiposPadraoPdf : [tipoIniRaw, ...tiposPadraoPdf];
    for (const nomeTipo of opcoesTipo) {
      const o = document.createElement('option');
      o.value = nomeTipo;
      o.textContent = nomeTipo;
      selTipo.appendChild(o);
    }
    selTipo.value = tipoListaMatch ?? tipoIniRaw;
    lblTipo.appendChild(selTipo);

    const lblDesc = document.createElement('label');
    lblDesc.style.cssText = 'display:flex;flex-direction:column;gap:4px;font-size:11.5px;font-weight:600;color:#334155;';
    lblDesc.textContent = 'Descrição / Título no PJe';
    const inpDesc = document.createElement('input');
    inpDesc.type = 'text';
    const descLimpa = String(opts.descricao ?? '').trim();
    inpDesc.value = descLimpa === '-' ? '' : descLimpa;
    inpDesc.placeholder = 'Ex.: Comprovante, Simba, Certidão (se vazio, usa o nome do PDF)';
    inpDesc.style.cssText = 'padding:7px 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:12.5px;color:#0f172a;';
    lblDesc.appendChild(inpDesc);

    const lblSig = document.createElement('label');
    lblSig.style.cssText = 'display:flex;flex-direction:column;gap:4px;font-size:11.5px;font-weight:600;color:#334155;';
    lblSig.textContent = 'Sigilo / Visibilidade';
    const selSig = document.createElement('select');
    selSig.style.cssText =
      'padding:7px 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:12.5px;color:#0f172a;background:#fff;';
    for (const op of [
      { value: 'não', label: 'Não sigiloso' },
      { value: 'sim', label: 'Sigiloso (sem visibilidade extra)' },
      { value: 'sim[Polo Ativo]', label: 'Sigiloso + Visibilidade Polo Ativo' },
      { value: 'sim[Polo Passivo]', label: 'Sigiloso + Visibilidade Polo Passivo' },
    ]) {
      const o = document.createElement('option');
      o.value = op.value;
      o.textContent = op.label;
      selSig.appendChild(o);
    }
    const sigNorm = normalizarTexto(opts.sigilo ?? 'nao');
    if (sigNorm.includes('polo ativo')) selSig.value = 'sim[Polo Ativo]';
    else if (sigNorm.includes('polo passivo')) selSig.value = 'sim[Polo Passivo]';
    else if (sigNorm === 'sim' || sigNorm === 'true') selSig.value = 'sim';
    else selSig.value = 'não';
    lblSig.appendChild(selSig);

    const errBox = document.createElement('div');
    errBox.style.cssText =
      'display:none;color:#b91c1c;background:#fef2f2;border:1px solid #fecaca;border-radius:6px;padding:7px 10px;font-size:11.5px;';

    const ftr = document.createElement('div');
    ftr.style.cssText =
      'padding:10px 16px;background:#f8fafc;border-top:1px solid #e2e8f0;display:flex;justify-content:flex-end;gap:8px;';
    const btnCancel = document.createElement('button');
    btnCancel.type = 'button';
    btnCancel.textContent = 'Cancelar';
    btnCancel.style.cssText =
      'padding:7px 14px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;color:#334155;font-size:12px;font-weight:600;cursor:pointer;';
    btnCancel.onclick = () => concluir(null);

    const btnOk = document.createElement('button');
    btnOk.type = 'button';
    btnOk.textContent = '📎 Anexar PDF via API';
    btnOk.disabled = true;
    btnOk.style.cssText =
      'padding:7px 14px;border:none;border-radius:6px;background:#ea580c;color:#fff;font-size:12px;font-weight:700;cursor:pointer;opacity:.5;';

    const aplicarArquivo = (file: File | undefined | null) => {
      if (!file) return;
      const ehPdfFile = /\.pdf$/i.test(file.name || '') || file.type === 'application/pdf';
      if (!ehPdfFile) {
        errBox.textContent = 'Selecione um arquivo no formato PDF (.pdf).';
        errBox.style.display = 'block';
        return;
      }
      errBox.style.display = 'none';
      arquivoSelecionado = file;
      const kb = (file.size / 1024).toFixed(1);
      dzTxt.textContent = `✅ ${file.name}`;
      dzSub.textContent = `${kb} KB — clique para trocar`;
      dropZone.style.borderColor = '#16a34a';
      dropZone.style.background = '#f0fdf4';
      if (!inpDesc.value.trim()) {
        inpDesc.value = file.name.replace(/\.pdf$/i, '').trim();
      }
      btnOk.disabled = false;
      btnOk.style.opacity = '1';
    };

    inpFile.addEventListener('change', () => {
      aplicarArquivo(inpFile.files?.[0]);
    });
    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.style.borderColor = '#2563eb';
      dropZone.style.background = '#eff6ff';
    });
    dropZone.addEventListener('dragleave', () => {
      dropZone.style.borderColor = arquivoSelecionado ? '#16a34a' : '#94a3b8';
      dropZone.style.background = arquivoSelecionado ? '#f0fdf4' : '#f8fafc';
    });
    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      aplicarArquivo(e.dataTransfer?.files?.[0]);
    });

    btnOk.onclick = async () => {
      if (!arquivoSelecionado) return;
      btnOk.disabled = true;
      btnOk.textContent = '⏳ Convertendo PDF...';
      try {
        const conteudoBase64 = await lerArquivoPdfComoBase64(arquivoSelecionado);
        const nomeArquivo = arquivoSelecionado.name || 'documento.pdf';
        const descricaoFinal = inpDesc.value.trim() || nomeArquivo.replace(/\.pdf$/i, '').trim();
        concluir({
          nomeArquivo,
          conteudoBase64,
          tamanho: arquivoSelecionado.size,
          tipo: selTipo.value || 'Certidão',
          descricao: descricaoFinal,
          sigilo: selSig.value,
        });
      } catch (err) {
        errBox.textContent = err instanceof Error ? err.message : String(err);
        errBox.style.display = 'block';
        btnOk.disabled = false;
        btnOk.textContent = '📎 Anexar PDF via API';
      }
    };

    ftr.append(btnCancel, btnOk);
    body.append(dropZone, lblTipo, lblDesc, lblSig, errBox);
    box.append(hdr, body, ftr);
    overlay.appendChild(box);
    raiz.appendChild(overlay);
  });
}

// ══════════════════════════════════════════════════════════════════════════════
// 2. MODAL ESCOLHER DESTINATÁRIOS (Polos + Meio E/C/M/S/T + Cópias)
// ══════════════════════════════════════════════════════════════════════════════

let _escolherDestSeq = 0;

export function abrirModalEscolherDestinatarios(
  opts: AbrirModalEscolherDestinatariosOptions,
): Promise<DestinatarioSelecionado[] | null> {
  if (typeof document === 'undefined') return Promise.resolve(null);

  return new Promise((resolve) => {
    garantirEstiloModaisOperacionais(opts.shadowRoot);
    const raiz = obterRaizModal(opts.shadowRoot);
    const naoBloqueante = Boolean(opts.naoBloqueante);
    const permitirEscolhaMeio = opts.permitirEscolhaMeio !== false;
    const forcarCorreios = Boolean(opts.forcarCorreiosPadrao);
    const modalId = naoBloqueante ? `${MODAL_DEST_ID}-${++_escolherDestSeq}` : MODAL_DEST_ID;

    if (!naoBloqueante) {
      removerExistente(modalId, opts.shadowRoot);
    }

    const overlay = document.createElement('div');
    overlay.id = modalId;
    overlay.setAttribute('data-pjeactions-escolher-dest', '1');
    overlay.style.cssText = naoBloqueante
      ? 'position:fixed;top:56px;left:40px;z-index:2147483645;font-family:system-ui,-apple-system,sans-serif;pointer-events:auto;'
      : 'position:fixed;inset:0;z-index:2147483647;background:rgba(15,23,42,.58);display:flex;align-items:center;justify-content:center;font-family:system-ui,-apple-system,sans-serif;padding:16px;';

    const dlg = document.createElement('div');
    dlg.style.cssText =
      'width:780px;max-width:94vw;max-height:82vh;background:#fff;border-radius:12px;' +
      'border:1px solid #cbd5e1;box-shadow:0 20px 55px rgba(15,23,42,.38);display:flex;flex-direction:column;overflow:hidden;color:#0f172a;';

    const hdr = document.createElement('div');
    hdr.style.cssText =
      'padding:11px 14px;background:#0f172a;color:#fff;display:flex;align-items:center;justify-content:space-between;gap:8px;' +
      (naoBloqueante ? 'cursor:move;user-select:none;' : '');
    const tit = document.createElement('div');
    tit.textContent = `👥 Escolher destinatários — ${opts.titulo || 'Comunicação'}`;
    tit.style.cssText = 'font:700 13.5px system-ui;';
    const btnX = document.createElement('button');
    btnX.type = 'button';
    btnX.textContent = '✕';
    btnX.style.cssText = 'background:transparent;border:none;color:#cbd5e1;font-size:16px;cursor:pointer;padding:2px 6px;';
    hdr.append(tit, btnX);

    const tools = document.createElement('div');
    tools.style.cssText =
      'padding:8px 14px;background:#f8fafc;border-bottom:1px solid #e2e8f0;display:flex;align-items:center;gap:6px;flex-wrap:wrap;';
    const inpBusca = document.createElement('input');
    inpBusca.type = 'search';
    inpBusca.placeholder = 'Filtrar parte por nome, CPF/CNPJ ou polo...';
    inpBusca.style.cssText = 'flex:1;min-width:180px;padding:5px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;outline:none;';

    const poloBtns = new Map<PoloPecCodigo | 'TODOS', HTMLButtonElement>();
    let filtroPolo: PoloPecCodigo | 'TODOS' = 'TODOS';

    const criarChipPolo = (codigo: PoloPecCodigo | 'TODOS', label: string) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText =
        'padding:4px 8px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;color:#334155;font:600 11px system-ui;cursor:pointer;';
      b.onclick = () => {
        filtroPolo = codigo;
        aplicarFiltros();
      };
      poloBtns.set(codigo, b);
      return b;
    };

    const lblTodos = document.createElement('label');
    lblTodos.style.cssText =
      'display:inline-flex;align-items:center;gap:4px;font:600 11.5px system-ui;color:#334155;cursor:pointer;white-space:nowrap;';
    const cbTodos = document.createElement('input');
    cbTodos.type = 'checkbox';
    lblTodos.append(cbTodos, 'Todos');

    tools.append(
      inpBusca,
      criarChipPolo('TODOS', 'Todos'),
      criarChipPolo('A', 'Ativo'),
      criarChipPolo('P', 'Passivo'),
      criarChipPolo('T', 'Terceiros'),
      lblTodos,
    );

    const wrap = document.createElement('div');
    wrap.style.cssText = 'flex:1;overflow-y:auto;';
    const tbl = document.createElement('table');
    tbl.style.cssText = 'width:100%;border-collapse:collapse;font:12px system-ui;color:#0f172a;';
    const thead = document.createElement('thead');
    thead.innerHTML =
      '<tr style="background:#f1f5f9;border-bottom:1px solid #e2e8f0;position:sticky;top:0;z-index:1;">' +
      '<th style="padding:8px 10px;width:36px;text-align:center;">Sel.</th>' +
      '<th style="padding:8px 8px;text-align:left;">Parte do processo</th>' +
      (permitirEscolhaMeio ? '<th style="padding:8px 8px;width:205px;text-align:center;">Meio de expedição</th>' : '') +
      '<th style="padding:8px 10px;width:90px;text-align:center;">Cópias</th>' +
      '</tr>';
    const tbody = document.createElement('tbody');
    tbl.append(thead, tbody);
    wrap.appendChild(tbl);

    interface EstadoLinhaDest {
      dest: DestinatarioPec;
      polo: PoloPecCodigo;
      checked: boolean;
      qtd: number;
      meio: MeioExpedicaoCodigo | null;
    }

    const estado: EstadoLinhaDest[] = (opts.partes ?? []).map((dest) => ({
      dest,
      polo: poloDeDestinatario(dest),
      checked: false,
      qtd: 1,
      meio: permitirEscolhaMeio ? meioPadraoParte(dest, forcarCorreios) : null,
    }));

    const linhasDom: Array<{
      tr: HTMLTableRowElement;
      cb: HTMLInputElement;
      st: EstadoLinhaDest;
      textoBusca: string;
    }> = [];

    const ftr = document.createElement('div');
    ftr.style.cssText =
      'padding:10px 14px;background:#f8fafc;border-top:1px solid #e2e8f0;display:flex;align-items:center;justify-content:space-between;gap:8px;';
    const resumo = document.createElement('div');
    resumo.style.cssText = 'font:600 12px system-ui;color:#475569;';
    const btnsFtr = document.createElement('div');
    btnsFtr.style.cssText = 'display:flex;gap:8px;';
    const btnCanc = document.createElement('button');
    btnCanc.type = 'button';
    btnCanc.textContent = 'Cancelar';
    btnCanc.style.cssText =
      'padding:7px 14px;border:1px solid #cbd5e1;border-radius:7px;background:#fff;color:#334155;font:600 12px system-ui;cursor:pointer;';
    const btnConf = document.createElement('button');
    btnConf.type = 'button';
    btnConf.textContent = 'Confirmar';
    btnConf.style.cssText =
      'padding:7px 16px;border:none;border-radius:7px;background:#1d4ed8;color:#fff;font:700 12px system-ui;cursor:pointer;';
    btnsFtr.append(btnCanc, btnConf);
    ftr.append(resumo, btnsFtr);

    function atualizarResumo(): void {
      const sels = estado.filter((e) => e.checked);
      const totalInt = sels.reduce((acc, e) => acc + Math.max(1, Number(e.qtd) || 1), 0);
      resumo.textContent = sels.length
        ? `${sels.length} parte(s) · ${totalInt} expedição(ões)`
        : 'Nenhuma parte selecionada';
      btnConf.disabled = !sels.length;
      btnConf.style.opacity = sels.length ? '1' : '.5';
      const visiveis = linhasDom.filter((l) => l.tr.style.display !== 'none');
      cbTodos.checked = visiveis.length > 0 && visiveis.every((l) => l.st.checked);
    }

    function aplicarFiltros(): void {
      const q = normalizarTexto(inpBusca.value);
      for (const [cod, btn] of poloBtns.entries()) {
        const ativo = filtroPolo === cod;
        btn.style.background = ativo ? '#0f172a' : '#fff';
        btn.style.color = ativo ? '#fff' : '#334155';
        btn.style.borderColor = ativo ? '#0f172a' : '#cbd5e1';
      }
      for (const l of linhasDom) {
        const okPolo = filtroPolo === 'TODOS' || l.st.polo === filtroPolo;
        const okTexto = !q || l.textoBusca.includes(q);
        l.tr.style.display = okPolo && okTexto ? '' : 'none';
      }
      atualizarResumo();
    }

    for (const st of estado) {
      const d = st.dest;
      const tr = document.createElement('tr');
      tr.style.cssText = 'border-bottom:1px solid #f1f5f9;';

      const tdCb = document.createElement('td');
      tdCb.style.cssText = 'padding:8px 10px;text-align:center;';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = false;
      cb.style.cssText = 'width:15px;height:15px;cursor:pointer;';
      tdCb.appendChild(cb);

      const tdNome = document.createElement('td');
      tdNome.style.cssText = 'padding:8px 8px;cursor:pointer;';
      const bp = BADGE_POLO[st.polo];
      const badge = document.createElement('span');
      badge.textContent = bp.txt;
      badge.style.cssText = `display:inline-block;padding:1px 6px;border-radius:999px;font:700 10px system-ui;margin-right:6px;background:${bp.bg};color:${bp.fg};`;
      const nomeEl = document.createElement('span');
      nomeEl.textContent = String(d.nome ?? d.nomeParte ?? '(sem nome)');
      nomeEl.style.cssText = 'font-weight:600;';
      tdNome.append(badge, nomeEl);
      const docVal = String(d.documento ?? d.cpf ?? d.cnpj ?? '').trim();
      if (docVal) {
        const docEl = document.createElement('div');
        docEl.textContent = `${docVal}${temDomicilioParte(d) ? ' · Domicílio Eletrônico' : ''}`;
        docEl.style.cssText = 'font:11px system-ui;color:#64748b;margin-top:2px;';
        tdNome.appendChild(docEl);
      }

      const syncRow = (forcarChecked?: boolean) => {
        if (typeof forcarChecked === 'boolean') cb.checked = forcarChecked;
        st.checked = cb.checked;
        tr.style.background = st.checked ? '#eff6ff' : '';
        atualizarResumo();
      };

      let tdMeio: HTMLTableCellElement | null = null;
      if (permitirEscolhaMeio) {
        tdMeio = document.createElement('td');
        tdMeio.style.cssText = 'padding:8px 6px;text-align:center;';
        const selMeio = document.createElement('select');
        selMeio.style.cssText =
          'width:100%;max-width:190px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:6px;font:600 11.5px system-ui;background:#fff;color:#0f172a;';
        for (const m of MEIOS_EXPEDICAO) {
          const o = document.createElement('option');
          o.value = m.codigo;
          o.textContent = m.label;
          if (st.meio === m.codigo) o.selected = true;
          selMeio.appendChild(o);
        }
        selMeio.addEventListener('change', () => {
          st.meio = selMeio.value as MeioExpedicaoCodigo;
          if (!cb.checked) syncRow(true);
        });
        tdMeio.appendChild(selMeio);
      }

      const tdQtd = document.createElement('td');
      tdQtd.style.cssText = 'padding:8px 10px;text-align:center;';
      const inpQtd = document.createElement('input');
      inpQtd.type = 'number';
      inpQtd.min = '1';
      inpQtd.max = '10';
      inpQtd.value = '1';
      inpQtd.style.cssText =
        'width:56px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:6px;font:600 12px system-ui;text-align:center;';
      tdQtd.appendChild(inpQtd);

      cb.addEventListener('change', () => syncRow());
      tdNome.addEventListener('click', () => syncRow(!cb.checked));
      inpQtd.addEventListener('input', () => {
        st.qtd = Math.max(1, Math.min(10, Number.parseInt(inpQtd.value, 10) || 1));
        if (!cb.checked) syncRow(true);
        else atualizarResumo();
      });

      tr.append(tdCb, tdNome);
      if (tdMeio) tr.appendChild(tdMeio);
      tr.appendChild(tdQtd);
      tbody.appendChild(tr);

      linhasDom.push({
        tr,
        cb,
        st,
        textoBusca: normalizarTexto(`${d.nome ?? d.nomeParte ?? ''} ${docVal} ${bp.txt}`),
      });
    }

    inpBusca.addEventListener('input', aplicarFiltros);
    cbTodos.addEventListener('change', () => {
      const marcar = cbTodos.checked;
      for (const l of linhasDom) {
        if (l.tr.style.display === 'none') continue;
        l.cb.checked = marcar;
        l.st.checked = marcar;
        l.tr.style.background = marcar ? '#eff6ff' : '';
      }
      atualizarResumo();
    });

    let encerrado = false;
    const fechar = (resultado: DestinatarioSelecionado[] | null) => {
      if (encerrado) return;
      encerrado = true;
      document.removeEventListener('keydown', onKey);
      overlay.remove();
      resolve(resultado);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !naoBloqueante) fechar(null);
    };
    document.addEventListener('keydown', onKey);
    btnX.onclick = () => fechar(null);
    btnCanc.onclick = () => fechar(null);
    if (!naoBloqueante) {
      overlay.addEventListener('click', (ev) => {
        if (ev.target === overlay) fechar(null);
      });
    }
    btnConf.onclick = () => {
      const sels: DestinatarioSelecionado[] = estado
        .filter((e) => e.checked)
        .map((e) => ({
          dest: e.dest,
          qtd: Math.max(1, Math.min(10, Number(e.qtd) || 1)),
          meio: e.meio ?? null,
        }));
      if (!sels.length) return;
      fechar(sels);
    };

    aplicarFiltros();
    dlg.append(hdr, tools, wrap, ftr);
    overlay.appendChild(dlg);
    raiz.appendChild(overlay);
    setTimeout(() => inpBusca.focus(), 20);
  });
}

// ══════════════════════════════════════════════════════════════════════════════
// 3. DIALOG NÃO-BLOQUEANTE CTRL+CLIQUE — PEC MULTI-AÇÃO
// ══════════════════════════════════════════════════════════════════════════════

interface EstadoCtrlComunicacaoGlobal {
  acoes: AcaoCtrlComunicacao[];
  atualizarAcoes: () => void;
  fechar: () => void;
  el: HTMLElement;
}

let _ctrlComState: EstadoCtrlComunicacaoGlobal | null = null;

function chaveAcaoCtrl(a: AcaoCtrlComunicacao): string {
  return `${a.nm_botao ?? a.nome ?? ''}|${a.modelo ?? ''}|${a.tipo ?? ''}|${a.subtipo ?? ''}`;
}

export async function abrirOuAdicionarCtrlComunicacao(
  opts: AbrirCtrlComunicacaoOptions,
): Promise<void> {
  if (typeof document === 'undefined') return;
  garantirEstiloModaisOperacionais(opts.shadowRoot);
  const raiz = obterRaizModal(opts.shadowRoot);
  const nomeNova = String(opts.acao.nm_botao ?? opts.acao.nome ?? 'Comunicação');

  // Se a dialog não-bloqueante já está aberta, apenas acumula a ação
  if (_ctrlComState && _ctrlComState.el.isConnected) {
    const kNova = chaveAcaoCtrl(opts.acao);
    const existe = _ctrlComState.acoes.some((a) => chaveAcaoCtrl(a) === kNova);
    if (!existe) {
      _ctrlComState.acoes.push(opts.acao);
      mostrarToast(`➕ Ação "${nomeNova}" adicionada à dialog de Comunicação.`, {
        tipo: 'info',
        duracaoMs: 2500,
      });
    } else {
      mostrarToast(`ℹ️ Ação "${nomeNova}" já está disponível no dropdown.`, {
        tipo: 'info',
        duracaoMs: 2000,
      });
    }
    _ctrlComState.atualizarAcoes();
    return;
  }

  let destLista: DestinatarioPec[] = Array.isArray(opts.partes) ? [...opts.partes] : [];
  if (!destLista.length && opts.idProcesso) {
    try {
      destLista = await listarDestinatariosProcesso(
        opts.idProcesso,
        ['A', 'P', 'T'],
        opts.client ?? pjeClientPadrao,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      mostrarToast(`❌ Erro ao carregar partes: ${msg}`, { tipo: 'erro', duracaoMs: 4500 });
      return;
    }
  }
  if (!destLista.length) {
    mostrarToast('⚠️ Nenhuma parte encontrada no processo.', { tipo: 'aviso', duracaoMs: 3600 });
    return;
  }

  const acoes: AcaoCtrlComunicacao[] = [opts.acao];

  const overlay = document.createElement('div');
  overlay.id = MODAL_CTRL_COM_ID;
  overlay.setAttribute('data-pjeactions-escolher-dest', '1');
  overlay.style.cssText =
    'position:fixed;top:56px;left:36px;z-index:2147483645;font-family:system-ui,-apple-system,sans-serif;pointer-events:auto;';

  const dlg = document.createElement('div');
  dlg.style.cssText =
    'width:900px;max-width:94vw;max-height:82vh;background:#fff;border-radius:12px;' +
    'border:1px solid #cbd5e1;box-shadow:0 20px 55px rgba(15,23,42,.38);display:flex;flex-direction:column;overflow:hidden;color:#0f172a;';

  const hdr = document.createElement('div');
  hdr.style.cssText =
    'padding:11px 14px;background:#0f172a;color:#fff;display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:move;user-select:none;';
  const tit = document.createElement('div');
  tit.textContent = '👥 Escolher Destinatário — Comunicação (Ctrl+Clique)';
  tit.style.cssText = 'font:700 13.5px system-ui;';
  const btnX = document.createElement('button');
  btnX.type = 'button';
  btnX.textContent = '✕';
  btnX.style.cssText = 'background:transparent;border:none;color:#cbd5e1;font-size:16px;cursor:pointer;padding:2px 6px;';
  hdr.append(tit, btnX);

  hdr.addEventListener('pointerdown', (ev) => {
    if (ev.target === btnX) return;
    const rect = overlay.getBoundingClientRect();
    const dx = ev.clientX - rect.left;
    const dy = ev.clientY - rect.top;
    const onMove = (mv: PointerEvent) => {
      overlay.style.left = `${Math.max(4, mv.clientX - dx)}px`;
      overlay.style.top = `${Math.max(4, mv.clientY - dy)}px`;
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  });

  const banner = document.createElement('div');
  banner.style.cssText =
    'padding:7px 14px;background:#eff6ff;border-bottom:1px solid #bfdbfe;color:#1e40af;font:500 11.5px/1.35 system-ui;';

  const tools = document.createElement('div');
  tools.style.cssText =
    'padding:8px 14px;background:#f8fafc;border-bottom:1px solid #e2e8f0;display:flex;align-items:center;gap:8px;';
  const inpBusca = document.createElement('input');
  inpBusca.type = 'search';
  inpBusca.placeholder = 'Filtrar parte por nome, CPF/CNPJ ou polo...';
  inpBusca.style.cssText = 'flex:1;padding:5px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;outline:none;';
  const lblTodos = document.createElement('label');
  lblTodos.style.cssText =
    'display:inline-flex;align-items:center;gap:5px;font:600 11.5px system-ui;color:#334155;cursor:pointer;white-space:nowrap;';
  const cbTodos = document.createElement('input');
  cbTodos.type = 'checkbox';
  lblTodos.append(cbTodos, 'Todos');
  tools.append(inpBusca, lblTodos);

  const wrap = document.createElement('div');
  wrap.style.cssText = 'flex:1;overflow-y:auto;';
  const tbl = document.createElement('table');
  tbl.style.cssText = 'width:100%;border-collapse:collapse;font:12px system-ui;color:#0f172a;';
  const thead = document.createElement('thead');
  thead.innerHTML =
    '<tr style="background:#f1f5f9;border-bottom:1px solid #e2e8f0;position:sticky;top:0;z-index:1;">' +
    '<th style="padding:8px 10px;width:36px;text-align:center;">Sel.</th>' +
    '<th style="padding:8px 8px;text-align:left;">Parte do processo</th>' +
    '<th style="padding:8px 8px;width:210px;text-align:center;">Ação</th>' +
    '<th style="padding:8px 6px;width:190px;text-align:center;">Meio</th>' +
    '<th style="padding:8px 10px;width:85px;text-align:center;">Cópias</th>' +
    '</tr>';
  const tbody = document.createElement('tbody');
  tbl.append(thead, tbody);
  wrap.appendChild(tbl);

  interface EstadoLinhaCtrl {
    dest: DestinatarioPec;
    checked: boolean;
    acaoIdx: number;
    qtd: number;
    meio: MeioExpedicaoCodigo;
  }

  const estado: EstadoLinhaCtrl[] = destLista.map((dest) => ({
    dest,
    checked: false,
    acaoIdx: 0,
    qtd: 1,
    meio: meioPadraoParte(dest, acaoForcaCorreios(acoes[0]!)),
  }));

  const ftr = document.createElement('div');
  ftr.style.cssText =
    'padding:10px 14px;background:#f8fafc;border-top:1px solid #e2e8f0;display:flex;align-items:center;justify-content:space-between;gap:8px;';
  const resumo = document.createElement('div');
  resumo.style.cssText = 'font:600 12px system-ui;color:#475569;';
  const btnsFtr = document.createElement('div');
  btnsFtr.style.cssText = 'display:flex;gap:8px;';
  const btnCanc = document.createElement('button');
  btnCanc.type = 'button';
  btnCanc.textContent = 'Cancelar';
  btnCanc.style.cssText =
    'padding:7px 14px;border:1px solid #cbd5e1;border-radius:7px;background:#fff;color:#334155;font:600 12px system-ui;cursor:pointer;';
  const btnConf = document.createElement('button');
  btnConf.type = 'button';
  btnConf.textContent = 'Confirmar Lote';
  btnConf.style.cssText =
    'padding:7px 16px;border:none;border-radius:7px;background:#1d4ed8;color:#fff;font:700 12px system-ui;cursor:pointer;';
  btnsFtr.append(btnCanc, btnConf);
  ftr.append(resumo, btnsFtr);

  const linhasDom: Array<{
    tr: HTMLTableRowElement;
    st: EstadoLinhaCtrl;
    tdAcao: HTMLTableCellElement;
    tdMeio: HTMLTableCellElement;
    syncRow: (forcar?: boolean) => void;
    textoBusca: string;
  }> = [];

  function atualizarResumo(): void {
    const sels = estado.filter((e) => e.checked);
    const totalInt = sels.reduce((acc, e) => acc + Math.max(1, Number(e.qtd) || 1), 0);
    const acoesUsadas = new Set(sels.map((e) => e.acaoIdx)).size;
    resumo.textContent = sels.length
      ? `${sels.length} parte(s) · ${totalInt} expedição(ões) · ${acoesUsadas} comunicação(ões)`
      : 'Nenhuma parte selecionada';
    btnConf.disabled = !sels.length;
    btnConf.style.opacity = sels.length ? '1' : '.5';
    const visiveis = linhasDom.filter((l) => l.tr.style.display !== 'none');
    cbTodos.checked = visiveis.length > 0 && visiveis.every((l) => l.st.checked);
  }

  function renderMeioCelula(
    tdMeio: HTMLTableCellElement,
    st: EstadoLinhaCtrl,
    syncRow: (forcar?: boolean) => void,
  ): void {
    tdMeio.replaceChildren();
    const selMeio = document.createElement('select');
    selMeio.style.cssText =
      'width:100%;max-width:180px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:6px;font:600 11px system-ui;background:#fff;color:#0f172a;';
    for (const m of MEIOS_EXPEDICAO) {
      const o = document.createElement('option');
      o.value = m.codigo;
      o.textContent = m.label;
      if (st.meio === m.codigo) o.selected = true;
      selMeio.appendChild(o);
    }
    selMeio.addEventListener('change', () => {
      st.meio = selMeio.value as MeioExpedicaoCodigo;
      if (!st.checked) syncRow(true);
    });
    tdMeio.appendChild(selMeio);
  }

  function renderAcaoCelula(
    tdAcao: HTMLTableCellElement,
    tdMeio: HTMLTableCellElement,
    st: EstadoLinhaCtrl,
    syncRow: (forcar?: boolean) => void,
  ): void {
    tdAcao.replaceChildren();
    if (acoes.length <= 1) {
      const sp = document.createElement('span');
      sp.textContent = String(acoes[0]?.nm_botao ?? acoes[0]?.nome ?? 'Comunicação');
      sp.style.cssText =
        'display:inline-block;padding:3px 9px;border-radius:6px;background:#f1f5f9;border:1px solid #cbd5e1;color:#0f172a;font:600 11.5px system-ui;';
      tdAcao.appendChild(sp);
    } else {
      const sel = document.createElement('select');
      sel.style.cssText =
        'width:100%;max-width:200px;padding:4px 6px;border:1px solid #93c5fd;border-radius:6px;background:#fff;color:#0f172a;font:600 11.5px system-ui;cursor:pointer;';
      acoes.forEach((a, i) => {
        const opt = document.createElement('option');
        opt.value = String(i);
        opt.textContent = String(a.nm_botao ?? a.nome ?? `Comunicação ${i + 1}`);
        if (i === st.acaoIdx) opt.selected = true;
        sel.appendChild(opt);
      });
      sel.addEventListener('change', () => {
        st.acaoIdx = Number.parseInt(sel.value, 10) || 0;
        const acaoNova = acoes[st.acaoIdx] ?? acoes[0]!;
        st.meio = meioPadraoParte(st.dest, acaoForcaCorreios(acaoNova));
        renderMeioCelula(tdMeio, st, syncRow);
        if (!st.checked) syncRow(true);
        else atualizarResumo();
      });
      tdAcao.appendChild(sel);
    }
    renderMeioCelula(tdMeio, st, syncRow);
  }

  function atualizarBanner(): void {
    if (acoes.length <= 1) {
      banner.textContent =
        'ℹ️ Painel livre: clique em outra ação de comunicação para adicioná-la aqui — a coluna "Ação" virará um dropdown para escolher qual comunicação enviar para cada parte.';
    } else {
      banner.textContent = `ℹ️ ${acoes.length} comunicações carregadas (${acoes
        .map((a) => String(a.nm_botao ?? a.nome ?? 'PEC'))
        .join(' · ')}) — escolha no dropdown qual ação enviar para cada parte.`;
    }
  }

  for (const st of estado) {
    const d = st.dest;
    const tr = document.createElement('tr');
    tr.style.cssText = 'border-bottom:1px solid #f1f5f9;';

    const tdCb = document.createElement('td');
    tdCb.style.cssText = 'padding:8px 10px;text-align:center;';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = false;
    cb.style.cssText = 'width:15px;height:15px;cursor:pointer;';
    tdCb.appendChild(cb);

    const tdNome = document.createElement('td');
    tdNome.style.cssText = 'padding:8px 8px;cursor:pointer;';
    const bp = BADGE_POLO[poloDeDestinatario(d)];
    const badge = document.createElement('span');
    badge.textContent = bp.txt;
    badge.style.cssText = `display:inline-block;padding:1px 6px;border-radius:999px;font:700 10px system-ui;margin-right:6px;background:${bp.bg};color:${bp.fg};`;
    const nomeEl = document.createElement('span');
    nomeEl.textContent = String(d.nome ?? d.nomeParte ?? '(sem nome)');
    nomeEl.style.cssText = 'font-weight:600;';
    tdNome.append(badge, nomeEl);
    const docVal = String(d.documento ?? d.cpf ?? d.cnpj ?? '').trim();
    if (docVal) {
      const docEl = document.createElement('div');
      docEl.textContent = docVal;
      docEl.style.cssText = 'font:11px system-ui;color:#64748b;margin-top:2px;';
      tdNome.appendChild(docEl);
    }

    const tdAcao = document.createElement('td');
    tdAcao.style.cssText = 'padding:8px 8px;text-align:center;';
    const tdMeio = document.createElement('td');
    tdMeio.style.cssText = 'padding:8px 6px;text-align:center;';

    const tdQtd = document.createElement('td');
    tdQtd.style.cssText = 'padding:8px 10px;text-align:center;';
    const inpQtd = document.createElement('input');
    inpQtd.type = 'number';
    inpQtd.min = '1';
    inpQtd.max = '10';
    inpQtd.value = '1';
    inpQtd.style.cssText =
      'width:54px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:6px;font:600 12px system-ui;text-align:center;';
    tdQtd.appendChild(inpQtd);

    const syncRow = (forcarChecked?: boolean) => {
      if (typeof forcarChecked === 'boolean') cb.checked = forcarChecked;
      st.checked = cb.checked;
      tr.style.background = st.checked ? '#eff6ff' : '';
      atualizarResumo();
    };

    cb.addEventListener('change', () => syncRow());
    tdNome.addEventListener('click', () => syncRow(!cb.checked));
    inpQtd.addEventListener('input', () => {
      st.qtd = Math.max(1, Math.min(10, Number.parseInt(inpQtd.value, 10) || 1));
      if (!cb.checked) syncRow(true);
      else atualizarResumo();
    });

    renderAcaoCelula(tdAcao, tdMeio, st, syncRow);
    tr.append(tdCb, tdNome, tdAcao, tdMeio, tdQtd);
    tbody.appendChild(tr);

    linhasDom.push({
      tr,
      st,
      tdAcao,
      tdMeio,
      syncRow,
      textoBusca: normalizarTexto(`${d.nome ?? d.nomeParte ?? ''} ${docVal} ${bp.txt}`),
    });
  }

  function atualizarAcoes(): void {
    atualizarBanner();
    for (const l of linhasDom) {
      renderAcaoCelula(l.tdAcao, l.tdMeio, l.st, l.syncRow);
    }
    atualizarResumo();
  }

  inpBusca.addEventListener('input', () => {
    const q = normalizarTexto(inpBusca.value);
    for (const l of linhasDom) {
      l.tr.style.display = !q || l.textoBusca.includes(q) ? '' : 'none';
    }
    atualizarResumo();
  });

  cbTodos.addEventListener('change', () => {
    const marcar = cbTodos.checked;
    for (const l of linhasDom) {
      if (l.tr.style.display === 'none') continue;
      l.syncRow(marcar);
    }
  });

  const fechar = () => {
    overlay.remove();
    if (_ctrlComState?.el === overlay) {
      _ctrlComState = null;
    }
  };
  btnX.onclick = fechar;
  btnCanc.onclick = fechar;

  btnConf.onclick = async () => {
    const gruposPorAcao = new Map<number, DestinatarioSelecionado[]>();
    for (const st of estado) {
      if (!st.checked) continue;
      const lista = gruposPorAcao.get(st.acaoIdx) ?? [];
      lista.push({
        dest: st.dest,
        qtd: Math.max(1, Math.min(10, Number(st.qtd) || 1)),
        meio: st.meio,
      });
      gruposPorAcao.set(st.acaoIdx, lista);
    }
    if (!gruposPorAcao.size) return;

    const itensLote: ItemLoteCtrlComunicacao[] = Array.from(gruposPorAcao.entries()).map(
      ([aIdx, destinatarios]) => ({
        acao: acoes[aIdx] ?? acoes[0]!,
        destinatarios,
      }),
    );

    fechar();

    if (typeof opts.onExecutarLote === 'function') {
      await opts.onExecutarLote(itensLote);
      return;
    }

    if (!opts.idProcesso) {
      mostrarToast('⚠️ Processo não identificado para disparar lote PEC.', { tipo: 'aviso' });
      return;
    }

    const client = opts.client ?? pjeClientPadrao;
    const okLogs: string[] = [];
    const erros: string[] = [];

    await Promise.all(
      itensLote.map(async ({ acao, destinatarios }) => {
        const nm = String(acao.nm_botao ?? acao.nome ?? acao.modelo ?? 'PEC');
        try {
          await executarComunicacaoPec(
            {
              idProcesso: opts.idProcesso!,
              modelo: String(acao.modelo ?? ''),
              tipo: typeof acao.tipo === 'string' ? acao.tipo : undefined,
              subtipo: typeof acao.subtipo === 'string' ? acao.subtipo : undefined,
              tipoPrazo: typeof acao.tipo_prazo === 'string' ? acao.tipo_prazo : undefined,
              prazo: acao.prazo,
              descricao: typeof acao.descricao === 'string' ? acao.descricao : undefined,
              sigilo: acao.sigilo,
              colarMarcador: acao.colarMarcador as string | boolean | undefined,
              comandosEspeciais:
                typeof acao.comandosEspeciais === 'string' ? acao.comandosEspeciais : undefined,
              nomeBotao: nm,
              destinatariosPreSelecionados: destinatarios,
            },
            client,
          );
          okLogs.push(`${nm} ✓ (${destinatarios.length})`);
        } catch (err) {
          erros.push(`${nm}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }),
    );

    if (erros.length && okLogs.length) {
      mostrarToast(`⚠️ Parcial: ${okLogs.join(', ')} | ❌ ${erros.join('; ')}`, {
        tipo: 'aviso',
        duracaoMs: 6500,
      });
    } else if (erros.length) {
      mostrarToast(`❌ Erro no lote PEC: ${erros.join('; ')}`, { tipo: 'erro', duracaoMs: 6500 });
    } else {
      mostrarToast(`✅ Lote PEC concluído: ${okLogs.join(', ')}`, {
        tipo: 'sucesso',
        duracaoMs: 5000,
      });
    }
  };

  atualizarBanner();
  atualizarResumo();
  dlg.append(hdr, banner, tools, wrap, ftr);
  overlay.appendChild(dlg);
  raiz.appendChild(overlay);
  _ctrlComState = { acoes, atualizarAcoes, fechar, el: overlay };
  setTimeout(() => inpBusca.focus(), 20);
}

// ══════════════════════════════════════════════════════════════════════════════
// 4. MODAL ESCOLHER MODO DO MODELO (`semConclusao`)
// ══════════════════════════════════════════════════════════════════════════════

export function abrirModalEscolherModoModelo(
  opts: AbrirModalEscolherModoModeloOptions = {},
): Promise<ModoInsercaoModelo | null> {
  if (typeof document === 'undefined') return Promise.resolve(null);

  return new Promise((resolve) => {
    garantirEstiloModaisOperacionais(opts.shadowRoot);
    const raiz = obterRaizModal(opts.shadowRoot);
    removerExistente(MODAL_MODO_MODELO_ID, opts.shadowRoot);

    const overlay = document.createElement('div');
    overlay.id = MODAL_MODO_MODELO_ID;
    overlay.style.cssText =
      'position:fixed;inset:0;z-index:2147483647;background:rgba(15,23,42,.58);' +
      'display:flex;align-items:center;justify-content:center;font-family:system-ui,-apple-system,sans-serif;padding:16px;';

    const dlg = document.createElement('div');
    dlg.style.cssText =
      'width:450px;max-width:94vw;background:#fff;border-radius:12px;' +
      'box-shadow:0 24px 60px rgba(0,0,0,.42);display:flex;flex-direction:column;overflow:hidden;color:#0f172a;';

    const hdr = document.createElement('div');
    hdr.style.cssText =
      'padding:11px 14px;background:#0f172a;color:#fff;display:flex;align-items:center;justify-content:space-between;gap:8px;';
    const tit = document.createElement('div');
    tit.textContent = `📄 Inserção do modelo — ${opts.titulo || 'Ato Judicial'}`;
    tit.style.cssText = 'font:700 13px system-ui;';
    const btnX = document.createElement('button');
    btnX.type = 'button';
    btnX.textContent = '✕';
    btnX.style.cssText = 'background:transparent;border:none;color:#cbd5e1;font-size:16px;cursor:pointer;padding:2px 6px;';
    hdr.append(tit, btnX);

    const body = document.createElement('div');
    body.style.cssText =
      'padding:14px 16px;display:flex;flex-direction:column;gap:10px;font:12.5px system-ui;color:#0f172a;';

    let escolhido: ModoInsercaoModelo = 'apos_vistos';
    const opcoes: ReadonlyArray<{ valor: ModoInsercaoModelo; titulo: string; desc: string }> = [
      {
        valor: 'apos_vistos',
        titulo: 'Após "Vistos" — Sem conclusão (padrão)',
        desc: 'Insere parcialmente apenas o trecho que vem após a linha "Vistos".',
      },
      {
        valor: 'substituir',
        titulo: 'Substituir — Modelo completo',
        desc: 'Substitui o conteúdo da minuta inserindo o modelo inteiro.',
      },
      {
        valor: 'anexar_final',
        titulo: 'Anexar ao final da minuta',
        desc: 'Mantém o texto já existente na minuta e acrescenta o modelo ao final.',
      },
    ];

    const cards: Array<{ lbl: HTMLLabelElement; valor: ModoInsercaoModelo }> = [];
    const syncCards = () => {
      for (const c of cards) {
        const ativo = c.valor === escolhido;
        c.lbl.style.borderColor = ativo ? '#1d4ed8' : '#cbd5e1';
        c.lbl.style.background = ativo ? '#eff6ff' : '#fff';
      }
    };

    for (const op of opcoes) {
      const lbl = document.createElement('label');
      lbl.style.cssText =
        'display:flex;align-items:flex-start;gap:10px;padding:10px 12px;border-radius:8px;cursor:pointer;border:1.5px solid #cbd5e1;transition:border-color .12s,background .12s;';
      const rb = document.createElement('input');
      rb.type = 'radio';
      rb.name = 'robopje-modo-modelo';
      rb.value = op.valor;
      rb.checked = op.valor === escolhido;
      rb.style.cssText = 'margin-top:2px;cursor:pointer;';
      rb.addEventListener('change', () => {
        if (rb.checked) {
          escolhido = op.valor;
          syncCards();
        }
      });

      const txt = document.createElement('div');
      const t1 = document.createElement('div');
      t1.textContent = op.titulo;
      t1.style.cssText = 'font:700 12.5px system-ui;color:#0f172a;';
      const t2 = document.createElement('div');
      t2.textContent = op.desc;
      t2.style.cssText = 'font:11.5px/1.35 system-ui;color:#475569;margin-top:2px;';
      txt.append(t1, t2);
      lbl.append(rb, txt);
      body.appendChild(lbl);
      cards.push({ lbl, valor: op.valor });
    }
    syncCards();

    const ftr = document.createElement('div');
    ftr.style.cssText =
      'padding:10px 14px;background:#f8fafc;border-top:1px solid #e2e8f0;display:flex;justify-content:flex-end;gap:8px;';
    const btnCanc = document.createElement('button');
    btnCanc.type = 'button';
    btnCanc.textContent = 'Cancelar';
    btnCanc.style.cssText =
      'padding:7px 14px;border:1px solid #cbd5e1;border-radius:7px;background:#fff;color:#334155;font:600 12px system-ui;cursor:pointer;';
    const btnConf = document.createElement('button');
    btnConf.type = 'button';
    btnConf.textContent = 'Confirmar';
    btnConf.style.cssText =
      'padding:7px 16px;border:none;border-radius:7px;background:#1d4ed8;color:#fff;font:700 12px system-ui;cursor:pointer;';
    ftr.append(btnCanc, btnConf);

    let encerrado = false;
    const fechar = (res: ModoInsercaoModelo | null) => {
      if (encerrado) return;
      encerrado = true;
      document.removeEventListener('keydown', onKey);
      overlay.remove();
      resolve(res);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') fechar(null);
      else if (ev.key === 'Enter') fechar(escolhido);
    };
    document.addEventListener('keydown', onKey);
    btnX.onclick = () => fechar(null);
    btnCanc.onclick = () => fechar(null);
    overlay.addEventListener('click', (ev) => {
      if (ev.target === overlay) fechar(null);
    });
    btnConf.onclick = () => fechar(escolhido);

    dlg.append(hdr, body, ftr);
    overlay.appendChild(dlg);
    raiz.appendChild(overlay);
    setTimeout(() => btnConf.focus(), 20);
  });
}
