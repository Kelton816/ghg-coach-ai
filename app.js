(function () {
  const { factors, cases } = window.GHG_DATA;

  const state = {
    currentCaseId: cases[0].id,
    submissions: {}, // caseId -> { scope, factorId, insufficient, activityVal, emission, rationale, verdicts, overallStatus, errors }
    hintLevels: {}   // caseId -> 0..3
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
  const activityInputEl = document.getElementById("activityInput");
  const activityUnitTagEl = document.getElementById("activityUnitTag");
  const autoCalcFormulaEl = document.getElementById("autoCalcFormula");
  const autoCalcResultEl = document.getElementById("autoCalcResult");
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

  function computeAutoEmission() {
    const f = getFactorById(factorSelectEl.value);
    const raw = activityInputEl.value.trim();
    const val = raw === "" ? null : Number(raw);

    if (insufficientCheckEl.checked) {
      autoCalcFormulaEl.textContent = "已標記「待補件／禁止盲算」，不進行數值估算";
      autoCalcResultEl.textContent = "結果：待補件（0 估算，避免產生幻覺數據）";
      return null;
    }

    if (!f) {
      autoCalcFormulaEl.textContent = "公式：活動數據 × 排放係數 ÷ 1000";
      autoCalcResultEl.textContent = "請先於步驟 2 選擇一項官方係數";
      return null;
    }

    if (f.value === null) {
      autoCalcFormulaEl.textContent = "所選項目「查無對應官方係數」，無公式可套用";
      autoCalcResultEl.textContent = "無法計算（若缺物理量或係數，請勾選上方待補件）";
      return null;
    }

    if (val === null || isNaN(val)) {
      autoCalcFormulaEl.textContent = `公式：活動數據 × ${f.value} (${f.unit}) ÷ 1000`;
      autoCalcResultEl.textContent = "請輸入活動數據，系統將立即顯示計算結果";
      return null;
    }

    const kg = val * f.value;
    const tonnes = kg / 1000;
    autoCalcFormulaEl.textContent = `算式：${val} × ${f.value} ÷ 1000 = ${tonnes.toFixed(5)} 公噸 CO₂e`;
    autoCalcResultEl.textContent = `${kg.toFixed(2)} kg CO₂e ＝ ${tonnes.toFixed(5)} 公噸 CO₂e`;
    return tonnes;
  }

  function updateFactorPreview() {
    const f = getFactorById(factorSelectEl.value);
    if (!f) {
      factorPreviewEl.textContent = "請先選擇一項官方係數，系統會顯示其來源與適用口徑。";
    } else {
      factorPreviewEl.innerHTML = `<strong>來源：</strong>${f.source} ｜ <strong>適用：</strong>${f.note}`;
    }
    computeAutoEmission();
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
        "卡關時點擊左側「💡 請求 AI 階梯提示」，將依序提供：方向提示 → 係數與口徑提示 → 數據檢核提示。";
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
        "送出作答後，系統將依固定規準檢查「範疇、係數口徑、活動數據與反幻覺原則」，並標記 Adopt / Revise / Reject。";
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
    activityUnitTagEl.textContent = c.activityUnit;

    const saved = state.submissions[caseId];
    document.querySelectorAll('input[name="scope"]').forEach((r) => {
      r.checked = saved ? r.value === saved.scope : false;
    });
    factorSelectEl.value = saved ? saved.factorId : "";
    insufficientCheckEl.checked = saved ? Boolean(saved.insufficient) : false;
    activityInputEl.value = saved && saved.activityVal !== "" && saved.activityVal !== null ? saved.activityVal : "";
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
    activityInputEl.disabled = checked;
    calcInputGroupEl.style.opacity = checked ? "0.6" : "1";
    if (checked) {
      activityInputEl.value = "";
    }
    computeAutoEmission();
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
        message: `你選了 ${input.scope}，但本題排放源與組織控制權歸屬應重新確認（可把滑鼠移到各範疇「？」查看定義）。`,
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
        status: "Adopt",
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

    // 3. Activity data & Auto-calculation / Anti-Hallucination Check
    if (c.requireInsufficient) {
      if (input.insufficient && input.factorId === "none_available") {
        verdicts.push({
          dimension: "3. 活動數據與反幻覺品質查核",
          status: "Adopt",
          message: "正確執行拒算機制！缺少物理活動量與官方係數時，不猜測、不編造，標記待補件。",
          source: "環境部溫室氣體查驗指引／研究反幻覺原則"
        });
      } else {
        verdicts.push({
          dimension: "3. 活動數據與反幻覺品質查核",
          status: "Reject",
          message: "【查無依據，禁止盲算】本題僅有金額 15,000 元且無對應係數，不得填入數值硬套其他係數估算；請選擇「查無對應官方係數」並勾選「待補件／禁止盲算」。",
          source: "環境部溫室氣體查驗指引／研究反幻覺原則"
        });
        errors.push("缺係數卻硬算(幻覺風險)");
      }
    } else {
      if (input.insufficient) {
        verdicts.push({
          dimension: "3. 活動數據與自動計算核對",
          status: "Revise",
          message: "本題已有完整物理活動數據且受控係數表有明確官方係數，可以自動計算，請取消勾選「待補件」。",
          source: "受控官方係數表"
        });
        errors.push("誤判為缺資料");
      } else if (input.activityVal === "" || isNaN(Number(input.activityVal))) {
        verdicts.push({
          dimension: "3. 活動數據與自動計算核對",
          status: "Revise",
          message: `請在步驟 3 輸入本題的活動數據（單位：${c.activityUnit}），系統會自動計算結果。`,
          source: "活動數據輸入檢核"
        });
        errors.push("未填活動數據");
      } else {
        const actVal = Number(input.activityVal);
        const diff = Math.abs(actVal - c.activityAmount);

        if (diff <= c.activityTolerance) {
          if (chosenFactor && chosenFactor.id === c.expectedFactorId && typeof input.emission === "number") {
            verdicts.push({
              dimension: "3. 活動數據與自動計算核對",
              status: "Adopt",
              message: `活動數據（${actVal} ${c.activityUnit}）正確！系統已自動套用公式算出 ${input.emission.toFixed(5)} 公噸 CO₂e。`,
              source: "自動公式：活動數據 × 官方係數 ÷ 1000"
            });
          } else {
            verdicts.push({
              dimension: "3. 活動數據與自動計算核對",
              status: "Revise",
              message: `活動數據（${actVal} ${c.activityUnit}）輸入正確，但因步驟 2 的係數口徑不符，系統自動算出的公噸數會跟著偏差，請修正係數！`,
              source: "自動公式：活動數據 × 官方係數 ÷ 1000"
            });
          }
        } else {
          let msg = `你輸入的活動數據（${actVal} ${c.activityUnit}）與題目給定的物理用量不符，請重新核對題目數字。`;
          if (c.id === "case3" && (Math.abs(actVal - 345) < 1 || Math.abs(actVal - 690) < 1)) {
            msg = `你輸入了 ${actVal}，但題目是「2 位同事 × 來回 2 趟 × 單程 345 公里」的總延人公里數喔！`;
          }
          verdicts.push({
            dimension: "3. 活動數據與自動計算核對",
            status: "Revise",
            message: msg,
            source: "活動數據輸入檢核"
          });
          errors.push("活動數據輸入偏差");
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

    const entries = Object.entries(errMap);
    if (entries.length === 0) {
      errorStatsContainerEl.className = "empty-state";
      errorStatsContainerEl.textContent =
        Object.keys(state.submissions).length === 0
          ? "送出作答後，這裡會統計你在本次練習中的錯誤類型（如：範疇混淆、係數口徑誤用、活動數據誤判、無依據硬算），供教學檢核使用。"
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
              <div class="verdict-body">對應教學建議：針對此項目可觸發 AI 階梯提示 Level 2~3 加強「口徑核對」與「活動數據檢核」。</div>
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
    const rawActivity = activityInputEl.value.trim();
    const activityVal = rawActivity === "" ? "" : Number(rawActivity);
    const emission = computeAutoEmission();
    const rationale = rationaleInputEl.value.trim();

    const evalResult = evaluateCase(c, { scope, factorId, insufficient, activityVal, emission, rationale });
    state.submissions[c.id] = {
      scope,
      factorId,
      insufficient,
      activityVal,
      emission,
      rationale,
      ...evalResult
    };

    renderCaseList();
    renderVerdicts();
    rebuildErrorCountsAndDashboard();
  }

  // Clamp tooltip popovers inside viewport so they never clip off edges
  function adjustTooltipPosition(tipEl) {
    const pop = tipEl.querySelector(".tip-pop");
    if (!pop) return;
    pop.style.left = "50%";
    pop.style.transform = "translateX(-50%) translateY(0)";
    const rect = pop.getBoundingClientRect();
    let shiftX = 0;
    if (rect.left < 10) {
      shiftX = 10 - rect.left;
    } else if (rect.right > window.innerWidth - 10) {
      shiftX = window.innerWidth - 10 - rect.right;
    }
    if (shiftX !== 0) {
      pop.style.left = `calc(50% + ${shiftX}px)`;
    }
  }

  document.querySelectorAll(".help-tip").forEach((tip) => {
    tip.addEventListener("mouseenter", () => adjustTooltipPosition(tip));
    tip.addEventListener("focus", () => adjustTooltipPosition(tip));
  });

  // Event listeners
  factorSelectEl.addEventListener("change", updateFactorPreview);
  activityInputEl.addEventListener("input", computeAutoEmission);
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
    factorSelectEl.value = "elec_113"; // 故意用舊年度係數 0.474
    insufficientCheckEl.checked = false;
    toggleInsufficientUI();
    activityInputEl.value = "2500";
    rationaleInputEl.value = "示範常見錯誤：輸入 2500 度，但誤選 113 年舊係數 0.474，導致自動計算多出排放量";
    updateFactorPreview();
    state.hintLevels["case2"] = 2;
    renderHints();
    submitCurrentCase();
  });

  document.getElementById("demoAllDoneBtn").addEventListener("click", () => {
    const presets = {
      case1: { scope: "Scope 1", factorId: "gasoline_604", insufficient: false, activityVal: 120, rationale: "公司自有公務車用油，採 6.0.4 車用汽油係數自動換算" },
      case2: { scope: "Scope 2", factorId: "elec_114_ind", insufficient: false, activityVal: 2500, rationale: "114 年度企業辦公室用電，採能源署產業係數 0.466" },
      case3: { scope: "Scope 3", factorId: "thsr_pkm", insufficient: false, activityVal: 1380, rationale: "2 人高鐵來回共 4 趟 1,380 延人公里" },
      case4: { scope: "Scope 3", factorId: "none_available", insufficient: true, activityVal: "", rationale: "僅有金額且無對應係數，標記待補件" }
    };
    cases.forEach((c) => {
      const p = presets[c.id];
      const f = getFactorById(p.factorId);
      const emission = !p.insufficient && f && f.value !== null ? (p.activityVal * f.value) / 1000 : null;
      const evalResult = evaluateCase(c, { ...p, emission });
      state.submissions[c.id] = { ...p, emission, ...evalResult };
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
      textToSpeak += "請選擇排放範疇與受控係數，並輸入活動數據讓系統自動計算；需要定義或公式可把滑鼠移到問號圖示上查看。";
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
