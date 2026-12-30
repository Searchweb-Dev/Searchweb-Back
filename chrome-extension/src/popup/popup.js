import {
  analyzeLink,
  createBookmark,
  createFolder,
  deleteBookmark,
  getBookmark,
  getFolders,
  getMember,
  isLoginRejected,
  updateBookmark
} from "../shared/api.js";
import { logout, requestLogin } from "../shared/auth.js";
import { browserApi, queryActiveTab, getRedirectURL } from "../shared/browserApi.js";
import { clearTokens, getSettings, getTokens, setStoredMember, setSettings, takeLoginError } from "../shared/storage.js";
import { IS_DEV } from "../shared/config.js";
import { describeError } from "../shared/errors.js";
import { applyI18n, folderDisplayName, localizedError, t } from "../shared/i18n.js";
import { changedFields, parseTagNames, toFormValues } from "./savedLink.js";
import { STATUS_ICONS, statusPresentation } from "./statusView.js";

const state = {
  tab: null,
  settings: null,
  member: null,
  folders: [],
  defaultFolderId: null,
  selectedFolderId: null,
  selectedFolderName: null,
  pendingFolderName: null,
  // 이 팝업에서 저장했거나 이미 저장돼 있던 링크: { bookmarkId, isNew(이번에 새로 저장), values(서버에 저장된 값, 아직 모르면 null) }
  savedLink: null,
  deleteConfirming: false,
  aiSuggestedTags: new Set(),
  busy: false,
  autoSaveAttempted: false,
  tempDetailsOpenedByDropdown: false,
  activePanelBeforeSettings: null
};

const els = {};
let statusTimeout = null;

function collectElements() {
  for (const id of [
    "optionsButton",
    "backButton",
    "headerTitle",
    "closeButton",
    "status",
    "unsupportedPanel",
    "unsupportedReason",
    "loginPanel",
    "retryPanel",
    "retryButton",
    "saveForm",
    "titleInput",
    "folderSelect",
    "favicon",
    "faviconFallback",
    "urlText",
    "detailsButton",
    "detailsPanel",
    "noteInput",
    "tagsInput",
    "analyzeButton",
    "deleteButton",
    "saveButton",
    "customFolderSelect",
    "folderSelectTrigger",
    "selectedFolderText",
    "folderOptionsList",
    "folderOptionsListContainer",
    "folderCountText",
    "settingsPanel",
    "settingsForm",
    "settingsApiServerGroup",
    "settingsApiBaseUrl",
    "settingsOauthRedirectGroup",
    "settingsRedirectUrl",
    "settingsSaveMode",
    "settingsDefaultProvider",
    "settingsTheme",
    "settingsAccountLabel",
    "settingsUserEmail",
    "settingsLogoutButton"
  ]) {
    els[id] = document.getElementById(id);
  }
}

// 상태 줄: 종류값(hidden|loading|success|error|info)으로만 아이콘·5초 숨김을 정한다(문구 비교 없음, AC-11c)
function setStatus(kind, key, substitutions) {
  setStatusMessage(kind, key ? t(key, substitutions) : "");
}

function setStatusMessage(kind, message) {
  if (statusTimeout) {
    clearTimeout(statusTimeout);
    statusTimeout = null;
  }

  const view = statusPresentation(kind, message);
  if (!view.visible) {
    els.status.classList.add("hidden");
    return;
  }

  const iconHtml = STATUS_ICONS[view.kind];
  const iconEl = els.status.querySelector(".status-icon");
  const textEl = els.status.querySelector(".status-text");

  if (iconEl && textEl) {
    iconEl.innerHTML = iconHtml;
    textEl.textContent = message;
  } else {
    els.status.textContent = "";  // 최초 렌더링 시 XSS 방지를 위해 message는 내용 초기화

    const newIconEl = document.createElement("span");
    newIconEl.className = "status-icon";
    newIconEl.innerHTML = iconHtml; // 내부 하드코딩 SVG이므로 innerHTML 사용 안전

    const newTextEl = document.createElement("span");
    newTextEl.className = "status-text";
    newTextEl.textContent = message; // 동적 텍스트는 textContent로 안전하게 대입

    els.status.append(newIconEl, newTextEl);
  }

  els.status.className = `status ${view.kind}`.trim();
  els.status.classList.remove("hidden");

  // 성공, 에러, 정보 등의 완료 상태는 5초 동안 보여준 후 자연스럽게 사라지도록 설정
  if (view.autoHide) {
    statusTimeout = setTimeout(() => {
      els.status.classList.add("hidden");
    }, 5000);
  }
}

function showOnly(panel) {
  els.unsupportedPanel.classList.toggle("hidden", panel !== "unsupported");
  els.loginPanel.classList.toggle("hidden", panel !== "login");
  els.retryPanel.classList.toggle("hidden", panel !== "retry");
  els.saveForm.classList.toggle("hidden", panel !== "save");
  if (els.settingsPanel) {
    els.settingsPanel.classList.toggle("hidden", panel !== "settings");
  }
}

