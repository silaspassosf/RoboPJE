// Ações interativas de Audiência em /detalhe (Nova, Ata, Cancelar, Juízo 100% Digital).
// Portado de 88c540e:Script/modules/Aud/marcar.js (100% API-first).

import {
  PjeApiClient,
  extrairIdProcessoDaUrl,
  normalizarTexto,
  pjeClientPadrao,
} from '@/core/http/pje-client';
import { escapeHtml } from '@/core/utils/formatacao';
import { extrairLista } from '@/pje-api/processo';
import { injetarEstiloUnico } from '@/ui/dialog-kit';
import { mostrarToast } from '@/ui/toasts-e-progresso';
import {
  listarAudienciasProcesso,
  obterDiaSemanaAudiencia,
  type AudienciaProcesso,
} from '@/pje-api/audiencias';
import {
  type ResultadoJuizoDigitalAud,
  type ResultadoMarcarAudiencia,
  alterarJuizoDigitalAud,
  cancelarAudienciaApi,
  extrairDadosAtaAudiencia,
  listarHorariosVagosApi,
  listarSalasAudienciaApi,
  marcarAudienciaApi,
} from './aud-api';

export interface AudAcaoBaseOptions {
  idProcesso?: number | null;
  client?: PjeApiClient;
}

export interface AudDialogOptions extends AudAcaoBaseOptions {
  shadowRoot?: ShadowRoot | null;
}

interface ProcessoResumoAud {
  id?: number;
  juizoDigital?: boolean;
  classeJudicial?: { sigla?: string } | string;
  orgaoJulgador?: { id?: number };
  idOrgaoJulgador?: number;
  [chave: string]: unknown;
}

const DIALOG_AUD_ID = 'robopje-aud-modal-overlay';
let fecharDialogAudAtivo: (() => void) | null = null;

const CSS_AUD_DIALOG = `
#${DIALOG_AUD_ID} {
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  background: rgba(15, 23, 42, 0.58);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}
`;

function resolverIdProcesso(idProcesso?: number | null): number | null {
  if (idProcesso && Number.isFinite(Number(idProcesso)) && Number(idProcesso) > 0) {
    return Number(idProcesso);
  }
  return extrairIdProcessoDaUrl();
}

function somarMinutosHora(horaHm: string, minutos = 15): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(horaHm.trim());
  if (!m?.[1] || !m[2]) return horaHm;
  const total = Number(m[1]) * 60 + Number(m[2]) + minutos;
  const hh = Math.floor((total % 1440) / 60);
  const mm = total % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function dataBrParaIso(dataBr: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(dataBr.trim());
  if (!m?.[1] || !m[2] || !m[3]) return null;
  const dd = m[1].padStart(2, '0');
  const mm = m[2].padStart(2, '0');
  const yyyy = m[3].length === 2 ? `20${m[3]}` : m[3];
  return `${yyyy}-${mm}-${dd}`;
}

function montarContainerDialog(shadowRoot?: ShadowRoot | null): {
  overlay: HTMLElement;
  fechar: () => void;
} {
  fecharDialogAudAtivo?.();
  const raiz: ParentNode = shadowRoot ?? document.body;
  injetarEstiloUnico('rp-aud-modal', CSS_AUD_DIALOG, shadowRoot ?? document);
  const existente = (shadowRoot ?? document).querySelector<HTMLElement>(`#${DIALOG_AUD_ID}`);
  existente?.remove();

  const overlay = document.createElement('div');
  overlay.id = DIALOG_AUD_ID;

  raiz.appendChild(overlay);

  let fechado = false;
  const onKeyDown = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') {
      ev.stopPropagation();
      fechar();
    }
  };
  const fechar = () => {
    if (fechado) return;
    fechado = true;
    window.removeEventListener('keydown', onKeyDown, true);
    if (fecharDialogAudAtivo === fechar) fecharDialogAudAtivo = null;
    overlay.remove();
  };

  fecharDialogAudAtivo = fechar;
  window.addEventListener('keydown', onKeyDown, true);
  overlay.addEventListener('click', (ev) => {
    if (ev.target === overlay) fechar();
  });

  return { overlay, fechar };
}

/**
 * Marca a próxima audiência Una (ATOrd ou ATSum) via API REST.
 * Quando o processo está em Juízo 100% Digital, desmarca temporariamente via API,
 * designa a audiência e restaura o sinalizador ao final, exibindo toast com o dia da semana.
 */
