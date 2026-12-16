(function () {
  'use strict';

  const API_V1 = '/v1';
  const API_NEW = '/api';
  const STORAGE_LANG_KEY = 'aegis_workbench_lang';

  const I18N = {
    vi: {
      pageTitle: 'AegisLedger — Production Double-Entry & Fintech Workbench',
      subtitle: 'Double-Entry Ledger · Two-Phase Holds · Transactional Outbox · SHA-256 Hash Chain',
      healthChecking: 'Đang kiểm tra...',
      healthConnected: (ms) => `Kết nối Postgres (${ms}ms)`,
      healthDisconnected: 'Mất kết nối DB',
      totalDebits: 'Σ NỢ (DEBIT)',
      totalCredits: 'Σ CÓ (CREDIT)',
      balanced: 'Σ DEBIT = Σ CREDIT · BALANCED',
      imbalanced: 'CẢNH BÁO · IMBALANCED',
      syncBtn: '↻ Đồng bộ',
      tabOverview: '1. Tổng quan & Tài khoản',
      tabDoubleEntry: '2. Sổ kép & Idempotency',
      tabHolds: '3. Two-Phase Hold Lab',
      tabChaos: '4. Chaos & Race Lab',
      tabConsole: '5. Audit · Outbox · Đối soát',
      kpiAccounts: 'Tài khoản hoạt động',
      kpiHeld: 'Tổng tiền đang Hold',
      kpiOutbox: 'Outbox Pending',
      kpiAudit: 'Audit Chain Integrity',
      flowTitle: 'Sơ đồ Dòng tiền & Ký quỹ Trực quan (Live SVG)',
      flowDesc: 'Hiển thị tức thời dòng tiền đã hạch toán (nét liền) và số tiền đang Hold (nét đứt) giữa các tài khoản.',
      legSettled: 'Bút toán đã ghi sổ',
      legHold: 'Hold đang khóa',
      sec1Title: 'Quản lý Tài khoản (Posted / Held / Available Balance)',
      sec1Desc: 'Mọi tài khoản đều giữ bất biến: Available = Posted − Held ≥ 0. Bấm "Sao kê T-Account" để xem sổ chữ T chi tiết.',
      seedDemoBtn: '⚡ Khởi tạo 4 Tài khoản Mẫu (1-Click)',
      lblCode: 'Mã TK',
      lblAccName: 'Tên tài khoản',
      lblType: 'Loại',
      lblCurrency: 'Tiền tệ',
      lblInitial: 'Số dư đầu (minor)',
      lblAllowNeg: 'Cho phép thấu chi',
      createAccBtn: '+ Tạo Tài khoản',
      thCode: 'Mã',
      thName: 'Tên tài khoản',
      thType: 'Loại',
      thPosted: 'Posted Balance',
      thHeld: 'Held Balance',
      thAvailable: 'Available Balance',
      thStatus: 'Trạng thái',
      thActions: 'Thao tác',
      noAccounts: 'Chưa có tài khoản nào. Hãy bấm "Khởi tạo 4 Tài khoản Mẫu (1-Click)" để bắt đầu.',
      getBalanceBtn: 'Balance',
      tAccountBtn: 'Sao kê T-Account',
      sec2Title: 'Trình Tạo Giao dịch Ghi sổ kép & Bộ Test Idempotency',
      sec2Desc: 'Tạo bút toán nhiều chân, bắn 4 kịch bản mẫu/lỗi và kiểm chứng Replay + Payload Conflict (409).',
      presetsLbl: 'Preset nhanh:',
      preset2Leg: '⇄ P2P 2 chân ($100)',
      preset3Leg: '✂ Payment + Fee 3 chân ($100)',
      faultUnbalanced: '⚠ Lỗi lệch sổ (422)',
      faultOverdraft: '⚠ Lỗi thiếu số dư (422)',
      faultNegative: 'Số âm',
      faultCurrency: 'Khác tiền tệ',
      lblTxDesc: 'Mô tả giao dịch',
      lblIdempKey: 'Header Idempotency-Key',
      newUuidBtn: 'Tạo UUID',
      addLegBtn: '+ Thêm chân bút toán',
      postTxBtn: 'Ghi sổ Giao dịch →',
      legAmountPlaceholder: 'Số tiền (minor)',
      legMemoPlaceholder: 'Diễn giải (tùy chọn)',
      builderChip: (d, c) => `Nợ: ${d} | Có: ${c}`,
      idempBadge: 'Idempotency Verification Lab',
      idempEmptyHint: 'Gửi 1 giao dịch thành công để mở khóa nút Replay & Conflict (409).',
      idempLastSummary: (key, txId) => `Key: <code class="mono">${escapeHtml(key)}</code> · TxID: <code class="mono">${escapeHtml(txId)}</code>`,
      replayBtn: '↻ Replay cùng Idempotency-Key',
      conflictBtn: '⚡ Conflict khác Payload (409)',
      sec5Title: 'Sổ cái Bút toán (Append-Only) & Đảo Bút toán',
      sec5Desc: 'Xem nhật ký giao dịch bất biến, phát hành bút toán đảo và kiểm chứng chặn Double Reversal.',
      refreshJournalBtn: '↻ Tải lại Sổ cái',
      noTxs: 'Chưa có giao dịch nào được ghi nhận.',
      btnReverse: '↩ Đảo giao dịch',
      btnReverseAgain: '⚡ Test Double Reversal',
      btnReverseReversal: '⚡ Test Đảo bút toán đảo',
      holdTitle: 'Two-Phase Commit Lab (Hold / Capture / Void)',
      holdDesc: 'Đóng băng số dư khả dụng (Available -> Held), thực hiện Full/Partial Capture (tự động hoàn phần dư) hoặc Void giải phóng tức thì.',
      refreshHoldsBtn: '↻ Tải lại Holds',
      lblHoldSrc: 'Tài khoản Nguồn (Bị Hold)',
      lblHoldDst: 'Tài khoản Đích (Tùy chọn lúc Hold)',
      lblHoldAmt: 'Số tiền (minor)',
      lblHoldExp: 'Hết hạn (phút)',
      lblHoldDesc: 'Mô tả lệnh Hold',
      btnPlaceHold: '🔒 Place Hold (2PC Phase 1)',
      filterStatusLbl: 'Lọc trạng thái:',
      noHolds: 'Chưa có Hold nào. Hãy tạo Hold phía trên để thử Capture (Full / Partial) và Void.',
      sec4Title: 'Chaos & Race Condition Lab (Promise.all Live Stress)',
      sec4Desc: 'Bắn 2 đến 15 HTTP requests đồng thời qua Promise.all theo 4 kịch bản tranh chấp để kiểm chứng khóa bi quan và bất biến dòng tiền.',
      lblSrcAcc: 'Tài khoản Nguồn',
      lblDstAcc: 'Tài khoản Đích',
      lblConcAmt: 'Số tiền / Req (minor)',
      lblConcCount: 'Số Request (2–15)',
      btnDoubleSpend: '🔥 1. Double-Spend Attack (N rút vượt số dư)',
      btnIdempStorm: '🌩 2. Idempotency Retry Storm (Cùng 1 Key)',
      btnDeadlock: '🔀 3. Cross-Transfer Deadlock (A ↔ B)',
      btnHoldRace: '⚔ 4. Concurrent Capture vs Void (Cùng Hold)',
      auditTitle: 'A. Chuỗi Băm Kiểm toán Tamper-Evident (SHA-256)',
      auditDesc: 'Kiểm tra tính liên kết chuỗi prev_hash → entry_hash của mọi giao dịch ghi sổ để phát hiện sửa đổi trái phép.',
      btnVerifyAudit: '🔍 Verify Hash Chain',
      auditHint: 'Bấm "Verify Hash Chain" để kiểm chứng toàn bộ chuỗi SHA-256.',
      outboxTitle: 'B. Transactional Outbox & Relay Worker (SKIP LOCKED)',
      outboxDesc: 'Sự kiện domain được ghi cùng PostgreSQL transaction với bút toán. Bấm Flush Relay để publish sang message bus.',
      btnFlushOutbox: '⚡ Flush Relay',
      noOutbox: 'Chưa có outbox event nào.',
      recTitle: 'C. Balance Snapshots & Đối soát Kế toán 3 Tầng',
      recDesc: 'Chốt snapshot nhất quán và chạy job kiểm tra 3 bất biến: Σ Debit=Credit, Account Posted=Entries, Account Held=Active Holds.',
      btnSnapshot: '📸 Chốt Balance Snapshot',
      btnRunRec: '🛡️ Run Reconciliation',
      recHint: 'Bấm "Run Reconciliation" để đối soát toàn bộ 3 tầng bất biến kế toán.',
      subRecRuns: 'Lịch sử Reconciliation Runs',
      subSnapshots: 'Balance Snapshots gần nhất',
      sec6Title: '6. API Inspector & cURL Drawer',
      sec6Desc: 'Log request/response thời gian thực kèm Copy cURL 1 chạm',
      copyCurlBtn: '📋 Copy cURL',
      copiedBtn: '✓ Đã copy!',
      clearBtn: 'Xóa',
      inspectorEmpty: 'Thực hiện thao tác bất kỳ bên trái để soi Request/Response JSON & cURL.',
      historyTitle: 'Lịch sử API Calls',
      drawerTag: 'SAO KÊ T-ACCOUNT STATEMENT',
      distinctAccountsAlert: 'Vui lòng chọn 2 tài khoản Nguồn và Đích khác nhau.',
      preset2Desc: 'Chuyển tiền P2P: User A -> User B ($100.00)',
      preset3Desc: 'Chuyển tiền kèm tách phí sàn 2% ($100.00)',
    },
    en: {
      pageTitle: 'AegisLedger — Production Double-Entry & Fintech Workbench',
      subtitle: 'Double-Entry Ledger · Two-Phase Holds · Transactional Outbox · SHA-256 Hash Chain',
      healthChecking: 'Checking...',
      healthConnected: (ms) => `Postgres Connected (${ms}ms)`,
      healthDisconnected: 'DB Disconnected',
      totalDebits: 'Σ DEBITS',
      totalCredits: 'Σ CREDITS',
      balanced: 'Σ DEBIT = Σ CREDIT · BALANCED',
      imbalanced: 'WARNING · IMBALANCED',
      syncBtn: '↻ Sync State',
      tabOverview: '1. Overview & Accounts',
      tabDoubleEntry: '2. Double-Entry & Idempotency',
      tabHolds: '3. Two-Phase Hold Lab',
      tabChaos: '4. Chaos & Race Lab',
      tabConsole: '5. Audit · Outbox · Reconciliation',
      kpiAccounts: 'Active Accounts',
      kpiHeld: 'Total Funds Held',
      kpiOutbox: 'Outbox Pending',
      kpiAudit: 'Audit Chain Integrity',
      flowTitle: 'Live Account Money Flow & Hold Escrow Topology (SVG)',
      flowDesc: 'Live visualization of settled double-entry volume (solid arcs) and active 2PC held locks (dashed amber arcs).',
      legSettled: 'Settled Transfer Volume',
      legHold: 'Active 2PC Hold Lock',
      sec1Title: 'Chart of Accounts (Posted / Held / Available Balance)',
      sec1Desc: 'Strictly enforces Available = Posted − Held ≥ 0. Open "T-Account Statement" on any row to audit Debit/Credit legs.',
      seedDemoBtn: '⚡ Seed 4 Demo Accounts (1-Click)',
      lblCode: 'Code',
      lblAccName: 'Account Name',
      lblType: 'Type',
      lblCurrency: 'Currency',
      lblInitial: 'Initial (minor)',
      lblAllowNeg: 'Allow Overdraft',
      createAccBtn: '+ Create Account',
      thCode: 'Code',
      thName: 'Account Name',
      thType: 'Type',
      thPosted: 'Posted Balance',
      thHeld: 'Held Balance',
      thAvailable: 'Available Balance',
      thStatus: 'Status',
      thActions: 'Actions',
      noAccounts: 'No accounts yet. Click "Seed 4 Demo Accounts (1-Click)" to start.',
      getBalanceBtn: 'Balance',
      tAccountBtn: 'T-Account Statement',
      sec2Title: 'Double-Entry Transaction Builder & Idempotency Lab',
      sec2Desc: 'Build multi-leg entries, fire 4 preset/fault cases, and verify Idempotency Replay & Payload Conflict (409).',
      presetsLbl: 'Quick Presets:',
      preset2Leg: '⇄ P2P 2-Leg ($100)',
      preset3Leg: '✂ Payment + 2% Fee 3-Leg ($100)',
      faultUnbalanced: '⚠ Error: Unbalanced 422',
      faultOverdraft: '⚠ Error: Insufficient Funds 422',
      faultNegative: 'Negative Amount',
      faultCurrency: 'Currency Mismatch',
      lblTxDesc: 'Transaction Description',
      lblIdempKey: 'Idempotency-Key Header',
      newUuidBtn: 'New UUID',
      addLegBtn: '+ Add Entry Leg',
      postTxBtn: 'Post Transaction →',
      legAmountPlaceholder: 'Amount (minor)',
      legMemoPlaceholder: 'Memo (optional)',
      builderChip: (d, c) => `Debits: ${d} | Credits: ${c}`,
      idempBadge: 'Idempotency Verification Lab',
      idempEmptyHint: 'Post 1 valid transaction above to unlock Replay & Conflict (409) buttons.',
      idempLastSummary: (key, txId) => `Key: <code class="mono">${escapeHtml(key)}</code> · TxID: <code class="mono">${escapeHtml(txId)}</code>`,
      replayBtn: '↻ Replay Same Idempotency-Key',
      conflictBtn: '⚡ Mutated Payload Conflict (409)',
      sec5Title: 'Append-Only Transaction Journal & Reversal Lab',
      sec5Desc: 'Inspect immutable ledger entries, issue mirror reversals, and verify Double-Reversal protection.',
      refreshJournalBtn: '↻ Refresh Journal',
      noTxs: 'No transactions posted yet.',
      btnReverse: '↩ Reverse Tx',
      btnReverseAgain: '⚡ Test Double Reversal',
      btnReverseReversal: '⚡ Test Reverse a Reversal',
      holdTitle: 'Two-Phase Commit Lab (Hold / Capture / Void)',
      holdDesc: 'Lock available funds (Available -> Held), execute Full or Partial Capture (releasing excess), or Void immediately.',
      refreshHoldsBtn: '↻ Refresh Holds',
      lblHoldSrc: 'Source Account (Held)',
      lblHoldDst: 'Destination Account (Optional at Hold)',
      lblHoldAmt: 'Hold Amount (minor)',
      lblHoldExp: 'Expires (mins)',
      lblHoldDesc: 'Hold Description',
      btnPlaceHold: '🔒 Place Hold (2PC Phase 1)',
      filterStatusLbl: 'Filter Status:',
      noHolds: 'No holds yet. Place a hold above to test Full/Partial Capture and Void.',
      sec4Title: 'Chaos & Race Condition Lab (Promise.all Live Stress)',
      sec4Desc: 'Fire 2 to 15 concurrent HTTP requests via Promise.all across 4 race scenarios to verify pessimistic locks & invariants.',
      lblSrcAcc: 'Source Account',
      lblDstAcc: 'Destination Account',
      lblConcAmt: 'Amount / Req (minor)',
      lblConcCount: 'Parallel Requests (2–15)',
      btnDoubleSpend: '🔥 1. Double-Spend Attack (N Concurrent Debits)',
      btnIdempStorm: '🌩 2. Idempotency Retry Storm (Shared Key)',
      btnDeadlock: '🔀 3. Cross-Transfer Deadlock (A ↔ B)',
      btnHoldRace: '⚔ 4. Concurrent Capture vs Void (Same Hold)',
      auditTitle: 'A. Tamper-Evident Audit Hash Chain (SHA-256)',
      auditDesc: 'Walk prev_hash → entry_hash across every committed transaction to prove zero direct DB tampering.',
      btnVerifyAudit: '🔍 Verify Hash Chain',
      auditHint: 'Click "Verify Hash Chain" to verify the cryptographic SHA-256 chain.',
      outboxTitle: 'B. Transactional Outbox & Relay Worker (SKIP LOCKED)',
      outboxDesc: 'Domain events written atomically inside the ledger DB transaction. Click Flush Relay to publish pending events.',
      btnFlushOutbox: '⚡ Flush Relay',
      noOutbox: 'No outbox events found.',
      recTitle: 'C. Balance Snapshots & 3-Invariant Reconciliation Console',
      recDesc: 'Capture consistent snapshots and verify: Σ Debit=Credit, Account Posted=Entries, Account Held=Active Holds.',
      btnSnapshot: '📸 Capture Balance Snapshot',
      btnRunRec: '🛡️ Run Reconciliation',
      recHint: 'Click "Run Reconciliation" to verify all 3 accounting invariants.',
      subRecRuns: 'Reconciliation Run History',
      subSnapshots: 'Recent Balance Snapshots',
      sec6Title: '6. API Inspector & cURL Drawer',
      sec6Desc: 'Live request/response payloads with 1-click Copy cURL',
      copyCurlBtn: '📋 Copy cURL',
      copiedBtn: '✓ Copied!',
      clearBtn: 'Clear',
      inspectorEmpty: 'Trigger any action on the left to inspect live JSON payloads & Copy cURL.',
      historyTitle: 'API Call History',
      drawerTag: 'T-ACCOUNT STATEMENT',
      distinctAccountsAlert: 'Please choose two distinct Source and Destination accounts.',
      preset2Desc: 'P2P Transfer: User A -> User B ($100.00)',
      preset3Desc: 'P2P Transfer with 2% Platform Fee Split ($100.00)',
    },
  };

  const state = {
    lang: localStorage.getItem(STORAGE_LANG_KEY) === 'en' ? 'en' : 'vi',
    activeTab: 'overview',
    accounts: [],
    transactions: [],
    holds: [],
    outboxEvents: [],
    snapshots: [],
    reconciliationRuns: [],
    lastAuditVerify: null,
    lastReconciliation: null,
    lastRelayResult: null,
    lastConcResult: null,
    lastPostedTx: null,
    lastHealth: null,
    lastLedgerTotals: { totalDebits: '0', totalCredits: '0', isBalanced: true },
    logs: [],
    activeLogId: null,
    drawerAccountId: null,
  };

  function t(key, ...args) {
    const dict = I18N[state.lang] || I18N.vi;
    const val = dict[key];
    return typeof val === 'function' ? val(...args) : val ?? key;
  }

  function uuid() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatMinorUnits(minorStr, currency = 'USD') {
    const decimals = currency === 'JPY' ? 0 : currency === 'BHD' || currency === 'KWD' ? 3 : 2;
    try {
      const val = BigInt(minorStr || '0');
      if (decimals === 0) return val.toString();
      const neg = val < 0n;
      const abs = neg ? -val : val;
      const div = 10n ** BigInt(decimals);
      const whole = abs / div;
      const frac = (abs % div).toString().padStart(decimals, '0');
      return `${neg ? '-' : ''}${whole}.${frac}`;
    } catch {
      return String(minorStr ?? '0');
    }
  }

  function accountLabel(id) {
    const acc = state.accounts.find((a) => a.accountId === id);
    return acc ? `${acc.code} (${acc.currency})` : id;
  }

  // --- Tabs & Language ---
  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      const isAct = btn.getAttribute('data-tab') === tabName;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-selected', String(isAct));
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `panel-${tabName}`);
    });
  }

  function applyLanguage() {
    document.documentElement.lang = state.lang;
    document.title = t('pageTitle');
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (key && typeof (I18N[state.lang] || I18N.vi)[key] === 'string') {
        el.textContent = (I18N[state.lang] || I18N.vi)[key];
      }
    });
    document.getElementById('btn-lang-vi').classList.toggle('active', state.lang === 'vi');
    document.getElementById('btn-lang-en').classList.toggle('active', state.lang === 'en');
    renderAll();
  }

  function setLanguage(lang) {
    state.lang = lang === 'en' ? 'en' : 'vi';
    localStorage.setItem(STORAGE_LANG_KEY, state.lang);
    applyLanguage();
  }

  // --- Tracked HTTP Fetch + Inspector ---
  async function apiRequest(method, url, body = null, headers = {}, options = {}) {
    const reqHeaders = { ...headers };
    if (body !== null) {
      reqHeaders['Content-Type'] = 'application/json';
    }

    const start = performance.now();
    let status = 0;
    let resData = null;

    try {
      const res = await fetch(url, {
        method,
        headers: reqHeaders,
        body: body !== null ? JSON.stringify(body) : undefined,
      });
      status = res.status;
      const text = await res.text();
      try {
        resData = text ? JSON.parse(text) : null;
      } catch {
        resData = { raw: text };
      }
    } catch (err) {
      status = 0;
      resData = { error: { code: 'NETWORK_ERROR', message: err.message } };
    }

    const latencyMs = Math.max(1, Math.round(performance.now() - start));

    if (!options.silentLog) {
      const entry = {
        id: uuid(),
        time: new Date().toLocaleTimeString(),
        method,
        url,
        headers: reqHeaders,
        requestBody: body,
        status,
        latencyMs,
        responseBody: resData,
      };
      state.logs.unshift(entry);
      if (state.logs.length > 80) state.logs.pop();
      state.activeLogId = entry.id;
      renderInspector();
    }

    return { status, data: resData, latencyMs };
  }

  function buildCurlCommand(entry) {
    const fullUrl = `${window.location.origin}${entry.url}`;
    const parts = [`curl -s -X ${entry.method} '${fullUrl.replace(/'/g, `'\\''`)}'`];
    Object.entries(entry.headers || {}).forEach(([k, v]) => {
      parts.push(`  -H '${String(k)}: ${String(v).replace(/'/g, `'\\''`)}'`);
    });
    if (entry.requestBody !== null && entry.requestBody !== undefined) {
      const jsonStr = JSON.stringify(entry.requestBody).replace(/'/g, `'\\''`);
      parts.push(`  -d '${jsonStr}'`);
    }
    return parts.join(' \\\n');
  }

  async function copyActiveCurl() {
    const active = state.logs.find((l) => l.id === state.activeLogId) || state.logs[0];
    if (!active) return;
    const cmd = buildCurlCommand(active);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(cmd);
      } else {
        const ta = document.createElement('textarea');
        ta.value = cmd;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      const btn = document.getElementById('btn-copy-curl');
      btn.textContent = t('copiedBtn');
      setTimeout(() => {
        btn.textContent = t('copyCurlBtn');
      }, 1400);
    } catch {
      alert(cmd);
    }
  }

  function renderInspector() {
    const activeEl = document.getElementById('inspector-active');
    const historyEl = document.getElementById('inspector-history');
    const countEl = document.getElementById('log-count');
    const copyBtn = document.getElementById('btn-copy-curl');

    countEl.textContent = String(state.logs.length);
    const active = state.logs.find((l) => l.id === state.activeLogId) || state.logs[0];
    copyBtn.disabled = !active;

    if (!active) {
      activeEl.innerHTML = `<div class="empty-row">${escapeHtml(t('inspectorEmpty'))}</div>`;
      historyEl.innerHTML = '';
      return;
    }

    const cls = active.status >= 200 && active.status < 300 ? 'http-2xx' : active.status >= 400 && active.status < 500 ? 'http-4xx' : 'http-5xx';
    const curlPreview = buildCurlCommand(active);

    activeEl.innerHTML = `
      <div class="http-meta">
        <span class="http-status ${cls}">${active.status || 'ERR'}</span>
        <strong class="mono">${escapeHtml(active.method)} ${escapeHtml(active.url)}</strong>
        <span class="metric-label">${active.latencyMs} ms</span>
      </div>
      <div class="block-label">cURL</div>
      <pre class="json-block">${escapeHtml(curlPreview)}</pre>
      <div class="block-label">Request JSON</div>
      <pre class="json-block">${escapeHtml(active.requestBody ? JSON.stringify(active.requestBody, null, 2) : '(empty)')}</pre>
      <div class="block-label">Response JSON</div>
      <pre class="json-block">${escapeHtml(JSON.stringify(active.responseBody, null, 2))}</pre>
    `;

    historyEl.innerHTML = state.logs
      .map((l) => {
        const sCls = l.status >= 200 && l.status < 300 ? 'http-2xx' : l.status >= 400 && l.status < 500 ? 'http-4xx' : 'http-5xx';
        return `
          <div class="history-row ${l.id === active.id ? 'active' : ''}" data-log-id="${l.id}">
            <span class="mono"><strong>${escapeHtml(l.method)}</strong> ${escapeHtml(l.url)}</span>
            <span><span class="http-status ${sCls}">${l.status}</span> <span class="metric-label">${l.latencyMs}ms</span></span>
          </div>
        `;
      })
      .join('');

    historyEl.querySelectorAll('.history-row').forEach((row) => {
      row.addEventListener('click', () => {
        state.activeLogId = row.getAttribute('data-log-id');
        renderInspector();
      });
    });
  }

  // --- Data Sync ---
  async function syncAll(silent = true) {
    await Promise.all([
      checkHealth(silent),
      refreshAccounts(silent),
      refreshTransactions(silent),
      refreshHolds(silent),
      refreshOutbox(silent),
      verifyAuditChain(silent),
      refreshReconciliationHistory(silent),
      refreshSnapshots(silent),
    ]);
    renderAll();
  }

  async function checkHealth(silent = true) {
    const res = await apiRequest('GET', '/health', null, {}, { silentLog: silent });
    state.lastHealth = res.status === 200 && res.data?.status === 'healthy'
      ? { healthy: true, latencyMs: res.data.latencyMs ?? res.latencyMs }
      : { healthy: false, latencyMs: res.latencyMs };
  }

  async function refreshAccounts(silent = true) {
    const res = await apiRequest('GET', `${API_V1}/accounts`, null, {}, { silentLog: silent });
    if (res.status === 200 && res.data?.success) {
      const p = res.data.data;
      state.accounts = p.accounts || [];
      state.lastLedgerTotals = {
        totalDebits: p.totalDebits ?? '0',
        totalCredits: p.totalCredits ?? '0',
        isBalanced: Boolean(p.isBalanced),
      };
    }
  }

  async function refreshTransactions(silent = true) {
    const res = await apiRequest('GET', `${API_V1}/transactions?limit=100`, null, {}, { silentLog: silent });
    if (res.status === 200 && res.data?.success) {
      state.transactions = res.data.data.transactions || [];
    }
  }

  async function refreshHolds(silent = true) {
    const statusFilter = document.getElementById('hold-filter-status')?.value || '';
    const q = statusFilter ? `?status=${encodeURIComponent(statusFilter)}&limit=100` : '?limit=100';
    const res = await apiRequest('GET', `${API_NEW}/holds${q}`, null, {}, { silentLog: silent });
    if (res.status === 200 && res.data?.success) {
      state.holds = res.data.data.holds || [];
    }
  }

  async function refreshOutbox(silent = true) {
    const st = document.getElementById('outbox-filter-status')?.value || '';
    const q = st ? `?status=${encodeURIComponent(st)}&limit=50` : '?limit=50';
    const res = await apiRequest('GET', `${API_NEW}/outbox/events${q}`, null, {}, { silentLog: silent });
    if (res.status === 200 && res.data?.success) {
      state.outboxEvents = res.data.data.events || [];
    }
  }

  async function verifyAuditChain(silent = true) {
    const res = await apiRequest('GET', `${API_NEW}/audit/verify?includeLinks=true&limit=25`, null, {}, { silentLog: silent });
    if (res.status === 200 && res.data?.success) {
      state.lastAuditVerify = res.data.data;
    }
  }

  async function refreshReconciliationHistory(silent = true) {
    const res = await apiRequest('GET', `${API_NEW}/reconciliation/runs?limit=10`, null, {}, { silentLog: silent });
    if (res.status === 200 && res.data?.success) {
      state.reconciliationRuns = res.data.data.runs || [];
      if (state.reconciliationRuns.length > 0 && !state.lastReconciliation) {
        state.lastReconciliation = state.reconciliationRuns[0];
      }
    }
  }

  async function refreshSnapshots(silent = true) {
    const res = await apiRequest('GET', `${API_NEW}/snapshots?limit=20`, null, {}, { silentLog: silent });
    if (res.status === 200 && res.data?.success) {
      state.snapshots = res.data.data.snapshots || [];
    }
  }

  // --- Render Everything ---
  function renderAll() {
    renderHeaderAndKpis();
    renderFlowSvg();
    renderAccountsTable();
    refreshAccountSelectors();
    updateBuilderBalanceChip();
    updateIdempotencyPanel();
    renderJournal();
    renderHoldsList();
    renderAuditPanel();
    renderOutboxTable();
    renderReconciliationPanel();
    renderInspector();
    if (state.lastConcResult) renderConcurrencyResults(state.lastConcResult);
    if (state.drawerAccountId) renderDrawerContent(state.drawerAccountId);
  }

  function renderHeaderAndKpis() {
    const dot = document.getElementById('health-dot');
    const txt = document.getElementById('health-status');
    if (!state.lastHealth) {
      dot.className = 'dot dot-warn';
      txt.textContent = t('healthChecking');
    } else if (state.lastHealth.healthy) {
      dot.className = 'dot dot-ok';
      txt.textContent = t('healthConnected', state.lastHealth.latencyMs);
    } else {
      dot.className = 'dot dot-err';
      txt.textContent = t('healthDisconnected');
    }

    const p = state.lastLedgerTotals;
    document.getElementById('total-debits').textContent = `${formatMinorUnits(p.totalDebits)} (${p.totalDebits})`;
    document.getElementById('total-credits').textContent = `${formatMinorUnits(p.totalCredits)} (${p.totalCredits})`;
    const badge = document.getElementById('invariant-badge');
    badge.textContent = p.isBalanced ? t('balanced') : t('imbalanced');
    badge.className = `invariant-badge ${p.isBalanced ? 'balanced' : 'imbalanced'}`;

    // KPI Cards
    document.getElementById('kpi-accounts').textContent = String(state.accounts.length);
    const currencies = Array.from(new Set(state.accounts.map((a) => a.currency))).join(', ') || '—';
    document.getElementById('kpi-currencies').textContent = `Currencies: ${currencies}`;

    let totalHeldMinor = 0n;
    for (const acc of state.accounts) {
      totalHeldMinor += BigInt(acc.heldBalanceMinorUnits || '0');
    }
    const activeHoldsCount = state.holds.filter((h) => h.status === 'ACTIVE').length;
    document.getElementById('kpi-held').textContent = formatMinorUnits(totalHeldMinor.toString());
    document.getElementById('kpi-active-holds').textContent = `${activeHoldsCount} active hold(s)`;

    const pendingOutbox = state.outboxEvents.filter((e) => e.status === 'PENDING').length;
    document.getElementById('kpi-outbox').textContent = String(pendingOutbox);
    document.getElementById('kpi-outbox-sub').textContent = `${state.outboxEvents.length} total event(s)`;

    const kpiAudit = document.getElementById('kpi-audit');
    const kpiSeq = document.getElementById('kpi-audit-seq');
    if (!state.lastAuditVerify) {
      kpiAudit.textContent = '—';
      kpiSeq.textContent = 'Seq #0';
    } else if (state.lastAuditVerify.valid) {
      kpiAudit.textContent = 'VALID ✓';
      kpiAudit.className = 'kpi-val mono success-text';
      kpiSeq.textContent = `Seq #${state.lastAuditVerify.latestSequence}`;
    } else {
      kpiAudit.textContent = 'TAMPERED!';
      kpiAudit.className = 'kpi-val mono danger-text';
      kpiSeq.textContent = `Broken @ Seq #${state.lastAuditVerify.firstCorruptedSequence}`;
    }
  }

  // --- SVG Live Money Flow Diagram ---
  function renderFlowSvg() {
    const wrap = document.getElementById('flow-svg-container');
    if (state.accounts.length === 0) {
      wrap.innerHTML = `<div class="empty-row">${escapeHtml(t('noAccounts'))}</div>`;
      return;
    }

    const nodes = state.accounts.slice(0, 8);
    const colWidth = 195;
    const width = Math.max(660, nodes.length * colWidth + 60);
    const height = 240;
    const yNode = 92;

    const coords = new Map();
    nodes.forEach((acc, i) => {
      const x = 40 + i * colWidth;
      coords.set(acc.accountId, { x, y: yNode, cx: x + 82, topY: yNode, botY: yNode + 68, acc });
    });

    // Aggregate settled tx pairs (first debit-side outflow vs credit-side inflow)
    const settledFlows = new Map();
    for (const tx of state.transactions) {
      if (tx.status === 'REVERSED') continue;
      const outflows = tx.entries.filter((e) => {
        const a = state.accounts.find((x) => x.accountId === e.accountId);
        if (!a) return e.direction === 'DEBIT';
        return (a.type === 'ASSET' || a.type === 'EXPENSE') ? e.direction === 'CREDIT' : e.direction === 'DEBIT';
      });
      const inflows = tx.entries.filter((e) => !outflows.includes(e));
      if (outflows.length > 0 && inflows.length > 0) {
        for (const dst of inflows) {
          const src = outflows[0];
          if (src.accountId !== dst.accountId) {
            const k = `${src.accountId}=>${dst.accountId}`;
            const cur = settledFlows.get(k) ?? { src: src.accountId, dst: dst.accountId, amount: 0n, currency: dst.currency };
            cur.amount += BigInt(dst.amount || '0');
            settledFlows.set(k, cur);
          }
        }
      }
    }

    let pathsSvg = '';
    let edgeIdx = 0;
    for (const flow of settledFlows.values()) {
      const s = coords.get(flow.src);
      const d = coords.get(flow.dst);
      if (!s || !d) continue;
      const arcOffset = 34 + (edgeIdx % 3) * 20;
      const midX = (s.cx + d.cx) / 2;
      const ctrlY = s.topY - arcOffset;
      pathsSvg += `
        <path d="M ${s.cx} ${s.topY} Q ${midX} ${ctrlY} ${d.cx} ${d.topY}"
              fill="none" stroke="#38bdf8" stroke-width="2.2" marker-end="url(#arrow-settled)" opacity="0.88" />
        <rect x="${midX - 34}" y="${ctrlY + 8}" width="68" height="17" rx="5" fill="#0b0f17" stroke="#0284c7" stroke-width="1"/>
        <text x="${midX}" y="${ctrlY + 20}" text-anchor="middle" fill="#bae6fd" font-size="10" font-family="JetBrains Mono, monospace">
          $${escapeHtml(formatMinorUnits(flow.amount.toString(), flow.currency))}
        </text>
      `;
      edgeIdx += 1;
    }

    // Active holds dashed arcs at bottom
    const activeHolds = state.holds.filter((h) => h.status === 'ACTIVE');
    activeHolds.forEach((h, idx) => {
      const s = coords.get(h.accountId);
      const d = h.destinationAccountId ? coords.get(h.destinationAccountId) : null;
      if (s && d) {
        const ctrlY = s.botY + 34 + (idx % 3) * 18;
        const midX = (s.cx + d.cx) / 2;
        pathsSvg += `
          <path d="M ${s.cx} ${s.botY} Q ${midX} ${ctrlY} ${d.cx} ${d.botY}"
                fill="none" stroke="#f59e0b" stroke-width="2" stroke-dasharray="5,4" marker-end="url(#arrow-hold)" />
          <text x="${midX}" y="${ctrlY - 4}" text-anchor="middle" fill="#fcd34d" font-size="10" font-family="JetBrains Mono, monospace">
            HOLD $${escapeHtml(h.amountFormatted)}
          </text>
        `;
      } else if (s) {
        pathsSvg += `
          <circle cx="${s.cx}" cy="${s.botY + 20}" r="12" fill="rgba(245,158,11,0.16)" stroke="#f59e0b" stroke-dasharray="3,3"/>
          <text x="${s.cx}" y="${s.botY + 44}" text-anchor="middle" fill="#fcd34d" font-size="10" font-family="JetBrains Mono, monospace">
            HOLD $${escapeHtml(h.amountFormatted)}
          </text>
        `;
      }
    });

    const nodesSvg = nodes
      .map((acc) => {
        const pos = coords.get(acc.accountId);
        const heldVal = BigInt(acc.heldBalanceMinorUnits || '0');
        return `
          <g transform="translate(${pos.x}, ${pos.y})">
            <rect width="164" height="68" rx="10" fill="#1a2333" stroke="${heldVal > 0n ? '#f59e0b' : '#374663'}" stroke-width="1.5"/>
            <text x="10" y="19" fill="#f1f5f9" font-size="11.5" font-weight="700" font-family="JetBrains Mono, monospace">${escapeHtml(acc.code)}</text>
            <text x="154" y="19" text-anchor="end" fill="#94a3b8" font-size="9.5" font-weight="700">${escapeHtml(acc.type)}</text>
            <text x="10" y="38" fill="#38bdf8" font-size="11" font-family="JetBrains Mono, monospace">Avail: ${escapeHtml(acc.availableBalanceFormatted ?? acc.balanceFormatted)}</text>
            <text x="10" y="55" fill="#94a3b8" font-size="10" font-family="JetBrains Mono, monospace">Post: ${escapeHtml(acc.postedBalanceFormatted ?? acc.balanceFormatted)} · Hold: ${escapeHtml(acc.heldBalanceFormatted ?? '0.00')}</text>
          </g>
        `;
      })
      .join('');

    wrap.innerHTML = `
      <svg class="flow-svg" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <marker id="arrow-settled" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
            <polygon points="0 0, 8 3, 0 6" fill="#38bdf8" />
          </marker>
          <marker id="arrow-hold" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
            <polygon points="0 0, 8 3, 0 6" fill="#f59e0b" />
          </marker>
        </defs>
        ${pathsSvg}
        ${nodesSvg}
      </svg>
    `;
  }

  // --- Accounts Table + T-Account Statement Drawer ---
  function renderAccountsTable() {
    const tbody = document.getElementById('accounts-tbody');
    if (state.accounts.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" class="empty-row">${escapeHtml(t('noAccounts'))}</td></tr>`;
      return;
    }

    tbody.innerHTML = state.accounts
      .map((acc) => {
        const posted = acc.postedBalanceFormatted ?? acc.balanceFormatted;
        const held = acc.heldBalanceFormatted ?? '0.00';
        const avail = acc.availableBalanceFormatted ?? acc.balanceFormatted;
        return `
          <tr>
            <td class="mono"><strong>${escapeHtml(acc.code)}</strong></td>
            <td>${escapeHtml(acc.name)}<div class="metric-label mono">${escapeHtml(acc.accountId)}</div></td>
            <td><span class="type-pill">${escapeHtml(acc.type)} · ${escapeHtml(acc.currency)}</span></td>
            <td class="num mono">${escapeHtml(posted)}<div class="metric-label">${escapeHtml(acc.postedBalanceMinorUnits ?? acc.balanceMinorUnits)}</div></td>
            <td class="num mono warning-text">${escapeHtml(held)}<div class="metric-label">${escapeHtml(acc.heldBalanceMinorUnits ?? '0')}</div></td>
            <td class="num mono success-text"><strong>${escapeHtml(avail)}</strong><div class="metric-label">${escapeHtml(acc.availableBalanceMinorUnits ?? acc.balanceMinorUnits)}</div></td>
            <td>${escapeHtml(acc.status)} · v${acc.version}</td>
            <td>
              <div class="inline-actions">
                <button type="button" class="btn btn-ghost btn-sm btn-get-bal" data-id="${escapeHtml(acc.accountId)}">${escapeHtml(t('getBalanceBtn'))}</button>
                <button type="button" class="btn btn-secondary btn-sm btn-taccount" data-id="${escapeHtml(acc.accountId)}">${escapeHtml(t('tAccountBtn'))}</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');

    tbody.querySelectorAll('.btn-get-bal').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await apiRequest('GET', `${API_V1}/accounts/${btn.getAttribute('data-id')}/balance`);
      });
    });

    tbody.querySelectorAll('.btn-taccount').forEach((btn) => {
      btn.addEventListener('click', () => openTAccountDrawer(btn.getAttribute('data-id')));
    });
  }

  function openTAccountDrawer(accountId) {
    state.drawerAccountId = accountId;
    document.getElementById('taccount-backdrop').classList.remove('hidden');
    document.getElementById('taccount-drawer').classList.remove('hidden');
    renderDrawerContent(accountId);
  }

  function closeTAccountDrawer() {
    state.drawerAccountId = null;
    document.getElementById('taccount-backdrop').classList.add('hidden');
    document.getElementById('taccount-drawer').classList.add('hidden');
  }

  function renderDrawerContent(accountId) {
    const acc = state.accounts.find((a) => a.accountId === accountId);
    if (!acc) return;

    document.getElementById('drawer-account-title').textContent = `${acc.code} · ${acc.name} (${acc.type})`;
    document.getElementById('drawer-account-id').textContent = acc.accountId;

    const debits = [];
    const credits = [];
    let debitSum = 0n;
    let creditSum = 0n;

    for (const tx of state.transactions) {
      for (const e of tx.entries || []) {
        if (e.accountId === accountId) {
          const item = { txId: tx.transactionId, description: e.description || tx.description, amount: e.amount, postedAt: tx.postedAt || tx.createdAt };
          if (e.direction === 'DEBIT') {
            debits.push(item);
            debitSum += BigInt(e.amount);
          } else {
            credits.push(item);
            creditSum += BigInt(e.amount);
          }
        }
      }
    }

    const accHolds = state.holds.filter((h) => h.accountId === accountId);

    document.getElementById('drawer-body').innerHTML = `
      <div class="conc-summary-grid">
        <div class="conc-stat"><span>Posted Balance</span><strong>${escapeHtml(acc.postedBalanceFormatted ?? acc.balanceFormatted)}</strong></div>
        <div class="conc-stat"><span>Held Balance</span><strong class="warning-text">${escapeHtml(acc.heldBalanceFormatted ?? '0.00')}</strong></div>
        <div class="conc-stat"><span>Available Balance</span><strong class="success-text">${escapeHtml(acc.availableBalanceFormatted ?? acc.balanceFormatted)}</strong></div>
      </div>

      <div class="taccount-grid">
        <div class="t-side">
          <div class="t-side-header"><span class="dir-DEBIT">DEBIT</span><span class="mono">${escapeHtml(formatMinorUnits(debitSum.toString(), acc.currency))}</span></div>
          ${debits.length === 0 ? '<div class="metric-label">No debit entries</div>' : debits.map((d) => `
            <div class="t-entry">
              <div><div>${escapeHtml(d.description)}</div><div class="metric-label mono">${escapeHtml(d.txId.slice(0, 8))}...</div></div>
              <strong class="mono dir-DEBIT">${escapeHtml(formatMinorUnits(d.amount, acc.currency))}</strong>
            </div>
          `).join('')}
        </div>
        <div class="t-side">
          <div class="t-side-header"><span class="dir-CREDIT">CREDIT</span><span class="mono">${escapeHtml(formatMinorUnits(creditSum.toString(), acc.currency))}</span></div>
          ${credits.length === 0 ? '<div class="metric-label">No credit entries</div>' : credits.map((c) => `
            <div class="t-entry">
              <div><div>${escapeHtml(c.description)}</div><div class="metric-label mono">${escapeHtml(c.txId.slice(0, 8))}...</div></div>
              <strong class="mono dir-CREDIT">${escapeHtml(formatMinorUnits(c.amount, acc.currency))}</strong>
            </div>
          `).join('')}
        </div>
      </div>

      <div>
        <h3 class="sub-heading">2PC Holds on this Account (${accHolds.length})</h3>
        <div class="mini-list">
          ${accHolds.length === 0 ? '<div class="mini-item">No holds recorded.</div>' : accHolds.map((h) => `
            <div class="mini-item">
              <div class="inline-actions">
                <span class="status-pill status-${escapeHtml(h.status)}">${escapeHtml(h.status)}</span>
                <strong class="mono">$${escapeHtml(h.amountFormatted)}</strong>
                <span class="metric-label">Captured: $${escapeHtml(h.capturedAmountFormatted)}</span>
              </div>
              <div class="metric-label mono">Hold ${escapeHtml(h.holdId)}</div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  function refreshAccountSelectors() {
    const opts = state.accounts
      .map((a) => `<option value="${escapeHtml(a.accountId)}">${escapeHtml(a.code)} · ${escapeHtml(a.name)} (Avail: ${escapeHtml(a.availableBalanceFormatted ?? a.balanceFormatted)} ${escapeHtml(a.currency)})</option>`)
      .join('');

    const bindSelect = (id, preferredCode, fallbackIdx) => {
      const el = document.getElementById(id);
      if (!el) return;
      const prev = el.value;
      el.innerHTML = id === 'hold-dest-acc' ? `<option value="">-- Choose later at Capture --</option>${opts}` : opts;
      if (prev && state.accounts.some((a) => a.accountId === prev)) {
        el.value = prev;
      } else {
        const match = state.accounts.find((a) => a.code === preferredCode) || state.accounts[fallbackIdx] || state.accounts[0];
        if (match) el.value = match.accountId;
      }
    };

    bindSelect('conc-source-acc', 'USER-A-WALLET', 0);
    bindSelect('conc-dest-acc', 'USER-B-WALLET', 1);
    bindSelect('hold-source-acc', 'USER-A-WALLET', 0);
    bindSelect('hold-dest-acc', 'USER-B-WALLET', 1);

    document.querySelectorAll('.entry-account').forEach((sel) => {
      const cur = sel.value;
      sel.innerHTML = state.accounts
        .map((a) => `<option value="${escapeHtml(a.accountId)}">${escapeHtml(a.code)} · ${escapeHtml(a.name)} (${escapeHtml(a.currency)})</option>`)
        .join('');
      if (cur && state.accounts.some((a) => a.accountId === cur)) sel.value = cur;
    });

    updateHoldSelectedSourcePreview();
  }

  function updateHoldSelectedSourcePreview() {
    const srcId = document.getElementById('hold-source-acc')?.value;
    const acc = state.accounts.find((a) => a.accountId === srcId);
    const bar = document.getElementById('hold-selected-src-preview');
    if (!bar) return;
    if (!acc) {
      bar.textContent = '—';
      return;
    }
    bar.innerHTML = `${escapeHtml(acc.code)}: Posted <strong>${escapeHtml(acc.postedBalanceFormatted ?? acc.balanceFormatted)}</strong> · Held <strong class="warning-text">${escapeHtml(acc.heldBalanceFormatted ?? '0.00')}</strong> · Avail <strong class="success-text">${escapeHtml(acc.availableBalanceFormatted ?? acc.balanceFormatted)}</strong>`;
  }

  // --- Seed Balanced Demo Setup ---
  async function seedDemoAccounts() {
    const demos = [
      { code: 'SYS-VAULT', name: 'System Treasury Vault', type: 'ASSET', currency: 'USD', initialBalance: '0', allowNegativeBalance: false },
      { code: 'USER-A-WALLET', name: 'Ví User A', type: 'LIABILITY', currency: 'USD', initialBalance: '0', allowNegativeBalance: false },
      { code: 'USER-B-WALLET', name: 'Ví User B', type: 'LIABILITY', currency: 'USD', initialBalance: '0', allowNegativeBalance: false },
      { code: 'FEE-REVENUE', name: 'Platform Fee Revenue', type: 'REVENUE', currency: 'USD', initialBalance: '0', allowNegativeBalance: false },
    ];

    await refreshAccounts(true);
    for (const acc of demos) {
      if (!state.accounts.some((a) => a.code === acc.code)) {
        await apiRequest('POST', `${API_V1}/accounts`, acc);
      }
    }
    await refreshAccounts(true);

    const vault = state.accounts.find((a) => a.code === 'SYS-VAULT');
    const userA = state.accounts.find((a) => a.code === 'USER-A-WALLET');
    const userB = state.accounts.find((a) => a.code === 'USER-B-WALLET');

    if (vault && userA && userB && vault.balanceMinorUnits === '0' && userA.balanceMinorUnits === '0') {
      await apiRequest(
        'POST',
        `${API_V1}/transactions`,
        {
          description: 'Initial Demo Liquidity Funding (User A $1,000 + User B $500)',
          entries: [
            { accountId: vault.accountId, direction: 'DEBIT', amount: '150000', currency: 'USD', description: 'Treasury vault receipt' },
            { accountId: userA.accountId, direction: 'CREDIT', amount: '100000', currency: 'USD', description: 'User A opening deposit' },
            { accountId: userB.accountId, direction: 'CREDIT', amount: '50000', currency: 'USD', description: 'User B opening deposit' },
          ],
        },
        { 'Idempotency-Key': `seed-opening-${uuid()}` }
      );
    }

    await syncAll(true);
    loadPreset2Leg();
  }

  // --- Section 2: Double-Entry & Idempotency ---
  function addEntryRow(data = {}) {
    const container = document.getElementById('entries-container');
    const row = document.createElement('div');
    row.className = 'entry-row';

    const accOptions = state.accounts
      .map((a) => `<option value="${escapeHtml(a.accountId)}">${escapeHtml(a.code)} · ${escapeHtml(a.name)} (${escapeHtml(a.currency)})</option>`)
      .join('');

    row.innerHTML = `
      <select class="entry-account">${accOptions}</select>
      <select class="entry-direction">
        <option value="DEBIT" ${data.direction === 'DEBIT' ? 'selected' : ''}>DEBIT</option>
        <option value="CREDIT" ${data.direction === 'CREDIT' ? 'selected' : ''}>CREDIT</option>
      </select>
      <input type="text" class="entry-amount mono" placeholder="${escapeHtml(t('legAmountPlaceholder'))}" value="${escapeHtml(data.amount ?? '10000')}" />
      <input type="text" class="entry-currency mono" value="${escapeHtml(data.currency ?? 'USD')}" maxlength="5" />
      <input type="text" class="entry-desc" placeholder="${escapeHtml(t('legMemoPlaceholder'))}" value="${escapeHtml(data.description ?? '')}" />
      <button type="button" class="btn btn-ghost btn-sm btn-remove-entry" title="Remove">✕</button>
    `;

    if (data.accountId) row.querySelector('.entry-account').value = data.accountId;

    row.querySelector('.btn-remove-entry').addEventListener('click', () => {
      if (container.children.length > 2) {
        row.remove();
        updateBuilderBalanceChip();
      }
    });

    row.querySelectorAll('input, select').forEach((el) => {
      el.addEventListener('input', updateBuilderBalanceChip);
      el.addEventListener('change', updateBuilderBalanceChip);
    });

    container.appendChild(row);
    updateBuilderBalanceChip();
  }

  function setEntries(entries, description) {
    const container = document.getElementById('entries-container');
    container.innerHTML = '';
    document.getElementById('tx-description').value = description;
    document.getElementById('tx-idempotency-key').value = uuid();
    entries.forEach((e) => addEntryRow(e));
  }

  function updateBuilderBalanceChip() {
    let debits = 0n;
    let credits = 0n;
    document.querySelectorAll('#entries-container .entry-row').forEach((row) => {
      const dir = row.querySelector('.entry-direction').value;
      const amtStr = row.querySelector('.entry-amount').value.trim();
      if (/^-?\d+$/.test(amtStr)) {
        const amt = BigInt(amtStr);
        if (dir === 'DEBIT') debits += amt;
        else credits += amt;
      }
    });
    const chip = document.getElementById('builder-balance-chip');
    chip.textContent = t('builderChip', debits, credits);
    chip.className = `live-balance-chip ${debits === credits && debits > 0n ? 'ok' : 'bad'}`;
  }

  function collectTxPayload() {
    const description = document.getElementById('tx-description').value.trim();
    const idempotencyKey = document.getElementById('tx-idempotency-key').value.trim();
    const entries = [];
    document.querySelectorAll('#entries-container .entry-row').forEach((row) => {
      const accountId = row.querySelector('.entry-account').value;
      const direction = row.querySelector('.entry-direction').value;
      const amount = row.querySelector('.entry-amount').value.trim();
      const currency = row.querySelector('.entry-currency').value.trim().toUpperCase();
      const legDesc = row.querySelector('.entry-desc').value.trim();
      entries.push({ accountId, direction, amount, currency, ...(legDesc ? { description: legDesc } : {}) });
    });
    return { idempotencyKey, body: { description, entries } };
  }

  function loadPreset2Leg() {
    const userA = state.accounts.find((a) => a.code === 'USER-A-WALLET') || state.accounts[0];
    const userB = state.accounts.find((a) => a.code === 'USER-B-WALLET') || state.accounts[1] || state.accounts[0];
    if (!userA || !userB) return;
    setEntries(
      [
        { accountId: userA.accountId, direction: 'DEBIT', amount: '10000', currency: userA.currency, description: 'User A sends $100.00' },
        { accountId: userB.accountId, direction: 'CREDIT', amount: '10000', currency: userB.currency, description: 'User B receives $100.00' },
      ],
      t('preset2Desc')
    );
  }

  function loadPreset3Leg() {
    const userA = state.accounts.find((a) => a.code === 'USER-A-WALLET') || state.accounts[0];
    const userB = state.accounts.find((a) => a.code === 'USER-B-WALLET') || state.accounts[1];
    const fee = state.accounts.find((a) => a.code === 'FEE-REVENUE') || state.accounts[2] || userB;
    if (!userA || !userB || !fee) return;
    setEntries(
      [
        { accountId: userA.accountId, direction: 'DEBIT', amount: '10000', currency: 'USD', description: 'User A gross debit ($100.00)' },
        { accountId: userB.accountId, direction: 'CREDIT', amount: '9800', currency: 'USD', description: 'User B net credit ($98.00)' },
        { accountId: fee.accountId, direction: 'CREDIT', amount: '200', currency: 'USD', description: 'Platform 2% fee ($2.00)' },
      ],
      t('preset3Desc')
    );
  }

  async function fireFaultTest(kind) {
    if (state.accounts.length < 2) await seedDemoAccounts();
    const userA = state.accounts.find((a) => a.code === 'USER-A-WALLET') || state.accounts[0];
    const userB = state.accounts.find((a) => a.code === 'USER-B-WALLET') || state.accounts[1];

    let entries = [];
    let description = '';
    if (kind === 'unbalanced') {
      description = 'Fault Injection: Unbalanced Debits vs Credits (422)';
      entries = [
        { accountId: userA.accountId, direction: 'DEBIT', amount: '10000', currency: 'USD' },
        { accountId: userB.accountId, direction: 'CREDIT', amount: '9000', currency: 'USD' },
      ];
    } else if (kind === 'negative') {
      description = 'Fault Injection: Negative Amount';
      entries = [
        { accountId: userA.accountId, direction: 'DEBIT', amount: '-500', currency: 'USD' },
        { accountId: userB.accountId, direction: 'CREDIT', amount: '-500', currency: 'USD' },
      ];
    } else if (kind === 'overdraft') {
      description = 'Fault Injection: Insufficient Available Balance (422)';
      entries = [
        { accountId: userA.accountId, direction: 'DEBIT', amount: '999999999', currency: 'USD' },
        { accountId: userB.accountId, direction: 'CREDIT', amount: '999999999', currency: 'USD' },
      ];
    } else if (kind === 'currency') {
      description = 'Fault Injection: Currency Mismatch';
      entries = [
        { accountId: userA.accountId, direction: 'DEBIT', amount: '1000', currency: 'EUR' },
        { accountId: userB.accountId, direction: 'CREDIT', amount: '1000', currency: 'EUR' },
      ];
    }

    setEntries(entries, description);
    const key = document.getElementById('tx-idempotency-key').value;
    await apiRequest('POST', `${API_V1}/transactions`, { description, entries }, { 'Idempotency-Key': key });
  }

  function updateIdempotencyPanel() {
    const sumEl = document.getElementById('idemp-last-summary');
    const replayBtn = document.getElementById('btn-idemp-replay');
    const conflictBtn = document.getElementById('btn-idemp-conflict');
    if (!state.lastPostedTx) {
      sumEl.textContent = t('idempEmptyHint');
      replayBtn.disabled = true;
      conflictBtn.disabled = true;
      return;
    }
    sumEl.innerHTML = t('idempLastSummary', state.lastPostedTx.idempotencyKey, state.lastPostedTx.responseData.transactionId);
    replayBtn.disabled = false;
    conflictBtn.disabled = false;
  }

  // --- Journal & Reversal ---
  function renderJournal() {
    const container = document.getElementById('journal-list');
    if (state.transactions.length === 0) {
      container.innerHTML = `<div class="empty-row">${escapeHtml(t('noTxs'))}</div>`;
      return;
    }

    container.innerHTML = state.transactions
      .map((tx) => {
        const isRev = tx.isReversed;
        const isRevType = tx.type === 'REVERSAL';
        const btnLbl = isRev ? t('btnReverseAgain') : isRevType ? t('btnReverseReversal') : t('btnReverse');
        const btnCls = isRev || isRevType ? 'btn-warning' : 'btn-secondary';

        return `
          <div class="journal-item ${isRev ? 'is-reversed' : ''}">
            <div class="journal-top">
              <div>
                <strong>${escapeHtml(tx.description)}</strong>
                <div class="metric-label mono">
                  ID: ${escapeHtml(tx.transactionId)} · Key: ${escapeHtml(tx.idempotencyKey)}
                  ${tx.reversesTransactionId ? ` · Reverses: ${escapeHtml(tx.reversesTransactionId)}` : ''}
                </div>
              </div>
              <div class="journal-badges">
                <span class="status-pill status-${escapeHtml(tx.status)}">${escapeHtml(tx.status)}</span>
                ${isRevType ? '<span class="status-pill status-REVERSAL">REVERSAL</span>' : ''}
                <button type="button" class="btn ${btnCls} btn-sm btn-reverse-tx" data-tx-id="${escapeHtml(tx.transactionId)}">${escapeHtml(btnLbl)}</button>
              </div>
            </div>
            <table class="journal-entries-table">
              <thead><tr><th>Account</th><th>Direction</th><th class="num">Amount</th><th>Currency</th><th>Memo</th></tr></thead>
              <tbody>
                ${tx.entries.map((e) => `
                  <tr>
                    <td class="mono">${escapeHtml(accountLabel(e.accountId))}</td>
                    <td class="dir-${escapeHtml(e.direction)}">${escapeHtml(e.direction)}</td>
                    <td class="num mono">${escapeHtml(formatMinorUnits(e.amount, e.currency))} (${escapeHtml(e.amount)})</td>
                    <td>${escapeHtml(e.currency)}</td>
                    <td>${escapeHtml(e.description || '—')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `;
      })
      .join('');

    container.querySelectorAll('.btn-reverse-tx').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const txId = btn.getAttribute('data-tx-id');
        await apiRequest(
          'POST',
          `${API_V1}/transactions/${txId}/reversal`,
          { reason: 'Workbench manual reversal / double-reversal check' },
          { 'Idempotency-Key': `rev-${uuid()}` }
        );
        await syncAll(true);
      });
    });
  }

  // --- Section 3: Two-Phase Hold Lab ---
  function renderHoldsList() {
    const container = document.getElementById('holds-list');
    if (state.holds.length === 0) {
      container.innerHTML = `<div class="empty-row">${escapeHtml(t('noHolds'))}</div>`;
      return;
    }

    const destOptions = state.accounts
      .map((a) => `<option value="${escapeHtml(a.accountId)}">${escapeHtml(a.code)} · ${escapeHtml(a.name)}</option>`)
      .join('');

    container.innerHTML = state.holds
      .map((h) => {
        const isActive = h.status === 'ACTIVE';
        const srcAcc = state.accounts.find((a) => a.accountId === h.accountId);
        const defaultDst = h.destinationAccountId || state.accounts.find((a) => a.accountId !== h.accountId)?.accountId || '';

        return `
          <div class="hold-card" data-hold-id="${escapeHtml(h.holdId)}">
            <div class="hold-card-top">
              <div>
                <div class="inline-actions">
                  <span class="status-pill status-${escapeHtml(h.status)}">${escapeHtml(h.status)}</span>
                  <strong class="mono">$${escapeHtml(h.amountFormatted)} (${escapeHtml(h.amountMinorUnits)} ${escapeHtml(h.currency)})</strong>
                  ${h.capturedAmountMinorUnits !== '0' ? `<span class="metric-label">Captured: $${escapeHtml(h.capturedAmountFormatted)}</span>` : ''}
                </div>
                <div class="metric-label mono">
                  HoldID: ${escapeHtml(h.holdId)} · From: ${escapeHtml(accountLabel(h.accountId))}
                  ${h.destinationAccountId ? ` → ${escapeHtml(accountLabel(h.destinationAccountId))}` : ' (Destination open)'}
                </div>
                <div class="metric-label">${escapeHtml(h.description || '—')} ${srcAcc ? `· Source Avail now: $${escapeHtml(srcAcc.availableBalanceFormatted ?? srcAcc.balanceFormatted)}` : ''}</div>
              </div>
              ${h.captureTransactionId ? `<span class="metric-label mono">CaptureTx: ${escapeHtml(h.captureTransactionId.slice(0, 8))}...</span>` : ''}
            </div>
            ${isActive ? `
              <div class="hold-controls">
                <label class="metric-label">Capture Amount (minor):</label>
                <input type="text" class="mono hold-capture-amt" value="${escapeHtml(h.amountMinorUnits)}" />
                <label class="metric-label">Dest:</label>
                <select class="hold-capture-dst">${destOptions}</select>
                <button type="button" class="btn btn-primary btn-sm btn-capture-hold" data-id="${escapeHtml(h.holdId)}">✓ Capture (Full/Partial)</button>
                <button type="button" class="btn btn-danger btn-sm btn-void-hold" data-id="${escapeHtml(h.holdId)}">✕ Void Hold</button>
              </div>
            ` : ''}
          </div>
        `;
      })
      .join('');

    container.querySelectorAll('.hold-card').forEach((card) => {
      const dstSel = card.querySelector('.hold-capture-dst');
      const holdId = card.getAttribute('data-hold-id');
      const holdObj = state.holds.find((x) => x.holdId === holdId);
      if (dstSel && holdObj) {
        dstSel.value = holdObj.destinationAccountId || state.accounts.find((a) => a.accountId !== holdObj.accountId)?.accountId || '';
      }
    });

    container.querySelectorAll('.btn-capture-hold').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const card = btn.closest('.hold-card');
        const id = btn.getAttribute('data-id');
        const amount = card.querySelector('.hold-capture-amt').value.trim();
        const destinationAccountId = card.querySelector('.hold-capture-dst').value;
        await apiRequest(
          'POST',
          `${API_NEW}/holds/${id}/capture`,
          { amount, destinationAccountId },
          { 'Idempotency-Key': `cap-${uuid()}` }
        );
        await syncAll(true);
      });
    });

    container.querySelectorAll('.btn-void-hold').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-id');
        await apiRequest(
          'POST',
          `${API_NEW}/holds/${id}/void`,
          { reason: 'Manual void via Workbench' },
          { 'Idempotency-Key': `void-${uuid()}` }
        );
        await syncAll(true);
      });
    });
  }

  // --- Section 4: 4-Scenario Chaos & Race Lab ---
  function getChaosParams() {
    const srcId = document.getElementById('conc-source-acc').value;
    const dstId = document.getElementById('conc-dest-acc').value;
    const amount = document.getElementById('conc-amount').value.trim();
    const count = Math.max(2, Math.min(15, Number(document.getElementById('conc-count').value) || 10));
    if (!srcId || !dstId || srcId === dstId) {
      alert(t('distinctAccountsAlert'));
      return null;
    }
    const srcBefore = state.accounts.find((a) => a.accountId === srcId);
    const dstBefore = state.accounts.find((a) => a.accountId === dstId);
    const srcDir = srcBefore && (srcBefore.type === 'ASSET' || srcBefore.type === 'EXPENSE') ? 'CREDIT' : 'DEBIT';
    const dstDir = srcDir === 'DEBIT' ? 'CREDIT' : 'DEBIT';
    return { srcId, dstId, amount, count, srcBefore, dstBefore, srcDir, dstDir };
  }

  async function runDoubleSpendAttack() {
    const p = getChaosParams();
    if (!p) return;
    const results = await Promise.all(
      Array.from({ length: p.count }, (_, idx) =>
        apiRequest(
          'POST',
          `${API_V1}/transactions`,
          {
            description: `Chaos Double-Spend #${idx + 1}`,
            entries: [
              { accountId: p.srcId, direction: p.srcDir, amount: p.amount, currency: p.srcBefore.currency },
              { accountId: p.dstId, direction: p.dstDir, amount: p.amount, currency: p.dstBefore.currency },
            ],
          },
          { 'Idempotency-Key': `chaos-ds-${uuid()}` },
          { silentLog: idx > 0 }
        )
      )
    );
    await syncAll(true);
    const srcAfter = state.accounts.find((a) => a.accountId === p.srcId);
    const okCount = results.filter((r) => r.status === 201).length;
    const rejected422 = results.filter((r) => r.status === 422).length;
    const serverErr = results.filter((r) => r.status >= 500 || r.status === 0).length;
    const availAfter = BigInt(srcAfter?.availableBalanceMinorUnits ?? '0');

    state.lastConcResult = {
      title: 'Scenario 1: Double-Spend Attack',
      passed: availAfter >= 0n && serverErr === 0,
      verdict: `Available Balance after storm: $${formatMinorUnits(availAfter.toString())} · ${okCount} succeeded / ${rejected422} blocked (422) · ${serverErr} server errors`,
      stats: [
        { label: 'Total Requests', value: String(p.count) },
        { label: '201 Succeeded', value: String(okCount) },
        { label: '422 Blocked', value: String(rejected422) },
        { label: '5xx Errors', value: String(serverErr) },
        { label: 'Avail After', value: `$${formatMinorUnits(availAfter.toString())}` },
      ],
      results,
    };
    renderConcurrencyResults(state.lastConcResult);
  }

  async function runIdempotencyRetryStorm() {
    const p = getChaosParams();
    if (!p) return;
    const sharedKey = `storm-idem-${uuid()}`;
    const balBefore = BigInt(p.srcBefore.balanceMinorUnits);

    const results = await Promise.all(
      Array.from({ length: p.count }, (_, idx) =>
        apiRequest(
          'POST',
          `${API_V1}/transactions`,
          {
            description: 'Chaos Idempotency Retry Storm',
            entries: [
              { accountId: p.srcId, direction: p.srcDir, amount: p.amount, currency: p.srcBefore.currency },
              { accountId: p.dstId, direction: p.dstDir, amount: p.amount, currency: p.dstBefore.currency },
            ],
          },
          { 'Idempotency-Key': sharedKey },
          { silentLog: idx > 0 }
        )
      )
    );
    await syncAll(true);

    const srcAfter = state.accounts.find((a) => a.accountId === p.srcId);
    const balAfter = BigInt(srcAfter?.balanceMinorUnits ?? '0');
    const txIds = new Set(results.filter((r) => r.data?.data?.transactionId).map((r) => r.data.data.transactionId));
    const okCount = results.filter((r) => r.status === 201 || r.status === 200).length;
    const conflict409 = results.filter((r) => r.status === 409).length;
    const serverErr = results.filter((r) => r.status >= 500 || r.status === 0).length;
    const singleExecution = txIds.size <= 1 && (balBefore - balAfter === BigInt(p.amount) || txIds.size === 0);

    state.lastConcResult = {
      title: 'Scenario 2: Idempotency Retry Storm (Shared Key)',
      passed: singleExecution && serverErr === 0,
      verdict: `Shared Key settled ${txIds.size} unique tx(s) · ${okCount}x 2xx replay/winner · ${conflict409}x 409 concurrent lock · Delta=${(balBefore - balAfter).toString()} minor units`,
      stats: [
        { label: 'Total Requests', value: String(p.count) },
        { label: 'Unique TxIDs', value: String(txIds.size) },
        { label: '2xx OK', value: String(okCount) },
        { label: '409 Locked', value: String(conflict409) },
        { label: '5xx Errors', value: String(serverErr) },
      ],
      results,
    };
    renderConcurrencyResults(state.lastConcResult);
  }

  async function runDeadlockCrossTransfer() {
    const p = getChaosParams();
    if (!p) return;
    const totalBefore = BigInt(p.srcBefore.balanceMinorUnits) + BigInt(p.dstBefore.balanceMinorUnits);

    const results = await Promise.all(
      Array.from({ length: p.count }, (_, idx) => {
        const aToB = idx % 2 === 0;
        const from = aToB ? p.srcBefore : p.dstBefore;
        const to = aToB ? p.dstBefore : p.srcBefore;
        const fDir = from.type === 'ASSET' || from.type === 'EXPENSE' ? 'CREDIT' : 'DEBIT';
        const tDir = fDir === 'DEBIT' ? 'CREDIT' : 'DEBIT';
        return apiRequest(
          'POST',
          `${API_V1}/transactions`,
          {
            description: `Chaos Cross-Transfer ${aToB ? 'A->B' : 'B->A'} #${idx + 1}`,
            entries: [
              { accountId: from.accountId, direction: fDir, amount: p.amount, currency: from.currency },
              { accountId: to.accountId, direction: tDir, amount: p.amount, currency: to.currency },
            ],
          },
          { 'Idempotency-Key': `chaos-dl-${uuid()}` },
          { silentLog: idx > 0 }
        );
      })
    );
    await syncAll(true);

    const aAfter = state.accounts.find((a) => a.accountId === p.srcId);
    const bAfter = state.accounts.find((a) => a.accountId === p.dstId);
    const totalAfter = BigInt(aAfter.balanceMinorUnits) + BigInt(bAfter.balanceMinorUnits);
    const serverErr = results.filter((r) => r.status >= 500 || r.status === 0).length;
    const okCount = results.filter((r) => r.status === 201).length;

    state.lastConcResult = {
      title: 'Scenario 3: Cross-Transfer Deadlock Test (A ↔ B)',
      passed: totalBefore === totalAfter && serverErr === 0,
      verdict: `0 Deadlocks (${serverErr}x 5xx) · ${okCount}/${p.count} committed · Conservation A+B=${formatMinorUnits(totalAfter.toString())}`,
      stats: [
        { label: 'Total Requests', value: String(p.count) },
        { label: '201 Committed', value: String(okCount) },
        { label: 'Deadlocks/5xx', value: String(serverErr) },
        { label: 'Sum Before', value: formatMinorUnits(totalBefore.toString()) },
        { label: 'Sum After', value: formatMinorUnits(totalAfter.toString()) },
      ],
      results,
    };
    renderConcurrencyResults(state.lastConcResult);
  }

  async function runHoldCaptureVsVoidRace() {
    const p = getChaosParams();
    if (!p) return;

    const placeRes = await apiRequest(
      'POST',
      `${API_NEW}/holds`,
      {
        accountId: p.srcId,
        destinationAccountId: p.dstId,
        amount: p.amount,
        currency: p.srcBefore.currency,
        description: 'Chaos Race Hold (Capture vs Void)',
      },
      { 'Idempotency-Key': `chaos-hold-${uuid()}` }
    );

    if (placeRes.status !== 201 || !placeRes.data?.data?.hold?.holdId) {
      alert(`Cannot place initial race hold: HTTP ${placeRes.status} ${placeRes.data?.error?.message || ''}`);
      return;
    }

    const holdId = placeRes.data.data.hold.holdId;
    const results = await Promise.all(
      Array.from({ length: p.count }, (_, idx) => {
        const isCapture = idx % 2 === 0;
        const path = isCapture ? `${API_NEW}/holds/${holdId}/capture` : `${API_NEW}/holds/${holdId}/void`;
        const body = isCapture ? {} : { reason: `Race void #${idx + 1}` };
        return apiRequest('POST', path, body, { 'Idempotency-Key': `chaos-race-${holdId}-${idx}` }, { silentLog: idx > 1 });
      })
    );

    await syncAll(true);
    const winners = results.filter((r) => r.status === 200).length;
    const conflicts = results.filter((r) => r.status === 409).length;
    const serverErr = results.filter((r) => r.status >= 500 || r.status === 0).length;
    const srcAfter = state.accounts.find((a) => a.accountId === p.srcId);
    const holdFinal = state.holds.find((h) => h.holdId === holdId);

    state.lastConcResult = {
      title: 'Scenario 4: Concurrent Capture vs Void Race',
      passed: winners === 1 && serverErr === 0,
      verdict: `Strictly ${winners} winner (200) · ${conflicts} rejected (409) · Hold final status: ${holdFinal?.status ?? 'FINAL'} · Source Held: ${srcAfter?.heldBalanceFormatted ?? '0.00'}`,
      stats: [
        { label: 'Total Race Reqs', value: String(p.count) },
        { label: '200 Winner', value: String(winners) },
        { label: '409 Conflict', value: String(conflicts) },
        { label: '5xx Errors', value: String(serverErr) },
        { label: 'Final Hold State', value: holdFinal?.status ?? '?' },
      ],
      results,
    };
    renderConcurrencyResults(state.lastConcResult);
  }

  function renderConcurrencyResults(data) {
    const el = document.getElementById('conc-results');
    el.classList.remove('hidden');
    const maxLat = Math.max(1, ...data.results.map((r) => r.latencyMs));

    el.innerHTML = `
      <div class="verdict-banner ${data.passed ? 'verdict-pass' : 'verdict-fail'}">
        <strong>${escapeHtml(data.title)} — ${data.passed ? 'PASSED ✓' : 'FAILED ✕'}:</strong> ${escapeHtml(data.verdict)}
      </div>
      <div class="conc-summary-grid">
        ${data.stats.map((s) => `<div class="conc-stat"><span>${escapeHtml(s.label)}</span><strong>${escapeHtml(s.value)}</strong></div>`).join('')}
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>#</th><th>HTTP Status</th><th>Outcome</th><th>Timeline</th><th class="num">Latency</th></tr></thead>
          <tbody>
            ${data.results.map((r, i) => {
              const barCls = r.status >= 200 && r.status < 300 ? 'bar-2xx' : r.status >= 400 && r.status < 500 ? 'bar-4xx' : 'bar-5xx';
              const sCls = r.status >= 200 && r.status < 300 ? 'http-2xx' : r.status >= 400 && r.status < 500 ? 'http-4xx' : 'http-5xx';
              const pct = Math.max(6, Math.round((r.latencyMs / maxLat) * 100));
              const outcome = r.status >= 200 && r.status < 300
                ? (r.data?.data?.hold?.status ? `HOLD ${r.data.data.hold.status}` : `POSTED (${(r.data?.data?.transactionId || '').slice(0, 8)})`)
                : (r.data?.error?.code || 'ERROR');
              return `
                <tr>
                  <td>#${i + 1}</td>
                  <td><span class="http-status ${sCls}">${r.status}</span></td>
                  <td class="mono">${escapeHtml(outcome)}</td>
                  <td><div class="timeline-track"><div class="timeline-bar ${barCls}" style="width:${pct}%"></div></div></td>
                  <td class="num mono">${r.latencyMs} ms</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  // --- Section 5: Audit, Outbox & Reconciliation Console ---
  function renderAuditPanel() {
    const el = document.getElementById('audit-verify-panel');
    const v = state.lastAuditVerify;
    if (!v) {
      el.innerHTML = `<div class="empty-row">${escapeHtml(t('auditHint'))}</div>`;
      return;
    }

    const bannerCls = v.valid ? 'verdict-pass' : 'verdict-fail';
    const bannerMsg = v.valid
      ? `CRYPTOGRAPHICALLY VALID ✓ — ${v.checkedCount} transaction(s) verified from genesis to Seq #${v.latestSequence}`
      : `TAMPER DETECTED AT SEQ #${v.firstCorruptedSequence} ✕ — ${v.reason}`;

    const links = v.links || [];
    el.innerHTML = `
      <div class="verdict-banner ${bannerCls}">${escapeHtml(bannerMsg)}</div>
      <div class="conc-summary-grid">
        <div class="conc-stat"><span>Checked Links</span><strong>${v.checkedCount}</strong></div>
        <div class="conc-stat"><span>Latest Sequence</span><strong>#${v.latestSequence}</strong></div>
        <div class="conc-stat"><span>Head Entry Hash</span><strong class="hash-line">${escapeHtml(v.latestHash.slice(0, 22))}...</strong></div>
      </div>
      ${links.length > 0 ? `
        <div class="chain-blocks">
          ${links.slice().reverse().map((lnk) => `
            <div class="chain-block ${lnk.valid ? '' : 'bad'}">
              <div class="inline-actions">
                <span class="status-pill ${lnk.valid ? 'status-POSTED' : 'status-FAILED'}">Seq #${lnk.sequenceNo} · ${lnk.valid ? 'VALID' : 'CORRUPTED'}</span>
                <strong>${escapeHtml(lnk.description)}</strong>
                <span class="metric-label mono">Tx ${escapeHtml(lnk.transactionId.slice(0, 8))}...</span>
              </div>
              <div class="hash-line mono">prev: ${escapeHtml(lnk.prevHash)}</div>
              <div class="hash-line mono">hash: ${escapeHtml(lnk.entryHash)}</div>
            </div>
          `).join('')}
        </div>
      ` : ''}
    `;
  }

  function renderOutboxTable() {
    const relayBanner = document.getElementById('outbox-relay-banner');
    if (state.lastRelayResult) {
      relayBanner.className = 'verdict-banner verdict-pass';
      relayBanner.textContent = `Relay batch complete: Claimed ${state.lastRelayResult.claimedCount} · Published ${state.lastRelayResult.publishedCount} · Retried ${state.lastRelayResult.retriedCount} · Failed ${state.lastRelayResult.failedCount}`;
    } else {
      relayBanner.className = 'hidden';
    }

    const tbody = document.getElementById('outbox-tbody');
    if (state.outboxEvents.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" class="empty-row">${escapeHtml(t('noOutbox'))}</td></tr>`;
      return;
    }

    tbody.innerHTML = state.outboxEvents
      .map((evt) => `
        <tr>
          <td class="mono"><strong>${escapeHtml(evt.eventType)}</strong></td>
          <td class="mono">${escapeHtml(evt.aggregateType)}<div class="metric-label">${escapeHtml(evt.aggregateId.slice(0, 8))}...</div></td>
          <td><span class="status-pill status-${escapeHtml(evt.status)}">${escapeHtml(evt.status)}</span></td>
          <td class="num mono">${evt.retryCount}</td>
          <td class="mono" style="max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escapeHtml(JSON.stringify(evt.payload))}">${escapeHtml(JSON.stringify(evt.payload))}</td>
          <td class="metric-label mono">${escapeHtml(new Date(evt.createdAt).toLocaleTimeString())}</td>
        </tr>
      `)
      .join('');
  }

  function renderReconciliationPanel() {
    const reportEl = document.getElementById('reconciliation-report');
    const r = state.lastReconciliation;

    if (!r) {
      reportEl.innerHTML = `<div class="empty-row">${escapeHtml(t('recHint'))}</div>`;
    } else {
      const isOk = r.status === 'BALANCED';
      const hasGlobalErr = r.discrepancies.some((d) => d.kind === 'GLOBAL_CURRENCY_IMBALANCE');
      const hasPostedErr = r.discrepancies.some((d) => d.kind === 'ACCOUNT_POSTED_BALANCE_MISMATCH');
      const hasHeldErr = r.discrepancies.some((d) => d.kind === 'ACCOUNT_HELD_BALANCE_MISMATCH');

      reportEl.innerHTML = `
        <div class="verdict-banner ${isOk ? 'verdict-pass' : 'verdict-fail'}">
          <strong>${escapeHtml(r.status)}</strong> — Checked ${r.checkedAccounts} account(s) across ${r.checkedCurrencies} currency(ies) @ Seq #${r.asOfTransactionSeq}
        </div>
        <div class="invariant-3layer">
          <div class="layer-card">
            <h4>Layer 1: Σ DEBIT == Σ CREDIT</h4>
            <span class="status-pill ${hasGlobalErr ? 'status-FAILED' : 'status-BALANCED'}">${hasGlobalErr ? 'DRIFT DETECTED' : 'BALANCED ✓'}</span>
          </div>
          <div class="layer-card">
            <h4>Layer 2: Posted == Σ Entries</h4>
            <span class="status-pill ${hasPostedErr ? 'status-FAILED' : 'status-BALANCED'}">${hasPostedErr ? 'DRIFT DETECTED' : 'BALANCED ✓'}</span>
          </div>
          <div class="layer-card">
            <h4>Layer 3: Held == Σ Active Holds</h4>
            <span class="status-pill ${hasHeldErr ? 'status-FAILED' : 'status-BALANCED'}">${hasHeldErr ? 'DRIFT DETECTED' : 'BALANCED ✓'}</span>
          </div>
        </div>
        ${r.discrepancies.length > 0 ? `
          <div class="chain-blocks">
            ${r.discrepancies.map((d) => `
              <div class="chain-block bad">
                <strong>${escapeHtml(d.kind)} (${escapeHtml(d.accountCode || d.currency)})</strong>
                <div>${escapeHtml(d.message)}</div>
                <div class="metric-label mono">Expected: ${escapeHtml(d.expectedMinorUnits)} · Actual: ${escapeHtml(d.actualMinorUnits)} · Delta: ${escapeHtml(d.deltaMinorUnits)}</div>
              </div>
            `).join('')}
          </div>
        ` : ''}
      `;
    }

    const runsList = document.getElementById('rec-runs-list');
    runsList.innerHTML = state.reconciliationRuns.length === 0
      ? '<div class="mini-item">No reconciliation runs yet.</div>'
      : state.reconciliationRuns.map((run) => `
          <div class="mini-item">
            <div class="inline-actions">
              <span class="status-pill status-${escapeHtml(run.status)}">${escapeHtml(run.status)}</span>
              <span class="metric-label mono">Accts: ${run.checkedAccounts} · Discrepancies: ${run.discrepancies.length}</span>
            </div>
            <div class="metric-label mono">${escapeHtml(new Date(run.createdAt).toLocaleTimeString())} · Run ${escapeHtml(run.runId.slice(0, 8))}...</div>
          </div>
        `).join('');

    const snapsList = document.getElementById('snapshots-list');
    snapsList.innerHTML = state.snapshots.length === 0
      ? '<div class="mini-item">No balance snapshots yet.</div>'
      : state.snapshots.map((s) => `
          <div class="mini-item">
            <div class="inline-actions">
              <strong class="mono">${escapeHtml(accountLabel(s.accountId))}</strong>
              <span class="mono">Post: ${escapeHtml(formatMinorUnits(s.postedBalanceMinorUnits, s.currency))} · Hold: ${escapeHtml(formatMinorUnits(s.heldBalanceMinorUnits, s.currency))}</span>
            </div>
            <div class="metric-label mono">Seq #${s.asOfTransactionSeq} · Batch ${escapeHtml(s.snapshotBatchId.slice(0, 8))}...</div>
          </div>
        `).join('');
  }

  // --- Bind Events ---
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
  });
  document.getElementById('btn-lang-vi').addEventListener('click', () => setLanguage('vi'));
  document.getElementById('btn-lang-en').addEventListener('click', () => setLanguage('en'));
  document.getElementById('btn-refresh-all').addEventListener('click', () => syncAll(false));
  document.getElementById('btn-seed-demo').addEventListener('click', seedDemoAccounts);

  document.getElementById('form-create-account').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      code: document.getElementById('acc-code').value.trim(),
      name: document.getElementById('acc-name').value.trim(),
      type: document.getElementById('acc-type').value,
      currency: document.getElementById('acc-currency').value,
      initialBalance: document.getElementById('acc-initial').value.trim() || '0',
      allowNegativeBalance: document.getElementById('acc-allow-negative').checked,
    };
    const res = await apiRequest('POST', `${API_V1}/accounts`, payload);
    if (res.status === 201) {
      document.getElementById('acc-code').value = '';
      document.getElementById('acc-name').value = '';
      await syncAll(true);
    }
  });

  document.getElementById('btn-gen-idemp').addEventListener('click', () => {
    document.getElementById('tx-idempotency-key').value = uuid();
  });
  document.getElementById('btn-add-entry').addEventListener('click', () => addEntryRow());
  document.getElementById('btn-preset-2leg').addEventListener('click', loadPreset2Leg);
  document.getElementById('btn-preset-3leg').addEventListener('click', loadPreset3Leg);
  document.getElementById('btn-fault-unbalanced').addEventListener('click', () => fireFaultTest('unbalanced'));
  document.getElementById('btn-fault-negative').addEventListener('click', () => fireFaultTest('negative'));
  document.getElementById('btn-fault-overdraft').addEventListener('click', () => fireFaultTest('overdraft'));
  document.getElementById('btn-fault-currency').addEventListener('click', () => fireFaultTest('currency'));
  document.getElementById('btn-refresh-txs').addEventListener('click', async () => {
    await refreshTransactions(false);
    renderJournal();
  });

  document.getElementById('form-post-tx').addEventListener('submit', async (e) => {
    e.preventDefault();
    const { idempotencyKey, body } = collectTxPayload();
    const res = await apiRequest('POST', `${API_V1}/transactions`, body, { 'Idempotency-Key': idempotencyKey });
    if (res.status === 201 && res.data?.success) {
      state.lastPostedTx = { idempotencyKey, body, responseData: res.data.data };
      await syncAll(true);
      document.getElementById('tx-idempotency-key').value = uuid();
    }
  });

  document.getElementById('btn-idemp-replay').addEventListener('click', async () => {
    if (!state.lastPostedTx) return;
    await apiRequest('POST', `${API_V1}/transactions`, state.lastPostedTx.body, { 'Idempotency-Key': state.lastPostedTx.idempotencyKey });
    await syncAll(true);
  });

  document.getElementById('btn-idemp-conflict').addEventListener('click', async () => {
    if (!state.lastPostedTx) return;
    const mutatedBody = JSON.parse(JSON.stringify(state.lastPostedTx.body));
    mutatedBody.entries = mutatedBody.entries.map((entry) => ({
      ...entry,
      amount: (BigInt(entry.amount) + 100n).toString(),
    }));
    await apiRequest('POST', `${API_V1}/transactions`, mutatedBody, { 'Idempotency-Key': state.lastPostedTx.idempotencyKey });
  });

  // Holds tab events
  document.getElementById('btn-gen-hold-idemp').addEventListener('click', () => {
    document.getElementById('hold-idemp-key').value = uuid();
  });
  document.getElementById('hold-source-acc').addEventListener('change', updateHoldSelectedSourcePreview);
  document.getElementById('hold-filter-status').addEventListener('change', async () => {
    await refreshHolds(false);
    renderHoldsList();
  });
  document.getElementById('btn-refresh-holds').addEventListener('click', async () => {
    await refreshHolds(false);
    renderHoldsList();
  });

  document.getElementById('form-place-hold').addEventListener('submit', async (e) => {
    e.preventDefault();
    const srcId = document.getElementById('hold-source-acc').value;
    const dstId = document.getElementById('hold-dest-acc').value;
    const amount = document.getElementById('hold-amount').value.trim();
    const expMins = Number(document.getElementById('hold-expires-mins').value);
    const description = document.getElementById('hold-desc').value.trim();
    const idempKey = document.getElementById('hold-idemp-key').value.trim();
    const srcAcc = state.accounts.find((a) => a.accountId === srcId);
    const currency = srcAcc ? srcAcc.currency : 'USD';
    const expiresAt = Number.isFinite(expMins) && expMins > 0
      ? new Date(Date.now() + expMins * 60000).toISOString()
      : undefined;

    const payload = {
      accountId: srcId,
      ...(dstId ? { destinationAccountId: dstId } : {}),
      amount,
      currency,
      ...(description ? { description } : {}),
      ...(expiresAt ? { expiresAt } : {}),
    };

    const res = await apiRequest('POST', `${API_NEW}/holds`, payload, { 'Idempotency-Key': idempKey });
    if (res.status === 201) {
      document.getElementById('hold-idemp-key').value = uuid();
      await syncAll(true);
    }
  });

  // Chaos tab events
  document.getElementById('btn-conc-doublespend').addEventListener('click', runDoubleSpendAttack);
  document.getElementById('btn-conc-idemp-storm').addEventListener('click', runIdempotencyRetryStorm);
  document.getElementById('btn-conc-deadlock').addEventListener('click', runDeadlockCrossTransfer);
  document.getElementById('btn-conc-hold-race').addEventListener('click', runHoldCaptureVsVoidRace);

  // Console tab events
  document.getElementById('btn-verify-audit').addEventListener('click', async () => {
    await verifyAuditChain(false);
    renderHeaderAndKpis();
    renderAuditPanel();
  });
  document.getElementById('outbox-filter-status').addEventListener('change', async () => {
    await refreshOutbox(false);
    renderOutboxTable();
  });
  document.getElementById('btn-refresh-outbox').addEventListener('click', async () => {
    await refreshOutbox(false);
    renderOutboxTable();
  });
  document.getElementById('btn-flush-outbox').addEventListener('click', async () => {
    const res = await apiRequest('POST', `${API_NEW}/outbox/relay`, { batchSize: 25 });
    if (res.status === 200 && res.data?.success) {
      state.lastRelayResult = res.data.data;
      await syncAll(true);
    }
  });
  document.getElementById('btn-create-snapshot').addEventListener('click', async () => {
    await apiRequest('POST', `${API_NEW}/snapshots`, {});
    await syncAll(true);
  });
  document.getElementById('btn-run-reconciliation').addEventListener('click', async () => {
    const res = await apiRequest('POST', `${API_NEW}/reconciliation/run`, {});
    if (res.status === 200 && res.data?.success) {
      state.lastReconciliation = res.data.data;
      await syncAll(true);
    }
  });

  // Inspector & Drawer events
  document.getElementById('btn-copy-curl').addEventListener('click', copyActiveCurl);
  document.getElementById('btn-clear-logs').addEventListener('click', () => {
    state.logs = [];
    state.activeLogId = null;
    renderInspector();
  });
  document.getElementById('btn-close-drawer').addEventListener('click', closeTAccountDrawer);
  document.getElementById('taccount-backdrop').addEventListener('click', closeTAccountDrawer);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.drawerAccountId) closeTAccountDrawer();
  });

  // --- Init ---
  document.getElementById('tx-idempotency-key').value = uuid();
  document.getElementById('hold-idemp-key').value = uuid();
  applyLanguage();
  syncAll(true).then(() => {
    addEntryRow({ direction: 'DEBIT', amount: '10000' });
    addEntryRow({ direction: 'CREDIT', amount: '10000' });
    if (state.accounts.length >= 2) loadPreset2Leg();
  });
})();
