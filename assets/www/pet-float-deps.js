/**
 * pet-float-deps.js
 * 悬浮桌宠依赖桩 —— 为 desktop-pet.js 和 schedule.js 提供外部依赖
 * 所有函数从源文件逐字复制，确保行为与 app 内部完全一致
 */

// ===== 1. VirtualCalendar (from script.js) =====
window.VirtualCalendar = {
    _cachedConfig: null,

    async initCache() {
        const record = await AppDB.virtualCalendar.get('config');
        if (record) {
            this._cachedConfig = {
                enabled: record.enabled,
                realDate: new Date(record.realDate),
                virtualDate: new Date(record.virtualDate),
                offset: record.offset
            };
        } else {
            this._cachedConfig = { enabled: false, realDate: null, virtualDate: null, offset: 0 };
        }
    },

    async getConfig() {
        const record = await AppDB.virtualCalendar.get('config');
        if (record) {
            this._cachedConfig = {
                enabled: record.enabled,
                realDate: new Date(record.realDate),
                virtualDate: new Date(record.virtualDate),
                offset: record.offset
            };
            return this._cachedConfig;
        }
        this._cachedConfig = { enabled: false, realDate: null, virtualDate: null, offset: 0 };
        return this._cachedConfig;
    },

    getCurrentDate() {
        const config = this._cachedConfig || { enabled: false, offset: 0 };
        if (config.enabled) {
            const now = new Date();
            return new Date(now.getTime() + config.offset);
        }
        return new Date();
    },

    async getCurrentDateAsync() {
        const config = await this.getConfig();
        if (config.enabled) {
            const now = new Date();
            return new Date(now.getTime() + config.offset);
        }
        return new Date();
    }
};

// ===== 2. getUserPersonaWithCity (from script.js) =====
window.getUserPersonaWithCity = async function(myPersona = null) {
    if (!myPersona) {
        const savedPersonaRecord = await AppDB.appSettings.get('my_persona');
        myPersona = savedPersonaRecord?.value || {};
    }

    const cityRecord = await AppDB.appSettings.get('my_city');
    const climateRecord = await AppDB.appSettings.get('my_climate_desc');
    const city = cityRecord?.value;
    const climate = climateRecord?.value;

    let cityInfo = '';
    if (city && city !== '---') {
        cityInfo = `\n当前所在城市：${city}`;
        if (climate && climate.trim()) {
            cityInfo += `，当地气候：${climate}`;
        }
    }

    return {
        persona: myPersona,
        cityInfo: cityInfo,
        fullInfo: cityInfo ? cityInfo : ''
    };
};

// ===== 3. SettingsManager (from script.js) =====
window.SettingsManager = {
    async getAiConfig() {
        return {
            apiUrl: (await AppDB.appSettings.get('ai-api-url'))?.value || '',
            apiKey: (await AppDB.appSettings.get('ai-api-key'))?.value || '',
            modelName: (await AppDB.appSettings.get('ai-model-name'))?.value || 'gpt-3.5-turbo',
            temperature: parseInt((await AppDB.appSettings.get('ai-temperature'))?.value || '7') / 10
        };
    }
};

// ===== 4. vibrate (from script.js) =====
window.vibrate = function() {};

// ===== 5. getTimeOfDay (from wechat.js) =====
window.getTimeOfDay = function(hour) {
    if (hour < 6) return '凌晨';
    if (hour < 9) return '早上';
    if (hour < 12) return '上午';
    if (hour < 14) return '中午';
    if (hour < 18) return '下午';
    if (hour < 23) return '晚上';
    return '深夜';
};

// ===== 6. getEffectiveNow (from wechat.js) =====
window.getEffectiveNow = function() {
    const base = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
    if (window.CalendarCountryManager && CalendarCountryManager.getTimezone()) {
        return CalendarCountryManager.getCountryDate();
    }
    return base;
};

// ===== 7. getAITimezone (from wechat.js) =====
window.getAITimezone = async function(contactId) {
    if (!contactId) return null;
    try {
        const record = await AppDB.appSettings.get(`chat_settings_${contactId}`);
        return record?.value?.aiTimezone || null;
    } catch (e) { return null; }
};