export async function executarAudNova(
  opts: AudAcaoBaseOptions = {},
): Promise<ResultadoMarcarAudiencia | null> {
  const client = opts.client ?? pjeClientPadrao;
  const pid = resolverIdProcesso(opts.idProcesso);
  if (!pid) {
    mostrarToast('Abra um processo em /detalhe para marcar audiência.', { tipo: 'aviso' });
    return null;
  }

  let era100Digital = false;
  try {
    const procRes = await client.request<ProcessoResumoAud>(`/pje-comum-api/api/processos/id/${pid}`);
    era100Digital = Boolean(procRes.data?.juizoDigital);

    if (era100Digital) {
      await alterarJuizoDigitalAud(pid, false, {}, client);
    }

    const res = await marcarAudienciaApi(pid, {}, client);
    const diaTxt = res.diaSemana
      ? ` — 📅 ${res.diaSemana.nome} (${res.diaSemana.grupoPauta})`
      : '';

    if (!res.ok) {
      mostrarToast(`⚠️ ${res.motivo ?? 'Audiência não designada'}${diaTxt}`, { tipo: 'aviso' });
      return { ...res, is100Original: era100Digital };
    }

    mostrarToast(
      `✅ Audiência marcada: ${res.diaBr} às ${res.horarioInicial}${diaTxt}`,
      { tipo: 'sucesso', duracaoMs: 6500 },
    );
    return { ...res, is100Original: era100Digital };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    mostrarToast(`❌ Erro ao marcar audiência: ${msg}`, { tipo: 'erro' });
    throw err;
  } finally {
    if (era100Digital) {
      try {
        await alterarJuizoDigitalAud(pid, true, {}, client);
      } catch (errRestore) {
        console.warn('[RoboPJE][aud] Falha ao restaurar Juízo 100% Digital:', errRestore);
      }
    }
  }
}

