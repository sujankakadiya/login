/* Shared UI utilities: theme switching, toasts, CSRF-safe API calls, validation helpers */

const ViperUI = (() => {
  const THEME_KEY = "viperauth_theme";

  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    const theme = saved === "light" || saved === "dark" ? saved : "dark";
    applyTheme(theme);

    document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
        applyTheme(next);
        localStorage.setItem(THEME_KEY, next);
      });
    });
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    document.querySelectorAll("[data-theme-label]").forEach((el) => {
      el.textContent = theme === "light" ? "Dark Mode" : "Light Mode";
    });
    document.querySelectorAll("[data-theme-icon]").forEach((el) => {
      el.textContent = theme === "light" ? "🌙" : "☀️";
    });
  }

  function showToast(message, type = "info", duration = 4200) {
    let container = document.getElementById("toast-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "toast-container";
      container.className = "toast-container";
      document.body.appendChild(container);
    }

    const icons = {
      success: "✓",
      error: "!",
      info: "✦",
    };

    const toast = document.createElement("div");
    toast.className = `toast toast--${type}`;
    toast.setAttribute("role", "status");

    const badge = document.createElement("span");
    badge.style.fontWeight = "800";
    badge.textContent = icons[type] || icons.info;

    const text = document.createElement("span");
    text.textContent = message;

    toast.appendChild(badge);
    toast.appendChild(text);
    container.appendChild(toast);

    setTimeout(() => {
      toast.classList.add("is-hiding");
      setTimeout(() => toast.remove(), 240);
    }, duration);
  }

  function getCookie(name) {
    const prefix = `${name}=`;
    const parts = document.cookie.split(";");
    for (const part of parts) {
      const trimmed = part.trim();
      if (trimmed.startsWith(prefix)) {
        return decodeURIComponent(trimmed.slice(prefix.length));
      }
    }
    return "";
  }

  async function ensureCsrfToken() {
    let token = getCookie("csrf_token");
    if (!token) {
      const res = await fetch("/api/auth/csrf", {
        method: "GET",
        credentials: "same-origin",
      });
      if (res.ok) {
        const data = await res.json();
        token = data.csrf_token || getCookie("csrf_token");
      }
    }
    return token;
  }

  async function apiRequest(url, options = {}) {
    const method = (options.method || "GET").toUpperCase();
    const headers = {
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    };

    if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
      const csrfToken = await ensureCsrfToken();
      if (csrfToken) {
        headers["X-CSRF-Token"] = csrfToken;
      }
    }

    const response = await fetch(url, {
      ...options,
      method,
      headers,
      credentials: "same-origin",
    });

    let data = null;
    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      data = await response.json();
    }

    return { ok: response.ok, status: response.status, data };
  }

  function extractError(data, fallback = "Something went wrong. Please try again.") {
    if (!data) return { message: fallback, fieldErrors: {} };

    const fieldErrors = {};
    if (Array.isArray(data.detail)) {
      const messages = [];
      for (const err of data.detail) {
        const loc = Array.isArray(err.loc) ? err.loc[err.loc.length - 1] : null;
        const msg = (err.msg || "").replace(/^Value error,\s*/i, "");
        if (loc && loc !== "__root__" && loc !== "body") {
          fieldErrors[loc] = msg;
        }
        messages.push(msg);
      }
      return {
        message: messages[0] || fallback,
        fieldErrors,
      };
    }

    if (typeof data.detail === "object" && data.detail !== null) {
      if (data.detail.field && data.detail.message) {
        fieldErrors[data.detail.field] = data.detail.message;
      }
      return {
        message: data.detail.message || fallback,
        fieldErrors,
      };
    }

    if (typeof data.detail === "string") {
      return { message: data.detail, fieldErrors };
    }

    return { message: data.message || fallback, fieldErrors };
  }

  function setButtonLoading(button, isLoading, loadingText = "Please wait...") {
    if (!button) return;
    const label = button.querySelector("[data-btn-text]");
    if (isLoading) {
      button.dataset.originalText = label ? label.textContent : button.textContent;
      button.classList.add("is-loading");
      button.disabled = true;
      if (label) label.textContent = loadingText;
    } else {
      button.classList.remove("is-loading");
      button.disabled = false;
      if (label && button.dataset.originalText) {
        label.textContent = button.dataset.originalText;
      }
    }
  }

  function bindPasswordToggles() {
    document.querySelectorAll("[data-toggle-password]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetId = btn.getAttribute("data-toggle-password");
        const input = document.getElementById(targetId);
        if (!input) return;
        const show = input.type === "password";
        input.type = show ? "text" : "password";
        btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
        btn.setAttribute("title", show ? "Hide password" : "Show password");
        btn.innerHTML = show
          ? `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`
          : `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
      });
    });
  }

  function evaluatePasswordStrength(password) {
    let score = 0;
    const checks = {
      length: password.length >= 8,
      upper: /[A-Z]/.test(password),
      lower: /[a-z]/.test(password),
      number: /\d/.test(password),
      special: /[!@#$%^&*(),.?":{}|<>\[\]\\\/`~_+=-]/.test(password),
    };
    const passed = Object.values(checks).filter(Boolean).length;
    if (passed >= 2 && password.length >= 6) score = 1;
    if (passed >= 3 && password.length >= 8) score = 2;
    if (passed >= 4 && password.length >= 8) score = 3;
    if (passed === 5 && password.length >= 8) score = 4;

    const labels = ["Too weak", "Weak", "Fair", "Good", "Strong"];
    return { score, label: password ? labels[score] : "Enter password", checks };
  }

  function bindSmoothLinks() {
    const shell = document.querySelector(".page-shell");
    document.querySelectorAll("a[data-smooth-nav]").forEach((link) => {
      link.addEventListener("click", (e) => {
        const href = link.getAttribute("href");
        if (!href || href.startsWith("#")) return;
        e.preventDefault();
        if (shell) {
          shell.classList.add("is-leaving");
          setTimeout(() => {
            window.location.href = href;
          }, 200);
        } else {
          window.location.href = href;
        }
      });
    });
  }

  function setFieldError(inputEl, errorEl, message) {
    if (inputEl) {
      inputEl.classList.toggle("is-invalid", Boolean(message));
      inputEl.classList.toggle("is-valid", !message && Boolean(inputEl.value.trim()));
    }
    if (errorEl) {
      errorEl.textContent = message || "";
      errorEl.classList.toggle("is-visible", Boolean(message));
    }
  }

  function navigateWithTransition(url) {
    const shell = document.querySelector(".page-shell");
    if (shell) {
      shell.classList.add("is-leaving");
      setTimeout(() => {
        window.location.href = url;
      }, 220);
    } else {
      window.location.href = url;
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    initTheme();
    bindPasswordToggles();
    bindSmoothLinks();
    ensureCsrfToken().catch(() => {});
  });

  return {
    showToast,
    apiRequest,
    extractError,
    setButtonLoading,
    evaluatePasswordStrength,
    setFieldError,
    navigateWithTransition,
  };
})();