// ===== 8. formatDateInTimezone (from wechat.js) =====
window.formatDateInTimezone = function(date, timezone) {
    try {
        return date.toLocaleString('zh-CN', {
            timeZone: timezone,
            year: 'numeric', month: 'long', day: 'numeric',
            weekday: 'long', hour: '2-digit', minute: '2-digit'
        });
    } catch (e) { return date.toLocaleString('zh-CN'); }
};

// ===== 9. getHourInTimezone (from wechat.js) =====
window.getHourInTimezone = function(date, timezone) {
    try {
        const parts = new Intl.DateTimeFormat('en-US', {
            timeZone: timezone, hour: 'numeric', hour12: false
        }).formatToParts(date);
        const hourPart = parts.find(p => p.type === 'hour');
        let h = parseInt(hourPart?.value) || 0;
        if (h === 24) h = 0;
        return h;
    } catch (e) { return date.getHours(); }
};

// ===== 10. isTimeAwarenessDisabled (from wechat.js) =====
window.isTimeAwarenessDisabled = async function(contactId) {
    if (!contactId) return false;
    try {
        const record = await AppDB.appSettings.get(`chat_settings_${contactId}`);
        return !!(record?.value?.disableTimeAwareness);
    } catch (e) { return false; }
};

// ===== 11. buildSocialNetworkContext (from wechat.js) =====
window.buildSocialNetworkContext = async function(persona) {
    if (!window.RelationshipManager || !persona?.id) return '';

    const opts = { maxCount: 50, minIntimacy: 1 };

    // AI 的社交网（全部注入）
    const aiRawRels = await RelationshipManager.getByOwner('persona', persona.id);
    const aiNetwork = await RelationshipManager.formatRelationshipsForChat(aiRawRels, opts);

    // 构建"AI认识的人"集合（用于共同好友匹配）
    const aiKnownSet = new Set();
    for (const r of aiRawRels) {
        if (r.targetType === 'linked' && r.targetId) {
            aiKnownSet.add(`linked_${r.targetId}`);
        }
        if (r.displayName) {
            aiKnownSet.add(`name_${r.displayName}`);
        }
    }

    // 用户的社交网（仅共同认识的人）
    let userNetwork = '';
    if (aiKnownSet.size > 0) {
        let userOwnerType, userOwnerId;
        if (persona.useMask && persona.maskPersona) {
            userOwnerType = 'mask';
            userOwnerId = persona.id;
        } else {
            userOwnerType = 'user';
            userOwnerId = 'self';
        }
        const userRawRels = await RelationshipManager.getByOwner(userOwnerType, userOwnerId);

        // 过滤：只保留 AI 也认识的人（共同认识）
        const mutualRels = userRawRels.filter(r => {
            if (r.targetType === 'linked' && r.targetId) {
                if (aiKnownSet.has(`linked_${r.targetId}`)) return true;
            }
            if (r.displayName && aiKnownSet.has(`name_${r.displayName}`)) return true;
            return false;
        });

        if (mutualRels.length > 0) {
            userNetwork = await RelationshipManager.formatRelationshipsForChat(mutualRels, opts);
        }
    }

    if (!aiNetwork && !userNetwork) return '';

    let content = '【社交关系网】';
    if (aiNetwork) {
        content += `\n你认识的人（除了正在和你聊天的对方）：\n${aiNetwork}`;
    }
    if (userNetwork) {
        content += `\n\n你们共同认识的人（以下是对方视角的关系描述）：\n${userNetwork}`;
    }
    return content;
};

