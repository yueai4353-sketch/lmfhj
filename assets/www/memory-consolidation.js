// memory-consolidation.js
// T6.4 — 记忆整合（低保持率合并 + 主题提取 + 高召回晋升）
// 对应规划 §8.1 / 清单 T6.4 L1514-1541
//
// 三步流程（清单 L1524-1538）:
//   1) 低重要性+低保持率记忆合并 → consolidated_memories
//   2) 重复主题提取 → semantic_memories source='statistical'
//   3) 高召回晋升 → memories.coreWorthy = true
//
// 触发（清单 L1522）:
//   - 跨天首次调用（localStorage 比对 last_consolidation_date）
//   - unarchived 记忆 ≥200 条阈值
//   - 手动 API: window.MemoryConsolidation.consolidateMemories(contactId)
//
// 红线:
//   1) AI 搭车: 1 次 API 完成步骤 1+2（清单 L1539）
//   2) AI 失败不 archive 原记忆（数据完整性，D24）
//   3) 第 3 步独立运行不依赖 AI（D24）
//   4) 仅 episodic 整合（其他 schema 不动，D23）
//   5) archived 字段已默认 false（T1.2 add 时初始化，无需 schema migration）
//   6) T4.8 调用 window.absorbIntoBaseline（吸收 emotionalTone × relationshipImpact）
//   7) statistical 写入前去重检查（D17）
//   8) 第 3 步与 T4.7 一致（仅 coreWorthy 标记，不迁移到 core_memories，D19）
//   9) statistical confidence=0.7（D16，与 inferred 同档）
//  10) prompt 客观去戏剧化（D31）
//  11) fading max 30 条（D41，防 prompt 过长）

const _T64_CONSTANTS = {
    FADING_IMPORTANCE: 3,            // importance < 3
    FADING_RETENTION: 0.2,            // retention < 0.2
    FADING_COUNT: 10,                 // ≥10 条触发合并
    FADING_BATCH_MAX: 30,             // D41: 单次整合 max 30 条
    TOPIC_MIN_COUNT: 5,               // ≥5 次提取主题
    THRESHOLD_TOTAL: 200,             // ≥200 条阈值触发
    RECALL_PROMOTE: 5,                // recallCount ≥5 晋升 core
    STATISTICAL_CONFIDENCE: 0.7       // D16 修订
};

// T6.4 整合提示词由后端 /.netlify/functions/get-prompt 提供

function _t64CalculateRetention(memory, now) {
    const S = Number(memory.stability) || 5;
    const memDate = new Date(memory.date);
    if (isNaN(memDate.getTime())) return 1;
    const daysSince = Math.max(0, (now.getTime() - memDate.getTime()) / 86400000);
    return Math.exp(-daysSince / S);
}

function _t64FilterFadingMemories(allMemories, now) {
    return allMemories.filter(m =>
        !m.archived
        && m.source !== 'ifline'
        && m.type !== 'dreamland_summary'
        && !(Array.isArray(m.tags) && (m.tags.includes('IF线') || m.tags.includes('眠梦')))
        && (Number(m.importance) || 0) < _T64_CONSTANTS.FADING_IMPORTANCE
        && _t64CalculateRetention(m, now) < _T64_CONSTANTS.FADING_RETENTION
    );
}

async function _t64CallAIConsolidation(fadingMemories) {
    const inputData = fadingMemories.map(m => ({
        date: m.date,
        summary: (m.summary || '').slice(0, 200),
        mainTopic: m.mainTopic || '',
        emotionalTone: m.emotionalTone || ''
    }));
    const userPrompt = JSON.stringify(inputData);
    try {
        if (typeof window.callSecondaryAIAPI !== 'function') return null;
        const _systemPrompt = await window.getRemotePrompt('t64_consolidation');
        const response = await window.callSecondaryAIAPI(
            userPrompt,
            [],
            null,
            _systemPrompt,
            0.3
        );
        if (!response) return null;
        let json = null;
        try {
            json = JSON.parse(response);
        } catch {
            const match = response.match(/\{[\s\S]*\}/);
            if (match) {
                try { json = JSON.parse(match[0]); } catch { json = null; }
            }
        }
        return json;
    } catch (e) {
        return null;
    }
}

