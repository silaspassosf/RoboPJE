import { normalizarTexto } from '@/core/http/pje-client';
import { injetarEstiloUnico } from '@/ui/dialog-kit';
import { mostrarToast } from '@/ui/toasts-e-progresso';
import { executarConferirAlvaras } from './pgto';
import {
  type DocCheckItem,
  type ExecutarCheckOptions,
  aguardarCondicao,
  checkVisitedIds,
  construirOrdemCheck,
  encontrarElementoPorUid,
  expandirAnexosTimeline,
  filtrarDocsCheck,
  isCertDevolucao,
  isCertOficial,
  lerTimelineCheck,
  resolverElementoCheck,
  selecionarDocTimeline,
} from './timeline-check';

export {
  type DocCheckItem,
  type LerTimelineCheckOptions,
  byDataDesc,
  encontrarElementoPorUid,
  filtrarDocsCheck,
  invalidarCacheTimelineCheck,
  lerTimelineCheck,
  resolverElementoCheck,
  scrollElementoNaTimeline,
  selecionarDocTimeline,
} from './timeline-check';

let observerDestaquePesquisaAtivo = false;

// ── Tabela flutuante persistente ────────────────────────────────

const CHECK_PANEL_CSS = `
#listaDocsExecucaoSimples[data-pjetools-panel="true"] {
  font-family: sans-serif;
  pointer-events: auto;
}
`;

