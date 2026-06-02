// narrative.js
// T6.6 — 关系叙事线（从碎片到故事）
// 对应规划 §7.7 / 清单 T6.6 L1581-1594
//
// 机制：
//   定期把 4 类记忆喂给 AI，生成 150-300 字第一人称关系叙事，
//   写入 self_memories.type='narrative'，由 T2.10 注入【此刻的自我感受】段。
//
// 触发：
//   - 跨天首次 + 总 episodic 累积 ≥75 条
//   - T6.4 整合流程末尾钩入
//   - 手动 API: window.MemoryNarrative.generateNarrative(contactId)
//
// 输入 4 类（合并后按时间戳升序）:
//   - consolidated_memories（已整合早期摘要）
//   - core_memories（高浓度时刻）
//   - memories 未 archived（最近事件）
//   - emotional_memories type='emotional_peak'（情绪高峰）
//
// 红线:
//   1) self_memories 必须用 content 字段（T3.4 wechat.js L1525 契约）
//   2) date='YYYY-MM-DD'（T2.10 字符串排序契约）
//   3) AI 失败不解锁 lastDate（节省 token）
//   4) 长度严格 150-300 字（spec L578）
//   5) 追加纯保留（T2.10 自动取最新）
//   6) contactId 写入 String，检索 anyOf 混型兼容
//   7) 不修改其他 schema
//   8) AI 调用 callAIAPI 5 参 + 0.4 temp
//   9) dateRange 由代码计算（不依赖 LLM）
//  10) AI 输出 schema 仅 {narrative} 单字段
//  11) prompt 反刻板：不引导固定句式 / 模板 / 时间线分段
//  12) items 按时间戳升序拼接（与 prompt "按时间升序" 注释一致）
//  13) 4 类全部按 date 升序检索 + slice(-N) 取最新
//  14) console.log 总是输出（成功失败统一调试）

const _T66_CONSTANTS = {
    THRESHOLD_TOTAL: 75,
    INPUT_CONSOLIDATED_MAX: 10,
    INPUT_CORE_MAX: 20,
    INPUT_EPISODIC_MAX: 30,
    INPUT_PEAK_MAX: 10,
    NARRATIVE_MIN_LENGTH: 150,
    NARRATIVE_MAX_LENGTH: 300,
    AI_TEMPERATURE: 0.4
};

// T6.6 关系叙事提示词由后端 /.netlify/functions/get-prompt 提供

// Fix 4.1: 分层采样（远期最早 + 中期均匀 + 近期最新），仿人脑叙事"开端→过程→现在"完整时间跨度
function _t66LayeredSample(sortedAll, maxN) {
    if (!Array.isArray(sortedAll) || sortedAll.length === 0) return [];
    if (sortedAll.length <= maxN) return sortedAll.slice();
    const perLayer = Math.floor(maxN / 3);
    const remainder = maxN - perLayer * 3;
    const total = sortedAll.length;
    const far = sortedAll.slice(0, perLayer);
    const near = sortedAll.slice(-(perLayer + remainder));
    const midStart = perLayer;
    const midEnd = total - (perLayer + remainder);
    const mid = [];
    if (midEnd > midStart && perLayer > 0) {
        const step = (midEnd - midStart) / perLayer;
        for (let i = 0; i < perLayer; i++) {
            const idx = Math.floor(midStart + i * step + step / 2);
            if (idx >= midStart && idx < midEnd) mid.push(sortedAll[idx]);
        }
    }
    return [...far, ...mid, ...near];
}

function _t66ComputeDateRange(consolidated, core, episodic, peaks) {
    const dates = [];
    consolidated.forEach(c => {
        const dr = c.dateRange || '';
        const m = dr.match(/(\d{4}-\d{2}(?:-\d{2})?)\s*到\s*(\d{4}-\d{2}(?:-\d{2})?)/);
        if (m) { dates.push(m[1]); dates.push(m[2]); }
    });
    core.forEach(c => { if (c.date) dates.push(String(c.date)); });
    episodic.forEach(e => { if (e.date) dates.push(String(e.date)); });
    peaks.forEach(p => { if (p.date) dates.push(String(p.date)); });
    if (dates.length === 0) return '';
    dates.sort();
    return `${dates[0]} 到 ${dates[dates.length - 1]}`;
}

