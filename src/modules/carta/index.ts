const BASE_ECARTA = 'https://aplicacoes1.trt2.jus.br/eCarta-web/';
const RE_DEVOLUCAO =
  /objeto\s+(ser[áa]\s+devolvido|saiu\s+para\s+entrega\s+ao\s+remetente|entregue\s+ao\s+remetente)|devolvido\s+ao\s+remetente/i;

export interface LinhaTabelaEcarta {
  dataEnvio: string;
  dataEntrega: string;
  idPje: string;
  idPjeLink: string | null;
  objeto: string;
  objetoLink: string | null;
  status: string;
  destinatario: string;
  orgaoJulgador: string;
  falsoPositivo?: boolean;
  statusCorrigido?: string;
  evidencias?: string[];
}

export interface ResultadoAuditoriaRastreio {
  falsoPositivo: boolean;
  statusReal: 'DEVOLVIDO' | 'ENTREGUE' | 'SEM_VIEWSTATE' | 'SEM_INDICES' | 'ERRO_AUDITORIA';
  evidencias: string[];
  erro?: string;
}

export interface RelatorioEcartaGerado {
  html: string;
  texto: string;
}

function mostrarAlertaFalsoPositivo(count: number): void {
  const ov = document.createElement('div');
  ov.style.cssText =
    'position:fixed;top:60px;left:50%;transform:translateX(-50%);z-index:2147483647;' +
    'background:#181825;color:#fab387;border:2px solid #f38ba8;border-radius:8px;' +
    'padding:12px 20px;font:14px ui-monospace,Consolas,monospace;' +
    'box-shadow:0 4px 24px rgba(0,0,0,.6);max-width:520px;text-align:center;';
  ov.innerHTML =
    `<b>⚠️ ${count} FALSO(S) POSITIVO(S) DETECTADO(S)!</b><br>` +
    '<span style="font-size:11px;color:#cdd6f4;">O status "Entregue ao destinatário" na tabela escondia devolução. Relatório já corrigido.</span>';
  document.body.appendChild(ov);
  setTimeout(() => {
    ov.style.opacity = '0';
    ov.style.transition = 'opacity 0.5s';
    setTimeout(() => ov.remove(), 500);
  }, 5000);
}

/**
 * Audita um link de rastreio do eCarta via GET + POST JSF parcial (`consultarObjeto.xhtml`),
 * detectando falsos positivos onde "Entregue ao destinatário" oculta devolução ao remetente.
 */
export async function auditarRastreioEcarta(
  link: string,
  fetchFn: typeof fetch = globalThis.fetch.bind(globalThis),
): Promise<ResultadoAuditoriaRastreio> {
  try {
    const resp = await fetchFn(link, { credentials: 'include' });
    const html = await resp.text();
    const vs = html.match(/name="javax\.faces\.ViewState"[^>]+value="([^"]+)"/)?.[1];
    if (!vs) return { falsoPositivo: false, statusReal: 'SEM_VIEWSTATE', evidencias: [] };

    const indices: number[] = [];
    const reIdx = /id="main:tabDoc:(\d+):rastreamento"/g;
    let mIdx: RegExpExecArray | null;
    while ((mIdx = reIdx.exec(html)) !== null) {
      indices.push(parseInt(mIdx[1] ?? '0', 10));
    }
    if (!indices.length) return { falsoPositivo: false, statusReal: 'SEM_INDICES', evidencias: [] };

    const evidencias: string[] = [];
    const parser = new DOMParser();

    for (const idx of indices) {
      const src = `main:tabDoc:${idx}:rastreamento`;
      const body =
        `javax.faces.partial.ajax=true` +
        `&javax.faces.source=${encodeURIComponent(src)}` +
        `&javax.faces.partial.execute=${encodeURIComponent(src)}` +
        `&javax.faces.partial.render=detalhesObjeto` +
        `&${encodeURIComponent(src)}=${encodeURIComponent(src)}` +
        `&main=main` +
        `&javax.faces.ViewState=${encodeURIComponent(vs)}`;

      const postResp = await fetchFn(`${BASE_ECARTA}consultarObjeto.xhtml`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          'Faces-Request': 'partial/ajax',
        },
        body,
      });
      const xmlText = await postResp.text();
      const xmlDoc = parser.parseFromString(xmlText, 'application/xml');
      if (xmlDoc.querySelector('parsererror')) continue;

      const updates = xmlDoc.querySelectorAll('update[id="detalhesObjeto"]');
      for (const upd of Array.from(updates)) {
        const innerHtml = upd.textContent ?? '';
        if (!innerHtml) continue;
        const doc = parser.parseFromString(innerHtml, 'text/html');
        const tbody =
          doc.querySelector('#tabDetalhesObjeto_data') ??
          doc.querySelector('tbody[id*="tabDetalhesObjeto"]');
        if (!tbody) continue;

        for (const tr of Array.from(tbody.querySelectorAll('tr'))) {
          const tds = tr.querySelectorAll('td');
          if (tds.length < 2) continue;
          const col0 = tds[0]?.textContent ?? '';
          if (col0.includes('Nenhum resultado')) continue;

          const descTd = tds[1]!;
          let desc = '';
          for (const node of Array.from(descTd.childNodes)) {
            if (node.nodeType === 3) desc += (node.textContent ?? '').trim();
            else if ((node as Element).tagName === 'BR') desc += ' | ';
            else desc += (node.textContent ?? '').trim();
          }
          desc = desc.replace(/\s+/g, ' ').trim();
          if (RE_DEVOLUCAO.test(desc)) {
            evidencias.push(`${col0.trim()} — ${desc}`);
          }
        }
      }

      await new Promise((r) => setTimeout(r, 100));
    }

    return {
      falsoPositivo: evidencias.length > 0,
      statusReal: evidencias.length > 0 ? 'DEVOLVIDO' : 'ENTREGUE',
      evidencias,
    };
  } catch (err) {
    return {
      falsoPositivo: false,
      statusReal: 'ERRO_AUDITORIA',
      evidencias: [],
      erro: err instanceof Error ? err.message : String(err),
    };
  }
}

