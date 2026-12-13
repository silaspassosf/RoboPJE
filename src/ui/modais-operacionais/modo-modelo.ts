import {
  MODAL_MODO_MODELO_ID,
  MO_BTN_CANCELAR_CSS,
  MO_BTN_CONFIRMAR_CSS,
  MO_BTN_FECHAR_CSS,
  MO_HDR_CSS,
  MO_OVERLAY_MODAL_CSS,
} from '../modais-operacionais-css';
import {
  AbrirModalEscolherModoModeloOptions,
  ModoInsercaoModelo,
  garantirEstiloModaisOperacionais,
  obterRaizModal,
  removerExistente,
} from './shared';

/**
 * Abre o modal de escolha do modo de inserção do modelo (`apos_vistos`, `substituir`, `anexar_final`).
 */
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
    overlay.style.cssText = MO_OVERLAY_MODAL_CSS;

    const dlg = document.createElement('div');
    dlg.style.cssText =
      'width:450px;max-width:94vw;background:#fff;border-radius:12px;' +
      'box-shadow:0 24px 60px rgba(0,0,0,.42);display:flex;flex-direction:column;overflow:hidden;color:#0f172a;';

    const hdr = document.createElement('div');
    hdr.style.cssText = MO_HDR_CSS;
    const tit = document.createElement('div');
    tit.textContent = `📄 Inserção do modelo — ${opts.titulo || 'Ato Judicial'}`;
    tit.style.cssText = 'font:700 13px system-ui;';
    const btnX = document.createElement('button');
    btnX.type = 'button';
    btnX.textContent = '✕';
    btnX.style.cssText = MO_BTN_FECHAR_CSS;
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
    btnCanc.style.cssText = MO_BTN_CANCELAR_CSS;
    const btnConf = document.createElement('button');
    btnConf.type = 'button';
    btnConf.textContent = 'Confirmar';
    btnConf.style.cssText = MO_BTN_CONFIRMAR_CSS;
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
