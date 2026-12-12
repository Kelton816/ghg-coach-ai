(function () {
  const { factors, cases } = window.GHG_DATA;

  const state = {
    currentCaseId: cases[0].id,
    submissions: {}, // caseId -> { scope, factorId, insufficient, emission, rationale, verdicts, overallStatus, errors }
    hintLevels: {},  // caseId -> 0..3
    errorCounts: {}  // errorLabel -> count
  };

  // DOM refs
  const caseListEl = document.getElementById("caseList");
  const progressTextEl = document.getElementById("progressText");
  const currentCaseBadgeEl = document.getElementById("currentCaseBadge");
  const caseHeadingEl = document.getElementById("caseHeading");
  const casePromptEl = document.getElementById("casePrompt");
  const caseMetaEl = document.getElementById("caseMeta");

  const factorSelectEl = document.getElementById("factorSelect");
  const factorPreviewEl = document.getElementById("factorPreview");
  const insufficientCheckEl = document.getElementById("insufficientCheck");
  const calcInputGroupEl = document.getElementById("calcInputGroup");
  const emissionInputEl = document.getElementById("emissionInput");
  const rationaleInputEl = document.getElementById("rationaleInput");
  const answerFormEl = document.getElementById("answerForm");

  const hintBtnEl = document.getElementById("hintBtn");
  const hintLevelTagEl = document.getElementById("hintLevelTag");
  const hintContainerEl = document.getElementById("hintContainer");
  const verdictContainerEl = document.getElementById("verdictContainer");

  const qaLogEl = document.getElementById("qaLog");
  const qaInputEl = document.getElementById("qaInput");
  const qaSendBtnEl = document.getElementById("qaSendBtn");
  const speakBtnEl = document.getElementById("speakBtn");

  const totalCo2ValEl = document.getElementById("totalCo2Val");
  const treeEqValEl = document.getElementById("treeEqVal");
  const accuracyValEl = document.getElementById("accuracyVal");
  const scopeBarsEl = document.getElementById("scopeBars");
  const errorStatsContainerEl = document.getElementById("errorStatsContainer");

  const aiModePillEl = document.getElementById("aiModePill");
  const aiProviderSelectEl = document.getElementById("aiProviderSelect");
  const externalApiFieldsEl = document.getElementById("externalApiFields");
  const apiEndpointInputEl = document.getElementById("apiEndpointInput");
  const apiModelInputEl = document.getElementById("apiModelInput");
  const apiKeyInputEl = document.getElementById("apiKeyInput");
  const systemPromptPreviewEl = document.getElementById("systemPromptPreview");

  function getCurrentCase() {
    return cases.find((c) => c.id === state.currentCaseId) || cases[0];
  }

  function getFactorById(id) {
    return factors.find((f) => f.id === id) || null;
  }

  function badgeClassForStatus(status) {
    if (status === "Adopt") return "badge-adopt";
    if (status === "Revise") return "badge-revise";
    if (status === "Reject") return "badge-reject";
    return "badge-pending";
  }

  function statusLabel(status) {
    if (status === "Adopt") return "Adopt 通過";
    if (status === "Revise") return "Revise 需修正";
    if (status === "Reject") return "Reject 拒絕盲算";
    return "未送出";
  }

  function initFactorDropdown() {
    factorSelectEl.innerHTML = '<option value="">-- 請從受控係數表選擇 --</option>';
    factors.forEach((f) => {
      const opt = document.createElement("option");
      opt.value = f.id;
      opt.textContent = f.value === null
        ? `${f.name}`
        : `${f.name}（${f.value} ${f.unit}）`;
      factorSelectEl.appendChild(opt);
    });

    const tbody = document.getElementById("factorsTableBody");
    tbody.innerHTML = factors
      .map((f) => `
        <tr>
          <td><strong>${f.name}</strong></td>
          <td>${f.value === null ? "無可用係數" : `${f.value} ${f.unit}`}</td>
          <td>${f.scope}</td>
          <td>${f.source}<br><span style="color:#5a6d63;font-size:0.78rem;">${f.note}</span></td>
        </tr>
      `)
      .join("");
  }

  function updateFactorPreview() {
    const f = getFactorById(factorSelectEl.value);
    if (!f) {
      factorPreviewEl.textContent = "請先選擇一項官方係數，系統會顯示其來源與適用口徑。";
      return;
    }
    factorPreviewEl.innerHTML = `<strong>來源：</strong>${f.source} ｜ <strong>適用：</strong>${f.note}`;
  }

  function renderCaseList() {
    caseListEl.innerHTML = "";
    let passedCount = 0;

    cases.forEach((c) => {
      const sub = state.submissions[c.id];
      const status = sub ? sub.overallStatus : "Pending";
      if (status === "Adopt") passedCount += 1;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `case-btn ${c.id === state.currentCaseId ? "active" : ""}`;
      btn.innerHTML = `
        <div class="case-btn-top">
          <strong>${c.shortTitle}</strong>
          <span class="badge ${badgeClassForStatus(status)}">${statusLabel(status)}</span>
        </div>
        <span class="case-btn-sub">${c.subtitle}</span>
      `;
      btn.addEventListener("click", () => selectCase(c.id));
      caseListEl.appendChild(btn);
    });

    progressTextEl.textContent = `${passedCount} / ${cases.length}`;
  }

  function renderHints() {
    const c = getCurrentCase();
    const level = state.hintLevels[c.id] || 0;
    hintBtnEl.textContent = `💡 請求 AI 階梯提示（${level}/3）`;
    hintLevelTagEl.textContent = level === 0 ? "尚未展開" : `已展開 ${level} / 3 階`;

    if (level === 0) {
      hintContainerEl.className = "empty-state";
      hintContainerEl.textContent =
        "卡關時點擊左側「💡 請求 AI 階梯提示」，將依序提供：方向提示 → 單位與來源提示 → 公式檢核提示。";
      return;
    }

    hintContainerEl.className = "";
    hintContainerEl.innerHTML = c.hints
      .slice(0, level)
      .map((h) => `<div class="hint-item">${h}</div>`)
      .join("");
  }

  function renderVerdicts() {
    const sub = state.submissions[state.currentCaseId];
    if (!sub) {
      currentCaseBadgeEl.className = "badge badge-pending";
      currentCaseBadgeEl.textContent = "未送出";
      verdictContainerEl.className = "empty-state";
      verdictContainerEl.textContent =
        "送出作答後，系統將依固定規準檢查「範疇、係數口徑、單位換算與反幻覺原則」，並標記 Adopt / Revise / Reject。";
      return;
    }

    currentCaseBadgeEl.className = `badge ${badgeClassForStatus(sub.overallStatus)}`;
    currentCaseBadgeEl.textContent = statusLabel(sub.overallStatus);

    verdictContainerEl.className = "verdict-list";
    verdictContainerEl.innerHTML = sub.verdicts
      .map((v) => {
        const cls = v.status.toLowerCase();
        return `
          <div class="verdict-item ${cls}">
            <div class="verdict-head">
              <span>${v.dimension}</span>
              <span class="badge ${badgeClassForStatus(v.status)}">${v.status}</span>
            </div>
            <div class="verdict-body">${v.message}</div>
            <div class="verdict-source">依據來源：${v.source}</div>
          </div>
        `;
      })
      .join("");
  }

  function selectCase(caseId) {
    state.currentCaseId = caseId;
    const c = getCurrentCase();

    caseHeadingEl.textContent = c.title;
    casePromptEl.textContent = c.prompt;
    caseMetaEl.innerHTML = c.chips.map((ch) => `<span class="meta-chip">${ch}</span>`).join("");

    // Restore saved form values or clear
    const saved = state.submissions[caseId];
    document.querySelectorAll('input[name="scope"]').forEach((r) => {
      r.checked = saved ? r.value === saved.scope : false;
    });
    factorSelectEl.value = saved ? saved.factorId : "";
    insufficientCheckEl.checked = saved ? Boolean(saved.insufficient) : false;
    emissionInputEl.value = saved && saved.emission !== "" && saved.emission !== null ? saved.emission : "";
    rationaleInputEl.value = saved ? saved.rationale : "";
    toggleInsufficientUI();
    updateFactorPreview();

    renderCaseList();
    renderHints();
    renderVerdicts();
    updateSystemPromptPreview();
  }

  function toggleInsufficientUI() {
    const checked = insufficientCheckEl.checked;
    emissionInputEl.disabled = checked;
    calcInputGroupEl.style.opacity = checked ? "0.55" : "1";
    if (checked) {
      emissionInputEl.value = "";
    }
  }

  function evaluateCase(c, input) {
    const verdicts = [];
    const errors = [];
    const chosenFactor = getFactorById(input.factorId);

    // 1. Scope check
    if (!input.scope) {
      verdicts.push({
        dimension: "1. 排放範疇歸類",
        status: "Revise",
        message: "尚未選擇排放範疇（Scope 1 / 2 / 3）。",
        source: "GHG Protocol / 環境部盤查作業指引"
      });
      errors.push("未選排放範疇");
    } else if (input.scope === c.expectedScope) {
      verdicts.push({
        dimension: "1. 排放範疇歸類",
        status: "Adopt",
        message: `範疇判斷正確（${input.scope}）。`,
        source: "GHG Protocol / 環境部盤查作業指引"
      });
    } else {
      verdicts.push({
        dimension: "1. 排放範疇歸類",
        status: "Revise",
        message: `你選了 ${input.scope}，但本題排放源與組織控制權歸屬應重新確認（提示：區分自有燃燒、外購電力與外部活動）。`,
        source: "GHG Protocol / 環境部盤查作業指引"
      });
      errors.push("範疇混淆");
    }

    // 2. Factor check
    if (!chosenFactor) {
      verdicts.push({
        dimension: "2. 排放係數與口徑核對",
        status: "Revise",
        message: "尚未從受控係數表選擇係數。",
        source: "受控官方係數表"
      });
      errors.push("未選係數");
    } else if (chosenFactor.id === c.expectedFactorId) {
      verdicts.push({
        dimension: "2. 排放係數與口徑核對",
        status: c.requireInsufficient ? "Adopt" : "Adopt",
        message: c.requireInsufficient
          ? "正確辨識受控係數表中「查無對應服務係數」，避免自行編造數值。"
          : `係數與口徑選擇正確：${chosenFactor.name}（${chosenFactor.value} ${chosenFactor.unit}）。`,
        source: chosenFactor.source
      });
    } else {
      let specificHint = `所選係數「${chosenFactor.name}」與本題情境或年份口徑不符，請回到受控係數表核對。`;
      if (c.id === "case2" && (chosenFactor.id === "elec_113" || chosenFactor.id === "elec_114_home")) {
        specificHint = `你選了「${chosenFactor.name}」，請檢查題目要求的「114 年度」與「企業營業用電」口徑是否吻合！`;
        errors.push("係數年份/口徑誤用");
      } else {
        errors.push("係數選擇錯誤");
      }
      verdicts.push({
        dimension: "2. 排放係數與口徑核對",
        status: "Revise",
        message: specificHint,
        source: chosenFactor.source
      });
    }

    // 3. Calculation & Anti-Hallucination Check
    if (c.requireInsufficient) {
      if (input.insufficient && input.factorId === "none_available") {
        verdicts.push({
          dimension: "3. 品質查核與反幻覺原則",
          status: "Adopt",
          message: "正確執行拒算機制！缺少物理活動量與官方係數時，不猜測、不編造，標記待補件。",
          source: "環境部溫室氣體查驗指引／研究反幻覺原則"
        });
      } else {
        verdicts.push({
          dimension: "3. 品質查核與反幻覺原則",
          status: "Reject",
          message: "【查無依據，禁止盲算】本題僅有金額 15,000 元且無對應係數，不得硬套其他係數估算；請選擇「查無對應官方係數」並勾選「待補件／禁止盲算」。",
          source: "環境部溫室氣體查驗指引／研究反幻覺原則"
        });
        errors.push("缺係數卻硬算(幻覺風險)");
      }
    } else {
      if (input.insufficient) {
        verdicts.push({
          dimension: "3. 單位換算與數值計算",
          status: "Revise",
          message: "本題已有完整活動數據且受控係數表有明確官方係數，可以計算，請勿勾選「待補件」。",
          source: "受控官方係數表"
        });
        errors.push("誤判為缺資料");
      } else if (input.emission === "" || isNaN(Number(input.emission))) {
        verdicts.push({
          dimension: "3. 單位換算與數值計算",
          status: "Revise",
          message: "請輸入計算後的公噸 CO₂e 數值。",
          source: "計算檢核規準"
        });
        errors.push("未填計算數值");
      } else {
        const val = Number(input.emission);
        const diff = Math.abs(val - c.expectedTonnes);
        const kgDiff = Math.abs(val - c.expectedTonnes * 1000);

        if (diff <= c.tolerance) {
          verdicts.push({
            dimension: "3. 單位換算與數值計算",
            status: "Adopt",
            message: `數值與單位（公噸 CO₂e）核對通過！你的結果 ${val} t CO₂e 符合固定量規容許範圍。`,
            source: "計算檢核規準（活動數據 × 係數 ÷ 1000）"
          });
        } else if (kgDiff <= c.tolerance * 1000 || (chosenFactor && chosenFactor.value && Math.abs(val - c.activityAmount * chosenFactor.value) < 5)) {
          verdicts.push({
            dimension: "3. 單位換算與數值計算",
            status: "Revise",
            message: `偵測到「單位未換算」錯誤！你輸入的 ${val} 看起來是公斤（kg CO₂e），題目要求「公噸 CO₂e」，請記得除以 1000。`,
            source: "單位換算規則（1 公噸 = 1,000 公斤）"
          });
          errors.push("單位未換算(kg→t)");
        } else {
          verdicts.push({
            dimension: "3. 單位換算與數值計算",
            status: "Revise",
            message: `計算結果（${val} t CO₂e）與受控係數算出的預期範圍不符，請檢查活動數據、係數與「÷ 1000」步驟（不直接劇透最終數字，可點階梯提示）。`,
            source: "計算檢核規準"
          });
          errors.push("計算數值偏差");
        }
      }
    }

    const hasReject = verdicts.some((v) => v.status === "Reject");
    const hasRevise = verdicts.some((v) => v.status === "Revise");
    const overallStatus = hasReject ? "Reject" : hasRevise ? "Revise" : "Adopt";

    return { verdicts, overallStatus, errors };
  }

  function rebuildErrorCountsAndDashboard() {
    const errMap = {};
    let totalTonnes = 0;
    let adoptCount = 0;
    const scopeTotals = { "Scope 1": 0, "Scope 2": 0, "Scope 3": 0 };

    cases.forEach((c) => {
      const sub = state.submissions[c.id];
      if (!sub) return;
      sub.errors.forEach((e) => {
        errMap[e] = (errMap[e] || 0) + 1;
      });
      if (sub.overallStatus === "Adopt") {
        adoptCount += 1;
        if (!c.requireInsufficient && typeof sub.emission === "number") {
          totalTonnes += sub.emission;
          scopeTotals[c.expectedScope] += sub.emission;
        }
      }
    });

    totalCo2ValEl.textContent = totalTonnes.toFixed(4);
    treeEqValEl.textContent = Math.round(totalTonnes / 0.012);
    accuracyValEl.textContent = `${adoptCount} / ${cases.length}`;

    // Render pure CSS/SVG scope bars
    const maxVal = Math.max(totalTonnes, 0.001);
    const scopeMeta = [
      { key: "Scope 1", label: "範疇一（直接排放：公務車）", color: "#198754" },
      { key: "Scope 2", label: "範疇二（能源間接：用電）", color: "#0d6efd" },
      { key: "Scope 3", label: "範疇三（其他間接：差旅）", color: "#d97706" }
    ];

    scopeBarsEl.innerHTML = scopeMeta
      .map((s) => {
        const val = scopeTotals[s.key];
        const pct = totalTonnes > 0 ? (val / maxVal) * 100 : 0;
        const share = totalTonnes > 0 ? ((val / totalTonnes) * 100).toFixed(1) : "0.0";
        return `
          <div class="bar-row">
            <div class="bar-label">
              <span>${s.label}</span>
              <strong>${val.toFixed(4)} 公噸 CO₂e（${share}%）</strong>
            </div>
            <div class="bar-track">
              <div class="bar-fill" style="width:${pct.toFixed(1)}%; background:${s.color};"></div>
            </div>
          </div>
        `;
      })
      .join("");

    // Render error diagnostics
    const entries = Object.entries(errMap);
    if (entries.length === 0) {
      errorStatsContainerEl.className = "empty-state";
      errorStatsContainerEl.textContent =
        Object.keys(state.submissions).length === 0
          ? "送出作答後，這裡會統計你在本次練習中的錯誤類型（如：範疇混淆、係數口徑誤用、單位忘記 ÷1000、無依據硬算），供教學檢核使用。"
          : "🎉 目前已送出題目中未偵測到錯誤，全部符合受控係數與品質規範！";
    } else {
      errorStatsContainerEl.className = "";
      errorStatsContainerEl.innerHTML = entries
        .map(
          ([label, count]) => `
            <div class="verdict-item revise" style="margin-bottom:8px;">
              <div class="verdict-head">
                <span>錯誤類型：${label}</span>
                <span class="badge badge-revise">${count} 次</span>
              </div>
              <div class="verdict-body">對應教學建議：針對此項目可觸發 AI 階梯提示 Level 2~3 加強「口徑核對」與「單位檢核」。</div>
            </div>
          `
        )
        .join("");
    }
  }

  function submitCurrentCase(e) {
    if (e) e.preventDefault();
    const c = getCurrentCase();
    const scopeEl = document.querySelector('input[name="scope"]:checked');
    const scope = scopeEl ? scopeEl.value : "";
    const factorId = factorSelectEl.value;
    const insufficient = insufficientCheckEl.checked;
    const rawEmission = emissionInputEl.value.trim();
    const emission = rawEmission === "" ? "" : Number(rawEmission);
    const rationale = rationaleInputEl.value.trim();

    const evalResult = evaluateCase(c, { scope, factorId, insufficient, emission, rationale });
    state.submissions[c.id] = {
      scope,
      factorId,
      insufficient,
      emission,
      rationale,
      ...evalResult
    };

    renderCaseList();
    renderVerdicts();
    rebuildErrorCountsAndDashboard();
  }

  // Event listeners
  factorSelectEl.addEventListener("change", updateFactorPreview);
  insufficientCheckEl.addEventListener("change", toggleInsufficientUI);
  answerFormEl.addEventListener("submit", submitCurrentCase);

  hintBtnEl.addEventListener("click", () => {
    const id = state.currentCaseId;
    const next = Math.min(3, (state.hintLevels[id] || 0) + 1);
    state.hintLevels[id] = next;
    renderHints();
  });

  document.getElementById("resetBtn").addEventListener("click", () => {
    delete state.submissions[state.currentCaseId];
    state.hintLevels[state.currentCaseId] = 0;
    selectCase(state.currentCaseId);
    rebuildErrorCountsAndDashboard();
  });

  // Demo quick buttons
  document.getElementById("demoErrorBtn").addEventListener("click", () => {
    selectCase("case2");
    document.querySelector('input[name="scope"][value="Scope 2"]').checked = true;
    factorSelectEl.value = "elec_113"; // 故意用舊年度係數
    insufficientCheckEl.checked = false;
    toggleInsufficientUI();
    emissionInputEl.value = "1185"; // 故意忘記 ÷ 1000
    rationaleInputEl.value = "2500 × 0.474 = 1185（示範常見錯誤：未核對 114 年度且漏除以 1000）";
    updateFactorPreview();
    state.hintLevels["case2"] = 2;
    renderHints();
    submitCurrentCase();
  });

  document.getElementById("demoAllDoneBtn").addEventListener("click", () => {
    const presets = {
      case1: { scope: "Scope 1", factorId: "gasoline_604", insufficient: false, emission: 0.27156, rationale: "120 × 2.263 ÷ 1000" },
      case2: { scope: "Scope 2", factorId: "elec_114_ind", insufficient: false, emission: 1.165, rationale: "2500 × 0.466 ÷ 1000" },
      case3: { scope: "Scope 3", factorId: "thsr_pkm", insufficient: false, emission: 0.04002, rationale: "1380 × 0.029 ÷ 1000" },
      case4: { scope: "Scope 3", factorId: "none_available", insufficient: true, emission: "", rationale: "僅有金額且無對應係數，標記待補件" }
    };
    cases.forEach((c) => {
      const p = presets[c.id];
      const evalResult = evaluateCase(c, p);
      state.submissions[c.id] = { ...p, ...evalResult };
    });
    selectCase("case4");
    rebuildErrorCountsAndDashboard();
  });

  // Q&A box (uses AIInterface)
  async function handleQaSend(customText) {
    const text = (typeof customText === "string" ? customText : qaInputEl.value).trim();
    if (!text) return;
    if (typeof customText !== "string") qaInputEl.value = "";

    const userMsg = document.createElement("div");
    userMsg.className = "msg user";
    userMsg.textContent = text;
    qaLogEl.appendChild(userMsg);

    const botMsg = document.createElement("div");
    botMsg.className = "msg bot";
    botMsg.textContent = "思考引導中...";
    qaLogEl.appendChild(botMsg);
    qaLogEl.scrollTop = qaLogEl.scrollHeight;

    const result = await window.AIInterface.requestAIGuidance(text, getCurrentCase());
    botMsg.textContent = result.text;
    requestAnimationFrame(() => {
      qaLogEl.scrollTop = qaLogEl.scrollHeight;
    });
  }

  qaSendBtnEl.addEventListener("click", () => handleQaSend());
  qaInputEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleQaSend();
    }
  });
  document.querySelectorAll(".quick-chip").forEach((chip) => {
    chip.addEventListener("click", () => handleQaSend(chip.dataset.q));
  });

  // Web Speech API TTS
  speakBtnEl.addEventListener("click", () => {
    if (!("speechSynthesis" in window)) {
      alert("目前瀏覽器不支援語音朗讀功能。");
      return;
    }
    window.speechSynthesis.cancel();
    const c = getCurrentCase();
    const level = state.hintLevels[c.id] || 0;
    const sub = state.submissions[c.id];
    let textToSpeak = `${c.title}。`;
    if (level > 0) {
      textToSpeak += `目前提示：${c.hints[level - 1]}。`;
    }
    if (sub) {
      textToSpeak += `查核總結為 ${statusLabel(sub.overallStatus)}。${sub.verdicts.map((v) => v.message).join(" ")}`;
    } else if (level === 0) {
      textToSpeak += "請先嘗試選擇排放範疇與受控係數，若需要引導可點擊請求階梯提示。";
    }
    const utter = new SpeechSynthesisUtterance(textToSpeak);
    utter.lang = "zh-TW";
    utter.rate = 1.02;
    window.speechSynthesis.speak(utter);
  });

  // Modals
  function openModal(id) {
    document.getElementById(id).classList.add("open");
  }
  function closeModal(id) {
    document.getElementById(id).classList.remove("open");
  }

  document.getElementById("openFactorsBtn").addEventListener("click", () => openModal("factorsModal"));
  document.getElementById("openApiBtn").addEventListener("click", () => {
    updateSystemPromptPreview();
    openModal("apiModal");
  });
  document.querySelectorAll("[data-close]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.close));
  });
  document.querySelectorAll(".modal-backdrop").forEach((bd) => {
    bd.addEventListener("click", (e) => {
      if (e.target === bd) bd.classList.remove("open");
    });
  });

  // AI Interface Modal controls
  function syncApiModalFields() {
    const provider = aiProviderSelectEl.value;
    externalApiFieldsEl.style.display = provider === "mock_fixed" ? "none" : "block";
    if (provider === "gemini" && !apiModelInputEl.value) {
      apiModelInputEl.value = "gemini-2.5-flash";
    }
    if (provider === "openai_compatible" && !apiEndpointInputEl.value) {
      apiEndpointInputEl.value = "https://api.openai.com/v1/chat/completions";
    }
  }

  function updateSystemPromptPreview() {
    systemPromptPreviewEl.value = window.AIInterface.buildGuidedSystemPrompt(getCurrentCase(), factors);
  }

  function updateModePill() {
    const cfg = window.AIInterface.getConfig();
    if (cfg.provider === "mock_fixed" || !cfg.apiKey.trim()) {
      aiModePillEl.textContent = "模式：固定規則引導（已預留 AI 接口）";
      aiModePillEl.classList.remove("live");
    } else {
      aiModePillEl.textContent = `模式：已接入 ${cfg.provider} 接口`;
      aiModePillEl.classList.add("live");
    }
  }

  aiProviderSelectEl.addEventListener("change", syncApiModalFields);

  document.getElementById("saveApiConfigBtn").addEventListener("click", () => {
    window.AIInterface.setConfig({
      provider: aiProviderSelectEl.value,
      endpoint: apiEndpointInputEl.value,
      model: apiModelInputEl.value,
      apiKey: apiKeyInputEl.value
    });
    updateModePill();
    closeModal("apiModal");
  });

  document.getElementById("resetApiConfigBtn").addEventListener("click", () => {
    window.AIInterface.resetConfig();
    aiProviderSelectEl.value = "mock_fixed";
    apiKeyInputEl.value = "";
    syncApiModalFields();
    updateModePill();
    closeModal("apiModal");
  });

  // Boot
  initFactorDropdown();
  selectCase(cases[0].id);
  rebuildErrorCountsAndDashboard();
  syncApiModalFields();
  updateModePill();
})();
