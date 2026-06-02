// qingshi-email-manual.js
// 情事了了 - 手动写信生成核心 (L6)
//
// 模块职责:
//   1) 完整复用主聊天前置数据加载链 (buildFullAIContext + 用户聊天 contextLimit)
//   2) 自建 letter-focused systemPrompt (前置 9 块照搬 + 邮件邀请段)
//   3) 调 callAIAPI 拿 JSON {subject, body}
//   4) 不修改任何现有函数
//
// 加载顺序: wechat.js (buildFullAIContext) → qingshi-email-client.js → 本文件 → qingshi.js
//
// API: window.QingShiEmailManual.generateLetter(contactId, customStyle?) → {from_name, subject, body}

const QingShiEmailManual = {

    /**
     * 生成邮件内容
     * @param {string|number} contactId
     * @param {string} customStyle - 用户提供的内容风格 (可空)
     * @param {object} options - { presetSubject?: string } 自动模式预设主题
     * @returns {Promise<{from_name: string, subject: string, body: string}>}
     */
    async generateLetter(contactId, customStyle = '', options = {}) {
        const presetSubject = options.presetSubject || null;
        // 1. 双 lookup 拿 contact (仿 wechat.js:4396-4397)
        const contact = await this._getContact(contactId);
        if (!contact) throw new Error('CONTACT_NOT_FOUND');

        // 关键: 用 contact.id (原始类型) 做后续所有查询的 key
        // 避免 HTML option value 字符串化导致 Dexie equals / `===` 类型严格比较失配
        const realId = contact.id;

        // 2. persona 解析 (仿 wechat.js:4398-4402)
        let persona = contact.persona;
        if (window.MeetManager && contact.personaId) {
            const matched = MeetManager.customPersonas.find(p =>
                p.contactId === realId || p.id === contact.personaId);
            if (matched) persona = matched;
        }
        if (!persona) throw new Error('PERSONA_NOT_FOUND');

        // 3. 用户聊天 contextLimit (仿 wechat.js:13347)
        const settingsRecord = await AppDB.appSettings.get(`chat_settings_${realId}`);
        const settings = settingsRecord?.value || {};
        const contextLimit = settings.contextLimit || 50;

        // 4. 加载最近 N 条消息
        const allMessages = await ChatDB.messages
            .where('contactId').equals(realId)
            .sortBy('fullTimestamp');
        const recentMessages = allMessages.slice(-contextLimit);

        // 5. buildFullAIContext (完全照搬不改, 拿 9 块前置)
        const ctx = await window.buildFullAIContext(persona, realId, recentMessages);
        if (!ctx) throw new Error('CONTEXT_BUILD_FAILED');

        // 5.5 注入信件记忆 (Tier 1 概要常驻 + Tier 2 customStyle 触发)
        // 让 char 主动写新信时知道之前给 user 写过什么,避免主题/内容重复
        if (window.QingShiLetterMemory) {
            try {
                const lmData = await QingShiLetterMemory.getInjectionContent(realId, customStyle || '');
                ctx.letterMemoryContent = lmData.letterContext;
            } catch (e) { console.warn('[诉情LetterMemory] 失败:', e); }
        }

        // 6. 拼装 letter systemPrompt (前置 9 块照搬 + 信件记忆 + 邮件邀请段)
        const systemPrompt = this._assembleSystemPrompt(ctx, customStyle, presetSubject);

        // 7. chatHistory 转 callAIAPI 格式 (仿 wechat.js:1037 三字段降级)
        const chatHistory = recentMessages.map(m => {
            const content = m.text || m.content || m.messageText || '';
            return { role: m.isSelf ? 'user' : 'assistant', content };
        }).filter(m => m.content);

        // 8. callAIAPI (完全照搬不改)
        const aiRaw = await window.callAIAPI(
            '请按 JSON 格式给对方写一封信。',
            chatHistory,
            null,            // onChunk
            systemPrompt,
            null              // 全局温度
        );

        // 9. 解析 JSON (含降级)
        return this._parseResponse(aiRaw);
    },

    /**
     * 双 lookup 拿 contact (仿 wechat.js:4396-4397)
     */
    async _getContact(contactId) {
        const cidNum = parseInt(contactId);
        let c = (!isNaN(cidNum)) ? await AppDB.contacts.get(cidNum) : null;
        if (!c) c = await AppDB.contacts.get(String(contactId));
        return c;
    },

    /**
     * 拼接 letter systemPrompt
     * 前置 9 块照搬 buildFullAIContext 的输出 (拼接顺序仿主聊天)
     * 末尾追加邮件邀请段 (替代主聊天的"回复用户消息"指令)
     */
    _assembleSystemPrompt(ctx, customStyle, presetSubject) {
        const parts = [];
        if (ctx.worldbookForceContent) parts.push(ctx.worldbookForceContent);
        if (ctx.aiPersonaInfo)         parts.push(ctx.aiPersonaInfo);
        if (ctx.userPersonaInfo)       parts.push(ctx.userPersonaInfo);
        if (ctx.relationshipInfo)      parts.push(ctx.relationshipInfo);
        if (ctx.timeContext)           parts.push(ctx.timeContext);
        if (ctx.relationshipContext)   parts.push(ctx.relationshipContext);
        if (ctx.socialNetworkContent)  parts.push(ctx.socialNetworkContent);
        if (ctx.worldbookContent)      parts.push(ctx.worldbookContent);
        if (ctx.memoryContent)         parts.push(ctx.memoryContent);
        if (ctx.letterMemoryContent)   parts.push(ctx.letterMemoryContent);

        const styleBlock = (customStyle && customStyle.trim())
            ? `\n【对方这次希望你写】\n${customStyle.trim()}\n\n在信中自然涉及这个话题。\n`
            : '';

        const subjectBlock = presetSubject
            ? `\n【这封信的主题】\n${presetSubject}\n\n主题已定,请围绕这个主题展开正文。\n`
            : '';

        const subjectLockNote = presetSubject
            ? `\n\nsubject 必须等于上面【这封信的主题】给定的内容。`
            : '';

        parts.push(`
现在给对方写一封信。内容、语气、长短完全由你当下的状态决定，没有限制，想到什么写什么。
${styleBlock}${subjectBlock}
【输出】
直接返回 JSON 对象（不要任何前后解释、不要 markdown 代码块标记）:
{
  "from_name": "署名 (你这次想用的名字 / 昵称)",
  "subject": "邮件标题",
  "body": "邮件正文"
}${subjectLockNote}`);

        return parts.join('\n\n');
    },

    /**
     * 解析 AI 返回的 JSON (含 3 级降级)
     */
    _parseResponse(raw) {
        if (!raw) return { from_name: '', subject: '', body: '' };

        // 去除 markdown 代码块标记
        let cleaned = raw.trim()
            .replace(/^```(?:json)?\s*\n?/i, '')
            .replace(/\n?```\s*$/i, '');

        // 降级 1: JSON.parse
        try {
            const parsed = JSON.parse(cleaned);
            return {
                from_name: String(parsed.from_name || '').trim(),
                subject: String(parsed.subject || '').trim(),
                body: String(parsed.body || '').trim()
            };
        } catch {}

        // 降级 2: 正则提取
        const fm = cleaned.match(/"from_name"\s*:\s*"((?:[^"\\]|\\.)*)"/);
        const sm = cleaned.match(/"subject"\s*:\s*"((?:[^"\\]|\\.)*)"/);
        const bm = cleaned.match(/"body"\s*:\s*"((?:[^"\\]|\\.)*)"/);
        if (sm && bm) {
            const unescape = s => s.replace(/\\n/g, '\n').replace(/\\"/g, '"');
            return {
                from_name: fm ? unescape(fm[1]) : '',
                subject: unescape(sm[1]),
                body:    unescape(bm[1])
            };
        }

        // 降级 3: 全文当 body
        return { from_name: '', subject: '(未命名)', body: cleaned };
    },

    // ===== 回信决策 (L6 扩展, 用户在 app 内回信后 char 决定如何反应) =====

    /**
     * 询问 char 想不想回 + 内容 + 时机 (一次 AI 调用同时输出)
     * @param {string|number} contactId
     * @param {object} parentLog          - 父信件的 log 对象 (含 subject/body)
     * @param {Array} userReplies         - user 在 app 内对该 log 的所有回信(按时间序)
     * @returns {Promise<{want_reply, from_name, subject, body, delay_hours, reject_reason}>}
     */
    async generateReplyDecision(contactId, parentLog, userReplies) {
        // 复用 generateLetter 前置 5 步 (contact / persona / settings / messages / ctx)
        const contact = await this._getContact(contactId);
        if (!contact) throw new Error('CONTACT_NOT_FOUND');
        const realId = contact.id;

        let persona = contact.persona;
        if (window.MeetManager && contact.personaId) {
            const matched = MeetManager.customPersonas.find(p =>
                p.contactId === realId || p.id === contact.personaId);
            if (matched) persona = matched;
        }
        if (!persona) throw new Error('PERSONA_NOT_FOUND');

        const settingsRecord = await AppDB.appSettings.get(`chat_settings_${realId}`);
        const settings = settingsRecord?.value || {};
        const contextLimit = settings.contextLimit || 50;

        const allMessages = await ChatDB.messages
            .where('contactId').equals(realId)
            .sortBy('fullTimestamp');
        const recentMessages = allMessages.slice(-contextLimit);

        const ctx = await window.buildFullAIContext(persona, realId, recentMessages);
        if (!ctx) throw new Error('CONTEXT_BUILD_FAILED');

        const systemPrompt = this._assembleReplyPrompt(ctx, parentLog, userReplies);

        const chatHistory = recentMessages.map(m => {
            const content = m.text || m.content || m.messageText || '';
            return { role: m.isSelf ? 'user' : 'assistant', content };
        }).filter(m => m.content);

        const aiRaw = await window.callAIAPI(
            '请按 JSON 格式决定如何回应这封回信。',
            chatHistory,
            null,
            systemPrompt,
            null
        );

        return this._parseReplyDecision(aiRaw);
    },

    /**
     * 拼装回信决策 systemPrompt (9 块前置 + 回信决策段)
     * 写信主原则字面嵌入,与 _assembleSystemPrompt 一致,避免风格漂移
     */
    _assembleReplyPrompt(ctx, parentLog, userReplies) {
        const parts = [];
        if (ctx.worldbookForceContent) parts.push(ctx.worldbookForceContent);
        if (ctx.aiPersonaInfo)         parts.push(ctx.aiPersonaInfo);
        if (ctx.userPersonaInfo)       parts.push(ctx.userPersonaInfo);
        if (ctx.relationshipInfo)      parts.push(ctx.relationshipInfo);
        if (ctx.timeContext)           parts.push(ctx.timeContext);
        if (ctx.relationshipContext)   parts.push(ctx.relationshipContext);
        if (ctx.socialNetworkContent)  parts.push(ctx.socialNetworkContent);
        if (ctx.worldbookContent)      parts.push(ctx.worldbookContent);
        if (ctx.memoryContent)         parts.push(ctx.memoryContent);

        // 渲染 user replies 列表(含历史反应,让 char 看到追问轨迹)
        const repliesBlock = userReplies.map((r, i) => {
            const at = new Date(r.at).toLocaleString('zh-CN', {
                month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
            });
            let reaction = '';
            if (i < userReplies.length - 1) {
                if (r.wantReply === false) reaction = '   你当时的选择: 没有回应';
                else if (r.wantReply === true) reaction = '   你当时回了一封信';
            } else {
                reaction = '   ← 这是最新一条,你需要决定如何反应';
            }
            return `${i + 1}. (${at}) "${r.text}"\n${reaction}`;
        }).join('\n\n');

        parts.push(`
━━━━━━━━━━━━━━━━━━━━
对方在与你通信
━━━━━━━━━━━━━━━━━━━━

【你之前写过这封信】
主题: ${parentLog.subject || '(无主题)'}

${parentLog.body || ''}

【对方的回信(按时间顺序)】
${repliesBlock}

━━━━━━━━━━━━━━━━━━━━

现在你要决定如何回应最新这条回信:

1. 你想回这条吗? 综合你之前对每条的反应、此刻的状态心情决定。

2. 如果想回 —— 写信的方式跟你给对方写第一封信完全一样:
内容、语气、长短完全由你当下的状态决定,没有限制,想到什么写什么。

3. 如果想回, 你打算多久后发? 这是你此刻真实的节奏感:
   - 0     = 立刻 (按捺不住)
   - 1-3   = 几小时后 (回过神)
   - 6-12  = 半天后 (沉淀一下)
   - 24-72 = 一两天后 (酝酿)

4. 如果不想回, 简短说明你内心此刻的想法。

【输出】
直接返回 JSON 对象(不要任何前后解释、不要 markdown 代码块标记):
{
  "want_reply": true/false,
  "from_name": "署名 (这次想用的名字/昵称)",
  "subject": "邮件主题",
  "body": "邮件正文",
  "delay_hours": 数字 0-72,
  "reject_reason": "如果不想回, 内心想法"
}`);

        return parts.join('\n\n');
    },

    /**
     * 解析回信决策 JSON (含 3 级降级)
     * delay_hours clamp 到 [0, 72] 防 char 输出极端值
     */
    _parseReplyDecision(raw) {
        const empty = {
            want_reply: false,
            from_name: '',
            subject: '',
            body: '',
            delay_hours: 0,
            reject_reason: ''
        };
        if (!raw) return empty;

        let cleaned = raw.trim()
            .replace(/^```(?:json)?\s*\n?/i, '')
            .replace(/\n?```\s*$/i, '');

        // 降级 1: JSON.parse
        try {
            const parsed = JSON.parse(cleaned);
            const dh = parseInt(parsed.delay_hours) || 0;
            return {
                want_reply: !!parsed.want_reply,
                from_name: String(parsed.from_name || '').trim(),
                subject: String(parsed.subject || '').trim(),
                body: String(parsed.body || '').trim(),
                delay_hours: Math.max(0, Math.min(72, dh)),
                reject_reason: String(parsed.reject_reason || '').trim()
            };
        } catch {}

        // 降级 2: 正则提取
        const wm = cleaned.match(/"want_reply"\s*:\s*(true|false)/);
        const want = wm ? wm[1] === 'true' : false;
        const unescape = s => s.replace(/\\n/g, '\n').replace(/\\"/g, '"');

        if (!want) {
            const rm = cleaned.match(/"reject_reason"\s*:\s*"((?:[^"\\]|\\.)*)"/);
            return {
                ...empty,
                reject_reason: rm ? unescape(rm[1]) : ''
            };
        }

        const fm = cleaned.match(/"from_name"\s*:\s*"((?:[^"\\]|\\.)*)"/);
        const sm = cleaned.match(/"subject"\s*:\s*"((?:[^"\\]|\\.)*)"/);
        const bm = cleaned.match(/"body"\s*:\s*"((?:[^"\\]|\\.)*)"/);
        const dm = cleaned.match(/"delay_hours"\s*:\s*(\d+)/);
        if (sm && bm) {
            return {
                want_reply: true,
                from_name: fm ? unescape(fm[1]) : '',
                subject: unescape(sm[1]),
                body: unescape(bm[1]),
                delay_hours: dm ? Math.max(0, Math.min(72, parseInt(dm[1]))) : 0,
                reject_reason: ''
            };
        }

        // 降级 3: 视为不回
        return empty;
    }
};

window.QingShiEmailManual = QingShiEmailManual;
console.log('✅ QingShiEmailManual 模块已加载');
