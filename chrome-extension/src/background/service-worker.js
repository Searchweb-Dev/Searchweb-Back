import { LOGIN_PORT, loginWithProvider } from "../shared/auth.js";
import { openPopup } from "../shared/browserApi.js";
import { setLoginError } from "../shared/storage.js";

const POPUP_CLOSE_WAIT_MS = 300;

chrome.runtime.onInstalled.addListener(() => {
  chrome.action.setBadgeBackgroundColor({ color: "#2563eb" });
});

// 로그인 창이 닫히면 팝업도 닫힐 수 있다. 팝업에서 로그인을 처리하면 그때 끊기므로 여기서 끝까지 처리한다
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== LOGIN_PORT) return;

  let popupOpen = true;
  port.onDisconnect.addListener(() => { popupOpen = false; });
  port.onMessage.addListener(async ({ provider }) => {
    let error = null;
    try {
      await loginWithProvider(provider);
    } catch (caught) {
      error = { message: caught.message, messageKey: caught.messageKey, code: caught.code };
    }

    // 로그인 창이 닫힌 직후 팝업이 닫힐 수 있어, 잠시 기다린 뒤 팝업이 남아 있는지 본다
    await new Promise((resolve) => setTimeout(resolve, POPUP_CLOSE_WAIT_MS));
    if (popupOpen) {
      port.postMessage({ error });
      return;
    }
    // 사용자가 로그인 창을 직접 닫았으면 팝업을 다시 띄우지 않는다
    if (error?.messageKey === "error_login_cancelled") return;
    if (error) await setLoginError(error);
    await openPopup();
  });
});
