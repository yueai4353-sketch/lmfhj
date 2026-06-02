// memory-migration.js — v19 旧数据迁移（一次性执行，幂等）
// 对应规划：第十一章《迁移策略》、第八章 8.3《记忆强度的多因素初始化》

const MemoryMigration = {
    FLAG_KEY: 'memory_v19_migrated',
    FLAG_VERSION: 2,  // v1: 字段补齐+stability；v2: contactId 归一化为 String

    /**
     * 启动入口 —— 必须在 MemoryManager.init() 之前 await
     */
    async run() {
        try {
            // 等待数据库就绪
            if (window.AppDBReady) await window.AppDBReady;
            if (!window.AppDB) {
                return;
            }

            // 幂等检查
            const flag = await AppDB.appSettings.get(this.FLAG_KEY);
            if (flag && flag.value && flag.value.version >= this.FLAG_VERSION) {
                return;  // 已迁移，静默跳过
            }

            const t0 = performance.now();

            const stats = { total: 0, updated: 0, coreNominated: 0, normalized: 0 };

            // 单事务原子执行：数据更新 + flag 写入，任一失败全部回滚
            await AppDB.transaction('rw', AppDB.memories, AppDB.appSettings, async () => {
                await AppDB.memories.toCollection().modify(memory => {
                    stats.total++;

                    // 仅当字段未定义时才补齐（避免覆盖已迁移过的数据）
                    if (memory.recallCount === undefined)        memory.recallCount = 0;
                    if (memory.lastRecallTime === undefined)     memory.lastRecallTime = null;
                    if (memory.archived === undefined)           memory.archived = false;
                    if (memory.coreWorthy === undefined)         memory.coreWorthy = false;
                    if (memory.coreReason === undefined)         memory.coreReason = '';
                    if (memory.emotionalIntensity === undefined) memory.emotionalIntensity = 0;  // 诚实的"未知"
                    if (memory.entities === undefined)           memory.entities = [];
                    if (memory.partnerReaction === undefined)    memory.partnerReaction = '';
                    if (memory.myReaction === undefined)         memory.myReaction = '';
                    if (memory.unspoken === undefined)           memory.unspoken = '';
                    if (memory.sensoryDetails === undefined)     memory.sensoryDetails = '';
                    if (memory.emotionalSnapshot === undefined)  memory.emotionalSnapshot = null;
                    if (memory.corrections === undefined)        memory.corrections = [];
                    if (memory.reconsolidationLog === undefined) memory.reconsolidationLog = [];

                    // stability：使用旧数据专用算法（不臆造缺失字段）
                    if (memory.stability === undefined) {
                        memory.stability = MemoryMigration.calculateLegacyStability(memory);
                        stats.updated++;
                    }

                    // importance >= 8 自动标记为核心候选（待用户在 UI 中确认后转入 core_memories）
                    if ((memory.importance ?? 0) >= 8 && !memory.coreWorthy) {
                        memory.coreWorthy = true;
                        memory.coreReason = '历史高重要性记忆（importance ≥ 8）';
                        stats.coreNominated++;
                    }

                    // v2: contactId 归一化为 String（与读写双轨兼容）
                    if (memory.contactId !== undefined && memory.contactId !== null
                            && typeof memory.contactId !== 'string') {
                        memory.contactId = String(memory.contactId);
                        stats.normalized++;
                    }
                });

                // 写入迁移标记（同事务，保证原子）
                await AppDB.appSettings.put({
                    key: MemoryMigration.FLAG_KEY,
                    value: {
                        version: MemoryMigration.FLAG_VERSION,
                        migratedAt: Date.now(),
                        stats
                    }
                });
            });

            const cost = (performance.now() - t0).toFixed(1);
        } catch (err) {
            // 不抛出 —— 允许应用继续启动；下次启动会重试
        }
    },

    /**
     * 旧数据专用 stability 算法（诚实版）
     * 只使用旧记忆真实拥有的字段：importance / messageCount / tags / relationshipImpact / timestamp
     * 不使用旧数据不存在的字段：emotionalIntensity / stimulusTotal
     */
    calculateLegacyStability(memory) {
        let S = 2;  // 基础值（与新算法对齐）

        // 1. 重要性贡献（旧数据有此字段，0-10）
        S += (memory.importance ?? 5) * 0.5;

        // 2. 长对话贡献（旧数据有 messageCount）
        if ((memory.messageCount ?? 0) > 30) S += 2;

        // 3. 关系转折贡献（旧数据有 relationshipImpact，0-1）
        if ((memory.relationshipImpact ?? 0) > 0.7) S += 2;

        // 4. "第一次"加成（旧数据有 tags）
        if (Array.isArray(memory.tags) &&
            memory.tags.some(t => typeof t === 'string' && (t.includes('第一次') || t.includes('首次')))) {
            S += 3;
        }

        // 5. 时间客观衰减 —— 越老的记忆稳定性越低（物理规律，非主观）
        const ts = memory.timestamp ?? Date.now();
        const ageInDays = Math.max(0, (Date.now() - ts) / 86400000);
        const decay = Math.min(5, ageInDays * 0.05);  // 衰减上限 5
        S = Math.max(1, S - decay);

        // 6. 封顶 365（与 8.3 规划一致）
        return Math.min(365, S);
    },

    /**
     * 新记忆专用 stability 算法（严格按规划 8.3）
     * 供 T1.2 等新流程调用
     */
    calculateInitialStability(memory, context = null) {
        let S = 2;
        S += (memory.importance ?? 5) * 0.5;
        S += (memory.emotionalIntensity ?? 0) * 2;                     // 新记忆有真实浮点数
        S += ((memory.messageCount ?? 0) > 30 ? 2 : 0);
        S += ((context?.stimulusTotal ?? 0) > 80 ? 3 : 0);
        S += ((memory.relationshipImpact ?? 0) > 0.7 ? 2 : 0);
        if (Array.isArray(memory.tags) &&
            memory.tags.some(t => typeof t === 'string' && (t.includes('第一次') || t.includes('首次')))) {
            S += 3;
        }
        return Math.min(365, S);
    }
};

// 导出全局
window.MemoryMigration = MemoryMigration;
