export const AUD_CSS = `
:host { all: initial; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
.aud-dock {
  position: fixed; top: 68px; right: 14px; width: 268px; max-height: 88vh; z-index: 2147483645;
  background: #ffffff; color: #0f172a; border: 1px solid #cbd5e1; border-radius: 10px;
  box-shadow: 0 18px 44px rgba(15, 23, 42, .28); display: flex; flex-direction: column; overflow: hidden;
  transition: width .15s ease;
  resize: both; min-width: 240px; min-height: 200px;
}
.aud-dock.retraido { width: 42px; resize: none; }
.aud-dock.retraido .aud-body, .aud-dock.retraido .aud-subbar, .aud-dock.retraido .aud-title { display: none; }
.aud-head {
  background: #0f172a; color: #f8fafc; padding: 6px 8px; display: flex; align-items: center; gap: 5px;
  cursor: move; user-select: none; touch-action: none;
}
.aud-actions { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
.aud-actions .aud-act-btn { flex: 1 1 auto; text-align: center; }
.aud-consulta-box { display: flex; flex-direction: column; gap: 3px; }
.aud-consulta-row { display: flex; align-items: center; gap: 4px; }
.aud-consulta-lbl { width: 52px; flex: 0 0 52px; font: 700 10.5px system-ui; color: #334155; }
.aud-consulta-row .aud-search { padding: 3px 6px; font-size: 11px; min-width: 0; }
.aud-honor { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
.aud-honor select { flex: 1 1 130px; min-width: 110px; padding: 4px 6px; font-size: 11px; }
.aud-title { font: 700 12px system-ui; flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.aud-icon-btn {
  background: #1e293b; color: #f8fafc; border: 1px solid #334155; border-radius: 5px;
  padding: 3px 6px; font: 700 10.5px system-ui; cursor: pointer;
}
.aud-icon-btn:hover { background: #334155; }
.aud-subbar {
  background: #f1f5f9; border-bottom: 1px solid #e2e8f0; padding: 6px 8px;
  display: flex; flex-direction: column; gap: 5px;
}
.aud-row { display: flex; align-items: center; gap: 4px; }
.aud-select, .aud-search {
  flex: 1; border: 1px solid #cbd5e1; border-radius: 6px; padding: 4px 7px;
  font: 600 11px system-ui; background: #fff; color: #0f172a; outline: none; min-width: 0;
}
.aud-search:focus { border-color: #2563eb; }
.aud-julg {
  display: inline-flex; align-items: center; gap: 4px; font: 700 10.5px system-ui;
  background: #dbeafe; color: #1e40af; padding: 2px 6px; border-radius: 999px; white-space: nowrap;
}
.aud-julg.custom { background: #fef3c7; color: #92400e; }
.aud-inline-box {
  background: #ffffff; border: 1px solid #cbd5e1; border-radius: 7px; padding: 5px 6px;
  display: flex; flex-direction: column; gap: 4px;
}
.aud-inline-box[hidden] { display: none; }
.aud-prefix { font: 700 10.5px ui-monospace, Consolas, monospace; color: #b45309; }
.aud-act-btn {
  border: 1px solid #cbd5e1; border-radius: 5px; padding: 3px 6px; background: #fff;
  color: #0f172a; font: 700 10.5px system-ui; cursor: pointer; white-space: nowrap;
}
.aud-act-btn:hover { background: #e2e8f0; }
.aud-act-btn.prim { background: #15803d; color: #fff; border-color: #15803d; }
.aud-act-btn.pje { background: #0369a1; color: #fff; border-color: #0369a1; }
.aud-act-btn.gigs { background: #b45309; color: #fff; border-color: #b45309; }
.aud-act-btn.grav { background: #7c3aed; color: #fff; border-color: #7c3aed; }
.aud-act-btn.cit { background: #0f766e; color: #fff; border-color: #0f766e; }
.aud-act-btn.siscon { background: #6b21a8; color: #fff; border-color: #6b21a8; }
.aud-cit-card {
  border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 10px; background: #f8fafc;
  display: flex; flex-direction: column; gap: 3px; font: 500 12px/1.4 system-ui;
}
.aud-cit-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.aud-cit-dest { font-weight: 700; color: #0f172a; }
.aud-cit-badge {
  padding: 2px 7px; border-radius: 999px; font: 700 10.5px system-ui; white-space: nowrap;
}
.aud-cit-badge.ok { background: #dcfce7; color: #166534; }
.aud-cit-badge.err { background: #fee2e2; color: #991b1b; }
.aud-cit-badge.warn { background: #fef3c7; color: #92400e; }
.aud-cit-meta { font-size: 11.5px; color: #475569; }
.aud-cit-evid { font-size: 11px; color: #991b1b; background: #fef2f2; padding: 3px 6px; border-radius: 5px; }
.aud-cit-status { font: 600 11.5px system-ui; color: #334155; flex: 1; }
.aud-body { padding: 6px 8px; overflow-y: auto; flex: 1; display: flex; flex-direction: column; gap: 6px; }
.aud-grp-title {
  font: 700 10px system-ui; text-transform: uppercase; letter-spacing: .04em; color: #64748b;
  display: flex; align-items: center; gap: 5px; margin-bottom: 3px;
}
.aud-grp-title::after { content: ""; flex: 1; height: 1px; background: #e2e8f0; }
.aud-grid { display: flex; flex-wrap: wrap; gap: 4px; }
.aud-btn {
  flex: 1 1 44%; background: #eff6ff; color: #1e3a8a; border: 1px solid #bfdbfe; border-radius: 6px;
  padding: 4px 6px; font: 600 11px/1.2 system-ui; text-align: left; cursor: pointer;
}
.aud-btn:hover { background: #dbeafe; border-color: #60a5fa; }
.aud-empty { text-align: center; color: #64748b; font-size: 12px; padding: 14px 6px; }
.aud-modal-overlay {
  position: fixed; inset: 0; background: rgba(15, 23, 42, .55); z-index: 2147483647;
  display: flex; align-items: center; justify-content: center; padding: 16px;
}
.aud-modal {
  width: 720px; max-width: 96vw; max-height: 88vh; background: #fff; color: #0f172a;
  border-radius: 12px; box-shadow: 0 24px 60px rgba(0,0,0,.4); display: flex; flex-direction: column; overflow: hidden;
}
.aud-modal-head { background: #0f172a; color: #f8fafc; padding: 9px 12px; display: flex; align-items: center; gap: 8px; }
.aud-modal-head h3 { margin: 0; font: 700 13px system-ui; flex: 1; }
.aud-modal-body { padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; overflow: auto; }
.aud-toolbar { display: flex; flex-wrap: wrap; gap: 4px; background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 8px; padding: 5px; }
.aud-toolbar button {
  border: 1px solid #cbd5e1; background: #fff; border-radius: 5px; padding: 4px 8px;
  font: 700 11.5px system-ui; cursor: pointer; color: #0f172a;
}
.aud-toolbar button:hover { background: #e2e8f0; }
.aud-html-editor {
  min-height: 320px; max-height: 56vh; overflow: auto; border: 1px solid #cbd5e1; border-radius: 8px;
  padding: 14px 16px; background: #fff; font: 400 13.5px/1.5 "Times New Roman", serif; color: #111;
  outline: none;
}
.aud-html-editor p { margin: 0 0 6px; }
.aud-modal-foot { padding: 9px 12px; border-top: 1px solid #e2e8f0; background: #f8fafc; display: flex; justify-content: flex-end; gap: 8px; }
.aud-modal-foot .ok { background: #15803d; color: #fff; border: none; border-radius: 7px; padding: 6px 14px; font: 700 12px system-ui; cursor: pointer; }
.aud-modal-foot .sec { background: #475569; color: #fff; border: none; border-radius: 7px; padding: 6px 14px; font: 700 12px system-ui; cursor: pointer; }
.aud-hint { font: 500 11px/1.35 system-ui; color: #64748b; }
`;