function parseDateBr(d: string): Date {
  const parts = d.split('/');
  return new Date(`${parts[2]}-${parts[1]}-${parts[0]}`);
}

function criarUrlDocumento(documentoId: string): string {
  const baseUrl = window.location.origin;
  const currentPath = window.location.pathname;
  const contexto = currentPath.includes('/pjekz/')
    ? '/pjekz'
    : currentPath.includes('/pje/')
      ? '/pje'
      : '/pjekz';
  if (contexto === '/pjekz') {
    return `${baseUrl}/pjekz/processo/documento/${documentoId}/conteudo`;
  }
  return `${baseUrl}/pje/Processo/ConsultaDocumento/Documento.seam?doc=${documentoId}`;
}

export function parseTabelaEcarta(): LinhaTabelaEcarta[] | null {
  const rows = Array.from(document.querySelectorAll('#main\\:tabDoc_data tr'));
  if (!rows.length) return null;

  const linhas: LinhaTabelaEcarta[] = [];
  for (const tr of rows) {
    const tds = tr.querySelectorAll('td');
    if (tds.length < 4) continue;

    const objetoTd = tds[4];
    let objeto = (objetoTd?.innerText ?? objetoTd?.textContent ?? '').trim();
    let objetoLink: string | null = null;

    const idTd = tds[3];
    const idPje = (idTd?.innerText ?? idTd?.textContent ?? '').trim();
    const idPjeLink = idPje && /^\d{10,}$/.test(idPje) ? criarUrlDocumento(idPje) : null;

    const spanEl = objetoTd?.querySelector('span[id*=":rastreamento"]');
    if (spanEl) {
      const cod = (spanEl.textContent ?? '').trim();
      if (cod.length > 5) {
        objeto = cod;
        const linkEl = spanEl.closest('a');
        if (linkEl?.href) {
          objetoLink = linkEl.href.startsWith('/')
            ? `https://aplicacoes1.trt2.jus.br${linkEl.href}`
            : linkEl.href;
        }
      }
    }

    linhas.push({
      dataEnvio: (tds[0]?.innerText ?? tds[0]?.textContent ?? '').trim(),
      dataEntrega: (tds[1]?.innerText ?? tds[1]?.textContent ?? '').trim(),
      idPje,
      idPjeLink,
      objeto,
      objetoLink,
      status: (tds[5]?.innerText ?? tds[5]?.textContent ?? '').trim(),
      destinatario: (tds[6]?.innerText ?? tds[6]?.textContent ?? '').trim(),
      orgaoJulgador: (tds[7]?.innerText ?? tds[7]?.textContent ?? '').trim(),
    });
  }
  return linhas;
}

