/* Gatehouse local test page. Plain browser JavaScript, no build step.
 * Everything secret (master password, vault key, recovery key pair) stays in this page's memory.
 * The server only ever receives proofs and ciphertext, exactly like the real frontend will. */
(function () {
  'use strict';
  const GH = window.GH;
  const $ = (id) => document.getElementById(id);
  const state = { email: null, vaultKey: null, csrf: null, user: null, config: null, items: [], pending: null, recovery: null };

  // ---------- log ----------
  function log(text, kind = 'info') {
    const li = document.createElement('li');
    li.className = kind;
    li.textContent = `${new Date().toLocaleTimeString()}  ${text}`;
    $('log').prepend(li);
  }
  $('log-clear').onclick = () => ($('log').textContent = '');

  function el(tag, props = {}, children = []) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'onclick') n.onclick = v;
      else if (k === 'className') n.className = v;
      else n.setAttribute(k, v);
    }
    for (const c of [].concat(children)) n.append(c instanceof Node ? c : document.createTextNode(c == null ? '' : String(c)));
    return n;
  }

  // ---------- API ----------
  class ApiError extends Error {
    constructor(status, data) {
      super(`${status} ${data.code || ''} ${data.message || ''}`.trim());
      this.status = status;
      this.code = data.code;
      this.data = data;
    }
  }

  async function api(method, path, body) {
    const headers = { 'content-type': 'application/json' };
    if (state.csrf && method !== 'GET') headers['x-csrf-token'] = state.csrf;
    const res = await fetch('/api/v1' + path, { method, headers, credentials: 'same-origin', body: body === undefined ? undefined : JSON.stringify(body) });
    const data = res.status === 204 ? {} : await res.json().catch(() => ({}));
    if (data.csrfToken) state.csrf = data.csrfToken;
    log(`${method} ${path} → ${res.status}${data.code ? ' ' + data.code : ''}`, res.ok ? 'ok' : 'bad');
    if (!res.ok) throw new ApiError(res.status, data);
    return data;
  }

  /** Runs an action; if the server wants a fresh code check (SR-09), does one and tries again. */
  async function withStepUp(fn) {
    try {
      return await fn();
    } catch (e) {
      if (e.code !== 'STEP_UP_REQUIRED') throw e;
      log('Server asked for a fresh emailed-code check', 'warn');
      await stepUp();
      return fn();
    }
  }

  function busy(button, fn) {
    return async () => {
      button.disabled = true;
      try {
        await fn();
      } catch (e) {
        log(e instanceof ApiError ? `✗ ${e.message}${e.data.triesLeft !== undefined ? ` (${e.data.triesLeft} tries left)` : ''}${e.data.retryAfterSeconds ? ` (wait ${e.data.retryAfterSeconds}s)` : ''}` : `✗ ${e.message}`, 'bad');
      } finally {
        button.disabled = false;
      }
    };
  }

  function setSignedIn(user, vaultKey) {
    state.user = user;
    state.vaultKey = vaultKey;
    state.email = user ? user.email : null;
    $('who').textContent = user ? `${user.email}${user.role === 'admin' ? ' (admin)' : ''}${vaultKey ? '' : ' (vault locked)'}` : 'Signed out';
    $('who').className = user ? 'pill on' : 'pill';
    if (!user) {
      state.items = [];
      renderVault();
      $('v-trash').textContent = '';
    }
  }

  // ---------- dev inbox (DEV_INBOX=true) ----------
  // Stands in for the person opening their email. With the dev inbox off, the page asks instead.
  async function fromInbox(email, pattern, since) {
    for (let i = 0; i < 10; i++) {
      const res = await fetch('/api/v1/dev/inbox');
      if (res.status === 404) return null;
      const mails = await res.json();
      const m = mails.find((x) => x.to === email.toLowerCase() && pattern.test(x.text) && (!since || !since.includes(x.text)));
      if (m) return m.text.match(pattern)[1];
      await new Promise((r) => setTimeout(r, 400));
    }
    return null;
  }
  async function inboxTexts() {
    const res = await fetch('/api/v1/dev/inbox');
    return res.ok ? (await res.json()).map((m) => m.text) : [];
  }
  const CODE = /^\s+(\d{6})$/m;

  /** Asks for the emailed code, pre-filled from the dev inbox when it's on. */
  async function askCode(email, before, what) {
    const found = await fromInbox(email, CODE, before);
    if (found) log(`Code ${found} read from the dev inbox (a real person types it from their email)`);
    const code = window.prompt(`Enter the 6-digit code we emailed to ${email} to ${what}`, found || '');
    if (!code) throw new Error('No code entered');
    return code.trim();
  }

  async function stepUp() {
    const before = await inboxTexts();
    const sent = await api('POST', '/account/step-up/send');
    log(`Confirmation code sent to ${sent.sentTo}`);
    const code = await askCode(state.email, before, 'confirm this change');
    await api('POST', '/account/step-up/verify', { code });
    log('Code check done: sensitive actions allowed for 5 minutes', 'ok');
  }

  // ---------- 1. sign up ----------
  $('su-go').onclick = busy($('su-go'), async () => {
    const name = $('su-name').value.trim();
    const email = $('su-email').value.trim().toLowerCase();
    const password = $('su-pass').value;
    if (password.length < 12) throw new Error('Master password must be at least 12 characters');
    log(`Sign up ${email}`);
    await api('POST', '/signup/start', { email, name });
    let token = await fromInbox(email, /signup\/confirm\?token=([A-Za-z0-9_-]+)/);
    if (!token) {
      log('Dev inbox is off or empty (1 sign-up email a minute per address).', 'warn');
      token = window.prompt('Paste the token from the confirmation link (the part after token=)');
      if (!token) throw new Error('No token');
    }
    log('Confirmation link opened from the inbox');
    await api('POST', '/signup/verify', { token });
    log('Deriving the key from your master password (Argon2id, 64 MiB)…');
    const vaultKey = GH.randomBytes(32);
    const pw = await GH.passwordMaterial(password, null, state.config.kdfDefaults);
    const body = { token, salt: pw.salt, kdfParams: pw.kdfParams, authProof: pw.authProof, wrappedKeyPw: await GH.seal(pw.wrapKey, vaultKey) };
    if (state.config.recoveryPublicKey) {
      body.wrappedKeyCompany = await GH.companyWrap(state.config.recoveryPublicKey, vaultKey);
      log('Company recovery copy made');
    }
    const done = await api('POST', '/signup/complete', body);
    setSignedIn(done.user, vaultKey);
    $('si-email').value = email;
    log('Signed up and signed in. Try adding passwords to the vault.', 'ok');
    await refreshVault();
  });

  // ---------- 2. sign in ----------
  async function passwordStep(email, password) {
    const pre = await api('POST', '/auth/prelogin', { email });
    log('Deriving the key from your master password (Argon2id)…');
    const pw = await GH.passwordMaterial(password, pre.salt, pre.kdfParams);
    const before = await inboxTexts();
    const sent = await api('POST', '/auth/password', { email, authProof: pw.authProof });
    log(`Password accepted. A code was emailed to ${sent.sentTo} (valid ${sent.expiresInMinutes} minutes)`);
    return { pw, before };
  }

  async function codeStep(email, pw, code) {
    const done = await api('POST', '/auth/code', { code });
    const vaultKey = await GH.open(pw.wrapKey, done.vault.wrappedKeyPw);
    state.pending = null;
    setSignedIn(done.user, vaultKey);
    $('si-code-row').hidden = true;
    log('Signed in with password + emailed code; vault unlocked', 'ok');
    await refreshVault();
  }

  $('si-go').onclick = busy($('si-go'), async () => {
    const email = $('si-email').value.trim().toLowerCase();
    const { pw, before } = await passwordStep(email, $('si-pass').value);
    state.pending = { email, pw };
    $('si-code-row').hidden = false;
    $('si-code').value = '';
    $('si-code').focus();
    const found = await fromInbox(email, CODE, before);
    if (found) {
      $('si-code').value = found;
      log(`Code ${found} read from the dev inbox and filled in. Press "Confirm code".`);
    }
  });

  $('si-code-go').onclick = busy($('si-code-go'), async () => {
    if (!state.pending) throw new Error('Do the password step first');
    await codeStep(state.pending.email, state.pending.pw, $('si-code').value.trim());
  });

  $('si-resend').onclick = busy($('si-resend'), async () => {
    if (!state.pending) throw new Error('Do the password step first');
    const before = await inboxTexts();
    const sent = await api('POST', '/auth/code/resend');
    log(`New code sent to ${sent.sentTo}; the old one no longer works`);
    const found = await fromInbox(state.pending.email, CODE, before);
    if (found) $('si-code').value = found;
  });

  $('si-pwonly').onclick = busy($('si-pwonly'), async () => {
    const email = $('si-email').value.trim().toLowerCase();
    await passwordStep(email, $('si-pass').value);
    try {
      await api('GET', '/vault/items');
      log('✗ The vault opened with the password alone. This should never happen!', 'bad');
    } catch (e) {
      log(`As expected, the password alone opens nothing (${e.code})`, 'ok');
    }
    await api('POST', '/auth/logout').catch(() => undefined);
    state.csrf = null;
  });

  $('out-here').onclick = busy($('out-here'), async () => {
    await api('POST', '/auth/logout');
    state.csrf = null;
    setSignedIn(null, null);
  });
  $('out-all').onclick = busy($('out-all'), async () => {
    const r = await api('POST', '/auth/logout-all');
    log(`Ended ${r.ended} session(s)`, 'ok');
    state.csrf = null;
    setSignedIn(null, null);
  });

  // ---------- 3. forgot password: full recovery, approved by an admin ----------
  // This browser makes a one-off RSA key pair. Once an admin approves, the recovery-key service
  // re-encrypts the vault key to it; only this page can open it.
  $('rc-start').onclick = busy($('rc-start'), async () => {
    const email = $('rc-email').value.trim().toLowerCase();
    await api('POST', '/recovery/full/start', { email });
    let token = await fromInbox(email, /recover\/full\?token=([A-Za-z0-9_-]+)/);
    if (!token) {
      token = window.prompt('Paste the token from the recovery email (the part after token=)');
      if (!token) throw new Error('No token');
    }
    const pair = await crypto.subtle.generateKey({ name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, false, ['decrypt']);
    const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
    const req = await api('POST', '/recovery/full/verify', { token, recipientPublicKey: GH.b64.encode(spki) });
    state.recovery = { email, privateKey: pair.privateKey, recoveryToken: req.recoveryToken };
    log('Recovery requested. An admin must approve it (section 8, signed in as another admin), then press "Check and finish".', 'ok');
  });

  $('rc-finish').onclick = busy($('rc-finish'), async () => {
    const r = state.recovery;
    if (!r) throw new Error('Request a recovery first (in this same tab: the one-off key only lives here)');
    const st = await api('POST', '/recovery/full/status', { recoveryToken: r.recoveryToken });
    if (st.status !== 'approved') return log(`Recovery is ${st.status}${st.reason ? `: ${st.reason}` : ''}`, 'warn');
    const vaultKey = new Uint8Array(await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, r.privateKey, GH.b64.decode(st.rewrappedKey)));
    log('Vault key opened with the one-off key ✓', 'ok');
    const newPassword = $('rc-pass').value;
    if (newPassword.length < 12) throw new Error('New master password must be at least 12 characters');
    const pw = await GH.passwordMaterial(newPassword, null, st.kdfParams);
    await api('POST', '/recovery/full/complete', { recoveryToken: r.recoveryToken, salt: pw.salt, kdfParams: pw.kdfParams, authProof: pw.authProof, wrappedKeyPw: await GH.seal(pw.wrapKey, vaultKey) });
    state.recovery = null;
    state.csrf = null;
    setSignedIn(null, null);
    $('si-email').value = r.email;
    $('si-pass').value = newPassword;
    log('New master password set; every session ended. Sign in with it (section 2): your items must still be there.', 'ok');
  });

  // ---------- 4. vault ----------
  function renderVault() {
    const q = $('v-search').value.trim().toLowerCase();
    const list = $('v-list');
    list.textContent = '';
    const shown = state.items.filter((i) => !q || JSON.stringify(i.plain).toLowerCase().includes(q));
    if (!shown.length) list.append(el('p', { className: 'muted' }, state.vaultKey ? 'No items.' : 'Sign in to see your vault.'));
    for (const i of shown) {
      list.append(
        el('div', { className: 'item' }, [
          el('div', {}, [el('strong', {}, i.plain.site), ' ', el('span', { className: 'meta' }, `${i.plain.username} · `), el('span', { className: 'secret' }, i.plain.password)]),
          el('button', { className: 'small danger', onclick: busy(document.body, () => deleteItem(i.id)) }, 'Delete'),
        ]),
      );
    }
  }
  $('v-search').oninput = renderVault;

  async function refreshVault() {
    if (!state.vaultKey) return renderVault();
    const res = await api('GET', '/vault/items');
    state.items = await Promise.all(res.items.map(async (i) => ({ id: i.id, revision: i.revision, cipher: i.encryptedData, plain: JSON.parse(await GH.openText(state.vaultKey, i.encryptedData)) })));
    if (res.items[0]) log(`Server sent ciphertext like ${res.items[0].encryptedData.slice(0, 40)}…; decrypted here`);
    renderVault();
    await refreshTrash();
  }

  async function refreshTrash() {
    const trash = await api('GET', '/vault/trash');
    const box = $('v-trash');
    box.textContent = '';
    if (!trash.length) box.append(el('p', { className: 'muted' }, 'Empty.'));
    for (const t of trash) {
      const plain = JSON.parse(await GH.openText(state.vaultKey, t.encryptedData));
      box.append(
        el('div', { className: 'item' }, [
          el('div', {}, [el('strong', {}, plain.site), ' ', el('span', { className: 'meta' }, `deleted for good after ${new Date(t.purgeAfter).toLocaleDateString()}`)]),
          el('div', { className: 'row' }, [
            el('button', { className: 'small secondary', onclick: busy(document.body, async () => { await api('POST', `/vault/items/${t.id}/restore`); await refreshVault(); }) }, 'Restore'),
            el('button', { className: 'small danger', onclick: busy(document.body, async () => { await api('DELETE', `/vault/trash/${t.id}`); await refreshTrash(); }) }, 'Delete for good'),
          ]),
        ]),
      );
    }
  }

  $('v-add').onclick = busy($('v-add'), async () => {
    if (!state.vaultKey) throw new Error('Sign in first');
    const plain = { site: $('v-site').value.trim(), url: '', username: $('v-user').value.trim(), password: $('v-pass').value, notes: '' };
    if (!plain.site) throw new Error('Site is required');
    await api('POST', '/vault/items', { encryptedData: await GH.seal(state.vaultKey, JSON.stringify(plain)) });
    $('v-site').value = $('v-user').value = $('v-pass').value = '';
    await refreshVault();
  });

  async function deleteItem(id) {
    await api('DELETE', `/vault/items/${id}`);
    await refreshVault();
  }

  // ---------- 5. confirm it's you (step-up) ----------
  $('d-stepup').onclick = busy($('d-stepup'), stepUp);

  // ---------- 6. change password ----------
  $('cp-go').onclick = busy($('cp-go'), async () => {
    if (!state.vaultKey) throw new Error('Sign in first');
    const next = $('cp-new').value;
    if (next.length < 12) throw new Error('New master password must be at least 12 characters');
    const pre = await api('POST', '/auth/prelogin', { email: state.email });
    const current = await GH.passwordMaterial($('cp-old').value, pre.salt, pre.kdfParams);
    const fresh = await GH.passwordMaterial(next, null, state.config.kdfDefaults);
    const account = await api('GET', '/account');
    const body = { currentAuthProof: current.authProof, salt: fresh.salt, kdfParams: fresh.kdfParams, authProof: fresh.authProof, wrappedKeyPw: await GH.seal(fresh.wrapKey, state.vaultKey) };
    if (account.needsCompanyCopy && state.config.recoveryPublicKey) {
      body.wrappedKeyCompany = await GH.companyWrap(state.config.recoveryPublicKey, state.vaultKey);
      log('Adding the missing company recovery copy as well');
    }
    const r = await withStepUp(() => api('POST', '/account/password', body));
    log(`Master password changed; ${r.otherSessionsEnded} other session(s) ended`, 'ok');
    $('si-pass').value = next;
  });

  // ---------- 7. sessions and activity ----------
  function table(headers, rows) {
    return el('table', {}, [el('tr', {}, headers.map((h) => el('th', {}, h))), ...rows.map((r) => el('tr', {}, r.map((c) => el('td', {}, c))))]);
  }
  $('a-sessions').onclick = busy($('a-sessions'), async () => {
    const rows = await api('GET', '/account/sessions');
    $('a-out').replaceChildren(table(['', 'Last seen', 'IP', 'Browser'], rows.map((s) => [s.current ? 'this one' : '', new Date(s.lastSeenAt).toLocaleString(), s.ip || '', (s.userAgent || '').slice(0, 60)])));
  });
  $('a-activity').onclick = busy($('a-activity'), async () => {
    const res = await api('GET', '/account/activity');
    $('a-out').replaceChildren(table(['When', 'What', 'Device / IP'], res.items.map((a) => [new Date(a.at).toLocaleString(), a.label + (a.byAdmin ? ' (admin)' : ''), a.device || a.ip || ''])));
  });

  // ---------- 8. admin ----------
  $('ad-users').onclick = busy($('ad-users'), async function listUsers() {
    const res = await api('GET', '/admin/users?pageSize=50');
    const rows = res.items.map((u) => [
      u.email,
      `${u.role} · ${u.status}`,
      String(u.activeSessions),
      el('div', { className: 'row' }, [
        el('button', { className: 'small secondary', onclick: busy(document.body, async () => {
          await withStepUp(() => api('PATCH', `/admin/users/${u.id}`, { active: !u.active }));
          await listUsers();
        }) }, u.active ? 'Disable' : 'Enable'),
        el('button', { className: 'small secondary', onclick: busy(document.body, async () => {
          await withStepUp(() => api('POST', `/admin/users/${u.id}/unlock`));
          await listUsers();
        }) }, 'Unlock'),
      ]),
    ]);
    $('ad-out').replaceChildren(table(['Email', 'Role · status', 'Sessions', ''], rows));
  });
  $('ad-recoveries').onclick = busy($('ad-recoveries'), async function listRecoveries() {
    const rows = await api('GET', '/admin/recoveries');
    $('ad-out').replaceChildren(
      rows.length
        ? table(['Who', 'Requested', 'IP', ''], rows.map((r) => [r.email, new Date(r.createdAt).toLocaleString(), r.ip || '', el('div', { className: 'row' }, [
            el('button', { className: 'small secondary', onclick: busy(document.body, async () => { await withStepUp(() => api('POST', `/admin/recoveries/${r.id}/approve`)); await listRecoveries(); }) }, 'Approve'),
            el('button', { className: 'small danger', onclick: busy(document.body, async () => { await withStepUp(() => api('POST', `/admin/recoveries/${r.id}/reject`, { reason: window.prompt('Reason (shown to them)') || undefined })); await listRecoveries(); }) }, 'Reject'),
          ])]))
        : el('p', { className: 'muted' }, 'No recoveries waiting.'),
    );
  });
  $('ad-audit').onclick = busy($('ad-audit'), async () => {
    const res = await api('GET', '/admin/audit?pageSize=20');
    $('ad-out').replaceChildren(table(['When', 'Event', 'Who', 'By'], res.items.map((a) => [new Date(a.createdAt).toLocaleTimeString(), a.event, a.userEmail || '', a.actorEmail || ''])));
  });

  // ---------- start ----------
  (async () => {
    try {
      state.config = await api('GET', '/config');
      $('su-email').placeholder = `you@${state.config.allowedEmailDomains[0]}`;
      log(`Backend ready. Allowed email domain: ${state.config.allowedEmailDomains.join(', ')}. Company recovery key: ${state.config.recoveryPublicKey ? 'set up' : 'not set up'}.`);
    } catch (e) {
      log(`Can't reach the backend: ${e.message}`, 'bad');
    }
    try {
      const s = await fetch('/api/v1/auth/session', { credentials: 'same-origin' });
      if (s.ok) {
        const data = await s.json();
        state.csrf = data.csrfToken;
        if (data.stage === 'partial') log('A sign-in was waiting for its emailed code: sign in again.', 'warn');
        if (data.stage === 'full') {
          setSignedIn(data.user, null);
          log('Still signed in from before, but the vault key is only kept in memory: sign in again to unlock the vault.', 'warn');
        }
      }
    } catch {
      /* not signed in */
    }
    renderVault();
  })();
})();