function setBusy(isBusy) {
  state.busy = isBusy;
  els.saveButton.disabled = isBusy;
  els.analyzeButton.disabled = isBusy;
  els.deleteButton.disabled = isBusy;
  els.retryButton.disabled = isBusy;
  document.querySelectorAll(".provider").forEach((button) => {
    button.disabled = isBusy;
  });
}

function isSavableUrl(url) {
  return /^https?:\/\//i.test(url ?? "");
}

function faviconUrl(url) {
  if (!url) return "";
  try {
    const pageUrl = new URL(url);
    return `https://www.google.com/s2/favicons?sz=32&domain_url=${encodeURIComponent(pageUrl.origin)}`;
  } catch {
    return "";
  }
}

function chooseDefaultFolder(folders) {
  return folders.find((folder) => folder.folderType === "UNORGANIZED") ?? folders[0] ?? null;
}

function normalizeFolderName(folderName) {
  return String(folderName ?? "").trim().toLocaleLowerCase();
}

function findFolderById(folderId) {
  if (folderId === null || folderId === undefined) return null;
  return state.folders.find((folder) => String(folder.memberFolderId) === String(folderId)) ?? null;
}

function findFolderByName(folderName) {
  const normalizedName = normalizeFolderName(folderName);
  if (!normalizedName) return null;
  return state.folders.find((folder) => normalizeFolderName(folder.folderName) === normalizedName) ?? null;
}

function getFallbackInitial(url, title) {
  try {
    const pageUrl = new URL(url);
    const hostname = pageUrl.hostname.replace("www.", "");
    return hostname[0].toUpperCase();
  } catch {
    return (title || "L")[0].toUpperCase();
  }
}

function renderTab() {
  const title = state.tab?.title || state.tab?.url || "";
  els.titleInput.value = title;
  els.urlText.textContent = state.tab?.url ?? "";
  
  // 상태 초기화
  els.favicon.classList.remove("hidden");
  els.faviconFallback.classList.add("hidden");
  
  els.favicon.onerror = () => {
    els.favicon.classList.add("hidden");
    els.faviconFallback.textContent = getFallbackInitial(state.tab?.url, title);
    els.faviconFallback.classList.remove("hidden");
  };
  els.favicon.src = faviconUrl(state.tab?.url);
}

// Member rendering removed as per UI requirements

function renderSelectedFolderText(folderName, { pending = false } = {}) {
  if (!els.selectedFolderText) return;
  els.selectedFolderText.textContent = "";

  const name = document.createElement("span");
  name.className = "selected-folder-name";
  name.textContent = folderName;
  els.selectedFolderText.append(name);

  if (pending) {
    const badge = document.createElement("span");
    badge.className = "new-folder-badge";
    badge.textContent = "NEW";
    badge.setAttribute("aria-label", t("aria_new_folder"));
    els.selectedFolderText.append(badge);
  }
}

function syncFolderOptionSelection(kind, value = null) {
  els.folderOptionsList?.querySelectorAll(".select-option").forEach((li) => {
    const isActive = kind === "pending"
      ? li.dataset.kind === "pending"
      : li.dataset.kind === "existing" && li.dataset.value === String(value);
    li.classList.toggle("selected", isActive);
    li.setAttribute("aria-selected", String(isActive));
    li.querySelector(".check-icon")?.classList.toggle("hidden", !isActive);
  });
}

function applyExistingFolderSelection(folder) {
  if (folder.folderType === "UNORGANIZED") {
    applyUnorganizedSelection(folder);
    return;
  }

  state.selectedFolderId = Number(folder.memberFolderId);
  state.selectedFolderName = folder.folderName;
  state.pendingFolderName = null;
  els.folderSelect.value = String(folder.memberFolderId);
  renderSelectedFolderText(folder.folderName);
  syncFolderOptionSelection("existing", folder.memberFolderId);
}

function applyPendingFolderSelection(folderName) {
  state.selectedFolderId = null;
  state.selectedFolderName = null;
  state.pendingFolderName = folderName.trim();
  els.folderSelect.value = "";
  renderSelectedFolderText(state.pendingFolderName, { pending: true });
  syncFolderOptionSelection("pending");
}

function applyUnorganizedSelection(folder = null) {
  state.selectedFolderId = null;
  state.selectedFolderName = null;
  state.pendingFolderName = null;
  els.folderSelect.value = folder ? String(folder.memberFolderId) : "";
  renderSelectedFolderText(folderDisplayName(folder));
  if (folder) {
    syncFolderOptionSelection("existing", folder.memberFolderId);
  } else {
    syncFolderOptionSelection("none");
  }
}

function selectExistingFolder(folder) {
  const isUnorganized = folder.folderType === "UNORGANIZED";
  state.selectedFolderId = isUnorganized ? null : Number(folder.memberFolderId);
  state.selectedFolderName = isUnorganized ? null : folder.folderName;
  state.pendingFolderName = null;
  renderFolders();
}

