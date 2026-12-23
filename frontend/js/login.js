/* Login form handling, rate-limit feedback, and authenticated dashboard redirect */

document.addEventListener("DOMContentLoaded", async () => {
  const form = document.getElementById("login-form");
  const identifierInput = document.getElementById("identifier");
  const passwordInput = document.getElementById("password");
  const rememberInput = document.getElementById("remember_me");
  const submitBtn = document.getElementById("login-submit");
  const alertBox = document.getElementById("login-alert");

  const params = new URLSearchParams(window.location.search);
  if (params.get("unauthorized") === "1") {
    ViperUI.showToast("Please sign in to access your dashboard.", "info");
  } else if (params.get("logged_out") === "1") {
    ViperUI.showToast("You have been logged out securely.", "success");
  } else if (params.get("reset") === "1") {
    ViperUI.showToast("Password reset successful! Sign in with your new password.", "success");
  } else if (params.get("registered") === "1") {
    ViperUI.showToast("Identity verified! Sign in with your new credentials.", "success");
  }

  // Redirect already authenticated users unless they just logged out or registered
  if (!params.get("logged_out") && !params.get("unauthorized") && !params.get("registered")) {
    const me = await ViperUI.apiRequest("/api/auth/me");
    if (me.ok) {
      window.location.href = "/dashboard.html";
      return;
    }
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    alertBox.classList.remove("is-visible");
    alertBox.textContent = "";

    const identifier = identifierInput.value.trim();
    const password = passwordInput.value;

    let valid = true;
    if (!identifier) {
      ViperUI.setFieldError(
        identifierInput,
        document.getElementById("err-identifier"),
        "Please enter your email or username."
      );
      valid = false;
    } else {
      ViperUI.setFieldError(identifierInput, document.getElementById("err-identifier"), "");
    }

    if (!password) {
      ViperUI.setFieldError(
        passwordInput,
        document.getElementById("err-password"),
        "Please enter your password."
      );
      valid = false;
    } else {
      ViperUI.setFieldError(passwordInput, document.getElementById("err-password"), "");
    }

    if (!valid) return;

    ViperUI.setButtonLoading(submitBtn, true, "Signing In...");

    try {
      const res = await ViperUI.apiRequest("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          identifier,
          password,
          remember_me: rememberInput.checked,
        }),
      });

      if (!res.ok) {
        const { message } = ViperUI.extractError(res.data, "Invalid credentials.");
        alertBox.textContent = message;
        alertBox.classList.add("is-visible");
        ViperUI.showToast(message, "error");
        return;
      }

      ViperUI.showToast(`Welcome back, ${res.data.user.full_name}!`, "success");
      setTimeout(() => {
        ViperUI.navigateWithTransition("/dashboard.html");
      }, 350);
    } catch (_err) {
      const msg = "Network error while signing in. Please try again.";
      alertBox.textContent = msg;
      alertBox.classList.add("is-visible");
      ViperUI.showToast(msg, "error");
    } finally {
      ViperUI.setButtonLoading(submitBtn, false);
    }
  });
});
