// 상태 줄 종류값(hidden|loading|success|error|info) → 표시·아이콘·5초 숨김. 문구와 무관(AC-11c)
export const STATUS_KINDS = Object.freeze(["hidden", "loading", "success", "error", "info"]);

export function statusPresentation(kind, message) {
  if (kind === "hidden" || !message) {
    return { visible: false };
  }
  const shownKind = kind === "loading" || kind === "success" || kind === "error" ? kind : "info";
  return { visible: true, kind: shownKind, autoHide: shownKind !== "loading" };
}

export const STATUS_ICONS = Object.freeze({
  success: `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="20 6 9 17 4 12"></polyline>
      </svg>
    `,
  error: `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">
        <line x1="18" y1="6" x2="6" y2="18"></line>
        <line x1="6" y1="6" x2="18" y2="18"></line>
      </svg>
    `,
  loading: `
      <svg class="spinner-icon-status" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round">
        <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-opacity="0.2"></circle>
        <path d="M12 2a10 10 0 0 1 10 10"></path>
      </svg>
    `,
  info: `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="10"></circle>
        <line x1="12" y1="16" x2="12" y2="12"></line>
        <line x1="12" y1="8" x2="12.01" y2="8"></line>
      </svg>
    `
});