async function _t64SaveConsolidatedAndArchive(contactId, payload, fadingMemories) {
    const c = payload && payload.consolidated;
    if (!c || !c.summary) return false;
    try {
        await AppDB.consolidated_memories.add({
            contactId: String(contactId),
            summary: c.summary,
            dateRange: c.dateRange || '',
            mergedCount: c.mergedCount || fadingMemories.length,
            createdAt: Date.now()
        });
        // 标记原记忆 archived
        const ids = fadingMemories.map(m => m.id).filter(id => id != null);
        for (const id of ids) {
            try {
                await AppDB.memories.update(id, { archived: true });
            } catch (e) {
            }
        }
        // T4.8 吸收为底色（emotionalTone × relationshipImpact，规划 §14.5 L1508-1535）
        if (typeof window.absorbIntoBaseline === 'function') {
            try {
                await window.absorbIntoBaseline(contactId, fadingMemories);
            } catch (e) {
            }
        }
        return true;
    } catch (e) {
        return false;
    }
}

async function _t64SaveStatisticalTopics(contactId, topics) {
    if (!Array.isArray(topics) || topics.length === 0) return 0;
    let saved = 0;
    for (const t of topics) {
        if (!t || !t.key || !t.value) continue;
        if ((Number(t.occurrenceCount) || 0) < _T64_CONSTANTS.TOPIC_MIN_COUNT) continue;
        try {
            // D17: 去重 — 已存在则跳过（保护 explicit/user_corrected 数据）
            const cidStr = String(contactId);
            const cidNum = Number(contactId);
            const keys = !isNaN(cidNum) ? [cidStr, cidNum] : [cidStr];
            let existing = null;
            for (const k of keys) {
                existing = await AppDB.semantic_memories
                    .where('[contactId+key]').equals([k, t.key])
                    .first();
                if (existing) break;
            }
            if (existing) continue;
            await AppDB.semantic_memories.add({
                contactId: cidStr,
                category: 'fact',
                subject: 'partner',
                key: t.key,
                value: t.value,
                content: t.value,
                source: 'statistical',
                confidence: _T64_CONSTANTS.STATISTICAL_CONFIDENCE,
                createdAt: Date.now(),
                updatedAt: Date.now()
            });
            saved++;
        } catch (e) {
        }
    }
    return saved;
}

// 高召回晋升：先尝试写 core_memories，成功后再标记 coreWorthy
async function _t64PromoteFrequentlyRecalled(contactId) {
    try {
        const cidStr = String(contactId);
        const candidates = await AppDB.memories
            .where('contactId').equals(cidStr)
            .filter(m =>
                !m.archived
                && m.source !== 'ifline'
                && m.type !== 'dreamland_summary'
                && !(Array.isArray(m.tags) && (m.tags.includes('IF线') || m.tags.includes('眠梦')))
                && (Number(m.recallCount) || 0) >= _T64_CONSTANTS.RECALL_PROMOTE
                && !m.coreWorthy)
            .toArray();
        let promoted = 0;
        for (const m of candidates) {
            try {
                const reason = '被频繁想起，已成为重要记忆';
                let coreOk = false;
                try {
                    const result = await CoreMemoryManager.add({
                        contactId: cidStr,
                        originalMemoryId: m.id,
                        content: m.summary,
                        reason,
                        emotion: m.emotionalTone || '',
                        date: m.date,
                        timeSpan: m.timeSpan || '',
                        startTime: m.startTime || '',
                        endTime: m.endTime || '',
                        source: 'auto_promoted',
                        tags: m.tags || []
                    });
                    coreOk = !!(result && (result.success || result.reason === 'duplicate'));
                } catch (_) {}
                if (coreOk) {
                    await AppDB.memories.update(m.id, {
                        coreWorthy: true,
                        coreReason: reason
                    });
                    promoted++;
                }
            } catch (e) {
            }
        }
        return promoted;
    } catch (e) {
        return 0;
    }
}

