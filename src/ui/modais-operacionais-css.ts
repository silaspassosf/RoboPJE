export const MODAL_PDF_ID = 'pjeactions-anexar-pdf-modal';
export const MODAL_DEST_ID = 'pjeactions-escolher-dest-modal';
export const MODAL_CTRL_COM_ID = 'pjeactions-ctrl-comunicacao-modal';
export const MODAL_MODO_MODELO_ID = 'pjeactions-modo-modelo-modal';

export const MODAIS_OPERACIONAIS_CSS = `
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

export const MO_OVERLAY_MODAL_CSS = `position:fixed;inset:0;z-index:2147483647;background:rgba(15,23,42,.58);display:flex;align-items:center;justify-content:center;font-family:system-ui,-apple-system,sans-serif;padding:16px;`;
export const MO_DLG_CARD_CSS = `max-width:94vw;max-height:82vh;background:#fff;border-radius:12px;border:1px solid #cbd5e1;box-shadow:0 20px 55px rgba(15,23,42,.38);display:flex;flex-direction:column;overflow:hidden;color:#0f172a;`;
export const MO_HDR_CSS = `padding:11px 14px;background:#0f172a;color:#fff;display:flex;align-items:center;justify-content:space-between;gap:8px;`;
export const MO_BTN_FECHAR_CSS = `background:transparent;border:none;color:#cbd5e1;font-size:16px;cursor:pointer;padding:2px 6px;`;
export const MO_FTR_BETWEEN_CSS = `padding:10px 14px;background:#f8fafc;border-top:1px solid #e2e8f0;display:flex;align-items:center;justify-content:space-between;gap:8px;`;
export const MO_BTN_CANCELAR_CSS = `padding:7px 14px;border:1px solid #cbd5e1;border-radius:7px;background:#fff;color:#334155;font:600 12px system-ui;cursor:pointer;`;
export const MO_BTN_CONFIRMAR_CSS = `padding:7px 16px;border:none;border-radius:7px;background:#1d4ed8;color:#fff;font:700 12px system-ui;cursor:pointer;`;
export const MO_LBL_CAMPO_CSS = `display:flex;flex-direction:column;gap:4px;font-size:11.5px;font-weight:600;color:#334155;`;
export const MO_CAMPO_SELECT_CSS = `padding:7px 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:12.5px;color:#0f172a;background:#fff;`;
export const MO_TABELA_CSS = `width:100%;border-collapse:collapse;font:12px system-ui;color:#0f172a;`;
export const MO_BADGE_POLO_BASE_CSS = `display:inline-block;padding:1px 6px;border-radius:999px;font:700 10px system-ui;margin-right:6px;`;
