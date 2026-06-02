// ===== AI 日程系统 =====
// 独立模块：AI 日程生成 + 副 API 管理
// 依赖：database.js (AppDB), wechat.js (ChatManager, buildFullAIContext)
// 运行时依赖：script.js (SettingsManager, VirtualCalendar) - 仅调用时使用

// ===== 副 API 管理器 =====
const SecondaryApiManager = {

    // 获取副 API 配置
    // 如果副 API 未配置，自动回退到主 API
    async getConfig() {
        try {
            const urlRecord = await AppDB.scheduleApiConfig.get('api_url');
            const keyRecord = await AppDB.scheduleApiConfig.get('api_key');
            const modelRecord = await AppDB.scheduleApiConfig.get('model_name');
            const tempRecord = await AppDB.scheduleApiConfig.get('temperature');

            // 副 API 必须同时有 url 和 key 才算配置了
            if (urlRecord?.value && keyRecord?.value) {
                return {
                    apiUrl: urlRecord.value,
                    apiKey: keyRecord.value,
                    modelName: modelRecord?.value || '',
                    temperature: tempRecord?.value ?? 0.7,
                    isSecondary: true
                };
            }
        } catch (e) {
            console.warn('[副API] 读取配置失败:', e);
        }

        // 回退到主 API
        if (typeof SettingsManager !== 'undefined') {
            const mainConfig = await SettingsManager.getAiConfig();
            return {
                apiUrl: mainConfig.apiUrl,
                apiKey: mainConfig.apiKey,
                modelName: mainConfig.modelName,
                temperature: mainConfig.temperature,
                isSecondary: false
            };
        }

        return null;
    },

    // 保存副 API 配置
    async saveConfig(config) {
        await AppDB.scheduleApiConfig.put({ key: 'api_url', value: config.apiUrl || '' });
        await AppDB.scheduleApiConfig.put({ key: 'api_key', value: config.apiKey || '' });
        await AppDB.scheduleApiConfig.put({ key: 'model_name', value: config.modelName || '' });
        await AppDB.scheduleApiConfig.put({ key: 'temperature', value: config.temperature ?? 0.7 });
    },

    // 测试连接并获取模型列表
    async testConnection(apiUrl, apiKey) {
        if (!apiUrl || !apiKey) {
            throw new Error('请输入API地址和密钥');
        }
        const provider = window.detectApiProvider ? window.detectApiProvider(apiUrl) : 'openai-compatible';
        return await window.fetchModelList(apiUrl, apiKey, provider);
    }
};