// Fix 3.2: 基于统计共现派生 emotion_association（trigger × emotionalTone 共现强关联）
// 与 memory.js Stage 3 的 AI 派生互补：Stage 3 手动触发用 AI 精度高，T6.4 周期自动用统计经济
async function _t64DeriveEmotionAssociations(contactId, allMemories) {
    const MIN_COUNT = 3;       // trigger 与 emotion 共现至少 3 次（区分偶然 vs 模式）
    const MIN_RATIO = 0.6;     // 该 emotion 占该 trigger 共现总数 ≥ 60%（避免噪音关联）
    try {
        const cidStr = String(contactId);
        const cooccurrence = new Map(); // trigger -> Map<emotion, count>
        for (const m of allMemories) {
            const isReal = !m.archived
                && m.source !== 'ifline'
                && m.type !== 'dreamland_summary'
                && !(Array.isArray(m.tags) && (m.tags.includes('IF线') || m.tags.includes('眠梦')));
            if (!isReal) continue;
            const emotion = String(m.emotionalTone || '').trim();
            if (!emotion) continue;
            const triggers = new Set();
            if (Array.isArray(m.entities)) {
                for (const e of m.entities) {
                    if (typeof e === 'string') {
                        const t = e.trim();
                        if (t) triggers.add(t);
                    }
                }
            }
            if (Array.isArray(m.keywords)) {
                for (const k of m.keywords) {
                    if (k && typeof k.word === 'string') {
                        const t = k.word.trim();
                        if (t) triggers.add(t);
                    }
                }
            }
            for (const t of triggers) {
                if (!cooccurrence.has(t)) cooccurrence.set(t, new Map());
                const emoMap = cooccurrence.get(t);
                emoMap.set(emotion, (emoMap.get(emotion) || 0) + 1);
            }
        }
        const existing = await AppDB.emotional_memories
            .where('[contactId+type]').equals([cidStr, 'emotion_association'])
            .toArray();
        const triggerSeen = new Set(existing.map(a => a.trigger));
        let derived = 0;
        for (const [trigger, emoMap] of cooccurrence) {
            if (triggerSeen.has(trigger)) continue;
            let total = 0;
            let topEmo = '';
            let topCount = 0;
            for (const [emo, c] of emoMap) {
                total += c;
                if (c > topCount) { topEmo = emo; topCount = c; }
            }
            if (topCount >= MIN_COUNT && topCount / total >= MIN_RATIO) {
                try {
                    await AppDB.emotional_memories.add({
                        contactId: cidStr,
                        type: 'emotion_association',
                        trigger,
                        associatedEmotion: topEmo,
                        intensity: Math.min(1, topCount / 10),
                        sourceMemoryIds: [],
                        createdAt: Date.now()
                    });
                    triggerSeen.add(trigger);
                    derived++;
                } catch (e) {}
            }
        }
        return derived;
    } catch (e) {
        return 0;
    }
}