async function agendarAudienciaExplicitaViaApi(
  pid: number,
  params: { dataBr: string; horaHm: string; tipo: 'Una' | 'Instrução' | 'Julgamento' },
  client: PjeApiClient,
): Promise<{
  ok: boolean;
  motivo?: string;
  diaBr: string;
  hora: string;
  tipo: string;
  diaSemana: ReturnType<typeof obterDiaSemanaAudiencia>;
}> {
  const diaIso = dataBrParaIso(params.dataBr);
  if (!diaIso) {
    throw new Error('Data inválida. Use o formato DD/MM/AAAA.');
  }
  const horaInicial = params.horaHm.trim();
  if (!/^\d{1,2}:\d{2}$/.test(horaInicial)) {
    throw new Error('Horário inválido. Use o formato HH:MM.');
  }
  const horaNormalizada = horaInicial
    .split(':')
    .map((p) => p.padStart(2, '0'))
    .join(':');
  const horaFinal = somarMinutosHora(horaNormalizada, 15);

  const procRes = await client.request<ProcessoResumoAud>(`/pje-comum-api/api/processos/id/${pid}`);
  const proc = procRes.data;
  if (!proc?.id) {
    throw new Error(`Processo ${pid} não encontrado na API.`);
  }

  const era100Digital = Boolean(proc.juizoDigital);
  const sigla =
    typeof proc.classeJudicial === 'string'
      ? proc.classeJudicial.toUpperCase()
      : String(proc.classeJudicial?.sigla ?? '').toUpperCase();
  const isAtsum = sigla === 'ATSUM';
  const idOJ = Number(proc.orgaoJulgador?.id ?? proc.idOrgaoJulgador ?? 187);

  const salas = await listarSalasAudienciaApi(idOJ, client);
  const idSalaFisica = Number(salas[0]?.id ?? 0);
  if (!idSalaFisica) {
    throw new Error(`Nenhuma sala de audiência encontrada para o OJ ${idOJ}.`);
  }

  // Resolve idTipoAudiencia consultando tipos ou horários vagos
  let idTipoAudiencia = 0;
  const alvoNorm = normalizarTexto(params.tipo);
  try {
    const tiposRes = await client.request<unknown>('/pje-comum-api/api/pautasaudiencias/tiposaudiencia');
    const tiposLista = extrairLista<Record<string, unknown>>(tiposRes.data);
    const encontrado = tiposLista.find((t) => {
      const desc = normalizarTexto(String(t.descricao ?? t.nome ?? ''));
      if (params.tipo === 'Una') {
        return isAtsum ? desc.includes('una') && desc.includes('sumar') : desc === 'una';
      }
      return desc === alvoNorm || desc.includes(alvoNorm);
    });
    if (encontrado?.id) {
      idTipoAudiencia = Number(encontrado.id);
    }
  } catch {
    // Fallback abaixo usando horariosvagos
  }

  if (!idTipoAudiencia) {
    try {
      const vagos = await listarHorariosVagosApi(idSalaFisica, client);
      const hit =
        vagos.find((v) => {
          const desc = normalizarTexto(v.descricaoTipoAudiencia);
          if (params.tipo === 'Una') {
            return isAtsum ? desc.includes('una') && desc.includes('sumar') : desc === 'una';
          }
          return desc === alvoNorm || desc.includes(alvoNorm);
        }) ?? vagos[0];
      if (hit?.idTipoAudiencia) {
        idTipoAudiencia = Number(hit.idTipoAudiencia);
      }
    } catch {
      // Fallback para ID padrão de Una/Instrução/Julgamento
    }
  }
  if (!idTipoAudiencia) {
    idTipoAudiencia = params.tipo === 'Julgamento' ? 5 : params.tipo === 'Instrução' ? 2 : 1;
  }

  try {
    if (era100Digital) {
      await alterarJuizoDigitalAud(pid, false, {}, client);
    }

    const res = await client.request<Record<string, unknown>>('/pje-comum-api/api/pautasaudiencias/audiencias', {
      method: 'POST',
      body: {
        idProcesso: pid,
        idSalaFisica,
        idTipoAudiencia,
        data: `${diaIso}T00:00:00`,
        horarioInicial: horaNormalizada,
        horarioFinal: horaFinal,
        buscarProximoHorarioVago: false,
        validarHorario: false,
      },
    });

    const dataObj = res.data && typeof res.data === 'object' ? res.data : {};
    const diaSemana = obterDiaSemanaAudiencia(diaIso);
    const diaBr = diaSemana?.dataBr ?? params.dataBr;

    if (dataObj.designada || dataObj.emAndamento) {
      return {
        ok: false,
        motivo: dataObj.emAndamento ? 'Audiência já em andamento' : 'Já existe audiência designada',
        diaBr,
        hora: horaNormalizada,
        tipo: params.tipo,
        diaSemana,
      };
    }

    return {
      ok: true,
      diaBr,
      hora: horaNormalizada,
      tipo: params.tipo,
      diaSemana,
    };
  } finally {
    if (era100Digital) {
      try {
        await alterarJuizoDigitalAud(pid, true, {}, client);
      } catch (errRestore) {
        console.warn('[RoboPJE][aud] Falha ao restaurar Juízo 100% Digital após Ata:', errRestore);
      }
    }
  }
}

/**
 * Abre diálogo para colar o texto da ata de audiência, extrair automaticamente data/hora/tipo
 * via `extrairDadosAtaAudiencia()` e agendar via API REST.
 */
