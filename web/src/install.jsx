import { useEffect, useState } from "react";

// Helps people put Expenzaar on their home screen.
//  - Chrome and Edge on Android and desktop offer a real "Install" button (beforeinstallprompt).
//  - iPhone and iPad have no such button, so we show the two taps that do it in Safari.
// The card stays hidden once the app is installed, and when the person taps "Not now".

const DISMISS_KEY = "install-card-dismissed";

function alreadyInstalled() {
  return (
    window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true
  );
}

function isIos() {
  const ua = window.navigator.userAgent;
  const iPadOnDesktopMode = window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1;
  return /iPhone|iPad|iPod/.test(ua) || iPadOnDesktopMode;
}

function wasDismissed() {
  try {
    return localStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

export default function InstallCard() {
  const [prompt, setPrompt] = useState(null); // the browser's install offer, once it has one
  const [hidden, setHidden] = useState(() => alreadyInstalled() || wasDismissed());

  useEffect(() => {
    function onOffer(event) {
      event.preventDefault(); // keep it, so our own button can open it
      setPrompt(event);
    }
    function onInstalled() {
      setPrompt(null);
      setHidden(true);
    }
    window.addEventListener("beforeinstallprompt", onOffer);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onOffer);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  function dismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Storage can be blocked. The card then comes back next visit, which is fine.
    }
    setHidden(true);
  }

  async function install() {
    prompt.prompt();
    const choice = await prompt.userChoice;
    setPrompt(null);
    if (choice.outcome === "accepted") setHidden(true);
  }

  if (hidden) return null;
  const ios = isIos();
  if (!prompt && !ios) return null; // nothing useful to offer on this browser

  return (
    <section className="card install-card" aria-label="Install Expenzaar">
      <div className="install-text">
        <p className="install-title">Add Expenzaar to your home screen</p>
        <p className="install-note">
          {ios
            ? "In Safari, tap the Share button, then “Add to Home Screen”. It opens full screen, like an app."
            : "It opens full screen like an app, and starts faster."}
        </p>
      </div>
      <div className="install-actions">
        {!ios && (
          <button className="btn btn-primary" type="button" onClick={install}>
            Install
          </button>
        )}
        <button className="link-btn" type="button" onClick={dismiss}>
          Not now
        </button>
      </div>
    </section>
  );
}