// Fix 4.4: 周期派生 preference_change（基于 semantic_memories.valueHistory 觉察自我偏好变化）
// 数据源：Fix 2.1 写入的 valueHistory；不调 AI，本地统计派生；去重以 {sourceKey, valueHistoryLen} 标识
async function _t64DerivePreferenceChanges(contactId) {
    try {
        const cidStr = String(contactId);
        const today = typeof getLocalDateStr === 'function' ? getLocalDateStr(Date.now()) : new Date().toISOString().slice(0, 10);

        const semantics = await AppDB.semantic_memories
            .where('contactId').equals(cidStr)
            .filter(s => Array.isArray(s.valueHistory) && s.valueHistory.length > 0)
            .toArray();
        if (semantics.length === 0) return 0;

        const existing = await AppDB.self_memories
            .where('contactId').equals(cidStr)
            .filter(s => s.type === 'preference_change')
            .toArray();
        const seen = new Set(existing.map(s => `${s.sourceKey || ''}:${s.valueHistoryLen || 0}`));

        let derived = 0;
        for (const s of semantics) {
            const key = String(s.key || '').trim();
            const currentValue = String(s.value || '').trim();
            const history = s.valueHistory;
            if (!key || !currentValue) continue;
            const dedupKey = `${key}:${history.length}`;
            if (seen.has(dedupKey)) continue;

            const parts = history.map(h => {
                const v = String(h?.value ?? '').trim();
                const d = String(h?.date ?? '').trim();
                return v ? (d ? `${v}（${d}）` : v) : '';
            }).filter(Boolean);
            if (parts.length === 0) continue;

            const content = parts.length === 1
                ? `关于"${key}"：曾经是 ${parts[0]}，现在是 ${currentValue}`
                : `关于"${key}"的变化：${parts.join(' → ')} → 现在 ${currentValue}`;

            try {
                await AppDB.self_memories.add({
                    contactId: cidStr,
                    type: 'preference_change',
                    content,
                    date: today,
                    sourceKey: key,
                    valueHistoryLen: history.length,
                    createdAt: Date.now()
                });
                seen.add(dedupKey);
                derived++;
            } catch (e) {}
        }
        return derived;
    } catch (e) {
        return 0;
    }
}

// Fix 4.5: 周期派生 mood（基于近期 14 天 episodic.emotionalTone 统计当前心境）
// 数据源：近期未 archived 真实 episodic 的 emotionalTone 分布；不调 AI；per-date 去重；弱主导不派生
async function _t64DeriveMood(contactId, allMemories) {
    const RECENT_DAYS = 14;
    const RECENT_MIN_COUNT = 5;        // 两周规律活动最低门槛
    const RATIO_DOMINANT = 0.7;        // 显著主导 → "一直"
    const RATIO_MAJORITY = 0.4;        // 过半近半 → "大多"；< 0.4 不派生（避免弱倾向误判）
    try {
        const cidStr = String(contactId);
        const today = typeof getLocalDateStr === 'function' ? getLocalDateStr(Date.now()) : new Date().toISOString().slice(0, 10);
        const cutoff = Date.now() - RECENT_DAYS * 86400000;

        const recent = allMemories.filter(m =>
            !m.archived
            && m.source !== 'ifline'
            && m.type !== 'dreamland_summary'
            && !(Array.isArray(m.tags) && (m.tags.includes('IF线') || m.tags.includes('眠梦')))
            && m.emotionalTone
            && typeof m.timestamp === 'number'
            && m.timestamp >= cutoff
        );
        if (recent.length < RECENT_MIN_COUNT) return 0;

        const toneCount = new Map();
        for (const m of recent) {
            const tone = String(m.emotionalTone || '').trim();
            if (!tone) continue;
            toneCount.set(tone, (toneCount.get(tone) || 0) + 1);
        }
        if (toneCount.size === 0) return 0;

        let topTone = '';
        let topCount = 0;
        for (const [tone, c] of toneCount) {
            if (c > topCount) { topTone = tone; topCount = c; }
        }
        if (!topTone) return 0;

        const ratio = topCount / recent.length;
        if (ratio < RATIO_MAJORITY) return 0;

        const existing = await AppDB.self_memories
            .where('contactId').equals(cidStr)
            .filter(s => s.type === 'mood' && s.date === today)
            .first();
        if (existing) return 0;

        const intensity = ratio >= RATIO_DOMINANT ? '一直' : '大多';
        const content = `最近两周，心情${intensity}是${topTone}`;

        try {
            await AppDB.self_memories.add({
                contactId: cidStr,
                type: 'mood',
                content,
                date: today,
                dominantTone: topTone,
                sampleCount: recent.length,
                createdAt: Date.now()
            });
            return 1;
        } catch (e) {
            return 0;
        }
    } catch (e) {
        return 0;
    }
}