export function abrirDialogAudAta(opts: AudDialogOptions = {}): HTMLElement | null {
  const client = opts.client ?? pjeClientPadrao;
  const pid = resolverIdProcesso(opts.idProcesso);
  if (!pid) {
    mostrarToast('Abra um processo em /detalhe para marcar audiência via Ata.', { tipo: 'aviso' });
    return null;
  }

  const { overlay, fechar } = montarContainerDialog(opts.shadowRoot);
  const card = document.createElement('div');
  card.style.cssText = [
    'width:480px',
    'max-width:95vw',
    'background:#ffffff',
    'color:#0f172a',
    'border-radius:12px',
    'box-shadow:0 24px 60px rgba(15,23,42,0.4)',
    'overflow:hidden',
    'border:1px solid #cbd5e1',
  ].join(';');

  card.innerHTML = `
    <div style="background:#1d4ed8;color:#fff;padding:12px 16px;display:flex;align-items:center;justify-content:space-between;">
      <strong style="font-size:14px;">🎙️ Marcar Audiência pela Ata (Processo #${escapeHtml(pid)})</strong>
      <button type="button" data-aud-close style="background:transparent;border:none;color:#fff;font-size:16px;cursor:pointer;">✕</button>
    </div>
    <div style="padding:14px 16px;display:flex;flex-direction:column;gap:10px;font-size:12.5px;">
      <label style="display:flex;flex-direction:column;gap:4px;">
        <span style="font-weight:600;color:#334155;">Cole o texto da Ata (extração automática de data/hora/tipo):</span>
        <textarea data-aud-ata-texto rows="5" placeholder="Ex.: Designa-se audiência de instrução para o dia 19/06/2026 às 14h30min..." style="width:100%;box-sizing:border-box;padding:8px;border:1px solid #cbd5e1;border-radius:6px;font:12px/1.4 system-ui;resize:vertical;"></textarea>
      </label>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <button type="button" data-aud-extrair style="padding:6px 10px;background:#e0f2fe;color:#0369a1;border:1px solid #7dd3fc;border-radius:6px;font-weight:600;cursor:pointer;">🔍 Extrair da Ata</button>
        <span data-aud-dia-preview style="font-size:12px;font-weight:700;color:#1e40af;"></span>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;">
        <label style="display:flex;flex-direction:column;gap:3px;">
          <span style="font-size:11px;font-weight:600;color:#475569;">Data (DD/MM/AAAA)</span>
          <input type="text" data-aud-data placeholder="19/06/2026" style="padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;">
        </label>
        <label style="display:flex;flex-direction:column;gap:3px;">
          <span style="font-size:11px;font-weight:600;color:#475569;">Hora (HH:MM)</span>
          <input type="text" data-aud-hora placeholder="14:30" style="padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;">
        </label>
        <label style="display:flex;flex-direction:column;gap:3px;">
          <span style="font-size:11px;font-weight:600;color:#475569;">Tipo</span>
          <select data-aud-tipo style="padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;background:#fff;">
            <option value="Una">Una</option>
            <option value="Instrução">Instrução</option>
            <option value="Julgamento">Julgamento</option>
          </select>
        </label>
      </div>
      <div data-aud-erro style="display:none;color:#b91c1c;background:#fef2f2;border:1px solid #fecaca;padding:6px 8px;border-radius:6px;font-size:12px;"></div>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px;">
        <button type="button" data-aud-cancel style="padding:7px 12px;background:#f1f5f9;color:#334155;border:1px solid #cbd5e1;border-radius:6px;font-weight:600;cursor:pointer;">Cancelar</button>
        <button type="button" data-aud-confirm style="padding:7px 14px;background:#1d4ed8;color:#fff;border:none;border-radius:6px;font-weight:700;cursor:pointer;">📅 Agendar via API</button>
      </div>
    </div>
  `;

  overlay.appendChild(card);

  const taTexto = card.querySelector<HTMLTextAreaElement>('[data-aud-ata-texto]')!;
  const inpData = card.querySelector<HTMLInputElement>('[data-aud-data]')!;
  const inpHora = card.querySelector<HTMLInputElement>('[data-aud-hora]')!;
  const selTipo = card.querySelector<HTMLSelectElement>('[data-aud-tipo]')!;
  const diaPreview = card.querySelector<HTMLElement>('[data-aud-dia-preview]')!;
  const erroEl = card.querySelector<HTMLElement>('[data-aud-erro]')!;
  const btnExtrair = card.querySelector<HTMLButtonElement>('[data-aud-extrair]')!;
  const btnConfirm = card.querySelector<HTMLButtonElement>('[data-aud-confirm]')!;

  const atualizarPreviewDia = () => {
    const info = obterDiaSemanaAudiencia(inpData.value);
    diaPreview.textContent = info ? `📅 ${info.nome} (${info.grupoPauta})` : '';
  };

  const mostrarErro = (msg: string) => {
    erroEl.textContent = msg;
    erroEl.style.display = msg ? 'block' : 'none';
  };

  const rodarExtracao = () => {
    const extraido = extrairDadosAtaAudiencia(taTexto.value);
    if (!extraido) {
      mostrarErro('Não foi possível identificar data/hora de designação na ata. Preencha manualmente.');
      return;
    }
    mostrarErro('');
    inpData.value = extraido.data;
    inpHora.value = extraido.hora;
    selTipo.value = extraido.tipo;
    atualizarPreviewDia();
  };

  taTexto.addEventListener('paste', () => {
    window.setTimeout(rodarExtracao, 30);
  });
  btnExtrair.addEventListener('click', rodarExtracao);
  inpData.addEventListener('input', atualizarPreviewDia);

  card.querySelector('[data-aud-close]')?.addEventListener('click', fechar);
  card.querySelector('[data-aud-cancel]')?.addEventListener('click', fechar);

  btnConfirm.addEventListener('click', async () => {
    mostrarErro('');
    if (!inpData.value.trim() && taTexto.value.trim()) {
      rodarExtracao();
    }
    const dataBr = inpData.value.trim();
    const horaHm = inpHora.value.trim();
    const tipo = (selTipo.value as 'Una' | 'Instrução' | 'Julgamento') || 'Una';

    if (!dataBr || !horaHm) {
      mostrarErro('Informe a data (DD/MM/AAAA) e o horário (HH:MM).');
      return;
    }

    btnConfirm.disabled = true;
    btnConfirm.textContent = 'Agendando...';
    try {
      const res = await agendarAudienciaExplicitaViaApi(pid, { dataBr, horaHm, tipo }, client);
      const diaTxt = res.diaSemana ? ` — 📅 ${res.diaSemana.nome}` : '';
      if (!res.ok) {
        mostrarToast(`⚠️ ${res.motivo ?? 'Audiência não designada'}${diaTxt}`, { tipo: 'aviso' });
      } else {
        mostrarToast(
          `✅ ${res.tipo} agendada: ${res.diaBr} às ${res.hora}${diaTxt}`,
          { tipo: 'sucesso', duracaoMs: 6500 },
        );
      }
      fechar();
    } catch (err) {
      mostrarErro(err instanceof Error ? err.message : String(err));
      btnConfirm.disabled = false;
      btnConfirm.textContent = '📅 Agendar via API';
    }
  });

  return overlay;
}

