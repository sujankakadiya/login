/* Signup form validation, strength meter, submission, and Spider-Man welcome launch */

document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("signup-form");
  const submitBtn = document.getElementById("signup-submit");
  const alertBox = document.getElementById("signup-alert");

  const fields = {
    full_name: document.getElementById("full_name"),
    username: document.getElementById("username"),
    email: document.getElementById("email"),
    mobile_number: document.getElementById("mobile_number"),
    password: document.getElementById("password"),
    confirm_password: document.getElementById("confirm_password"),
    gender: document.getElementById("gender"),
    accept_terms: document.getElementById("accept_terms"),
  };

  const strengthLabel = document.getElementById("strength-label");
  const strengthBars = document.querySelectorAll("[data-sbar]");

  document.getElementById("terms-link")?.addEventListener("click", (e) => {
    e.preventDefault();
    ViperUI.showToast(
      "Your credentials are encrypted with Argon2id and never shared with third parties.",
      "info",
      5000
    );
  });

  function updateStrengthUI(pw) {
    const { score, label } = ViperUI.evaluatePasswordStrength(pw);
    strengthBars.forEach((bar) => {
      const level = Number(bar.getAttribute("data-sbar"));
      bar.className = "strength-bar";
      if (pw && level <= score) {
        bar.classList.add(`level-${score}`);
      }
    });
    if (strengthLabel) {
      strengthLabel.textContent = pw
        ? `Strength: ${label}`
        : "Use 8+ chars, A-Z, a-z, 0-9 & symbol";
    }
  }

  function validateField(name) {
    const el = fields[name];
    const errEl = document.getElementById(`err-${name}`);
    if (!el) return true;

    const val = el.type === "checkbox" ? el.checked : el.value.trim();
    let msg = "";

    switch (name) {
      case "full_name":
        if (!val || val.length < 2) msg = "Full name must be at least 2 characters.";
        break;
      case "username":
        if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(val)) {
          msg = "Username must be 3-30 chars (letters, numbers, '.', '-', '_').";
        }
        break;
      case "email":
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val)) {
          msg = "Please enter a valid email address.";
        }
        break;
      case "mobile_number": {
        const cleaned = val.replace(/[\s\-().]+/g, "");
        if (!/^\+?\d{7,15}$/.test(cleaned)) {
          msg = "Enter a valid mobile number (7 to 15 digits).";
        }
        break;
      }
      case "password": {
        const { checks } = ViperUI.evaluatePasswordStrength(el.value);
        if (!checks.length || !checks.upper || !checks.lower || !checks.number || !checks.special) {
          msg = "Password needs 8+ chars, uppercase, lowercase, number, and symbol.";
        }
        break;
      }
      case "confirm_password":
        if (!el.value) {
          msg = "Please confirm your password.";
        } else if (el.value !== fields.password.value) {
          msg = "Passwords do not match.";
        }
        break;
      case "accept_terms":
        if (!val) msg = "You must accept the Terms and Conditions.";
        break;
      default:
        break;
    }

    ViperUI.setFieldError(el.type === "checkbox" ? null : el, errEl, msg);
    return !msg;
  }

  fields.password.addEventListener("input", () => {
    updateStrengthUI(fields.password.value);
    if (fields.password.classList.contains("is-invalid")) validateField("password");
    if (fields.confirm_password.value) validateField("confirm_password");
  });

  ["full_name", "username", "email", "mobile_number", "confirm_password"].forEach((name) => {
    fields[name].addEventListener("blur", () => validateField(name));
    fields[name].addEventListener("input", () => {
      if (fields[name].classList.contains("is-invalid")) {
        validateField(name);
      }
    });
  });

  fields.accept_terms.addEventListener("change", () => validateField("accept_terms"));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    alertBox.classList.remove("is-visible");
    alertBox.textContent = "";

    const requiredNames = [
      "full_name",
      "username",
      "email",
      "mobile_number",
      "password",
      "confirm_password",
      "accept_terms",
    ];
    let allValid = true;
    for (const name of requiredNames) {
      if (!validateField(name)) allValid = false;
    }
    if (!allValid) {
      ViperUI.showToast("Please fix the highlighted fields.", "error");
      return;
    }

    ViperUI.setButtonLoading(submitBtn, true, "Creating Account...");

    // Unlock audio context synchronously on user's submit click gesture
    const audioEngine = window.SpiderManAudioEngine ? new window.SpiderManAudioEngine() : null;
    audioEngine?.unlock();

    try {
      const payload = {
        full_name: fields.full_name.value.trim(),
        username: fields.username.value.trim(),
        email: fields.email.value.trim(),
        mobile_number: fields.mobile_number.value.trim(),
        password: fields.password.value,
        confirm_password: fields.confirm_password.value,
        gender: fields.gender.value || null,
        accept_terms: fields.accept_terms.checked,
      };

      const res = await ViperUI.apiRequest("/api/auth/signup", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        audioEngine?.dispose();
        const { message, fieldErrors } = ViperUI.extractError(
          res.data,
          "Could not create account."
        );
        Object.entries(fieldErrors).forEach(([field, msg]) => {
          ViperUI.setFieldError(fields[field], document.getElementById(`err-${field}`), msg);
        });
        alertBox.textContent = message;
        alertBox.classList.add("is-visible");
        ViperUI.showToast(message, "error");
        return;
      }

      // Launch the Spider-Man 30-32s cinematic welcome, then auto-redirect to Login page
      await window.WelcomeExperience.play(res.data.user, audioEngine, () =>
        ViperUI.apiRequest("/api/auth/logout", { method: "POST" })
      );
    } catch (_err) {
      audioEngine?.dispose();
      const msg = "Network error while creating your account. Please try again.";
      alertBox.textContent = msg;
      alertBox.classList.add("is-visible");
      ViperUI.showToast(msg, "error");
    } finally {
      ViperUI.setButtonLoading(submitBtn, false);
    }
  });
});
