# ViperAuth — Advanced Python Login & Signup Authentication System

A modern, full-stack, security-hardened authentication platform built with **FastAPI**, **SQLAlchemy**, **Argon2id**, **JWT (HttpOnly cookies)**, **Pydantic v2**, and a **30–32s Spider-Man Cinematic New York Welcome Experience**.

---

## Features

- **Signup & Validation**
  - Full Name, Username, Email Address, Mobile Number, Password, Confirm Password, optional Gender, and Terms & Conditions acceptance.
  - Real-time password strength meter, field-level validation, and duplicate username/email protection.
  - Passwords hashed with **Argon2id** (`argon2-cffi`).
- **Spider-Man Cinematic Signup Welcome Experience (~30–32s)**
  - **Scene 1 (0–8s)**: Wide New York City nighttime skyline motion, leaping/swinging camera pans, wind ambience, and web physics FX.
  - **Scene 2 (8–12s)**: Spider-Man sitting perched on a skyscraper rooftop edge overlooking the illuminated Manhattan skyline.
  - **Scene 3 (12–16s)**: Dynamic web-shooting action across the canvas with `THWIP!` sound effects.
  - **Scene 4 (16–24s)**: Dynamic personalized welcome message (`"HELLO, [USER_NAME]!"`, `"WELCOME TO YOUR ACCOUNT"`, `"YOUR REGISTRATION WAS SUCCESSFUL"`, `"YOUR SPIDER-MAN EXPERIENCE BEGINS NOW!"`) synchronized with deep male superhero-inspired AI voice-over.
  - **Scene 5 (24–30s)**: Close-up realistic dark spider crossing left-to-right on a glistening silk trail over a metallic red-and-black spider emblem transition.
  - **Scene 6 (30–32s)**: Smooth red-and-black fade-out, stopping all audio and automatically redirecting to `/login.html?registered=1`.
  - *(Optional Pre-rendered Video Upgrade: Drop a 30–32s video at `frontend/assets/animations/spiderman-welcome.mp4` and the player will automatically use it.)*
- **Secure Login & Protected Dashboard**
  - Login via Email or Username, Show/Hide Password toggle, Remember Me, and sliding-window rate limiting.
  - JWT stored exclusively in **HttpOnly, SameSite=Lax cookies** (never `localStorage` or `sessionStorage`), paired with **double-submit CSRF protection** (`X-CSRF-Token`).
  - Protected Dashboard displaying user profile, join date, profile settings editor, password change with token rotation, and secure logout (JWT JTI revocation).
- **Forgot & Reset Password**
  - Non-enumerating forgot-password endpoint, cryptographically random reset tokens stored as SHA-256 hashes with expiration, email delivery via SMTP (with `dev_emails.log` fallback when `SMTP_HOST` is unconfigured), and single-use invalidation.
- **SaaS UI/UX**
  - Dark & Light theme toggle, glassmorphism cards, smooth page transitions, loading indicators, toast notifications, and mobile-first responsiveness.

---

## Project Structure

```text
authentication-system/
├── backend/
│   ├── main.py
│   ├── database.py
│   ├── models.py
│   ├── schemas.py
│   ├── auth.py
│   ├── security.py
│   ├── routes/
│   │   ├── login.py
│   │   ├── signup.py
│   │   └── password_reset.py
│   ├── tests/
│   │   └── test_auth_system.py
│   └── requirements.txt
├── frontend/
│   ├── index.html
│   ├── login.html
│   ├── signup.html
│   ├── dashboard.html
│   ├── forgot-password.html
│   ├── reset-password.html
│   ├── css/
│   │   ├── styles.css
│   │   └── welcome-animation.css
│   ├── js/
│   │   ├── common.js
│   │   ├── signup.js
│   │   ├── login.js
│   │   ├── dashboard.js
│   │   ├── password-reset.js
│   │   └── welcome-animation.js
│   └── assets/
│       └── animations/
│           ├── scene2-sitting.jpg
│           ├── scene5-emblem.jpg
│           ├── spiderman-audio.js
│           └── spiderman-stage.js
├── .env.example
├── .gitignore
└── README.md
```

---

## Quick Start

1. **Navigate into the project directory:**
   ```bash
   cd authentication-system
   ```

2. **Install dependencies (if not already installed):**
   ```bash
   pip install -r backend/requirements.txt
   ```

3. **Configure environment variables:**
   Copy `.env.example` to `.env` and set a strong `JWT_SECRET_KEY`:
   ```bash
   cp .env.example .env
   ```

4. **Run the server:**
   ```bash
   uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
   ```
   Open [http://127.0.0.1:8000](http://127.0.0.1:8000) in your browser.

5. **Run the automated test suite:**
   ```bash
   pytest -v backend/tests/test_auth_system.py
   ```