export function gerarRelatorioEcarta(linhas: ReadonlyArray<LinhaTabelaEcarta>): RelatorioEcartaGerado {
  let conteudoHtml = '';
  let conteudoTexto = '';

  linhas.forEach((d, idx) => {
    const statusMostrar = d.statusCorrigido || d.status;
    conteudoHtml +=
      `ID: ${d.idPjeLink ? `<a href="${d.idPjeLink}" target="_blank">${d.idPje}</a>` : d.idPje}` +
      `<br>DESTINATÁRIO: ${d.destinatario}` +
      `<br>DATA DO ENVIO: ${d.dataEnvio}` +
      `<br>DATA DE ENTREGA: ${d.dataEntrega}` +
      `<br>RESULTADO: ${statusMostrar}` +
      (d.falsoPositivo
        ? ' ⚠️ FALSO POSITIVO CORRIGIDO (era "Entregue", mas houve devolução)'
        : '') +
      `<br>OBJETO: ${
        d.objetoLink ? `<a href="${d.objetoLink}" target="_blank">${d.objeto}</a>` : d.objeto
      }` +
      `<br>DEVOLVIDA? ( ) - Desmarcado significa ENTREGA CONFIRMADA.` +
      (d.evidencias?.length ? `<br>└ Evidência: ${d.evidencias[0]}` : '');

    conteudoTexto +=
      `ID: ${d.idPje}` +
      (d.idPjeLink ? `\n🔗 Link do documento: ${d.idPjeLink}` : '') +
      `\nDESTINATÁRIO: ${d.destinatario}` +
      `\nDATA DO ENVIO: ${d.dataEnvio}` +
      `\nDATA DE ENTREGA: ${d.dataEntrega}` +
      `\nRESULTADO: ${statusMostrar}` +
      (d.falsoPositivo ? ' ⚠️ FALSO POSITIVO CORRIGIDO' : '') +
      `\nOBJETO: ${d.objeto}` +
      (d.objetoLink ? `\n🔗 Link: ${d.objetoLink}` : '') +
      `\nDEVOLVIDA? ( ) - Desmarcado significa ENTREGA CONFIRMADA.` +
      (d.evidencias?.length ? `\n└ Evidência: ${d.evidencias[0]}` : '');

    if (idx < linhas.length - 1) {
      conteudoHtml += '<br><br>_____________________________________________________________<br><br>';
      conteudoTexto += '\n\n_____________________________________________________________\n\n';
    }
  });

  return { html: conteudoHtml, texto: conteudoTexto };
}

async function auditarLinhas(
  linhas: LinhaTabelaEcarta[],
): Promise<{ linhas: LinhaTabelaEcarta[]; falsosPositivos: number }> {
  let falsosPositivos = 0;
  for (const d of linhas) {
    if (!d.objetoLink) continue;
    try {
      const resultado = await auditarRastreioEcarta(d.objetoLink);
      if (resultado.falsoPositivo) {
        falsosPositivos += 1;
        d.falsoPositivo = true;
        d.statusCorrigido = `DEVOLVIDO (corrigido de: ${d.status})`;
        d.evidencias = resultado.evidencias;
      }
    } catch {
      // Ignora erro individual
    }
  }
  return { linhas, falsosPositivos };
}

async function copiarRelatorioEcarta(
  htmlContent: string,
  textContent: string,
  btnEl: HTMLButtonElement,
  labelOriginal: string,
  corOriginal: string,
): Promise<void> {
  try {
    if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([htmlContent], { type: 'text/html' }),
          'text/plain': new Blob([textContent], { type: 'text/plain' }),
        }),
      ]);
      btnEl.textContent = 'Copiado com links!';
    } else if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(textContent);
      btnEl.textContent = 'Copiado (texto)!';
    } else {
      throw new Error('clipboard indisponível');
    }
  } catch {
    const ta = document.createElement('textarea');
    ta.value = textContent;
    ta.style.cssText = 'position:fixed;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    btnEl.textContent = 'Copiado!';
  }

  btnEl.style.background = '#43a047';
  setTimeout(() => {
    btnEl.textContent = labelOriginal;
    btnEl.style.background = corOriginal;
  }, 2000);
}

/**
 * Inicializa os botões "Últimas" e "Antigas" com auditoria de falsos positivos
 * quando o usuário estiver em `aplicacoes1.trt2.jus.br/eCarta-web/consultarProcesso.xhtml`.
 */