async function _t66CollectInputData(contactId) {
    const cidStr = String(contactId);
    const cidNum = Number(contactId);
    const keys = !isNaN(cidNum) ? [cidStr, cidNum] : [cidStr];

    const consolidatedAll = await AppDB.consolidated_memories
        .where('contactId').anyOf(keys).toArray();
    consolidatedAll.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    const consolidated = _t66LayeredSample(consolidatedAll, _T66_CONSTANTS.INPUT_CONSOLIDATED_MAX);

    // T7.7 原则：排除 IF 线 / 眠梦（不污染关系叙事）
    const coreAllRaw = await AppDB.core_memories
        .where('contactId').anyOf(keys).toArray();
    const coreAll = coreAllRaw.filter(c =>
        !(Array.isArray(c.tags) && (c.tags.includes('IF线') || c.tags.includes('眠梦')))
    );
    coreAll.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
    const core = _t66LayeredSample(coreAll, _T66_CONSTANTS.INPUT_CORE_MAX);

    const episodicAll = await AppDB.memories
        .where('contactId').anyOf(keys)
        .filter(m => !m.archived
            && m.source !== 'ifline'
            && m.type !== 'dreamland_summary'
            && !(Array.isArray(m.tags) && (m.tags.includes('IF线') || m.tags.includes('眠梦'))))
        .toArray();
    episodicAll.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
    const episodic = _t66LayeredSample(episodicAll, _T66_CONSTANTS.INPUT_EPISODIC_MAX);

    const emotionalAll = await AppDB.emotional_memories
        .where('contactId').anyOf(keys)
        .filter(m => m.type === 'emotional_peak')
        .toArray();
    emotionalAll.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
    const peaks = _t66LayeredSample(emotionalAll, _T66_CONSTANTS.INPUT_PEAK_MAX);

    // 4 类 items 合并并按时间戳升序排序（保证 prompt "按时间升序" 注释成立）
    const items = [];
    consolidated.forEach(c => items.push({
        kind: 'concept',
        date: c.dateRange || '',
        summary: (c.summary || '').slice(0, 200),
        _ts: c.createdAt || 0
    }));
    core.forEach(c => items.push({
        kind: 'core',
        date: c.date || '',
        content: ((c.content || c.summary || '').toString()).slice(0, 150),
        _ts: new Date(c.date || '').getTime() || (c.createdAt || 0)
    }));
    episodic.forEach(e => items.push({
        kind: 'episodic',
        date: e.date || '',
        summary: (e.summary || '').slice(0, 100),
        mainTopic: e.mainTopic || '',
        emotionalTone: e.emotionalTone || '',
        _ts: e.timestamp || 0
    }));
    peaks.forEach(p => items.push({
        kind: 'peak',
        date: p.date || '',
        emotion: p.emotion || '',
        context: (p.context || '').slice(0, 100),
        _ts: new Date(p.date || '').getTime() || (p.id || 0)
    }));
    items.sort((a, b) => a._ts - b._ts);
    items.forEach(item => delete item._ts);

    return {
        items,
        counts: {
            consolidated: consolidated.length,
            core: core.length,
            episodic: episodic.length,
            peak: peaks.length
        },
        dateRange: _t66ComputeDateRange(consolidated, core, episodic, peaks)
    };
}

