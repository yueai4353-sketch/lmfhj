/**
 * 全局翻译模块
 * - 翻译目标固定为简体中文普通话
 * - 三模式：① 内置 Google ② 自配 DeepL/有道/百度 ③ 独立翻译聊天 API
 * - 自动按 ①→②→③ 回落（仅按已配置模式）
 */

// ===== 语言登记表（75 项，三视图统一） =====
// code: 内部 ISO 风格标识；displayCN: 中文显示名；promptEN: 英文名（写入 prompt）；
// googleCode: Google 翻译 sl/tl 用；minimaxCode: MiniMax language_boost 用
const LANGUAGES = [
    // —— 中文方言区（16 项，含繁体）——
    { code: 'zh',          displayCN: '简体中文（普通话）', promptEN: 'Simplified Mandarin Chinese', googleCode: 'zh-CN', minimaxCode: 'Chinese' },
    { code: 'zh-hant',     displayCN: '繁体中文',          promptEN: 'Traditional Chinese',          googleCode: 'zh-TW', minimaxCode: 'Chinese' },
    { code: 'zh-yue',      displayCN: '粤语',              promptEN: 'Cantonese',                    googleCode: 'zh-CN', minimaxCode: 'Chinese,Yue' },
    { code: 'zh-min',      displayCN: '闽南语',            promptEN: 'Min Nan',                      googleCode: 'zh-CN', minimaxCode: 'Chinese' },
    { code: 'zh-hak',      displayCN: '客家话',            promptEN: 'Hakka',                        googleCode: 'zh-CN', minimaxCode: 'Chinese' },
    { code: 'zh-wuu',      displayCN: '吴语（上海/苏州）',  promptEN: 'Wu (Shanghainese)',            googleCode: 'zh-CN', minimaxCode: 'Chinese,Shanghai' },
    { code: 'zh-wenzhou',  displayCN: '温州话',            promptEN: 'Wenzhou dialect',              googleCode: 'zh-CN', minimaxCode: 'Chinese,Wenzhou' },
    { code: 'zh-sichuan',  displayCN: '四川话',            promptEN: 'Sichuan dialect',              googleCode: 'zh-CN', minimaxCode: 'Chinese,Sichuan' },
    { code: 'zh-hunan',    displayCN: '湖南话/长沙话',     promptEN: 'Hunan/Changsha dialect',       googleCode: 'zh-CN', minimaxCode: 'Chinese,Changsha' },
    { code: 'zh-tianjin',  displayCN: '天津话',            promptEN: 'Tianjin dialect',              googleCode: 'zh-CN', minimaxCode: 'Chinese,Tianjin' },
    { code: 'zh-dongbei',  displayCN: '东北话',            promptEN: 'Northeastern Mandarin',        googleCode: 'zh-CN', minimaxCode: 'Chinese,Northeastern' },
    { code: 'zh-shaanxi',  displayCN: '陕西话',            promptEN: 'Shaanxi dialect',              googleCode: 'zh-CN', minimaxCode: 'Chinese' },
    { code: 'zh-henan',    displayCN: '河南话',            promptEN: 'Henan dialect',                googleCode: 'zh-CN', minimaxCode: 'Chinese' },
    { code: 'zh-shandong', displayCN: '山东话',            promptEN: 'Shandong dialect',             googleCode: 'zh-CN', minimaxCode: 'Chinese' },
    { code: 'zh-wuhan',    displayCN: '武汉话',            promptEN: 'Wuhan dialect',                googleCode: 'zh-CN', minimaxCode: 'Chinese' },
    { code: 'zh-chaoshan', displayCN: '潮汕话',            promptEN: 'Teochew',                      googleCode: 'zh-CN', minimaxCode: 'Chinese' },

    // —— 亚洲（19 项）——
    { code: 'ja', displayCN: '日语',     promptEN: 'Japanese',   googleCode: 'ja', minimaxCode: 'Japanese' },
    { code: 'ko', displayCN: '韩语',     promptEN: 'Korean',     googleCode: 'ko', minimaxCode: 'Korean' },
    { code: 'th', displayCN: '泰语',     promptEN: 'Thai',       googleCode: 'th', minimaxCode: 'Thai' },
    { code: 'vi', displayCN: '越南语',   promptEN: 'Vietnamese', googleCode: 'vi', minimaxCode: 'Vietnamese' },
    { code: 'id', displayCN: '印尼语',   promptEN: 'Indonesian', googleCode: 'id', minimaxCode: 'Indonesian' },
    { code: 'ms', displayCN: '马来语',   promptEN: 'Malay',      googleCode: 'ms', minimaxCode: 'Malay' },
    { code: 'tl', displayCN: '菲律宾语', promptEN: 'Filipino',   googleCode: 'tl', minimaxCode: 'Filipino' },
    { code: 'hi', displayCN: '印地语',   promptEN: 'Hindi',      googleCode: 'hi', minimaxCode: 'Hindi' },
    { code: 'ur', displayCN: '乌尔都语', promptEN: 'Urdu',       googleCode: 'ur', minimaxCode: 'Urdu' },
    { code: 'bn', displayCN: '孟加拉语', promptEN: 'Bengali',    googleCode: 'bn', minimaxCode: 'Bengali' },
    { code: 'ta', displayCN: '泰米尔语', promptEN: 'Tamil',      googleCode: 'ta', minimaxCode: 'Tamil' },
    { code: 'si', displayCN: '僧伽罗语', promptEN: 'Sinhala',    googleCode: 'si', minimaxCode: '' },
    { code: 'my', displayCN: '缅甸语',   promptEN: 'Burmese',    googleCode: 'my', minimaxCode: '' },
    { code: 'km', displayCN: '高棉语',   promptEN: 'Khmer',      googleCode: 'km', minimaxCode: '' },
    { code: 'lo', displayCN: '老挝语',   promptEN: 'Lao',        googleCode: 'lo', minimaxCode: '' },
    { code: 'mn', displayCN: '蒙古语',   promptEN: 'Mongolian',  googleCode: 'mn', minimaxCode: '' },
    { code: 'tr', displayCN: '土耳其语', promptEN: 'Turkish',    googleCode: 'tr', minimaxCode: 'Turkish' },
    { code: 'ar', displayCN: '阿拉伯语', promptEN: 'Arabic',     googleCode: 'ar', minimaxCode: 'Arabic' },
    { code: 'he', displayCN: '希伯来语', promptEN: 'Hebrew',     googleCode: 'he', minimaxCode: 'Hebrew' },
    { code: 'fa', displayCN: '波斯语',   promptEN: 'Persian',    googleCode: 'fa', minimaxCode: '' },

    // —— 欧洲（30 项）——
    { code: 'en', displayCN: '英语',         promptEN: 'English',     googleCode: 'en', minimaxCode: 'English' },
    { code: 'fr', displayCN: '法语',         promptEN: 'French',      googleCode: 'fr', minimaxCode: 'French' },
    { code: 'de', displayCN: '德语',         promptEN: 'German',      googleCode: 'de', minimaxCode: 'German' },
    { code: 'es', displayCN: '西班牙语',     promptEN: 'Spanish',     googleCode: 'es', minimaxCode: 'Spanish' },
    { code: 'pt', displayCN: '葡萄牙语',     promptEN: 'Portuguese',  googleCode: 'pt', minimaxCode: 'Portuguese' },
    { code: 'it', displayCN: '意大利语',     promptEN: 'Italian',     googleCode: 'it', minimaxCode: 'Italian' },
    { code: 'ru', displayCN: '俄语',         promptEN: 'Russian',     googleCode: 'ru', minimaxCode: 'Russian' },
    { code: 'pl', displayCN: '波兰语',       promptEN: 'Polish',      googleCode: 'pl', minimaxCode: 'Polish' },
    { code: 'nl', displayCN: '荷兰语',       promptEN: 'Dutch',       googleCode: 'nl', minimaxCode: 'Dutch' },
    { code: 'sv', displayCN: '瑞典语',       promptEN: 'Swedish',     googleCode: 'sv', minimaxCode: 'Swedish' },
    { code: 'no', displayCN: '挪威语',       promptEN: 'Norwegian',   googleCode: 'no', minimaxCode: 'Norwegian' },
    { code: 'da', displayCN: '丹麦语',       promptEN: 'Danish',      googleCode: 'da', minimaxCode: 'Danish' },
    { code: 'fi', displayCN: '芬兰语',       promptEN: 'Finnish',     googleCode: 'fi', minimaxCode: 'Finnish' },
    { code: 'el', displayCN: '希腊语',       promptEN: 'Greek',       googleCode: 'el', minimaxCode: 'Greek' },
    { code: 'cs', displayCN: '捷克语',       promptEN: 'Czech',       googleCode: 'cs', minimaxCode: 'Czech' },
    { code: 'ro', displayCN: '罗马尼亚语',   promptEN: 'Romanian',    googleCode: 'ro', minimaxCode: 'Romanian' },
    { code: 'hu', displayCN: '匈牙利语',     promptEN: 'Hungarian',   googleCode: 'hu', minimaxCode: 'Hungarian' },
    { code: 'uk', displayCN: '乌克兰语',     promptEN: 'Ukrainian',   googleCode: 'uk', minimaxCode: 'Ukrainian' },
    { code: 'bg', displayCN: '保加利亚语',   promptEN: 'Bulgarian',   googleCode: 'bg', minimaxCode: '' },
    { code: 'sr', displayCN: '塞尔维亚语',   promptEN: 'Serbian',     googleCode: 'sr', minimaxCode: '' },
    { code: 'hr', displayCN: '克罗地亚语',   promptEN: 'Croatian',    googleCode: 'hr', minimaxCode: '' },
    { code: 'sk', displayCN: '斯洛伐克语',   promptEN: 'Slovak',      googleCode: 'sk', minimaxCode: '' },
    { code: 'sl', displayCN: '斯洛文尼亚语', promptEN: 'Slovenian',   googleCode: 'sl', minimaxCode: '' },
    { code: 'lt', displayCN: '立陶宛语',     promptEN: 'Lithuanian',  googleCode: 'lt', minimaxCode: '' },
    { code: 'lv', displayCN: '拉脱维亚语',   promptEN: 'Latvian',     googleCode: 'lv', minimaxCode: '' },
    { code: 'et', displayCN: '爱沙尼亚语',   promptEN: 'Estonian',    googleCode: 'et', minimaxCode: '' },
    { code: 'is', displayCN: '冰岛语',       promptEN: 'Icelandic',   googleCode: 'is', minimaxCode: '' },
    { code: 'ga', displayCN: '爱尔兰语',     promptEN: 'Irish',       googleCode: 'ga', minimaxCode: '' },
    { code: 'cy', displayCN: '威尔士语',     promptEN: 'Welsh',       googleCode: 'cy', minimaxCode: '' },
    { code: 'eu', displayCN: '巴斯克语',     promptEN: 'Basque',      googleCode: 'eu', minimaxCode: '' },
    { code: 'ca', displayCN: '加泰罗尼亚语', promptEN: 'Catalan',     googleCode: 'ca', minimaxCode: '' },
    { code: 'mt', displayCN: '马耳他语',     promptEN: 'Maltese',     googleCode: 'mt', minimaxCode: '' },
    { code: 'sq', displayCN: '阿尔巴尼亚语', promptEN: 'Albanian',    googleCode: 'sq', minimaxCode: '' },
    { code: 'la', displayCN: '拉丁语',       promptEN: 'Latin',       googleCode: 'la', minimaxCode: '' },

    // —— 非洲/其他（6 项）——
    { code: 'sw', displayCN: '斯瓦希里语',   promptEN: 'Swahili',     googleCode: 'sw', minimaxCode: '' },
    { code: 'zu', displayCN: '祖鲁语',       promptEN: 'Zulu',        googleCode: 'zu', minimaxCode: '' },
    { code: 'am', displayCN: '阿姆哈拉语',   promptEN: 'Amharic',     googleCode: 'am', minimaxCode: '' },
    { code: 'ha', displayCN: '豪萨语',       promptEN: 'Hausa',       googleCode: 'ha', minimaxCode: '' },
    { code: 'yo', displayCN: '约鲁巴语',     promptEN: 'Yoruba',      googleCode: 'yo', minimaxCode: '' },
    { code: 'eo', displayCN: '世界语',       promptEN: 'Esperanto',   googleCode: 'eo', minimaxCode: '' }
];

