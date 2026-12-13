import { normalizarTexto } from '@/core/http/pje-client';
import {
  MODAL_PDF_ID,
  MO_CAMPO_SELECT_CSS,
  MO_LBL_CAMPO_CSS,
} from '../modais-operacionais-css';
import {
  AbrirModalAnexarPdfOptions,
  ResultadoModalAnexarPdf,
  garantirEstiloModaisOperacionais,
  lerArquivoPdfComoBase64,
  obterRaizModal,
  removerExistente,
} from './shared';

/**
 * Abre o modal de seleção/arrasto de PDF local para anexação via API em Base64.
 */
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
    lblTipo.style.cssText = MO_LBL_CAMPO_CSS;
    lblTipo.textContent = 'Tipo de Documento';
    const selTipo = document.createElement('select');
    selTipo.dataset.role = 'anexar-pdf-tipo';
    selTipo.style.cssText = MO_CAMPO_SELECT_CSS;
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
    lblDesc.style.cssText = MO_LBL_CAMPO_CSS;
    lblDesc.textContent = 'Descrição / Título no PJe';
    const inpDesc = document.createElement('input');
    inpDesc.type = 'text';
    const descLimpa = String(opts.descricao ?? '').trim();
    inpDesc.value = descLimpa === '-' ? '' : descLimpa;
    inpDesc.placeholder = 'Ex.: Comprovante, Simba, Certidão (se vazio, usa o nome do PDF)';
    inpDesc.style.cssText = 'padding:7px 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:12.5px;color:#0f172a;';
    lblDesc.appendChild(inpDesc);

    const lblSig = document.createElement('label');
    lblSig.style.cssText = MO_LBL_CAMPO_CSS;
    lblSig.textContent = 'Sigilo / Visibilidade';
    const selSig = document.createElement('select');
    selSig.style.cssText = MO_CAMPO_SELECT_CSS;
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
