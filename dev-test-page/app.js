/* Gatehouse local test page. Plain browser JavaScript, no build step.
 * Everything secret (master password, vault key, passkey PRF output) stays in this page's memory.
 * The server only ever receives proofs and ciphertext, exactly like the real frontend will. */
(function () {
  'use strict';
  const { startRegistration, startAuthentication, browserSupportsWebAuthn } = window.SimpleWebAuthnBrowser;
  const GH = window.GH;
  const $ = (id) => document.getElementById(id);
  const state = { email: null, vaultKey: null, csrf: null, user: null, config: null, items: [] };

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

  /** Runs an action; if the server wants a fresh Face ID check (SR-09), does one and tries again. */
  async function withStepUp(fn) {
    try {
      return await fn();
    } catch (e) {
      if (e.code !== 'STEP_UP_REQUIRED') throw e;
      log('Server asked for a fresh Windows Hello check', 'warn');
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
        log(e instanceof ApiError ? `✗ ${e.message}` : `✗ ${e.name === 'NotAllowedError' ? 'Windows Hello was cancelled or timed out' : e.message}`, 'bad');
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

  // ---------- passkeys / PRF ----------
  // The PRF output must never reach the server. It's removed from every response before sending.
  function stripExtensions(resp) {
    return { ...resp, clientExtensionResults: {} };
  }

  const fallbackKeyName = (credentialId) => `gh-test-prf-fallback:${credentialId}`;
  function saveFallbackKey(credentialId, key) {
    try {
      localStorage.setItem(fallbackKeyName(credentialId), GH.b64.encode(key));
    } catch {
      /* storage unavailable: recovery won't work in this browser */
    }
  }
  function loadFallbackKey(credentialId) {
    try {
      const v = localStorage.getItem(fallbackKeyName(credentialId));
      return v ? GH.b64.decode(v) : null;
    } catch {
      return null;
    }
  }

  async function withPrf(optionsJSON) {
    return { ...optionsJSON, extensions: { ...(optionsJSON.extensions || {}), prf: { eval: { first: await GH.prfSalt() } } } };
  }

  /** Registers this device's passkey and its backup of the vault key (SR-10). */
  async function registerPasskey(deviceName, vaultKey) {
    const options = await api('POST', '/passkeys/register/options', { deviceName });
    log('Windows Hello: register this device…');
    const reg = await startRegistration({ optionsJSON: await withPrf(options) });
    const prf = reg.clientExtensionResults && reg.clientExtensionResults.prf;
    let wrapKey;
    if (prf && prf.results && prf.results.first) {
      wrapKey = await GH.passkeyWrapKey(prf.results.first);
      log('PRF: the passkey gave a key for the vault backup ✓', 'ok');
    } else {
      // Many authenticators only give PRF output on sign-in, not at registration. The real frontend should
      // then do one sign-in with PRF and save the backup afterwards. For this test page: a local test-only key.
      wrapKey = GH.randomBytes(32);
      saveFallbackKey(reg.id, wrapKey);
      log(
        prf && prf.enabled
          ? 'PRF is supported but gave no key at registration. Using a test-only key kept in this browser, so Face ID recovery works here only.'
          : 'PRF is not supported by this browser/authenticator. Using a test-only key kept in this browser, so Face ID recovery works here only.',
        'warn',
      );
    }
    const done = await api('POST', '/passkeys/register/verify', {
      response: stripExtensions(reg),
      deviceName,
      wrappedKeyPasskey: await GH.seal(wrapKey, vaultKey),
    });
    log(`Device "${done.passkey.deviceName}" registered`, 'ok');
  }

  async function stepUp() {
    const options = await api('POST', '/account/step-up/options');
    log('Windows Hello: confirm it is you…');
    const resp = await startAuthentication({ optionsJSON: options });
    await api('POST', '/account/step-up/verify', { response: stripExtensions(resp) });
    log('Face ID check done: sensitive actions allowed for 5 minutes', 'ok');
  }

  // ---------- 1. sign up ----------
  async function waitForLink(email) {
    for (let i = 0; i < 10; i++) {
      const res = await fetch('/api/v1/dev/inbox');
      if (res.status === 404) throw new Error('The dev inbox is off. Set DEV_INBOX=true in .env and restart, or paste the link token when asked.');
      const mails = await res.json();
      const m = mails.find((x) => x.to === email.toLowerCase() && /token=/.test(x.text));
      if (m) return m.text.match(/token=([A-Za-z0-9_-]+)/)[1];
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error('No confirmation email found (cooldown: 1 sign-up email a minute per address).');
  }

  $('su-go').onclick = busy($('su-go'), async () => {
    const name = $('su-name').value.trim();
    const email = $('su-email').value.trim().toLowerCase();
    const password = $('su-pass').value;
    if (password.length < 12) throw new Error('Master password must be at least 12 characters');
    log(`Sign up ${email}`);
    await api('POST', '/signup/start', { email, name });
    let token;
    try {
      token = await waitForLink(email);
    } catch (e) {
      log(e.message, 'warn');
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
    await registerPasskey($('su-device').value.trim() || 'This PC', vaultKey);
    setSignedIn({ ...done.user, role: 'staff' }, vaultKey);
    $('si-email').value = email;
    log('Signed up and signed in. Try adding passwords to the vault.', 'ok');
    await refreshVault();
  });

  // ---------- 2. sign in ----------
  async function passwordStep(email, password) {
    const pre = await api('POST', '/auth/prelogin', { email });
    log('Deriving the key from your master password (Argon2id)…');
    const pw = await GH.passwordMaterial(password, pre.salt, pre.kdfParams);
    await api('POST', '/auth/password', { email, authProof: pw.authProof });
    return pw;
  }

  $('si-go').onclick = busy($('si-go'), async () => {
    const email = $('si-email').value.trim().toLowerCase();
    const pw = await passwordStep(email, $('si-pass').value);
    log('Password accepted. Now Windows Hello…');
    const options = await api('POST', '/auth/passkey/options');
    const resp = await startAuthentication({ optionsJSON: options });
    const done = await api('POST', '/auth/passkey', { response: stripExtensions(resp) });
    const vaultKey = await GH.open(pw.wrapKey, done.vault.wrappedKeyPw);
    setSignedIn(done.user, vaultKey);
    log('Signed in with password + Windows Hello; vault unlocked', 'ok');
    await refreshVault();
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

  // ---------- 3. recovery ----------
  $('rc-go').onclick = busy($('rc-go'), async () => {
    const newPassword = $('rc-pass').value;
    if (newPassword.length < 12) throw new Error('New master password must be at least 12 characters');
    const options = await api('POST', '/recovery/passkey/options');
    log('Windows Hello: pick your passkey…');
    const resp = await startAuthentication({ optionsJSON: await withPrf(options) });
    const prf = resp.clientExtensionResults && resp.clientExtensionResults.prf;
    const fallback = loadFallbackKey(resp.id);
    const wrapKey = fallback || (prf && prf.results && prf.results.first ? await GH.passkeyWrapKey(prf.results.first) : null);
    if (!wrapKey) throw new Error('This passkey gave no PRF key and this browser has no test key for it, so the backup cannot be opened here.');
    const verified = await api('POST', '/recovery/passkey/verify', { response: stripExtensions(resp) });
    const vaultKey = await GH.open(wrapKey, verified.wrappedKeyPasskey);
    log(`Backup of the vault key opened for ${verified.email}`, 'ok');
    const pw = await GH.passwordMaterial(newPassword, null, verified.kdfParams);
    await api('POST', '/recovery/complete', {
      recoveryToken: verified.recoveryToken,
      salt: pw.salt,
      kdfParams: pw.kdfParams,
      authProof: pw.authProof,
      wrappedKeyPw: await GH.seal(pw.wrapKey, vaultKey),
    });
    log('New master password set. All sessions were ended. Signing in with it…', 'ok');
    state.csrf = null;
    $('si-email').value = verified.email;
    $('si-pass').value = newPassword;
    $('si-go').click();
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

  // ---------- 5. devices ----------
  async function listDevices() {
    const devices = await api('GET', '/passkeys');
    const out = $('d-out');
    out.textContent = '';
    for (const d of devices) {
      out.append(
        el('div', { className: 'item' }, [
          el('div', {}, [el('strong', {}, d.deviceName), ' ', el('span', { className: 'meta' }, `added ${new Date(d.createdAt).toLocaleString()}`)]),
          el('div', { className: 'row' }, [
            el('button', { className: 'small secondary', onclick: busy(document.body, async () => {
              const name = window.prompt('New device name', d.deviceName);
              if (name) { await api('PATCH', `/passkeys/${d.id}`, { deviceName: name }); await listDevices(); }
            }) }, 'Rename'),
            el('button', { className: 'small danger', onclick: busy(document.body, async () => {
              await withStepUp(() => api('DELETE', `/passkeys/${d.id}`));
              await listDevices();
            }) }, 'Remove'),
          ]),
        ]),
      );
    }
  }
  $('d-list').onclick = busy($('d-list'), listDevices);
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
      String(u.devices),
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
    $('ad-out').replaceChildren(table(['Email', 'Role · status', 'Devices', ''], rows));
  });
  $('ad-audit').onclick = busy($('ad-audit'), async () => {
    const res = await api('GET', '/admin/audit?pageSize=20');
    $('ad-out').replaceChildren(table(['When', 'Event', 'Who', 'By'], res.items.map((a) => [new Date(a.createdAt).toLocaleTimeString(), a.event, a.userEmail || '', a.actorEmail || ''])));
  });

  // ---------- start ----------
  (async () => {
    if (!browserSupportsWebAuthn()) log('This browser does not support passkeys. Use Chrome or Edge.', 'bad');
    if (location.hostname !== 'localhost') log(`Open this page as http://localhost:${location.port || 80}/dev-test/ (not ${location.hostname}): passkeys are tied to "localhost".`, 'warn');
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