const LangReg = {
    all: () => LANGUAGES,
    byCode: (code) => LANGUAGES.find(l => l.code === code),
    toGoogle: (code) => LangReg.byCode(code)?.googleCode || code || 'auto',
    toMinimax: (code) => LangReg.byCode(code)?.minimaxCode || '',
    toPromptEN: (code) => LangReg.byCode(code)?.promptEN || code || '',
    toDisplay: (code) => LangReg.byCode(code)?.displayCN || code || ''
};
window.LangReg = LangReg;


// ===== TranslationManager =====
window.TranslationManager = {
    TARGET: 'zh-CN',  // 翻译目标固定：简体中文普通话

    // 生成 replyGroupId（与项目现有 _onlineReplyGroupId / _offlineReplyGroupId 命名一致）
    newReplyGroupId() {
        return 'rg_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
    },

    // ===== 配置读取 =====
    async _getConfig() {
        try {
            const rec = await AppDB.appSettings.get('translation-config');
            const v = rec?.value || {};
            return {
                mode: v.mode || 1,                    // 1 / 2 / 3
                autoEnabled: !!v.autoEnabled,         // 自动翻译总开关
                provider: v.provider || 'deepl',      // 模式 ② provider
                mode2Config: v.mode2Config || {},     // { deepl: {key}, youdao: {appKey, appSecret}, baidu: {appid, secret} }
                mode3Config: v.mode3Config || {}      // { apiUrl, apiKey, modelName, temperature }
            };
        } catch (e) {
            return { mode: 1, autoEnabled: false, provider: 'deepl', mode2Config: {}, mode3Config: {} };
        }
    },

    // 获取当前聊天的母语（异步查 contact.persona.nativeLanguage，含 contactId 类型容错）
    async _getCurrentChatNativeLang() {
        const cid = window.ChatManager?.currentContactId;
        if (!cid) return null;
        if (String(cid).startsWith('group_')) return null;
        try {
            let c = await AppDB.contacts.get(cid);
            if (!c) {
                const numId = Number(cid);
                if (!isNaN(numId)) c = await AppDB.contacts.get(numId);
            }
            if (!c) c = await AppDB.contacts.get(String(cid));
            return c?.persona?.nativeLanguage || null;
        } catch (e) { return null; }
    },

    // 检查某模式是否已配置
    _modeConfigured(mode, cfg) {
        if (mode === 1) return true;  // Google 无需配置
        if (mode === 2) {
            const p = cfg.provider;
            const c = cfg.mode2Config?.[p];
            if (!c) return false;
            if (p === 'deepl') return !!c.key;
            if (p === 'youdao') return !!(c.appKey && c.appSecret);
            if (p === 'baidu') return !!(c.appid && c.secret);
            return false;
        }
        if (mode === 3) {
            const c = cfg.mode3Config;
            return !!(c?.apiUrl && c?.apiKey && c?.modelName);
        }
        return false;
    },

    // 构建回落顺序：当前模式优先 + 其他已配置模式按 ①②③
    _buildFallbackOrder(cfg) {
        const order = [];
        if (this._modeConfigured(cfg.mode, cfg)) order.push(cfg.mode);
        for (const m of [1, 2, 3]) {
            if (m !== cfg.mode && this._modeConfigured(m, cfg)) order.push(m);
        }
        return order;
    },

    // ===== 主翻译入口 =====
    async translate(text) {
        if (!text || !text.trim()) return text;
        const cfg = await this._getConfig();
        const order = this._buildFallbackOrder(cfg);
        if (order.length === 0) throw new Error('未配置任何可用的翻译模式');

        let lastErr;
        for (const mode of order) {
            try {
                const r = await this._tryMode(mode, text, cfg);
                if (r && r.trim()) return r.trim();
            } catch (e) {
                console.warn(`[Translation] 模式 ${mode} 失败:`, e.message);
                lastErr = e;
            }
        }
        throw lastErr || new Error('所有翻译模式均失败');
    },

    async _tryMode(mode, text, cfg) {
        if (mode === 1) return await this._modeGoogle(text);
        if (mode === 2) return await this._modeFreeProvider(text, cfg);
        if (mode === 3) return await this._modeChatAPI(text, cfg);
        throw new Error('未知翻译模式: ' + mode);
    },

    // ===== 模式 ① Google（无需 key）=====
    async _modeGoogle(text) {
        const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-CN&dt=t&q=${encodeURIComponent(text)}`;
        let resp;
        if (typeof NativeApp !== 'undefined' && NativeApp.isNative) {
            // APK 直连
            const r = await NativeApp.fetchAsync(url, { method: 'GET' });
            if (r.status >= 200 && r.status < 300) {
                resp = JSON.parse(r.body);
            } else {
                throw new Error('Google 翻译 HTTP ' + r.status);
            }
        } else {
            // 浏览器走 Netlify 代理
            const r = await fetch('/.netlify/functions/translate-proxy', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ provider: 'google', text })
            });
            if (!r.ok) throw new Error('Google 翻译代理失败 HTTP ' + r.status);
            resp = await r.json();
        }
        // Google 返回 [[ ["译文","原文",null,null,...] ], ...]
        const segments = (resp[0] || []).map(s => s[0]).filter(Boolean);
        return segments.join('').trim();
    },

    // ===== 模式 ② 自配 Provider =====
    // 统一走 netlify 代理（APK 也调用代理 URL）：
    // - 浏览器：解决 CORS
    // - APK：让代理统一处理签名（百度需 MD5，DeepL/有道签名也由代理处理）
    // - 三 provider 的 key 由前端传入，代理不落盘
    async _modeFreeProvider(text, cfg) {
        const p = cfg.provider;
        const c = cfg.mode2Config?.[p] || {};
        const payload = { provider: p, text, ...c };
        const proxyUrl = '/.netlify/functions/translate-proxy';

        if (typeof NativeApp !== 'undefined' && NativeApp.isNative) {
            // APK：用 NativeApp.fetchAsync 调用代理（绕过 webview 的相对路径问题，但代理在同源 origin 下也可用普通 fetch）
            const r = await NativeApp.fetchAsync(proxyUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            if (r.status < 200 || r.status >= 300) throw new Error(`${p} 代理 HTTP ` + r.status);
            const j = JSON.parse(r.body);
            if (j.error) throw new Error(j.error);
            return j.translation || '';
        } else {
            const r = await fetch(proxyUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            if (!r.ok) throw new Error(`${p} 代理失败 HTTP ` + r.status);
            const j = await r.json();
            if (j.error) throw new Error(j.error);
            return j.translation || '';
        }
    },

    // ===== 模式 ③ 独立翻译聊天 API =====
    async _modeChatAPI(text, cfg) {
        const c = cfg.mode3Config || {};
        if (!c.apiUrl || !c.apiKey || !c.modelName) throw new Error('翻译聊天 API 未配置');

        const prompt = `将以下内容翻译成简体中文普通话。要求：\n1. 仅输出译文本身，不要添加引号、解释或任何额外内容\n2. 保留原文的语气和风格\n3. 如果原文是方言/古文/外语，统一翻译为现代简体中文普通话\n\n原文：\n${text}`;

        // 端点构建：参考主 API 的处理（自动补 /v1/chat/completions）
        let url = c.apiUrl.replace(/\/+$/, '');
        if (!url.match(/\/v\d+/) && !url.endsWith('/chat/completions')) {
            url += '/v1';
        }
        if (!url.endsWith('/chat/completions')) {
            url += '/chat/completions';
        }

        const body = {
            model: c.modelName,
            messages: [
                { role: 'system', content: '你是专业翻译助手，把用户输入翻译成简体中文普通话。仅输出译文，不加任何额外内容。' },
                { role: 'user', content: prompt }
            ],
            temperature: typeof c.temperature === 'number' ? c.temperature : 0.3
        };

        const resp = await window.callApiViaBridge(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${c.apiKey}`
            },
            body: JSON.stringify(body)
        });
        if (!resp.ok) throw new Error('翻译 API HTTP ' + resp.status);
        const j = await resp.json();
        const text2 = j.choices?.[0]?.message?.content || '';
        return text2.trim().replace(/^["「『]|["」』]$/g, '');
    },

    // ===== 单条消息翻译 + 写回 ChatDB =====
    // expand: 翻译完成后是否立即展开译文（手动点击=true，自动预翻译=false）
    // 内部用 Map 去重：同一条消息（cid+ts）任何时候最多 1 次真实 translate() API 调用
    async translateMessage(messageDiv, expand = true) {
        const ts = parseInt(messageDiv.dataset.timestamp);
        if (!ts) throw new Error('消息缺少时间戳');
        const cid = String(window.ChatManager?.currentContactId || '');
        if (!cid) throw new Error('当前联系人未确定');
        const dedupKey = `${cid}_${ts}`;

        if (!this._inFlightMap) this._inFlightMap = new Map();

        // 已有 in-flight 调用：复用其 promise，完成后用本次调用方的 expand 渲染
        if (this._inFlightMap.has(dedupKey)) {
            try {
                await this._inFlightMap.get(dedupKey);
            } catch (e) { /* 已记录，下面读 DB 兜底 */ }
            const msg = await ChatDB.messages
                .where('[contactId+fullTimestamp]')
                .equals([cid, ts])
                .first();
            if (msg?.translation) {
                messageDiv.dataset.translation = msg.translation;
                this._renderTranslation(messageDiv, msg.translation, expand);
                return msg.translation;
            }
            throw new Error('翻译未完成');
        }

        const promise = (async () => {
            const msg = await ChatDB.messages
                .where('[contactId+fullTimestamp]')
                .equals([cid, ts])
                .first();
            if (!msg) throw new Error('找不到消息记录');

            // 已有译文：直接渲染
            if (msg.translation) {
                messageDiv.dataset.translation = msg.translation;
                this._renderTranslation(messageDiv, msg.translation, expand);
                return msg.translation;
            }

            // 提取待翻译文本
            const text = this._extractTextForTranslation(messageDiv, msg);
            if (!text) throw new Error('无可翻译内容');

            const t = await this.translate(text);
            await ChatDB.messages.update(msg.id, { translation: t });
            messageDiv.dataset.translation = t;
            this._renderTranslation(messageDiv, t, expand);
            return t;
        })();

        this._inFlightMap.set(dedupKey, promise);
        try {
            return await promise;
        } finally {
            this._inFlightMap.delete(dedupKey);
        }
    },

    _extractTextForTranslation(messageDiv, msg) {
        const type = messageDiv.dataset.type || msg.messageType || 'text';
        if (type === 'voice') return msg.voiceText || msg.content || '';
        return msg.content || '';
    },

    // 渲染译文：插入到 .chat-message-content 内部（嵌入气泡），用 .has-expanded-translation 切换 column flex
    // expand=false 仅在新建 div 时设为 collapsed；已存在 div 不强制改变展开/收起状态（race 保护）
    _renderTranslation(messageDiv, text, expand = true) {
        const content = messageDiv.querySelector('.chat-message-content');
        if (!content) return null;
        // 兼容旧版本：清理可能残留在 .chat-message 直接子节点的旧译文 div
        messageDiv.querySelectorAll(':scope > .chat-message-translation').forEach(el => el.remove());
        let div = content.querySelector('.chat-message-translation');
        const isNew = !div;
        if (!div) {
            div = document.createElement('div');
            div.className = 'chat-message-translation';
            content.appendChild(div);
        }
        div.textContent = text;
        div.classList.remove('translating');  // 翻译成功 → 清除 in-flight 标记
        if (expand) {
            div.classList.add('expanded');
            content.classList.add('has-expanded-translation');
            const dot = messageDiv.querySelector('.avatar-translation-indicator');
            if (dot) dot.style.display = 'none';
        } else if (isNew) {
            // 仅新建时设为 collapsed，已存在 div 不强制改变（避免 race 折叠用户已展开的）
            div.classList.remove('expanded');
            content.classList.remove('has-expanded-translation');
        }
        return div;
    },

    _renderPlaceholder(messageDiv) {
        const content = messageDiv.querySelector('.chat-message-content');
        if (!content) return null;
        messageDiv.querySelectorAll(':scope > .chat-message-translation').forEach(el => el.remove());
        let div = content.querySelector('.chat-message-translation');
        if (!div) {
            div = document.createElement('div');
            div.className = 'chat-message-translation';
            content.appendChild(div);
        }
        div.textContent = '翻译中...';
        div.classList.add('expanded');
        div.classList.add('translating');  // 标记 in-flight，避免重复点击触发新 API
        content.classList.add('has-expanded-translation');
        return div;
    },

    // ===== AI 一轮回复完成 =====
    async handleRoundComplete(replyGroupId) {
        if (!replyGroupId) return;
        const cfg = await this._getConfig();
        const nativeLang = await this._getCurrentChatNativeLang();
        if (cfg.autoEnabled) {
            // 异步预翻译，不阻塞主流程
            this.preTranslateGroup(replyGroupId, nativeLang).catch(e =>
                console.warn('[Translation] 预翻译失败:', e));
        }
        this.attachDotsForRound(replyGroupId, cfg.autoEnabled, nativeLang);
    },

    // 自动预翻译：并发限 3 + Promise.allSettled，避免单条慢响应阻塞整轮
    async preTranslateGroup(replyGroupId, nativeLang) {
        const els = Array.from(document.querySelectorAll(
            `.chat-message[data-reply-group-id="${replyGroupId}"]`));
        const targets = els.filter(el => this._needsTranslateSync(el, nativeLang));
        if (targets.length === 0) return;
        const concurrency = 3;
        for (let i = 0; i < targets.length; i += concurrency) {
            const batch = targets.slice(i, i + concurrency);
            await Promise.allSettled(batch.map(el =>
                this.translateMessage(el, false).catch(e => {
                    console.warn('[Translation] 单条预翻译失败:', e?.message || e);
                    // 若已有占位 div（用户点击触发的 race），清理 in-flight 标记并显示错误
                    const tEl = el.querySelector('.chat-message-translation');
                    if (tEl) {
                        tEl.classList.remove('translating');
                        tEl.textContent = '翻译失败：' + (e?.message || String(e));
                    }
                })));
        }
    },

    // 挂白点：手动模式所有候选都挂；自动模式仅末条挂可见点（其他绑 click 不显示点）
    attachDotsForRound(replyGroupId, autoMode, nativeLang) {
        const all = Array.from(document.querySelectorAll(
            `.chat-message[data-reply-group-id="${replyGroupId}"]`));
        const candidates = all.filter(el => this._needsDotSync(el, nativeLang));
        if (candidates.length === 0) return;
        if (autoMode) {
            candidates.forEach((el, i) =>
                this.attachAvatarDot(el, i === candidates.length - 1));
        } else {
            candidates.forEach(el => this.attachAvatarDot(el, true));
        }
    },

    // ===== 重载历史时扫描挂点 =====
    async scanLoadedMessages(container) {
        if (!container) return;
        const cfg = await this._getConfig();
        const nativeLang = await this._getCurrentChatNativeLang();

        // 1) 已译消息：重建折叠区（默认收起）+ 仅绑 click（不挂可见白点）
        container.querySelectorAll('.chat-message[data-translation]').forEach(el => {
            const t = el.dataset.translation;
            if (t && !el.querySelector('.chat-message-translation')) {
                this._renderTranslation(el, t, false);
            }
            this.attachAvatarDot(el, false);
        });

        // 2) 未译消息：按 auto/manual 模式挂白点
        const groups = new Map();
        const ungrouped = [];
        container.querySelectorAll('.chat-message').forEach(el => {
            if (el.dataset.translation) return;  // 已在第 1 步处理
            if (!this._needsDotSync(el, nativeLang)) return;
            const gid = el.dataset.replyGroupId;
            if (gid) {
                if (!groups.has(gid)) groups.set(gid, []);
                groups.get(gid).push(el);
            } else {
                ungrouped.push(el);
            }
        });
        if (cfg.autoEnabled) {
            for (const arr of groups.values()) {
                arr.forEach((el, i) => this.attachAvatarDot(el, i === arr.length - 1));
            }
            ungrouped.forEach(el => this.attachAvatarDot(el, true));
        } else {
            for (const arr of groups.values()) arr.forEach(el => this.attachAvatarDot(el, true));
            ungrouped.forEach(el => this.attachAvatarDot(el, true));
        }
    },

    // ===== 单元操作 =====
    // 始终绑定 click 到整个 avatar 元素（用 dataset 标志幂等）；
    // withVisibleDot=false 时仅绑 click，不挂可见白点（用于已译消息）
    attachAvatarDot(messageDiv, withVisibleDot = true) {
        const avatar = messageDiv.querySelector('.chat-message-avatar');
        if (!avatar) return;
        if (!avatar.dataset.translationClickBound) {
            avatar.dataset.translationClickBound = '1';
            avatar.style.cursor = 'pointer';
            avatar.addEventListener('click', (e) => {
                e.stopPropagation();
                this.handleAvatarClick(messageDiv);
            });
        }
        if (!withVisibleDot) return;
        if (messageDiv.dataset.translation) return;
        if (avatar.querySelector('.avatar-translation-indicator')) return;
        avatar.classList.add('has-translation-dot');
        const dot = document.createElement('span');
        dot.className = 'avatar-translation-indicator';
        avatar.appendChild(dot);
    },

    async handleAvatarClick(messageDiv) {
        const cfg = await this._getConfig();
        const isAuto = cfg.autoEnabled;
        const gid = messageDiv.dataset.replyGroupId;

        // 【自动模式 + 有 round】整轮联动
        if (isAuto && gid) {
            const myExisting = messageDiv.querySelector('.chat-message-translation');
            const willExpand = !myExisting?.classList.contains('expanded');

            if (willExpand) {
                // 展开：所有可翻译消息全部翻译并展开
                const els = Array.from(document.querySelectorAll(
                    `.chat-message[data-reply-group-id="${gid}"]`));
                const tasks = [];
                for (const el of els) {
                    if (el.dataset.translation) {
                        // 已有翻译数据 → 渲染并展开
                        this._renderTranslation(el, el.dataset.translation, true);
                    } else if (this._isTranslatableType(el)) {
                        // 未译且类型可翻译 → 占位+触发翻译
                        this._renderPlaceholder(el);
                        tasks.push(this.translateMessage(el, true).catch(e => {
                            console.warn('[Translation] 联动翻译失败:', e?.message || e);
                            const tEl = el.querySelector('.chat-message-translation');
                            if (tEl) {
                                tEl.classList.remove('translating');
                                tEl.textContent = '翻译失败：' + (e?.message || String(e));
                            }
                        }));
                    }
                }
                if (tasks.length > 0) await Promise.allSettled(tasks);
            } else {
                // 收起：整轮全部 collapse
                document.querySelectorAll(
                    `.chat-message[data-reply-group-id="${gid}"]`).forEach(el => {
                    const tEl = el.querySelector('.chat-message-translation');
                    const cEl = el.querySelector('.chat-message-content');
                    if (tEl) tEl.classList.remove('expanded');
                    if (cEl) cEl.classList.remove('has-expanded-translation');
                    const dotEl = el.querySelector('.avatar-translation-indicator');
                    if (dotEl) dotEl.style.display = '';
                });
            }
            return;
        }

        // 【手动模式 / 无 round】单条处理
        const existing = messageDiv.querySelector('.chat-message-translation');

        // 状态：翻译进行中（.translating 标记存在）→ 仅切换显示/隐藏，不重新调 API
        // （翻译生成中用户连点头像不会触发多次 API 调用）
        if (existing && existing.classList.contains('translating')) {
            const willShow = !existing.classList.contains('expanded');
            const cEl = messageDiv.querySelector('.chat-message-content');
            if (willShow) {
                existing.classList.add('expanded');
                if (cEl) cEl.classList.add('has-expanded-translation');
            } else {
                existing.classList.remove('expanded');
                if (cEl) cEl.classList.remove('has-expanded-translation');
            }
            const dot = messageDiv.querySelector('.avatar-translation-indicator');
            if (dot) dot.style.display = willShow ? 'none' : '';
            return;
        }

        // 状态：有 div 但 dataset.translation 未写入且非 in-flight → 失败状态 → 重试翻译
        // （切换翻译模式后，停留页面也能直接点击重试，无需刷新或重进聊天）
        if (existing && !messageDiv.dataset.translation) {
            existing.textContent = '翻译中...';
            existing.classList.add('expanded');
            existing.classList.add('translating');  // 重新标记 in-flight
            const cEl = messageDiv.querySelector('.chat-message-content');
            if (cEl) cEl.classList.add('has-expanded-translation');
            try {
                await this.translateMessage(messageDiv, true);
            } catch (e) {
                existing.classList.remove('translating');
                existing.textContent = '翻译失败：' + (e?.message || String(e));
            }
            return;
        }

        // 状态：有 div 且 dataset.translation 已设 → 正常 toggle 展开/收起
        if (existing) {
            const willExpand = !existing.classList.contains('expanded');
            const cEl = messageDiv.querySelector('.chat-message-content');
            if (willExpand) {
                existing.classList.add('expanded');
                if (cEl) cEl.classList.add('has-expanded-translation');
            } else {
                existing.classList.remove('expanded');
                if (cEl) cEl.classList.remove('has-expanded-translation');
            }
            const dot = messageDiv.querySelector('.avatar-translation-indicator');
            if (dot) dot.style.display = willExpand ? 'none' : '';
            return;
        }

        // 状态：无 div 但 dataset.translation 已设 → 兜底重建
        if (messageDiv.dataset.translation) {
            this._renderTranslation(messageDiv, messageDiv.dataset.translation, true);
            return;
        }

        // 状态：都没有 → 首次翻译
        const placeholder = this._renderPlaceholder(messageDiv);
        try {
            await this.translateMessage(messageDiv, true);
        } catch (e) {
            if (placeholder) {
                placeholder.classList.remove('translating');
                placeholder.textContent = '翻译失败：' + (e?.message || String(e));
            }
        }
    },

    // 辅助：判定消息类型是否可翻译（仅类名+消息类型，不含 nativeLang 判定）
    _isTranslatableType(el) {
        if (!el || !el.classList) return false;
        if (el.classList.contains('chat-date')) return false;
        if (el.classList.contains('narrator-message')) return false;
        if (el.classList.contains('user-narrator')) return false;
        if (el.classList.contains('group-silent-message')) return false;
        if (el.classList.contains('recalled')) return false;
        if (el.classList.contains('ifline-card-message')) return false;
        if (el.classList.contains('user')) return false;
        const t = el.dataset.type || 'text';
        return t === 'text' || t === 'voice';
    },

    // ===== 判定是否需要白点（接受 nativeLang 参数，由调用方异步获取一次）=====
    _needsDotSync(el, nativeLang) {
        if (!el || !el.classList) return false;
        if (el.classList.contains('chat-date')) return false;
        if (el.classList.contains('narrator-message')) return false;
        if (el.classList.contains('user-narrator')) return false;
        if (el.classList.contains('group-silent-message')) return false;
        if (el.classList.contains('recalled')) return false;
        if (el.classList.contains('ifline-card-message')) return false;
        if (el.classList.contains('user')) return false;
        const t = el.dataset.type || 'text';
        if (t !== 'text' && t !== 'voice') return false;
        // 已译消息：不挂可见白点（但 avatar click 仍然可触发 toggle）
        if (el.dataset.translation) return false;
        // 已展开：跳过
        if (el.querySelector('.chat-message-translation.expanded')) return false;
        // 母语判定
        if (nativeLang === 'zh') return this._detectNonChinese(this._extractTextFromDom(el));
        if (nativeLang) return true;
        return this._detectNonChinese(this._extractTextFromDom(el));
    },

    // 用于自动预翻译判定：与 _needsDotSync 类似但不检查 .expanded 状态
    _needsTranslateSync(el, nativeLang) {
        if (!el || !el.classList) return false;
        if (el.classList.contains('chat-date')) return false;
        if (el.classList.contains('narrator-message')) return false;
        if (el.classList.contains('user-narrator')) return false;
        if (el.classList.contains('group-silent-message')) return false;
        if (el.classList.contains('recalled')) return false;
        if (el.classList.contains('ifline-card-message')) return false;
        if (el.classList.contains('user')) return false;
        const t = el.dataset.type || 'text';
        if (t !== 'text' && t !== 'voice') return false;
        if (el.dataset.translation) return false;
        if (nativeLang === 'zh') return this._detectNonChinese(this._extractTextFromDom(el));
        if (nativeLang) return true;
        return this._detectNonChinese(this._extractTextFromDom(el));
    },

    // 多语种脚本检测（含日语 kana / 韩文 / 西里尔 / 希伯来 / 阿拉伯 / 泰文 / 天城文 / 希腊）
    _detectNonChinese(text) {
        if (!text) return false;
        if (/[぀-ゟ゠-ヿ]/.test(text)) return true; // 日语平假名/片假名
        if (/[가-힯]/.test(text)) return true;              // 韩文谚文
        if (/[Ѐ-ӿ]/.test(text)) return true;              // 西里尔
        if (/[֐-׿]/.test(text)) return true;              // 希伯来
        if (/[؀-ۿ]/.test(text)) return true;              // 阿拉伯
        if (/[฀-๿]/.test(text)) return true;              // 泰文
        if (/[ऀ-ॿ]/.test(text)) return true;              // 天城文
        if (/[Ͱ-Ͽ]/.test(text)) return true;              // 希腊
        const stripped = text.replace(/[\s\d\p{P}]/gu, '');
        if (!stripped) return false;
        const latin = (stripped.match(/[a-zA-Z]/g) || []).length;
        const cjk = (stripped.match(/[一-鿿]/g) || []).length;
        if (latin > 0 && cjk === 0) return true;
        if (latin >= 3 && latin > cjk * 2) return true;
        return false;
    },

    _extractTextFromDom(messageDiv) {
        // voice 消息特殊处理：从 voice container 的 dataset 取真实语音文本
        const type = messageDiv.dataset.type;
        if (type === 'voice') {
            const voiceContainer = messageDiv.querySelector('.voice-message-container');
            if (voiceContainer) return voiceContainer.dataset.text || '';
        }
        const content = messageDiv.querySelector('.chat-message-content');
        if (!content) return '';
        const span = content.querySelector('span:not(.mind-card-indicator):not(.heart-voice-indicator)');
        if (span) return span.textContent || '';
        // 遍历直接子节点，排除嵌入的 .chat-message-translation 译文 div
        let text = '';
        for (const node of content.childNodes) {
            if (node.nodeType === Node.TEXT_NODE) {
                text += node.textContent;
            } else if (node.nodeType === Node.ELEMENT_NODE
                && !node.classList.contains('chat-message-translation')) {
                text += node.textContent;
            }
        }
        return text;
    },

    // ===== 朋友圈翻译 =====
    async translateMoment(momentEl, momentId) {
        const moment = await AppDB.moments.get(momentId);
        if (!moment) throw new Error('找不到动态');
        if (moment.translation) {
            this._renderMomentTranslation(momentEl, moment.translation);
            return;
        }
        const text = moment.text || '';
        if (!text.trim()) return;
        const t = await this.translate(text);
        await AppDB.moments.update(momentId, { translation: t });
        this._renderMomentTranslation(momentEl, t);
    },

    _renderMomentTranslation(momentEl, text) {
        let div = momentEl.querySelector('.moment-translation');
        if (!div) {
            div = document.createElement('div');
            div.className = 'moment-translation';  // 仅用 moment-translation，不混 chat-message-translation
            const textEl = momentEl.querySelector('.moment-text');
            if (textEl) textEl.insertAdjacentElement('afterend', div);
            else momentEl.appendChild(div);
        }
        div.textContent = text;
        div.classList.add('expanded');
    },

    // 兼容桌面端 dblclick + 移动端双击 tap（移动端 dblclick 事件不可靠）
    _bindDoubleClickOrTap(element, handler) {
        let lastTap = 0;
        let recentlyHandled = 0;
        let touchStartX = 0, touchStartY = 0;
        let touchMoved = false;

        const wrappedHandler = (e) => {
            const now = Date.now();
            if (now - recentlyHandled < 500) return;  // 500ms dedup（避免 dblclick + 双击同时触发）
            recentlyHandled = now;
            handler(e);
        };

        // 桌面端：原生 dblclick
        element.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            wrappedHandler(e);
        });

        // 移动端：手动检测 touchend 双击
        element.addEventListener('touchstart', (e) => {
            if (e.touches[0]) {
                touchStartX = e.touches[0].clientX;
                touchStartY = e.touches[0].clientY;
                touchMoved = false;
            }
        }, { passive: true });

        element.addEventListener('touchmove', (e) => {
            if (!e.touches[0]) return;
            const dx = Math.abs(e.touches[0].clientX - touchStartX);
            const dy = Math.abs(e.touches[0].clientY - touchStartY);
            if (dx > 10 || dy > 10) touchMoved = true;
        }, { passive: true });

        element.addEventListener('touchend', (e) => {
            if (touchMoved) return;  // 滚动/拖拽，不算 tap
            const now = Date.now();
            const elapsed = now - lastTap;
            if (elapsed < 300 && elapsed > 50) {
                // 双击检测成功
                e.preventDefault();    // 阻止 300ms 后合成的 click 事件
                e.stopPropagation();
                wrappedHandler(e);
                lastTap = 0;
            } else {
                lastTap = now;
            }
        }, { passive: false });
    },

    // 内置内容哈希翻译缓存（用于 inline 翻译，刷新页面后保留）
    _hashText(text) {
        let h = 0;
        for (let i = 0; i < text.length; i++) {
            h = ((h << 5) - h) + text.charCodeAt(i);
            h = h & h;
        }
        return Math.abs(h).toString(36);
    },

    async _loadInlineCache(cacheKey) {
        if (typeof AppDB === 'undefined') return null;
        try {
            const rec = await AppDB.appSettings.get('tx_' + cacheKey);
            return rec?.value || null;
        } catch (e) { return null; }
    },

    async _saveInlineCache(cacheKey, translation) {
        if (typeof AppDB === 'undefined') return;
        try {
            await AppDB.appSettings.put({ key: 'tx_' + cacheKey, value: translation });
        } catch (e) {}
    },

    // ===== 通用 inline 翻译挂载（查手机 9 app 各页面 / 心声 modal 等用） =====
    // options = { text, getCached?, saveTranslation? }
    // 不传 getCached/saveTranslation 时自动用内容哈希缓存到 appSettings（刷新后保留）
    attachInlineTranslate(targetEl, options) {
        if (!targetEl || !options?.text) return;
        if (targetEl.dataset.translationAttached === '1') return;
        if (!this._detectNonChinese(options.text)) return;

        targetEl.dataset.translationAttached = '1';
        targetEl.style.position = 'relative';

        const dot = document.createElement('span');
        dot.className = 'fp-translation-dot';
        targetEl.appendChild(dot);

        // 默认缓存：调用方未提供 getCached/saveTranslation 时，按内容哈希自动缓存
        const cacheKey = this._hashText(options.text);
        const finalOptions = {
            text: options.text,
            getCached: options.getCached || (() => this._loadInlineCache(cacheKey)),
            saveTranslation: options.saveTranslation || ((t) => this._saveInlineCache(cacheKey, t))
        };

        Promise.resolve().then(() => finalOptions.getCached()).then(cached => {
            if (cached) {
                this._renderInlineTranslation(targetEl, cached, false);
                targetEl.dataset.translation = cached;
            }
        }).catch(() => {});

        this._bindDoubleClickOrTap(targetEl, async (e) => {
            await this._handleInlineDblclick(targetEl, finalOptions);
        });
    },

    async _handleInlineDblclick(targetEl, options) {
        const existing = targetEl.querySelector(':scope > .fp-inline-translation');
        // in-flight：仅切换显示，不调 API
        if (existing && existing.classList.contains('translating')) {
            existing.classList.toggle('expanded');
            return;
        }
        // 已译：toggle 展开/收起
        if (existing && targetEl.dataset.translation) {
            const willShow = !existing.classList.contains('expanded');
            if (willShow) existing.classList.add('expanded');
            else existing.classList.remove('expanded');
            const dot = targetEl.querySelector(':scope > .fp-translation-dot');
            if (dot) dot.style.display = willShow ? 'none' : '';
            return;
        }
        // 失败重试
        if (existing && !targetEl.dataset.translation) {
            existing.textContent = '翻译中...';
            existing.classList.add('expanded');
            existing.classList.add('translating');
            try {
                const t = await this.translate(options.text);
                existing.classList.remove('translating');
                existing.textContent = t;
                targetEl.dataset.translation = t;
                if (options.saveTranslation) await options.saveTranslation(t).catch(() => {});
                const dot = targetEl.querySelector(':scope > .fp-translation-dot');
                if (dot) dot.style.display = 'none';
            } catch (e) {
                existing.classList.remove('translating');
                existing.textContent = '翻译失败：' + (e?.message || String(e));
            }
            return;
        }
        // 首次
        const placeholder = this._renderInlineTranslation(targetEl, '翻译中...', true);
        placeholder.classList.add('translating');
        try {
            const t = await this.translate(options.text);
            placeholder.classList.remove('translating');
            placeholder.textContent = t;
            targetEl.dataset.translation = t;
            if (options.saveTranslation) await options.saveTranslation(t).catch(() => {});
            const dot = targetEl.querySelector(':scope > .fp-translation-dot');
            if (dot) dot.style.display = 'none';
        } catch (e) {
            placeholder.classList.remove('translating');
            placeholder.textContent = '翻译失败：' + (e?.message || String(e));
        }
    },

    _renderInlineTranslation(targetEl, text, expand = false) {
        let div = targetEl.querySelector(':scope > .fp-inline-translation');
        if (!div) {
            div = document.createElement('div');
            div.className = 'fp-inline-translation';
            targetEl.appendChild(div);
        }
        div.textContent = text;
        if (expand) div.classList.add('expanded');
        else div.classList.remove('expanded');
        return div;
    },

    // ===== 查手机：双击翻译 =====
    async translateInlineFindphone(messageDiv) {
        const logId = parseInt(messageDiv.dataset.logId);
        if (!logId) return;
        const log = await AppDB.phoneChatLogs.get(logId);
        if (!log) return;
        if (log.translation) {
            this._renderTranslation(messageDiv, log.translation);
            return;
        }
        const text = log.content || '';
        if (!text.trim()) return;
        const placeholder = this._renderPlaceholder(messageDiv);
        try {
            const t = await this.translate(text);
            await AppDB.phoneChatLogs.update(logId, { translation: t });
            messageDiv.dataset.translation = t;
            this._renderTranslation(messageDiv, t);
        } catch (e) {
            placeholder.textContent = '翻译失败：' + e.message;
        }
    },

    // ===== Prompt 注入 helpers =====
    buildLanguageLockPrompt(persona) {
        const code = persona?.nativeLanguage;
        if (!code || code === 'zh') return '';
        const promptEN = LangReg.toPromptEN(code);
        const name = persona?.name || persona?.wechatName || '该角色';
        return `\n\n【角色语言锁定】\n- 角色「${name}」的母语：${promptEN}\n- 该角色的所有【对白气泡】必须使用 ${promptEN} 输出，禁止使用其他语言（除非剧情明确要求切换）。\n- 【旁白】（场景描写、动作描写、心理活动等非对白部分）使用简体中文输出。\n- 严格遵守此规则，不得擅自将对白改为简体中文。`;
    },

    buildGroupLanguageLockPrompt(members) {
        if (!Array.isArray(members) || members.length === 0) return '';
        const lines = [];
        let hasNonZh = false;
        for (const m of members) {
            const code = m?.nativeLanguage;
            const name = m?.name || '成员';
            if (!code) {
                lines.push(`- ${name}：未设母语，按其人设/世界书自然输出`);
            } else if (code === 'zh') {
                lines.push(`- ${name}：母语简体中文`);
            } else {
                const en = LangReg.toPromptEN(code);
                lines.push(`- ${name}：母语 ${en}，所有对白必须用 ${en} 输出`);
                hasNonZh = true;
            }
        }
        if (!hasNonZh) return '';
        return `\n\n【群成员语言锁定】\n${lines.join('\n')}\n旁白部分统一使用简体中文。每位成员对白严格按其母语输出，不得擅自改用简体中文。`;
    }
};