function selectPendingFolder(folderName) {
  const name = folderName?.trim();
  if (!name) return;
  state.selectedFolderId = null;
  state.selectedFolderName = null;
  state.pendingFolderName = name;
  renderFolders();
}

function bindFolderOptionActivation(option, callback) {
  option.addEventListener("click", (event) => {
    event.stopPropagation();
    callback();
  });
  option.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    event.stopPropagation();
    callback();
  });
}

function closeFolderDropdown() {
  els.folderOptionsListContainer?.classList.add("hidden");
  els.customFolderSelect?.classList.remove("active");
  els.folderSelectTrigger?.setAttribute("aria-expanded", "false");

  if (state.tempDetailsOpenedByDropdown && els.detailsPanel) {
    els.detailsPanel.classList.add("hidden");
    state.tempDetailsOpenedByDropdown = false;
  }
}

function renderFolders() {
  els.folderSelect.textContent = "";
  if (els.folderOptionsList) {
    els.folderOptionsList.textContent = "";
  }

  // 폴더 개수 텍스트 갱신
  if (els.folderCountText) {
    els.folderCountText.textContent = `ALL FOLDERS (${state.folders.length})`;
  }

  for (const folder of state.folders) {
    const option = document.createElement("option");
    option.value = String(folder.memberFolderId);
    option.textContent = folderDisplayName(folder);
    els.folderSelect.append(option);

    if (els.folderOptionsList) {
      const li = document.createElement("li");
      li.className = "select-option";
      li.dataset.kind = "existing";
      li.dataset.value = String(folder.memberFolderId);
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", "false");
      li.tabIndex = 0;

      // 폴더 아이콘과 이름 추가
      const folderIconContainer = document.createElement("div");
      folderIconContainer.style.display = "flex";
      folderIconContainer.style.alignItems = "center";
      folderIconContainer.innerHTML = `
        <svg class="dropdown-folder-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
        </svg>
      `;
      li.append(folderIconContainer.firstElementChild);

      const nameSpan = document.createElement("span");
      nameSpan.className = "option-name";
      nameSpan.textContent = folderDisplayName(folder);
      li.append(nameSpan);

      // 우측 체크 아이콘 추가 (기본 hidden)
      const checkIconContainer = document.createElement("div");
      checkIconContainer.style.display = "flex";
      checkIconContainer.style.alignItems = "center";
      checkIconContainer.innerHTML = `
        <svg class="check-icon hidden" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="20 6 9 17 4 12"></polyline>
        </svg>
      `;
      li.append(checkIconContainer.firstElementChild);

      li.addEventListener("click", (e) => {
        e.stopPropagation();
        selectExistingFolder(folder);
        if (els.folderOptionsListContainer) {
          els.folderOptionsListContainer.classList.add("hidden");
        }
        els.customFolderSelect.classList.remove("active");
        els.folderSelectTrigger?.setAttribute("aria-expanded", "false");

        // 드롭다운 선택으로 닫힐 때 임시 오픈했던 상세창 복구
        if (state.tempDetailsOpenedByDropdown && els.detailsPanel) {
          els.detailsPanel.classList.add("hidden");
          state.tempDetailsOpenedByDropdown = false;
        }
      });
      li.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        event.stopPropagation();
        selectExistingFolder(folder);
        closeFolderDropdown();
      });
      els.folderOptionsList.append(li);
    }
  }

  if (state.pendingFolderName && els.folderOptionsList) {
    const li = document.createElement("li");
    li.className = "select-option pending-folder-option";
    li.dataset.kind = "pending";
    li.setAttribute("role", "option");
    li.setAttribute("aria-selected", "true");
    li.setAttribute("aria-label", t("aria_new_folder_option", [state.pendingFolderName]));
    li.tabIndex = 0;
    li.innerHTML = `
      <svg class="dropdown-folder-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
      </svg>
    `;

    const nameSpan = document.createElement("span");
    nameSpan.className = "option-name";
    nameSpan.textContent = state.pendingFolderName;
    li.append(nameSpan);

    const badge = document.createElement("span");
    badge.className = "new-folder-badge";
    badge.textContent = "NEW";
    badge.setAttribute("aria-hidden", "true");
    li.append(badge);

    const checkIconContainer = document.createElement("span");
    checkIconContainer.innerHTML = `
      <svg class="check-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <polyline points="20 6 9 17 4 12"></polyline>
      </svg>
    `;
    li.append(checkIconContainer.firstElementChild);
    bindFolderOptionActivation(li, () => {
      selectPendingFolder(state.pendingFolderName);
      closeFolderDropdown();
    });
    els.folderOptionsList.prepend(li);
  }

  const defaultFolder = chooseDefaultFolder(state.folders);
  state.defaultFolderId = defaultFolder?.memberFolderId ?? null;
  if (state.pendingFolderName) {
    applyPendingFolderSelection(state.pendingFolderName);
    return;
  }

  const selectedFolder = findFolderById(state.selectedFolderId);
  if (selectedFolder) {
    applyExistingFolderSelection(selectedFolder);
  } else if (state.selectedFolderId && state.selectedFolderName) {
    // AI가 추천한 기존 폴더가 로컬 캐시에 아직 없어도 저장 대상 ID는 유지합니다.
    els.folderSelect.value = "";
    renderSelectedFolderText(state.selectedFolderName);
    syncFolderOptionSelection("none");
  } else if (defaultFolder) {
    applyExistingFolderSelection(defaultFolder);
  } else {
    applyUnorganizedSelection();
  }
}

