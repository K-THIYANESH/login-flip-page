  (() => {
    const deck       = document.getElementById('deck');
    const signinCard = document.getElementById('signinCard');
    const signupCard = document.getElementById('signupCard');
    const signinMain = document.getElementById('signinMain');
    const signupMain = document.getElementById('signupMain');
    const ghostCard  = document.getElementById('ghostCard');
    const signinForm = document.getElementById('signinForm');
    const signupForm = document.getElementById('signupForm');
    const forgotBtn  = document.getElementById('forgotBtn');
    const folioPills = document.querySelectorAll('.folio-pill');

    if (!deck || !signinCard || !signupCard || !signinMain || !signupMain) return;

    const signinVeil = signinCard.querySelector('.card-veil');
    const signupVeil = signupCard.querySelector('.card-veil');

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const fine    = window.matchMedia('(pointer: fine)');
    const mobile  = window.matchMedia('(max-width: 480px)');

    let mode      = 'signin';
    let animating = false;
    let dragging  = false;
    let rafId     = null;
    let parRafId  = null;
    let par       = { tx: 0, ty: 0, x: 0, y: 0 };
    let pointerFine = fine.matches;
    const timers  = new Set();

    function trackTimeout(fn, ms) {
      const id = window.setTimeout(() => {
        timers.delete(id);
        fn();
      }, ms);
      timers.add(id);
      return id;
    }

    function cancelAnim() {
      if (rafId !== null)    { cancelAnimationFrame(rafId);    rafId = null; }
      if (parRafId !== null) { cancelAnimationFrame(parRafId); parRafId = null; }
    }

    function clearAllTimers() {
      timers.forEach(id => clearTimeout(id));
      timers.clear();
    }

    /* Keep deck tall enough for whichever card has taller content (e.g. confirm password + errors) */
    function syncDeckHeight() {
      const base = mobile.matches ? 680 : 700;
      const measure = (card, main) => {
        const cs = getComputedStyle(card);
        const pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
        return Math.ceil(main.offsetHeight + pad + 2);
      };
      const needed = Math.max(base, measure(signinCard, signinMain), measure(signupCard, signupMain));
      deck.style.minHeight = needed + 'px';
    }

    /* Set CSS custom-property transforms on a card */
    function vars(card, { x=0, y=0, z=0, s=1, rz=0, ry=0 } = {}) {
      card.style.setProperty('--ax',  x.toFixed(2)  + 'px');
      card.style.setProperty('--ay',  y.toFixed(2)  + 'px');
      card.style.setProperty('--az',  z.toFixed(2)  + 'px');
      card.style.setProperty('--as',  s.toFixed(4));
      card.style.setProperty('--arz', rz.toFixed(2) + 'deg');
      card.style.setProperty('--ary', ry.toFixed(2) + 'deg');
    }

    /* Position the third (ghost) card in 2D so it never depth-sorts in front of cards */
    function ghost({ x=0, y=0, s=1, rz=0 } = {}) {
      if (!ghostCard) return;
      const b = mobile.matches
        ? { x:13, y:10, s:0.952, rz:1.8 }
        : { x:18, y:14, s:0.948, rz:2.1 };
      ghostCard.style.transform =
        `translate(${(b.x+x).toFixed(2)}px,${(b.y+y).toFixed(2)}px) ` +
        `scale(${(b.s*s).toFixed(4)}) rotate(${(b.rz+rz).toFixed(2)}deg)`;
    }

    /* Set veil overlay opacity + card-main content opacity */
    function veil(card, main, { v=0, o=1 }) {
      const el = card.querySelector('.card-veil');
      if (el)   el.style.opacity   = v.toFixed(3);
      if (main) main.style.opacity = o.toFixed(3);
    }

    /* Sync interactive state of the back-card veil button outside the inert subtree */
    function syncVeilAccessibility(frontVeil, backVeil) {
      if (frontVeil) {
        frontVeil.disabled = true;
        frontVeil.tabIndex = -1;
        frontVeil.setAttribute('aria-hidden', 'true');
      }
      if (backVeil) {
        backVeil.disabled = false;
        backVeil.tabIndex = 0;
        backVeil.removeAttribute('aria-hidden');
      }
    }

    function resetParallax({ immediate = false } = {}) {
      par.tx = 0;
      par.ty = 0;
      if (immediate || reduced.matches || !pointerFine) {
        if (parRafId !== null) { cancelAnimationFrame(parRafId); parRafId = null; }
        par.x = 0;
        par.y = 0;
      }
    }

    /* Apply resting positions with current parallax offset */
    function rest() {
      const isSignin = mode === 'signin';
      const f  = isSignin ? signinCard : signupCard;
      const b  = isSignin ? signupCard : signinCard;
      const fm = isSignin ? signinMain : signupMain;
      const bm = isSignin ? signupMain : signinMain;
      const fv = isSignin ? signinVeil : signupVeil;
      const bv = isSignin ? signupVeil : signinVeil;

      f.dataset.pos = 'front';
      b.dataset.pos = 'back';
      fm.inert = false;
      bm.inert = true;
      f.style.zIndex = '3';
      b.style.zIndex = '2';

      syncVeilAccessibility(fv, bv);

      const px = (pointerFine && !reduced.matches) ? par.x : 0;
      const py = (pointerFine && !reduced.matches) ? par.y : 0;

      vars(f, { x:  px * 0.35, y:  py * 0.35 });
      vars(b, { x: -px * 0.40, y: -py * 0.30 });
      ghost({  x: -px * 0.50, y: -py * 0.35 });
      veil(f, fm, { v: 0, o: 1    });
      veil(b, bm, { v: 1, o: 0.44 });
    }

    /* Sync folio pills */
    function pill(m) {
      folioPills.forEach(p => {
        const a = p.dataset.switch === m;
        p.classList.toggle('is-active', a);
        p.setAttribute('aria-pressed', String(a));
      });
    }

    function easeOut(t)   { return 1 - Math.pow(1 - t, 3); }
    function easeInOut(t) { return t < 0.5 ? 4*t*t*t : 1 - Math.pow(-2*t+2, 3) / 2; }

    function focusActiveCard(main) {
      const target = main.querySelector('input:not([disabled])');
      if (target) target.focus({ preventScroll: true });
    }

    /* â”€â”€ MAIN SHUFFLE ANIMATION â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
    function shuffle(next, drag = { x: 0, y: 0, rz: 0, vx: 0 }) {
      if (animating || next === mode) return;
      cancelAnim();
      resetParallax({ immediate: true });
      animating = true;
      pill(next);

      const fCard = mode === 'signin' ? signinCard : signupCard;
      const bCard = next === 'signin' ? signinCard : signupCard;
      const fMain = mode === 'signin' ? signinMain : signupMain;
      const bMain = next === 'signin' ? signinMain : signupMain;

      if (reduced.matches) {
        mode = next;
        animating = false;
        rest();
        focusActiveCard(bMain);
        return;
      }

      const dur  = 580;
      const t0   = performance.now();
      const dir  = Math.abs(drag.vx || 0) > 0.25
        ? (drag.vx > 0 ? 1 : -1)
        : (drag.x > 25 ? 1 : -1);
      const arcX = mobile.matches ? 110 * dir : 185 * dir;
      const ro   = mobile.matches ? { x: 7, y: 6 } : { x: 10, y: 8 };
      let swapped = false;

      function frame(now) {
        const p  = Math.min(1, (now - t0) / dur);
        const lP = Math.min(1, p / 0.19);
        const aP = p <= 0.19 ? 0 : Math.min(1, (p - 0.19) / 0.60);
        const sP = p <= 0.79 ? 0 : (p - 0.79) / 0.21;

        const lE    = easeOut(lP);
        const aE    = easeInOut(aP);
        const aBell = Math.sin(aP * Math.PI);
        const sBell = sP > 0 ? Math.sin(sP * Math.PI) : 0;

        if (aP >= 0.5 && !swapped) {
          swapped = true;
          fCard.style.zIndex = '2'; bCard.style.zIndex = '3';
          fMain.inert = true;       bMain.inert = false;
        }

        vars(fCard, {
          x:  drag.x * (1 - aE) + ro.x * aE + arcX * aBell,
          y:  drag.y * (1 - aE) + ro.y * aE - 8 * lE - 14 * aBell,
          z:  34 * lE * (1 - aE) - 22 * aE + 52 * aBell,
          s:  1 + 0.015 * lE * (1 - aE) - 0.027 * aE,
          rz: drag.rz * (1 - aE) + 1.2 * aE + dir * 16 * aBell,
          ry: -dir * 14 * aBell
        });

        vars(bCard, {
          x:  -ro.x * aE - arcX * 0.42 * aBell,
          y:  -ro.y * aE + 6 * aBell + 2.5 * sBell,
          z:   22 * aE - 14 * aBell,
          s:   1 + 0.027 * aE + 0.006 * sBell,
          rz: -1.2 * aE - dir * 4 * aBell,
          ry:  dir * 8 * aBell
        });

        ghost({ x: -3 * aBell, y: 2 * aBell, s: 1 + 0.008 * aBell, rz: dir * 0.8 * aBell });
        veil(fCard, fMain, { v: aE,     o: 1 - 0.56 * aE });
        veil(bCard, bMain, { v: 1 - aE, o: 0.44 + 0.56 * aE });

        if (p < 1) {
          rafId = requestAnimationFrame(frame);
        } else {
          rafId = null;
          mode = next;
          animating = false;
          rest();
          focusActiveCard(bMain);
        }
      }

      rafId = requestAnimationFrame(frame);
    }

    /* â”€â”€ SPRING BACK (cancelled or insufficient drag) â”€â”€â”€â”€â”€ */
    function springBack(card, start) {
      cancelAnim();
      resetParallax({ immediate: true });

      if (reduced.matches) {
        animating = false;
        rest();
        return;
      }

      animating = true;
      const t0 = performance.now(), dur = 240;

      function frame(now) {
        const p = Math.min(1, (now - t0) / dur);
        const e = easeOut(p);
        vars(card, {
          x:  start.x * (1 - e),
          y:  start.y * (1 - e) + Math.sin(p * Math.PI) * 2.5,
          s:  1 - Math.sin(p * Math.PI) * 0.006,
          rz: start.rz * (1 - e)
        });
        if (p < 1) {
          rafId = requestAnimationFrame(frame);
        } else {
          rafId = null;
          animating = false;
          rest();
        }
      }
      rafId = requestAnimationFrame(frame);
    }

    /* â”€â”€ DRAG TO SHUFFLE â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
    [signinCard, signupCard].forEach(card => {
      let pid = null;
      let sx = 0, sy = 0, dx = 0, dy = 0;
      let startTime = 0;
      let locked = false;

      const clearDragState = () => {
        const activePid = pid;
        pid = null;
        dragging = false;
        locked = false;
        if (activePid !== null && card.hasPointerCapture && card.hasPointerCapture(activePid)) {
          try { card.releasePointerCapture(activePid); } catch (_) {}
        }
      };

      const finishDrag = () => {
        if (!dragging) {
          clearDragState();
          return;
        }
        const elapsed = Math.max(16, performance.now() - startTime);
        const vx = dx / elapsed;
        const fdx = dx, fdy = dy;
        const rz = Math.max(-14, Math.min(14, fdx * 0.055));
        clearDragState();

        if (Math.abs(fdx) > 80 || (Math.abs(vx) > 0.45 && Math.abs(fdx) > 30)) {
          shuffle(mode === 'signin' ? 'signup' : 'signin', { x: fdx, y: fdy, rz, vx });
        } else if (Math.abs(fdx) > 2 || Math.abs(fdy) > 2) {
          springBack(card, { x: fdx, y: fdy, rz });
        } else {
          rest();
        }
      };

      card.addEventListener('pointerdown', e => {
        if (animating || card.dataset.pos !== 'front') return;
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        if (e.target.closest('input, button, label, a')) return;
        pid = e.pointerId;
        sx = e.clientX;
        sy = e.clientY;
        dx = 0;
        dy = 0;
        startTime = performance.now();
        locked = false;
      });

      card.addEventListener('pointermove', e => {
        if (pid !== e.pointerId || animating || card.dataset.pos !== 'front') return;
        const rx = e.clientX - sx, ry = e.clientY - sy;
        if (!locked) {
          if (Math.hypot(rx, ry) < 8) return;
          if (Math.abs(ry) > Math.abs(rx)) { clearDragState(); return; }
          locked = true;
          dragging = true;
          cancelAnim();
          resetParallax({ immediate: true });
          try { card.setPointerCapture(pid); } catch (_) {}
        }
        dx = rx;
        dy = ry * 0.3;
        const pull = Math.min(1, Math.hypot(dx, dy) / 28);
        vars(card, {
          x: dx, y: dy,
          z:  -4 + 32 * pull,
          s:  0.992 + 0.022 * pull,
          rz: Math.max(-14, Math.min(14, dx * 0.055))
        });
      });

      card.addEventListener('pointerup', e => {
        if (pid === e.pointerId) finishDrag();
      });

      card.addEventListener('pointercancel', e => {
        if (pid === e.pointerId) finishDrag();
      });

      card.addEventListener('lostpointercapture', e => {
        if (pid === e.pointerId) finishDrag();
      });
    });

    /* Inactive card veil click / keyboard activation */
    [signinVeil, signupVeil].forEach(veilBtn => {
      if (!veilBtn) return;
      veilBtn.addEventListener('click', () => {
        const target = veilBtn.dataset.activate;
        if (!target || animating || dragging || target === mode) return;
        shuffle(target);
      });
    });

    /* Nav pills + "switch" links inside forms */
    document.querySelectorAll('[data-switch]').forEach(b =>
      b.addEventListener('click', () => {
        if (b.dataset.switch) shuffle(b.dataset.switch);
      })
    );

    /* â”€â”€ PARALLAX (fine pointer only) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
    function parTick() {
      if (parRafId !== null || animating || dragging || reduced.matches || !pointerFine) return;
      parRafId = requestAnimationFrame(() => {
        parRafId = null;
        if (animating || dragging || reduced.matches || !pointerFine) return;
        par.x += (par.tx - par.x) * 0.08;
        par.y += (par.ty - par.y) * 0.08;
        rest();
        if (Math.abs(par.tx - par.x) > 0.05 || Math.abs(par.ty - par.y) > 0.05) {
          parTick();
        } else {
          par.x = par.tx;
          par.y = par.ty;
          rest();
        }
      });
    }

    document.addEventListener('pointermove', e => {
      if (e.pointerType === 'mouse' || e.pointerType === 'pen') pointerFine = true;
      else if (e.pointerType === 'touch') pointerFine = false;
      if (animating || dragging || reduced.matches || !pointerFine) return;
      const r = deck.getBoundingClientRect();
      if (!r.width || !r.height) return;
      par.tx = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width  / 2) / 380)) * 5;
      par.ty = Math.max(-1, Math.min(1, (e.clientY - r.top  - r.height / 2) / 380)) * 3.5;
      parTick();
    });

    document.documentElement.addEventListener('pointerleave', () => {
      if (animating || dragging) return;
      resetParallax({ immediate: false });
      parTick();
    });

    window.addEventListener('blur', () => {
      if (animating || dragging) return;
      resetParallax({ immediate: true });
      rest();
    });

    window.addEventListener('resize', () => {
      resetParallax({ immediate: true });
      syncDeckHeight();
      if (!animating && !dragging) rest();
    });

    const onMotionChange = () => {
      if (reduced.matches) {
        cancelAnim();
        resetParallax({ immediate: true });
        animating = false;
        rest();
      }
    };
    if (typeof reduced.addEventListener === 'function') {
      reduced.addEventListener('change', onMotionChange);
    }

    /* â”€â”€ PASSWORD TOGGLES â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
    document.querySelectorAll('.toggle-pw').forEach(btn => {
      btn.addEventListener('click', () => {
        const targetId = btn.dataset.target;
        const inp = targetId ? document.getElementById(targetId) : null;
        if (!inp) return;
        const show = inp.type === 'password';
        inp.type = show ? 'text' : 'password';
        btn.setAttribute('aria-pressed', String(show));
        btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
        const eyeOpen   = btn.querySelector('.eye-open');
        const eyeClosed = btn.querySelector('.eye-closed');
        if (eyeOpen)   eyeOpen.classList.toggle('is-hidden', show);
        if (eyeClosed) eyeClosed.classList.toggle('is-hidden', !show);
      });
    });

    /* â”€â”€ FORM VALIDATION & SUBMISSION â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
    const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    function getErrorEl(input) {
      const id = input.getAttribute('aria-describedby');
      return id ? document.getElementById(id) : null;
    }

    function setFieldError(input, message) {
      input.setCustomValidity(message);
      const errEl = getErrorEl(input);
      if (message) {
        input.setAttribute('aria-invalid', 'true');
        if (errEl) errEl.textContent = message;
      } else {
        input.removeAttribute('aria-invalid');
        if (errEl) errEl.textContent = '';
      }
      syncDeckHeight();
    }

    function setFormStatus(statusEl, message, type = '') {
      if (!statusEl) return;
      statusEl.textContent = message;
      statusEl.classList.remove('is-error', 'is-success');
      if (type) statusEl.classList.add(type);
      syncDeckHeight();
    }

    function validateField(input) {
      const id = input.id;
      const raw = input.value;
      const trimmed = raw.trim();

      if (id === 'su-name') {
        if (!trimmed) return 'Please enter your full name.';
        return '';
      }
      if (id === 'si-email' || id === 'su-email') {
        if (!trimmed) return 'Please enter your email address.';
        if (!emailRe.test(trimmed)) return 'Please enter a valid email address.';
        return '';
      }
      if (id === 'si-password') {
        if (!raw) return 'Please enter your password.';
        return '';
      }
      if (id === 'su-password') {
        if (!raw) return 'Please create a password.';
        if (raw.length < 8) return 'Password must be at least 8 characters.';
        return '';
      }
      if (id === 'su-confirm') {
        const pw = document.getElementById('su-password');
        if (!raw) return 'Please confirm your password.';
        if (pw && raw !== pw.value) return 'Passwords do not match.';
        return '';
      }
      return '';
    }

    function bindForm({ form, statusId, pendingText, successMessage }) {
      if (!form) return;
      const statusEl  = document.getElementById(statusId);
      const submitBtn = form.querySelector('button[type="submit"]');
      const labelEl   = submitBtn ? submitBtn.querySelector('.btn-label') : null;
      const origLabel = labelEl ? labelEl.textContent : '';
      const inputs    = Array.from(form.querySelectorAll('input[type="text"], input[type="email"], input[type="password"]'));
      let submitting  = false;

      inputs.forEach(inp => {
        inp.addEventListener('input', () => {
          setFieldError(inp, '');
          if (inp.id === 'su-password') {
            const confirmInp = document.getElementById('su-confirm');
            if (confirmInp && confirmInp.getAttribute('aria-invalid') === 'true') {
              setFieldError(confirmInp, '');
            }
          }
          if (statusEl && statusEl.textContent) setFormStatus(statusEl, '');
        });
      });

      form.addEventListener('submit', e => {
        e.preventDefault();
        if (submitting) return;

        let firstInvalid = null;
        inputs.forEach(inp => {
          const msg = validateField(inp);
          setFieldError(inp, msg);
          if (msg && !firstInvalid) firstInvalid = inp;
        });

        if (firstInvalid) {
          setFormStatus(statusEl, '', '');
          firstInvalid.focus();
          return;
        }

        submitting = true;
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.setAttribute('aria-busy', 'true');
        }
        if (labelEl) labelEl.textContent = pendingText;
        setFormStatus(statusEl, '');

        trackTimeout(() => {
          try {
            const msg = successMessage(form);
            setFormStatus(statusEl, msg, 'is-success');
            if (typeof showSuccessScreen === 'function') {
              setTimeout(() => showSuccessScreen(msg), 350);
            }
          } finally {
            submitting = false;
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.removeAttribute('aria-busy');
            }
            if (labelEl) labelEl.textContent = origLabel;
          }
        }, 400);
      });
    }

    bindForm({
      form: signinForm,
      statusId: 'signinStatus',
      pendingText: 'Signing inâ€¦',
      successMessage: f => {
        const email = f.querySelector('#si-email')?.value.trim() || 'member';
        return `Signed in as ${email}.`;
      }
    });

    bindForm({
      form: signupForm,
      statusId: 'signupStatus',
      pendingText: 'Creating accountâ€¦',
      successMessage: f => {
        const name = f.querySelector('#su-name')?.value.trim() || 'member';
        return `Welcome, ${name}. Your account is ready.`;
      }
    });

    if (forgotBtn) {
      forgotBtn.addEventListener('click', () => {
        const emailInp = document.getElementById('si-email');
        const statusEl = document.getElementById('signinStatus');
        const email = emailInp ? emailInp.value.trim() : '';
        if (email && emailRe.test(email)) {
          setFormStatus(statusEl, `Password reset instructions sent to ${email}.`, 'is-success');
        } else {
          setFormStatus(statusEl, 'Enter your email address above to receive reset instructions.', 'is-error');
          if (emailInp) emailInp.focus();
        }
      });
    }

    window.addEventListener('pagehide', () => {
      cancelAnim();
      clearAllTimers();
    });

    /* ── AADAIUDAI WELCOME & SUCCESS FLOW ─────────────────── */
    const welcomeScreen = document.getElementById('welcomeScreen');
    const authStage = document.getElementById('authStage');
    const successScreen = document.getElementById('successScreen');
    const successMessageEl = document.getElementById('successMessage');
    const enterStoreBtn = document.getElementById('enterStoreBtn');
    const welcomeSignupBtn = document.getElementById('welcomeSignupBtn');
    const signOutBtn = document.getElementById('signOutBtn');

    function showAuthStage(initialCard) {
      if (welcomeScreen) {
        welcomeScreen.classList.add('is-hidden');
        welcomeScreen.setAttribute('aria-hidden', 'true');
      }
      if (successScreen) {
        successScreen.classList.add('is-hidden');
        successScreen.setAttribute('aria-hidden', 'true');
      }
      if (authStage) {
        authStage.classList.remove('is-hidden');
        authStage.removeAttribute('aria-hidden');
      }
      syncDeckHeight();
      if (initialCard && initialCard !== frontCard) {
        flipTo(initialCard);
      }
    }

    function showSuccessScreen(message) {
      if (authStage) {
        authStage.classList.add('is-hidden');
        authStage.setAttribute('aria-hidden', 'true');
      }
      if (successMessageEl && message) {
        successMessageEl.textContent = `${message} Your curated AADAIUDAI saree collection is ready.`;
      }
      if (successScreen) {
        successScreen.classList.remove('is-hidden');
        successScreen.removeAttribute('aria-hidden');
      }
    }

    if (enterStoreBtn) {
      enterStoreBtn.addEventListener('click', () => showAuthStage('signin'));
    }
    if (welcomeSignupBtn) {
      welcomeSignupBtn.addEventListener('click', () => showAuthStage('signup'));
    }
    if (signOutBtn) {
      signOutBtn.addEventListener('click', () => {
        if (signinForm) signinForm.reset();
        if (signupForm) signupForm.reset();
        setFormStatus(document.getElementById('signinStatus'), '', '');
        setFormStatus(document.getElementById('signupStatus'), '', '');
        if (successScreen) {
          successScreen.classList.add('is-hidden');
          successScreen.setAttribute('aria-hidden', 'true');
        }
        if (welcomeScreen) {
          welcomeScreen.classList.remove('is-hidden');
          welcomeScreen.removeAttribute('aria-hidden');
        }
      });
    }

    /* Init */
    syncDeckHeight();
    rest();
  })();
