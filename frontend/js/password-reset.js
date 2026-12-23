/* Forgot Password & Reset Password page handlers */

document.addEventListener("DOMContentLoaded", async () => {
  const forgotForm = document.getElementById("forgot-form");
  const resetForm = document.getElementById("reset-form");

  // 1. Forgot Password Flow
  if (forgotForm) {
    const emailInput = document.getElementById("email");
    const errEmail = document.getElementById("err-email");
    const submitBtn = document.getElementById("forgot-submit");
    const alertBox = document.getElementById("forgot-alert");

    forgotForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      alertBox.className = "alert-banner";
      alertBox.textContent = "";

      const email = emailInput.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        ViperUI.setFieldError(emailInput, errEmail, "Please enter a valid email address.");
        return;
      }
      ViperUI.setFieldError(emailInput, errEmail, "");

      ViperUI.setButtonLoading(submitBtn, true, "Sending Link...");
      try {
        const res = await ViperUI.apiRequest("/api/auth/forgot-password", {
          method: "POST",
          body: JSON.stringify({ email }),
        });

        if (!res.ok) {
          const { message } = ViperUI.extractError(res.data, "Could not process request.");
          alertBox.className = "alert-banner alert-banner--error is-visible";
          alertBox.textContent = message;
          ViperUI.showToast(message, "error");
          return;
        }

        alertBox.className = "alert-banner alert-banner--success is-visible";
        alertBox.textContent = res.data.message;
        ViperUI.showToast("Check your inbox for the reset link.", "success");
        forgotForm.reset();
      } catch (_err) {
        alertBox.className = "alert-banner alert-banner--error is-visible";
        alertBox.textContent = "Network error. Please try again.";
      } finally {
        ViperUI.setButtonLoading(submitBtn, false);
      }
    });
  }

  // 2. Reset Password Flow
  if (resetForm) {
    const params = new URLSearchParams(window.location.search);
    const token = (params.get("token") || "").trim();
    const alertBox = document.getElementById("reset-alert");
    const submitBtn = document.getElementById("reset-submit");
    const newPw = document.getElementById("new_password");
    const confirmPw = document.getElementById("confirm_password");
    const strengthLabel = document.getElementById("reset-strength-label");
    const strengthBars = document.querySelectorAll("[data-sbar]");

    if (!token) {
      alertBox.className = "alert-banner alert-banner--error is-visible";
      alertBox.textContent = "Reset token is missing. Please request a new password reset link.";
      submitBtn.disabled = true;
      return;
    }

    // Verify token upfront
    const verifyRes = await ViperUI.apiRequest(
      `/api/auth/reset-password/verify?token=${encodeURIComponent(token)}`
    );
    if (!verifyRes.ok) {
      const { message } = ViperUI.extractError(
        verifyRes.data,
        "This password reset link is invalid or has expired."
      );
      alertBox.className = "alert-banner alert-banner--error is-visible";
      alertBox.textContent = message;
      submitBtn.disabled = true;
      return;
    }

    newPw.addEventListener("input", () => {
      const { score, label } = ViperUI.evaluatePasswordStrength(newPw.value);
      strengthBars.forEach((bar) => {
        const level = Number(bar.getAttribute("data-sbar"));
        bar.className = "strength-bar";
        if (newPw.value && level <= score) {
          bar.classList.add(`level-${score}`);
        }
      });
      if (strengthLabel) {
        strengthLabel.textContent = newPw.value
          ? `Strength: ${label}`
          : "Use 8+ chars, A-Z, a-z, 0-9 & symbol";
      }
    });

    resetForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      alertBox.className = "alert-banner";
      alertBox.textContent = "";

      const { checks } = ViperUI.evaluatePasswordStrength(newPw.value);
      let valid = true;
      if (!checks.length || !checks.upper || !checks.lower || !checks.number || !checks.special) {
        ViperUI.setFieldError(
          newPw,
          document.getElementById("err-new_password"),
          "Password needs 8+ chars, uppercase, lowercase, number, and symbol."
        );
        valid = false;
      } else {
        ViperUI.setFieldError(newPw, document.getElementById("err-new_password"), "");
      }

      if (confirmPw.value !== newPw.value) {
        ViperUI.setFieldError(
          confirmPw,
          document.getElementById("err-confirm_password"),
          "Passwords do not match."
        );
        valid = false;
      } else {
        ViperUI.setFieldError(confirmPw, document.getElementById("err-confirm_password"), "");
      }

      if (!valid) return;

      ViperUI.setButtonLoading(submitBtn, true, "Updating Password...");
      try {
        const res = await ViperUI.apiRequest("/api/auth/reset-password", {
          method: "POST",
          body: JSON.stringify({
            token,
            new_password: newPw.value,
            confirm_password: confirmPw.value,
          }),
        });

        if (!res.ok) {
          const { message } = ViperUI.extractError(res.data, "Could not reset password.");
          alertBox.className = "alert-banner alert-banner--error is-visible";
          alertBox.textContent = message;
          ViperUI.showToast(message, "error");
          return;
        }

        ViperUI.showToast("Password reset successful!", "success");
        setTimeout(() => {
          ViperUI.navigateWithTransition("/login.html?reset=1");
        }, 700);
      } catch (_err) {
        alertBox.className = "alert-banner alert-banner--error is-visible";
        alertBox.textContent = "Network error while resetting password.";
      } finally {
        ViperUI.setButtonLoading(submitBtn, false);
      }
    });
  }
});