// ===== 12. ChatManager (memory functions from wechat.js) =====
window.ChatManager = {
    async searchMemoriesByKeywords(contactId, userInputText, options = {}) {
        const {
            limit = 15,
            strategy = 'balanced'
        } = options;

        const allMemories = await AppDB.memories
            .where('contactId').equals(contactId)
            .toArray();

        if (allMemories.length === 0) return [];

        const now = VirtualCalendar.getCurrentDate().getTime();
        const inputLower = userInputText.toLowerCase();

        const scoredMemories = allMemories.map(memory => {
            // 1. 相关性得分（全文匹配）
            let relevanceScore = 0;
            for (const kw of (memory.keywords || [])) {
                if (inputLower.includes(kw.word.toLowerCase())) {
                    relevanceScore += kw.weight * 2;
                }
            }
            relevanceScore = Math.min(relevanceScore, 10);

            // 2. 重要性得分
            const importanceScore = memory.importance || 5;

            // 3. 时效性得分
            const daysDiff = (now - memory.timestamp) / (1000 * 60 * 60 * 24);
            let recencyScore = Math.max(0, 10 - daysDiff / 30);

            if (memory.importance >= 8) {
                recencyScore = Math.max(recencyScore, 5);
            }

            // 4. 根据策略计算最终分数
            let finalScore;
            switch (strategy) {
                case 'relevant':
                    finalScore = relevanceScore * 0.8 + importanceScore * 0.1 + recencyScore * 0.1;
                    break;
                case 'important':
                    finalScore = relevanceScore * 0.5 + importanceScore * 0.4 + recencyScore * 0.1;
                    break;
                case 'recent':
                    finalScore = relevanceScore * 0.5 + importanceScore * 0.1 + recencyScore * 0.4;
                    break;
                case 'balanced':
                default:
                    finalScore = relevanceScore * 0.6 + importanceScore * 0.2 + recencyScore * 0.2;
            }

            return { ...memory, finalScore };
        });

        return scoredMemories
            .sort((a, b) => b.finalScore - a.finalScore)
            .slice(0, limit);
    },

    formatMemoriesForPrompt(memories) {
        if (!memories || memories.length === 0) return '';

        const formatted = memories.map(m => {
            const importance = m.importance >= 8 ? '【重要】' : '';
            const time = m.timeSpan || '';
            const tags = m.tags?.length ? ` #${m.tags.join(' #')}` : '';
            return `${importance}[${m.date} ${time}] ${m.summary}${tags}`;
        }).join('\n\n');

        return `【长期记忆】（共${memories.length}条相关记忆）\n${formatted}`;
    }
};

// ===== 13. MeetManager + WorldbookManager (from meet.js) =====
window.MeetManager = {
    customPersonas: [],

    async loadCustomPersonas() {
        const personas = await AppDB.personas.toArray();
        if (personas.length > 0) {
            this.customPersonas = personas;
        }
    }
};

window.WorldbookManager = {
    async getWorldbooks() {
        const worldbooks = await AppDB.worldbooks.toArray();
        return worldbooks || [];
    },

    matchEntries(entries, recentMessages) {
        const matchedContents = [];
        const matchedIds = new Set();

        const messageText = (recentMessages || []).map(m => m.content || m.text || '').join(' ');

        for (const entry of entries) {
            if (entry.enabled === false || !entry.content) {
                continue;
            }
            if (matchedIds.has(entry.id)) continue;

            // 常驻条目
            if (!entry.keys || entry.keys.trim() === '') {
                matchedContents.push(entry.content);
                matchedIds.add(entry.id);
                continue;
            }

            // 关键词匹配条目
            if (messageText) {
                const keywords = entry.keys.split(/[,，]/).map(k => k.trim()).filter(k => k);

                for (const keyword of keywords) {
                    if (messageText.toLowerCase().includes(keyword.toLowerCase())) {
                        matchedContents.push(entry.content);
                        matchedIds.add(entry.id);
                        break;
                    }
                }
            }
        }

        return matchedContents;
    },

    async getPersonaWorldbooksContent(personaId, recentMessages = []) {
        let linkedWorldbooks = [];

        if (personaId === 'user') {
            const userPersonaRecord = await AppDB.appSettings.get('userPersona');
            if (userPersonaRecord?.value) {
                const persona = userPersonaRecord.value;
                linkedWorldbooks = persona.linkedWorldbooks || [];
            }
        } else if (typeof personaId === 'number') {
            if (MeetManager.customPersonas && MeetManager.customPersonas[personaId]) {
                const persona = MeetManager.customPersonas[personaId];
                linkedWorldbooks = persona.linkedWorldbooks || [];
            } else {
                const persona = await AppDB.personas.get(personaId);
                if (persona) {
                    linkedWorldbooks = persona.linkedWorldbooks || [];
                }
            }
        }

        if (linkedWorldbooks.length === 0) {
            return '';
        }

        const worldbooks = await this.getWorldbooks();

        const priorityOrder = { 'first': 1, 'middle': 2, 'last': 3 };
        const linkedBooks = linkedWorldbooks
            .map(id => worldbooks.find(b => b.id == id))
            .filter(book => book)
            .sort((a, b) => {
                const priorityA = priorityOrder[a.priority] || 2;
                const priorityB = priorityOrder[b.priority] || 2;
                return priorityA - priorityB;
            });

        const contents = [];

        for (const book of linkedBooks) {
            if (book.useEntries && book.entries && book.entries.length > 0) {
                const matchedContents = this.matchEntries(book.entries, recentMessages);
                if (matchedContents.length > 0) {
                    contents.push(`【世界书：${book.name}】\n${matchedContents.join('\n\n')}`);
                }
            } else if (book.content) {
                contents.push(`【世界书：${book.name}】\n${book.content}`);
            }
        }

        return contents.length > 0 ? '\n\n' + contents.join('\n\n') : '';
    }
};