async function consolidateMemories(contactId, opts = {}) {
    if (!contactId) return null;
    const trigger = opts.trigger || 'manual';
    const stats = { trigger, fadingCount: 0, fadingProcessed: 0, consolidated: 0, topics: 0, promoted: 0, emoAssoc: 0, prefChange: 0, mood: 0 };
    try {
        const cidStr = String(contactId);
        const allMemories = await AppDB.memories.where('contactId').equals(cidStr).toArray();
        const now = new Date();

        // 第 1+2 步：低保持率合并 + 主题提取（AI 搭车）
        const fading = _t64FilterFadingMemories(allMemories, now);
        stats.fadingCount = fading.length;
        if (fading.length >= _T64_CONSTANTS.FADING_COUNT) {
            // D41: 限制 max 30 条（按 date asc 取最旧）
            const limitedFading = fading
                .slice()
                .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')))
                .slice(0, _T64_CONSTANTS.FADING_BATCH_MAX);
            stats.fadingProcessed = limitedFading.length;
            const aiResult = await _t64CallAIConsolidation(limitedFading);
            if (aiResult) {
                const ok = await _t64SaveConsolidatedAndArchive(contactId, aiResult, limitedFading);
                if (ok) stats.consolidated = limitedFading.length;
                stats.topics = await _t64SaveStatisticalTopics(contactId, aiResult.repeatedTopics);
            }
        }

        // 第 3 步：高召回晋升（独立运行，不依赖 AI）
        stats.promoted = await _t64PromoteFrequentlyRecalled(contactId);

        // Fix 3.2: 第 4 步 — 基于统计共现派生 emotion_association（独立运行，不调 AI）
        stats.emoAssoc = await _t64DeriveEmotionAssociations(contactId, allMemories);

        // Fix 4.4: 第 5 步 — 基于 valueHistory 派生 preference_change（独立运行，不调 AI）
        stats.prefChange = await _t64DerivePreferenceChanges(contactId);

        // Fix 4.5: 第 6 步 — 基于近期 emotionalTone 派生 mood（独立运行，不调 AI）
        stats.mood = await _t64DeriveMood(contactId, allMemories);

    } catch (e) {
    }

    // T6.6 钩入：T6.4 整合后顺手检查叙事生成（独立执行，不受 T6.4 异常影响）
    if (typeof window.MemoryNarrative?.checkAndTrigger === 'function') {
        try {
            await window.MemoryNarrative.checkAndTrigger(contactId);
        } catch (hookErr) {
        }
    }

    return stats;
}

async function checkAndTrigger(contactId) {
    if (!contactId) return;
    try {
        // 跨天检查
        const lastDate = localStorage.getItem(`t64_last_consolidation_${contactId}`);
        // TO-1: 用本地日期避免 UTC 时差导致跨天判定错误（与 Fix 4.2 narrative.js 同模式）
        const today = typeof getLocalDateStr === 'function' ? getLocalDateStr(Date.now()) : new Date().toISOString().slice(0, 10);
        if (lastDate !== today) {
            localStorage.setItem(`t64_last_consolidation_${contactId}`, today);
            await consolidateMemories(contactId, { trigger: 'daily' });
            return;
        }
        // 200 条阈值
        const count = await AppDB.memories
            .where('contactId').equals(String(contactId))
            .filter(m => !m.archived)
            .count();
        if (count >= _T64_CONSTANTS.THRESHOLD_TOTAL) {
            await consolidateMemories(contactId, { trigger: 'threshold' });
        }
    } catch (e) {
    }
}

window.MemoryConsolidation = {
    consolidateMemories,
    checkAndTrigger
};
