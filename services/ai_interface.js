/**
 * 預留外部生成式 AI 接口模組 (AI Interface Layer)
 * 預設模式為 mock_fixed（固定規則簡單回覆，免 API Key、穩定運作）。
 * 未來只需於介面上設定 provider / endpoint / apiKey，即可切換為真實 LLM 生成式引導。
 */
window.AIInterface = (function () {
  const DEFAULT_CONFIG = {
    provider: "mock_fixed", // "mock_fixed" | "gemini" | "openai_compatible"
    endpoint: "",
    model: "gemini-2.5-flash",
    apiKey: ""
  };

  let currentConfig = { ...DEFAULT_CONFIG };

  function getConfig() {
    return { ...currentConfig };
  }

  function setConfig(nextConfig) {
    currentConfig = { ...DEFAULT_CONFIG, ...nextConfig };
    return getConfig();
  }

  function resetConfig() {
    currentConfig = { ...DEFAULT_CONFIG };
    return getConfig();
  }

  function buildGuidedSystemPrompt(currentCase, factors) {
    const factorSummary = factors
      .map((f) => `- ${f.name}: ${f.value === null ? "無係數(禁止估算)" : f.value + " " + f.unit}｜來源：${f.source}`)
      .join("\n");

    return [
      "你是『企業溫室氣體盤查初學者引導助教』，必須嚴格遵守以下教師規則：",
      "1. 【防代做原則】只能提供方向提示、概念澄清或錯誤定位，絕對不可直接輸出最終數值答案。",
      "2. 【受控知識庫】只能引用下列核定係數與來源，嚴禁自行編造未列出的係數：",
      factorSummary,
      "3. 【誠實標記限制】若資料不足或查無係數，必須明確告知使用者「查無依據，應標記待補件」，不得猜測。",
      `4. 【目前題目背景】${currentCase.title}：${currentCase.prompt}`
    ].join("\n");
  }

  function matchFixedRule(userQuestion, currentCase) {
    const q = (userQuestion || "").trim().toLowerCase();
    if (!q) {
      return "請先輸入你的盤查問題，或點擊上方的常見問題標籤。";
    }

    for (const rule of window.GHG_DATA.fixedQaRules) {
      if (rule.keywords.some((kw) => q.includes(kw.toLowerCase()))) {
        return rule.reply;
      }
    }

    return [
      `【固定簡單回覆（目前題目：${currentCase.shortTitle}）】`,
      "目前系統運作於「固定規則引導模式（已預留 LLM API 接口）」。針對你的問題，建議先確認三件事：",
      "① 排放源屬於公司自有（範疇一）、外購電力（範疇二）或外部活動（範疇三）？",
      "② 對照右上角「受控係數表」的年份與適用對象是否吻合？",
      "③ 算式單位是否已從 kg CO₂e 除以 1000 換算成公噸 CO₂e？",
      "（如需針對任意語句做即時生成式對話，可點右上角「🔌 AI 接口設定」接入外部 API。）"
    ].join("\n");
  }

  async function callGemini(systemPrompt, userQuestion) {
    const model = currentConfig.model || "gemini-2.5-flash";
    const endpoint =
      currentConfig.endpoint && currentConfig.endpoint.trim()
        ? currentConfig.endpoint.trim()
        : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(currentConfig.apiKey)}`;

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: userQuestion }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 350 }
      })
    });

    if (!res.ok) {
      throw new Error(`Gemini API HTTP ${res.status}`);
    }
    const json = await res.json();
    const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      throw new Error("未收到有效回覆內容");
    }
    return text;
  }

  async function callOpenAICompatible(systemPrompt, userQuestion) {
    const endpoint = currentConfig.endpoint.trim();
    const model = currentConfig.model || "gpt-4o-mini";

    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${currentConfig.apiKey}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userQuestion }
        ]
      })
    });

    if (!res.ok) {
      throw new Error(`API HTTP ${res.status}`);
    }
    const json = await res.json();
    const text = json?.choices?.[0]?.message?.content;
    if (!text) {
      throw new Error("未收到有效回覆內容");
    }
    return text;
  }

  async function requestAIGuidance(userQuestion, currentCase) {
    const systemPrompt = buildGuidedSystemPrompt(currentCase, window.GHG_DATA.factors);

    if (currentConfig.provider === "mock_fixed" || !currentConfig.apiKey.trim()) {
      return {
        mode: "mock_fixed",
        text: matchFixedRule(userQuestion, currentCase)
      };
    }

    try {
      if (currentConfig.provider === "gemini") {
        const text = await callGemini(systemPrompt, userQuestion);
        return { mode: "gemini", text };
      }
      if (currentConfig.provider === "openai_compatible") {
        if (!currentConfig.endpoint.trim()) {
          throw new Error("缺少 API Endpoint");
        }
        const text = await callOpenAICompatible(systemPrompt, userQuestion);
        return { mode: "openai_compatible", text };
      }
    } catch (err) {
      return {
        mode: "fallback_fixed",
        text: `⚠️ 外部 AI 接口連線失敗（${err.message}），已自動退回固定安全引導模式：\n\n` +
          matchFixedRule(userQuestion, currentCase)
      };
    }

    return {
      mode: "mock_fixed",
      text: matchFixedRule(userQuestion, currentCase)
    };
  }

  return {
    getConfig,
    setConfig,
    resetConfig,
    buildGuidedSystemPrompt,
    requestAIGuidance
  };
})();