/**
 * UI 상태(선택된 폴더, 임시 폴더명 등)를 분석하여
 * 서버에 전달할 folderTarget 페이로드 객체를 생성합니다.
 */
function buildFolderTarget() {
  // 1. 임시 생성 폴더명이 존재하는 경우: 신규 폴더 생성(CREATE_IF_ABSENT) 대상
  if (state.pendingFolderName) {
    return { type: "CREATE_IF_ABSENT", folderName: state.pendingFolderName };
  }

  const memberFolderId = Number(state.selectedFolderId);
  // 2. AI 추천 또는 사용자 선택으로 확정된 기존 폴더 ID는 로컬 캐시와 무관하게 그대로 사용
  if (Number.isFinite(memberFolderId) && memberFolderId > 0) {
    return { type: "EXISTING", memberFolderId };
  }

  // 3. 폴더가 지정되지 않은 경우: 시스템 미분류 폴더 대상
  return { type: "UNORGANIZED" };
}

function buildBookmarkPayload() {
  return {
    url: state.tab.url,
    displayTitle: els.titleInput.value.trim() || state.tab.title || state.tab.url,
    folderTarget: buildFolderTarget(),
    note: els.noteInput.value.trim() || null,
    tags: els.tagsInput.value.trim() || null
  };
}

function applySuggestedTags(suggestedTags) {
  const manualTags = [];
  const manualTagNames = new Set();

  for (const tagName of parseTagNames(els.tagsInput.value)) {
    if (!state.aiSuggestedTags.has(tagName) && !manualTagNames.has(tagName)) {
      manualTags.push(tagName);
      manualTagNames.add(tagName);
    }
  }

  const mergedTags = [...manualTags];
  const mergedTagNames = new Set(manualTagNames);
  const nextAiSuggestedTags = new Set();

  for (const suggestedTag of suggestedTags) {
    const tagName = String(suggestedTag?.tagName ?? "").trim();
    if (!tagName) continue;

    if (!mergedTagNames.has(tagName)) {
      mergedTags.push(tagName);
      mergedTagNames.add(tagName);
    }
    if (!manualTagNames.has(tagName)) {
      nextAiSuggestedTags.add(tagName);
    }
  }

  els.tagsInput.value = mergedTags.join(", ");
  state.aiSuggestedTags = nextAiSuggestedTags;
}

async function loadFolders() {
  state.folders = await getFolders();
  renderFolders();
}

// 화면의 폴더 선택을 서버가 확정한 폴더로 바꾸고 목록을 새로 받는다. 목록을 못 받으면 false
async function showResolvedFolder(memberFolderId, folderName) {
  const resolvedFolderId = Number(memberFolderId);
  state.pendingFolderName = null;
  state.selectedFolderId = Number.isFinite(resolvedFolderId) && resolvedFolderId > 0 ? resolvedFolderId : null;
  state.selectedFolderName = folderName;
  renderFolders();

  try {
    state.folders = await getFolders();
    const resolvedFolder = findFolderById(resolvedFolderId) ?? findFolderByName(folderName);
    if (resolvedFolder) {
      state.selectedFolderId = Number(resolvedFolder.memberFolderId);
      state.selectedFolderName = resolvedFolder.folderName;
    }
    renderFolders();
    return true;
  } catch {
    return false;
  }
}

// 저장된 링크를 옮길 폴더의 ID. 새 폴더를 골랐으면 먼저 만든다
async function resolveTargetFolder() {
  const target = buildFolderTarget();
  if (target.type === "EXISTING") {
    return { memberFolderId: target.memberFolderId, refreshed: true };
  }

  if (target.type === "UNORGANIZED") {
    const findUnorganized = () => state.folders.find((folder) => folder.folderType === "UNORGANIZED");
    if (!findUnorganized()) {
      state.folders = await getFolders();
    }
    return { memberFolderId: Number(findUnorganized()?.memberFolderId ?? state.savedLink.values.memberFolderId), refreshed: true };
  }

  let memberFolderId = findFolderByName(target.folderName)?.memberFolderId;
  if (!memberFolderId) {
    try {
      memberFolderId = await createFolder(target.folderName);
    } catch (error) {
      // 그사이 다른 화면에서 같은 이름의 폴더를 만들었으면 그 폴더를 쓴다
      if (error?.code !== "F002") throw error;
      state.folders = await getFolders();
      memberFolderId = findFolderByName(target.folderName)?.memberFolderId;
      if (!memberFolderId) throw error;
    }
  }
  const refreshed = await showResolvedFolder(memberFolderId, target.folderName);
  return { memberFolderId: Number(memberFolderId), refreshed };
}

