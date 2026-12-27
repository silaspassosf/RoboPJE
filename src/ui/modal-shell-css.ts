export const MODAL_FAB_CSS = `
:host { all: initial; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
.fab-bar {
  position: fixed; top: 64px; right: 18px; z-index: 2147483645;
  background: #0f172a; color: #f8fafc; border: 1px solid #334155; border-radius: 999px;
  padding: 4px 6px 4px 8px; box-shadow: 0 10px 25px rgba(15, 23, 42, .38);
  display: inline-flex; align-items: center; gap: 6px; user-select: none; touch-action: none;
}
.fab-bar.dragging { cursor: grabbing; opacity: .94; box-shadow: 0 14px 32px rgba(15, 23, 42, .52); }
.fab-drag-handle {
  color: #94a3b8; font: 700 13px/1 system-ui; padding: 4px 3px 4px 2px;
  cursor: grab; display: inline-flex; align-items: center; letter-spacing: -1px;
}
.fab-drag-handle:hover { color: #f8fafc; }
.fab-bar.dragging .fab-drag-handle { cursor: grabbing; }
.fab {
  background: transparent; color: #f8fafc; border: none; border-radius: 999px;
  padding: 5px 8px; font: 700 12.5px/1 system-ui; cursor: pointer;
  display: inline-flex; align-items: center; gap: 4px; white-space: nowrap;
}
.fab:hover { background: #1e293b; }
.fab-assinar {
  background: #059669; color: #ffffff; border: 1px solid #10b981;
  box-shadow: 0 2px 10px rgba(16, 185, 129, .38);
  padding: 5px 10px;
}
.fab-assinar:hover { background: #047857; }
.fab-assinar[disabled] { opacity: .65; cursor: wait; }
.fab-assinar[hidden] { display: none; }
.fab-update {
  padding: 5px 6px; font-size: 12px; color: #cbd5e1;
}
.fab-update:hover { color: #38bdf8; background: #1e293b; }
.fab-update.has-update {
  background: #0284c7; color: #ffffff; border: 1px solid #38bdf8;
  padding: 5px 8px;
}
.fab-update[disabled] { opacity: .65; cursor: wait; }
.fab-search {
  width: 210px; background: #1e293b; color: #f8fafc; border: 1px solid #334155;
  border-radius: 999px; padding: 5px 10px; font-size: 12px; outline: none;
  transition: width .15s ease, border-color .15s ease;
}
.fab-search:focus { width: 270px; border-color: #38bdf8; }
.fab-search::placeholder { color: #94a3b8; }
.fab-clear {
  background: #334155; color: #f8fafc; border: none; border-radius: 999px;
  width: 22px; height: 22px; font: 700 11px/1 system-ui; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center;
}
.fab-clear[hidden] { display: none; }
`;