export function renderTabelaFlutuante(
  id: string,
  titulo: string,
  corBorda: string,
  saida: DocCheckItem[],
  onRowClick: (doc: DocCheckItem) => void | Promise<void>,
): HTMLDivElement {
  injetarEstiloUnico('rp-processo-check', CHECK_PANEL_CSS, document);
  document.getElementById(id)?.remove();
  const c = document.createElement('div');
  c.id = id;
  c.setAttribute('data-pjetools-panel', 'true');
  c.style.cssText =
    `position:fixed;bottom:20px;right:20px;z-index:999999999;background:#fff;` +
    `border:2px solid ${corBorda};border-radius:8px;box-shadow:0 8px 32px rgba(0,0,0,.18);` +
    `min-width:360px;max-height:60vh;overflow:auto;font-family:sans-serif;` +
    `pointer-events:auto;contain:layout style paint;will-change:transform;`;

  const hdr = document.createElement('div');
  hdr.style.cssText =
    'position:sticky;top:0;background:#fff;border-bottom:1px solid #eee;' +
    'display:flex;align-items:center;justify-content:space-between;padding:8px 12px;';

  const titleSpan = document.createElement('span');
  titleSpan.style.cssText = `font-weight:bold;color:${corBorda};font-size:13px`;
  titleSpan.textContent = titulo;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.textContent = '✕';
  closeBtn.style.cssText =
    'background:#dc3545;color:#fff;border:none;border-radius:50%;' +
    'width:24px;height:24px;cursor:pointer;font-size:14px;line-height:1';
  closeBtn.onclick = (e) => {
    e.stopPropagation();
    c.remove();
  };
  hdr.append(titleSpan, closeBtn);
  c.appendChild(hdr);

  if (!saida.length) {
    const nd = document.createElement('div');
    nd.textContent = 'Nenhum item encontrado';
    nd.style.cssText = 'padding:20px;text-align:center;color:#666;font-style:italic;';
    c.appendChild(nd);
    (document.body || document.documentElement).appendChild(c);
    return c;
  }

  const tbl = document.createElement('table');
  tbl.id = `${id}_tbl`;
  tbl.style.width = '100%';
  tbl.innerHTML = `<thead><tr>${['Documento', 'Data', 'ID']
    .map(
      (h, i) =>
        `<th style="padding:6px;font-size:12px;text-align:${i === 0 ? 'left' : i === 1 ? 'center' : 'right'};` +
        `background:#f4f8ff;position:sticky;top:41px">${h}</th>`,
    )
    .join('')}</tr></thead><tbody></tbody>`;

  const tbody = tbl.querySelector('tbody')!;
  saida.forEach((d, idx) => {
    const tr = document.createElement('tr');
    tr.style.cssText = 'cursor:pointer;border-bottom:1px solid #eee;';
    tr.dataset.idx = String(idx);
    tr.dataset.docId = d.id;
    [d._label || d.tipo || 'Documento', d.data || '', d.id || ''].forEach((val, i) => {
      const td = document.createElement('td');
      td.textContent = val;
      td.style.cssText =
        `padding:5px 6px;font-size:12px;` +
        `text-align:${i === 0 ? 'left' : i === 1 ? 'center' : 'right'}`;
      tr.appendChild(td);
    });
    if (checkVisitedIds.has(d.id)) {
      tr.style.background = '#fff7d6';
    }
    tbody.appendChild(tr);
  });

  tbl.addEventListener('click', async (ev) => {
    const target = ev.target as Element | null;
    const tr = target?.closest<HTMLTableRowElement>('tr[data-idx]');
    if (!tr) return;
    ev.stopPropagation();
    ev.preventDefault();

    const doc = saida[Number.parseInt(tr.dataset.idx ?? '-1', 10)];
    if (!doc) return;

    tbody.querySelectorAll<HTMLTableRowElement>('tr').forEach((r) => {
      const d = saida[Number.parseInt(r.dataset.idx ?? '-1', 10)];
      r.style.background = d && checkVisitedIds.has(d.id) ? '#fff7d6' : '';
    });
    tr.style.background = '#fff7d6';

    try {
      await onRowClick(doc);
    } catch {
      // ignore
    }
  });

  tbl.addEventListener(
    'mouseenter',
    (ev) => {
      const target = ev.target as Element | null;
      const tr = target?.closest<HTMLTableRowElement>('tr[data-idx]');
      if (!tr) return;
      const doc = saida[Number.parseInt(tr.dataset.idx ?? '-1', 10)];
      const isVisited = Boolean(doc && checkVisitedIds.has(doc.id));
      if (tr.style.background !== 'rgb(255, 247, 214)' && !isVisited) {
        tr.style.background = '#f0f7ff';
      }
    },
    true,
  );
  tbl.addEventListener(
    'mouseleave',
    (ev) => {
      const target = ev.target as Element | null;
      const tr = target?.closest<HTMLTableRowElement>('tr[data-idx]');
      if (!tr) return;
      const doc = saida[Number.parseInt(tr.dataset.idx ?? '-1', 10)];
      const isVisited = Boolean(doc && checkVisitedIds.has(doc.id));
      if (tr.style.background !== 'rgb(255, 247, 214)') {
        tr.style.background = isVisited ? '#fff7d6' : '';
      }
    },
    true,
  );

  c.appendChild(tbl);
  document.body.appendChild(c);

  c.addEventListener('mousedown', (e) => e.stopPropagation());
  c.addEventListener('click', (e) => e.stopPropagation());

  c.dataset.userClosed = 'false';

  const observer = new MutationObserver(() => {
    if (c.dataset.userClosed === 'true') return;
    if (!document.body.contains(c)) {
      const restaurar = () => {
        if (!document.body.contains(c) && c.dataset.userClosed !== 'true') {
          document.body.appendChild(c);
        }
      };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(restaurar);
      else restaurar();
    }
  });

  if (document.body) observer.observe(document.body, { childList: true, subtree: true });
  if (document.documentElement) {
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  const watchdogTimer = setInterval(() => {
    if (c.dataset.userClosed === 'true') {
      clearInterval(watchdogTimer);
      observer.disconnect();
      return;
    }
    if (document.body && !document.body.contains(c)) {
      document.body.appendChild(c);
    }
  }, 600);

  const originalRemove = c.remove.bind(c);
  c.remove = () => {
    c.dataset.userClosed = 'true';
    clearInterval(watchdogTimer);
    observer.disconnect();
    originalRemove();
  };

  return c;
}

// ── Destaque colorido de certidões de pesquisa na timeline ──────

const PESQUISA_TIMELINE_CSS = `
  li.tl-item-container.pjetools-certidao-pesquisa,
  li.tl-item-container.pjetools-certidao-pesquisa mat-card {
    background: linear-gradient(90deg, #f3e8ff 0%, #ede9fe 100%) !important;
    border-left: 5px solid #7c3aed !important;
    box-shadow: inset 0 0 0 1px rgba(124, 58, 237, 0.28) !important;
    border-radius: 4px !important;
  }
  li.tl-item-container.pjetools-certidao-pesquisa a.tl-documento:not([target="_blank"]) {
    color: #5b21b6 !important;
    font-weight: 700 !important;
  }
`;

function injetarEstiloPesquisaTimeline(): void {
  const style = injetarEstiloUnico(
    'pjetools-pesquisa-timeline-style',
    PESQUISA_TIMELINE_CSS,
    document,
  );
  if (!style.id) style.id = 'pjetools-pesquisa-timeline-style';
}

function textoEhCertidaoPesquisa(texto: string): boolean {
  const low = normalizarTexto(texto);
  if (!low || /(expedicao|expedido)/.test(low)) return false;
  return (
    low.includes('devolucao de ordem') ||
    low.includes('devolucao de pesquisa') ||
    low.includes('ordem de pesquisa') ||
    low.includes('pesquisa patrimonial') ||
    low.includes('certidao de devolucao') ||
    /\bargos\b/.test(low) ||
    (low.includes('pesquisa') && (low.includes('certidao') || low.includes('devolucao')))
  );
}

function destacarCertidoesPesquisaTimeline(docs?: DocCheckItem[]): number {
  injetarEstiloPesquisaTimeline();
  let destacados = 0;
  const marcados = new Set<HTMLElement>();

  const aplicar = (el: HTMLElement | null) => {
    if (!el || marcados.has(el)) return;
    marcados.add(el);
    el.classList.add('pjetools-certidao-pesquisa');
    el.dataset.pjePesquisaHighlight = 'true';
    destacados++;
  };

  if (Array.isArray(docs) && docs.length) {
    const paisComCnibSerasa = new Set(
      docs
        .filter((d) => d.isAnexo && (d.tipo === 'CNIB' || d.tipo === 'Serasa') && d.parentId)
        .map((d) => d.parentId!),
    );
    for (const d of docs) {
      if (d.isAnexo) continue;
      if (isCertDevolucao(d) || (isCertOficial(d) && paisComCnibSerasa.has(d.id))) {
        const el = resolverElementoCheck(d) || encontrarElementoPorUid(d.id, d.idDoc);
        aplicar(el);
      }
    }
  }

  document.querySelectorAll<HTMLElement>('li.tl-item-container').forEach((item) => {
    if (marcados.has(item)) return;
    const link = item.querySelector('a.tl-documento:not([target="_blank"])');
    if (link && textoEhCertidaoPesquisa(link.textContent ?? '')) {
      aplicar(item);
    }
  });

  return destacados;
}

function iniciarObserverDestaquePesquisa(): void {
  if (observerDestaquePesquisaAtivo || typeof document === 'undefined') return;
  observerDestaquePesquisaAtivo = true;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const agendar = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (document.querySelector('li.tl-item-container')) {
        destacarCertidoesPesquisaTimeline();
      }
    }, 350);
  };
  const root = document.body || document.documentElement;
  if (root) {
    const obs = new MutationObserver(agendar);
    obs.observe(root, { childList: true, subtree: true });
  }
  agendar();
}

// ── Auto-seleção CNIB + Serasa ──────────────────────────────────

function encontrarRowAnexoComCheckbox(link: Element, paiEl: Element): Element | null {
  const itemAnexo = link.closest('.tl-item-anexo');
  if (itemAnexo && itemAnexo.querySelector('mat-checkbox, input[type="checkbox"]')) {
    return itemAnexo;
  }
  let cur = link.parentElement;
  while (cur && cur !== paiEl && cur !== document.body) {
    if (cur.querySelector('mat-checkbox, input[type="checkbox"]')) {
      return cur;
    }
    cur = cur.parentElement;
  }
  return itemAnexo || link.closest('li') || link.parentElement;
}

function marcarCheckboxAnexo(row: Element | null): {
  encontrado: boolean;
  marcadoAgora: boolean;
  jaMarcado?: boolean;
} {
  if (!row) return { encontrado: false, marcadoAgora: false };
  const matCb = row.querySelector<HTMLElement>('mat-checkbox');
  const cb = row.querySelector<HTMLInputElement>(
    'mat-checkbox input[type="checkbox"], input[type="checkbox"]',
  );
  if (!cb && !matCb) return { encontrado: false, marcadoAgora: false };

  const estaMarcado = () =>
    Boolean(cb?.checked || matCb?.classList.contains('mat-checkbox-checked'));
  if (estaMarcado()) return { encontrado: true, marcadoAgora: false, jaMarcado: true };

  const clickAlvo =
    row.querySelector<HTMLElement>('mat-checkbox label, span.mat-checkbox-inner-container') ??
    matCb ??
    cb;
  clickAlvo?.click();
  if (!estaMarcado() && cb && clickAlvo !== cb) {
    cb.click();
  }
  return { encontrado: true, marcadoAgora: estaMarcado() };
}

async function ativarMultiplaSelecaoTimeline(): Promise<boolean> {
  const estaAtiva = () =>
    Boolean(
      document.querySelector('button[aria-label="Ocultar múltipla seleção."]') ||
        document.querySelector(
          'li.tl-item-container mat-checkbox, li.tl-item-container input[type="checkbox"]',
        ),
    );
  if (estaAtiva()) return true;

  const btnExibir = document.querySelector<HTMLElement>(
    'button[aria-label="Exibir múltipla seleção."]',
  );
  const icone = !btnExibir
    ? document.querySelector<HTMLElement>(
        'i.icone-sozinho.fa-check-square, i.far.fa-check-square, i.fa-check-square, .fa-check-square',
      )
    : null;
  const alvo = btnExibir ?? icone?.closest<HTMLElement>('button') ?? icone;
  if (!alvo) return false;

  alvo.click();
  return Boolean(await aguardarCondicao(estaAtiva, 2500, 100));
}

async function autoSelecionarPesquisaCheck(
  docsPreCarregados?: DocCheckItem[],
): Promise<number> {
  const multiOk = await ativarMultiplaSelecaoTimeline();
  if (!multiOk) {
    mostrarToast('Ícone de múltipla seleção (check-square) não encontrado', { tipo: 'erro' });
    return 0;
  }

  const docs =
    Array.isArray(docsPreCarregados) && docsPreCarregados.length > 0
      ? docsPreCarregados
      : await lerTimelineCheck();

  destacarCertidoesPesquisaTimeline(docs);

  const pares: Array<{ pai: DocCheckItem; anexos: DocCheckItem[] }> = [];
  const pais = docs.filter(
    (d) =>
      !d.isAnexo &&
      (/pesquisa/i.test(d.tipo || d.texto || '') || isCertDevolucao(d) || isCertOficial(d)),
  );
  for (const pai of pais) {
    const anexos = docs.filter(
      (d) => d.isAnexo && d.parentId === pai.id && (d.tipo === 'CNIB' || d.tipo === 'Serasa'),
    );
    if (anexos.length) pares.push({ pai, anexos });
  }
  if (!pares.length) {
    mostrarToast('Nenhuma pesquisa com anexo CNIB ou Serasa encontrada', { tipo: 'info' });
    return 0;
  }

  let marcados = 0;
  let jaMarcados = 0;
  const rowsProcessadas = new Set<Element>();

  for (const { pai, anexos } of pares) {
    const paiEl = resolverElementoCheck(pai) || encontrarElementoPorUid(pai.id, pai.idDoc);
    if (!paiEl) continue;

    await expandirAnexosTimeline(paiEl);
    await aguardarCondicao(
      () =>
        paiEl.querySelector(
          '.tl-item-anexo mat-checkbox, .tl-item-anexo input[type="checkbox"], a.tl-documento[id^="anexo_"]',
        ),
      1200,
      100,
    );

    const rowsAnexo = Array.from(paiEl.querySelectorAll('.tl-item-anexo'));
    const anexoLinks = rowsAnexo.length
      ? []
      : Array.from(new Set(paiEl.querySelectorAll('a.tl-documento[id^="anexo_"]')));

    for (const anexo of anexos) {
      const uidLower = String(anexo.id || '').toLowerCase();
      const isUidSintetico = uidLower.startsWith('anexo_');
      const tipoEhCnib = anexo.tipo === 'CNIB';
      const matchTipoTexto = (txt: string) =>
        tipoEhCnib ? /cnib|indisp/.test(txt) : /serasa|serasajud/.test(txt);

      let row: Element | null = null;
      if (rowsAnexo.length) {
        const livres = rowsAnexo.filter((r) => !rowsProcessadas.has(r));
        if (uidLower && !isUidSintetico) {
          row =
            livres.find((r) => {
              const hrefs = Array.from(r.querySelectorAll('a'))
                .map((a) => (a.getAttribute('href') ?? '').toLowerCase())
                .join(' ');
              return hrefs.includes(uidLower) || (r.textContent ?? '').toLowerCase().includes(uidLower);
            }) ?? null;
        }
        if (!row) {
          row = livres.find((r) => matchTipoTexto(normalizarTexto(r.textContent))) ?? null;
        }
      } else {
        const candidatosNaoUsados = anexoLinks.filter((l) => {
          const r = encontrarRowAnexoComCheckbox(l, paiEl);
          return !r || !rowsProcessadas.has(r);
        });
        let link: Element | null = null;
        if (uidLower && !isUidSintetico) {
          link =
            candidatosNaoUsados.find(
              (l) =>
                (l.getAttribute('href') ?? '').toLowerCase().includes(uidLower) ||
                (l.textContent ?? '').toLowerCase().includes(uidLower),
            ) ?? null;
        }
        if (!link) {
          link =
            candidatosNaoUsados.find((l) => {
              const r = encontrarRowAnexoComCheckbox(l, paiEl);
              return matchTipoTexto(
                normalizarTexto(`${l.textContent ?? ''} ${r?.textContent ?? ''}`),
              );
            }) ?? null;
        }
        if (link) row = encontrarRowAnexoComCheckbox(link, paiEl);
      }

      if (!row || rowsProcessadas.has(row)) continue;
      rowsProcessadas.add(row);

      const resCb = marcarCheckboxAnexo(row);
      if (resCb.marcadoAgora) marcados++;
      else if (resCb.jaMarcado) jaMarcados++;
    }
  }

  const totalSel = marcados + jaMarcados;
  mostrarToast(
    marcados
      ? `AutoCheck: ${marcados} anexo(s) CNIB/Serasa marcado(s)`
      : jaMarcados
        ? `AutoCheck: ${jaMarcados} anexo(s) CNIB/Serasa já selecionado(s)`
        : 'AutoCheck: nenhum anexo CNIB/Serasa marcado',
    { tipo: totalSel > 0 ? 'sucesso' : 'aviso' },
  );
  return marcados;
}

// ── Execução Principal do Check ─────────────────────────────────

export async function executarCheckProcesso(
  opts: ExecutarCheckOptions = {},
): Promise<{ docs: DocCheckItem[]; saida: DocCheckItem[] }> {
  iniciarObserverDestaquePesquisa();
  const docs = await lerTimelineCheck(opts);
  destacarCertidoesPesquisaTimeline(docs);
  const filtrados = filtrarDocsCheck(docs);
  const saida = construirOrdemCheck(filtrados);

  const panel = renderTabelaFlutuante(
    'listaDocsExecucaoSimples',
    '📋 Relatório de Medidas',
    '#007bff',
    saida,
    selecionarDocTimeline,
  );

  if (opts.autoSelecionarCnibSerasa !== false) {
    setTimeout(() => {
      void autoSelecionarPesquisaCheck(docs);
    }, 300);
  }

  const hdr = panel.querySelector('div');
  if (hdr) {
    const closeBtn = hdr.querySelector('button');

    panel.querySelector('#maisPje_btn_autocheck')?.remove();
    const btnAuto = document.createElement('button');
    btnAuto.id = 'maisPje_btn_autocheck';
    btnAuto.type = 'button';
    btnAuto.textContent = '☑️ CNIB+Serasa';
    btnAuto.title = 'Selecionar automaticamente CNIB + Serasa de pesquisas';
    btnAuto.style.cssText =
      'margin-left:8px;padding:6px 10px;background:#17a2b8;color:#fff;border:none;cursor:pointer;' +
      'border-radius:4px;font-size:12px;pointer-events:auto;z-index:999999999;';
    btnAuto.onclick = async (e) => {
      e.stopPropagation();
      e.preventDefault();
      await autoSelecionarPesquisaCheck();
    };
    if (closeBtn) hdr.insertBefore(btnAuto, closeBtn);
    else hdr.appendChild(btnAuto);

    panel.querySelector('#maisPje_btn_conferir_alvaras')?.remove();
    const btnAlv = document.createElement('button');
    btnAlv.id = 'maisPje_btn_conferir_alvaras';
    btnAlv.type = 'button';
    btnAlv.textContent = 'Conferir alvarás';
    btnAlv.title = 'Conferir alvarás';
    btnAlv.style.cssText =
      'margin-left:8px;padding:6px 10px;background:#0078aa;color:#fff;border:none;cursor:pointer;' +
      'border-radius:4px;font-size:12px;pointer-events:auto;z-index:999999999;';
    btnAlv.onclick = async (e) => {
      e.stopPropagation();
      e.preventDefault();
      await executarConferirAlvaras({ idProcesso: opts.idProcesso, client: opts.client });
    };
    if (closeBtn) hdr.insertBefore(btnAlv, closeBtn);
    else hdr.appendChild(btnAlv);
  }

  return { docs, saida };
}