export function iniciarModuloEcarta(): boolean {
  if (typeof window === 'undefined' || !window.location.href.includes('/eCarta-web/consultarProcesso.xhtml')) {
    return false;
  }

  document.getElementById('ecarta-copiar-btn')?.remove();
  document.getElementById('ecarta-copiar-btn-antigas')?.remove();
  document.getElementById('doc-menu')?.remove();

  const btnUltimas = document.createElement('button');
  btnUltimas.id = 'ecarta-copiar-btn';
  btnUltimas.type = 'button';
  btnUltimas.textContent = 'Últimas';
  Object.assign(btnUltimas.style, {
    position: 'fixed',
    bottom: '30px',
    right: '30px',
    zIndex: '9999',
    padding: '12px 20px',
    background: '#1976d2',
    color: '#fff',
    border: 'none',
    borderRadius: '8px',
    fontSize: '16px',
    boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
    cursor: 'pointer',
    transition: 'background 0.2s',
  });
  btnUltimas.onmouseenter = () => { btnUltimas.style.background = '#1565c0'; };
  btnUltimas.onmouseleave = () => { btnUltimas.style.background = '#1976d2'; };
  document.body.appendChild(btnUltimas);

  const btnAntigas = document.createElement('button');
  btnAntigas.id = 'ecarta-copiar-btn-antigas';
  btnAntigas.type = 'button';
  btnAntigas.textContent = 'Antigas';
  Object.assign(btnAntigas.style, {
    position: 'fixed',
    bottom: '30px',
    right: '130px',
    zIndex: '9999',
    padding: '12px 20px',
    background: '#f57c00',
    color: '#fff',
    border: 'none',
    borderRadius: '8px',
    fontSize: '16px',
    boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
    cursor: 'pointer',
    transition: 'background 0.2s',
  });
  btnAntigas.onmouseenter = () => { btnAntigas.style.background = '#e65100'; };
  btnAntigas.onmouseleave = () => { btnAntigas.style.background = '#f57c00'; };
  document.body.appendChild(btnAntigas);

  const executarFiltro = async (
    qtdDatas: 1 | 2,
    btnEl: HTMLButtonElement,
    labelOriginal: string,
    corOriginal: string,
  ) => {
    try {
      btnEl.textContent = 'Auditando...';
      btnEl.style.background = '#7b1fa2';

      const todas = parseTabelaEcarta();
      if (!todas) {
        alert('Tabela não encontrada!');
        btnEl.textContent = labelOriginal;
        btnEl.style.background = corOriginal;
        return;
      }

      const datasUnicas = Array.from(
        new Set(todas.map((d) => d.dataEnvio).filter((d) => /\d{2}\/\d{2}\/\d{4}/.test(d))),
      )
        .map(parseDateBr)
        .sort((a, b) => b.getTime() - a.getTime());

      if (datasUnicas.length < qtdDatas) {
        alert(qtdDatas === 2 ? 'Não há 2 datas diferentes!' : 'Nenhuma intimação encontrada na data mais recente!');
        btnEl.textContent = labelOriginal;
        btnEl.style.background = corOriginal;
        return;
      }

      const alvosTs = new Set(datasUnicas.slice(0, qtdDatas).map((d) => d.getTime()));
      const filtradas = todas.filter(
        (d) => /\d{2}\/\d{2}\/\d{4}/.test(d.dataEnvio) && alvosTs.has(parseDateBr(d.dataEnvio).getTime()),
      );

      const auditado = await auditarLinhas(filtradas);
      if (auditado.falsosPositivos > 0) {
        mostrarAlertaFalsoPositivo(auditado.falsosPositivos);
      }

      const rel = gerarRelatorioEcarta(auditado.linhas);
      await copiarRelatorioEcarta(rel.html, rel.texto, btnEl, labelOriginal, corOriginal);
    } catch {
      btnEl.textContent = 'Erro!';
      btnEl.style.background = '#d32f2f';
      setTimeout(() => {
        btnEl.textContent = labelOriginal;
        btnEl.style.background = corOriginal;
      }, 2000);
    }
  };

  btnUltimas.onclick = () => void executarFiltro(1, btnUltimas, 'Últimas', '#1976d2');
  btnAntigas.onclick = () => void executarFiltro(2, btnAntigas, 'Antigas', '#f57c00');

  return true;
}
