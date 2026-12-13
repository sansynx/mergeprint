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
            "Verification couldn't load. Check your connection or content blocker.",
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
    mount.hidden = false;
    let widget;
    const stop = () => {
      signal.removeEventListener("abort", abort);
      if (widget !== undefined) window.turnstile.remove(widget);
      mount.hidden = true;
    };
    const abort = () => {
      stop();
      reject(signal.reason);
    };
    const fail = () => {
      stop();
      reject(
        new Error(
          "The Cloudflare check didn’t finish. Submit @" + login + " again.",
        ),
      );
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
