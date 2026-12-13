let scriptReady;
function loadWidget() {
  if (window.turnstile) return Promise.resolve();
  if (!scriptReady)
    scriptReady = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src =
        "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.onload = resolve;
      script.onerror = () => {
        scriptReady = null;
        script.remove();
        reject(
          new Error(
            "Cloudflare couldn’t load — check your connection and try again",
          ),
        );
      };
      document.head.append(script);
    });
  return scriptReady;
}
export async function verify(login, sitekey, signal) {
  const mount = document.getElementById("verify");
  await loadWidget();
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const dialog = document.getElementById("challenge");
    document.getElementById("verify-copy").textContent =
      "Let’s get @" + login + " on the board";
    mount.hidden = false;
    dialog.showModal();
    document.getElementById("challengeTitle").focus();
    let widget;
    const stop = () => {
      signal.removeEventListener("abort", abort);
      if (widget !== undefined) window.turnstile.remove(widget);
      mount.hidden = true;
      dialog.removeEventListener("close", cancel);
      dialog.close();
    };
    const cancel = () => {
      stop();
      reject(new Error("Lookup paused — come back anytime"));
    };
    dialog.addEventListener("close", cancel);
    const abort = () => {
      stop();
      reject(signal.reason);
    };
    const fail = () => {
      stop();
      reject(new Error("That check didn’t land — try @" + login + " again"));
    };
    signal.addEventListener("abort", abort, { once: true });
    try {
      widget = window.turnstile.render(mount, {
        sitekey,
        action: "report",
        cData: login,
        theme: "light",
        size: mount.clientWidth < 300 ? "compact" : "normal",
        callback: (token) => {
          stop();
          resolve(token);
        },
        "error-callback": fail,
        "expired-callback": fail,
        "timeout-callback": fail,
      });
    } catch {
      fail();
    }
  });
}
