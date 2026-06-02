// 记忆App管理器

// T7.7 — 多批 AI 深度回溯常量
const T77_BATCH_SIZE = 20;

// 真实记忆判断（排除 IF 线 / 眠梦：本质不是真实关系记忆，永远只属于 episodic 分类）
// 三层识别：source / type / tags（兼容不同写入路径）
function _t77IsRealMemory(m) {
    if (!m) return false;
    if (m.source === 'ifline') return false;
    if (m.type === 'dreamland_summary') return false;
    if (Array.isArray(m.tags) && (m.tags.includes('IF线') || m.tags.includes('眠梦'))) return false;
    return true;
}

// T7.7 深度分析提示词与全局情绪模式提示词由后端 /.netlify/functions/get-prompt 提供

const MemoryManager = {
    currentContactId: null,
    currentDate: null,

    init() {
        this.bindEvents();
    },

    bindEvents() {
        // 搜索框事件
        const searchInput = document.getElementById('memory-search-input');
        if (searchInput) {
            searchInput.addEventListener('input', (e) => {
                this.searchContacts(e.target.value);
            });
        }

        // 监听 storage 事件（跨标签页同步）
        window.addEventListener('storage', (e) => {
            if (e.key === 'wechat_contacts') {
                this.renderContactCards();
            }
        });
    },

    show() {
        const page = document.getElementById('memory');
        if (page) {
            // 页面激活由script.js统一处理，这里只负责渲染内容
            this.renderContactCards();
            vibrate();
        }
    },

    hide() {
        const page = document.getElementById('memory');
        if (page) {
            page.classList.remove('active');
        }
    },

    async renderContactCards() {
        const container = document.getElementById('memory-contacts-grid');
        if (!container) return;

        const contacts = await AppDB.contacts.toArray();

        if (contacts.length === 0) {
            container.innerHTML = `
                <div class="memory-empty">
                    <div class="empty-icon">💭</div>
                    <p>暂无联系人</p>
                    <p class="empty-hint">前往「遇见」创建人设后添加好友</p>
                </div>
            `;
            return;
        }

        container.innerHTML = contacts.map((contact, index) => {
            const persona = contact.persona || {};
            const detailedBio = persona.detailedBio || {};

            // 获取真实姓名（优先级：detailedBio.name > persona.name > contact.nickname > contact.name）
            const realName = detailedBio.name || persona.name || contact.nickname || contact.name || '未知';

            // 获取年龄和性别（兼容 detailedBio 嵌套结构与 persona 扁平结构）
            const age = detailedBio.age || persona.age || '未知';
            const gender = detailedBio.gender || persona.gender || '未知';

            return `
                <div class="memory-contact-card" data-contact-id="${contact.id}" onclick="MemoryManager.openMemoryDetail(${contact.id})">
                    <div class="card-content">
                        <div class="contact-name">${realName}</div>
                        <div class="contact-meta">${age}岁 · ${gender}</div>
                    </div>
                </div>
            `;
        }).join('');
    },

    async searchContacts(keyword) {
        if (!keyword || keyword.trim() === '') {
            this.renderContactCards();
            return;
        }

        const container = document.getElementById('memory-contacts-grid');
        if (!container) return;

        const contacts = await AppDB.contacts.toArray();
        const filteredContacts = contacts.filter(contact => {
            const persona = contact.persona || {};
            const detailedBio = persona.detailedBio || {};
            const realName = detailedBio.name || persona.name || contact.nickname || contact.name || '';
            return realName.toLowerCase().includes(keyword.toLowerCase());
        });

        if (filteredContacts.length === 0) {
            container.innerHTML = `
                <div class="memory-empty">
                    <div class="empty-icon">🔍</div>
                    <p>未找到匹配的联系人</p>
                </div>
            `;
            return;
        }

        // 渲染搜索结果（使用相同的渲染逻辑）
        container.innerHTML = filteredContacts.map((contact, index) => {
            const persona = contact.persona || {};
            const detailedBio = persona.detailedBio || {};
            const realName = detailedBio.name || persona.name || contact.nickname || contact.name || '未知';
            const age = detailedBio.age || persona.age || '未知';
            const gender = detailedBio.gender || persona.gender || '未知';

            return `
                <div class="memory-contact-card" data-contact-id="${contact.id}" onclick="MemoryManager.openMemoryDetail(${contact.id})">
                    <div class="card-content">
                        <div class="contact-name">${realName}</div>
                        <div class="contact-meta">${age}岁 · ${gender}</div>
                    </div>
                </div>
            `;
        }).join('');
    },

    async openMemoryDetail(contactId) {
        this.currentContactId = contactId;

        const contact = await AppDB.contacts.get(contactId);

        if (!contact) {
            alert('未找到该联系人');
            return;
        }

        const detailPage = document.getElementById('memory-detail');
        if (!detailPage) return;

        const persona = contact.persona || {};
        const detailedBio = persona.detailedBio || {};
        const realName = detailedBio.name || persona.name || contact.nickname || contact.name || '未知';
        const age = detailedBio.age || persona.age || '未知';
        const gender = detailedBio.gender || persona.gender || '未知';

        // 设置联系人信息
        const detailName = document.getElementById('memory-detail-name');
        const detailMeta = document.getElementById('memory-detail-meta');

        if (detailName) detailName.textContent = realName;
        if (detailMeta) detailMeta.textContent = `${age}岁 · ${gender}`;

        // 更新记忆海统计信息
        await this.updateMemorySeaStats(contactId);

        // 更新形象库统计
        if (window.DesktopPetManager) DesktopPetManager.updateGalleryStats(contactId);

        // 更新 char 相册统计
        if (window.CharAlbumManager && typeof CharAlbumManager.updateAlbumStats === 'function') {
            CharAlbumManager.updateAlbumStats(contactId).catch(() => {});
        }

        // 显示详情页
        detailPage.classList.add('active');
        NavigationManager.push('memory-detail');
        vibrate();
    },

    async updateMemorySeaStats(contactId) {
        // 【类型兼容】String 优先（迁移后规范），Number 兜底兼容历史脏数据
        const contactIdStr = String(contactId);
        const contactIdNum = typeof contactId === 'number' ? contactId : parseInt(contactId);
        const queries = [AppDB.memories.where('contactId').equals(contactIdStr).toArray()];
        if (!isNaN(contactIdNum)) {
            queries.push(AppDB.memories.where('contactId').equals(contactIdNum).toArray());
        }
        const results = await Promise.all(queries);
        const memoryMap = new Map();
        results.flat().forEach(m => memoryMap.set(m.id, m));
        const memories = Array.from(memoryMap.values());

        const statsEl = document.getElementById('memory-sea-stats');
        if (!statsEl) return;

        if (memories.length === 0) {
            statsEl.textContent = '暂无记忆';
            return;
        }

        // 统计天数跨度
        const dates = memories.map(m => m.timestamp);
        const earliest = Math.min(...dates);
        const latest = Math.max(...dates);
        const daysSpan = Math.ceil((latest - earliest) / (1000 * 60 * 60 * 24));

        // 计算平均重要性
        const avgImportance = (memories.reduce((sum, m) => sum + (m.importance || 5), 0) / memories.length).toFixed(1);

        statsEl.textContent = `${memories.length}条记忆${daysSpan > 0 ? ` · ${daysSpan}天` : ''} · 均重${avgImportance}`;
    },

    async openMemorySea() {
        if (!this.currentContactId) return;

        const seaPage = document.getElementById('memory-sea');
        if (!seaPage) return;

        // T7.1: 并行加载 5 层数字 + 情绪底色雷达图
        await Promise.all([
            this.updateLayerCounts(this.currentContactId),
            this.updateBaselineRadar(this.currentContactId)
        ]);

        seaPage.classList.add('active');
        NavigationManager.push('memory-sea');
        vibrate();
    },

    hideMemorySea() {
        const seaPage = document.getElementById('memory-sea');
        if (seaPage) {
            seaPage.classList.remove('active');
            NavigationManager.pop();
        }
    },

    // ==================== T7.1 §11B 五层入口 + 情绪底色 ====================

    async updateLayerCounts(contactId) {
        try {
            const cidStr = String(contactId);
            const cidNum = typeof contactId === 'number' ? contactId : parseInt(contactId);
            const keys = !isNaN(cidNum) ? [cidStr, cidNum] : [cidStr];

            const [coreAll, semanticCnt, emotionalCnt, selfCnt, episodicAll] = await Promise.all([
                AppDB.core_memories.where('contactId').anyOf(keys).toArray(),
                AppDB.semantic_memories.where('contactId').anyOf(keys).count(),
                AppDB.emotional_memories.where('contactId').anyOf(keys).count(),
                AppDB.self_memories.where('contactId').anyOf(keys).count(),
                AppDB.memories.where('contactId').anyOf(keys).toArray()
            ]);
            // 排除 IF 线 / 眠梦标记的核心记忆（这两类应仅是情节）
            const coreCnt = coreAll.filter(c =>
                !(Array.isArray(c.tags) && (c.tags.includes('IF线') || c.tags.includes('眠梦')))
            ).length;
            const episodicCnt = episodicAll.filter(m => !m.archived).length;

            const setEl = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
            setEl('t71-count-core', coreCnt);
            setEl('t71-count-episodic', episodicCnt);
            setEl('t71-count-semantic', semanticCnt);
            setEl('t71-count-emotional', emotionalCnt);
            setEl('t71-count-self', selfCnt);
        } catch (e) {
        }
    },

    async updateBaselineRadar(contactId) {
        try {
            const container = document.getElementById('t71-baseline-body');
            if (!container) return;

            const baseline = (typeof window.getEmotionalBaseline === 'function')
                ? await window.getEmotionalBaseline(contactId)
                : null;

            if (!baseline) {
                container.innerHTML = '<div class="t71-baseline-empty">关系还在初步建立</div>';
                return;
            }

            const dims = ['trust', 'warmth', 'security', 'dependence', 'admiration', 'pain'];
            const labels = ['信任', '温暖', '安全', '依赖', '敬佩', '痛感'];
            const vals = dims.map(d => Math.max(-1, Math.min(1, Number(baseline[d]) || 0)));

            const cx = 120, cy = 120, R = 78;
            const angles = [0, 1, 2, 3, 4, 5].map(i => (i * 60 - 90) * Math.PI / 180);

            // 顶点位置：|val| × R（与 spec §11B 示例数字一致）
            const points = vals.map((v, i) => {
                const r = Math.abs(v) * R;
                return { x: cx + r * Math.cos(angles[i]), y: cy + r * Math.sin(angles[i]) };
            });
            const polygonStr = points.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

            const gridLayers = [0.25, 0.5, 0.75, 1.0].map(scale => {
                const pts = angles.map(a => `${(cx + scale * R * Math.cos(a)).toFixed(1)},${(cy + scale * R * Math.sin(a)).toFixed(1)}`).join(' ');
                return `<polygon class="t71-radar-grid" points="${pts}"/>`;
            }).join('');

            const axisLines = angles.map(a => {
                const x2 = cx + R * Math.cos(a), y2 = cy + R * Math.sin(a);
                return `<line class="t71-radar-axis" x1="${cx}" y1="${cy}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
            }).join('');

            const labelStr = angles.map((a, i) => {
                const lr = R + 16;
                const lx = cx + lr * Math.cos(a);
                const ly = cy + lr * Math.sin(a);
                return `<text class="t71-radar-label" x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" dominant-baseline="middle">${labels[i]}</text>`;
            }).join('');

            const vertices = points.map(p => `<circle class="t71-radar-vertex" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3"/>`).join('');

            const valueCells = vals.map((v, i) => {
                const pct = Math.round(Math.abs(v) * 100);
                const sign = v >= 0 ? '+' : '-';
                return `<div class="t71-value-cell"><span class="t71-value-label">${labels[i]}</span><span class="t71-value-num">${sign}${pct}%</span></div>`;
            }).join('');

            container.innerHTML = `
                <svg class="t71-radar-svg" viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg">
                    ${gridLayers}
                    ${axisLines}
                    <polygon class="t71-radar-polygon" points="${polygonStr}"/>
                    ${vertices}
                    ${labelStr}
                </svg>
                <div class="t71-baseline-values">${valueCells}</div>
            `;
        } catch (e) {
        }
    },

    openLayer(layerType) {
        if (layerType === 'core') {
            this.openCoreList(this.currentContactId);
            return;
        }
        if (layerType === 'episodic') {
            this.openEpisodicDates(this.currentContactId);
            return;
        }
        if (layerType === 'semantic') {
            this.openSemanticCategories(this.currentContactId);
            return;
        }
        if (layerType === 'emotional') {
            this.openEmotionalTypes(this.currentContactId);
            return;
        }
        if (layerType === 'self') {
            this.openSelfTypes(this.currentContactId);
            return;
        }
        // T7.6 关系时间线 + 记忆设置
    },

    async openTimeline() {
        if (!this.currentContactId) return;
        const page = document.getElementById('memory-timeline');
        if (!page) return;
        await this._t76LoadAndDraw(this.currentContactId);
        page.classList.add('active');
        NavigationManager.push('memory-timeline');
        vibrate();
    },

    hideTimeline() {
        const page = document.getElementById('memory-timeline');
        if (page) {
            page.classList.remove('active');
            NavigationManager.pop();
        }
    },

    async openSettings() {
        if (!this.currentContactId) return;
        const page = document.getElementById('memory-settings');
        if (!page) return;

        // 读取并显示上次回溯结果（含 partial 标记）
        const cidStr = String(this.currentContactId);
        const statusEl = document.getElementById('t77-retrace-status');
        if (statusEl) {
            try {
                const meta = (await AppDB.appSettings.get(`t77_retrace_meta_${cidStr}`))?.value;
                if (meta && meta.timestamp) {
                    const ago = this._formatTimeAgo(Date.now() - meta.timestamp);
                    const r = meta.result || {};
                    const emoTotal = (r.peak || 0) + (r.assoc || 0) + (r.pattern || 0);
                    const partialNote = meta.partial ? '（部分失败）' : '';
                    statusEl.textContent = `${ago}回溯${partialNote} · 核心+${r.core ?? 0} 语义+${r.semantic ?? 0} 情感+${emoTotal} 叙事${r.narrative ? '✓' : '×'}`;
                } else {
                    statusEl.textContent = '从未回溯';
                }
            } catch {
                statusEl.textContent = '从未回溯';
            }
        }

        page.classList.add('active');
        NavigationManager.push('memory-settings');
        vibrate();
    },

    hideSettings() {
        const page = document.getElementById('memory-settings');
        if (page) {
            page.classList.remove('active');
            NavigationManager.pop();
        }
    },

    // 时间相对格式化（用于 retrace meta 状态显示）
    _formatTimeAgo(ms) {
        if (!ms || ms < 0) return '刚刚';
        const min = Math.floor(ms / 60000);
        if (min < 1) return '刚刚';
        if (min < 60) return `${min}分钟前`;
        const hr = Math.floor(min / 60);
        if (hr < 24) return `${hr}小时前`;
        const day = Math.floor(hr / 24);
        if (day < 30) return `${day}天前`;
        const month = Math.floor(day / 30);
        if (month < 12) return `${month}个月前`;
        const year = Math.floor(day / 365);
        return `${year}年前`;
    },

    // T7.7 — 旧数据一键 AI 回溯
    // T7.7 — 旧数据一键 AI 深度回溯（多批分析 + 防 race + 防双计数 + 防重复 + 排除 IF线/眠梦）
    async retraceOldMemoriesWithAI() {
        if (this._t77Running) {
            if (window.showToast) showToast('回溯进行中，请稍候');
            return;
        }

        const contactId = this.currentContactId;
        if (!contactId) return;

        this._t77Running = true;

        const cidStr = String(contactId);
        let btn = null;
        let statusEl = null;
        let confirmed = false;
        let coveredMaxTs = 0;
        let newNarrativeId = null;
        let stageError = null;
        let failedBatches = 0;
        let failedMemIds = [];
        let retryFailedOnly = false;
        let patternFailed = false;
        let priorMeta = null;
        let beforeNar = 0;
        const result = { core: 0, peak: 0, semantic: 0, assoc: 0, pattern: 0, narrative: false };

        try {
            const allMems = await AppDB.memories.where('contactId').equals(cidStr).toArray();
            const activeMems = allMems.filter(m =>
                !m.archived && m.summary && String(m.summary).trim() && _t77IsRealMemory(m)
            );
            const epCount = activeMems.length;
            if (epCount === 0) {
                if (window.showToast) showToast('没有可回溯的记忆');
                return;
            }
            coveredMaxTs = activeMems.reduce((max, m) => Math.max(max, m.timestamp || 0), 0);

            const batchCount = Math.ceil(epCount / T77_BATCH_SIZE);

            priorMeta = (await AppDB.appSettings.get(`t77_retrace_meta_${cidStr}`))?.value;

            // 检测上次失败批次，提供补齐选项
            if (priorMeta?.failedMemIds && Array.isArray(priorMeta.failedMemIds) && priorMeta.failedMemIds.length > 0) {
                const remainingFailed = activeMems.filter(m => priorMeta.failedMemIds.includes(m.id)).length;
                if (remainingFailed > 0) {
                    if (confirm(`上次回溯有 ${remainingFailed} 条记忆失败未处理。\n\n仅补齐这些失败记忆？\n（确定 = 补齐 ${remainingFailed} 条，约 ${Math.ceil(remainingFailed / T77_BATCH_SIZE)} 次 AI 调用，跳过情绪模式和叙事）\n（取消 = 进入完整回溯流程）`)) {
                        retryFailedOnly = true;
                    }
                }
            }

            let warningExtra = '';
            if (priorMeta && priorMeta.timestamp) {
                const elapsed = Date.now() - priorMeta.timestamp;
                const newCount = activeMems.filter(m => (m.timestamp || 0) > (priorMeta.coveredMaxTs || 0)).length;
                if (newCount === 0) {
                    warningExtra = `\n\n⚠️ 上次回溯于 ${this._formatTimeAgo(elapsed)}，自此无新记忆。\n再次回溯将重复消耗 token 并替换上次的关系叙事。`;
                } else {
                    warningExtra = `\n\n📌 上次回溯于 ${this._formatTimeAgo(elapsed)}，新增 ${newCount} 条记忆。`;
                }
            }

            const targetMems = retryFailedOnly
                ? activeMems.filter(m => priorMeta.failedMemIds.includes(m.id))
                : activeMems;
            const targetCount = targetMems.length;
            const targetBatchCount = Math.ceil(targetCount / T77_BATCH_SIZE);

            const confirmText = retryFailedOnly
                ? `将补齐 ${targetCount} 条失败记忆，约 ${targetBatchCount} 次 AI 调用\n（仅重试深度分析，不重跑情绪模式和叙事）\n\n是否继续？`
                : `将分析 ${epCount} 条情节记忆，约 ${batchCount + 2} 次 AI 调用\n（深度分析 ${batchCount} 批 + 情绪模式分析 1 次 + 关系叙事 1 次）\n此操作消耗较多 token，请耐心等待${warningExtra}\n\n是否继续？`;

            if (!confirm(confirmText)) {
                return;
            }
            confirmed = true;
            vibrate();

            statusEl = document.getElementById('t77-retrace-status');
            btn = document.getElementById('t77-retrace-btn');
            if (btn) btn.disabled = true;
            if (statusEl) statusEl.textContent = '回溯中...';

            beforeNar = await AppDB.self_memories
                .where('contactId').equals(cidStr)
                .filter(m => m.type === 'narrative')
                .count();

            // ===== Stage 1: 多批 AI 深度分析 =====
            const sortedActiveMems = targetMems.slice().sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
            const batches = [];
            for (let i = 0; i < sortedActiveMems.length; i += T77_BATCH_SIZE) {
                batches.push(sortedActiveMems.slice(i, i + T77_BATCH_SIZE));
            }

            const _t77DeepPrompt = await window.getRemotePrompt('t77_deep');

            for (let b = 0; b < batches.length; b++) {
                if (this.currentContactId === contactId && statusEl) {
                    statusEl.textContent = `深度分析 ${b+1}/${batches.length}...`;
                }

                const batch = batches[b];
                const inputData = batch.map(m => ({
                    id: m.id,
                    date: m.date,
                    summary: m.summary || '',
                    importance: m.importance || 0,
                    emotionalTone: m.emotionalTone || ''
                }));

                let json = null;
                for (let attempt = 0; attempt < 2; attempt++) {
                    try {
                        if (typeof window.callSecondaryAIAPI !== 'function') break;
                        const response = await window.callSecondaryAIAPI(
                            JSON.stringify(inputData), [], null,
                            _t77DeepPrompt, 0.3
                        );
                        let parsed = null;
                        if (response) {
                            try { parsed = JSON.parse(response); }
                            catch {
                                const matched = response.match(/\{[\s\S]*\}/);
                                if (matched) try { parsed = JSON.parse(matched[0]); } catch {}
                            }
                        }
                        if (parsed?.memories && Array.isArray(parsed.memories)) {
                            json = parsed; break;
                        }
                    } catch (e) {
                    }
                }
                if (!json) {
                    failedBatches++;
                    failedMemIds.push(...batch.map(m => m.id));
                    continue;
                }

                const batchIdSet = new Set(batch.map(m => Number(m.id)));
                for (const item of json.memories) {
                    const itemId = Number(item.id);
                    if (!Number.isFinite(itemId) || !batchIdSet.has(itemId)) continue;
                    const mem = batch.find(m => Number(m.id) === itemId);
                    if (!mem) continue;

                    const ep = item.episodic || {};
                    const cn = item.core_nomination;
                    const snap = item.emotional_snapshot;

                    const updates = { updatedAt: Date.now() };

                    // 11 episodic 字段：AI 提供非空才覆盖
                    if (Array.isArray(ep.keywords) && ep.keywords.length > 0) updates.keywords = ep.keywords;
                    if (Array.isArray(ep.entities) && ep.entities.length > 0) updates.entities = ep.entities;
                    if (typeof ep.mainTopic === 'string' && ep.mainTopic.trim()) updates.mainTopic = ep.mainTopic;
                    if (typeof ep.emotionalTone === 'string' && ep.emotionalTone.trim()) updates.emotionalTone = ep.emotionalTone;
                    if (typeof ep.emotionalIntensity === 'number' && ep.emotionalIntensity > 0) updates.emotionalIntensity = ep.emotionalIntensity;
                    if (Array.isArray(ep.tags) && ep.tags.length > 0) updates.tags = ep.tags;
                    if (typeof ep.relationshipImpact === 'number' && ep.relationshipImpact !== 0) updates.relationshipImpact = ep.relationshipImpact;
                    if (typeof ep.partnerReaction === 'string' && ep.partnerReaction.trim()) updates.partnerReaction = ep.partnerReaction;
                    if (typeof ep.myReaction === 'string' && ep.myReaction.trim()) updates.myReaction = ep.myReaction;
                    if (typeof ep.unspoken === 'string' && ep.unspoken.trim()) updates.unspoken = ep.unspoken;
                    if (typeof ep.sensoryDetails === 'string' && ep.sensoryDetails.trim()) updates.sensoryDetails = ep.sensoryDetails;

                    // emotionalSnapshot：仅 hasContent 才覆盖；T4.1 baseline 仅当之前 toward_partner 为空才调
                    const snapHasContent = snap && (
                        (typeof snap.valence === 'number' && snap.valence !== 0) ||
                        (typeof snap.arousal === 'number' && snap.arousal !== 0) ||
                        (snap.dominant_emotion && String(snap.dominant_emotion).trim()) ||
                        (snap.toward_partner && String(snap.toward_partner).trim())
                    );
                    if (snapHasContent) {
                        updates.emotionalSnapshot = snap;
                        const oldTowardPartner = mem.emotionalSnapshot?.toward_partner;
                        const newTowardPartner = snap.toward_partner;
                        if (!oldTowardPartner && newTowardPartner) {
                            try { await window.updateBaselineFromMemory(contactId, snap, mem.date); }
                            catch (e) {}
                        }
                    }

                    // coreWorthy 双轨：AI 提名优先，否则 importance≥8 兜底
                    const importanceHigh = (Number(mem.importance) || 0) >= 8;
                    const aiNominated = cn?.worthy === true && cn.reason && String(cn.reason).trim();

                    if (aiNominated) {
                        const aiReason = String(cn.reason);
                        try {
                            const coreResult = await CoreMemoryManager.add({
                                contactId: cidStr,
                                originalMemoryId: mem.id,
                                content: mem.summary,
                                reason: aiReason,
                                emotion: ep.emotionalTone || mem.emotionalTone || '',
                                date: mem.date,
                                timeSpan: mem.timeSpan || '',
                                startTime: mem.startTime || '',
                                endTime: mem.endTime || '',
                                source: 'retrace_ai_nominated',
                                tags: ep.tags || mem.tags || []
                            });
                            if (coreResult && (coreResult.success || coreResult.reason === 'duplicate')) {
                                if (!mem.coreWorthy) updates.coreWorthy = true;
                                updates.coreReason = aiReason;
                                if (coreResult.success) result.core++;
                            }
                        } catch (e) {}
                    } else if (!mem.coreWorthy && importanceHigh) {
                        const fallbackReason = '回溯：重要度高';
                        try {
                            const coreResult = await CoreMemoryManager.add({
                                contactId: cidStr,
                                originalMemoryId: mem.id,
                                content: mem.summary,
                                reason: fallbackReason,
                                emotion: ep.emotionalTone || mem.emotionalTone || '',
                                date: mem.date,
                                timeSpan: mem.timeSpan || '',
                                startTime: mem.startTime || '',
                                endTime: mem.endTime || '',
                                source: 'auto_promoted',
                                tags: ep.tags || mem.tags || []
                            });
                            if (coreResult && (coreResult.success || coreResult.reason === 'duplicate')) {
                                updates.coreWorthy = true;
                                updates.coreReason = fallbackReason;
                                if (coreResult.success) result.core++;
                            }
                        } catch (_) {}
                    }

                    // 应用 episodic updates
                    if (Object.keys(updates).length > 1) {
                        try { await AppDB.memories.update(mem.id, updates); }
                        catch (e) {}
                    }

                    // semantic_extractions 写入
                    for (const ext of item.semantic_extractions || []) {
                        if (!ext.key || !ext.value) continue;

                        let existing = await AppDB.semantic_memories
                            .where('[contactId+key]').equals([cidStr, ext.key]).first();
                        if (!existing) {
                            const cidNum = Number(contactId);
                            if (!isNaN(cidNum) && cidStr !== String(cidNum)) {
                                existing = await AppDB.semantic_memories
                                    .where('[contactId+key]').equals([cidNum, ext.key]).first();
                            }
                        }

                        if (existing) {
                            const sourceIds = Array.isArray(existing.sourceMemoryIds) ? existing.sourceMemoryIds.slice() : [];
                            if (!sourceIds.includes(mem.id)) {
                                sourceIds.push(mem.id);
                                const prevLast = existing.lastSourceDate || existing.sourceDate || '';
                                const newLastSourceDate = (mem.date && mem.date > prevLast) ? mem.date : prevLast;
                                try {
                                    await AppDB.semantic_memories.update(existing.id, {
                                        sourceMemoryIds: sourceIds,
                                        lastSourceDate: newLastSourceDate,
                                        updatedAt: Date.now()
                                    });
                                } catch (e) {}
                            }
                            continue;
                        }

                        try {
                            const semRecord = {
                                contactId: cidStr,
                                category: ext.category || 'fact',
                                subject: ext.subject || 'partner',
                                key: ext.key,
                                value: ext.value,
                                content: ext.value,
                                source: ext.source || 'inferred',
                                sourceDate: mem.date,
                                lastSourceDate: mem.date,
                                confidence: typeof ext.confidence === 'number' ? ext.confidence : 0.7,
                                emotionalWeight: typeof ext.emotionalWeight === 'number' ? ext.emotionalWeight : 0,
                                sourceMemoryIds: [mem.id],
                                createdAt: Date.now(),
                                updatedAt: Date.now()
                            };
                            if (semRecord.category === 'plan') {
                                if (ext.status) semRecord.status = ext.status;
                                if (ext.deadline) semRecord.deadline = ext.deadline;
                                if (typeof ext.excitement === 'number') semRecord.excitement = ext.excitement;
                                if (ext.mentionedDate) semRecord.mentionedDate = ext.mentionedDate;
                            }
                            if (semRecord.category === 'ritual') {
                                if (ext.datePattern) semRecord.datePattern = ext.datePattern;
                                if (typeof ext.dateMonth === 'number') semRecord.dateMonth = ext.dateMonth;
                                if (typeof ext.dateDay === 'number') semRecord.dateDay = ext.dateDay;
                                if (typeof ext.dateWeekday === 'number') semRecord.dateWeekday = ext.dateWeekday;
                                if (ext.meaning) semRecord.meaning = ext.meaning;
                                if (ext.firstOccurrence) semRecord.firstOccurrence = ext.firstOccurrence;
                                if (typeof ext.significance === 'number') semRecord.significance = ext.significance;
                                if (ext.traditions) semRecord.traditions = ext.traditions;
                            }
                            await AppDB.semantic_memories.add(semRecord);
                            result.semantic++;
                        } catch (e) {}
                    }
                }
            }

            // ===== Stage 2: 本地 emotional_peak 生成（含 IF线/眠梦 排除） =====
            const updatedMems = await AppDB.memories.where('contactId').equals(cidStr).toArray();
            const existingPeaksAll = await AppDB.emotional_memories
                .where('[contactId+type]').equals([cidStr, 'emotional_peak']).toArray();
            const peakDateSeen = new Set(existingPeaksAll.map(p => p.date));
            for (const m of updatedMems) {
                if (m.archived || !_t77IsRealMemory(m)) continue;
                const imp = Number(m.importance) || 0;
                if (imp < 7 || !m.emotionalTone || !m.date) continue;
                if (peakDateSeen.has(m.date)) continue;
                try {
                    await AppDB.emotional_memories.add({
                        contactId: cidStr,
                        type: 'emotional_peak',
                        emotion: m.emotionalTone,
                        context: m.summary || '',
                        peakIntensity: Math.min(1, imp / 10),
                        date: m.date,
                        timeSpan: m.timeSpan || '',
                        startTime: m.startTime || '',
                        endTime: m.endTime || '',
                        createdAt: Date.now()
                    });
                    peakDateSeen.add(m.date);
                    result.peak++;
                } catch (e) {}
            }

            // Stage 3-5 仅全量回溯执行（补齐模式跳过省 token）
            if (!retryFailedOnly) {
            // ===== Stage 3: AI 全局情绪模式（emotion_association + emotional_pattern） =====
            if (this.currentContactId === contactId && statusEl) {
                statusEl.textContent = '分析情绪模式...';
            }
            const sortedByDate = updatedMems.slice()
                .filter(m => !m.archived && _t77IsRealMemory(m) && m.summary && String(m.summary).trim())
                .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));

            const samples = sortedByDate;

            if (samples.length > 0) {
                const patternInput = samples.map(m => ({
                    date: m.date,
                    summary: m.summary || '',
                    emotionalTone: m.emotionalTone || ''
                }));

                const _t77PatternPrompt = await window.getRemotePrompt('t77_pattern');

                let patternJson = null;
                for (let attempt = 0; attempt < 2; attempt++) {
                    try {
                        if (typeof window.callSecondaryAIAPI !== 'function') break;
                        const resp = await window.callSecondaryAIAPI(
                            JSON.stringify(patternInput), [], null,
                            _t77PatternPrompt, 0.3
                        );
                        let p = null;
                        if (resp) {
                            try { p = JSON.parse(resp); }
                            catch {
                                const matched = resp.match(/\{[\s\S]*\}/);
                                if (matched) try { p = JSON.parse(matched[0]); } catch {}
                            }
                        }
                        if (p) { patternJson = p; break; }
                    } catch (e) {}
                }

                if (!patternJson) {
                    patternFailed = true;
                } else {
                    if (Array.isArray(patternJson.associations)) {
                        const existingAssoc = await AppDB.emotional_memories
                            .where('[contactId+type]').equals([cidStr, 'emotion_association']).toArray();
                        const triggerSeen = new Set(existingAssoc.map(m => m.trigger));
                        for (const a of patternJson.associations) {
                            if (!a.trigger || !a.associatedEmotion) continue;
                            if (triggerSeen.has(a.trigger)) continue;
                            try {
                                await AppDB.emotional_memories.add({
                                    contactId: cidStr,
                                    type: 'emotion_association',
                                    trigger: a.trigger,
                                    associatedEmotion: a.associatedEmotion,
                                    intensity: typeof a.intensity === 'number' ? a.intensity : 0,
                                    sourceMemoryIds: [],
                                    createdAt: Date.now()
                                });
                                triggerSeen.add(a.trigger);
                                result.assoc++;
                            } catch (e) {}
                        }
                    }
                    if (Array.isArray(patternJson.patterns)) {
                        const existingPattern = await AppDB.emotional_memories
                            .where('[contactId+type]').equals([cidStr, 'emotional_pattern']).toArray();
                        const patternTextSeen = new Set(existingPattern.map(m => m.pattern));
                        for (const p of patternJson.patterns) {
                            if (!p.pattern) continue;
                            if (patternTextSeen.has(p.pattern)) continue;
                            try {
                                await AppDB.emotional_memories.add({
                                    contactId: cidStr,
                                    type: 'emotional_pattern',
                                    pattern: p.pattern,
                                    trend: p.trend || '',
                                    timespan: p.timespan || '',
                                    evidence: p.evidence || '',
                                    createdAt: Date.now()
                                });
                                patternTextSeen.add(p.pattern);
                                result.pattern++;
                            } catch (e) {}
                        }
                    }
                }
            }

            // ===== Stage 4: T6.6 generateNarrative =====
            if (this.currentContactId === contactId && statusEl) {
                statusEl.textContent = '生成关系叙事...';
            }
            if (window.MemoryNarrative?.generateNarrative) {
                try {
                    await window.MemoryNarrative.generateNarrative(contactId, { trigger: 'retrace' });
                    try {
                        // TO-2: 用本地日期避免 UTC 时差导致跨天判定错误（与 Fix 4.2 同模式）
                        const today = typeof getLocalDateStr === 'function' ? getLocalDateStr(Date.now()) : new Date().toISOString().slice(0, 10);
                        localStorage.setItem(`t66_last_narrative_${contactId}`, today);
                    } catch {}
                } catch (e) {}
            }

            const afterNarArr = await AppDB.self_memories
                .where('contactId').equals(cidStr)
                .filter(m => m.type === 'narrative').toArray();
            result.narrative = afterNarArr.length > beforeNar;
            if (result.narrative) {
                afterNarArr.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
                newNarrativeId = afterNarArr[0]?.id || null;
            }

            // ===== Stage 5: 仅当新 narrative 成功才删除上次的（防真空 + 防自删） =====
            if (result.narrative && priorMeta?.narrativeId && priorMeta.narrativeId !== newNarrativeId) {
                try { await AppDB.self_memories.delete(priorMeta.narrativeId); }
                catch (e) {}
            }
            } // end if (!retryFailedOnly) Stage 3-5
        } catch (e) {
            stageError = e;
        } finally {
            // ===== Stage 6 (在 finally): meta save + UI 更新 + 锁释放 =====
            if (confirmed) {
                const finalResult = (retryFailedOnly && priorMeta?.result)
                    ? {
                        core: (priorMeta.result.core || 0) + result.core,
                        semantic: (priorMeta.result.semantic || 0) + result.semantic,
                        peak: (priorMeta.result.peak || 0) + result.peak,
                        assoc: priorMeta.result.assoc || 0,
                        pattern: priorMeta.result.pattern || 0,
                        narrative: !!priorMeta.result.narrative
                    }
                    : { ...result };
                try {
                    await AppDB.appSettings.put({
                        key: `t77_retrace_meta_${cidStr}`,
                        value: {
                            timestamp: Date.now(),
                            result: finalResult,
                            coveredMaxTs: retryFailedOnly ? (priorMeta?.coveredMaxTs ?? coveredMaxTs) : coveredMaxTs,
                            narrativeId: retryFailedOnly ? (priorMeta?.narrativeId ?? newNarrativeId) : newNarrativeId,
                            partial: !!stageError || failedMemIds.length > 0,
                            failedMemIds: failedMemIds
                        }
                    });
                } catch (metaErr) {}
            }

            const sameContact = (this.currentContactId === contactId);
            if (confirmed && sameContact && statusEl) {
                if (stageError) {
                    statusEl.textContent = '回溯失败：' + stageError.message;
                } else {
                    const failNotes = [];
                    if (failedBatches > 0) failNotes.push(`${failedBatches} 批分析失败`);
                    if (!retryFailedOnly && patternFailed) failNotes.push('情绪模式失败');
                    const failNote = failNotes.length > 0 ? ` (${failNotes.join('、')})` : '';
                    if (retryFailedOnly) {
                        statusEl.textContent = `刚刚补齐 · 核心+${result.core} 语义+${result.semantic}${failNote}`;
                    } else {
                        const emoTotal = result.peak + result.assoc + result.pattern;
                        statusEl.textContent = `刚刚回溯 · 核心+${result.core} 语义+${result.semantic} 情感+${emoTotal} 叙事${result.narrative ? '✓' : '×'}${failNote}`;
                    }
                }
            }
            if (confirmed && sameContact && !stageError) {
                try { await this.updateLayerCounts(contactId); } catch {}
            }
            if (confirmed && window.showToast) {
                showToast(stageError ? '回溯失败' : '回溯完成');
            }

            this._t77Running = false;
            if (btn) btn.disabled = false;
        }
    },

    hideDetail() {
        const detailPage = document.getElementById('memory-detail');
        if (detailPage) {
            detailPage.classList.remove('active');
            NavigationManager.pop();
        }
    },

    refresh() {
        // 刷新联系人卡片列表
        this.renderContactCards();
    },

    showToast(message) {
        const toast = document.createElement('div');
        toast.textContent = message;
        toast.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            background: rgba(0, 0, 0, 0.7);
            color: white;
            padding: 12px 24px;
            border-radius: 8px;
            font-size: 14px;
            z-index: 9999;
            pointer-events: none;
        `;
        document.body.appendChild(toast);

        setTimeout(() => {
            if (toast.parentNode) {
                toast.parentNode.removeChild(toast);
            }
        }, 2000);
    },

    // ==================== T7.2 核心记忆列表 ====================

    async openCoreList(contactId) {
        if (!contactId) return;
        const page = document.getElementById('memory-core-list');
        if (!page) return;

        await this.loadAndRenderCoreMemories(contactId);

        page.classList.add('active');
        NavigationManager.push('memory-core-list');
        vibrate();
    },

    hideCoreList() {
        const page = document.getElementById('memory-core-list');
        if (page) {
            page.classList.remove('active');
            NavigationManager.pop();
        }
    },

    async loadAndRenderCoreMemories(contactId) {
        try {
            const cidStr = String(contactId);
            const cidNum = typeof contactId === 'number' ? contactId : parseInt(contactId);
            const keys = !isNaN(cidNum) ? [cidStr, cidNum] : [cidStr];

            const memoriesRaw = await AppDB.core_memories
                .where('contactId').anyOf(keys)
                .toArray();
            // 排除 IF 线 / 眠梦标记的核心记忆（这两类应仅是情节，不应在 core 表展示）
            const memories = memoriesRaw.filter(m =>
                !(Array.isArray(m.tags) && (m.tags.includes('IF线') || m.tags.includes('眠梦')))
            );
            memories.sort((a, b) => {
                const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
                if (dateCmp !== 0) return dateCmp;
                return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
            });

            this._t72RenderCoreCards(memories);
        } catch (e) {
        }
    },

    _t72RenderCoreCards(memories) {
        const container = document.getElementById('t72-core-list-content');
        if (!container) return;

        if (memories.length === 0) {
            container.innerHTML = `
                <div class="t72-empty">
                    还没有核心记忆
                    <div class="t72-empty-hint">来自 char 提名、用户标记或频繁回忆的重要时刻<br>也可以点击右上角 + 手动添加</div>
                </div>
            `;
            return;
        }

        container.innerHTML = memories.map(m => this._t72RenderCoreCard(m)).join('');
    },

    _t72RenderCoreCard(m) {
        const sourceLabel = this._t72GetSourceLabel(m.source);
        const escape = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

        // 时间行：AI 感知时段（自然语言）+ 用户看的精准时间（HH:MM）
        const timeSpan = (m.timeSpan && m.timeSpan !== '未知') ? m.timeSpan : '';
        const preciseTime = (m.startTime && m.endTime) ? `${m.startTime}-${m.endTime}` : '';
        const timeRow = (timeSpan || preciseTime)
            ? `<div class="t72-card-time">🕐 ${escape(timeSpan)}${timeSpan && preciseTime ? ' · ' : ''}${escape(preciseTime)}</div>`
            : '';

        return `
            <div class="t72-core-card" data-id="${m.id}">
                <div class="t72-core-content">${escape(m.content)}</div>
                ${timeRow}
                ${m.reason ? `<div class="t72-core-reason">✦ ${escape(m.reason)}</div>` : ''}
                <div class="t72-core-meta">
                    <span class="t72-meta-chip t72-meta-source">${sourceLabel}</span>
                    ${m.emotion ? `<span class="t72-meta-chip t72-meta-emotion">${escape(m.emotion)}</span>` : ''}
                    ${m.date ? `<span class="t72-meta-chip t72-meta-date">${escape(m.date)}</span>` : ''}
                </div>
                <div class="t72-core-actions">
                    <button class="t72-core-action-btn" onclick="MemoryManager.editCoreReason(${m.id})">编辑</button>
                    <button class="t72-core-action-btn danger" onclick="MemoryManager.demoteCore(${m.id})">移出</button>
                    <button class="t72-core-action-btn danger" onclick="MemoryManager.deleteCoreCompletely(${m.id})">删除</button>
                </div>
            </div>
        `;
    },

    _t72GetSourceLabel(source) {
        const map = {
            'ai_nominated':         'char 提名',
            'user_marked':          '用户标记',
            'auto_promoted':        '自动晋升',
            'retrace_ai_nominated': '回溯提名'
        };
        return map[source] || '其他';
    },

    async editCoreReason(memoryId) {
        try {
            const memory = await AppDB.core_memories.get(memoryId);
            if (!memory) return;

            const overlay = document.getElementById('t72-edit-reason-overlay');
            const input = document.getElementById('t72-edit-reason-input');
            if (!overlay || !input) return;

            input.value = memory.reason || '';
            input.dataset.memoryId = String(memoryId);
            overlay.classList.add('active');
            setTimeout(() => input.focus(), 50);
        } catch (e) {
        }
    },

    closeCoreReasonEdit() {
        const overlay = document.getElementById('t72-edit-reason-overlay');
        if (overlay) overlay.classList.remove('active');
    },

    async saveCoreReason() {
        try {
            const input = document.getElementById('t72-edit-reason-input');
            if (!input) return;

            const memoryId = parseInt(input.dataset.memoryId);
            const newReason = input.value.trim();

            if (!newReason) {
                alert('原因不能为空');
                return;
            }

            await AppDB.core_memories.update(memoryId, { reason: newReason });
            this.closeCoreReasonEdit();

            await this.loadAndRenderCoreMemories(this.currentContactId);
            this.showToast('已更新');
            vibrate();
        } catch (e) {
        }
    },

    async demoteCore(memoryId) {
        if (!confirm('确定要移出核心记忆吗？\n该记忆会回到情节记忆层。')) return;

        try {
            const memory = await AppDB.core_memories.get(memoryId);
            if (!memory) return;

            // 1. 更新原 episodic 的 coreWorthy = false（仅当有源时）
            if (memory.originalMemoryId != null) {
                try {
                    await AppDB.memories.update(memory.originalMemoryId, { coreWorthy: false });
                } catch (e) {
                }
            }

            // 2. 删除 core_memories
            await AppDB.core_memories.delete(memoryId);

            await this.loadAndRenderCoreMemories(this.currentContactId);
            this.showToast('已移出核心记忆');
            vibrate();
        } catch (e) {
        }
    },

    openCoreAddDialog() {
        if (!this.currentContactId) return;
        const overlay = document.getElementById('t72-add-overlay');
        if (!overlay) return;

        const contentInput = document.getElementById('t72-add-content');
        const reasonInput = document.getElementById('t72-add-reason');
        const emotionInput = document.getElementById('t72-add-emotion');
        const dateInput = document.getElementById('t72-add-date');

        if (contentInput) contentInput.value = '';
        if (reasonInput) reasonInput.value = '';
        if (emotionInput) emotionInput.value = '';
        if (dateInput) {
            const virtualDate = (typeof VirtualCalendar !== 'undefined')
                ? VirtualCalendar.getCurrentDate()
                : new Date();
            dateInput.value = `${virtualDate.getFullYear()}-${String(virtualDate.getMonth()+1).padStart(2,'0')}-${String(virtualDate.getDate()).padStart(2,'0')}`;
        }

        overlay.classList.add('active');
        setTimeout(() => { if (contentInput) contentInput.focus(); }, 50);
    },

    closeCoreAdd() {
        const overlay = document.getElementById('t72-add-overlay');
        if (overlay) overlay.classList.remove('active');
    },

    async saveCoreAdd() {
        try {
            if (!this.currentContactId) {
                alert('未选择联系人');
                return;
            }

            const content = (document.getElementById('t72-add-content')?.value || '').trim();
            const reason = (document.getElementById('t72-add-reason')?.value || '').trim();
            const emotion = (document.getElementById('t72-add-emotion')?.value || '').trim();
            const date = (document.getElementById('t72-add-date')?.value || '').trim();

            if (!content || !reason) {
                alert('请填写"记忆内容"和"为什么重要"');
                return;
            }

            const virtualDate = (typeof VirtualCalendar !== 'undefined')
                ? VirtualCalendar.getCurrentDate()
                : new Date();
            const ymdToday = `${virtualDate.getFullYear()}-${String(virtualDate.getMonth()+1).padStart(2,'0')}-${String(virtualDate.getDate()).padStart(2,'0')}`;

            const result = await CoreMemoryManager.add({
                contactId: this.currentContactId,
                originalMemoryId: null,
                content,
                reason,
                emotion,
                date: date || ymdToday,
                source: 'user_marked',
                tags: []
            });

            if (!result.success) {
                if (result.reason === 'limit_exceeded') {
                    alert(`核心记忆已达上限（${result.currentCount}/${CoreMemoryManager.MAX_PER_CONTACT}）。\n请先移出一些再添加。`);
                } else if (result.reason === 'missing_fields') {
                    alert('内容或原因为空');
                } else {
                    alert('添加失败');
                }
                return;
            }

            this.closeCoreAdd();
            await this.loadAndRenderCoreMemories(this.currentContactId);
            this.showToast('核心记忆已添加');
            vibrate();
        } catch (e) {
        }
    },

    async deleteCoreCompletely(memoryId) {
        if (!confirm('确定要彻底删除这条核心记忆吗？\n这会同时删除原始情节记忆，无法恢复！')) return;

        try {
            const memory = await AppDB.core_memories.get(memoryId);
            if (!memory) return;

            // 1. 删除原 episodic（仅当有源时）
            let episodicDeleted = false;
            if (memory.originalMemoryId != null) {
                try {
                    await AppDB.memories.delete(memory.originalMemoryId);
                    episodicDeleted = true;
                } catch (e) {
                }
            }

            // 2. 删除 core_memories
            await AppDB.core_memories.delete(memoryId);

            // 3. 如果删了 episodic，重算已总结时间戳释放消息（用 memory.contactId 避免与 this.currentContactId 不一致）
            if (episodicDeleted && memory.contactId != null) {
                try {
                    if (window.ChatManager?.recalculateLastSummarizedTimestamp) {
                        await window.ChatManager.recalculateLastSummarizedTimestamp(memory.contactId);
                    }
                } catch (_) {}
            }

            await this.loadAndRenderCoreMemories(this.currentContactId);
            this.showToast('已彻底删除');
            vibrate();
        } catch (e) {
        }
    },

    // ==================== T7.3 情节记忆列表 ====================

    async openEpisodicDates(contactId) {
        if (!contactId) return;
        const page = document.getElementById('memory-episodic-dates');
        if (!page) return;
        await this._t73LoadAndRenderDates(contactId);
        page.classList.add('active');
        NavigationManager.push('memory-episodic-dates');
        vibrate();
    },

    hideEpisodicDates() {
        const page = document.getElementById('memory-episodic-dates');
        if (page) {
            page.classList.remove('active');
            NavigationManager.pop();
        }
    },

    async _t73LoadAndRenderDates(contactId) {
        try {
            const cidStr = String(contactId);
            const cidNum = typeof contactId === 'number' ? contactId : parseInt(contactId);
            const keys = !isNaN(cidNum) ? [cidStr, cidNum] : [cidStr];

            const all = await AppDB.memories
                .where('contactId').anyOf(keys)
                .filter(m => !m.archived)
                .toArray();

            const groupCount = new Map();
            for (const m of all) {
                const d = m.date || '未知日期';
                groupCount.set(d, (groupCount.get(d) || 0) + 1);
            }

            const groups = Array.from(groupCount.entries())
                .sort((a, b) => String(b[0]).localeCompare(String(a[0])));

            this._t73RenderDateList(groups);
        } catch (e) {
        }
    },

    _t73RenderDateList(groups) {
        const container = document.getElementById('t73-dates-content');
        if (!container) return;

        if (groups.length === 0) {
            container.innerHTML = `
                <div class="t73-empty">
                    还没有情节记忆
                    <div class="t73-empty-hint">每天和 char 聊天会自动生成情节记忆<br>也可以点击右上角 + 手动添加</div>
                </div>
            `;
            return;
        }

        const escape = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

        container.innerHTML = groups.map(([date, count]) => `
            <div class="t73-date-card" onclick="MemoryManager.openEpisodicDay('${escape(date)}')">
                <span class="t73-date-card-date">${escape(date)}</span>
                <span class="t73-date-card-count">${count} 条记忆</span>
                <svg class="t73-date-card-arrow" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M7 4l6 6-6 6"/>
                </svg>
            </div>
        `).join('');
    },

    async openEpisodicDay(date) {
        if (!this.currentContactId) return;
        this.currentDate = date;
        const page = document.getElementById('memory-episodic-day');
        const titleEl = document.getElementById('t73-day-title');
        if (!page) return;
        if (titleEl) titleEl.textContent = date;
        await this._t73LoadAndRenderDay(this.currentContactId, date);
        page.classList.add('active');
        NavigationManager.push('memory-episodic-day');
        vibrate();
    },

    hideEpisodicDay() {
        const page = document.getElementById('memory-episodic-day');
        if (page) {
            page.classList.remove('active');
            NavigationManager.pop();
        }
    },

    async _t73LoadAndRenderDay(contactId, date) {
        try {
            const memories = await this._t73LoadDayMemories(contactId, date);
            this._t73RenderDayCards(memories);
        } catch (e) {
        }
    },

    async _t73LoadDayMemories(contactId, date) {
        const cidStr = String(contactId);
        const cidNum = typeof contactId === 'number' ? contactId : parseInt(contactId);
        const keys = !isNaN(cidNum) ? [cidStr, cidNum] : [cidStr];

        const all = await AppDB.memories
            .where('contactId').anyOf(keys)
            .filter(m => !m.archived && m.date === date)
            .toArray();

        all.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
        return all;
    },

    _t73RenderDayCards(memories) {
        const container = document.getElementById('t73-day-content');
        if (!container) return;

        if (memories.length === 0) {
            container.innerHTML = '<div class="t73-empty">该日期暂无记忆</div>';
            return;
        }

        const now = (typeof VirtualCalendar !== 'undefined') ? VirtualCalendar.getCurrentDate() : new Date();
        container.innerHTML = memories.map(m => this._t73RenderDayCard(m, now)).join('');
    },

    _t73RenderDayCard(m, now) {
        const escape = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

        const retention = this._t73CalcRetention(m, now);
        const tier = this._t73GetRetentionTier(retention);

        const recallCount = Number(m.recallCount) || 0;
        const reconsolidationCount = Array.isArray(m.reconsolidationLog) ? m.reconsolidationLog.length : 0;
        const correctionsCount = Array.isArray(m.corrections) ? m.corrections.length : 0;
        const importance = (Number(m.importance) || 0).toFixed(1);

        let chips = '';
        if (m.mainTopic) chips += `<span class="t73-meta-chip t73-meta-topic">${escape(m.mainTopic)}</span>`;
        if (m.emotionalTone) chips += `<span class="t73-meta-chip t73-meta-tone">${escape(m.emotionalTone)}</span>`;
        if (importance !== '0.0') chips += `<span class="t73-meta-chip t73-meta-importance">★ ${importance}</span>`;

        let statusChips = '';
        if (m.coreWorthy) statusChips += `<span class="t73-status-chip core">✦ 已是核心 💎</span>`;
        if (reconsolidationCount > 0) statusChips += `<span class="t73-status-chip clickable" onclick="MemoryManager.openReconsolidation(${m.id})">✦ 已重塑 ${reconsolidationCount} 次</span>`;
        if (correctionsCount > 0) statusChips += `<span class="t73-status-chip clickable" onclick="MemoryManager.openCorrections(${m.id})">⚙ 已校准 ${correctionsCount} 次</span>`;

        const promoteBtn = !m.coreWorthy ? `<button class="t73-action-btn" onclick="MemoryManager.openPromote(${m.id})">标为核心</button>` : '';

        // 时间行：AI 感知时段（自然语言）+ 用户看的精准时间（HH:MM）
        const timeSpan = (m.timeSpan && m.timeSpan !== '未知') ? m.timeSpan : '';
        const preciseTime = (m.startTime && m.endTime) ? `${m.startTime}-${m.endTime}` : '';
        const timeRow = (timeSpan || preciseTime)
            ? `<div class="t73-card-time">🕐 ${escape(timeSpan)}${timeSpan && preciseTime ? ' · ' : ''}${escape(preciseTime)}</div>`
            : '';

        return `
            <div class="t73-episodic-card" data-id="${m.id}">
                <div class="t73-card-summary">${escape(m.summary)}</div>
                ${timeRow}
                ${chips ? `<div class="t73-card-chips">${chips}</div>` : ''}
                <div class="t73-card-status">
                    <div class="t73-retention-group">
                        <span class="t73-retention-dot" data-tier="${tier.tier}"></span>
                        <span>${tier.label}</span>
                    </div>
                    ${recallCount > 0 ? `<span class="t73-recall-count">被想起 ${recallCount} 次</span>` : ''}
                </div>
                ${statusChips ? `<div class="t73-card-status-chips">${statusChips}</div>` : ''}
                <div class="t73-card-actions">
                    ${promoteBtn}
                    <button class="t73-action-btn" onclick="MemoryManager.openEpisodicEdit(${m.id})">编辑</button>
                    <button class="t73-action-btn danger" onclick="MemoryManager.deleteEpisodic(${m.id})">删除</button>
                </div>
            </div>
        `;
    },

    _t73CalcRetention(memory, now) {
        const S = Number(memory.stability) || 5;
        const memDate = new Date(memory.date);
        if (isNaN(memDate.getTime())) return 1;
        const daysSince = Math.max(0, (now.getTime() - memDate.getTime()) / 86400000);
        return Math.exp(-daysSince / S);
    },

    _t73GetRetentionTier(retention) {
        if (retention > 0.7) return { tier: 'clear', label: '清晰' };
        if (retention >= 0.3) return { tier: 'fading', label: '模糊' };
        return { tier: 'forgetting', label: '将遗忘' };
    },

    async openPromote(memoryId) {
        try {
            const memory = await AppDB.memories.get(memoryId);
            if (!memory) return;

            const overlay = document.getElementById('t73-promote-overlay');
            const summaryEl = document.getElementById('t73-promote-summary');
            const reasonInput = document.getElementById('t73-promote-reason');
            if (!overlay || !reasonInput) return;

            const escape = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            if (summaryEl) summaryEl.innerHTML = escape(memory.summary);
            reasonInput.value = memory.coreReason || '';
            overlay.dataset.memoryId = String(memoryId);
            overlay.classList.add('active');
            setTimeout(() => reasonInput.focus(), 50);
        } catch (e) {
        }
    },

    closePromote() {
        const overlay = document.getElementById('t73-promote-overlay');
        if (overlay) overlay.classList.remove('active');
    },

    async savePromote() {
        try {
            const overlay = document.getElementById('t73-promote-overlay');
            const reasonInput = document.getElementById('t73-promote-reason');
            if (!overlay || !reasonInput) return;

            const memoryId = parseInt(overlay.dataset.memoryId);
            const reason = reasonInput.value.trim();

            if (isNaN(memoryId) || !reason) {
                alert('请填写"为什么重要"');
                return;
            }

            const memory = await AppDB.memories.get(memoryId);
            if (!memory) return;

            const result = await CoreMemoryManager.add({
                contactId: memory.contactId,
                originalMemoryId: memoryId,
                content: memory.summary,
                reason,
                emotion: memory.emotionalTone || '',
                date: memory.date,
                timeSpan: memory.timeSpan || '',
                startTime: memory.startTime || '',
                endTime: memory.endTime || '',
                source: 'user_marked',
                tags: memory.tags || []
            });

            if (!result.success) {
                if (result.reason === 'limit_exceeded') {
                    alert(`核心记忆已达上限（${result.currentCount}/${CoreMemoryManager.MAX_PER_CONTACT}）。\n请先移出一些再添加。`);
                } else if (result.reason === 'duplicate') {
                    alert('该记忆已是核心记忆');
                } else {
                    alert('标记失败');
                }
                return;
            }

            await AppDB.memories.update(memoryId, {
                coreWorthy: true,
                coreReason: reason
            });

            this.closePromote();
            await this._t73LoadAndRenderDay(this.currentContactId, this.currentDate);
            this.showToast('已标为核心记忆');
            vibrate();
        } catch (e) {
        }
    },

    async openEpisodicEdit(memoryId) {
        try {
            const memory = await AppDB.memories.get(memoryId);
            if (!memory) return;

            const overlay = document.getElementById('t73-edit-overlay');
            const summaryInput = document.getElementById('t73-edit-summary');
            const topicInput = document.getElementById('t73-edit-topic');
            const toneInput = document.getElementById('t73-edit-tone');
            const importanceInput = document.getElementById('t73-edit-importance');
            if (!overlay) return;

            if (summaryInput) summaryInput.value = memory.summary || '';
            if (topicInput) topicInput.value = memory.mainTopic || '';
            if (toneInput) toneInput.value = memory.emotionalTone || '';
            if (importanceInput) importanceInput.value = Number(memory.importance) || 5;
            overlay.dataset.memoryId = String(memoryId);
            overlay.classList.add('active');
            setTimeout(() => { if (summaryInput) summaryInput.focus(); }, 50);
        } catch (e) {
        }
    },

    closeEpisodicEdit() {
        const overlay = document.getElementById('t73-edit-overlay');
        if (overlay) overlay.classList.remove('active');
    },

    async saveEpisodicEdit() {
        try {
            const overlay = document.getElementById('t73-edit-overlay');
            if (!overlay) return;

            const memoryId = parseInt(overlay.dataset.memoryId);
            if (isNaN(memoryId)) return;

            const summary = (document.getElementById('t73-edit-summary')?.value || '').trim();
            const mainTopic = (document.getElementById('t73-edit-topic')?.value || '').trim();
            const emotionalTone = (document.getElementById('t73-edit-tone')?.value || '').trim();
            const importanceStr = (document.getElementById('t73-edit-importance')?.value || '').trim();
            const importance = parseFloat(importanceStr);

            if (!summary) {
                alert('记忆内容不能为空');
                return;
            }

            if (importanceStr && (isNaN(importance) || importance < 1 || importance > 10)) {
                alert('重要性必须在 1-10 之间');
                return;
            }

            const updates = {
                summary,
                mainTopic,
                emotionalTone
            };
            if (!isNaN(importance)) updates.importance = importance;

            await AppDB.memories.update(memoryId, updates);

            try {
                const memory = await AppDB.memories.get(memoryId);
                if (memory) {
                    const cidStr = String(memory.contactId);
                    const cidNum = typeof memory.contactId === 'number' ? memory.contactId : parseInt(memory.contactId);
                    const keys = !isNaN(cidNum) ? [cidStr, cidNum] : [cidStr];
                    const coreList = await AppDB.core_memories
                        .where('contactId').anyOf(keys)
                        .toArray();
                    const associated = coreList.filter(c => Number(c.originalMemoryId) === Number(memoryId));
                    for (const c of associated) {
                        try {
                            await AppDB.core_memories.update(c.id, {
                                content: summary,
                                emotion: emotionalTone
                            });
                        } catch (_) {}
                    }
                }
            } catch (_) {}

            this.closeEpisodicEdit();
            await this._t73LoadAndRenderDay(this.currentContactId, this.currentDate);
            this.showToast('已更新');
            vibrate();
        } catch (e) {
        }
    },

    async deleteEpisodic(memoryId) {
        if (!confirm('确定要彻底删除这条情节记忆吗？\n如果它已是核心记忆，核心记录也会一并删除。')) return;

        try {
            const cidStr = String(this.currentContactId);
            const cidNum = typeof this.currentContactId === 'number' ? this.currentContactId : parseInt(this.currentContactId);
            const keys = !isNaN(cidNum) ? [cidStr, cidNum] : [cidStr];

            // 1. 查找并删除关联 core_memories
            const coreList = await AppDB.core_memories
                .where('contactId').anyOf(keys)
                .toArray();
            const associated = coreList.filter(c => Number(c.originalMemoryId) === Number(memoryId));
            for (const c of associated) {
                try {
                    await AppDB.core_memories.delete(c.id);
                } catch (e) {
                }
            }

            // 2. 删除 episodic
            await AppDB.memories.delete(memoryId);

            // 3. 重算已总结时间戳，释放被删除记忆覆盖的消息让其可重新总结
            try {
                if (window.ChatManager?.recalculateLastSummarizedTimestamp) {
                    await window.ChatManager.recalculateLastSummarizedTimestamp(cidStr);
                }
            } catch (_) {}

            // 4. 检查当天剩余 + 智能跳转
            const remaining = await this._t73LoadDayMemories(this.currentContactId, this.currentDate);
            if (remaining.length === 0) {
                this.hideEpisodicDay();
                await this._t73LoadAndRenderDates(this.currentContactId);
                this.showToast('已删除（该日期记忆已清空）');
            } else {
                this._t73RenderDayCards(remaining);
                this.showToast('已删除');
            }
            vibrate();
        } catch (e) {
        }
    },

    openEpisodicAdd() {
        if (!this.currentContactId) return;
        const overlay = document.getElementById('t73-add-overlay');
        if (!overlay) return;

        const summaryInput = document.getElementById('t73-add-summary');
        const topicInput = document.getElementById('t73-add-topic');
        const toneInput = document.getElementById('t73-add-tone');
        const importanceInput = document.getElementById('t73-add-importance');
        const dateInput = document.getElementById('t73-add-date');

        if (summaryInput) summaryInput.value = '';
        if (topicInput) topicInput.value = '手动记录';
        if (toneInput) toneInput.value = '';
        if (importanceInput) importanceInput.value = '5';
        if (dateInput) {
            const virtualDate = (typeof VirtualCalendar !== 'undefined')
                ? VirtualCalendar.getCurrentDate()
                : new Date();
            dateInput.value = `${virtualDate.getFullYear()}-${String(virtualDate.getMonth()+1).padStart(2,'0')}-${String(virtualDate.getDate()).padStart(2,'0')}`;
        }

        overlay.classList.add('active');
        setTimeout(() => { if (summaryInput) summaryInput.focus(); }, 50);
    },

    closeEpisodicAdd() {
        const overlay = document.getElementById('t73-add-overlay');
        if (overlay) overlay.classList.remove('active');
    },

    async saveEpisodicAdd() {
        try {
            if (!this.currentContactId) {
                alert('未选择联系人');
                return;
            }

            const summary = (document.getElementById('t73-add-summary')?.value || '').trim();
            const mainTopic = (document.getElementById('t73-add-topic')?.value || '').trim();
            const emotionalTone = (document.getElementById('t73-add-tone')?.value || '').trim();
            const importanceStr = (document.getElementById('t73-add-importance')?.value || '').trim();
            const date = (document.getElementById('t73-add-date')?.value || '').trim();

            if (!summary) {
                alert('记忆内容不能为空');
                return;
            }

            const importance = parseFloat(importanceStr);
            if (isNaN(importance) || importance < 1 || importance > 10) {
                alert('重要性必须在 1-10 之间');
                return;
            }

            const virtualDate = (typeof VirtualCalendar !== 'undefined')
                ? VirtualCalendar.getCurrentDate()
                : new Date();
            const ymd = date || `${virtualDate.getFullYear()}-${String(virtualDate.getMonth()+1).padStart(2,'0')}-${String(virtualDate.getDate()).padStart(2,'0')}`;
            const hhmm = `${String(virtualDate.getHours()).padStart(2,'0')}:${String(virtualDate.getMinutes()).padStart(2,'0')}`;
            const ts = virtualDate.getTime();

            await AppDB.memories.add({
                contactId: String(this.currentContactId),
                date: ymd,
                timeSpan: '手动添加',
                startTime: hhmm,
                endTime: hhmm,
                summary,
                keywords: [],
                entities: [],
                importance,
                mainTopic: mainTopic || '手动记录',
                emotionalTone,
                emotionalIntensity: 0,
                tags: ['手动'],
                relationshipImpact: 0,
                partnerReaction: '',
                myReaction: '',
                unspoken: '',
                sensoryDetails: '',
                emotionalSnapshot: null,
                coreWorthy: false,
                coreReason: '',
                messageCount: 0,
                timestamp: ts,
                source: 'manual',
                startTimestamp: ts,
                endTimestamp: ts,
                recallCount: 0,
                lastRecallTime: null,
                archived: false,
                corrections: [],
                reconsolidationLog: [],
                stability: 5
            });

            this.closeEpisodicAdd();
            await this._t73LoadAndRenderDates(this.currentContactId);
            this.showToast('记忆已添加');
            vibrate();
        } catch (e) {
        }
    },

    async openReconsolidation(memoryId) {
        try {
            const memory = await AppDB.memories.get(memoryId);
            if (!memory) return;

            const overlay = document.getElementById('t73-reconsolidation-overlay');
            const listEl = document.getElementById('t73-reconsolidation-list');
            if (!overlay || !listEl) return;

            const escape = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            const items = Array.isArray(memory.reconsolidationLog) ? memory.reconsolidationLog : [];

            if (items.length === 0) {
                listEl.innerHTML = '<div class="t73-empty">还没有重塑记录</div>';
            } else {
                listEl.innerHTML = items.map(item => `
                    <div class="t73-history-item">
                        <div class="t73-history-date">${escape(item.date)}</div>
                        <div class="t73-history-arrow">${escape(item.from || '')} → ${escape(item.to || '')}</div>
                        ${item.context ? `<div class="t73-history-context">触发情境：${escape(item.context)}</div>` : ''}
                    </div>
                `).join('');
            }

            overlay.classList.add('active');
        } catch (e) {
        }
    },

    closeReconsolidation() {
        const overlay = document.getElementById('t73-reconsolidation-overlay');
        if (overlay) overlay.classList.remove('active');
    },

    async openCorrections(memoryId) {
        try {
            const memory = await AppDB.memories.get(memoryId);
            if (!memory) return;

            const overlay = document.getElementById('t73-corrections-overlay');
            const listEl = document.getElementById('t73-corrections-list');
            if (!overlay || !listEl) return;

            const escape = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            const items = Array.isArray(memory.corrections) ? memory.corrections : [];

            if (items.length === 0) {
                listEl.innerHTML = '<div class="t73-empty">还没有校准记录</div>';
            } else {
                listEl.innerHTML = items.map(item => `
                    <div class="t73-history-item">
                        <div class="t73-history-date">${escape(item.date)}</div>
                        ${item.context ? `<div class="t73-history-context">${escape(item.context)}</div>` : ''}
                    </div>
                `).join('');
            }

            overlay.classList.add('active');
        } catch (e) {
        }
    },

    closeCorrections() {
        const overlay = document.getElementById('t73-corrections-overlay');
        if (overlay) overlay.classList.remove('active');
    },

    // ==================== T7.4 语义记忆"了解你" ====================

    async openSemanticCategories(contactId) {
        if (!contactId) return;
        const page = document.getElementById('memory-semantic-categories');
        if (!page) return;
        await this._t74LoadAndRenderCategories(contactId);
        page.classList.add('active');
        NavigationManager.push('memory-semantic-categories');
        vibrate();
    },

    hideSemanticCategories() {
        const page = document.getElementById('memory-semantic-categories');
        if (page) {
            page.classList.remove('active');
            NavigationManager.pop();
        }
    },

    async _t74LoadAndRenderCategories(contactId) {
        try {
            const cidStr = String(contactId);
            const cidNum = typeof contactId === 'number' ? contactId : parseInt(contactId);
            const keys = !isNaN(cidNum) ? [cidStr, cidNum] : [cidStr];

            const all = await AppDB.semantic_memories
                .where('contactId').anyOf(keys)
                .toArray();

            const KNOWN = new Set(['preference', 'fact', 'habit', 'relationship', 'plan', 'ritual', 'belief', 'taboo', 'inside_joke']);
            const counts = new Map();
            for (const m of all) {
                const cat = (m.category && KNOWN.has(m.category)) ? m.category : 'fact';
                counts.set(cat, (counts.get(cat) || 0) + 1);
            }

            const ORDER = ['preference', 'fact', 'habit', 'relationship', 'plan', 'ritual', 'belief', 'taboo', 'inside_joke'];
            const list = ORDER
                .filter(cat => counts.has(cat))
                .map(cat => [cat, counts.get(cat)]);

            this._t74RenderCategoryList(list);
        } catch (e) {
        }
    },

    _t74RenderCategoryList(list) {
        const container = document.getElementById('t74-categories-content');
        if (!container) return;

        if (list.length === 0) {
            container.innerHTML = `
                <div class="t74-empty">
                    还没有语义记忆
                    <div class="t74-empty-hint">每天和 char 聊天会自动提取关于你的语义记忆<br>也可以点击右上角 + 手动添加</div>
                </div>
            `;
            return;
        }

        container.innerHTML = list.map(([cat, count]) => `
            <div class="t74-cat-card" onclick="MemoryManager.openSemanticDetail('${cat}')">
                <span class="t74-cat-name">${this._t74GetCategoryLabel(cat)}</span>
                <span class="t74-cat-count">${count} 条</span>
                <svg class="t74-cat-arrow" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M7 4l6 6-6 6"/>
                </svg>
            </div>
        `).join('');
    },

    async openSemanticDetail(category) {
        if (!this.currentContactId) return;
        this.currentSemanticCategory = category;
        const page = document.getElementById('memory-semantic-detail');
        const titleEl = document.getElementById('t74-detail-title');
        if (!page) return;
        if (titleEl) titleEl.textContent = this._t74GetCategoryLabel(category);
        await this._t74LoadAndRenderDetail(this.currentContactId, category);
        page.classList.add('active');
        NavigationManager.push('memory-semantic-detail');
        vibrate();
    },

    hideSemanticDetail() {
        const page = document.getElementById('memory-semantic-detail');
        if (page) {
            page.classList.remove('active');
            NavigationManager.pop();
        }
    },

    async _t74LoadAndRenderDetail(contactId, category) {
        try {
            const cidStr = String(contactId);
            const cidNum = typeof contactId === 'number' ? contactId : parseInt(contactId);
            const keys = !isNaN(cidNum) ? [cidStr, cidNum] : [cidStr];

            const all = await AppDB.semantic_memories
                .where('contactId').anyOf(keys)
                .toArray();

            const KNOWN = new Set(['preference', 'fact', 'habit', 'relationship', 'plan', 'ritual', 'belief', 'taboo', 'inside_joke']);
            const filtered = all.filter(m => {
                const cat = (m.category && KNOWN.has(m.category)) ? m.category : 'fact';
                return cat === category;
            });
            filtered.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

            this._t74RenderSemanticCards(filtered);
        } catch (e) {
        }
    },

    _t74RenderSemanticCards(memories) {
        const container = document.getElementById('t74-detail-content');
        if (!container) return;

        if (memories.length === 0) {
            container.innerHTML = '<div class="t74-empty">这个分类还没有记忆<div class="t74-empty-hint">回到上一页点 + 添加</div></div>';
            return;
        }

        container.innerHTML = memories.map(m => this._t74RenderSemanticCard(m)).join('');
    },

    _t74RenderSemanticCard(m) {
        const escape = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

        const sourceLabel = this._t74GetSourceLabel(m.source);
        const mentionCount = (m.sourceMemoryIds || []).length;
        const subjectMap = { 'partner': '关于对方', 'self': '关于自己', 'mutual': '关于双方' };
        const subjectLabel = subjectMap[m.subject] || '';

        let chips = '';
        if (subjectLabel) chips += `<span class="t74-meta-chip t74-meta-subject">${subjectLabel}</span>`;
        chips += `<span class="t74-meta-chip t74-meta-source">${sourceLabel}</span>`;
        if (typeof m.confidence === 'number') {
            chips += `<span class="t74-meta-chip t74-meta-confidence">${Math.round(m.confidence * 100)}%</span>`;
        }
        if (mentionCount > 0) {
            chips += `<span class="t74-meta-chip t74-meta-mention">提及 ${mentionCount} 次</span>`;
        }

        const fmtTs = (ts) => {
            if (!ts) return '';
            const d = new Date(ts);
            if (isNaN(d.getTime())) return '';
            return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
        };
        const fmtDateStr = (s) => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)) ? s : '';
        const firstMentioned = fmtDateStr(m.sourceDate) || fmtTs(m.createdAt);
        const lastConfirmed = fmtDateStr(m.lastSourceDate) || fmtTs(m.updatedAt);
        let timeStr = '';
        if (firstMentioned) timeStr += `首次 ${firstMentioned}`;
        if (lastConfirmed && lastConfirmed !== firstMentioned) timeStr += ` · 最近 ${lastConfirmed}`;

        return `
            <div class="t74-semantic-card" data-id="${m.id}">
                <div class="t74-card-key">${escape(m.key)}</div>
                <div class="t74-card-value">${escape(m.value)}</div>
                <div class="t74-card-chips">${chips}</div>
                ${m.previousValue ? `<div class="t74-card-previous">⏃ 此前是：${escape(m.previousValue)}</div>` : ''}
                ${timeStr ? `<div class="t74-card-times">${timeStr}</div>` : ''}
                <div class="t74-card-actions">
                    <button class="t74-action-btn" onclick="MemoryManager.openSemanticEdit(${m.id})">修正</button>
                    <button class="t74-action-btn danger" onclick="MemoryManager.deleteSemantic(${m.id})">删除</button>
                </div>
            </div>
        `;
    },

    _t74GetCategoryLabel(category) {
        const map = {
            'preference': '偏好',
            'fact': '事实',
            'habit': '习惯',
            'relationship': '关系',
            'plan': '计划',
            'ritual': '仪式',
            'belief': '信念',
            'taboo': '禁忌',
            'inside_joke': '专属梗'
        };
        return map[category] || '其他';
    },

    _t74GetSourceLabel(source) {
        const map = {
            'explicit': '对话中明确提到',
            'user_corrected': '你确认过',
            'inferred': '你推测的',
            'statistical': '行为推断',
            'persona_card': '来自人设卡'
        };
        return map[source] || '其他';
    },

    async openSemanticEdit(memoryId) {
        try {
            const memory = await AppDB.semantic_memories.get(memoryId);
            if (!memory) return;

            const overlay = document.getElementById('t74-edit-overlay');
            const keyInput = document.getElementById('t74-edit-key');
            const valueInput = document.getElementById('t74-edit-value');
            if (!overlay || !keyInput || !valueInput) return;

            keyInput.value = memory.key || '';
            valueInput.value = memory.value || '';
            overlay.dataset.memoryId = String(memoryId);
            overlay.classList.add('active');
            setTimeout(() => keyInput.focus(), 50);
        } catch (e) {
        }
    },

    closeSemanticEdit() {
        const overlay = document.getElementById('t74-edit-overlay');
        if (overlay) overlay.classList.remove('active');
    },

    async saveSemanticEdit() {
        try {
            const overlay = document.getElementById('t74-edit-overlay');
            if (!overlay) return;

            const memoryId = parseInt(overlay.dataset.memoryId);
            if (isNaN(memoryId)) return;

            const key = (document.getElementById('t74-edit-key')?.value || '').trim();
            const value = (document.getElementById('t74-edit-value')?.value || '').trim();

            if (!key || !value) {
                alert('键和值都不能为空');
                return;
            }

            await AppDB.semantic_memories.update(memoryId, {
                key,
                value,
                content: value,
                source: 'user_corrected',
                confidence: 1.0,
                updatedAt: Date.now()
            });

            this.closeSemanticEdit();
            await this._t74LoadAndRenderDetail(this.currentContactId, this.currentSemanticCategory);
            this.showToast('已修正');
            vibrate();
        } catch (e) {
        }
    },

    async deleteSemantic(memoryId) {
        if (!confirm('确定要删除这条记忆吗？')) return;

        try {
            await AppDB.semantic_memories.delete(memoryId);
            await this._t74LoadAndRenderDetail(this.currentContactId, this.currentSemanticCategory);
            this.showToast('已删除');
            vibrate();
        } catch (e) {
        }
    },

    openSemanticAdd() {
        if (!this.currentContactId) return;
        const overlay = document.getElementById('t74-add-overlay');
        if (!overlay) return;

        const categorySelect = document.getElementById('t74-add-category');
        const subjectSelect = document.getElementById('t74-add-subject');
        const keyInput = document.getElementById('t74-add-key');
        const valueInput = document.getElementById('t74-add-value');

        if (categorySelect) categorySelect.value = 'fact';
        if (subjectSelect) subjectSelect.value = 'partner';
        if (keyInput) keyInput.value = '';
        if (valueInput) valueInput.value = '';

        overlay.classList.add('active');
        setTimeout(() => { if (keyInput) keyInput.focus(); }, 50);
    },

    closeSemanticAdd() {
        const overlay = document.getElementById('t74-add-overlay');
        if (overlay) overlay.classList.remove('active');
    },

    async saveSemanticAdd() {
        try {
            if (!this.currentContactId) {
                alert('未选择联系人');
                return;
            }

            const category = document.getElementById('t74-add-category')?.value || 'fact';
            const subject = document.getElementById('t74-add-subject')?.value || 'partner';
            const key = (document.getElementById('t74-add-key')?.value || '').trim();
            const value = (document.getElementById('t74-add-value')?.value || '').trim();

            if (!key || !value) {
                alert('键和值都不能为空');
                return;
            }

            // 重复检查（与 T1.2 写入端一致：[contactId+key] 复合键）
            const cidStr = String(this.currentContactId);
            const cidNum = typeof this.currentContactId === 'number' ? this.currentContactId : parseInt(this.currentContactId);
            let existing = await AppDB.semantic_memories
                .where('[contactId+key]').equals([cidStr, key])
                .first();
            if (!existing && !isNaN(cidNum) && cidStr !== String(cidNum)) {
                existing = await AppDB.semantic_memories
                    .where('[contactId+key]').equals([cidNum, key])
                    .first();
            }

            const now = Date.now();
            const virtualDate = (typeof VirtualCalendar !== 'undefined')
                ? VirtualCalendar.getCurrentDate()
                : new Date();
            const ymd = `${virtualDate.getFullYear()}-${String(virtualDate.getMonth()+1).padStart(2,'0')}-${String(virtualDate.getDate()).padStart(2,'0')}`;

            if (existing) {
                if (!confirm(`"${key}" 已存在（${this._t74GetCategoryLabel(existing.category)}），是否覆盖？`)) return;
                const prevLast = existing.lastSourceDate || existing.sourceDate || '';
                const newLastSourceDate = (ymd > prevLast) ? ymd : prevLast;
                await AppDB.semantic_memories.update(existing.id, {
                    category, subject, key, value,
                    content: value,
                    source: 'user_corrected',
                    confidence: 1.0,
                    lastSourceDate: newLastSourceDate,
                    updatedAt: now
                });
            } else {
                await AppDB.semantic_memories.add({
                    contactId: cidStr,
                    category, subject, key, value,
                    content: value,
                    source: 'user_corrected',
                    sourceDate: ymd,
                    lastSourceDate: ymd,
                    confidence: 1.0,
                    sourceMemoryIds: [],
                    createdAt: now,
                    updatedAt: now
                });
            }

            this.closeSemanticAdd();
            await this._t74LoadAndRenderCategories(this.currentContactId);
            this.showToast(existing ? '已覆盖' : '已添加');
            vibrate();
        } catch (e) {
        }
    },

    // ==================== T7.5 情感记忆 + 自我成长 ====================

    // emotional 一级页
    async openEmotionalTypes(contactId) {
        if (!contactId) return;
        const page = document.getElementById('memory-emotional-types');
        if (!page) return;
        await this._t75LoadAndRenderEmotionalTypes(contactId);
        page.classList.add('active');
        NavigationManager.push('memory-emotional-types');
        vibrate();
    },

    hideEmotionalTypes() {
        const page = document.getElementById('memory-emotional-types');
        if (page) {
            page.classList.remove('active');
            NavigationManager.pop();
        }
    },

    async _t75LoadAndRenderEmotionalTypes(contactId) {
        try {
            const cidStr = String(contactId);
            const cidNum = typeof contactId === 'number' ? contactId : parseInt(contactId);
            const keys = !isNaN(cidNum) ? [cidStr, cidNum] : [cidStr];

            const all = await AppDB.emotional_memories
                .where('contactId').anyOf(keys)
                .toArray();

            const KNOWN = new Set(['emotion_association', 'emotional_peak', 'emotional_pattern']);
            const counts = new Map();
            for (const m of all) {
                if (KNOWN.has(m.type)) {
                    counts.set(m.type, (counts.get(m.type) || 0) + 1);
                }
            }

            const ORDER = ['emotion_association', 'emotional_peak', 'emotional_pattern'];
            const list = ORDER
                .filter(t => counts.has(t))
                .map(t => [t, counts.get(t)]);

            this._t75RenderEmotionalTypeList(list);
        } catch (e) {
        }
    },

    _t75RenderEmotionalTypeList(list) {
        const container = document.getElementById('t75-emotional-types-content');
        if (!container) return;

        if (list.length === 0) {
            container.innerHTML = `
                <div class="t75-empty">
                    还没有情感印记
                    <div class="t75-empty-hint">char 在与你互动中会自动记录情绪关联、高峰和模式</div>
                </div>
            `;
            return;
        }

        container.innerHTML = list.map(([type, count]) => `
            <div class="t75-type-card" onclick="MemoryManager.openEmotionalDetail('${type}')">
                <span class="t75-type-name">${this._t75GetEmotionalTypeLabel(type)}</span>
                <span class="t75-type-count">${count} 条</span>
                <svg class="t75-type-arrow" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M7 4l6 6-6 6"/>
                </svg>
            </div>
        `).join('');
    },

    // emotional 二级页
    async openEmotionalDetail(type) {
        if (!this.currentContactId) return;
        this.currentEmotionalType = type;
        const page = document.getElementById('memory-emotional-detail');
        const titleEl = document.getElementById('t75-emotional-detail-title');
        if (!page) return;
        if (titleEl) titleEl.textContent = this._t75GetEmotionalTypeLabel(type);
        await this._t75LoadAndRenderEmotionalDetail(this.currentContactId, type);
        page.classList.add('active');
        NavigationManager.push('memory-emotional-detail');
        vibrate();
    },

    hideEmotionalDetail() {
        const page = document.getElementById('memory-emotional-detail');
        if (page) {
            page.classList.remove('active');
            NavigationManager.pop();
        }
    },

    async _t75LoadAndRenderEmotionalDetail(contactId, type) {
        try {
            const cidStr = String(contactId);
            const cidNum = typeof contactId === 'number' ? contactId : parseInt(contactId);
            const keys = !isNaN(cidNum) ? [cidStr, cidNum] : [cidStr];

            const all = await AppDB.emotional_memories
                .where('contactId').anyOf(keys)
                .toArray();
            const filtered = all.filter(m => m.type === type);

            if (type === 'emotional_peak') {
                // 按情绪标签分组，组内按 date 降序（同 date 用 peakIntensity 兜底）
                // 组间按"组内最新 date"降序（最近活跃情绪在前）
                const groups = new Map();
                for (const m of filtered) {
                    const emo = (String(m.emotion || '').trim()) || '其他';
                    if (!groups.has(emo)) groups.set(emo, []);
                    groups.get(emo).push(m);
                }
                for (const items of groups.values()) {
                    items.sort((a, b) => {
                        const dc = String(b.date || '').localeCompare(String(a.date || ''));
                        if (dc !== 0) return dc;
                        return (b.peakIntensity || 0) - (a.peakIntensity || 0);
                    });
                }
                const groupArray = Array.from(groups.entries()).map(([emo, items]) => ({
                    emotion: emo,
                    items,
                    latestDate: items[0]?.date || ''
                }));
                groupArray.sort((a, b) => String(b.latestDate || '').localeCompare(String(a.latestDate || '')));
                this._t75RenderEmotionalPeakGroups(groupArray);
            } else {
                filtered.sort((a, b) => (b.id || 0) - (a.id || 0));
                this._t75RenderEmotionalCards(filtered);
            }
        } catch (e) {
        }
    },

    _t75RenderEmotionalPeakGroups(groups) {
        const container = document.getElementById('t75-emotional-detail-content');
        if (!container) return;

        if (!groups || groups.length === 0) {
            container.innerHTML = '<div class="t75-empty">这个分类还没有记忆</div>';
            return;
        }

        const escape = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        container.innerHTML = groups.map((g, idx) => `
            <div class="t75-emotion-group" data-group-idx="${idx}">
                <div class="t75-emotion-group-header" onclick="MemoryManager._t75ToggleGroup(${idx})">
                    <span class="t75-emotion-group-name">${escape(g.emotion)}</span>
                    <span class="t75-emotion-group-meta">
                        <span class="t75-emotion-group-count">${g.items.length}</span>
                        <span class="t75-emotion-group-chevron">▾</span>
                    </span>
                </div>
                <div class="t75-emotion-group-body">
                    ${g.items.map(m => this._t75RenderEmotionalCard(m)).join('')}
                </div>
            </div>
        `).join('');
    },

    _t75ToggleGroup(idx) {
        const el = document.querySelector(`.t75-emotion-group[data-group-idx="${idx}"]`);
        if (el) el.classList.toggle('t75-collapsed');
    },

    _t75RenderEmotionalCards(memories) {
        const container = document.getElementById('t75-emotional-detail-content');
        if (!container) return;

        if (memories.length === 0) {
            container.innerHTML = '<div class="t75-empty">这个分类还没有记忆</div>';
            return;
        }

        container.innerHTML = memories.map(m => this._t75RenderEmotionalCard(m)).join('');
    },

    _t75RenderEmotionalCard(m) {
        const escape = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

        let bodyHtml = '';
        let chipsHtml = '';

        if (m.type === 'emotion_association') {
            const trigger = escape(m.trigger);
            const emo = escape(m.associatedEmotion);
            bodyHtml = `<div class="t75-card-title">提到"${trigger}"时 → ${emo}</div>`;
            if (typeof m.intensity === 'number') {
                chipsHtml += `<span class="t75-meta-chip t75-meta-strong">关联强度 ${Math.round(m.intensity * 100)}%</span>`;
            }
            const memCount = (m.sourceMemoryIds || []).length;
            if (memCount > 0) {
                chipsHtml += `<span class="t75-meta-chip t75-meta-time">来源 ${memCount} 条</span>`;
            }
        } else if (m.type === 'emotional_peak') {
            bodyHtml = `<div class="t75-card-title">${escape(m.emotion)}</div>`;
            if (m.context) bodyHtml += `<div class="t75-card-context">↪ ${escape(m.context)}</div>`;
            // 时间行：AI 感知时段（自然语言）+ 用户看的精准时间（HH:MM）
            const peakTimeSpan = (m.timeSpan && m.timeSpan !== '未知') ? m.timeSpan : '';
            const peakPreciseTime = (m.startTime && m.endTime) ? `${m.startTime}-${m.endTime}` : '';
            if (peakTimeSpan || peakPreciseTime) {
                bodyHtml += `<div class="t75-card-time">🕐 ${escape(peakTimeSpan)}${peakTimeSpan && peakPreciseTime ? ' · ' : ''}${escape(peakPreciseTime)}</div>`;
            }
            if (typeof m.peakIntensity === 'number') {
                chipsHtml += `<span class="t75-meta-chip t75-meta-strong">强度 ${Math.round(m.peakIntensity * 100)}%</span>`;
            }
            if (m.date) chipsHtml += `<span class="t75-meta-chip t75-meta-time">${escape(m.date)}</span>`;
        } else if (m.type === 'emotional_pattern') {
            bodyHtml = `<div class="t75-card-title">${escape(m.pattern)}</div>`;
            if (m.trend) chipsHtml += `<span class="t75-meta-chip t75-meta-trend">${escape(m.trend)}</span>`;
            if (m.timespan) chipsHtml += `<span class="t75-meta-chip t75-meta-time">${escape(m.timespan)}</span>`;
            if (m.evidence) bodyHtml += `<div class="t75-card-evidence">${escape(m.evidence)}</div>`;
        } else {
            bodyHtml = `<div class="t75-card-title">未知类型</div>`;
        }

        return `
            <div class="t75-card" data-id="${m.id}">
                ${bodyHtml}
                ${chipsHtml ? `<div class="t75-card-chips">${chipsHtml}</div>` : ''}
                <div class="t75-card-actions">
                    <button class="t75-action-btn" onclick="MemoryManager.openEmotionalEdit(${m.id})">修正</button>
                    <button class="t75-action-btn danger" onclick="MemoryManager.deleteEmotional(${m.id})">删除</button>
                </div>
            </div>
        `;
    },

    _t75GetEmotionalTypeLabel(type) {
        const map = {
            'emotion_association': '情绪关联',
            'emotional_peak': '情绪高峰',
            'emotional_pattern': '情绪模式'
        };
        return map[type] || '其他';
    },

    // emotional 编辑（动态字段配置）
    async openEmotionalEdit(memoryId) {
        try {
            const memory = await AppDB.emotional_memories.get(memoryId);
            if (!memory) return;

            const FIELDS = {
                emotion_association: [
                    { key: 'trigger', label: '触发词' },
                    { key: 'associatedEmotion', label: '关联情绪' }
                ],
                emotional_peak: [
                    { key: 'emotion', label: '情绪' },
                    { key: 'context', label: '情境描述' }
                ],
                emotional_pattern: [
                    { key: 'pattern', label: '模式描述' },
                    { key: 'evidence', label: '证据' }
                ]
            };

            const config = FIELDS[memory.type];
            if (!config) {
                alert('该类型暂不支持编辑');
                return;
            }

            const overlay = document.getElementById('t75-emotional-edit-overlay');
            const titleEl = document.getElementById('t75-emotional-edit-title');
            const f1Label = document.getElementById('t75-emotional-field1-label');
            const f1Input = document.getElementById('t75-emotional-field1');
            const f2Label = document.getElementById('t75-emotional-field2-label');
            const f2Input = document.getElementById('t75-emotional-field2');
            if (!overlay || !f1Input || !f2Input) return;

            if (titleEl) titleEl.textContent = `修正${this._t75GetEmotionalTypeLabel(memory.type)}`;
            if (f1Label) f1Label.textContent = config[0].label;
            f1Input.value = memory[config[0].key] || '';
            f1Input.dataset.fieldKey = config[0].key;
            if (f2Label) f2Label.textContent = config[1].label;
            f2Input.value = memory[config[1].key] || '';
            f2Input.dataset.fieldKey = config[1].key;

            overlay.dataset.memoryId = String(memoryId);
            overlay.dataset.memoryType = memory.type;
            overlay.classList.add('active');
            setTimeout(() => f1Input.focus(), 50);
        } catch (e) {
        }
    },

    closeEmotionalEdit() {
        const overlay = document.getElementById('t75-emotional-edit-overlay');
        if (overlay) overlay.classList.remove('active');
    },

    async saveEmotionalEdit() {
        try {
            const overlay = document.getElementById('t75-emotional-edit-overlay');
            if (!overlay) return;

            const memoryId = parseInt(overlay.dataset.memoryId);
            if (isNaN(memoryId)) return;

            const f1Input = document.getElementById('t75-emotional-field1');
            const f2Input = document.getElementById('t75-emotional-field2');
            if (!f1Input || !f2Input) return;

            const f1Key = f1Input.dataset.fieldKey;
            const f2Key = f2Input.dataset.fieldKey;
            const f1Value = f1Input.value.trim();
            const f2Value = f2Input.value.trim();

            if (!f1Key || !f2Key) return;
            if (!f1Value || !f2Value) {
                alert('两个字段都不能为空');
                return;
            }

            const updates = {};
            updates[f1Key] = f1Value;
            updates[f2Key] = f2Value;

            await AppDB.emotional_memories.update(memoryId, updates);
            this.closeEmotionalEdit();
            await this._t75LoadAndRenderEmotionalDetail(this.currentContactId, this.currentEmotionalType);
            this.showToast('已修正');
            vibrate();
        } catch (e) {
        }
    },

    async deleteEmotional(memoryId) {
        if (!confirm('确定要删除这条情感记忆吗？')) return;

        try {
            await AppDB.emotional_memories.delete(memoryId);
            await this._t75LoadAndRenderEmotionalDetail(this.currentContactId, this.currentEmotionalType);
            this.showToast('已删除');
            vibrate();
        } catch (e) {
        }
    },

    // self 一级页
    async openSelfTypes(contactId) {
        if (!contactId) return;
        const page = document.getElementById('memory-self-types');
        if (!page) return;
        await this._t75LoadAndRenderSelfTypes(contactId);
        page.classList.add('active');
        NavigationManager.push('memory-self-types');
        vibrate();
    },

    hideSelfTypes() {
        const page = document.getElementById('memory-self-types');
        if (page) {
            page.classList.remove('active');
            NavigationManager.pop();
        }
    },

    async _t75LoadAndRenderSelfTypes(contactId) {
        try {
            const cidStr = String(contactId);
            const cidNum = typeof contactId === 'number' ? contactId : parseInt(contactId);
            const keys = !isNaN(cidNum) ? [cidStr, cidNum] : [cidStr];

            const all = await AppDB.self_memories
                .where('contactId').anyOf(keys)
                .toArray();

            const KNOWN = new Set(['growth', 'reflection', 'preference_change', 'mood', 'narrative']);
            const counts = new Map();
            for (const m of all) {
                if (KNOWN.has(m.type)) {
                    counts.set(m.type, (counts.get(m.type) || 0) + 1);
                }
            }

            const ORDER = ['growth', 'reflection', 'preference_change', 'mood', 'narrative'];
            const list = ORDER
                .filter(t => counts.has(t))
                .map(t => [t, counts.get(t)]);

            this._t75RenderSelfTypeList(list);
        } catch (e) {
        }
    },

    _t75RenderSelfTypeList(list) {
        const container = document.getElementById('t75-self-types-content');
        if (!container) return;

        if (list.length === 0) {
            container.innerHTML = `
                <div class="t75-empty">
                    还没有自我成长记录
                    <div class="t75-empty-hint">char 会在长期互动中自动生成关系叙事和成长反思</div>
                </div>
            `;
            return;
        }

        container.innerHTML = list.map(([type, count]) => `
            <div class="t75-type-card" onclick="MemoryManager.openSelfDetail('${type}')">
                <span class="t75-type-name">${this._t75GetSelfTypeLabel(type)}</span>
                <span class="t75-type-count">${count} 条</span>
                <svg class="t75-type-arrow" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M7 4l6 6-6 6"/>
                </svg>
            </div>
        `).join('');
    },

    // self 二级页
    async openSelfDetail(type) {
        if (!this.currentContactId) return;
        this.currentSelfType = type;
        const page = document.getElementById('memory-self-detail');
        const titleEl = document.getElementById('t75-self-detail-title');
        if (!page) return;
        if (titleEl) titleEl.textContent = this._t75GetSelfTypeLabel(type);
        await this._t75LoadAndRenderSelfDetail(this.currentContactId, type);
        page.classList.add('active');
        NavigationManager.push('memory-self-detail');
        vibrate();
    },

    hideSelfDetail() {
        const page = document.getElementById('memory-self-detail');
        if (page) {
            page.classList.remove('active');
            NavigationManager.pop();
        }
    },

    async _t75LoadAndRenderSelfDetail(contactId, type) {
        try {
            const cidStr = String(contactId);
            const cidNum = typeof contactId === 'number' ? contactId : parseInt(contactId);
            const keys = !isNaN(cidNum) ? [cidStr, cidNum] : [cidStr];

            const all = await AppDB.self_memories
                .where('contactId').anyOf(keys)
                .toArray();
            const filtered = all.filter(m => m.type === type);
            filtered.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

            this._t75RenderSelfCards(filtered);
        } catch (e) {
        }
    },

    _t75RenderSelfCards(memories) {
        const container = document.getElementById('t75-self-detail-content');
        if (!container) return;

        if (memories.length === 0) {
            container.innerHTML = '<div class="t75-empty">这个分类还没有记忆</div>';
            return;
        }

        container.innerHTML = memories.map(m => this._t75RenderSelfCard(m)).join('');
    },

    _t75RenderSelfCard(m) {
        const escape = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

        if (m.type === 'narrative') {
            let metaLines = '';
            if (m.dateRange) metaLines += `时间跨度：${escape(m.dateRange)}<br>`;
            if (m.date) metaLines += `生成于：${escape(m.date)}`;

            return `
                <div class="t75-card narrative" data-id="${m.id}">
                    <div class="t75-card-narrative-content">${escape(m.content)}</div>
                    ${metaLines ? `<div class="t75-card-narrative-meta">${metaLines}</div>` : ''}
                    <div class="t75-card-actions">
                        <button class="t75-action-btn" onclick="MemoryManager.openSelfEdit(${m.id})">修正</button>
                        <button class="t75-action-btn danger" onclick="MemoryManager.deleteSelf(${m.id})">删除</button>
                    </div>
                </div>
            `;
        }

        return `
            <div class="t75-card" data-id="${m.id}">
                <div class="t75-card-context">${escape(m.content)}</div>
                ${m.date ? `<div class="t75-card-times">${escape(m.date)}</div>` : ''}
                <div class="t75-card-actions">
                    <button class="t75-action-btn" onclick="MemoryManager.openSelfEdit(${m.id})">修正</button>
                    <button class="t75-action-btn danger" onclick="MemoryManager.deleteSelf(${m.id})">删除</button>
                </div>
            </div>
        `;
    },

    _t75GetSelfTypeLabel(type) {
        const map = {
            'growth': '成长',
            'reflection': '反思',
            'preference_change': '偏好变化',
            'mood': '心情',
            'narrative': '关系叙事'
        };
        return map[type] || '其他';
    },

    // self 编辑（content 单字段）
    async openSelfEdit(memoryId) {
        try {
            const memory = await AppDB.self_memories.get(memoryId);
            if (!memory) return;

            const overlay = document.getElementById('t75-self-edit-overlay');
            const contentInput = document.getElementById('t75-self-edit-content');
            if (!overlay || !contentInput) return;

            contentInput.value = memory.content || '';
            overlay.dataset.memoryId = String(memoryId);
            overlay.classList.add('active');
            setTimeout(() => contentInput.focus(), 50);
        } catch (e) {
        }
    },

    closeSelfEdit() {
        const overlay = document.getElementById('t75-self-edit-overlay');
        if (overlay) overlay.classList.remove('active');
    },

    async saveSelfEdit() {
        try {
            const overlay = document.getElementById('t75-self-edit-overlay');
            if (!overlay) return;

            const memoryId = parseInt(overlay.dataset.memoryId);
            if (isNaN(memoryId)) return;

            const content = (document.getElementById('t75-self-edit-content')?.value || '').trim();
            if (!content) {
                alert('内容不能为空');
                return;
            }

            await AppDB.self_memories.update(memoryId, { content });
            this.closeSelfEdit();
            await this._t75LoadAndRenderSelfDetail(this.currentContactId, this.currentSelfType);
            this.showToast('已修正');
            vibrate();
        } catch (e) {
        }
    },

    async deleteSelf(memoryId) {
        if (!confirm('确定要删除这条记忆吗？')) return;

        try {
            await AppDB.self_memories.delete(memoryId);
            await this._t75LoadAndRenderSelfDetail(this.currentContactId, this.currentSelfType);
            this.showToast('已删除');
            vibrate();
        } catch (e) {
        }
    },

    // ==================== T7.6 关系时间线 ====================

    async _t76LoadAndDraw(contactId) {
        try {
            const baseline = (typeof window.getEmotionalBaseline === 'function')
                ? await window.getEmotionalBaseline(contactId)
                : null;

            const series = this._t76ComputeSeries(baseline);

            if (series.length < 2) {
                this._t76RenderEmpty('关系还在初步建立，多互动后会显示走向曲线');
                return;
            }

            const [coreNodes, ritualNodes] = await Promise.all([
                this._t76LoadCoreNodes(contactId),
                this._t76LoadRitualNodes(contactId)
            ]);

            // 过滤范围内节点
            const minDate = series[0].date;
            const maxDate = series[series.length - 1].date;
            const coreFiltered = coreNodes.filter(n => n.date >= minDate && n.date <= maxDate);
            const ritualFiltered = ritualNodes.filter(n => n.date >= minDate && n.date <= maxDate);

            this._t76DrawCanvas(series, coreFiltered, ritualFiltered);

            // 更新坐标轴日期
            const startEl = document.getElementById('t76-date-start');
            const endEl = document.getElementById('t76-date-end');
            if (startEl) startEl.textContent = minDate;
            if (endEl) endEl.textContent = maxDate;

            this._t76RenderLegend(series.length, coreFiltered.length, ritualFiltered.length);
        } catch (e) {
            this._t76RenderEmpty('加载失败');
        }
    },

    async _t76LoadCoreNodes(contactId) {
        try {
            const cidStr = String(contactId);
            const cidNum = typeof contactId === 'number' ? contactId : parseInt(contactId);
            const keys = !isNaN(cidNum) ? [cidStr, cidNum] : [cidStr];

            const all = await AppDB.core_memories
                .where('contactId').anyOf(keys)
                .toArray();
            return all
                .filter(m => m.date)
                .map(m => ({ date: m.date, content: m.content || '' }));
        } catch (e) {
            return [];
        }
    },

    async _t76LoadRitualNodes(contactId) {
        try {
            const cidStr = String(contactId);
            const cidNum = typeof contactId === 'number' ? contactId : parseInt(contactId);
            const keys = !isNaN(cidNum) ? [cidStr, cidNum] : [cidStr];

            const all = await AppDB.semantic_memories
                .where('contactId').anyOf(keys)
                .toArray();
            return all
                .filter(m => m.category === 'ritual' && m.firstOccurrence)
                .map(m => ({ date: m.firstOccurrence, meaning: m.meaning || '' }));
        } catch (e) {
            return [];
        }
    },

    _t76ComputeSeries(baseline) {
        if (!baseline || !Array.isArray(baseline.contributions) || baseline.contributions.length === 0) {
            return [];
        }

        const contribs = baseline.contributions;
        const DIMS = ['trust', 'warmth', 'security', 'dependence', 'admiration', 'pain'];

        // 反向累减得到起点
        const start = {};
        for (const d of DIMS) {
            start[d] = Number(baseline[d]) || 0;
            for (const c of contribs) {
                if (c.deltas) start[d] -= Number(c.deltas[d]) || 0;
            }
        }

        // 正向累加生成序列
        const cur = { ...start };
        const series = [];
        for (const c of contribs) {
            if (c.deltas) {
                for (const d of DIMS) {
                    cur[d] += Number(c.deltas[d]) || 0;
                }
            }
            const score = (cur.trust + cur.warmth + cur.security + cur.dependence + cur.admiration - cur.pain) / 6;
            series.push({
                date: String(c.date || ''),
                score: Math.max(-1, Math.min(1, score))
            });
        }

        return series;
    },

    _t76FindXForDate(date, series, geom) {
        if (!date || series.length < 2) return null;
        if (date < series[0].date) return null;
        if (date > series[series.length - 1].date) return null;
        for (let i = 0; i < series.length - 1; i++) {
            if (date >= series[i].date && date <= series[i + 1].date) {
                const t1 = new Date(series[i].date).getTime();
                const t2 = new Date(series[i + 1].date).getTime();
                const t = new Date(date).getTime();
                const ratio = (Number.isFinite(t1) && Number.isFinite(t2) && t2 > t1) ? (t - t1) / (t2 - t1) : 0;
                return geom.left + (i + ratio) * geom.dx;
            }
        }
        return null;
    },

    _t76InterpolateScore(date, series) {
        if (!date || series.length === 0) return 0;
        if (date <= series[0].date) return series[0].score;
        if (date >= series[series.length - 1].date) return series[series.length - 1].score;
        for (let i = 0; i < series.length - 1; i++) {
            if (date >= series[i].date && date <= series[i + 1].date) {
                const t1 = new Date(series[i].date).getTime();
                const t2 = new Date(series[i + 1].date).getTime();
                const t = new Date(date).getTime();
                const ratio = (Number.isFinite(t1) && Number.isFinite(t2) && t2 > t1) ? (t - t1) / (t2 - t1) : 0;
                return series[i].score + (series[i + 1].score - series[i].score) * ratio;
            }
        }
        return 0;
    },

    _t76DrawCanvas(series, coreNodes, ritualNodes) {
        const canvas = document.getElementById('t76-canvas');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const W = canvas.width, H = canvas.height;
        const geom = {
            left: 40,
            right: W - 16,
            top: 16,
            bottom: H - 30
        };
        geom.dx = (geom.right - geom.left) / Math.max(1, series.length - 1);
        geom.midY = (geom.top + geom.bottom) / 2;
        geom.height = geom.bottom - geom.top;

        ctx.clearRect(0, 0, W, H);

        // Y 轴中线（0 线，虚线）
        ctx.strokeStyle = '#e0e8db';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(geom.left, geom.midY);
        ctx.lineTo(geom.right, geom.midY);
        ctx.stroke();
        ctx.setLineDash([]);

        // Y 轴标签
        ctx.fillStyle = '#888';
        ctx.font = '11px sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText('+1', geom.left - 4, geom.top);
        ctx.fillText('0', geom.left - 4, geom.midY);
        ctx.fillText('-1', geom.left - 4, geom.bottom);

        // 主曲线
        ctx.strokeStyle = '#afc3b1';
        ctx.lineWidth = 1.5;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        series.forEach((p, i) => {
            const x = geom.left + i * geom.dx;
            const y = geom.midY - p.score * (geom.height / 2);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        });
        ctx.stroke();

        // 核心记忆节点
        ctx.fillStyle = '#d9a3a0';
        for (const node of coreNodes) {
            const x = this._t76FindXForDate(node.date, series, geom);
            if (x === null) continue;
            const score = this._t76InterpolateScore(node.date, series);
            const y = geom.midY - score * (geom.height / 2);
            ctx.beginPath();
            ctx.arc(x, y, 4, 0, Math.PI * 2);
            ctx.fill();
        }

        // 仪式记忆节点
        ctx.fillStyle = '#6f7f6a';
        for (const node of ritualNodes) {
            const x = this._t76FindXForDate(node.date, series, geom);
            if (x === null) continue;
            const score = this._t76InterpolateScore(node.date, series);
            const y = geom.midY - score * (geom.height / 2);
            ctx.fillRect(x - 2.5, y - 2.5, 5, 5);
        }
    },

    _t76RenderEmpty(reason) {
        const card = document.getElementById('t76-canvas-card');
        const legend = document.getElementById('t76-legend');
        if (card) {
            card.innerHTML = `
                <div class="t76-empty">
                    ${reason}
                    <div class="t76-empty-hint">情感走向需要至少 2 个变化点才能绘制</div>
                </div>
            `;
        }
        if (legend) legend.innerHTML = '';

        const startEl = document.getElementById('t76-date-start');
        const endEl = document.getElementById('t76-date-end');
        if (startEl) startEl.textContent = '';
        if (endEl) endEl.textContent = '';
    },

    _t76RenderLegend(seriesLen, coreCount, ritualCount) {
        const legend = document.getElementById('t76-legend');
        if (!legend) return;

        legend.innerHTML = `
            <div class="t76-legend-item">
                <span class="t76-legend-line"></span>
                <span>情感走向</span>
            </div>
            <div class="t76-legend-item">
                <span class="t76-legend-dot"></span>
                <span>核心记忆</span>
                <span class="t76-legend-count">${coreCount} 个</span>
            </div>
            <div class="t76-legend-item">
                <span class="t76-legend-square"></span>
                <span>仪式日</span>
                <span class="t76-legend-count">${ritualCount} 个</span>
            </div>
            <div class="t76-legend-total">数据范围：${seriesLen} 个变化点</div>
        `;
    }
};

// 挂载到全局
window.MemoryManager = MemoryManager;
