// brain-compose.js — V14 方案 Phase 0a 核心
// 把状态向量翻译为自然语言 prompt 段（无祈使句、无行为指引、纯客观描述）
//
// 设计原则：
//   1) 仅描述「角色当前所处状态」，不指导「应该如何反应」
//   2) pickHeader 双策略：有 seed 时稳定 hash；无 seed 时类型名+日期 hash 实现日级轻轮换
//   3) 所有 render 方法对关键输入做空值兜底

const BrainVocab = {
    SECTION_HEADERS: {
        baseline:        ['潜意识感受', '心底默存', '此刻底色', '暗含的情绪'],
        dissonance:      ['内在感知', '与记忆的差异', '此刻的疑惑', '心里的不一致'],
        refractory:      ['情绪余波', '心境惯性', '此刻的疲惫', '余温'],
        temperatureGap:  ['记忆温差', '心里的落差', '不对等的印象'],
        trauma:          ['似曾相识', '过去的回响', '熟悉的反应'],
        avoidance:       ['不愿触碰', '心里的禁区', '想避开的'],
        proactiveRecall: ['可能浮现的回忆', '隐约的想起', '在脑海边缘'],
        expiringPlans:   ['临近的事', '快到的约定', '心里挂着的'],
        insideJokes:     ['共同的语言', '彼此的默契', '熟悉的说法'],
        distortionHint:  ['记忆的薄雾', '模糊的轮廓', '记不清的细节'],
        correctionHint:  ['可能记岔了', '不太确定', '记忆的偏差']
    },

    pickHeader(category, seed = '') {
        const pool = this.SECTION_HEADERS[category];
        if (!pool || pool.length === 0) return category;
        if (pool.length === 1) return pool[0];
        const dayKey = Math.floor(Date.now() / 86400000);
        const effSeed = seed ? String(seed) : `${category}_${dayKey}`;
        let h = 0;
        for (let i = 0; i < effSeed.length; i++) {
            h = (h * 31 + effSeed.charCodeAt(i)) & 0x7fffffff;
        }
        return pool[h % pool.length];
    }
};

const BrainCompose = {
    renderBaselineState(state, contactId = '') {
        if (!state || !state.signals) return '';
        const s = state.signals;
        const lines = [];
        if (s.trust > 0.7)      lines.push(`·对ta的信任：${BrainState.toSemanticLabel(s.trust)}`);
        if (s.warmth > 0.8)     lines.push(`·相处的温度：${BrainState.toSemanticLabel(s.warmth)}`);
        if (s.pain > 0.3)       lines.push(`·心底的痛感：${BrainState.toSemanticLabel(s.pain)}`);
        if (s.security > 0.6 && s.dependence > 0.4) {
            lines.push(`·依存度：${BrainState.toSemanticLabel(s.dependence)}`);
        }
        if (s.admiration > 0.5) lines.push(`·欣赏：${BrainState.toSemanticLabel(s.admiration)}`);
        if (lines.length === 0) return '';
        const header = BrainVocab.pickHeader('baseline', contactId);
        return `【${header}】\n${lines.join('\n')}`;
    },

    renderDissonance({ factValue = '', confidence = 0.5, contradictionCount = 0, contactId = '' } = {}) {
        const fv = String(factValue || '').trim();
        if (!fv) return '';
        const header = BrainVocab.pickHeader('dissonance', contactId ? `${contactId}_dis` : '');
        const conf = BrainState.toSemanticLabel(confidence, 0.5, 0.8);
        const histPart = contradictionCount > 0
            ? `·同类已矛盾 ${contradictionCount} 次`
            : '·首次冲突';
        return `【${header}】
·与你记得的<${fv}>不符
·你对此事的确信度：${conf}
${histPart}`;
    },

    renderRefractory({ minutesSince = 0, label = '', contactId = '' } = {}) {
        const header = BrainVocab.pickHeader('refractory', contactId ? `${contactId}_ref` : '');
        const m = Math.max(0, Math.round(Number(minutesSince) || 0));
        const ago = m > 0 ? `${m} 分钟前` : '不久前';
        const labelPart = label ? `[${label}]` : '';
        return `【${header}】
·${ago}经历过强烈情绪${labelPart}
·当前处于回落期`;
    },

    renderTemperatureGap({ contentHint = '', importance = 0, contactId = '' } = {}) {
        const ch = String(contentHint || '').trim();
        if (!ch) return '';
        const header = BrainVocab.pickHeader('temperatureGap', contactId ? `${contactId}_tg` : '');
        const imp = BrainState.importanceLabel(importance);
        return `【${header}】
·对方似乎已不记得：${ch}
·而这件事对你而言：${imp}`;
    },

    renderTrauma({ contactId = '' } = {}) {
        const header = BrainVocab.pickHeader('trauma', contactId ? `${contactId}_tr` : '');
        return `【${header}】
·对方刚才的话触发了你过去类似经历的记忆
·此刻的情绪不只来自这一句话`;
    },

    renderAvoidance({ contactId = '' } = {}) {
        const header = BrainVocab.pickHeader('avoidance', contactId ? `${contactId}_av` : '');
        return `【${header}】
·这是一段你不太愿意展开的经历`;
    },

    renderSecondOrder(dates = [], topic = '', contactId = '') {
        if (!Array.isArray(dates) || dates.length === 0) return '';
        const dateStr = dates.join('、');
        const t = String(topic || '').trim();
        const topicPart = t ? `·${t}相关时常浮现` : '';
        return `【也曾在 ${dateStr} 想起过${topicPart}】`;
    },

    renderInsideJokesHeader(contactId = '') {
        const header = BrainVocab.pickHeader('insideJokes', contactId ? `${contactId}_ij` : '');
        return `【${header}】（你们之间已确立的惯用表达）`;
    },

    renderDistortionHint(contactId = '') {
        const header = BrainVocab.pickHeader('distortionHint', contactId ? `${contactId}_dh` : '');
        return `【${header}】
·上方带【模糊】或【隐约印象】标记的记忆细节已不清
·时间、地点、人物可能记岔`;
    },

    renderCorrectionHint(contactId = '') {
        const header = BrainVocab.pickHeader('correctionHint', contactId ? `${contactId}_ch` : '');
        return `\n\n【${header}】
·上一条回复中可能含不准确的回忆
·若对方此刻在纠正 → 回复末尾需含 [MEMORY_CORRECTED]（系统标记）
·若对方只是闲聊或反讽 → 无需此标记`;
    },

    composeRecallLine(kind, content) {
        const c = String(content || '').trim();
        if (!c) return '';
        switch (kind) {
            case 'anniversary':   return `·相识第 ${c} 天（纪念日）`;
            case 'ritual':        return `·今日是 ${c}`;
            case 'lastYearToday': return `·去年今日的画面：${c}`;
            case 'oldTopic':      return `·近 30 天未触及的旧话题：${c}`;
            case 'randomCore':    return `·脑海里浮起一个画面：${c}`;
            default:              return `·${c}`;
        }
    },

    recallHeader(contactId = '') {
        const header = BrainVocab.pickHeader('proactiveRecall', contactId ? `${contactId}_pr` : '');
        return `【${header}】`;
    },

    expiringHeader(contactId = '') {
        const header = BrainVocab.pickHeader('expiringPlans', contactId ? `${contactId}_ep` : '');
        return `【${header}】`;
    }
};

window.BrainVocab = BrainVocab;
window.BrainCompose = BrainCompose;
