/**
 * 我谕（WuYu）：自定义道具系统
 *
 * 用户作为造物者,自定义虚拟道具(名字、用法、char 认知、buff、触发/结束条件),
 * 递交后融入 char 接下来的活动聊天,buff 期间影响 char 的行为。
 *
 * 集成模式:仿 ChatBGMManager,全局对象 + 钩子被 wechat.js 调用。
 *
 * 数据库表(database.js v26):
 *   wuyuItems  : 全局道具库
 *   wuyuActive : 每个 char 当前生效的一件(单槽位,主键=contactId)
 */
const WuYuManager = {
    currentContactId: null,
    activeRecord: null,            // 当前 char 的 wuyuActive 缓存
    _editingId: null,              // 编辑器当前编辑的 item.id (null=新建)
    _pendingDeliverItem: null,     // 等待递交确认的 item
    _chipDurationTimer: null,      // chip duration 模式定时器句柄(phase 2)

    init() {
        this._bindLibraryUI();
        this._bindEditorUI();
        this._bindDeliverUI();
        this._bindActiveBannerUI();
        this._bindChipUI();
    },

    // ============ wechat.js 调用的钩子 ============

    async onEnterChatPage(contactId) {
        // 立即清旧状态(防止 _doOpenContactChat 路径切换 char 时 chip 残留 + 状态机误推)
        this._hideChip();
        this.activeRecord = null;

        this.currentContactId = contactId;
        if (!contactId || typeof AppDB === 'undefined') return;
        try {
            this.activeRecord = await AppDB.wuyuActive.get(contactId);
            await this._checkDurationExpired();
        } catch(e) { console.warn('[WuYu] onEnter', e); }
        this._renderChip();
    },

    onLeaveChatPage() {
        this._hideChip();
        this.currentContactId = null;
        this.activeRecord = null;
        ['wuyu-library-modal', 'wuyu-editor-modal', 'wuyu-deliver-modal'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
    },

    onSwitchContact() {
        this.currentContactId = null;
        this.activeRecord = null;
        this._hideChip();
    },

    /**
     * addMessage 主成功 return 前回调,只对 user/ai 主消息触发
     * narrator/proactive/跨聊天均已早 return,不会进到这里
     */
    async onMessageWritten(type, content, contactId, messageType) {
        if (!contactId || contactId !== this.currentContactId) return;
        if (!this.activeRecord) return;
        // 只响应纯文本消息;跳过 bgm/image/redpacket/transfer/voice/video 等特殊卡片
        if (messageType && messageType !== 'text') return;
        const text = (typeof content === 'string') ? content : '';
        if (this.activeRecord.state === 'pending') {
            await this._tickPending(type, text);
        } else if (this.activeRecord.state === 'active') {
            await this._tickActive(type, text);
        }
    },

    /**
     * 拼接当前 contactId 的道具系统提示词
     */
    getSystemPrompt(contactId) {
        if (!this.activeRecord || this.activeRecord.contactId !== contactId) return '';
        const item = this.activeRecord.itemSnapshot;
        if (!item) return '';

        const lines = [];
        lines.push('\n\n[我谕道具 · 必须严格扮演]');
        lines.push('你受一件道具影响，必须真实演绎其设定，不可忽视、否认或淡化。');

        // 道具档案
        lines.push(`\n道具：${item.name}${item.emoji ? ' ' + item.emoji : ''}`);
        if (item.appearance) lines.push(`形态：${item.appearance}`);
        if (item.charCognition) lines.push(`你的认知：${item.charCognition}`);
        if (item.usage) lines.push(`作用：${item.usage}`);

        if (this.activeRecord.state === 'pending') {
            lines.push('\n当前：物品在场景中，效果未启动。按"你的认知"真实感知它。接触它后效果开始生效。');
        } else if (this.activeRecord.state === 'active') {
            lines.push('\n当前：效果生效中。');
            if (item.buffEffect) {
                lines.push(`你的表现：${item.buffEffect}`);
            } else {
                lines.push('表现基于"作用"自然演绎。');
            }
            lines.push('从这条起每一条回复都持续真实地体现这个状态——语气/反应/动作/思绪受影响，不中途遗忘，不"恢复正常"，不主动解释。');
        }

        return lines.join('\n');
    },

    // ============ 公开 UI 入口 ============

    async openLibrary(contactId) {
        // 群聊兜底:即使按钮被绕过,也拒绝群聊
        if (typeof contactId === 'string' && contactId.startsWith('group_')) {
            if (typeof showToast === 'function') showToast('我谕仅支持单聊');
            return;
        }
        if (contactId) this.currentContactId = contactId;
        if (this.currentContactId && typeof AppDB !== 'undefined') {
            try {
                this.activeRecord = await AppDB.wuyuActive.get(this.currentContactId);
                await this._checkDurationExpired();
            } catch(e) { console.warn('[WuYu] reload activeRecord', e); }
        }
        await this._renderLibrary();
        const modal = document.getElementById('wuyu-library-modal');
        if (modal) modal.style.display = 'flex';
    },

    closeAll() {
        ['wuyu-library-modal', 'wuyu-editor-modal', 'wuyu-deliver-modal'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
    },

    // ============ 数据 CRUD ============

    async listItems() {
        if (typeof AppDB === 'undefined') return [];
        try {
            const items = await AppDB.wuyuItems.toArray();
            // 最近使用置顶,其次按 updatedAt 倒序
            return items.sort((a, b) => {
                const aT = a.lastUsedAt || 0, bT = b.lastUsedAt || 0;
                if (aT !== bT) return bT - aT;
                return (b.updatedAt || 0) - (a.updatedAt || 0);
            });
        } catch(e) { console.error('[WuYu] listItems', e); return []; }
    },

    async getItem(id) {
        try { return await AppDB.wuyuItems.get(id); } catch(e) { return null; }
    },

    async saveItem(item) {
        item.updatedAt = Date.now();
        if (!item.id) {
            item.createdAt = item.updatedAt;
            return await AppDB.wuyuItems.add(item);
        } else {
            await AppDB.wuyuItems.put(item);
            return item.id;
        }
    },

    async deleteItem(id) {
        try { await AppDB.wuyuItems.delete(id); } catch(e) { console.warn('[WuYu] deleteItem', e); }
    },

    // ============ 递交 / 撤回 / 过期 ============

    async deliverItem(itemId) {
        if (!this.currentContactId) return;
        const item = await this.getItem(itemId);
        if (!item) return;

        const isImmediate = !item.trigger || item.trigger.mode !== 'keyword';
        const now = Date.now();
        const record = {
            contactId: this.currentContactId,
            itemId: item.id,
            itemSnapshot: JSON.parse(JSON.stringify(item)),
            state: isImmediate ? 'active' : 'pending',
            deliveredAt: now,
            activatedAt: isImmediate ? now : null,
            msgCounterRemaining: (item.end && item.end.mode === 'msgCount') ? item.end.msgCount : null,
            endHitCounter: 0,
            triggerHitCounter: 0,
            pendingMsgCounter: 0
        };
        try {
            await AppDB.wuyuActive.put(record);
            this.activeRecord = record;

            // lastUsedAt 更新
            item.lastUsedAt = now;
            await AppDB.wuyuItems.put(item);
        } catch(e) { console.error('[WuYu] deliverItem write', e); return; }

        // 入场旁白
        const enterText = (item.enterNarration && item.enterNarration.trim()) ||
            `[${item.emoji ? item.emoji + ' ' : ''}${item.name} 出现了]`;
        this._renderChip();
        await this._injectNarrator(enterText);
    },

    async revokeActive() {
        if (!this.activeRecord) return;
        const item = this.activeRecord.itemSnapshot;
        try { await AppDB.wuyuActive.delete(this.activeRecord.contactId); } catch(e) {}
        this.activeRecord = null;
        this._hideChip();
        await this._injectNarrator(`[${(item && item.name) || '道具'} 被收回了]`);
    },

    async _expire(reason) {
        if (!this.activeRecord) return;
        const item = this.activeRecord.itemSnapshot;
        const exitText = (item && item.exitNarration && item.exitNarration.trim()) ||
            `[${(item && item.name) || '道具'} 的效果消退了]`;
        try { await AppDB.wuyuActive.delete(this.activeRecord.contactId); } catch(e) {}
        this.activeRecord = null;
        this._hideChip();
        await this._injectNarrator(exitText);
    },

    // ============ 状态机推进 ============

    async _tickPending(type, text) {
        const item = this.activeRecord.itemSnapshot;
        const trig = item.trigger || {};
        // 触发关键词只扫 char(ai) 消息,不扫 user 自己的话
        if (text && type === 'ai') {
            const hits = (trig.keywords || []).reduce((n, kw) => n + this._countMatches(text, kw), 0);
            if (hits > 0) {
                this.activeRecord.triggerHitCounter += hits;
                if (this.activeRecord.triggerHitCounter >= (trig.hitCount || 1)) {
                    this.activeRecord.state = 'active';
                    this.activeRecord.activatedAt = Date.now();
                    if (item.end && item.end.mode === 'msgCount') {
                        this.activeRecord.msgCounterRemaining = item.end.msgCount;
                    }
                    try { await AppDB.wuyuActive.put(this.activeRecord); } catch(e) {}
                    this._renderChip();
                    return;
                }
            }
        }
        // 超时计数:type==='ai' 才算一条 char 消息
        if (type === 'ai' && trig.timeoutMsgs) {
            this.activeRecord.pendingMsgCounter = (this.activeRecord.pendingMsgCounter || 0) + 1;
            if (this.activeRecord.pendingMsgCounter >= trig.timeoutMsgs) {
                await this._expire('pending-timeout');
                return;
            }
        }
        try { await AppDB.wuyuActive.put(this.activeRecord); } catch(e) {}
        this._renderChip();
    },

    async _tickActive(type, text) {
        const item = this.activeRecord.itemSnapshot;
        const end = item.end || {};
        // msgCount:每条 ai 消息扣 1
        if (end.mode === 'msgCount' && type === 'ai') {
            this.activeRecord.msgCounterRemaining = (this.activeRecord.msgCounterRemaining || 0) - 1;
            if (this.activeRecord.msgCounterRemaining <= 0) {
                await this._expire('msgCount-exhausted');
                return;
            }
        }
        // keyword:只扫 char(ai) 消息,不扫 user 自己的话
        if (end.mode === 'keyword' && text && type === 'ai') {
            const hits = (end.keywords || []).reduce((n, kw) => n + this._countMatches(text, kw), 0);
            if (hits > 0) {
                this.activeRecord.endHitCounter = (this.activeRecord.endHitCounter || 0) + hits;
                if (this.activeRecord.endHitCounter >= (end.hitCount || 1)) {
                    await this._expire('keyword-hit');
                    return;
                }
            }
        }
        // duration:在 onEnterChatPage / openLibrary 调 _checkDurationExpired,这里不主动检查
        try { await AppDB.wuyuActive.put(this.activeRecord); } catch(e) {}
        this._renderChip();
    },

    async _checkDurationExpired() {
        if (!this.activeRecord || this.activeRecord.state !== 'active') return;
        const item = this.activeRecord.itemSnapshot;
        if (!item || !item.end || item.end.mode !== 'duration') return;
        const elapsedMin = (Date.now() - (this.activeRecord.activatedAt || this.activeRecord.deliveredAt)) / 60000;
        if (elapsedMin >= item.end.durationMin) {
            await this._expire('duration-elapsed');
        }
    },

    _countMatches(text, kw) {
        if (!kw) return 0;
        const lower = String(text).toLowerCase();
        const k = String(kw).toLowerCase();
        let count = 0, idx = 0;
        while ((idx = lower.indexOf(k, idx)) !== -1) { count++; idx += k.length; }
        return count;
    },

    // ============ 旁白插入 ============

    async _injectNarrator(text) {
        if (!text || !this.currentContactId) return;
        if (typeof ChatManager === 'undefined' || !ChatManager.addMessage) return;
        try {
            // 去掉方括号包装(phase 4 改为卡片样式后,卡片本身即视觉标识)
            let cleanText = String(text).trim();
            if (cleanText.startsWith('[') && cleanText.endsWith(']')) {
                cleanText = cleanText.slice(1, -1).trim();
            }
            // type='narrator' 走 addMessage 的 messageType==='narrator' 分支
            // extraData.wuyuCard 让 wechat.js 给元素加 wuyu-card-narrator class
            // narrator 分支早 return,不会触发末尾的 onMessageWritten 自激
            await ChatManager.addMessage(
                'narrator', cleanText, 'narrator',
                { wuyuCard: true }, null, null, this.currentContactId
            );
        } catch(e) { console.warn('[WuYu] inject narrator', e); }
    },

    // ============ UI 渲染 ============

    async _renderLibrary() {
        const listEl = document.getElementById('wuyu-list');
        const emptyEl = document.getElementById('wuyu-empty');
        const bannerEl = document.getElementById('wuyu-active-banner');
        if (!listEl || !emptyEl || !bannerEl) return;

        // 当前生效横幅
        if (this.activeRecord && this.activeRecord.itemSnapshot) {
            const it = this.activeRecord.itemSnapshot;
            const emojiEl = document.getElementById('wuyu-active-emoji');
            const textEl = document.getElementById('wuyu-active-text');
            if (emojiEl) emojiEl.textContent = it.emoji || '✦';
            const stateText = this.activeRecord.state === 'pending' ? '待触发' : '生效中';
            if (textEl) textEl.textContent = `${it.name} · ${stateText}`;
            bannerEl.style.display = 'flex';
        } else {
            bannerEl.style.display = 'none';
        }

        const items = await this.listItems();

        // 列表
        listEl.textContent = '';
        if (items.length === 0) {
            emptyEl.style.display = 'block';
            return;
        }
        emptyEl.style.display = 'none';

        const activeId = this.activeRecord ? this.activeRecord.itemId : null;
        for (const it of items) {
            listEl.appendChild(this._buildListItem(it, activeId));
        }
    },

    _buildListItem(it, activeId) {
        const li = document.createElement('li');
        li.className = 'wuyu-list-item' + (it.id === activeId ? ' is-active' : '');

        const emoji = document.createElement('div');
        emoji.className = 'wuyu-item-emoji';
        emoji.textContent = it.emoji || '✦';

        const main = document.createElement('div');
        main.className = 'wuyu-item-main';
        const nameEl = document.createElement('div');
        nameEl.className = 'wuyu-item-name';
        nameEl.textContent = it.name;
        if (it.id === activeId && this.activeRecord) {
            const tag = document.createElement('span');
            tag.className = 'wuyu-item-active-tag';
            tag.textContent = this.activeRecord.state === 'pending' ? '待触发' : '生效中';
            nameEl.appendChild(tag);
        }
        const descEl = document.createElement('div');
        descEl.className = 'wuyu-item-desc';
        descEl.textContent = (it.usage || it.charCognition || '').slice(0, 40);
        main.appendChild(nameEl);
        main.appendChild(descEl);

        const actions = document.createElement('div');
        actions.className = 'wuyu-item-actions';

        const editBtn = document.createElement('button');
        editBtn.className = 'wuyu-item-action';
        editBtn.title = '编辑';
        editBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>';
        editBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this._openEditor(it);
        });

        const giveBtn = document.createElement('button');
        giveBtn.className = 'wuyu-item-action';
        giveBtn.title = '递给 ta';
        giveBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>';
        if (this.activeRecord) {
            giveBtn.disabled = true;
            giveBtn.title = '已有道具生效中';
        }
        giveBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (this.activeRecord) return;
            this._openDeliverConfirm(it);
        });

        actions.appendChild(editBtn);
        actions.appendChild(giveBtn);

        li.appendChild(emoji);
        li.appendChild(main);
        li.appendChild(actions);
        return li;
    },

    _openEditor(item) {
        const lib = document.getElementById('wuyu-library-modal');
        if (lib) lib.style.display = 'none';
        this._fillEditor(item);
        const ed = document.getElementById('wuyu-editor-modal');
        if (ed) ed.style.display = 'flex';
    },

    _openDeliverConfirm(item) {
        this._pendingDeliverItem = item;
        const sum = document.getElementById('wuyu-deliver-summary');
        if (!sum) return;
        sum.textContent = '';

        const trig = item.trigger || {};
        const end = item.end || {};
        const lines = [
            ['', `${item.emoji || '✦'} ${item.name}`],
            ['用法', item.usage || '—'],
            ['触发', trig.mode === 'keyword'
                ? `关键词「${(trig.keywords || []).join('/')}」命中 ${trig.hitCount || 1} 次`
                : '立即触发'],
            ['退场',
                end.mode === 'msgCount' ? `${end.msgCount} 条消息后` :
                end.mode === 'duration' ? `${end.durationMin} 分钟后` :
                end.mode === 'keyword' ? `关键词「${(end.keywords || []).join('/')}」命中 ${end.hitCount || 1} 次后` :
                '—']
        ];
        for (const [k, v] of lines) {
            const div = document.createElement('div');
            div.className = 'wuyu-deliver-summary-line';
            if (k) {
                const ks = document.createElement('span');
                ks.className = 'wuyu-deliver-summary-key';
                ks.textContent = k + '：';
                div.appendChild(ks);
                div.appendChild(document.createTextNode(' ' + v));
            } else {
                div.style.fontSize = '15px';
                div.style.color = '#333';
                div.style.fontWeight = '500';
                div.textContent = v;
            }
            sum.appendChild(div);
        }
        const dm = document.getElementById('wuyu-deliver-modal');
        if (dm) dm.style.display = 'flex';
    },

    // ============ 表单填充与读取 ============

    _fillEditor(item) {
        this._editingId = (item && item.id) || null;
        const titleEl = document.getElementById('wuyu-editor-title');
        const delBtn = document.getElementById('wuyu-delete-btn');
        if (titleEl) titleEl.textContent = item ? '编辑道具' : '新建道具';
        if (delBtn) delBtn.style.display = item ? '' : 'none';

        const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = (v == null ? '' : v); };
        set('wuyu-f-name', item && item.name);
        set('wuyu-f-emoji', item && item.emoji);
        set('wuyu-f-appearance', item && item.appearance);
        set('wuyu-f-usage', item && item.usage);
        set('wuyu-f-cognition', item && item.charCognition);
        set('wuyu-f-buff', item && item.buffEffect);
        set('wuyu-f-enter', item && item.enterNarration);
        set('wuyu-f-exit', item && item.exitNarration);

        // 触发模式
        const trig = (item && item.trigger) || { mode: 'immediate', keywords: [], hitCount: 1, timeoutMsgs: null };
        this._applySegmented('trigger-mode', trig.mode || 'immediate');
        this._renderTagInput('wuyu-f-trigger-kw', trig.keywords || []);
        set('wuyu-f-trigger-hit', trig.hitCount || 1);
        set('wuyu-f-trigger-timeout', trig.timeoutMsgs);
        const tkb = document.getElementById('wuyu-trigger-keyword-block');
        if (tkb) tkb.style.display = (trig.mode === 'keyword') ? '' : 'none';

        // 结束条件
        const end = (item && item.end) || { mode: 'msgCount', msgCount: 10, durationMin: 30, keywords: [], hitCount: 3 };
        this._applySegmented('end-mode', end.mode || 'msgCount');
        set('wuyu-f-end-msgs', end.msgCount || 10);
        set('wuyu-f-end-mins', end.durationMin || 30);
        this._renderTagInput('wuyu-f-end-kw', end.keywords || []);
        set('wuyu-f-end-hit', end.hitCount || 3);
        this._showEndBlock(end.mode || 'msgCount');
    },

    _readEditor() {
        const get = (id) => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
        const getNum = (id, defv) => { const v = parseInt(get(id), 10); return isNaN(v) ? defv : v; };

        const name = get('wuyu-f-name');
        const usage = get('wuyu-f-usage');
        const cognition = get('wuyu-f-cognition');
        if (!name) { alert('请填写名字'); return null; }
        if (!usage) { alert('请填写用法/功能'); return null; }
        if (!cognition) { alert('请填写 char 认知'); return null; }

        const triggerMode = this._readSegmented('trigger-mode') || 'immediate';
        const endMode = this._readSegmented('end-mode') || 'msgCount';

        const trigger = { mode: triggerMode };
        if (triggerMode === 'keyword') {
            trigger.keywords = this._readTagInput('wuyu-f-trigger-kw');
            trigger.hitCount = Math.max(1, getNum('wuyu-f-trigger-hit', 1));
            const timeout = parseInt(get('wuyu-f-trigger-timeout'), 10);
            trigger.timeoutMsgs = isNaN(timeout) ? null : Math.max(1, timeout);
            if (trigger.keywords.length === 0) { alert('条件触发需要至少一个触发关键词'); return null; }
        }

        const end = { mode: endMode };
        if (endMode === 'msgCount') {
            end.msgCount = Math.max(1, getNum('wuyu-f-end-msgs', 10));
        } else if (endMode === 'duration') {
            end.durationMin = Math.max(1, getNum('wuyu-f-end-mins', 30));
        } else if (endMode === 'keyword') {
            end.keywords = this._readTagInput('wuyu-f-end-kw');
            end.hitCount = Math.max(1, getNum('wuyu-f-end-hit', 3));
            if (end.keywords.length === 0) { alert('关键词结束需要至少一个结束关键词'); return null; }
        }

        const item = {
            name,
            emoji: get('wuyu-f-emoji'),
            appearance: get('wuyu-f-appearance'),
            usage,
            charCognition: cognition,
            buffEffect: get('wuyu-f-buff'),
            enterNarration: get('wuyu-f-enter'),
            exitNarration: get('wuyu-f-exit'),
            trigger,
            end
        };
        if (this._editingId) item.id = this._editingId;
        return item;
    },

    // ============ Segmented 切换 ============

    _applySegmented(target, val) {
        const root = document.querySelector(`.wuyu-segmented[data-target="${target}"]`);
        if (!root) return;
        root.querySelectorAll('.wuyu-seg-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.val === val);
        });
    },

    _readSegmented(target) {
        const root = document.querySelector(`.wuyu-segmented[data-target="${target}"]`);
        if (!root) return null;
        const active = root.querySelector('.wuyu-seg-btn.active');
        return active ? active.dataset.val : null;
    },

    _showEndBlock(mode) {
        const map = {
            msgCount: 'wuyu-end-msgcount-block',
            duration: 'wuyu-end-duration-block',
            keyword: 'wuyu-end-keyword-block'
        };
        Object.entries(map).forEach(([k, id]) => {
            const el = document.getElementById(id);
            if (el) el.style.display = (k === mode) ? '' : 'none';
        });
    },

    // ============ Tag Input ============

    _renderTagInput(rootId, tags) {
        const root = document.getElementById(rootId);
        if (!root) return;
        root.textContent = '';
        for (const t of tags) {
            root.appendChild(this._buildTag(t, root));
        }
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'wuyu-tag-input-field';
        input.placeholder = '输入后按回车或逗号';
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ',' || e.key === '，') {
                e.preventDefault();
                const v = input.value.trim().replace(/[，,]/g, '');
                if (v) {
                    root.insertBefore(this._buildTag(v, root), input);
                }
                input.value = '';
            } else if (e.key === 'Backspace' && input.value === '') {
                const tags = root.querySelectorAll('.wuyu-tag');
                if (tags.length > 0) tags[tags.length - 1].remove();
            }
        });
        input.addEventListener('blur', () => {
            const v = input.value.trim().replace(/[，,]/g, '');
            if (v) {
                root.insertBefore(this._buildTag(v, root), input);
                input.value = '';
            }
        });
        root.appendChild(input);
        // 点容器空白处聚焦输入
        root.addEventListener('click', (e) => {
            if (e.target === root) input.focus();
        });
    },

    _buildTag(text, root) {
        const span = document.createElement('span');
        span.className = 'wuyu-tag';
        span.appendChild(document.createTextNode(text));
        const x = document.createElement('span');
        x.className = 'wuyu-tag-x';
        x.textContent = '×';
        x.addEventListener('click', () => span.remove());
        span.appendChild(x);
        return span;
    },

    _readTagInput(rootId) {
        const root = document.getElementById(rootId);
        if (!root) return [];
        const tags = [];
        root.querySelectorAll('.wuyu-tag').forEach(t => {
            // tag 文本 = 第一个文本节点(× span 是子元素)
            const txt = (t.firstChild && t.firstChild.nodeType === Node.TEXT_NODE) ? t.firstChild.textContent.trim() : '';
            if (txt) tags.push(txt);
        });
        // 把 input 内未提交的也算上
        const input = root.querySelector('.wuyu-tag-input-field');
        if (input) {
            const v = input.value.trim().replace(/[，,]/g, '');
            if (v) tags.push(v);
        }
        return tags;
    },

    // ============ 事件绑定 ============

    _bindLibraryUI() {
        const closeBtn = document.getElementById('wuyu-library-close');
        if (closeBtn) closeBtn.addEventListener('click', () => this.closeAll());
        const newBtn = document.getElementById('wuyu-new-btn');
        if (newBtn) newBtn.addEventListener('click', () => this._openEditor(null));
    },

    _bindEditorUI() {
        const back = document.getElementById('wuyu-editor-back');
        const close = document.getElementById('wuyu-editor-close');
        const saveBack = document.getElementById('wuyu-save-back-btn');
        const save = document.getElementById('wuyu-save-btn');
        const saveDeliver = document.getElementById('wuyu-save-deliver-btn');
        const del = document.getElementById('wuyu-delete-btn');

        const goBackToLibrary = async () => {
            const ed = document.getElementById('wuyu-editor-modal');
            if (ed) ed.style.display = 'none';
            await this._renderLibrary();
            const lib = document.getElementById('wuyu-library-modal');
            if (lib) lib.style.display = 'flex';
        };

        if (back) back.addEventListener('click', goBackToLibrary);
        if (saveBack) saveBack.addEventListener('click', goBackToLibrary);
        if (close) close.addEventListener('click', () => this.closeAll());

        if (save) save.addEventListener('click', async () => {
            const item = this._readEditor();
            if (!item) return;
            try {
                await this.saveItem(item);
                await goBackToLibrary();
            } catch(e) { console.error('[WuYu] save', e); alert('保存失败'); }
        });

        if (saveDeliver) saveDeliver.addEventListener('click', async () => {
            if (this.activeRecord) {
                alert('当前已有道具生效中,无法递交新的');
                return;
            }
            const item = this._readEditor();
            if (!item) return;
            try {
                const id = await this.saveItem(item);
                await this.deliverItem(id || item.id);
                this.closeAll();
            } catch(e) { console.error('[WuYu] save+deliver', e); alert('保存或递交失败'); }
        });

        if (del) del.addEventListener('click', async () => {
            if (!this._editingId) return;
            if (!confirm('确定删除此道具？此操作不可撤销')) return;
            try {
                await this.deleteItem(this._editingId);
                await goBackToLibrary();
            } catch(e) { console.error('[WuYu] delete', e); }
        });

        // Segmented 切换
        document.querySelectorAll('#wuyu-editor-modal .wuyu-segmented').forEach(seg => {
            const target = seg.dataset.target;
            seg.querySelectorAll('.wuyu-seg-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    seg.querySelectorAll('.wuyu-seg-btn').forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                    const val = btn.dataset.val;
                    if (target === 'trigger-mode') {
                        const tkb = document.getElementById('wuyu-trigger-keyword-block');
                        if (tkb) tkb.style.display = (val === 'keyword') ? '' : 'none';
                    } else if (target === 'end-mode') {
                        this._showEndBlock(val);
                    }
                });
            });
        });
    },

    _bindDeliverUI() {
        const close = document.getElementById('wuyu-deliver-close');
        const cancel = document.getElementById('wuyu-deliver-cancel');
        const confirmBtn = document.getElementById('wuyu-deliver-confirm');

        const goBackToLibrary = async () => {
            const dm = document.getElementById('wuyu-deliver-modal');
            if (dm) dm.style.display = 'none';
            this._pendingDeliverItem = null;
            await this._renderLibrary();
            const lib = document.getElementById('wuyu-library-modal');
            if (lib) lib.style.display = 'flex';
        };

        if (close) close.addEventListener('click', () => this.closeAll());
        if (cancel) cancel.addEventListener('click', goBackToLibrary);
        if (confirmBtn) confirmBtn.addEventListener('click', async () => {
            const item = this._pendingDeliverItem;
            this._pendingDeliverItem = null;
            this.closeAll();
            if (item && item.id) {
                try { await this.deliverItem(item.id); } catch(e) { console.error('[WuYu] deliver', e); }
            }
        });
    },

    _bindActiveBannerUI() {
        const revoke = document.getElementById('wuyu-active-revoke');
        if (revoke) revoke.addEventListener('click', async () => {
            if (!this.activeRecord) return;
            if (!confirm('确定撤回当前生效的道具？')) return;
            try {
                await this.revokeActive();
                await this._renderLibrary();
            } catch(e) { console.error('[WuYu] revoke', e); }
        });
    },

    // ============ phase 2: 常驻 chip ============

    _renderChip() {
        const bar = document.getElementById('wuyu-active-bar');
        if (!bar) return;
        if (!this.activeRecord || !this.activeRecord.itemSnapshot) {
            this._hideChip();
            return;
        }
        const r = this.activeRecord;
        const item = r.itemSnapshot;
        const emojiEl = document.getElementById('wuyu-bar-emoji');
        const textEl = document.getElementById('wuyu-bar-text');

        if (emojiEl) emojiEl.textContent = item.emoji || '✦';

        let text = item.name;
        if (r.state === 'pending') {
            bar.classList.add('is-pending');
            bar.classList.remove('is-active');
            const trig = item.trigger || {};
            const need = trig.hitCount || 1;
            const got = r.triggerHitCounter || 0;
            text = `${item.name} · 待触发(命中 ${got}/${need})`;
        } else {
            bar.classList.add('is-active');
            bar.classList.remove('is-pending');
            const end = item.end || {};
            if (end.mode === 'msgCount') {
                const left = Math.max(0, r.msgCounterRemaining || 0);
                text = `${item.name} · 还剩 ${left} 条`;
            } else if (end.mode === 'duration') {
                const elapsedMin = Math.floor((Date.now() - (r.activatedAt || r.deliveredAt)) / 60000);
                const left = Math.max(0, (end.durationMin || 0) - elapsedMin);
                text = `${item.name} · 还剩 ${left} 分钟`;
            } else if (end.mode === 'keyword') {
                const need = end.hitCount || 1;
                const got = r.endHitCounter || 0;
                text = `${item.name} · 命中 ${got}/${need}`;
            }
        }
        if (textEl) textEl.textContent = text;
        bar.style.display = 'flex';

        // duration 模式启动定时器(每 60 秒刷一次"还剩 N 分钟")
        this._stopChipTimer();
        if (r.state === 'active' && (item.end || {}).mode === 'duration') {
            this._chipDurationTimer = setInterval(() => {
                this._checkDurationExpired().then(() => this._renderChip()).catch(() => {});
            }, 60000);
        }
    },

    _hideChip() {
        const bar = document.getElementById('wuyu-active-bar');
        if (bar) {
            bar.style.display = 'none';
            bar.classList.remove('is-active', 'is-pending');
        }
        this._stopChipTimer();
    },

    _stopChipTimer() {
        if (this._chipDurationTimer) {
            clearInterval(this._chipDurationTimer);
            this._chipDurationTimer = null;
        }
    },

    _bindChipUI() {
        const bar = document.getElementById('wuyu-active-bar');
        const closeBtn = document.getElementById('wuyu-bar-close');
        if (!bar || !closeBtn) return;

        // × 按钮:二次确认+撤回(stopPropagation 防止冒泡到 bar 主体触发 openLibrary)
        closeBtn.addEventListener('click', async (e) => {
            e.stopPropagation();
            if (!this.activeRecord) return;
            if (!confirm('确定撤回当前生效的道具？')) return;
            try {
                await this.revokeActive();
            } catch(err) { console.error('[WuYu] chip revoke', err); }
        });

        // chip 主体点击 → 打开我谕库
        bar.addEventListener('click', () => {
            if (!this.currentContactId) return;
            this.openLibrary(this.currentContactId);
        });
    }
};

// 自调用初始化(仿 ChatBGMManager)
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => WuYuManager.init());
} else {
    WuYuManager.init();
}
window.WuYuManager = WuYuManager;