// ===== 14. RelationshipManager (from relationship.js) =====
window.RelationshipManager = {
    async getByOwner(ownerType, ownerId) {
        return await AppDB.relationships
            .where('[ownerType+ownerId]')
            .equals([ownerType, ownerId])
            .toArray();
    },

    async formatRelationshipsForChat(relationships, options = {}) {
        const maxCount = options.maxCount || 50;
        const minIntimacy = options.minIntimacy || 1;

        let filtered = relationships.filter(r => r.intimacy >= minIntimacy);
        filtered.sort((a, b) => b.intimacy - a.intimacy);
        filtered = filtered.slice(0, maxCount);

        if (filtered.length === 0) return '';

        const lines = [];
        for (const r of filtered) {
            let name = r.displayName;
            const rel = r.relation || r.relationCategory || '认识的人';
            const intimacyStr = `亲密度${r.intimacy}/10`;
            const desc = r.description ? `，${r.description}` : '';
            const events = (r.sharedEvents || []).slice(-3);
            const eventsStr = events.length > 0
                ? '，你们曾' + events.map(e => e.event).join('、')
                : '';
            const wechatTag = r.hasWechat ? '，互加了微信' : '，没有互加微信';

            let profileStr = '';
            let wechatInfoStr = '';

            if (r.targetType === 'npc' && r.npcProfile) {
                const p = r.npcProfile;
                const hasDetailFields = p.gender || p.age || p.personality || p.appearance || p.background;

                if (hasDetailFields) {
                    const parts = [];
                    if (p.gender) parts.push(`性别：${p.gender}`);
                    if (p.age) parts.push(`年龄：${p.age}`);
                    if (p.birthday) parts.push(`生日：${p.birthday}`);
                    if (p.identity) parts.push(`身份：${p.identity}`);
                    if (p.personality) parts.push(`性格：${p.personality}`);
                    if (p.appearance) parts.push(`外观：${p.appearance}`);
                    if (p.communication_style) parts.push(`沟通风格：${p.communication_style}`);
                    if (p.lifestyle) parts.push(`生活习惯：${p.lifestyle}`);
                    if (p.background) parts.push(`成长经历：${p.background}`);
                    if (p.bio) parts.push(`描述：${p.bio}`);
                    if (parts.length > 0) profileStr = `\n  [${name}的人设] ${parts.join('｜')}`;
                } else if (p.bio) {
                    profileStr = `\n  [${name}的人设] ${p.bio}`;
                }
                if (p.wechatName || p.wechatId) {
                    const wParts = [];
                    if (p.wechatName) wParts.push(`微信昵称：${p.wechatName}`);
                    if (p.wechatId) wParts.push(`微信号：${p.wechatId}`);
                    wechatInfoStr = `\n  [微信信息] ${wParts.join('｜')}`;
                }
            } else if (r.targetType === 'linked' && r.targetId) {
                try {
                    const persona = await AppDB.personas.get(r.targetId);
                    if (persona) {
                        if (persona.name) name = persona.name;
                        if (persona.mode === 'detailed') {
                            const parts = [];
                            if (persona.gender) parts.push(`性别：${persona.gender}`);
                            if (persona.age) parts.push(`年龄：${persona.age}`);
                            if (persona.birthday) parts.push(`生日：${persona.birthday}`);
                            if (persona.identity) parts.push(`身份：${persona.identity}`);
                            if (persona.personality) parts.push(`性格：${persona.personality}`);
                            if (persona.appearance) parts.push(`外观：${persona.appearance}`);
                            if (persona.communication_style) parts.push(`沟通风格：${persona.communication_style}`);
                            if (persona.lifestyle) parts.push(`生活习惯：${persona.lifestyle}`);
                            if (persona.background) parts.push(`成长经历：${persona.background}`);
                            if (persona.relationship) parts.push(`关系背景：${persona.relationship}`);
                            if (persona.nsfw_info) parts.push(`NSFW：${persona.nsfw_info}`);
                            if (parts.length > 0) profileStr = `\n  [${name}的人设] ${parts.join('｜')}`;
                        } else {
                            const simpleParts = [];
                            if (persona.bio) simpleParts.push(persona.bio);
                            if (simpleParts.length > 0) profileStr = `\n  [${name}的人设] ${simpleParts.join('｜')}`;
                        }
                        const wParts = [];
                        if (persona.wechatName) wParts.push(`微信昵称：${persona.wechatName}`);
                        if (persona.wechatId) wParts.push(`微信号：${persona.wechatId}`);
                        if (persona.signature) wParts.push(`个性签名：${persona.signature}`);
                        if (wParts.length > 0) wechatInfoStr = `\n  [微信信息] ${wParts.join('｜')}`;
                    }
                } catch (e) {
                    // 读取失败静默处理
                }
            }

            lines.push(`- ${name}（${rel}，${intimacyStr}）${wechatTag}${desc}${eventsStr}${profileStr}${wechatInfoStr}`);
        }

        return lines.join('\n');
    }
};