function currentFormValues(memberFolderId) {
  return {
    displayTitle: els.titleInput.value.trim(),
    note: els.noteInput.value.trim(),
    tags: els.tagsInput.value.trim(),
    memberFolderId
  };
}

// 다른 화면에서 지운 링크면 잊는다. 저장을 다시 누르면 새로 저장된다
function forgetIfDeleted(error) {
  if (error?.code === "B002") state.savedLink = null;
  throw error;
}

const getSavedLink = () => getBookmark(state.savedLink.bookmarkId).catch(forgetIfDeleted);

// 이미 저장돼 있던 링크의 값을 받아, 사용자가 아직 고치지 않은 칸에 채운다.
// 사용자가 쓴 내용이 저장된 값과 다르면 true (저장을 한 번 더 눌러야 반영된다)
async function loadSavedLink() {
  const values = toFormValues(await getSavedLink());
  if (els.titleInput.value.trim() === (state.tab.title || state.tab.url || "").trim()) {
    els.titleInput.value = values.displayTitle;
  }
  if (!els.noteInput.value.trim()) els.noteInput.value = values.note;
  if (!els.tagsInput.value.trim()) els.tagsInput.value = values.tags;
  state.savedLink.values = values;
  return Object.keys(changedFields(values, currentFormValues(values.memberFolderId))).length > 0;
}

function showSaved(statusKey, foldersRefreshed = true) {
  const message = t(statusKey);
  setStatusMessage("success", foldersRefreshed ? message : `${message} ${t("status_suffix_folder_refresh")}`);
}

async function createLink() {
  const payload = buildBookmarkPayload();
  const pendingFolderName = state.pendingFolderName;
  const result = await createBookmark(payload);
  state.savedLink = {
    memberId: state.member?.memberId,
    bookmarkId: result.bookmarkId,
    isNew: result.created,
    values: result.created ? toFormValues({
      ...payload,
      tags: parseTagNames(payload.tags),
      memberFolderId: result.resolvedFolderId
    }) : null
  };
  const foldersRefreshed = pendingFolderName
    ? await showResolvedFolder(result.resolvedFolderId, pendingFolderName)
    : true;

  if (result.created) {
    showSaved("status_saved", foldersRefreshed);
    return;
  }
  // 저장된 값을 못 받아도 이미 저장된 사실은 안내한다. 다음에 저장을 누를 때 다시 받는다
  const hasUnsavedInput = await loadSavedLink().catch(() => false);
  showSaved(hasUnsavedInput ? "status_already_saved_press_again" : "status_already_saved", foldersRefreshed);
}

async function updateSavedLink() {
  const { bookmarkId, isNew, values } = state.savedLink;
  if (!values) {
    const hasUnsavedInput = await loadSavedLink();
    showSaved(hasUnsavedInput ? "status_already_saved_press_again" : "status_already_saved");
    return;
  }

  const { memberFolderId, refreshed } = await resolveTargetFolder();
  const form = currentFormValues(memberFolderId);
  const changes = changedFields(values, form);
  if (Object.keys(changes).length === 0) {
    await getSavedLink(); // 그사이 지워졌는데 저장됐다고 알리지 않는다
    showSaved(isNew ? "status_saved" : "status_already_saved", refreshed);
    return;
  }

  try {
    await updateBookmark(bookmarkId, changes);
  } catch (error) {
    if (error?.code === "B001") throw localizedError("error_folder_has_link");
    forgetIfDeleted(error);
  }
  state.savedLink.values = { ...form, displayTitle: form.displayTitle || values.displayTitle };
  showSaved("status_saved", refreshed);
}

async function saveBookmark({ silent = false } = {}) {
  if (state.busy || !state.tab?.url) {
    return false;
  }

  cancelDeleteConfirm();
  setBusy(true);
  setStatus("loading", silent ? "status_saving_auto" : "status_saving");
  try {
    await (state.savedLink ? updateSavedLink() : createLink());
    return true;
  } catch (error) {
    setStatusMessage("error", describeError(error));
    return false;
  } finally {
    setBusy(false);
  }
}

async function maybeAutoSave() {
  if (
    state.settings?.saveMode !== "silent"
    || state.autoSaveAttempted
    || state.busy
    || !state.member
    || !state.tab?.url
  ) {
    return false;
  }

  state.autoSaveAttempted = true;
  const saved = await saveBookmark({ silent: true });
  return saved;
}