/**
 * Abre diálogo listando as audiências do processo para cancelamento via API REST.
 */
export async function abrirDialogCancelarAud(
  opts: AudDialogOptions = {},
): Promise<HTMLElement | null> {
  const client = opts.client ?? pjeClientPadrao;
  const pid = resolverIdProcesso(opts.idProcesso);
  if (!pid) {
    mostrarToast('Abra um processo em /detalhe para cancelar audiências.', { tipo: 'aviso' });
    return null;
  }

  let audiencias: AudienciaProcesso[] = [];
  try {
    audiencias = await listarAudienciasProcesso(pid, client);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    mostrarToast(`❌ Erro ao listar audiências: ${msg}`, { tipo: 'erro' });
    return null;
  }

  const cancelaveis = audiencias.filter((a) => {
    const st = normalizarTexto(a.status);
    return a.id > 0 && !st.includes('cancelad') && !st.includes('realizad');
  });
  const listaExibir = cancelaveis.length > 0 ? cancelaveis : audiencias.filter((a) => a.id > 0);

  if (listaExibir.length === 0) {
    mostrarToast('Nenhuma audiência encontrada para cancelamento neste processo.', { tipo: 'aviso' });
    return null;
  }

  const { overlay, fechar } = montarContainerDialog(opts.shadowRoot);
  const card = document.createElement('div');
  card.style.cssText = [
    'width:480px',
    'max-width:95vw',
    'background:#ffffff',
    'color:#0f172a',
    'border-radius:12px',
    'box-shadow:0 24px 60px rgba(15,23,42,0.4)',
    'overflow:hidden',
    'border:1px solid #cbd5e1',
  ].join(';');

  const itensHtml = listaExibir
    .map((aud, idx) => {
      const dataInfo = aud.diaSemana
        ? `${aud.diaSemana.dataBr} (${aud.diaSemana.nome})`
        : aud.dataInicio || 'Sem data';
      const hora = aud.dataInicio.length >= 16 ? aud.dataInicio.slice(11, 16) : '';
      return `
        <label style="display:flex;align-items:flex-start;gap:8px;padding:8px;border:1px solid #e2e8f0;border-radius:8px;cursor:pointer;background:#f8fafc;">
          <input type="checkbox" data-aud-id="${aud.id}" ${idx === 0 ? 'checked' : ''} style="margin-top:3px;">
          <div style="flex:1;font-size:12px;line-height:1.35;">
            <div><strong>${escapeHtml(aud.tipo || 'Audiência')}</strong> — ${escapeHtml(dataInfo)}${hora ? ` às ${escapeHtml(hora)}` : ''}</div>
            <div style="color:#64748b;font-size:11px;">ID #${aud.id} • Status: ${escapeHtml(aud.status || '—')}${aud.sala ? ` • ${escapeHtml(aud.sala)}` : ''}</div>
          </div>
        </label>
      `;
    })
    .join('');

  card.innerHTML = `
    <div style="background:#b91c1c;color:#fff;padding:12px 16px;display:flex;align-items:center;justify-content:space-between;">
      <strong style="font-size:14px;">🗑️ Cancelar Audiência (Processo #${escapeHtml(pid)})</strong>
      <button type="button" data-aud-close style="background:transparent;border:none;color:#fff;font-size:16px;cursor:pointer;">✕</button>
    </div>
    <div style="padding:14px 16px;display:flex;flex-direction:column;gap:10px;">
      <div style="font-size:12px;color:#475569;">Selecione a(s) audiência(s) a cancelar via API:</div>
      <div style="display:flex;flex-direction:column;gap:6px;max-height:260px;overflow-y:auto;">${itensHtml}</div>
      <div data-aud-erro style="display:none;color:#b91c1c;background:#fef2f2;border:1px solid #fecaca;padding:6px 8px;border-radius:6px;font-size:12px;"></div>
      <div style="display:flex;justify-content:flex-end;gap:8px;">
        <button type="button" data-aud-cancel style="padding:7px 12px;background:#f1f5f9;color:#334155;border:1px solid #cbd5e1;border-radius:6px;font-weight:600;cursor:pointer;">Fechar</button>
        <button type="button" data-aud-confirm style="padding:7px 14px;background:#dc2626;color:#fff;border:none;border-radius:6px;font-weight:700;cursor:pointer;">Confirmar Cancelamento</button>
      </div>
    </div>
  `;

  overlay.appendChild(card);

  const erroEl = card.querySelector<HTMLElement>('[data-aud-erro]')!;
  const btnConfirm = card.querySelector<HTMLButtonElement>('[data-aud-confirm]')!;

  card.querySelector('[data-aud-close]')?.addEventListener('click', fechar);
  card.querySelector('[data-aud-cancel]')?.addEventListener('click', fechar);

  btnConfirm.addEventListener('click', async () => {
    const ids = Array.from(card.querySelectorAll<HTMLInputElement>('input[data-aud-id]:checked'))
      .map((c) => Number(c.getAttribute('data-aud-id')))
      .filter((id) => Number.isFinite(id) && id > 0);

    if (ids.length === 0) {
      erroEl.textContent = 'Selecione pelo menos uma audiência.';
      erroEl.style.display = 'block';
      return;
    }

    btnConfirm.disabled = true;
    btnConfirm.textContent = 'Cancelando...';
    try {
      const res = await cancelarAudienciaApi(ids, client);
      mostrarToast(
        `✅ ${res.idsCancelados.length} audiência(s) cancelada(s) (#${res.idsCancelados.join(', #')}).`,
        { tipo: 'sucesso' },
      );
      fechar();
    } catch (err) {
      erroEl.textContent = err instanceof Error ? err.message : String(err);
      erroEl.style.display = 'block';
      btnConfirm.disabled = false;
      btnConfirm.textContent = 'Confirmar Cancelamento';
    }
  });

  return overlay;
}

/**
 * Consulta o estado atual de Juízo 100% Digital do processo e alterna (liga/desliga) via API REST.
 */
export async function alternarJuizoDigitalAud(
  opts: AudAcaoBaseOptions = {},
): Promise<ResultadoJuizoDigitalAud | null> {
  const client = opts.client ?? pjeClientPadrao;
  const pid = resolverIdProcesso(opts.idProcesso);
  if (!pid) {
    mostrarToast('Abra um processo em /detalhe para alternar o Juízo 100% Digital.', { tipo: 'aviso' });
    return null;
  }

  try {
    const procRes = await client.request<ProcessoResumoAud>(`/pje-comum-api/api/processos/id/${pid}`);
    const atual = Boolean(procRes.data?.juizoDigital);
    const novoValor = !atual;
    const res = await alterarJuizoDigitalAud(pid, novoValor, { lancaMovimento: true }, client);
    mostrarToast(
      novoValor
        ? '✅ Juízo 100% Digital ATIVADO no processo.'
        : '✅ Juízo 100% Digital DESATIVADO no processo.',
      { tipo: 'sucesso' },
    );
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    mostrarToast(`❌ Erro ao alterar Juízo 100% Digital: ${msg}`, { tipo: 'erro' });
    throw err;
  }
}