// ===== 15. NativeApp 垫片（悬浮窗专用，对接 FloatingPetService.AndroidBridge.nativeFetchAsync）=====
// 悬浮窗不加载 android-bridge.js；此处提供最小 NativeApp（仅 isNative/fetchAsync/_onFetchComplete），
// 行为逐字对齐 android-bridge.js，仅把 native 对象由 window.AndroidNative 换为 window.AndroidBridge。
window.NativeApp = window.NativeApp || {
    get isNative() {
        return !!(window.AndroidBridge && typeof window.AndroidBridge.nativeFetchAsync === 'function');
    },
    fetchAsync(url, options) {
        return new Promise((resolve, reject) => {
            const bridge = window.AndroidBridge;
            if (!bridge || typeof bridge.nativeFetchAsync !== 'function') {
                reject(new Error('NativeApp not available'));
                return;
            }
            const requestId = 'req_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
            const method = options?.method || 'GET';
            const headersJson = options?.headers ? JSON.stringify(options.headers) : '{}';
            const body = options?.body || '';
            if (!window._nativeFetchCallbacks) window._nativeFetchCallbacks = {};
            window._nativeFetchCallbacks[requestId] = { resolve, reject };
            setTimeout(() => {
                if (window._nativeFetchCallbacks[requestId]) {
                    window._nativeFetchCallbacks[requestId].reject(new Error('Native fetch timeout'));
                    delete window._nativeFetchCallbacks[requestId];
                }
            }, 130000);
            bridge.nativeFetchAsync(requestId, url, method, headersJson, body);
        });
    },
    _onFetchComplete(requestId, base64Data, isError) {
        const cb = window._nativeFetchCallbacks?.[requestId];
        if (cb) {
            try {
                const bin = atob(base64Data);
                const bytes = new Uint8Array(bin.length);
                for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
                const decoded = new TextDecoder().decode(bytes);
                if (isError) cb.reject(new Error(decoded));
                else cb.resolve(JSON.parse(decoded));
            } catch (e) {
                cb.reject(new Error('Bridge decode error: ' + e.message));
            }
            delete window._nativeFetchCallbacks[requestId];
        }
    }
};