async function analyzeCurrentLink() {
  if (state.busy) {
    return;
  }

  cancelDeleteConfirm();
  setBusy(true);
  setStatus("loading", "status_analyzing");
  
  // 버튼 상태를 분석 중으로 시각화하기 위한 클래스 및 텍스트 추가
  els.analyzeButton.classList.add("analyzing");
  const aiText = els.analyzeButton.querySelector(".ai-text");
  if (aiText) aiText.textContent = t("button_analyzing");
  
  try {
    const result = await analyzeLink(state.tab.url);
    if (result?.title) {
      els.titleInput.value = result.title;
    }
    if (result?.description && !els.noteInput.value.trim()) {
      els.noteInput.value = result.description;
    }
    if (Array.isArray(result?.suggestedTags)) {
      applySuggestedTags(result.suggestedTags);
    }
    // 추천 폴더가 없으면 지금 고른 폴더를 그대로 둔다
    const suggestedFolder = result?.suggestedFolder;

    if (suggestedFolder?.isExisting) {
      const memberFolderId = Number(suggestedFolder.memberFolderId);
      if (Number.isFinite(memberFolderId) && memberFolderId > 0) {
        const cachedFolder = findFolderById(memberFolderId);
        state.pendingFolderName = null;
        state.selectedFolderId = memberFolderId;
        state.selectedFolderName = suggestedFolder.folderName?.trim()
          || cachedFolder?.folderName
          || t("folder_suggested_fallback");
      }
    } else if (suggestedFolder?.folderName?.trim()) {
      const existingFolder = findFolderByName(suggestedFolder.folderName);
      state.pendingFolderName = null;
      state.selectedFolderId = null;
      state.selectedFolderName = null;
      if (existingFolder) {
        state.selectedFolderId = Number(existingFolder.memberFolderId);
        state.selectedFolderName = existingFolder.folderName;
      } else {
        state.pendingFolderName = suggestedFolder.folderName.trim();
      }
    }
    renderFolders();
    setStatus("success", "status_analysis_applied");
  } catch (error) {
    const message = describeError(error);
    setStatusMessage(
      "error",
      state.pendingFolderName ? `${message} ${t("status_suffix_keep_folder")}` : message
    );
  } finally {
    // 버튼 상태 원래대로 복구
    els.analyzeButton.classList.remove("analyzing");
    if (aiText) aiText.textContent = t("button_analyze");
    setBusy(false);
  }
}

function setDeleteConfirming(isConfirming) {
  state.deleteConfirming = isConfirming;
  els.deleteButton.classList.toggle("danger", isConfirming);
  els.deleteButton.textContent = t(isConfirming ? "button_delete_confirm" : "button_delete");
}

function cancelDeleteConfirm() {
  if (state.deleteConfirming) setDeleteConfirming(false);
}

async function deleteCurrentBookmark(event) {
  if (!state.savedLink) {
    window.close();
    return;
  }

  // 두 번 빠르게 누른 것은 확인으로 보지 않는다
  if (state.busy || event.detail > 1) {
    return;
  }

  // 이번에 새로 저장한 링크가 아니면 예전에 저장한 것이므로 한 번 더 확인한다
  if (!state.savedLink.isNew && !state.deleteConfirming) {
    setDeleteConfirming(true);
    setStatus("info", "status_delete_confirm");
    return;
  }

  cancelDeleteConfirm();
  setBusy(true);
  setStatus("loading", "status_deleting");
  try {
    await deleteBookmark(state.savedLink.bookmarkId);
    state.savedLink = null;
    setStatus("success", "status_deleted");
    setTimeout(() => window.close(), 800);
  } catch (error) {
    setStatusMessage("error", describeError(error));
  } finally {
    setBusy(false);
  }
}

async function handleProviderClick(event) {
  const provider = event.target.closest("[data-provider]")?.dataset.provider;
  if (!provider) {
    return;
  }

  setBusy(true);
  setStatus("loading", "status_logging_in");
  try {
    await requestLogin(provider);
    state.member = await getMember();
    // 다른 계정으로 로그인했으면 앞 계정이 저장한 링크와 고른 폴더를 이어 쓰지 않는다
    if (state.savedLink && state.savedLink.memberId !== state.member.memberId) forgetAccountState();
    await setStoredMember(state.member);
    await loadFolders();
    showOnly("save");
    setStatus("success", "status_logged_in");
    setBusy(false);
    await maybeAutoSave();
  } catch (error) {
    if (!isLoginRejected(error) && await getTokens()) {
      // 로그인은 됐지만 회원이나 폴더 정보를 받지 못했다
      showOnly("retry");
    } else {
      await clearTokens();
    }
    setStatusMessage("error", describeError(error, "error_login_failed"));
  } finally {
    setBusy(false);
  }
}