export const MODAL_PANEL_CSS = `
.panel {
  position: fixed; top: 108px; right: 18px; width: 600px; max-width: 94vw; max-height: 80vh;
  z-index: 2147483644; background: #ffffff; color: #0f172a; border: 1px solid #cbd5e1;
  border-radius: 14px; box-shadow: 0 24px 60px rgba(15, 23, 42, .35);
  display: flex; flex-direction: column; overflow: hidden;
}
.panel[hidden] { display: none; }
.topbar {
  background: #0f172a; color: #f8fafc; padding: 10px 12px; display: flex; align-items: center; gap: 8px;
}
.search {
  flex: 1; background: #1e293b; color: #f8fafc; border: 1px solid #334155; border-radius: 8px;
  padding: 7px 10px; font-size: 12.5px; outline: none;
}
.search::placeholder { color: #94a3b8; }
.workspaces {
  display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; padding: 8px 10px;
  background: #f1f5f9; border-bottom: 1px solid #e2e8f0;
}
.ws-btn {
  border: 1px solid transparent; border-radius: 8px; padding: 7px 8px; background: transparent;
  font: 700 12px system-ui; color: #475569; cursor: pointer;
}
.ws-btn[aria-selected="true"] {
  background: #ffffff; color: #0f172a; border-color: #cbd5e1; box-shadow: 0 1px 3px rgba(0,0,0,.08);
}
.subtabs {
  display: flex; gap: 4px; flex-wrap: wrap; padding: 6px 10px; border-bottom: 1px solid #e2e8f0; background: #f8fafc;
}
.subtab {
  border: 1px solid #e2e8f0; background: #fff; color: #334155; border-radius: 6px;
  padding: 4px 8px; font: 600 11.5px system-ui; cursor: pointer;
}
.subtab[aria-selected="true"] { background: #0f172a; color: #fff; border-color: #0f172a; }
.subtab[data-subtab-id="peticao"] {
  border-color: #ddd6fe; background: #f5f3ff; color: #5b21b6;
}
.subtab[data-subtab-id="peticao"][aria-selected="true"] {
  background: #6d28d9; color: #fff; border-color: #5b21b6;
}
.acoes-toolbar {
  display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px;
  padding: 6px 10px; border-bottom: 1px solid #e2e8f0; background: #ffffff;
}
.acoes-toolbar[hidden] { display: none; }
.fase-group, .edit-group { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.chip-btn {
  border: 1px solid #cbd5e1; background: #f8fafc; color: #334155; border-radius: 6px;
  padding: 3px 7px; font: 600 11px system-ui; cursor: pointer;
}
.chip-btn[aria-pressed="true"] { background: #0284c7; color: #fff; border-color: #0284c7; }
.chip-btn.add { background: #15803d; color: #fff; border-color: #15803d; }
.body { padding: 10px 12px; overflow-y: auto; flex: 1; }
.divider {
  display: flex; align-items: center; gap: 6px; margin: 12px 0 6px;
  font: 700 10.5px system-ui; text-transform: uppercase; letter-spacing: .05em; color: #64748b;
}
.divider:first-child { margin-top: 2px; }
.divider-label {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 2px 8px; border-radius: 999px; background: #f1f5f9; color: #334155;
  border-left: 3px solid #94a3b8;
}
.divider[data-fase="todas"] .divider-label {
  background: #eff6ff; color: #1d4ed8; border-left-color: #2563eb;
}
.divider[data-fase="conhecimento"] .divider-label {
  background: #f5f3ff; color: #6d28d9; border-left-color: #7c3aed;
}
.divider[data-fase="liquidacao"] .divider-label {
  background: #fffbeb; color: #b45309; border-left-color: #d97706;
}
.divider[data-fase="execucao"] .divider-label {
  background: #ecfdf5; color: #0f766e; border-left-color: #0f766e;
}
.divider-count {
  font: 700 10px system-ui; color: #64748b; background: #f8fafc;
  border: 1px solid #e2e8f0; border-radius: 999px; padding: 1px 6px;
}
.divider-line { flex: 1; height: 1px; background: #e2e8f0; }
.divider-actions {
  display: inline-flex; align-items: center; gap: 3px; opacity: .55; transition: opacity .15s ease;
}
.divider:hover .divider-actions, .divider:focus-within .divider-actions { opacity: 1; }
.div-mini {
  border: 1px solid #e2e8f0; background: #f8fafc; color: #475569; border-radius: 5px;
  padding: 1px 5px; font: 700 10px system-ui; cursor: pointer; line-height: 1.3;
}
.div-mini:hover { background: #e2e8f0; color: #0f172a; }
.divider-edit-row {
  display: flex; align-items: center; gap: 6px; margin: 10px 0 6px;
  padding: 4px 6px; border: 1px dashed #cbd5e1; border-radius: 7px; background: #f8fafc;
}
.divider-edit-label {
  flex: 1; font: 700 10.5px system-ui; text-transform: uppercase; letter-spacing: .05em; color: #475569;
}
.btn-grid { display: flex; flex-wrap: wrap; gap: 6px; }
.action-btn {
  border: none; border-radius: 7px; padding: 6px 10px; font: 600 12px system-ui;
  color: #fff; cursor: pointer;
}
.action-edit-wrap {
  display: inline-flex; align-items: center; gap: 3px; padding: 2px; border: 1px dashed #94a3b8;
  border-radius: 8px; background: #f8fafc;
}
.mini-ctrl {
  border: 1px solid #cbd5e1; background: #fff; color: #334155; border-radius: 5px;
  padding: 2px 5px; font: 700 10.5px system-ui; cursor: pointer; line-height: 1.2;
}
.mini-ctrl:hover { background: #e2e8f0; }
.action-btn[draggable="true"] { cursor: grab; }
.dragging { opacity: .4; cursor: grabbing; }
.drop-before { box-shadow: -3px 0 0 0 #0284c7; }
.drop-into { outline: 2px dashed #0284c7; outline-offset: 2px; background: #e0f2fe; }
.drop-tab { outline: 2px solid #0284c7; }
.btn-grid.drop-end { box-shadow: inset 0 -3px 0 0 #0284c7; }
.mod-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.mod-card {
  border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px; background: #f8fafc;
  display: flex; flex-direction: column; gap: 6px;
}
.mod-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.mod-card h4 { margin: 0; font: 700 13px system-ui; color: #0f172a; }
.mod-card p { margin: 0; font: 400 11.5px/1.35 system-ui; color: #475569; }
.mod-actions { display: flex; flex-wrap: wrap; gap: 5px; margin-top: auto; }
.pill {
  border: none; border-radius: 6px; padding: 5px 8px; font: 600 11.5px system-ui;
  color: #fff; cursor: pointer;
}
.pill.sec { background: #334155; }
.robo-toggle {
  display: inline-flex; align-items: center; gap: 5px; font: 700 11px system-ui; color: #334155; cursor: pointer;
}
.robo-badge {
  border-radius: 999px; padding: 2px 7px; font: 700 10px system-ui;
  background: #e2e8f0; color: #475569;
}
.robo-badge[data-ativo="true"] { background: #dcfce7; color: #166534; }
.robo-log {
  font: 500 11px/1.35 ui-monospace, SFMono-Regular, Menlo, monospace;
  color: #334155; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 6px;
  padding: 5px 7px; word-break: break-word;
}
.empty { text-align: center; color: #64748b; font-size: 12.5px; padding: 24px 8px; }
.mod-loose-row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; padding-top: 8px; border-top: 1px solid #e2e8f0; }
`;

export const MODAL_CSS = MODAL_FAB_CSS + MODAL_PANEL_CSS;