// ===== 16. API 适配层 + callApiViaBridge（逐字复制 script.js，供 callSecondaryAIAPI 使用）=====
window.detectApiProvider = window.detectApiProvider || function(url) {
    if (!url) return 'openai-compatible';
    if (url.includes('api.anthropic.com')) return 'anthropic';
    if (url.includes('generativelanguage.googleapis.com')) return 'gemini';
    return 'openai-compatible';
};
window.buildApiEndpoint = window.buildApiEndpoint || function(baseUrl, provider) {
    let url = baseUrl.replace(/\/+$/, '');
    switch (provider) {
        case 'anthropic':
            url = url.replace(/\/v\d+(\/.*)?$/, '');
            return url + '/v1/messages';
        case 'gemini':
            url = url.replace(/\/v1beta(\/.*)?$/, '');
            return url + '/v1beta/openai/chat/completions';
        default:
            if (!url.endsWith('/chat/completions')) {
                if (!/\/v\d+/.test(url)) url += '/v1';
                url += '/chat/completions';
            }
            return url;
    }
};
window.buildApiHeaders = window.buildApiHeaders || function(apiKey, provider) {
    if (provider === 'anthropic') {
        return {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
            'anthropic-dangerous-direct-browser-access': 'true'
        };
    }
    return {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
    };
};
window.buildApiBody = window.buildApiBody || function(messages, model, temperature, stream, provider, maxTokens) {
    if (provider === 'anthropic') {
        let systemContent = '';
        const filtered = [];
        for (const msg of messages) {
            if (msg.role === 'system') {
                const text = typeof msg.content === 'string'
                    ? msg.content
                    : (Array.isArray(msg.content)
                        ? msg.content.filter(c => c.type === 'text').map(c => c.text).join('\n')
                        : String(msg.content));
                systemContent += (systemContent ? '\n\n' : '') + text;
            } else {
                let content = msg.content;
                if (Array.isArray(content)) {
                    content = content.map(block => {
                        if (block.type === 'image_url' && block.image_url?.url) {
                            const m = block.image_url.url.match(/^data:(image\/[^;]+);base64,(.+)$/);
                            if (m) return { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } };
                            return { type: 'image', source: { type: 'url', url: block.image_url.url } };
                        }
                        return block;
                    });
                }
                filtered.push({ role: msg.role, content });
            }
        }
        const consolidated = [];
        for (const msg of filtered) {
            if (consolidated.length > 0 && consolidated[consolidated.length - 1].role === msg.role) {
                const prev = consolidated[consolidated.length - 1];
                const toBlocks = (c) => typeof c === 'string'
                    ? [{ type: 'text', text: c }]
                    : (Array.isArray(c) ? c : [{ type: 'text', text: String(c) }]);
                prev.content = [...toBlocks(prev.content), ...toBlocks(msg.content)];
            } else {
                consolidated.push({ role: msg.role, content: msg.content });
            }
        }
        const claudeMaxTokens = maxTokens ? Math.min(maxTokens, 16384) : 8192;
        const bodyA = { model, messages: consolidated, max_tokens: claudeMaxTokens, temperature };
        if (systemContent) bodyA.system = systemContent;
        if (stream) bodyA.stream = true;
        return bodyA;
    }
    const body = { model, messages, stream: !!stream, temperature };
    if (maxTokens) body.max_tokens = maxTokens;
    return body;
};
window.parseApiResponse = window.parseApiResponse || function(data, provider) {
    if (provider === 'anthropic') {
        return data.content?.[0]?.text || '抱歉，我没有收到有效的回复';
    }
    return data.choices?.[0]?.message?.content || '抱歉，我没有收到有效的回复';
};
window.parseStreamChunk = window.parseStreamChunk || function(line, provider) {
    const data = line.replace(/^data:\s*/, '').trim();
    if (!data || data === '[DONE]') return null;
    try {
        const json = JSON.parse(data);
        if (provider === 'anthropic') {
            return (json.type === 'content_block_delta') ? (json.delta?.text || null) : null;
        }
        return json.choices?.[0]?.delta?.content || null;
    } catch { return null; }
};
window.callApiViaBridge = window.callApiViaBridge || async function(url, options) {
    options = options || {};
    if (typeof NativeApp !== 'undefined' && NativeApp.isNative && typeof NativeApp.fetchAsync === 'function') {
        const nativeResult = await NativeApp.fetchAsync(url, {
            method: options.method || 'GET',
            headers: options.headers || {},
            body: options.body || ''
        });
        return {
            ok: nativeResult.status >= 200 && nativeResult.status < 300,
            status: nativeResult.status,
            statusText: '',
            text: async () => nativeResult.body || '',
            json: async () => JSON.parse(nativeResult.body || '')
        };
    }
    return fetch(url, options);
};