// 저장한 링크와 그 내용, 고른 폴더는 계정에 속하므로 계정이 바뀌면 비운다
function forgetAccountState() {
  cancelDeleteConfirm();
  if (state.savedLink) {
    // 입력 칸에 앞 계정이 저장한 내용이 들어 있다
    renderTab();
    els.noteInput.value = "";
    els.tagsInput.value = "";
    state.aiSuggestedTags = new Set();
  }
  state.savedLink = null;
  state.pendingFolderName = null;
  state.selectedFolderId = null;
  state.selectedFolderName = null;
}

async function showLoginRequired() {
  showOnly("login");
  const loginError = await takeLoginError();
  if (loginError) setStatusMessage("error", describeError(loginError, "error_login_failed"));
  else setStatus("info", "status_login_required");
}

async function ensureSession() {
  if (!await getTokens()) {
    await showLoginRequired();
    return false;
  }

  try {
    state.member = await getMember();
    await setStoredMember(state.member);
    await loadFolders();
    showOnly("save");
    setStatus("hidden");
    return true;
  } catch (error) {
    if (isLoginRejected(error)) {
      await clearTokens();
      await showLoginRequired();
    } else {
      // 서버 오류나 연결 실패다. 로그인을 유지하고 다시 시도할 수 있게 한다
      showOnly("retry");
      setStatus("hidden");
    }
    return false;
  }
}

async function retrySession() {
  if (state.busy) {
    return;
  }

  setBusy(true);
  setStatus("loading", "status_connecting");
  try {
    if (!await ensureSession()) return;
  } finally {
    setBusy(false);
  }
  await maybeAutoSave();
}

function fillSettingsFields() {
  if (els.settingsApiBaseUrl) els.settingsApiBaseUrl.value = state.settings?.apiBaseUrl || "";
  if (els.settingsSaveMode) els.settingsSaveMode.value = state.settings?.saveMode || "silent";
  if (els.settingsDefaultProvider) els.settingsDefaultProvider.value = state.settings?.defaultProvider || "google";
  if (els.settingsTheme) els.settingsTheme.value = state.settings?.theme || "system";
  
  const oauthUrl = getRedirectURL("callback");
  if (els.settingsRedirectUrl) els.settingsRedirectUrl.value = oauthUrl;

  if (els.settingsApiServerGroup) {
    if (!IS_DEV) {
      els.settingsApiServerGroup.style.display = "none";
      if (els.settingsApiBaseUrl) els.settingsApiBaseUrl.removeAttribute("required");
    } else {
      els.settingsApiServerGroup.style.display = "flex";
      if (els.settingsApiBaseUrl) els.settingsApiBaseUrl.setAttribute("required", "");
    }
  }
  if (els.settingsOauthRedirectGroup) {
    if (!IS_DEV) {
      els.settingsOauthRedirectGroup.style.display = "none";
    } else {
      els.settingsOauthRedirectGroup.style.display = "flex";
    }
  }

  // Update account info
  if (state.member?.email) {
    if (els.settingsUserEmail) els.settingsUserEmail.value = state.member.email;
    els.settingsAccountLabel?.classList.remove("hidden");
  } else {
    els.settingsAccountLabel?.classList.add("hidden");
  }
}

