const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

type Turnstile = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let script: Promise<void> | null = null;

const loadScript = (): Promise<void> => {
  if (!script) {
    script = new Promise<void>((resolve, reject) => {
      const element = document.createElement("script");
      element.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      element.async = true;
      element.onload = () => resolve();
      element.onerror = () => {
        script = null;
        reject(new Error("Couldn't load the verification check."));
      };
      document.head.appendChild(element);
    });
  }
  return script;
};

// Undefined when Turnstile is not configured. The widget only shows if it needs a click.
export const getCaptchaToken = async (): Promise<string | undefined> => {
  if (!SITE_KEY) return undefined;
  await loadScript();

  return new Promise<string>((resolve, reject) => {
    const turnstile = window.turnstile;
    if (!turnstile) {
      reject(new Error("Verification is unavailable."));
      return;
    }

    const host = document.createElement("div");
    host.style.cssText =
      "position:fixed;bottom:16px;left:50%;transform:translateX(-50%);z-index:100";
    document.body.appendChild(host);

    let widgetId = "";
    const done = (): void => {
      if (widgetId) turnstile.remove(widgetId);
      host.remove();
    };

    widgetId = turnstile.render(host, {
      sitekey: SITE_KEY,
      appearance: "interaction-only",
      callback: (token: string) => {
        done();
        resolve(token);
      },
      "error-callback": () => {
        done();
        reject(new Error("Verification failed. Reload and try again."));
      },
    });
  });
};