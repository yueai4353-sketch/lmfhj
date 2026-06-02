// brain-state.js — V14 方案 Phase 0a 核心工具
// 把记忆/事实/触发事件转换为「客观状态向量」（不含祈使句）
//
// 仅含 Phase 1 真实需要的 3 个方法，遵循 KISS 与 YAGNI 原则
// Phase 2+ 需要的 forEpisodic / forSemantic / formatAge 等延后到 Phase 0b 添加

const BrainState = {
    /**
     * Baseline → 状态向量
     */
    forBaseline(baseline) {
        if (!baseline) return null;
        const clip = v => Math.max(0, Math.min(1, Number(v) || 0));
        return {
            type: 'baseline',
            signals: {
                trust:      clip(baseline.trust),
                warmth:     clip(baseline.warmth),
                pain:       clip(baseline.pain),
                security:   clip(baseline.security),
                dependence: clip(baseline.dependence),
                admiration: clip(baseline.admiration)
            }
        };
    },

    /**
     * 数值 → 语义标签（低/中/高）
     */
    toSemanticLabel(value, low = 0.3, high = 0.7) {
        const v = Number(value) || 0;
        if (v < low) return '低';
        if (v > high) return '高';
        return '中';
    },

    /**
     * importance(1-10) → 强度标签（纯磁性，无评判）
     */
    importanceLabel(importance) {
        const i = Number(importance) || 0;
        if (i >= 8) return '高';
        if (i >= 5) return '中';
        return '低';
    }
};

window.BrainState = BrainState;