async function _t66CallAINarrative(items) {
    if (!Array.isArray(items) || items.length === 0) return null;
    const userPrompt = JSON.stringify(items);
    try {
        if (typeof window.callSecondaryAIAPI !== 'function') return null;
        const _systemPrompt = await window.getRemotePrompt('t66_narrative');
        const response = await window.callSecondaryAIAPI(
            userPrompt, [], null,
            _systemPrompt,
            _T66_CONSTANTS.AI_TEMPERATURE
        );
        if (!response) return null;
        let json = null;
        try { json = JSON.parse(response); }
        catch {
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

async function _t66SaveNarrative(contactId, payload, counts, dateRange) {
    if (!payload || typeof payload !== 'object') return false;
    const cidStr = String(contactId);
    // Fix 4.2: 用本地日期避免 UTC 时差导致跨天判定错误（与 episodic.date 命名一致）
    const today = typeof getLocalDateStr === 'function' ? getLocalDateStr(Date.now()) : new Date().toISOString().slice(0, 10);
    let writtenAny = false;

    // Fix 4.3: 先写 growth / reflection 子类，最后写 narrative
    // 保证 narrative 的 id 最大，getLatestSelfReflection 按 id 降序优先返回 narrative（主类）
    for (const subType of ['growth', 'reflection']) {
        const text = String(payload[subType] || '').trim();
        if (!text || text.length < 50) continue;
        const trimmed = text.length > _T66_CONSTANTS.NARRATIVE_MAX_LENGTH
            ? text.slice(0, _T66_CONSTANTS.NARRATIVE_MAX_LENGTH)
            : text;
        try {
            await AppDB.self_memories.add({
                contactId: cidStr,
                type: subType,
                content: trimmed,
                date: today,
                createdAt: Date.now()
            });
            writtenAny = true;
        } catch (e) {}
    }

    // narrative：主类，严格 150-300 字（最后写入保证 id 最大 → 读取优先级最高）
    const narrative = String(payload.narrative || '').trim();
    if (narrative && narrative.length >= _T66_CONSTANTS.NARRATIVE_MIN_LENGTH) {
        const trimmed = narrative.length > _T66_CONSTANTS.NARRATIVE_MAX_LENGTH
            ? narrative.slice(0, _T66_CONSTANTS.NARRATIVE_MAX_LENGTH)
            : narrative;
        try {
            await AppDB.self_memories.add({
                contactId: cidStr,
                type: 'narrative',
                content: trimmed,
                date: today,
                dateRange: dateRange || '',
                inputCounts: counts,
                createdAt: Date.now()
            });
            writtenAny = true;
        } catch (e) {}
    }

    return writtenAny;
}

async function generateNarrative(contactId, opts = {}) {
    if (!contactId) return null;
    const trigger = opts.trigger || 'manual';
    const stats = { trigger, narrativeWritten: false, narrativeLength: 0, counts: null, dateRange: '' };
    try {
        const data = await _t66CollectInputData(contactId);
        if (data.items.length === 0) {
            return stats;
        }
        stats.counts = data.counts;
        stats.dateRange = data.dateRange;
        const aiResult = await _t66CallAINarrative(data.items);
        if (aiResult) {
            const ok = await _t66SaveNarrative(contactId, aiResult, data.counts, data.dateRange);
            if (ok) {
                stats.narrativeWritten = true;
                stats.narrativeLength = String(aiResult.narrative || '').trim().length;
            }
        }
    } catch (e) {
    }
    return stats;
}

async function checkAndTrigger(contactId) {
    if (!contactId) return;
    try {
        const lastDate = localStorage.getItem(`t66_last_narrative_${contactId}`);
        const today = typeof getLocalDateStr === 'function' ? getLocalDateStr(Date.now()) : new Date().toISOString().slice(0, 10);
        if (lastDate === today) return;

        const cidStr = String(contactId);
        const cidNum = Number(contactId);
        const keys = !isNaN(cidNum) ? [cidStr, cidNum] : [cidStr];
        const totalEpisodic = await AppDB.memories
            .where('contactId').anyOf(keys)
            .count();
        if (totalEpisodic < _T66_CONSTANTS.THRESHOLD_TOTAL) return;

        localStorage.setItem(`t66_last_narrative_${contactId}`, today);
        await generateNarrative(contactId, { trigger: 'auto' });
    } catch (e) {
    }
}

window.MemoryNarrative = {
    generateNarrative,
    checkAndTrigger
};
