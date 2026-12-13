export const HCALC_OVERLAY_ID = 'robopje-hcalc-overlay';

export const HCALC_OVERLAY_CSS = `
#${HCALC_OVERLAY_ID} {
  height: 100vh;
  color: #0f172a;
  border-left: 2px solid #6d28d9 !important;
  box-shadow: -12px 0 36px rgba(15, 23, 42, 0.32) !important;
  font-size: 12px;
}
#${HCALC_OVERLAY_ID} .hcalc-rec-card {
  padding: 6px 8px;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  background: #fff;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease;
}
#${HCALC_OVERLAY_ID} .hcalc-rec-card:hover {
  background: #f0f9ff;
  border-color: #3b82f6;
}
#${HCALC_OVERLAY_ID} .hcalc-rec-anexos {
  margin-top: 6px;
  padding-top: 5px;
  border-top: 1px solid #e2e8f0;
  display: none;
  flex-direction: column;
  gap: 4px;
}
#${HCALC_OVERLAY_ID} .hcalc-rec-card.expandido .hcalc-rec-anexos {
  display: flex;
}
#${HCALC_OVERLAY_ID} .hcalc-rec-anexo-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 5px;
  border-radius: 4px;
  cursor: pointer;
}
#${HCALC_OVERLAY_ID} .hcalc-rec-anexo-item:hover {
  background: #e0f2fe;
}
`;