function bindEvents() {
  els.optionsButton.addEventListener("click", () => {
    // Find active panel
    if (!els.unsupportedPanel.classList.contains("hidden")) {
      state.activePanelBeforeSettings = "unsupported";
    } else if (!els.loginPanel.classList.contains("hidden")) {
      state.activePanelBeforeSettings = "login";
    } else if (!els.retryPanel.classList.contains("hidden")) {
      state.activePanelBeforeSettings = "retry";
    } else {
      state.activePanelBeforeSettings = "save";
    }

    showOnly("settings");
    fillSettingsFields();
    
    els.headerTitle.textContent = t("settings_title");
    els.optionsButton.classList.add("hidden");
    els.backButton.classList.remove("hidden");
    document.body.style.width = "450px";
  });

  els.backButton.addEventListener("click", () => {
    showOnly(state.activePanelBeforeSettings || "save");

    els.headerTitle.textContent = "Relink";
    els.optionsButton.classList.remove("hidden");
    els.backButton.classList.add("hidden");
    document.body.style.width = "360px";
  });

  els.settingsForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    setBusy(true);
    setStatus("loading", "status_settings_saving");
    try {
      const newSettings = {
        apiBaseUrl: els.settingsApiBaseUrl.value.trim(),
        saveMode: els.settingsSaveMode.value,
        defaultProvider: els.settingsDefaultProvider.value,
        theme: els.settingsTheme.value
      };
      await setSettings(newSettings);
      state.settings = newSettings;
      
      applyTheme(newSettings.theme);
      setStatus("success", "status_settings_saved");
      
      setTimeout(() => {
        els.backButton.click();
      }, 800);
    } catch (error) {
      setStatusMessage("error", describeError(error, "error_settings_save_failed"));
    } finally {
      setBusy(false);
    }
  });

  els.settingsTheme.addEventListener("change", () => {
    applyTheme(els.settingsTheme.value);
  });

  els.settingsLogoutButton.addEventListener("click", async () => {
    setBusy(true);
    setStatus("loading", "status_logging_out");
    try {
      await logout();
      await clearTokens();
      state.member = null;
      state.folders = [];
      forgetAccountState();
      
      await ensureSession();
      state.activePanelBeforeSettings = "login";
      
      els.settingsAccountLabel?.classList.add("hidden");
      if (els.settingsUserEmail) els.settingsUserEmail.value = "";
      
      setStatus("success", "status_logged_out");
      
      setTimeout(() => {
        els.backButton.click();
      }, 800);
    } catch (error) {
      setStatusMessage("error", describeError(error, "error_logout_failed"));
    } finally {
      setBusy(false);
    }
  });

  els.closeButton.addEventListener("click", () => {
    window.close();
  });
  els.loginPanel.addEventListener("click", handleProviderClick);
  els.retryButton.addEventListener("click", retrySession);
  // 로그인 중에 팝업을 닫았다가 다시 연 경우, 백그라운드에서 로그인이 끝나면 이어서 진행한다
  browserApi.storage.onChanged.addListener((changes) => {
    if (changes.tokens?.newValue && !els.loginPanel.classList.contains("hidden")) retrySession();
  });
  els.saveForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    await saveBookmark();
  });
  els.detailsButton.addEventListener("click", () => {
    els.detailsPanel.classList.toggle("hidden");
    // 사용자가 직접 상세를 누르면 자동 닫힘 방지를 위해 임시 오픈 상태 해제
    state.tempDetailsOpenedByDropdown = false;
  });
  els.analyzeButton.addEventListener("click", analyzeCurrentLink);
  els.deleteButton.addEventListener("click", deleteCurrentBookmark);

  // 커스텀 폴더 선택 드롭다운 토글 및 닫기 바인딩
  if (els.folderSelectTrigger && els.folderOptionsListContainer && els.customFolderSelect) {
    els.folderSelectTrigger.addEventListener("click", (e) => {
      e.stopPropagation();
      const isHidden = els.folderOptionsListContainer.classList.contains("hidden");
      els.folderOptionsListContainer.classList.toggle("hidden", !isHidden);
      els.customFolderSelect.classList.toggle("active", isHidden);
      els.folderSelectTrigger.setAttribute("aria-expanded", String(isHidden));

      // 드롭다운이 열릴 때 상세가 닫혀있다면 강제로 열어 팝업창 크기 늘림
      if (isHidden) {
        if (els.detailsPanel && els.detailsPanel.classList.contains("hidden")) {
          els.detailsPanel.classList.remove("hidden");
          state.tempDetailsOpenedByDropdown = true;
        }
      } else {
        // 드롭다운이 수동으로 다시 닫힐 때 임시 열기 상태였으면 상세 닫기
        if (state.tempDetailsOpenedByDropdown && els.detailsPanel) {
          els.detailsPanel.classList.add("hidden");
          state.tempDetailsOpenedByDropdown = false;
        }
      }
    });

    document.addEventListener("click", () => {
      closeFolderDropdown();

      // 바깥을 눌러서 드롭다운이 닫힐 때 임시 열기 상태였으면 상세 닫기
      if (state.tempDetailsOpenedByDropdown && els.detailsPanel) {
        els.detailsPanel.classList.add("hidden");
        state.tempDetailsOpenedByDropdown = false;
      }
    });
  }
}

let mediaQueryListener = null;

function applyTheme(theme) {
  const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
  
  if (mediaQueryListener) {
    mediaQuery.removeEventListener("change", mediaQueryListener);
    mediaQueryListener = null;
  }

  const isDark = theme === "dark" || (theme === "system" && mediaQuery.matches);
  if (isDark) {
    document.documentElement.classList.add("dark");
  } else {
    document.documentElement.classList.remove("dark");
  }

  if (theme === "system") {
    mediaQueryListener = (e) => {
      if (e.matches) {
        document.documentElement.classList.add("dark");
      } else {
        document.documentElement.classList.remove("dark");
      }
    };
    mediaQuery.addEventListener("change", mediaQueryListener);
  }
}

async function init() {
  collectElements();
  bindEvents();
  setStatus("hidden");
  state.settings = await getSettings();
  applyTheme(state.settings?.theme || "system");

  const tabs = await queryActiveTab();
  state.tab = tabs?.[0] ?? null;
  if (!state.tab || !isSavableUrl(state.tab.url)) {
    showOnly("unsupported");
    els.unsupportedReason.textContent = t("unsupported_reason");
    setStatus("error", "status_unsupported");
    return;
  }

  renderTab();
  if (await ensureSession()) {
    await maybeAutoSave();
  }
}

// 첫 그리기 전에 화면 문구를 브라우저 UI 언어로 채운다(HTML 기본 문구 없음)
applyI18n(document);

init().catch((error) => {
  collectElements();
  showOnly("login");
  setStatusMessage("error", describeError(error, "error_init_failed"));
});
