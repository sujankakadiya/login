/* Protected Dashboard: load current user, update profile, change password, logout */

document.addEventListener("DOMContentLoaded", async () => {
  const logoutBtn = document.getElementById("logout-btn");
  const profileForm = document.getElementById("profile-form");
  const profileSaveBtn = document.getElementById("profile-save-btn");
  const profileAlert = document.getElementById("profile-alert");

  const passwordForm = document.getElementById("password-form");
  const passwordSaveBtn = document.getElementById("password-save-btn");
  const passwordAlert = document.getElementById("password-alert");
  const newPwInput = document.getElementById("new_password");
  const dashStrengthLabel = document.getElementById("dash-strength-label");
  const strengthBars = document.querySelectorAll("[data-sbar]");

  function formatGender(val) {
    if (!val) return "Not specified";
    const map = {
      male: "Male",
      female: "Female",
      non_binary: "Non-binary",
      prefer_not_to_say: "Prefer not to say",
      other: "Other",
    };
    return map[val] || val;
  }

  function formatDate(iso) {
    try {
      const dt = new Date(iso);
      return dt.toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    } catch (_e) {
      return iso;
    }
  }

  function renderUser(user) {
    const initials = (user.full_name || user.username || "VA")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0].toUpperCase())
      .join("");

    document.getElementById("user-avatar").textContent = initials || "VA";
    document.getElementById("welcome-name").textContent = user.full_name;
    document.getElementById("welcome-username").textContent = `@${user.username}`;
    document.getElementById("welcome-joined").textContent = formatDate(user.created_at);

    document.getElementById("info-full-name").textContent = user.full_name;
    document.getElementById("info-username").textContent = `@${user.username}`;
    document.getElementById("info-email").textContent = user.email;
    document.getElementById("info-mobile").textContent = user.mobile_number;
    document.getElementById("info-gender").textContent = formatGender(user.gender);
    document.getElementById("info-created").textContent = new Date(user.created_at).toLocaleString();

    document.getElementById("edit-full-name").value = user.full_name;
    document.getElementById("edit-mobile").value = user.mobile_number;
    document.getElementById("edit-gender").value = user.gender || "";
  }

  // Verify authentication immediately
  const meRes = await ViperUI.apiRequest("/api/auth/me");
  if (!meRes.ok) {
    window.location.href = "/login.html?unauthorized=1";
    return;
  }
  renderUser(meRes.data);

  // Logout
  logoutBtn.addEventListener("click", async () => {
    ViperUI.setButtonLoading(logoutBtn, true, "Logging out...");
    try {
      await ViperUI.apiRequest("/api/auth/logout", { method: "POST" });
    } finally {
      window.location.href = "/login.html?logged_out=1";
    }
  });

  // Update Profile Settings
  profileForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    profileAlert.className = "alert-banner";
    profileAlert.textContent = "";

    const fullName = document.getElementById("edit-full-name").value.trim();
    const mobile = document.getElementById("edit-mobile").value.trim();
    const gender = document.getElementById("edit-gender").value || null;

    ViperUI.setButtonLoading(profileSaveBtn, true, "Saving...");
    try {
      const res = await ViperUI.apiRequest("/api/auth/profile", {
        method: "PUT",
        body: JSON.stringify({
          full_name: fullName,
          mobile_number: mobile,
          gender,
        }),
      });

      if (!res.ok) {
        const { message } = ViperUI.extractError(res.data, "Could not update profile.");
        profileAlert.className = "alert-banner alert-banner--error is-visible";
        profileAlert.textContent = message;
        ViperUI.showToast(message, "error");
        return;
      }

      renderUser(res.data.user);
      profileAlert.className = "alert-banner alert-banner--success is-visible";
      profileAlert.textContent = res.data.message;
      ViperUI.showToast("Profile updated successfully!", "success");
    } catch (_err) {
      profileAlert.className = "alert-banner alert-banner--error is-visible";
      profileAlert.textContent = "Network error while saving profile.";
    } finally {
      ViperUI.setButtonLoading(profileSaveBtn, false);
    }
  });

  // Password Strength Meter
  newPwInput.addEventListener("input", () => {
    const { score, label } = ViperUI.evaluatePasswordStrength(newPwInput.value);
    strengthBars.forEach((bar) => {
      const level = Number(bar.getAttribute("data-sbar"));
      bar.className = "strength-bar";
      if (newPwInput.value && level <= score) {
        bar.classList.add(`level-${score}`);
      }
    });
    dashStrengthLabel.textContent = newPwInput.value
      ? `Strength: ${label}`
      : "8+ chars, A-Z, a-z, 0-9 & symbol";
  });

  // Change Password
  passwordForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    passwordAlert.className = "alert-banner";
    passwordAlert.textContent = "";

    const currentPassword = document.getElementById("current_password").value;
    const newPassword = newPwInput.value;
    const confirmNewPassword = document.getElementById("confirm_new_password").value;

    ViperUI.setButtonLoading(passwordSaveBtn, true, "Updating...");
    try {
      const res = await ViperUI.apiRequest("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
          confirm_new_password: confirmNewPassword,
        }),
      });

      if (!res.ok) {
        const { message } = ViperUI.extractError(res.data, "Could not change password.");
        passwordAlert.className = "alert-banner alert-banner--error is-visible";
        passwordAlert.textContent = message;
        ViperUI.showToast(message, "error");
        return;
      }

      passwordForm.reset();
      strengthBars.forEach((bar) => (bar.className = "strength-bar"));
      dashStrengthLabel.textContent = "8+ chars, A-Z, a-z, 0-9 & symbol";
      passwordAlert.className = "alert-banner alert-banner--success is-visible";
      passwordAlert.textContent = res.data.message;
      ViperUI.showToast("Password changed successfully!", "success");
    } catch (_err) {
      passwordAlert.className = "alert-banner alert-banner--error is-visible";
      passwordAlert.textContent = "Network error while changing password.";
    } finally {
      ViperUI.setButtonLoading(passwordSaveBtn, false);
    }
  });
});
