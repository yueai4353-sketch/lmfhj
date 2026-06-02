// ===== 感知刺激值引擎 (Layer 2) =====
// 纯本地数学计算，零 API 消耗
// 依赖：database.js (AppDB), schedule.js (ScheduleManager), wechat.js (ChatManager)
// 消费 Step 1 日程数据中的：stimulusModifiers, thresholdOffset, transitionPulse,
//   physicalEnergy, phoneAvailability, memoryTrigger, personalitySnapshot

const StimulusEngine = {

    // ===== 常量配置 =====
    TICK_INTERVAL_MS: 300000,       // 5 分钟
    DECAY_FACTOR: 0.92,             // 每 tick 衰减系数
    POST_TRIGGER_DECAY: 0.3,        // 触发后保留 30%
    HESITATION_RATIO: 0.85,         // 犹豫线 = 阈值的 85%
    MIN_THRESHOLD: 30,              // 阈值下限
    COOLDOWN_MS: 600000,            // 触发冷却 10 分钟
    MAX_DAILY_TRIGGERS: 20,         // 每日触发上限
    MAX_FRICTION_DELAY_MS: 300000,  // 摩擦力延迟上限 5 分钟
    MIN_FRICTION_DELAY_MS: 30000,   // 摩擦力延迟下限 30 秒

    // 5 个刺激源的基础增长率（每 tick）
    BASE_RATES: {
        loneliness: 3,       // 无人说话时自然增长
        boredom: 2,          // 无事可做时增长
        missing: 0,          // 不自动增长，靠日程 modifier / memoryTrigger
        expressionUrge: 1,   // 表达欲缓慢积攒
        anxiety: 0           // 不自动增长，靠日程 modifier
    },

    // 5 个源的名称列表
    SOURCE_KEYS: ['loneliness', 'boredom', 'missing', 'expressionUrge', 'anxiety'],
    // T4.5 dominantSource → 中文标签（用于 coreReason 文案）
    SOURCE_LABELS: { loneliness: '孤独', boredom: '无聊', missing: '想念', expressionUrge: '表达欲', anxiety: '焦虑' },

    // T4.9 反刍/挂念维度配置
    RUMINATION_DECAY: 0.998,                            // per-tick 保留率（半衰期~1天，符合"衰减极慢"）
    RUMINATION_TRIGGER_THRESHOLD: 60,                   // 注入 prompt 阈值
    RUMINATION_MAX: 100,                                // 上限
    RUMINATION_VENT_RATIO: 0.5,                         // 注入后释放压力倍数
    RUMINATION_SOURCE_COOLDOWN_MS: 24 * 60 * 60 * 1000, // per-source 24h 冷却
    RUMINATION_SILENCE_HOURS: 12,                       // 用户多久不回视为长期
    RUMINATION_RITUAL_DAYS: 7,                          // 仪式日期前 N 天视为临近

    // ===== 运行时状态 =====
    _tickTimers: {},     // { contactId: intervalId }
    _stateCache: {},     // { contactId: state }  内存缓存
    _lastSlotKey: {},    // { contactId: 'HH:MM' }  追踪时段切换
    _typingContacts: {}, // ★ { contactId: true } 正在输入追踪（纯内存）
    _triggerContexts: {}, // T4.4 { contactId: {scene, memory, emotion, createdAt} } 触景生情上下文（纯内存，不持久化）
    _lastBreachContext: {}, // T4.5 { String(contactId): {dominantSource, stimulusTotal, threshold, emotionCarryover, timestamp} } per-contact 强隔离
    _ruminationContexts: {}, // T4.9 { String(contactId): {source, sourceType, sourceId, value, createdAt} } 反刍/挂念上下文（per-contact 强隔离，纯内存）

    // ===== 生命周期 =====

    async init() {
        try {
            const contacts = await AppDB.contacts.toArray();
            for (const c of contacts) {
                if (!c.persona) continue;
                // 只在日程模式开启时启动
                const mode = await ScheduleManager.loadScheduleMode(c.id);
                if (mode === 'off') continue;
                // 感知引擎开关（默认开）：关闭时仅注入上下文，不自动触发聊天
                const engineEnabled = await ScheduleManager.loadEngineEnabled(c.id);
                if (!engineEnabled) continue;
                await this.startTick(c.id);
            }
            console.log('[刺激引擎] 初始化完成');
        } catch (e) {
            console.error('[刺激引擎] 初始化失败:', e);
        }
    },

    async startTick(contactId) {
        this.stopTick(contactId);

        // ★ 接管：停止该联系人的原始主动消息/自动消息定时器
        if (typeof ChatManager !== 'undefined') {
            if (ChatManager.stopProactiveMessage) ChatManager.stopProactiveMessage(contactId);
            if (ChatManager.stopAutoMessageTimer) ChatManager.stopAutoMessageTimer(contactId);
        }

        // 加载或创建初始状态
        const state = await this.loadState(contactId);
        this._stateCache[contactId] = state;

        // 初始化时段追踪
        const record = await this._getScheduleRecord(contactId);
        if (record) {
            const slot = ScheduleManager.getCurrentSlot(record);
            if (slot) {
                this._lastSlotKey[contactId] = slot.time;
            }
        }

        // 启动定时器
        const timerId = setInterval(() => {
            this.tick(contactId).catch(e => {
                console.error(`[刺激引擎] tick 异常 ${contactId}:`, e);
            });
        }, this.TICK_INTERVAL_MS);

        this._tickTimers[contactId] = timerId;
        console.log(`[刺激引擎] 启动 tick: ${contactId}`);
    },

    stopTick(contactId) {
        if (this._tickTimers[contactId]) {
            clearInterval(this._tickTimers[contactId]);
            delete this._tickTimers[contactId];
            console.log(`[刺激引擎] 停止 tick: ${contactId}`);
        }
    },

    stopAll() {
        for (const cid of Object.keys(this._tickTimers)) {
            this.stopTick(cid);
        }
        this._stateCache = {};
        this._lastSlotKey = {};
    },

    // ★ 查询某联系人是否已被引擎接管
    isTracking(contactId) {
        return !!this._tickTimers[contactId];
    },

    // ===== 核心 tick 循环 =====

    async tick(contactId) {
        const record = await this._getScheduleRecord(contactId);
        if (!record) return;

        // 睡眠检测 — 睡眠中暂停所有累积，但检查梦境触发
        if (this._isSleeping(record)) {
            await this._checkDreamTrigger(contactId, record);
            return;
        }

        let slot = ScheduleManager.getCurrentSlot(record);
        // ★ 早起无slot（当前时间早于第一个时段）→ 使用第一个时段作为预热
        if (!slot && record.schedule?.length > 0) {
            slot = record.schedule[0];
        }
        if (!slot) return;

        const ps = record.personalitySnapshot || this._defaultSnapshot();
        let state = this._stateCache[contactId] || await this.loadState(contactId);

        // 每日重置检查
        state = this._checkDailyReset(state);

        // 检测时段切换 → 脉冲注入
        const slotChanged = this._detectSlotTransition(contactId, slot);
        if (slotChanged) {
            this._distributeTransitionPulse(state, slot);
            this._applyEmotionCarryover(state, slot);
            // T4.4: 触景生情（异步检索记忆 + 写入 triggerContext）
            await this._handleMemoryTrigger(contactId, state, slot);
        }

        // ★ free-up boost：phoneAvailability 突增 → 释放积压刺激
        const currentPhoneAvail = slot.phoneAvailability ?? 0.5;
        const phoneAvailDelta = currentPhoneAvail - (state.lastPhoneAvail || 0);
        if (phoneAvailDelta >= 0.3 && currentPhoneAvail >= 0.6) {
            const freeBoost = phoneAvailDelta * 20;
            state.sources.expressionUrge += freeBoost * 0.5;
            state.sources.loneliness += freeBoost * 0.3;
            state.sources.boredom += freeBoost * 0.2;
            console.log(`[刺激引擎] free-up boost: ${contactId} Δavail=${phoneAvailDelta.toFixed(2)} → +${freeBoost.toFixed(1)}`);
        }
        state.lastPhoneAvail = currentPhoneAvail;

        // 核心：5 个刺激源累积计算
        this._accumulateSources(state, slot, ps);

        // 总值计算
        const total = this._calculateTotal(state.sources);
        const threshold = this._getEffectiveThreshold(ps, slot);
        state.dominantSource = this._findDominantSource(state.sources);

        // 犹豫检测
        state.hesitating = total >= threshold * this.HESITATION_RATIO && total < threshold;

        // 阈值突破检测
        if (total >= threshold && this._canTrigger(state)) {
            await this._onThresholdBreach(contactId, state, slot, total, threshold);
        }

        // T4.9: 反刍维度处理（衰减+4源累积+context 写入；置于 _onThresholdBreach 后、saveState 前）
        await this._processRumination(state, contactId);

        // 更新时间戳并持久化
        state.lastTickTime = Date.now();
        this._stateCache[contactId] = state;
        await this.saveState(contactId, state);
    },

    // ===== 累积计算 =====

    _accumulateSources(state, slot, ps) {
        // 体力调节因子：体力低时所有源增长打折
        const growthMult = 0.3 + (slot.physicalEnergy ?? 0.5) * 0.7;
        const phoneAvail = slot.phoneAvailability ?? 0.5;

        // ★ 未回复时衰减抑制：有未回复消息 + 手机可用 → 衰减大幅减慢
        let decaySuppress = 1.0;  // 1.0 = 正常衰减
        if (state.hasUnreplied && phoneAvail >= 0.4) {
            // phoneAvail 越高、抑制越强 (衰减越接近 1 即"不衰减")
            decaySuppress = 0.3 + phoneAvail * 0.5;  // 0.5~0.8 → 衰减变为 0.96~0.99
        }

        for (const key of this.SOURCE_KEYS) {
            const baseRate = this.BASE_RATES[key];
            const personalityMult = this._getPersonalityMultiplier(key, ps);
            const slotMod = slot.stimulusModifiers?.[key] ?? 0;

            // 冲动性调节衰减基线
            const impulsiveDecay = this.DECAY_FACTOR + (ps.impulsiveness ?? 0.5) * 0.05;
            let decay = Math.min(0.98, impulsiveDecay);

            // ★ 应用衰减抑制
            if (decaySuppress < 1.0) {
                // decay 向 1.0 靠拢（衰减变慢）
                decay = decay + (1.0 - decay) * decaySuppress;
                decay = Math.min(0.995, decay);
            }

            state.sources[key] = state.sources[key] * decay
                + baseRate * personalityMult * growthMult
                + slotMod;

            // 钳位到 0
            if (state.sources[key] < 0) state.sources[key] = 0;
        }

        // ★ 时间焦虑：未回复时间越久，anxiety 额外增长
        if (state.hasUnreplied && state.unrepliedSince) {
            const unrepliedMin = (Date.now() - state.unrepliedSince) / 60000;
            if (unrepliedMin > 5) {
                // 5 分钟后开始焦虑，随时间对数增长，phoneAvail 越高越焦虑
                const anxietyGrowth = Math.log2(unrepliedMin / 5) * phoneAvail * 2;
                state.sources.anxiety += Math.min(anxietyGrowth, 8);  // 单 tick 上限 8
            }
        }
    },

    _getPersonalityMultiplier(source, ps) {
        switch (source) {
            case 'loneliness':
                return ps.lonelinessSensitivity ?? 0.5;
            case 'boredom':
                return ps.phoneAddiction ?? 0.5;
            case 'missing':
                return ps.lonelinessSensitivity ?? 0.5;
            case 'expressionUrge':
                return ps.expressionTendency ?? 0.5;
            case 'anxiety':
                return 1 - (ps.anxietyResistance ?? 0.5);
            default:
                return 0.5;
        }
    },

    // ===== 阈值计算 =====

    _getEffectiveThreshold(ps, slot) {
        const base = ps.thresholdBase ?? 100;
        const offset = slot.thresholdOffset ?? 0;
        return Math.max(this.MIN_THRESHOLD, base + offset);
    },

    _calculateTotal(sources) {
        let sum = 0;
        for (const key of this.SOURCE_KEYS) {
            sum += sources[key] || 0;
        }
        return sum;
    },

    _findDominantSource(sources) {
        let maxKey = 'loneliness';
        let maxVal = 0;
        for (const key of this.SOURCE_KEYS) {
            if ((sources[key] || 0) > maxVal) {
                maxVal = sources[key] || 0;
                maxKey = key;
            }
        }
        return maxKey;
    },

    // ===== 时段切换处理 =====

    _detectSlotTransition(contactId, slot) {
        const prevKey = this._lastSlotKey[contactId];
        const currentKey = slot.time;
        this._lastSlotKey[contactId] = currentKey;
        return prevKey !== undefined && prevKey !== currentKey;
    },

    _distributeTransitionPulse(state, slot) {
        // transitionPulse: 进入新时段的情绪脉冲 (0~100)
        const pulse = slot.transitionPulse ?? 0;
        if (pulse > 0) {
            // 脉冲按比例分配给最高的两个 modifier 对应源
            const mods = slot.stimulusModifiers || {};
            const sortedKeys = this.SOURCE_KEYS
                .slice()
                .sort((a, b) => (mods[b] || 0) - (mods[a] || 0));

            // 60% 给最高源，40% 给第二高
            state.sources[sortedKeys[0]] += pulse * 0.6;
            state.sources[sortedKeys[1]] += pulse * 0.4;
        }
        // T4.4: memoryTrigger 已剥离至 _handleMemoryTrigger（异步检索 + 触景生情上下文）
    },

    _applyEmotionCarryover(state, newSlot) {
        // 简化版情绪残留：用上一时段的残留值影响 anxiety/loneliness
        // emotionCarryover > 0 → 上一时段是积极的 → anxiety 衰减加速
        // emotionCarryover < 0 → 上一时段是消极的 → anxiety 增加
        const carry = state.emotionCarryover || 0;
        if (carry < 0) {
            state.sources.anxiety += Math.abs(carry) * 5;
        } else if (carry > 0) {
            state.sources.anxiety = Math.max(0, state.sources.anxiety - carry * 3);
            state.sources.loneliness = Math.max(0, state.sources.loneliness - carry * 2);
        }

        // 更新残留值：根据新时段的 mood 赋值
        // 简单映射：null/平淡 → 0，含正面关键词 → +0.5，含负面 → -0.5
        const mood = newSlot.mood || '';
        if (/开心|愉快|高兴|兴奋|满足|幸福|快乐|放松/.test(mood)) {
            state.emotionCarryover = 0.5;
        } else if (/烦|焦虑|沮丧|难过|疲|压力|紧张|生气|无聊|崩/.test(mood)) {
            state.emotionCarryover = -0.5;
        } else {
            // 残留值向 0 衰减
            state.emotionCarryover = (state.emotionCarryover || 0) * 0.5;
        }
    },

    // T4.4 触景生情：异步检索关联记忆 + 写入 _triggerContexts（slot 切换时调用）
    async _handleMemoryTrigger(contactId, state, slot) {
        const scene = (slot && typeof slot.memoryTrigger === 'string')
            ? slot.memoryTrigger.trim()
            : '';
        if (!scene) return;

        // 刺激暴击：想念 +50~80, 表达欲 +30~50
        state.sources.missing += 50 + Math.random() * 30;
        state.sources.expressionUrge += 30 + Math.random() * 20;

        // 异步检索关联情节记忆（失败降级为仅写场景）
        let memorySummary = '';
        let emotionTag = '';
        try {
            if (typeof window !== 'undefined' && typeof window.searchEpisodicByScene === 'function') {
                const mem = await window.searchEpisodicByScene(contactId, scene);
                if (mem) {
                    memorySummary = mem.summary || mem.content || '';
                    if (mem.emotionalSnapshot && typeof mem.emotionalSnapshot === 'object') {
                        const dominant = Object.entries(mem.emotionalSnapshot)
                            .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
                        if (dominant) emotionTag = `${dominant[0]}: ${dominant[1].toFixed(2)}`;
                    }
                }
            }
        } catch (e) {
        }

        // 写入触景生情上下文（纯内存，T4.4 由 buildProactiveSystemPrompt 消费后立即清除）
        this._triggerContexts[contactId] = {
            scene,
            memory: memorySummary,
            emotion: emotionTag,
            createdAt: Date.now()
        };

    },

    // T4.4 取出触景生情上下文（buildProactiveSystemPrompt 调用）
    getTriggerContext(contactId) {
        return this._triggerContexts[contactId] || null;
    },

    // T4.4 清除触景生情上下文（防止重复使用）
    clearTriggerContext(contactId) {
        delete this._triggerContexts[contactId];
    },

    // T5.6 取出最近一次阈值突破上下文（buildMemoryInjection 调用）
    getLastBreachContext(contactId) {
        return this._lastBreachContext[String(contactId)] || null;
    },

    // T4.9 反刍/挂念维度处理（每 tick 调用：衰减 + 4 源累积 + 阈值判断 + context 写入）
    async _processRumination(state, contactId) {
        // 防御 1：rumination 字段不存在 → 初始化（迁移老 state）
        if (!state.rumination) {
            state.rumination = { value: 0, source: '', sourceType: null, sourceId: null,
                                 sourceLastHit: { silence: 0, conflict: 0, ritual: 0, expectation: 0 } };
        }
        // 防御 2：sourceLastHit 子字段缺失补全
        if (!state.rumination.sourceLastHit) {
            state.rumination.sourceLastHit = { silence: 0, conflict: 0, ritual: 0, expectation: 0 };
        }
        const r = state.rumination;
        // 防御 3：NaN 防御（防止异常迁移导致死锁）
        if (typeof r.value !== 'number' || isNaN(r.value)) r.value = 0;

        const now = Date.now();
        const cooldown = this.RUMINATION_SOURCE_COOLDOWN_MS;
        const cidStr = String(contactId);

        // ① 衰减
        r.value *= this.RUMINATION_DECAY;
        if (r.value < 0.1) {
            r.value = 0;
            r.source = '';
            r.sourceType = null;
            r.sourceId = null;
            delete this._ruminationContexts[cidStr];  // value 真正归零 → 清 ghost entry
        }

        // ② 4 源累积（每源 24h 限流 — sourceLastHit 预先更新避免 cooldown 失效）
        const hits = [];
        if (now - r.sourceLastHit.silence >= cooldown) {
            r.sourceLastHit.silence = now;
            const silence = await this._t49DetectUserSilence(contactId);
            if (silence) hits.push({ type: 'silence', increment: 20, source: '对方好久没回消息了', sourceId: null });
        }
        if (now - r.sourceLastHit.conflict >= cooldown) {
            r.sourceLastHit.conflict = now;
            const conflict = await this._t49DetectUnresolvedConflict(contactId);
            if (conflict) {
                const summary = String(conflict.summary || '').slice(0, 50);
                hits.push({ type: 'conflict', increment: 40,
                    source: summary ? `上次的事还没说开：${summary}` : '上次的事还没说开',
                    sourceId: conflict.id });
            }
        }
        if (now - r.sourceLastHit.ritual >= cooldown) {
            r.sourceLastHit.ritual = now;
            const ritual = await this._t49DetectApproachingRitual(contactId);
            if (ritual) {
                hits.push({ type: 'ritual', increment: 25,
                    source: `${ritual.daysUntil}天后就是${ritual.label}`,
                    sourceId: ritual.id });
            }
        }
        // 源 4：expectation（T6.2 激活：过期 plan + status=pending → 反刍）
        if (now - r.sourceLastHit.expectation >= cooldown) {
            r.sourceLastHit.expectation = now;
            const expectation = await this._t49DetectExpectation(contactId);
            if (expectation) {
                hits.push({ type: 'expectation', increment: 30,
                    source: `当时说好的事还没兑现：${expectation.key}`,
                    sourceId: expectation.id });
            }
        }

        // ③ 应用累加 + 最强源归属（max increment winner）
        if (hits.length > 0) {
            const total = hits.reduce((s, h) => s + h.increment, 0);
            r.value = Math.min(this.RUMINATION_MAX, r.value + total);
            const winner = hits.reduce((a, b) => a.increment >= b.increment ? a : b);
            r.source = winner.source;
            r.sourceType = winner.type;
            r.sourceId = winner.sourceId;
        }

        // ④ 阈值跨过 → 写入 context（write-only，与 T4.4 同模式；caller 消费时清除）
        if (r.value >= this.RUMINATION_TRIGGER_THRESHOLD && r.source) {
            this._ruminationContexts[cidStr] = {
                source: r.source, sourceType: r.sourceType, sourceId: r.sourceId,
                value: r.value, createdAt: now
            };
        }
    },

    // T4.9 启发式 1：检测用户长期不回（直查 ChatDB.messages，绕过 state.hasUnreplied 语义错位）
    async _t49DetectUserSilence(contactId) {
        try {
            if (typeof ChatDB === 'undefined') return null;
            const cidStr = String(contactId);
            const cidNum = Number(contactId);
            const queries = [ChatDB.messages.where('contactId').equals(cidStr).toArray()];
            if (!isNaN(cidNum) && cidStr !== String(cidNum)) {
                queries.push(ChatDB.messages.where('contactId').equals(cidNum).toArray());
            }
            const all = (await Promise.all(queries)).flat();
            if (!all.length) return null;
            // 单次扫描分别找最新 'received'（AI 真实聊天）+ 最新 'sent'（用户消息）
            // 'proactive'/'date'/'narrator' 等其他类型不参与（spec 要求 AI 真实期待回复的消息）
            let latestReceived = null;
            let latestSent = null;
            for (const m of all) {
                if (!m.fullTimestamp) continue;
                if (m.type === 'received' && (!latestReceived || m.fullTimestamp > latestReceived.fullTimestamp)) latestReceived = m;
                if (m.type === 'sent'     && (!latestSent     || m.fullTimestamp > latestSent.fullTimestamp))     latestSent     = m;
            }
            if (!latestReceived) return null;
            // 用户在 AI 之后已发消息 → 无 silence
            if (latestSent && latestSent.fullTimestamp > latestReceived.fullTimestamp) return null;
            const hours = (Date.now() - latestReceived.fullTimestamp) / 3600000;
            if (hours >= this.RUMINATION_SILENCE_HOURS) {
                return { aiLastSentAt: latestReceived.fullTimestamp };
            }
            return null;
        } catch (e) {
            return null;
        }
    },

    // T4.9 启发式 2：检测未和好冲突（扫 episodic memories 的 emotionalTone 20 词 + relImpact）
    async _t49DetectUnresolvedConflict(contactId) {
        try {
            const cidStr = String(contactId);
            const cidNum = Number(contactId);
            const keys = !isNaN(cidNum) ? [cidStr, cidNum] : [cidStr];
            const all = await AppDB.memories.where('contactId').anyOf(keys).toArray();
            if (!all.length) return null;
            const NEG = ['紧张', '愤怒', '沉重', '不安', '委屈', '伤心'];
            const POS = ['释怀', '释然', '安心', '温馨', '感动', '甜蜜', '欢乐'];
            const conflicts = all.filter(m =>
                NEG.includes(m.emotionalTone || '') || (m.relationshipImpact ?? 0) < -0.5
            ).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
            if (!conflicts.length) return null;
            const latest = conflicts[0];
            // 检查冲突后是否有正面记忆（和好）
            const resolutions = all.filter(m =>
                (m.timestamp || 0) > (latest.timestamp || 0) &&
                (POS.includes(m.emotionalTone || '') || (m.relationshipImpact ?? 0) > 0.3)
            );
            return resolutions.length === 0 ? latest : null;
        } catch (e) {
            return null;
        }
    },

    // T4.9 启发式 3：检测临近仪式（扫 ritual semantic_memories，取 daysUntil 最小者）
    // T6.3 升级：优先用结构化字段（datePattern/dateMonth/dateDay/dateWeekday）
    //   - annual: dateMonth + dateDay
    //   - monthly: dateDay（target 取本月或下月）
    //   - weekly: 跳过（D36：每周重复无"临近"语义，避免每周触发）
    //   - 旧数据 fallback: 正则解析 r.value 文本
    async _t49DetectApproachingRitual(contactId) {
        try {
            const cidStr = String(contactId);
            const cidNum = Number(contactId);
            const keys = !isNaN(cidNum) ? [cidStr, cidNum] : [cidStr];
            const all = await AppDB.semantic_memories.where('contactId').anyOf(keys).toArray();
            const rituals = all.filter(m => m.category === 'ritual');
            if (!rituals.length) return null;
            const now = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
            const dateRe = /(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?/;
            let closest = null;
            for (const r of rituals) {
                let target = null;
                // T6.3 升级：优先结构化字段
                if (r.datePattern === 'annual' && typeof r.dateMonth === 'number' && typeof r.dateDay === 'number') {
                    if (r.dateMonth < 1 || r.dateMonth > 12 || r.dateDay < 1 || r.dateDay > 31) continue;
                    target = new Date(now.getFullYear(), r.dateMonth - 1, r.dateDay);
                    if (target < now) target = new Date(now.getFullYear() + 1, r.dateMonth - 1, r.dateDay);
                } else if (r.datePattern === 'monthly' && typeof r.dateDay === 'number') {
                    if (r.dateDay < 1 || r.dateDay > 31) continue;
                    target = new Date(now.getFullYear(), now.getMonth(), r.dateDay);
                    if (target < now) target = new Date(now.getFullYear(), now.getMonth() + 1, r.dateDay);
                } else if (r.datePattern === 'weekly') {
                    continue;  // D36：weekly 不参与临近 rumination（每周重复无"临近"语义）
                } else {
                    // Fallback：旧数据用正则解析 value 文本
                    const text = String(r.value || r.content || '');
                    const m = text.match(dateRe);
                    if (!m) continue;
                    const month = parseInt(m[1]);
                    const day = parseInt(m[2]);
                    if (!(month >= 1 && month <= 12 && day >= 1 && day <= 31)) continue;
                    target = new Date(now.getFullYear(), month - 1, day);
                    if (target < now) target = new Date(now.getFullYear() + 1, month - 1, day);
                }
                if (!target || isNaN(target.getTime())) continue;
                const daysUntil = Math.ceil((target - now) / 86400000);
                if (daysUntil >= 0 && daysUntil <= this.RUMINATION_RITUAL_DAYS) {
                    if (!closest || daysUntil < closest.daysUntil) {
                        closest = { id: r.id, label: r.key || '那个日子', daysUntil };
                    }
                }
            }
            return closest;
        } catch (e) {
            return null;
        }
    },

    // T4.9 启发式 4（T6.2 激活）：检测过期 plan（category=plan + status=pending + deadline 已过）
    // 返回最早过期的 1 条 { id, key, target } 或 null
    async _t49DetectExpectation(contactId) {
        try {
            const cidStr = String(contactId);
            const cidNum = Number(contactId);
            const keys = !isNaN(cidNum) ? [cidStr, cidNum] : [cidStr];
            const all = await AppDB.semantic_memories.where('contactId').anyOf(keys).toArray();
            const plans = all.filter(m =>
                m.category === 'plan'
                && m.status === 'pending'
                && typeof m.deadline === 'string'
                && m.deadline);
            if (!plans.length) return null;
            const now = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
            let earliestExpired = null;
            for (const p of plans) {
                const target = this._t49ParseISODeadline(p.deadline);
                if (!target) continue;
                if (target < now) {
                    if (!earliestExpired || target < earliestExpired.target) {
                        earliestExpired = { id: p.id, key: p.key || '那件事', target };
                    }
                }
            }
            return earliestExpired;
        } catch (e) {
            return null;
        }
    },

    // T4.9 辅助：ISO 格式 deadline 解析
    //   YYYY        → 该年 12 月 31 日（年末）
    //   YYYY-MM     → 该月最后一天（月末）
    //   YYYY-MM-DD  → 该日
    _t49ParseISODeadline(deadline) {
        if (typeof deadline !== 'string') return null;
        const match = deadline.match(/^(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?$/);
        if (!match) return null;
        const year = parseInt(match[1]);
        const month = match[2] ? parseInt(match[2]) - 1 : 11;
        const day = match[3] ? parseInt(match[3])
                              : new Date(year, month + 1, 0).getDate();
        if (month < 0 || month > 11 || day < 1 || day > 31) return null;
        const d = new Date(year, month, day);
        return isNaN(d.getTime()) ? null : d;
    },

    // T4.9 取出反刍上下文（buildProactiveSystemPrompt 调用，纯读不 mutate）
    getRuminationContext(contactId) {
        return this._ruminationContexts[String(contactId)] || null;
    },

    // T4.9 清除反刍上下文（caller 消费后调用）；had 守卫保证不误 vent
    clearRuminationContext(contactId) {
        const cidStr = String(contactId);
        const had = !!this._ruminationContexts[cidStr];
        delete this._ruminationContexts[cidStr];
        if (had) {
            const state = this._stateCache[cidStr];
            if (state?.rumination?.value) {
                state.rumination.value *= this.RUMINATION_VENT_RATIO;
            }
        }
    },

    // ===== 阈值突破处理 =====

    async _onThresholdBreach(contactId, state, slot, stimulusTotal, threshold) {
        // T4.5: 保存突破上下文（per-contact，String(contactId) 与 saveState 归一一致）
        // 必须在 _applyPostTriggerDecay 前写入，确保 dominantSource / total 是衰减前的真值
        this._lastBreachContext[String(contactId)] = {
            dominantSource: state.dominantSource,
            stimulusTotal: stimulusTotal,
            threshold: threshold,
            emotionCarryover: state.emotionCarryover || 0,
            timestamp: Date.now()
        };

        // 自行检测睡眠状态（不依赖外部传参）
        const record = await this._getScheduleRecord(contactId);
        const isSleep = record && this._isSleeping(record);

        console.log(`[刺激引擎] 阈值突破! ${contactId}, 主导: ${state.dominantSource}, 总值: ${this._calculateTotal(state.sources).toFixed(1)}${isSleep ? ' (睡眠吵醒)' : ''}`);

        // 更新触发记录
        state.lastTriggeredAt = Date.now();
        state.dailyTriggerCount++;
        state.hesitating = false;

        // 触发后衰减
        this._applyPostTriggerDecay(state);

        // 持久化
        this._stateCache[contactId] = state;
        await this.saveState(contactId, state);

        // 摩擦力延迟
        let frictionDelay;
        if (isSleep) {
            // 睡眠吵醒: 深睡→摸手机慢, 浅眠→快
            const phase = this._getSleepPhase(record);
            const sensitivity = (record.personalitySnapshot || this._defaultSnapshot()).sleepSensitivity ?? 0.5;
            // sin(phase*π): 0→0(边缘), 0.5→1(深睡中)
            const phaseMultiplier = 0.5 + Math.sin(phase * Math.PI) * 0.5;
            frictionDelay = (5000 + phaseMultiplier * 25000) * (1 - sensitivity * 0.3)
                          + Math.random() * 10000;
            // 浅眠敏感≈5~18s, 深睡迟钝≈22~38s
        } else {
            // 清醒状态: 保持原逻辑
            const phoneAvail = slot?.phoneAvailability ?? 0.1;
            frictionDelay = !slot
                ? 5000 + Math.random() * 15000
                : (1 - phoneAvail) * this.MAX_FRICTION_DELAY_MS
                  + this.MIN_FRICTION_DELAY_MS
                  + Math.random() * 90000;
        }

        console.log(`[刺激引擎] 摩擦力延迟 ${(frictionDelay / 1000).toFixed(0)}s${isSleep ? ' (睡眠)' : ''}`);

        setTimeout(async () => {
            try {
                this._notifyTyping(contactId, true);  // ★ 开始"输入"
                if (typeof ChatManager !== 'undefined' && ChatManager._fireEngineChat) {
                    await ChatManager._fireEngineChat(contactId);
                }
            } catch (e) {
                console.error(`[刺激引擎] 触发聊天失败:`, e);
            } finally {
                this._notifyTyping(contactId, false);  // ★ 结束"输入"（内部有 try-catch，不阻断后续锁释放）
                // ★ 无论成败，都释放睡眠触发锁
                if (isSleep) {
                    let st = this._stateCache[contactId];
                    if (!st) {
                        st = await this.loadState(contactId);
                    }
                    if (st && st.sleepWakeTriggered) {
                        st.sleepWakeTriggered = false;
                        this._stateCache[contactId] = st;
                        await this.saveState(contactId, st);
                        console.log(`[刺激引擎] 睡眠触发锁已释放: ${contactId}`);
                    }
                }
            }
        }, frictionDelay);
    },

    _applyPostTriggerDecay(state) {
        for (const key of this.SOURCE_KEYS) {
            state.sources[key] *= this.POST_TRIGGER_DECAY;
        }
    },

    // ===== 安全机制 =====

    _isSleeping(record) {
        const now = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
        const currentMin = now.getHours() * 60 + now.getMinutes();

        const wake = this._parseTime(record.wakeTime || '07:00');
        const sleep = this._parseTime(record.sleepTime || '23:00');

        if (sleep === wake) {
            return false;  // 起床=就寝 → 不设睡眠时段
        } else if (sleep > wake) {
            // 正常作息：wake < sleep（如 7:00~23:00）
            // 睡眠时段 = [0, wake) ∪ [sleep, 24:00)
            return currentMin < wake || currentMin >= sleep;
        } else {
            // 熬夜型：sleep < wake（如 02:00~10:00）
            // 睡眠时段 = [sleep, wake)
            return currentMin >= sleep && currentMin < wake;
        }
    },

    // 返回 0~1 的睡眠阶段进度: 0=刚入睡, ~0.5=深睡, ~1=快醒
    _getSleepPhase(record) {
        const now = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
        const currentMin = now.getHours() * 60 + now.getMinutes();
        const wake = this._parseTime(record.wakeTime || '07:00');
        const sleep = this._parseTime(record.sleepTime || '23:00');

        let elapsed, total;
        if (sleep > wake) {
            // 正常作息: sleep=23:00(1380) → wake=07:00(420)
            total = (1440 - sleep) + wake;
            elapsed = currentMin >= sleep
                ? currentMin - sleep
                : currentMin + (1440 - sleep);
        } else {
            // 熬夜型: sleep=02:00(120) → wake=10:00(600)
            total = wake - sleep;
            elapsed = currentMin - sleep;
        }

        return Math.max(0, Math.min(1, elapsed / total));
    },

    // ★ 梦境触发检测（仅在 _isSleeping 为 true 时调用）
    async _checkDreamTrigger(contactId, record) {
        // 1. 冷却检查（10小时内不重复生成，覆盖跨午夜场景）
        let state = this._stateCache[contactId] || await this.loadState(contactId);
        if (state.lastDreamTimestamp && (Date.now() - state.lastDreamTimestamp) < 10 * 3600000) return;

        // 2. 睡眠阶段门控：phase > 0.5（后半段睡眠才触发）
        const phase = this._getSleepPhase(record);
        if (phase < 0.5) return;

        // 3. 功能开关（复用生活轨迹开关）
        if (typeof ScheduleManager !== 'undefined') {
            const lifeTraceEnabled = await ScheduleManager.loadLifeTraceEnabled(contactId);
            if (!lifeTraceEnabled) return;
        } else {
            return;
        }

        // 4. 概率计算
        let probability = 0.15;  // 基础 15%/tick

        // 情绪加成
        const ps = record.personalitySnapshot || this._defaultSnapshot();
        const moodText = (ps.todayMood || '').toLowerCase();
        if (/焦虑|紧张|兴奋|激动|难过|悲伤|害怕|开心|甜蜜/.test(moodText)) {
            probability *= 1.5;
        }

        // 未回复加成
        if (state.hasUnreplied) probability *= 1.3;

        // phase 渐进（越接近醒来越必触发）
        probability += (phase - 0.5) * 0.4;

        // 5. 掷骰
        if (Math.random() > probability) return;

        // 6. 标记 + 持久化
        state.lastDreamTimestamp = Date.now();
        this._stateCache[contactId] = state;
        await this.saveState(contactId, state);

        // 7. 触发梦境生成
        console.log(`[梦境] 触发 ${contactId}, phase=${phase.toFixed(2)}, prob=${probability.toFixed(2)}`);
        try {
            if (typeof DreamManager !== 'undefined' && DreamManager.generateSleepDream) {
                await DreamManager.generateSleepDream(contactId);
            }
        } catch (e) {
            console.error('[梦境] 生成失败:', e);
        }
    },

    // 睡眠会话ID — 同一晚跨午夜保持不变
    _getSleepSessionId(record) {
        const now = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
        const currentMin = now.getHours() * 60 + now.getMinutes();
        const sleep = this._parseTime(record.sleepTime || '23:00');
        const wake = this._parseTime(record.wakeTime || '07:00');

        if (sleep > wake) {
            // 正常作息(23:00-07:00): 午夜前→今天日期, 午夜后→昨天日期
            if (currentMin >= sleep) {
                return this._getTodayString();
            } else {
                const yesterday = new Date(now);
                yesterday.setDate(yesterday.getDate() - 1);
                return `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
            }
        } else {
            // 熬夜型(02:00-10:00): 不跨午夜，直接用今天日期
            return this._getTodayString();
        }
    },

    // 取睡前最后一个活动 slot（用于获取睡前体力值）
    _getLastSlotBeforeSleep(record) {
        if (!record?.schedule?.length) return null;
        const sleepMin = this._parseTime(record.sleepTime || '23:00');

        let bestSlot = null;
        let bestDist = Infinity;

        for (const slot of record.schedule) {
            const [h, m] = slot.time.split(':').map(Number);
            const slotMin = h * 60 + m;
            // 圆环距离: sleepTime 之前最近的 slot
            const dist = (sleepMin - slotMin + 1440) % 1440;
            if (dist > 0 && dist < bestDist) {
                bestDist = dist;
                bestSlot = slot;
            }
        }
        return bestSlot;
    },

    // 动态睡眠阈值 — 纯函数，所有输入显式传参
    _getSleepThreshold(ps, sleepPhase, lastEnergy, timesWokenUpTonight) {
        const sensitivity = ps.sleepSensitivity ?? 0.5;
        // 基础: 2条(浅眠) ~ 8条(深睡)
        const base = Math.round(8 - sensitivity * 6);
        // U型深度曲线: 入睡期/快醒时容易吵醒，深睡期难
        const depth = 0.6 + 0.9 * Math.sin(sleepPhase * Math.PI);
        // 疲劳因子: 体力越低越难醒 (1.0~1.8)
        const fatigue = 1 + (1 - (lastEnergy ?? 0.5)) * 0.8;
        // 反复吵醒衰减: 每次被吵醒后更易再次被吵醒
        const repeatDecay = Math.max(0.3, 1 - (timesWokenUpTonight || 0) * 0.3);

        return Math.max(2, Math.round(base * depth * fatigue * repeatDecay));
    },

    _canTrigger(state) {
        const now = Date.now();

        // 冷却期检查
        if (state.lastTriggeredAt && now - state.lastTriggeredAt < this.COOLDOWN_MS) {
            return false;
        }

        // 每日上限
        if (state.dailyTriggerCount >= this.MAX_DAILY_TRIGGERS) {
            return false;
        }

        return true;
    },

    _checkDailyReset(state) {
        const today = this._getTodayString();
        if (state.lastResetDate !== today) {
            state.dailyTriggerCount = 0;
            state.lastResetDate = today;
        }
        return state;
    },

    // ===== 外部事件注入 =====

    async injectStimulus(contactId, source, amount) {
        if (!this.SOURCE_KEYS.includes(source)) {
            console.warn(`[刺激引擎] 无效的刺激源: ${source}`);
            return;
        }

        let state = this._stateCache[contactId];
        if (!state) {
            state = await this.loadState(contactId);
            this._stateCache[contactId] = state;
        }

        state.sources[source] = Math.max(0, (state.sources[source] || 0) + amount);
        await this.saveState(contactId, state);

        console.log(`[刺激引擎] 外部注入: ${contactId} ${source} ${amount > 0 ? '+' : ''}${amount} → ${state.sources[source].toFixed(1)}`);
    },

    // ★ 用户发消息 → 标记未回复 + 即时刺激注入 + 阈值检测
    async onUserMessage(contactId) {
        // 防连发消息刷进度：500ms 内忽略（对清醒和睡眠都生效）
        if (!this._lastUserMsgTime) this._lastUserMsgTime = {};
        if (this._lastUserMsgTime[contactId] &&
            Date.now() - this._lastUserMsgTime[contactId] < 500) {
            return;
        }
        this._lastUserMsgTime[contactId] = Date.now();

        let state = this._stateCache[contactId];
        if (!state) {
            state = await this.loadState(contactId);
            this._stateCache[contactId] = state;
        }

        // 标记"有未回复消息"
        if (!state.hasUnreplied) {
            state.hasUnreplied = true;
            state.unrepliedSince = Date.now();
        }

        // 睡眠中 → 吵醒机制
        const record = await this._getScheduleRecord(contactId);
        if (record && this._isSleeping(record)) {
            const ps = record.personalitySnapshot || this._defaultSnapshot();

            // ① 睡眠会话检查: 新的一晚 → 重置
            const sessionId = this._getSleepSessionId(record);
            if (state.lastSleepSessionId !== sessionId) {
                state.timesWokenUpTonight = 0;
                state.sleepWakeTriggered = false;
                state.sleepDisturbCount = 0;
                state.lastSleepSessionId = sessionId;
            }

            // ② 触发锁: 本次吵醒已触发 API → 忽略后续消息
            if (state.sleepWakeTriggered) {
                this._stateCache[contactId] = state;
                await this.saveState(contactId, state);
                console.log(`[刺激引擎] onUserMessage: ${contactId} 睡眠吵醒已触发，忽略`);
                return;
            }

            // ③ 计算距上次打扰的间隔（时间戳在⑥更新）
            const now = Date.now();
            const timeSinceLastDisturb = state.lastDisturbTime
                ? now - state.lastDisturbTime
                : Infinity;

            // ④ 遗忘: 超过20分钟没再发 → 重置计数
            const SLEEP_FORGET_MS = 20 * 60 * 1000;
            if (timeSinceLastDisturb > SLEEP_FORGET_MS) {
                console.log(`[刺激引擎] 睡眠遗忘: ${contactId} 距上次 ${(timeSinceLastDisturb / 60000).toFixed(1)}min，重置`);
                state.sleepDisturbCount = 0;
            }

            // ⑤ 密度加成: 30秒内连发 → 1.5倍权重
            const DENSITY_WINDOW_MS = 30 * 1000;
            const increment = timeSinceLastDisturb < DENSITY_WINDOW_MS ? 1.5 : 1;
            state.sleepDisturbCount = (state.sleepDisturbCount || 0) + increment;

            // ⑥ 更新打扰时间戳
            state.lastDisturbTime = now;

            // ⑦ 动态阈值
            const sleepPhase = this._getSleepPhase(record);
            const lastSlot = this._getLastSlotBeforeSleep(record);
            const lastEnergy = lastSlot?.physicalEnergy ?? 0.5;
            const sleepThreshold = this._getSleepThreshold(
                ps, sleepPhase, lastEnergy, state.timesWokenUpTonight
            );

            console.log(`[刺激引擎] onUserMessage: ${contactId} 睡眠中，打扰 ${state.sleepDisturbCount.toFixed(1)}/${sleepThreshold} (phase=${sleepPhase.toFixed(2)}, energy=${lastEnergy})`);

            if (state.sleepDisturbCount >= sleepThreshold) {
                // ⑧ 人设驱动刺激注入
                const anxietyBoost = 5 + (1 - (ps.anxietyResistance ?? 0.5)) * 20;
                const expressionBoost = 5 + (ps.expressionTendency ?? 0.5) * 30;
                state.sources.anxiety += anxietyBoost;
                state.sources.expressionUrge += expressionBoost;

                // ⑨ 设锁 + 累计吵醒次数
                state.sleepWakeTriggered = true;
                state.timesWokenUpTonight++;
                state.sleepDisturbCount = 0;

                this._stateCache[contactId] = state;
                await this.saveState(contactId, state);

                // ⑩ 触发
                await this._checkAndTrigger(contactId, { fromSleep: true });
            } else {
                this._stateCache[contactId] = state;
                await this.saveState(contactId, state);
            }
            return;
        }

        // === 清醒时：正常注入 ===
        // phoneAvailability 调节注入量：可用性高 → 更快回复
        const slot = record ? ScheduleManager.getCurrentSlot(record) : null;
        const phoneAvail = slot?.phoneAvailability ?? 0.5;
        // 基础注入 8~25，按 phoneAvail 线性放大
        const boost = (8 + phoneAvail * 17);
        state.sources.expressionUrge += boost * 0.5;
        state.sources.loneliness += boost * 0.3;
        state.sources.missing += boost * 0.2;

        this._stateCache[contactId] = state;
        await this.saveState(contactId, state);
        console.log(`[刺激引擎] onUserMessage: ${contactId} 注入 ${boost.toFixed(1)} (phoneAvail=${phoneAvail})`);

        // 即时阈值检测（不等下一个 tick）
        await this._checkAndTrigger(contactId);
    },

    // ★ 纯阈值检测（不累积/衰减，仅检查当前总值是否突破）
    async _checkAndTrigger(contactId, options = {}) {
        const state = this._stateCache[contactId];
        if (!state) return;

        const record = await this._getScheduleRecord(contactId);
        if (!record) return;
        const slot = ScheduleManager.getCurrentSlot(record);
        const ps = record.personalitySnapshot || this._defaultSnapshot();

        const total = this._calculateTotal(state.sources);
        state.dominantSource = this._findDominantSource(state.sources);

        // T4.5: threshold 提前计算 — 睡眠/正常两条路径共用，传给 _onThresholdBreach
        const threshold = !slot
            ? Math.max(this.MIN_THRESHOLD, (ps.thresholdBase ?? 100) * 0.5)
            : this._getEffectiveThreshold(ps, slot);

        // 睡眠吵醒路径：sleepDisturbCount 已决策，直接触发（只检查冷却/日限）
        if (options.fromSleep) {
            if (this._canTrigger(state)) {
                console.log(`[刺激引擎] 睡眠吵醒确认触发, 总值: ${total.toFixed(1)}`);
                await this._onThresholdBreach(contactId, state, slot, total, threshold);
            } else {
                // 被冷却/日限阻止 → 释放锁，否则永久死锁
                console.log(`[刺激引擎] 睡眠吵醒被冷却/日限阻止，释放锁`);
                state.sleepWakeTriggered = false;
                this._stateCache[contactId] = state;
                await this.saveState(contactId, state);
            }
            return;
        }

        // 正常路径：需要刺激值达到阈值
        state.hesitating = total >= threshold * this.HESITATION_RATIO && total < threshold;

        if (total >= threshold && this._canTrigger(state)) {
            await this._onThresholdBreach(contactId, state, slot, total, threshold);
        }
    },

    // ★ AI 已回复 → 清除未回复标记
    async onAIReplied(contactId) {
        let state = this._stateCache[contactId];
        if (!state) {
            state = await this.loadState(contactId);
            this._stateCache[contactId] = state;
        }
        state.hasUnreplied = false;
        state.unrepliedSince = null;
        state.sleepDisturbCount = 0;
        this._stateCache[contactId] = state;
        await this.saveState(contactId, state);
        console.log(`[刺激引擎] onAIReplied: ${contactId} 未回复标记已清除`);
    },

    // ===== 状态查询接口 =====

    getState(contactId) {
        return this._stateCache[contactId] || null;
    },

    getCurrentStimulus(contactId) {
        const state = this._stateCache[contactId];
        if (!state) return 0;
        return this._calculateTotal(state.sources);
    },

    getDominantSource(contactId) {
        const state = this._stateCache[contactId];
        if (!state) return null;
        return state.dominantSource;
    },

    async getPhoneAvailability(contactId) {
        const record = await this._getScheduleRecord(contactId);
        if (!record) return 1;
        const slot = ScheduleManager.getCurrentSlot(record);
        return slot?.phoneAvailability ?? 0.5;
    },

    async getCurrentActivity(contactId) {
        const record = await this._getScheduleRecord(contactId);
        if (!record) return null;
        const slot = ScheduleManager.getCurrentSlot(record);
        if (!slot) return null;
        return {
            activity: slot.activity,
            location: slot.location,
            mood: slot.mood,
            inner: slot.inner,
            phoneAvailability: slot.phoneAvailability ?? 0.5
        };
    },

    // ===== 持久化 =====

    async loadState(contactId) {
        try {
            const record = await AppDB.stimulusStates.get(String(contactId));
            if (record) return record;
        } catch (e) {
            console.warn(`[刺激引擎] 加载状态失败 ${contactId}:`, e);
        }
        return this._createDefaultState(contactId);
    },

    async saveState(contactId, state) {
        try {
            state.contactId = String(contactId);
            await AppDB.stimulusStates.put(state);
        } catch (e) {
            console.warn(`[刺激引擎] 保存状态失败 ${contactId}:`, e);
        }
    },

    _createDefaultState(contactId) {
        return {
            contactId: String(contactId),
            sources: {
                loneliness: 0,
                boredom: 0,
                missing: 0,
                expressionUrge: 0,
                anxiety: 0
            },
            dominantSource: 'loneliness',
            emotionCarryover: 0,
            hesitating: false,
            lastTickTime: Date.now(),
            lastTriggeredAt: 0,
            dailyTriggerCount: 0,
            lastResetDate: this._getTodayString(),
            // ★ 未回复记忆机制
            hasUnreplied: false,
            unrepliedSince: null,
            // ★ 手机可用性差量追踪
            lastPhoneAvail: 0,
            // ★ 睡眠打扰累积计数
            sleepDisturbCount: 0,
            // ★ 睡眠机制增强
            lastDisturbTime: null,
            timesWokenUpTonight: 0,
            lastSleepSessionId: null,
            sleepWakeTriggered: false,
            // ★ 梦境生成冷却时间戳
            lastDreamTimestamp: 0,
            // T4.9 反刍/挂念维度
            rumination: {
                value: 0,
                source: '',
                sourceType: null,
                sourceId: null,
                sourceLastHit: { silence: 0, conflict: 0, ritual: 0, expectation: 0 }
            }
        };
    },

    // ===== 辅助函数 =====

    async _getScheduleRecord(contactId) {
        if (typeof ScheduleManager === 'undefined') return null;
        try {
            const record = await ScheduleManager.getTodaySchedule(contactId);
            if (!record) return null;

            // T4.3: 用情绪底色调整性格快照（内层 try 隔离失败，不影响 record 返回）
            if (typeof window.applyBaselineToPersonality === 'function' &&
                typeof window.getEmotionalBaseline === 'function') {
                try {
                    const baseline = await window.getEmotionalBaseline(contactId);
                    if (baseline) {
                        const snap = record.personalitySnapshot || this._defaultSnapshot();
                        record.personalitySnapshot = window.applyBaselineToPersonality(baseline, snap);
                    }
                } catch (baselineErr) {
                }
            }

            // T4.6: 用情感记忆模式微调性格快照（在 T4.3 底色之后叠加）
            if (typeof window.adjustPersonalityByEmotionalMemory === 'function') {
                try {
                    const snap = record.personalitySnapshot || this._defaultSnapshot();
                    record.personalitySnapshot = await window.adjustPersonalityByEmotionalMemory(contactId, snap);
                } catch (memErr) {
                }
            }

            return record;
        } catch (e) {
            console.warn(`[刺激引擎] 获取日程失败 ${contactId}:`, e);
            return null;
        }
    },

    _defaultSnapshot() {
        return {
            thresholdBase: 100,
            lonelinessSensitivity: 0.5,
            expressionTendency: 0.5,
            anxietyResistance: 0.5,
            phoneAddiction: 0.5,
            impulsiveness: 0.5,
            socialEnergyType: 'ambivert',
            sleepSensitivity: 0.5
        };
    },

    // ★ 通知打字状态变更（try-catch 保护，防止阻断 finally 中的锁释放）
    _notifyTyping(contactId, isTyping) {
        try {
            if (isTyping) {
                this._typingContacts[contactId] = true;
            } else {
                delete this._typingContacts[contactId];
            }
            if (typeof ChatManager !== 'undefined' && ChatManager._updateTypingIndicator) {
                ChatManager._updateTypingIndicator(contactId, isTyping);
            }
        } catch (e) {
            console.warn('[刺激引擎] 打字通知异常:', e);
        }
    },

    // ★ 查询某联系人是否正在输入
    isTyping(contactId) {
        return !!this._typingContacts[contactId];
    },

    _parseTime(timeStr) {
        const [h, m] = (timeStr || '07:00').split(':').map(Number);
        return (h || 0) * 60 + (m || 0);
    },

    _getTodayString() {
        const now = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    }
};

window.StimulusEngine = StimulusEngine;