// ===== 副 API 调用函数 =====
// 签名与 window.callAIAPI 完全一致（5 个参数）
// 未配置副 API 时自动回退到主 API
async function callSecondaryAIAPI(userMessage, chatHistory = [], onChunk = null, customPrompt = null, customTemperature = null) {
    const config = await SecondaryApiManager.getConfig();

    if (!config) {
        throw new Error('未配置任何API');
    }

    // 如果是回退到主 API，直接调用 callAIAPI
    if (!config.isSecondary && typeof window.callAIAPI === 'function') {
        return await window.callAIAPI(userMessage, chatHistory, onChunk, customPrompt, customTemperature);
    }

    // 使用副 API 直接调用
    const apiUrl = config.apiUrl;
    const apiKey = config.apiKey;
    const modelName = config.modelName;
    const temperature = customTemperature !== null ? customTemperature : (config.temperature || 0.7);

    if (!apiUrl || !apiKey) {
        throw new Error('副API未配置完整');
    }

    // 构建 endpoint
    const provider = window.detectApiProvider ? window.detectApiProvider(apiUrl) : 'openai-compatible';
    const endpoint = window.buildApiEndpoint ? window.buildApiEndpoint(apiUrl, provider) : (() => {
        let ep = apiUrl.replace(/\/+$/, '');
        if (!ep.endsWith('/chat/completions')) { if (!/\/v\d+/.test(ep)) ep += '/v1'; ep += '/chat/completions'; }
        return ep;
    })();

    // 构建 messages 数组
    const messages = [];
    if (customPrompt) {
        messages.push({ role: 'system', content: customPrompt });
    }
    if (chatHistory && chatHistory.length > 0) {
        messages.push(...chatHistory);
    }
    messages.push({ role: 'user', content: userMessage });

    const requestBody = window.buildApiBody
        ? window.buildApiBody(messages, modelName, temperature, !!onChunk, provider)
        : { model: modelName, messages: messages, temperature: temperature, stream: !!onChunk };

    const response = await window.callApiViaBridge(endpoint, {
        method: 'POST',
        headers: window.buildApiHeaders ? window.buildApiHeaders(apiKey, provider) : {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
        const errorText = await response.text().catch(() => '');
        throw new Error(`副API请求失败: ${response.status} ${errorText}`);
    }

    // 流式响应（与 callAIAPI 对齐：以 response.body 是否可读为准；
    // APK 桥接响应无 .body，自动落到下方非流式分支，避免 getReader 崩溃）
    if (onChunk && response.body && typeof response.body.getReader === 'function') {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullContent = '';

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            const chunk = decoder.decode(value, { stream: true });
            const lines = chunk.split('\n').filter(line => line.trim().startsWith('data:'));

            for (const line of lines) {
                const data = line.replace(/^data:\s*/, '');
                if (data === '[DONE]') continue;

                try {
                    const content = window.parseStreamChunk
                        ? window.parseStreamChunk(line, provider)
                        : (JSON.parse(data).choices?.[0]?.delta?.content || '');
                    if (content) {
                        fullContent += content;
                        onChunk(content);
                    }
                } catch (e) {
                    // 忽略解析错误
                }
            }
        }

        return fullContent;
    }

    // 非流式响应
    const data = await response.json();
    // 检测 HTTP 200 但 body 携带 error（部分中转站行为，与 callAIAPI 对齐）
    if (data.error && !data.choices) {
        throw new Error('API 错误: ' + (data.error.message || data.error.type || JSON.stringify(data.error)));
    }
    return window.parseApiResponse ? window.parseApiResponse(data, provider) : (data.choices?.[0]?.message?.content || '');
}

window.callSecondaryAIAPI = callSecondaryAIAPI;
window.SecondaryApiManager = SecondaryApiManager;


// ===== APK 后端站点列表（双站冗余）=====
// APK 端 fetch 必须用绝对 URL（本地 https://localhost 跨域到 Netlify 域）
// 双站轮询：网络异常或 5xx 自动试下一个；4xx 立即返回（请求本身错误，换站无意义）
// 两站需保持代码完全一致 + SESSION_SECRET / ACTIVATION_KEY 环境变量相同
const APK_BACKEND_URLS = [
    'https://winterrain270.netlify.app',
    'https://c-rain520.netlify.app'
];
window.APK_BACKEND_URLS = APK_BACKEND_URLS;

async function fetchAPKBackend(path, options) {
    let lastError = null;
    for (const base of APK_BACKEND_URLS) {
        try {
            const resp = await fetch(base + path, options);
            if (resp.status < 500) return resp;
            lastError = new Error(`status ${resp.status} from ${base}`);
        } catch (e) {
            lastError = e;
        }
    }
    throw lastError || new Error('all APK backend endpoints failed');
}
window.fetchAPKBackend = fetchAPKBackend;

// ===== 远端 prompt 中继 =====
// Web 端：相对 URL + cookie；APK 端：绝对 URL（双站回退）+ Bearer token
// 鉴权由 auth-gate Edge Function 自动负责
// 调用方负责把结果存到局部变量复用（循环内不重复 fetch）
async function getRemotePrompt(id) {
    const isAPK = !!(window.NativeApp && window.NativeApp.isNative);

    const buildHeaders = () => {
        const h = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
        if (isAPK) {
            const token = localStorage.getItem('apk_netlify_token');
            if (!token) throw new Error('APK token missing');
            h['Authorization'] = `Bearer ${token}`;
        }
        return h;
    };

    const doFetch = async () => {
        const opts = {
            method: 'POST',
            credentials: isAPK ? 'omit' : 'include',
            headers: buildHeaders(),
            body: JSON.stringify({ id })
        };
        return isAPK
            ? fetchAPKBackend('/.netlify/functions/get-prompt', opts)
            : fetch('/.netlify/functions/get-prompt', opts);
    };

    let resp = await doFetch();

    // APK 端 401 → token 过期，自动用激活码续期重试一次
    if (resp.status === 401 && isAPK && window.DeviceLock) {
        const code = localStorage.getItem(window.DeviceLock.STORAGE_KEYS.ACTIVATION_CODE);
        const did = await window.DeviceLock.getDeviceId();
        if (code && did) {
            try {
                await window.DeviceLock.fetchAndStoreNetlifyToken(code, did);
                resp = await doFetch();
            } catch (refreshErr) {
                throw new Error(`token refresh failed: ${refreshErr.message}`);
            }
        }
    }

    if (!resp.ok) throw new Error(`prompt fetch failed: ${resp.status}`);
    const data = await resp.json();
    if (!data.prompt) throw new Error('prompt empty');
    return data.prompt;
}
window.getRemotePrompt = getRemotePrompt;


// ===== AI 日程管理器 =====
const ScheduleManager = {

    // 重试配置（收敛：1 次首发 + 2 次重试 = 最多 3 次；间隔 30s、60s，无 5 分钟档）
    MAX_RETRIES: 2,
    // 索引1→第1次重试等待，索引2→第2次重试等待（[0] 占位不用）
    RETRY_DELAYS: [0, 30000, 60000],

    // Step 3 运行时状态
    _contactTimers: {},
    _midnightTimer: null,
    // 日程生成并发去重：同一联系人同一时刻只跑一个生成（in-flight Promise）
    _scheduleGenerating: {},
    // 消息路径后台生成的"当日失败退避"标记：值为失败当天日期串
    _scheduleFailedDate: {},

    // ===== 核心方法：获取或生成今日日程 =====
    async getOrGenerateSchedule(contactId) {
        const mode = await this.loadScheduleMode(contactId);
        if (mode === 'off') return null;

        const today = this.getTodayString();
        const now = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
        const half = 'full';

        // 查数据库是否已有今日日程
        try {
            const existing = await AppDB.aiSchedules
                .where('[contactId+date]')
                .equals([String(contactId), today])
                .toArray();

            const match = existing.find(s => s.half === half);
            if (match) return match;
        } catch (e) {
            console.error('[日程] 查询数据库失败:', e);
        }

        // 没有 → 调 API 生成（并发去重：同一联系人同时只跑一个生成，避免重复写库/重复消耗）
        if (this._scheduleGenerating[contactId]) {
            return await this._scheduleGenerating[contactId];
        }
        const _genPromise = this.generateSchedule(contactId, half)
            .finally(() => { delete this._scheduleGenerating[contactId]; });
        this._scheduleGenerating[contactId] = _genPromise;
        return await _genPromise;
    },

    // ===== 调 API 生成日程 =====
    async generateSchedule(contactId, half) {
        const contact = await AppDB.contacts.get(contactId);
        if (!contact) {
            console.warn('[日程] 联系人不存在:', contactId);
            return null;
        }

        const persona = contact.persona || null;
        if (!persona) {
            console.warn('[日程] 联系人无人设:', contactId);
            return null;
        }

        // 获取对话历史
        const history = await ChatManager.getChatHistory(contactId);
        const settingsRecord = await AppDB.appSettings.get(`chat_settings_${contactId}`);
        const contextLimit = settingsRecord?.value?.contextLimit || 50;
        const limitedHistory = history.slice(-contextLimit);
        const recentMessages = limitedHistory.map(msg => ({
            content: msg.content || msg.text || ''
        }));

        // 构建完整 AI 上下文（复用 wechat.js 的 buildFullAIContext）
        const context = await buildFullAIContext(persona, contactId, recentMessages);
        if (!context) {
            console.error('[日程] 构建AI上下文失败');
            return null;
        }

        // 获取风格设置
        const style = await this.loadScheduleStyle(contactId);
        const styleCustomText = style === 'custom' ? await this.loadScheduleStyleCustom(contactId) : '';

        // 获取昨日日程摘要
        const yesterday = this.getYesterdayString();
        let yesterdaySummary = '';
        try {
            const yesterdayRecords = await AppDB.aiSchedules
                .where('[contactId+date]')
                .equals([String(contactId), yesterday])
                .toArray();

            if (yesterdayRecords.length > 0) {
                const lastRecord = yesterdayRecords[yesterdayRecords.length - 1];
                if (lastRecord.schedule) {
                    yesterdaySummary = lastRecord.schedule
                        .map(s => {
                            let line = `${s.time} ${s.activity}`;
                            if (s.mood) line += `（${s.mood}）`;
                            if (s.inner) line += `\n  内心：${s.inner}`;
                            return line;
                        })
                        .join('\n');
                }
            }
        } catch (e) {
            console.warn('[日程] 获取昨日日程失败:', e);
        }

        // 提取最近对话中的计划/约定
        const recentPlans = this.extractPlansFromHistory(limitedHistory);

        // 构建提示词
        const personaName = persona.name || contact.nickname || '对方';
        const systemPrompt = this.buildSchedulePrompt(
            context, personaName, half, style, styleCustomText, yesterdaySummary, recentPlans
        );

        const userMessage = '请生成日程。';

        // 带重试的 API 调用
        let response = null;
        let retries = 0;

        while (retries <= this.MAX_RETRIES) {
            try {
                console.log(`[日程] 生成中 (第${retries + 1}次): ${contactId}`);
                response = await callSecondaryAIAPI(userMessage, [], null, systemPrompt, 0.8);
                if (response) break;
            } catch (e) {
                console.error(`[日程] API调用失败 (第${retries + 1}次):`, e);
            }

            retries++;
            if (retries > this.MAX_RETRIES) break;

            const delay = retries < this.RETRY_DELAYS.length
                ? this.RETRY_DELAYS[retries]
                : 300000; // 5分钟

            if (delay > 0) {
                console.log(`[日程] ${delay / 1000}秒后重试...`);
                await new Promise(r => setTimeout(r, delay));
            }
        }

        if (!response) {
            console.error(`[日程] ${this.MAX_RETRIES + 1}次尝试后仍失败，进入降级模式`);
            return null;
        }

        // 解析 JSON
        const parsed = this.parseScheduleResponse(response);
        if (!parsed) {
            console.error('[日程] JSON解析失败');
            return null;
        }

        // 存入数据库
        const record = {
            contactId: String(contactId),
            date: this.getTodayString(),
            half: half,
            style: style,
            schedule: parsed.schedule,
            wakeTime: parsed.wakeTime || '07:00',
            sleepTime: parsed.sleepTime || '23:00',
            personalitySnapshot: parsed.personalitySnapshot || null,
            generatedAt: Date.now()
        };

        try {
            const id = await AppDB.aiSchedules.add(record);
            record.id = id;
            console.log(`[日程] 生成成功: ${contactId}, ${record.schedule.length}个时段`);
        } catch (e) {
            console.error('[日程] 存储失败:', e);
        }

        return record;
    },

    // ===== 构建日程生成提示词（感知日程引擎 v2） =====
    buildSchedulePrompt(context, personaName, half, style, styleCustomText, yesterdaySummary, recentPlans) {
        const now = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
        const dateStr = now.toLocaleDateString('zh-CN', {
            year: 'numeric', month: 'long', day: 'numeric', weekday: 'long'
        });

        // 时间范围
        const timeRange = '00:00 到 23:59（全天）';

        // 风格指令
        let styleInstruction = '';
        switch (style) {
            case 'realistic':
                styleInstruction = '偏向真实日常：吃饭、通勤、工作/学习等日常琐事。';
                break;
            case 'romantic':
                styleInstruction = '偏向浪漫：日程中多一些与对方相关的想念场景。';
                break;
            case 'busy':
                styleInstruction = '偏向忙碌：安排密集紧凑，空闲时间少。';
                break;
            case 'lazy':
                styleInstruction = '偏向慵懒：节奏慢，经常发呆刷手机赖床。';
                break;
            case 'custom':
                if (styleCustomText) {
                    styleInstruction = styleCustomText;
                }
                break;
            default:
                styleInstruction = '';
        }

        return `${context.aiPersonaInfo || ''}

${context.userPersonaInfo || ''}

${context.relationshipInfo || ''}
${context.worldbookForceContent ? `
══════════ 【⚠️核心世界观 · 必须严格遵守】 ══════════
（以下设定优先级高于"背景知识"，必须严格遵守。但不得违背【你的人设】中的角色个性 — 规则是补强，不是替代。）
${context.worldbookForceContent}
═══════════════════════════════════════════════
` : ''}
${context.socialNetworkContent || ''}

${context.worldbookContent ? '【背景知识】\n' + context.worldbookContent : ''}

${context.memoryContent || ''}

══════════════════════════════════════
【任务】为${personaName}安排今天的日程

今天是${dateStr}。
时间范围：${timeRange}
${styleInstruction ? '风格偏好：' + styleInstruction + '\n' : ''}
${yesterdaySummary ? '【昨日回顾】\n' + yesterdaySummary + '\n' : ''}${recentPlans ? '【最近对话中提到的计划/约定】\n' + recentPlans + '\n' : ''}
以下不是规则，而是一些提醒——帮助你更真实地思考这个人的一天：

┌─ 关于你的身体 ─┐
体力是一条曲线，不是开关。起床后缓慢爬升，午后可能有一段低谷，傍晚回升或继续走低。你清楚自己什么时候容易犯困、什么时候比较有精神。生理状态（饿了、困了、身体不适）会悄悄影响你做事的方式和心情。

┌─ 关于你的情绪 ─┐
情绪有惯性。上一个时段的心情不会在下一个时段归零——它会残留、渗透、慢慢淡去，或者被新事件覆盖。
不需要每个时段都标注不同的情绪。如果没什么特别的事，心情可以是平淡的、模糊的、说不上来的。

┌─ 关于你的内心独白(inner) ─┐
这是你不为任何人表演的私密频道。可以是一闪而过的念头、对刚才某件事的回味、一段自言自语、甚至毫无意义的大脑待机噪音。
并非每个时段都需要深刻的独白——有时人在发呆，脑子里真的什么都没想。inner和activity可以完全无关：手上在做一件事，脑子里想着另一件完全不搭边的事。

┌─ 关于对方({{user}}) ─┐
你不会时时刻刻想着对方。注意力是稀疏的——你有自己的生活，对方只是其中一部分。
"想到ta"和"主动联系ta"是两码事。可能想了一下就继续做自己的事了。missing（想念）和 reachOutWillingness（主动联系意愿）是独立的两个数值。missing 可以很高而 reachOutWillingness 为 0，反过来也可能因为无聊想找人聊天而 reachOutWillingness 不为零，但此刻并不特别想念。大多数时段，这两个值都是 0——这才是真实的常态。

┌─ 关于你的一天 ─┐
不要强行填满每一分钟。人的一天有很多"无意义"的间隙：发呆、刷手机、走神、等外卖、排队。生活有摩擦力——事情不会总是按计划进行。可能迟到、可能临时改变主意、可能被打断。
不要强行凑整点时间。真实的生活节奏是不规则的：7:42起床、12:17出门、15:03发现饿了。

┌─ 关于表里不一 ─┐
activity 是别人能看到的你在做什么，inner 是你此刻真正在想什么。
这两者可以完全撕裂：笑着和同事聊天（activity）的同时内心烦躁想下班（inner）。
不需要刻意制造撕裂——如果此刻表里一致，那就是一致的。

┌─ 关于看手机 ─┐
phoneAvailability 不是"能不能用手机"而是"手机在你注意力中的占比"。
开会时手机放桌上：物理上能看，但注意力不在手机上——phoneAvailability 应该低。躺在床上刷手机：注意力完全在手机上——phoneAvailability 高。
走路时偶尔看一眼：中等。能看手机 ≠ 会看手机。

┌─ 关于时段切换 ─┐
transitionPulse 是你进入这个新时段时的"情绪脉冲"。
下班的解脱感、走进教室的抗拒感、吃到好吃的那一刻的满足感。不是所有切换都有明显脉冲——平淡地从A到B也很正常，此时为 0。

──────────────────────────────────────

首先根据${personaName}的性格和当前状态，填写 personalitySnapshot（今天的性格快照）。
然后按照你的身份、习惯、性格，写出你这段时间的安排。
时间跨度随意，做什么就写什么，要具体真实。

直接输出JSON（不要markdown标记）：
{
  "wakeTime": "HH:MM",
  "sleepTime": "HH:MM",
  "personalitySnapshot": {
    "todayMood": "今天的整体基调",
    "phoneAddiction": 0到1,
    "socialEnergyType": "introvert 或 extrovert 或 ambivert",
    "lonelinessSensitivity": 0到1,
    "expressionTendency": 0到1,
    "anxietyResistance": 0到1,
    "impulsiveness": 0到1,
    "sleepSensitivity": 0到1,
    "thresholdBase": 50到200之间的数字
  },
  "schedule": [
    {
      "time": "HH:MM",
      "activity": "你在做什么",
      "location": "你在哪里",
      "socialContext": "周围有谁（null如果独处）",
      "inner": "你此刻的内心独白（null如果脑子放空）",
      "physicalEnergy": 0到1,
      "mood": "你的心情",
      "phoneAvailability": 0到1,
      "stimulusModifiers": {
        "loneliness": -10到+10,
        "boredom": -10到+10,
        "missing": -10到+10,
        "expressionUrge": -10到+10,
        "anxiety": -10到+10
      },
      "thresholdOffset": -100到+100,
      "reachOutWillingness": 0到1,
      "transitionPulse": 0到100,
      "memoryTrigger": "这个时段可能触发的记忆片段（null如果没有）",
      "traceText": "想记录到踪迹的一句话（null如果不想记录）"
    }
  ]
}`;
    },

    // ===== 解析日程响应（感知日程引擎 v2） =====
    parseScheduleResponse(response) {
        try {
            let jsonStr = response;

            // 尝试提取 JSON 块（处理 AI 可能添加的多余文字）
            const jsonMatch = response.match(/\{[\s\S]*\}/);
            if (jsonMatch) jsonStr = jsonMatch[0];

            const parsed = JSON.parse(jsonStr);

            if (!parsed.schedule || !Array.isArray(parsed.schedule)) {
                console.error('[日程] 响应缺少 schedule 数组');
                return null;
            }

            // 数字解析辅助函数：统一处理string/number/undefined
            const parseNum = (val, fallback, min = -Infinity, max = Infinity) => {
                const n = typeof val === 'string' ? parseFloat(val) : val;
                if (typeof n !== 'number' || isNaN(n)) return fallback;
                return Math.max(min, Math.min(max, n));
            };

            // 规范化 personalitySnapshot（如果存在）
            if (parsed.personalitySnapshot) {
                const ps = parsed.personalitySnapshot;
                ps.phoneAddiction = parseNum(ps.phoneAddiction, 0.5, 0, 1);
                ps.lonelinessSensitivity = parseNum(ps.lonelinessSensitivity, 0.5, 0, 1);
                ps.expressionTendency = parseNum(ps.expressionTendency, 0.5, 0, 1);
                ps.anxietyResistance = parseNum(ps.anxietyResistance, 0.5, 0, 1);
                ps.impulsiveness = parseNum(ps.impulsiveness, 0.5, 0, 1);
                ps.sleepSensitivity = parseNum(ps.sleepSensitivity, 0.5, 0, 1);
                ps.thresholdBase = parseNum(ps.thresholdBase, 100, 50, 200);
                if (!ps.todayMood || typeof ps.todayMood !== 'string') ps.todayMood = '平淡';
                if (!['introvert', 'extrovert', 'ambivert'].includes(ps.socialEnergyType)) ps.socialEnergyType = 'ambivert';
            }

            // 过滤无效条目（必须有 time 和 activity）
            parsed.schedule = parsed.schedule.filter(s => s.time && s.activity);
            if (parsed.schedule.length === 0) {
                console.error('[日程] 没有有效的日程条目');
                return null;
            }

            // 规范化每个条目
            parsed.schedule.forEach(s => {
                s.triggered = false;

                // 核心数值字段
                s.physicalEnergy = parseNum(s.physicalEnergy, 0.5, 0, 1);
                s.phoneAvailability = parseNum(s.phoneAvailability, 0.5, 0, 1);
                s.reachOutWillingness = parseNum(s.reachOutWillingness, 0, 0, 1);
                s.thresholdOffset = parseNum(s.thresholdOffset, 0, -100, 100);
                s.transitionPulse = parseNum(s.transitionPulse, 0, 0, 100);

                // stimulusModifiers 对象校验
                if (!s.stimulusModifiers || typeof s.stimulusModifiers !== 'object') {
                    s.stimulusModifiers = { loneliness: 0, boredom: 0, missing: 0, expressionUrge: 0, anxiety: 0 };
                } else {
                    const sm = s.stimulusModifiers;
                    sm.loneliness = parseNum(sm.loneliness, 0, -10, 10);
                    sm.boredom = parseNum(sm.boredom, 0, -10, 10);
                    sm.missing = parseNum(sm.missing, 0, -10, 10);
                    sm.expressionUrge = parseNum(sm.expressionUrge, 0, -10, 10);
                    sm.anxiety = parseNum(sm.anxiety, 0, -10, 10);
                }

                // 字符串字段：缺失设为 null
                if (typeof s.inner !== 'string') s.inner = null;
                if (typeof s.socialContext !== 'string') s.socialContext = null;
                if (typeof s.memoryTrigger !== 'string') s.memoryTrigger = null;
                if (typeof s.traceText !== 'string') s.traceText = null;
                if (typeof s.mood !== 'string') s.mood = null;
                if (typeof s.location !== 'string') s.location = null;
            });

            // 按时间排序
            parsed.schedule.sort((a, b) => {
                const [ah, am] = a.time.split(':').map(Number);
                const [bh, bm] = b.time.split(':').map(Number);
                return (ah * 60 + am) - (bh * 60 + bm);
            });

            return parsed;
        } catch (e) {
            console.error('[日程] JSON解析失败:', e, '\n原文:', response?.substring(0, 500));
            return null;
        }
    },

    // ===== 设置存取方法（每个联系人独立，存入 appSettings 表）=====

    // 日程模式：'off' | '24h'
    async loadScheduleMode(contactId) {
        const record = await AppDB.appSettings.get(`schedule_mode_${contactId}`);
        return record?.value || 'off';
    },
    async saveScheduleMode(contactId, mode) {
        await AppDB.appSettings.put({ key: `schedule_mode_${contactId}`, value: mode });
    },

    // 日程风格：'realistic' | 'romantic' | 'busy' | 'lazy' | 'custom'
    async loadScheduleStyle(contactId) {
        const record = await AppDB.appSettings.get(`schedule_style_${contactId}`);
        return record?.value || 'realistic';
    },
    async saveScheduleStyle(contactId, style) {
        await AppDB.appSettings.put({ key: `schedule_style_${contactId}`, value: style });
    },

    // 自定义风格描述文本
    async loadScheduleStyleCustom(contactId) {
        const record = await AppDB.appSettings.get(`schedule_style_custom_${contactId}`);
        return record?.value || '';
    },
    async saveScheduleStyleCustom(contactId, text) {
        await AppDB.appSettings.put({ key: `schedule_style_custom_${contactId}`, value: text });
    },

    // 活跃度：'low' | 'medium' | 'high'
    async loadActivityLevel(contactId) {
        const record = await AppDB.appSettings.get(`activity_level_${contactId}`);
        return record?.value || 'medium';
    },
    async saveActivityLevel(contactId, level) {
        await AppDB.appSettings.put({ key: `activity_level_${contactId}`, value: level });
    },

    // 踪迹同步开关
    async loadTraceSyncEnabled(contactId) {
        const record = await AppDB.appSettings.get(`trace_sync_${contactId}`);
        return record?.value ?? true;  // 默认开启
    },
    async saveTraceSyncEnabled(contactId, enabled) {
        await AppDB.appSettings.put({ key: `trace_sync_${contactId}`, value: enabled });
    },

    // ===== 工具函数 =====

    // 获取今日日期字符串 YYYY-MM-DD
    getTodayString() {
        const d = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    },

    // 获取昨日日期字符串 YYYY-MM-DD
    getYesterdayString() {
        const d = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
        const yesterday = new Date(d);
        yesterday.setDate(yesterday.getDate() - 1);
        return `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
    },

    // 格式化当前时间为中文描述
    formatCurrentTime() {
        const d = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
        return d.toLocaleString('zh-CN', {
            month: 'long', day: 'numeric', weekday: 'long',
            hour: '2-digit', minute: '2-digit'
        });
    },

    // 获取当前时间之前的已完成日程摘要
    getPastScheduleSummary(record, currentTime) {
        if (!record?.schedule) return '';

        const [ch, cm] = currentTime.split(':').map(Number);
        const currentMin = ch * 60 + cm;

        return record.schedule
            .filter(s => {
                const [h, m] = s.time.split(':').map(Number);
                return h * 60 + m < currentMin;
            })
            .map(s => `${s.time} ${s.activity}`)
            .join('\n');
    },

    // 从最近对话中提取计划/约定
    extractPlansFromHistory(history) {
        const keywords = ['明天', '后天', '下午', '晚上', '一起', '约', '去', '来', '见面', '吃饭', '电影', '周末', '下周'];
        const plans = [];
        const recent = history.slice(-20);

        for (const msg of recent) {
            const text = msg.text || msg.content || '';
            if (text.length > 200) continue;
            if (keywords.some(k => text.includes(k))) {
                plans.push(text.substring(0, 100));
            }
        }

        return plans.length > 0 ? plans.join('\n') : '';
    },

    // ===== Step 3: per-contact 影响力设置 =====

    // 日程融入程度（统一所有通道）：'off' | 'light' | 'medium'
    async loadScheduleAffectLevel(contactId) {
        const r = await AppDB.appSettings.get(`schedule_affect_level_${contactId}`);
        return r?.value || 'medium';
    },
    async saveScheduleAffectLevel(contactId, val) {
        await AppDB.appSettings.put({ key: `schedule_affect_level_${contactId}`, value: val });
    },

    // 感知引擎开关：AI按日程自主触发聊天（走正常聊天API，线上/线下自适应）
    async loadEngineEnabled(contactId) {
        const r = await AppDB.appSettings.get(`schedule_engine_enabled_${contactId}`);
        return r?.value ?? true;  // 默认开启
    },
    async saveEngineEnabled(contactId, val) {
        await AppDB.appSettings.put({ key: `schedule_engine_enabled_${contactId}`, value: !!val });
    },

    // 生活轨迹开关：slot切换时产出第三人称生活旁白
    async loadLifeTraceEnabled(contactId) {
        const r = await AppDB.appSettings.get(`schedule_life_trace_${contactId}`);
        return r?.value === true;  // 默认关闭
    },
    async saveLifeTraceEnabled(contactId, val) {
        await AppDB.appSettings.put({ key: `schedule_life_trace_${contactId}`, value: !!val });
    },

    // ===== UI 批量存取（Settings界面用）=====

    async getContactSettings(contactId) {
        const [mode, style, customStyle, engineEnabled, lifeTrace] = await Promise.all([
            this.loadScheduleMode(contactId),
            this.loadScheduleStyle(contactId),
            this.loadScheduleStyleCustom(contactId),
            this.loadEngineEnabled(contactId),
            this.loadLifeTraceEnabled(contactId)
        ]);
        return { mode, style, customStyle, engineEnabled, lifeTrace };
    },

    async saveContactSettings(contactId, s) {
        await Promise.all([
            this.saveScheduleMode(contactId, s.mode || 'off'),
            this.saveScheduleStyle(contactId, s.style || 'realistic'),
            this.saveScheduleStyleCustom(contactId, s.customStyle || ''),
            this.saveEngineEnabled(contactId, s.engineEnabled ?? true),
            this.saveLifeTraceEnabled(contactId, s.lifeTrace === true)
        ]);
    },

    async getTodaySchedule(contactId) {
        const today = this.getTodayString();
        try {
            const records = await AppDB.aiSchedules
                .where('[contactId+date]')
                .equals([String(contactId), today])
                .toArray();
            return records.length > 0 ? records[0] : null;
        } catch (e) {
            console.error('[日程] 查询今日日程失败:', e);
            return null;
        }
    },

    initContact(contactId) {
        return this.initContactSchedule(contactId);
    },

    // 强制重新生成今日日程（先删旧数据）
    async forceRegenerate(contactId) {
        const today = this.getTodayString();
        try {
            const existing = await AppDB.aiSchedules
                .where('[contactId+date]')
                .equals([String(contactId), today])
                .toArray();
            for (const rec of existing) {
                await AppDB.aiSchedules.delete(rec.id);
            }
        } catch (e) {
            console.warn('[日程] 删除旧日程失败:', e);
        }
        return await this.getOrGenerateSchedule(contactId);
    },

    // ===== 核心运行时方法 =====

    // 获取当前时间对应的日程时段
    getCurrentSlot(schedule) {
        if (!schedule?.schedule || schedule.schedule.length === 0) return null;

        const now = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
        const currentMin = now.getHours() * 60 + now.getMinutes();

        let match = null;
        for (const slot of schedule.schedule) {
            const [h, m] = slot.time.split(':').map(Number);
            if (h * 60 + m <= currentMin) {
                match = slot;
            } else {
                break;
            }
        }
        return match;
    },

    // 只读当天缓存日程（不触发生成）——供消息路径使用
    async _getCachedSchedule(contactId) {
        const mode = await this.loadScheduleMode(contactId);
        if (mode === 'off') return null;
        const today = this.getTodayString();
        try {
            const existing = await AppDB.aiSchedules
                .where('[contactId+date]')
                .equals([String(contactId), today])
                .toArray();
            return existing.find(s => s.half === 'full') || null;
        } catch (e) {
            console.error('[日程] 查询数据库失败:', e);
            return null;
        }
    },

    // 后台异步生成今日日程：当日失败退避 + 并发去重(委托 getOrGenerateSchedule)；不阻塞、不抛出
    _kickBackgroundSchedule(contactId) {
        const today = this.getTodayString();
        if (this._scheduleFailedDate[contactId] === today) return; // 当日已失败 → 今天不再重试
        this.loadScheduleMode(contactId)
            .then(mode => {
                if (mode === 'off') return; // 关闭状态：不生成，也不打退避标记
                return this.getOrGenerateSchedule(contactId).then(rec => {
                    if (!rec) this._scheduleFailedDate[contactId] = today;
                    else if (this._scheduleFailedDate[contactId] === today) delete this._scheduleFailedDate[contactId];
                });
            })
            .catch(e => {
                this._scheduleFailedDate[contactId] = today;
                console.warn('[日程] 后台生成失败:', e);
            });
    },

    // 构建日程上下文 — 纯事实数据，不含任何行为指令
    async buildScheduleContext(contactId, channel) {
        // 消息路径只读缓存：绝不在此处阻塞等待生成（生成最长数十秒，会卡住当前消息）
        const record = await this._getCachedSchedule(contactId);
        if (!record?.schedule) {
            // 缓存未命中 → 后台异步生成（带并发锁与当日失败退避），本条消息优雅降级
            this._kickBackgroundSchedule(contactId);
            return '';
        }

        const slot = this.getCurrentSlot(record);
        if (!slot) return '';

        const idx = record.schedule.indexOf(slot);
        const prevSlot = idx > 0 ? record.schedule[idx - 1] : null;
        const nextSlot = idx < record.schedule.length - 1 ? record.schedule[idx + 1] : null;

        let context = '\n\n【当前生活状态参考】\n';
        if (prevSlot) {
            context += `前一段: ${prevSlot.time} ${prevSlot.activity}\n`;
        }
        context += `当前: ${slot.time} ${slot.activity}`;
        if (slot.location) context += ` (${slot.location})`;
        if (slot.mood) context += ` [${slot.mood}]`;
        if (slot.physicalEnergy != null) context += ` 体力:${slot.physicalEnergy}`;
        context += '\n';
        if (slot.inner) {
            context += `内心: ${slot.inner}\n`;
        }
        if (nextSlot) {
            context += `接下来: ${nextSlot.time} ${nextSlot.activity}`;
        }

        context += '\n（仅供参考，自行决定如何融入角色扮演）';
        return context;
    },

    // ===== 初始化 =====

    async initAll() {
        // 【前台卡顿优化】app-resume 和 午夜刷新 可能在短时间内重叠触发，inflight 防并发去重
        if (this._initAllRunning) {
            console.log('[日程] initAll 正在执行中，跳过');
            return;
        }
        this._initAllRunning = true;
        try {
            const contacts = await AppDB.contacts.toArray();
            // 【发热优化】清理已删除/已移除人设的联系人 stale timer（替代 midnight 回调里被移除的 clearAllTimers，无 race）
            //   - 仅 wipe 不在 validIds 的 contactId，valid contacts 的旧 timer 由 scheduleNodeTimers 内部清理
            //   - 净效果等价原 clearAllTimers + initAll 组合
            const validIds = new Set(contacts.filter(c => c.persona).map(c => String(c.id)));
            for (const cid of Object.keys(this._contactTimers)) {
                if (!validIds.has(String(cid))) {
                    this.clearContactTimers(cid);
                }
            }
            for (const c of contacts) {
                if (!c.persona) continue;
                await this.initContactSchedule(c.id);
            }
            this.scheduleMidnightRefresh();
            console.log('[日程] 初始化完成');
        } catch (e) {
            console.error('[日程] 初始化失败:', e);
        } finally {
            this._initAllRunning = false;
        }
    },

    async initContactSchedule(contactId) {
        const mode = await this.loadScheduleMode(contactId);
        if (mode === 'off') return;

        const record = await this.getOrGenerateSchedule(contactId);
        if (!record) return;

        // ★ 始终启动定时器（用于 trace 写入 + 结构化状态），生活轨迹开关只控制是否产出生活旁白
        this.scheduleNodeTimers(contactId, record);
    },

    // ===== 定时器管理 =====

    scheduleNodeTimers(contactId, record) {
        this.clearContactTimers(contactId);

        const now = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
        const currentMin = now.getHours() * 60 + now.getMinutes();
        const timers = [];

        for (const slot of record.schedule) {
            if (slot.triggered) continue;
            const [h, m] = slot.time.split(':').map(Number);
            const slotMin = h * 60 + m;
            if (slotMin <= currentMin) continue;

            const delayMs = (slotMin - currentMin) * 60000;
            const tid = setTimeout(() => {
                this.onScheduleNodeTrigger(contactId, slot);
            }, delayMs);
            timers.push(tid);
        }

        this._contactTimers[contactId] = timers;
    },

    async onScheduleNodeTrigger(contactId, slot) {
        console.log(`[日程触发] ${contactId} → ${slot.time} ${slot.activity}`);
        slot.triggered = true;

        // ★ 持久化 triggered 状态，避免刷新后重复触发
        try {
            const today = this.getTodayString();
            const records = await AppDB.aiSchedules
                .where('[contactId+date]')
                .equals([String(contactId), today])
                .toArray();
            if (records.length > 0) {
                const rec = records[0];
                const s = rec.schedule.find(s => s.time === slot.time);
                if (s) s.triggered = true;
                await AppDB.aiSchedules.put(rec);
            }
        } catch (e) {
            console.warn('[日程] 持久化triggered状态失败:', e);
        }

        if (slot.traceText) {
            await this.writeTrace(contactId, slot);
        }

        const probability = slot.reachOutWillingness ?? 0;

        // 感知引擎饲料：slot切换时注入刺激脉冲（由引擎自行决定是否触发聊天）
        if (probability > 0 && typeof StimulusEngine !== 'undefined' && StimulusEngine.isTracking(contactId)) {
            console.log(`[日程触发] 注入引擎刺激脉冲 (p=${probability})`);
            StimulusEngine.injectStimulus(contactId, 'expressionUrge', 8 + probability * 15);
        }

        // 生活轨迹：slot切换时按概率产出第三人称生活旁白
        const lifeTraceEnabled = await this.loadLifeTraceEnabled(contactId);
        if (lifeTraceEnabled && probability > 0) {
            const roll = Math.random();
            if (roll < probability && typeof ChatManager !== 'undefined' && ChatManager.triggerProactiveMessage) {
                console.log(`[日程触发] 生活轨迹旁白 (p=${probability}, r=${roll.toFixed(2)})`);
                await ChatManager.triggerProactiveMessage(contactId, { source: 'lifeTrace' });
            }
        }
    },

    scheduleMidnightRefresh() {
        if (this._midnightTimer) clearTimeout(this._midnightTimer);

        const now = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
        const tomorrow = new Date(now);
        tomorrow.setDate(tomorrow.getDate() + 1);
        tomorrow.setHours(0, 1, 0, 0);

        const delay = tomorrow.getTime() - now.getTime();
        this._midnightTimer = setTimeout(async () => {
            console.log('[日程] 午夜刷新');
            // 【race fix】clearAllTimers() 移除，避免与并行 initAll race；initAll 内部已 per-contact 清理 + stale cleanup
            await this.initAll();
        }, delay);
    },

    clearContactTimers(contactId) {
        if (this._contactTimers[contactId]) {
            this._contactTimers[contactId].forEach(t => clearTimeout(t));
            delete this._contactTimers[contactId];
        }
    },

    clearAllTimers() {
        for (const cid of Object.keys(this._contactTimers)) {
            this.clearContactTimers(cid);
        }
        if (this._midnightTimer) {
            clearTimeout(this._midnightTimer);
            this._midnightTimer = null;
        }
    },

    // ===== 踪迹写入 =====

    async writeTrace(contactId, slot) {
        try {
            await AppDB.traces.add({
                contactId: String(contactId),
                timestamp: Date.now(),
                source: 'schedule',
                time: slot.time,
                content: slot.traceText || slot.activity,
                mood: slot.mood || '',
                location: slot.location || ''
            });
            console.log(`[踪迹] 日程写入: ${slot.traceText || slot.activity}`);
        } catch (e) {
            console.warn('[踪迹] 写入失败:', e);
        }
    },

};

window.ScheduleManager = ScheduleManager;
