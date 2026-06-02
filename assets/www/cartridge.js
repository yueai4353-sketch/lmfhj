/**
 * 宴卡 App
 * 装载外部 HTML 游戏，让 char 玩，你能看/能聊
 */

const CartridgeApp = {
    selectedFile: null,
    selectedCoverDataUrl: null,
    selectedGameId: null,   // 弹 char modal 时持有
    currentGameUrl: null,   // 当前游戏的 blob URL，关闭时 revoke
    _currentGameSession: null,  // 2.b: 当前游戏 session（含 gameId/charId/gameName/recentLogs）
    _fadeTimer: null,  // 2.c.0: 浮窗半透明 timer

    async init() {
        this.bindEvents();
        if (window.AppDBReady) {
            await window.AppDBReady;
        }
        await this.ensureBuiltinGames();
        await this.render();
    },

    bindEvents() {
        const $ = (id) => document.getElementById(id);

        $('cart-upload-btn')?.addEventListener('click', () => this.openFilePicker());
        $('cart-add-btn')?.addEventListener('click', () => this.openFilePicker());
        $('cart-file-input')?.addEventListener('change', (e) => this.onFileSelected(e));
        $('cart-cover-input')?.addEventListener('change', (e) => this.onCoverSelected(e));
        $('cart-cover-select-btn')?.addEventListener('click', () => {
            vibrate();
            $('cart-cover-input')?.click();
        });
        $('cart-cover-clear-btn')?.addEventListener('click', () => this.clearCover());
        $('cart-modal-cancel')?.addEventListener('click', () => this.closeModal());
        $('cart-modal-confirm')?.addEventListener('click', () => this.confirmUpload());

        // 1.d 新增
        $('cart-char-cancel')?.addEventListener('click', () => this.closeCharModal());
        // X 按钮：touchend 直触发（mobile 路径）；不绑 click（让 document capture 唯一处理桌面 click，零重复）
        const cartCloseBtn = $('cart-game-close');
        if (cartCloseBtn) {
            cartCloseBtn.addEventListener('touchend', (e) => {
                e.preventDefault();  // 阻止后续 click 派发，避免被 document capture 重复触发
                this.closeGame();
            });
        }
        // 2.c.0: 浮窗 click → toggle 操作面板
        $('cart-floating-chat')?.addEventListener('click', () => {
            vibrate();
            this.toggleFabPanel();
        });
        $('cart-fab-chat')?.addEventListener('click', () => {
            vibrate();
            this.hideFabPanel();
            console.log('[Cart] 聊天 - 占位');
        });
        $('cart-fab-settings')?.addEventListener('click', () => {
            vibrate();
            this.hideFabPanel();
            console.log('[Cart] 设置 - 占位');
        });
        $('cart-fab-record')?.addEventListener('click', () => {
            vibrate();
            this.hideFabPanel();
            console.log('[Cart] 记录 - 占位，当前 session:', this._currentGameSession);
        });

        // 卡片点击委托
        $('cart-grid')?.addEventListener('click', (e) => {
            const card = e.target.closest('.cart-card');
            if (!card) return;
            const id = parseInt(card.dataset.id, 10);
            if (id) this.onCardClick(id);
        });

        // 兜底 1：Esc 键关闭游戏（mobile 模拟器/触摸不响应时唯一可靠路径）
        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape') return;
            const layer = document.getElementById('cart-game-layer');
            if (layer && layer.style.display !== 'none') {
                this.closeGame();
            }
        });

        // 兜底 2：document capture 阶段拦截 X click（最早截获，绕过任何被吞风险，桌面 click 唯一路径）
        document.addEventListener('click', (e) => {
            if (e.target && e.target.closest && e.target.closest('#cart-game-close')) {
                this.closeGame();
            }
        }, true);
    },

    openFilePicker() {
        vibrate();
        document.getElementById('cart-file-input')?.click();
    },

    onFileSelected(e) {
        const file = e.target.files?.[0];
        e.target.value = '';  // 清空以便能选同一文件
        if (!file) return;

        this.selectedFile = file;
        this.selectedCoverDataUrl = null;

        const $ = (id) => document.getElementById(id);
        $('cart-form-filename').textContent = file.name;
        $('cart-form-filesize').textContent = this.formatSize(file.size);
        $('cart-form-name').value = '';
        $('cart-cover-preview').innerHTML = '<span class="cart-cover-placeholder">无</span>';
        $('cart-cover-clear-btn').style.display = 'none';

        $('cart-upload-modal').style.display = 'flex';
    },

    async onCoverSelected(e) {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;

        const apply = (dataUrl) => {
            this.selectedCoverDataUrl = dataUrl;
            const preview = document.getElementById('cart-cover-preview');
            preview.innerHTML = '';
            const img = document.createElement('img');
            img.src = dataUrl;
            img.alt = '';
            preview.appendChild(img);
            document.getElementById('cart-cover-clear-btn').style.display = '';
        };

        try {
            if (typeof compressImageFile === 'function') {
                const dataUrl = await compressImageFile(file, 1200, 0.8);
                apply(dataUrl);
            } else {
                const reader = new FileReader();
                reader.onload = (ev) => apply(ev.target.result);
                reader.readAsDataURL(file);
            }
        } catch (err) {
            console.error('封面处理失败，fallback 原图:', err);
            const reader = new FileReader();
            reader.onload = (ev) => apply(ev.target.result);
            reader.readAsDataURL(file);
        }
    },

    clearCover() {
        this.selectedCoverDataUrl = null;
        const preview = document.getElementById('cart-cover-preview');
        preview.innerHTML = '<span class="cart-cover-placeholder">无</span>';
        document.getElementById('cart-cover-clear-btn').style.display = 'none';
    },

    closeModal() {
        document.getElementById('cart-upload-modal').style.display = 'none';
        this.selectedFile = null;
        this.selectedCoverDataUrl = null;
    },

    async confirmUpload() {
        if (!this.selectedFile) return;
        const customName = document.getElementById('cart-form-name').value.trim();
        try {
            await AppDB.cartGames.add({
                fileName: this.selectedFile.name,
                customName: customName,
                blob: this.selectedFile,  // File 是 Blob 子类，可直接存
                cover: this.selectedCoverDataUrl || '',
                createdAt: Date.now(),
                lastPlayedAt: 0
            });
            this.closeModal();
            vibrate();
            if (typeof showToast === 'function') showToast('卡带已添加');
            await this.render();
        } catch (err) {
            console.error('保存卡带失败:', err);
            alert('保存失败：' + (err?.message || err));
        }
    },

    async render() {
        const emptyEl = document.getElementById('cart-empty-state');
        const gridEl = document.getElementById('cart-grid');
        if (!emptyEl || !gridEl) return;

        let games = [], contacts = [];
        try {
            games = await AppDB.cartGames.orderBy('createdAt').reverse().toArray();
            contacts = await AppDB.contacts.toArray();
        } catch (err) {
            console.error('读取列表失败:', err);
        }

        const charMap = {};
        contacts.forEach((c) => { charMap[String(c.id)] = c; });

        if (!games.length) {
            emptyEl.style.display = '';
            gridEl.style.display = 'none';
            return;
        }

        emptyEl.style.display = 'none';
        gridEl.style.display = '';
        gridEl.innerHTML = games.map((g) => this.renderCard(g, charMap)).join('');
    },

    renderCard(game, charMap) {
        const displayName = game.customName || game.fileName.replace(/\.html?$/i, '');
        const safeName = this.escapeHtml(displayName);
        const lastChar = (game.lastCharId != null && charMap)
            ? charMap[String(game.lastCharId)]
            : null;
        const sub = game.lastPlayedAt
            ? (lastChar
                ? `${this.escapeHtml(lastChar.name || '')} · ${this.formatTime(game.lastPlayedAt)}`
                : this.formatTime(game.lastPlayedAt))
            : '未玩过';
        const cover = game.cover
            ? `<img src="${this.escapeHtml(game.cover)}" alt="">`
            : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                <rect x="4" y="3" width="16" height="18" rx="1.5"/>
                <line x1="8" y1="3" x2="8" y2="6"/>
                <line x1="16" y1="3" x2="16" y2="6"/>
                <rect x="6.5" y="8" width="11" height="7" rx="0.5"/>
                <circle cx="9" cy="18" r="0.6" fill="currentColor"/>
                <circle cx="12" cy="18" r="0.6" fill="currentColor"/>
                <circle cx="15" cy="18" r="0.6" fill="currentColor"/>
               </svg>`;
        return `<div class="cart-card" data-id="${game.id}">
            <div class="cart-cover">${cover}</div>
            <div class="cart-name" title="${safeName}">${safeName}</div>
            <div class="cart-sub">${sub}</div>
        </div>`;
    },

    // ===== 1.d 卡片点击 → 选 char → 进游戏 =====

    async onCardClick(gameId) {
        vibrate();
        this.selectedGameId = gameId;
        await this.openCharSelectModal();
    },

    async openCharSelectModal() {
        await this.renderCharList();
        document.getElementById('cart-char-modal').style.display = 'flex';
    },

    closeCharModal() {
        document.getElementById('cart-char-modal').style.display = 'none';
        this.selectedGameId = null;
    },

    async renderCharList() {
        const listEl = document.getElementById('cart-char-list');
        if (!listEl) return;

        let contacts = [];
        try {
            contacts = await AppDB.contacts.toArray();
        } catch (err) {
            console.error('读取联系人失败:', err);
        }

        if (!contacts.length) {
            listEl.innerHTML = '<div class="cart-char-empty">还没有联系人，先去微信添加 char</div>';
            return;
        }

        // 找出此 game 上次玩的 char，置顶
        let lastCharId = null;
        try {
            const game = await AppDB.cartGames.get(this.selectedGameId);
            lastCharId = game?.lastCharId != null ? String(game.lastCharId) : null;
        } catch (err) {
            console.error('读取卡带详情失败:', err);
        }

        const sorted = [...contacts].sort((a, b) => {
            const aIs = String(a.id) === lastCharId;
            const bIs = String(b.id) === lastCharId;
            if (aIs && !bIs) return -1;
            if (bIs && !aIs) return 1;
            return 0;
        });

        listEl.innerHTML = sorted.map((c) => {
            const safeName = this.escapeHtml(c.name || '');
            const isLast = String(c.id) === lastCharId;
            const tag = isLast ? '<span class="cart-char-tag">上次</span>' : '';
            const fallback = `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(c.name || 'char')}`;
            const avatarSrc = c.avatar || fallback;
            return `<div class="cart-char-item" data-char-id="${this.escapeHtml(String(c.id))}">
                <div class="cart-char-avatar"><img src="${this.escapeHtml(avatarSrc)}" alt=""></div>
                <div class="cart-char-name">${safeName}</div>
                ${tag}
            </div>`;
        }).join('');

        listEl.querySelectorAll('.cart-char-item').forEach((item) => {
            item.addEventListener('click', () => {
                vibrate();
                const charId = item.dataset.charId;
                this.onCharSelected(charId);
            });
        });
    },

    async onCharSelected(charId) {
        const gameId = this.selectedGameId;
        if (!gameId) return;
        this.closeCharModal();
        try {
            const game = await AppDB.cartGames.get(gameId);
            const allContacts = await AppDB.contacts.toArray();
            const char = allContacts.find((c) => String(c.id) === String(charId));
            if (!game || !char) {
                alert('游戏或联系人不存在');
                return;
            }
            await this.openGame(game, char);
            await this.updateLastPlayed(gameId, char.id);
            await this.render();  // 更新卡片副信息
        } catch (err) {
            console.error('开始游戏失败:', err);
            alert('开始游戏失败：' + (err?.message || err));
        }
    },

    async openGame(game, char) {
        const iframe = document.getElementById('cart-game-iframe');
        const layer = document.getElementById('cart-game-layer');
        const chatEl = document.getElementById('cart-floating-chat');
        const chatAvatar = document.getElementById('cart-floating-chat-avatar');
        const chatName = document.getElementById('cart-floating-chat-name');

        // 清理上次残留的 URL
        if (this.currentGameUrl) {
            URL.revokeObjectURL(this.currentGameUrl);
            this.currentGameUrl = null;
        }

        if (game.isBuiltinSelf) {
            // 内置 PhoneSimulator 自身：iframe 加载当前路径 + URL param 隔离 IDB
            const rawKey = `cart_${game.id}_${char.id}`;
            const safeKey = rawKey.replace(/[^a-zA-Z0-9_]/g, '_');
            iframe.src = `${window.location.pathname}?cart_isolated=${encodeURIComponent(safeKey)}`;
            this.currentGameUrl = null;
        } else {
            this.currentGameUrl = URL.createObjectURL(game.blob);
            iframe.src = this.currentGameUrl;
        }

        // 悬浮聊天气泡（1.d 占位静态显示）
        const fallback = `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(char.name || 'char')}`;
        const avatarSrc = char.avatar || fallback;
        chatAvatar.innerHTML = `<img src="${this.escapeHtml(avatarSrc)}" alt="">`;
        chatName.textContent = char.name || '';
        chatEl.style.display = '';

        layer.style.display = '';
        document.getElementById('cart-game-close').style.display = '';

        // 2.b: 先 init session（保 isGameActive 立刻 true），再后台填充历史 log
        this._currentGameSession = {
            gameId: game.id,
            charId: char.id,
            gameName: game.customName || game.fileName.replace(/\.html?$/i, ''),
            recentLogs: []
        };

        // 2.c.0: 启用拖动 + 半透明 timer
        this.enableDrag(document.getElementById('cart-game-close'));
        this.enableDrag(document.getElementById('cart-floating-chat'));
        this._setupFadeTimer();

        try {
            const historyLogs = await this.getRecentLogs(char.id, game.id, 10);
            if (this._currentGameSession && this._currentGameSession.gameId === game.id) {
                this._currentGameSession.recentLogs = historyLogs.map(l => ({
                    action: l.action, monologue: l.monologue
                }));
            }
        } catch (e) { console.warn('[Cart] 历史 log 加载失败:', e); }
    },

    closeGame() {
        vibrate();
        const iframe = document.getElementById('cart-game-iframe');
        const layer = document.getElementById('cart-game-layer');
        const chatEl = document.getElementById('cart-floating-chat');
        const closeBtn = document.getElementById('cart-game-close');

        iframe.src = 'about:blank';  // 先断开 iframe 引用
        if (this.currentGameUrl) {
            URL.revokeObjectURL(this.currentGameUrl);
            this.currentGameUrl = null;
        }
        chatEl.style.display = 'none';
        layer.style.display = 'none';
        if (closeBtn) closeBtn.style.display = 'none';

        // 2.b: 清空游戏 session
        this._currentGameSession = null;

        // 2.c.0: 清理 fade timer + 收起面板
        this._teardownFadeTimer();
        this.hideFabPanel();
    },

    async updateLastPlayed(gameId, charId) {
        try {
            await AppDB.cartGames.update(gameId, {
                lastPlayedAt: Date.now(),
                lastCharId: charId
            });
        } catch (err) {
            console.error('更新上次游玩失败:', err);
        }
    },

    formatSize(bytes) {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        if (bytes < 1024 * 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + ' MB';
        return (bytes / 1024 / 1024 / 1024).toFixed(2) + ' GB';
    },

    formatTime(ts) {
        const d = new Date(ts);
        const pad = (n) => String(n).padStart(2, '0');
        return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    },

    // ===== 2.b 复用现有 buildFullAIContext 拿完整人设/世界书/记忆/关系 =====
    async buildGameContextData(charId) {
        if (typeof window.buildFullAIContext !== 'function') {
            console.warn('[Cart] window.buildFullAIContext 不可用');
            return null;
        }
        const contact = await AppDB.contacts.get(charId);
        if (!contact || !contact.persona) {
            console.warn('[Cart] contact 或 persona 不存在:', charId);
            return null;
        }

        // 加载上下文记忆（复用 PhoneSimulator per-char contextLimit 配置）
        let contextChat = '';
        try {
            const settingsRecord = await AppDB.appSettings.get(`chat_settings_${charId}`);
            const contextLimit = settingsRecord?.value?.contextLimit || 50;

            if (window.ChatDB && window.ChatDB.messages) {
                // 复制 ChatDBHelper.getMessagesWithLimit 核心查询逻辑（contactId 类型兼容）
                const contactIdStr = String(charId);
                const parsedNum = parseInt(charId);
                const contactIdNum = !isNaN(parsedNum) ? parsedNum : null;
                const queries = [
                    window.ChatDB.messages
                        .where('[contactId+fullTimestamp]')
                        .between([contactIdStr, 0], [contactIdStr, Infinity])
                        .reverse().limit(contextLimit * 2).toArray()
                ];
                if (contactIdNum !== null) {
                    queries.push(
                        window.ChatDB.messages
                            .where('[contactId+fullTimestamp]')
                            .between([contactIdNum, 0], [contactIdNum, Infinity])
                            .reverse().limit(contextLimit * 2).toArray()
                    );
                }
                const results = await Promise.all(queries);
                const all = [...(results[0] || []), ...(results[1] || [])];
                const uniqueMap = new Map();
                for (const msg of all) {
                    if (!uniqueMap.has(msg.fullTimestamp)) uniqueMap.set(msg.fullTimestamp, msg);
                }
                const messages = Array.from(uniqueMap.values())
                    .sort((a, b) => a.fullTimestamp - b.fullTimestamp)
                    .slice(-contextLimit);

                const speakerName = contact.persona.name || contact.name || '你';
                const lines = messages
                    .filter(m => m.content && typeof m.content === 'string' && (m.type === 'text' || m.type === 'online'))
                    .map(m => `${m.sender === 'user' ? 'user' : speakerName}: ${m.content.slice(0, 300)}`);
                contextChat = lines.join('\n');
            }
        } catch (e) { console.warn('[Cart] 读上下文记忆失败:', e); }

        try {
            const ctx = await window.buildFullAIContext(contact.persona, contact.id, []);
            return {
                aiPersonaInfo: ctx.aiPersonaInfo || '',
                worldbookContent: ctx.worldbookContent || '',
                worldbookForceContent: ctx.worldbookForceContent || '',
                memoryContent: ctx.memoryContent || '',
                relationshipInfo: ctx.relationshipInfo || '',
                contextChat: contextChat
            };
        } catch (e) {
            console.error('[Cart] buildFullAIContext 失败:', e);
            return null;
        }
    },

    // ===== 2.b 构造 game system prompt =====
    buildGameSystemPrompt(data, pageName, passageText, actionList, recentLogText) {
        const { aiPersonaInfo, worldbookContent, worldbookForceContent, memoryContent, relationshipInfo, contextChat } = data;
        return `【你是谁】
${aiPersonaInfo}
${worldbookForceContent ? '\n【核心世界观】\n' + worldbookForceContent : ''}${worldbookContent ? '\n【背景知识】\n' + worldbookContent : ''}${memoryContent ? '\n' + memoryContent : ''}${relationshipInfo ? '\n' + relationshipInfo : ''}${contextChat ? '\n【上下文记忆 - 最近你跟 user 的聊天】\n' + contextChat : ''}

【场景】
你正在玩一个 HTML 网页：${pageName}。

【屏幕上显示】
${passageText}

【你能做的操作】
${actionList}

【最近操作记录】
${recentLogText || '（无）'}

【输出】
说说你此刻在想什么、准备做什么。
末尾以一行 "行动：xxx" 结尾，xxx 是你要做的操作的自然描述。
不想动可写 "行动：等等"。`;
    },

    // ===== 2.b log 读写 =====
    async appendLog({ gameId, charId, action, monologue, passageSnippet }) {
        // 同步 push 到 session（先保 in-memory，IDB 失败也不丢）
        if (this._currentGameSession
            && this._currentGameSession.gameId === gameId
            && String(this._currentGameSession.charId) === String(charId)) {
            this._currentGameSession.recentLogs.push({ action, monologue });
            if (this._currentGameSession.recentLogs.length > 10) {
                this._currentGameSession.recentLogs.shift();
            }
        }
        try {
            await AppDB.cartGameLogs.add({
                gameId, charId: String(charId),
                timestamp: Date.now(),
                action: action || '',
                monologue: monologue || '',
                passageSnippet: (passageSnippet || '').slice(0, 200)
            });
        } catch (e) { console.error('[Cart] 写 log 失败:', e); }
    },

    async getRecentLogs(charId, gameId, n = 5) {
        try {
            const logs = await AppDB.cartGameLogs
                .where('[gameId+charId]').equals([gameId, String(charId)])
                .reverse().sortBy('timestamp');
            return logs.slice(0, n).reverse();
        } catch (e) { console.error('[Cart] 读 log 失败:', e); return []; }
    },

    formatLogsAsText(logs) {
        if (!logs.length) return '';
        return logs.map((l, i) => {
            const mono = l.monologue ? l.monologue.replace(/\n+/g, ' ').slice(0, 80) : '';
            return `${i + 1}. ${l.action}${mono ? ' （' + mono + '）' : ''}`;
        }).join('\n');
    },

    // ===== 2.b 解析 LLM 输出 =====
    parseLLMResponse(text) {
        const match = String(text || '').match(/行动\s*[:：]\s*(.+?)\s*$/);
        const actionText = match ? match[1].trim() : '';
        const monologue = match ? text.slice(0, match.index).trim() : String(text || '').trim();
        return { actionText, monologue };
    },

    // ===== 2.b 当前游戏状态查询（供 wechat.js 注入用）=====
    isGameActive(charId) {
        if (!charId) return null;
        const layer = document.getElementById('cart-game-layer');
        if (!layer || layer.style.display === 'none') return null;
        const session = this._currentGameSession;
        if (!session) return null;
        if (String(session.charId) !== String(charId)) return null;
        return session.gameId;
    },

    getGameContextForChat(charId) {
        const gameId = this.isGameActive(charId);
        if (!gameId) return null;
        const session = this._currentGameSession;
        const recentLogs = (session && session.recentLogs) || [];
        if (!recentLogs.length) {
            return `【宴卡 - ta 当前的状态】\nta 正在玩一个 HTML 网页：${session.gameName || '未知'}（刚开始，还没操作）。`;
        }
        const logsText = recentLogs.slice(-5).map((l, i) =>
            `${i + 1}. ${l.action || ''}${l.monologue ? '（' + l.monologue.slice(0, 60) + '）' : ''}`
        ).join('\n');
        return `【宴卡 - ta 当前的状态】\nta 正在玩一个 HTML 网页：${session.gameName || '未知'}。\n最近做了：\n${logsText}`;
    },

    // ===== 内置 "连绵雨"（PhoneSimulator 自身）作为游戏卡带，char 玩时 iframe 加载独立 IDB 副本 =====
    async ensureBuiltinGames() {
        // 嵌套防御：iframe 副本内不再内置（避免无限嵌套）
        if ((new URLSearchParams(window.location.search)).get('cart_isolated')) return;
        try {
            const all = await AppDB.cartGames.toArray();
            const existing = all.find(g => g.isBuiltinSelf);
            if (existing) {
                // 已有：补齐 cover（之前版本可能存的是空）
                if (!existing.cover) {
                    await AppDB.cartGames.update(existing.id, { cover: 'icon.png' });
                    console.log('[Cart] 内置 "连绵雨" cover 已补齐');
                }
                return;
            }
            await AppDB.cartGames.add({
                fileName: 'phonesimulator-self.html',
                customName: '连绵雨',
                blob: null,
                cover: 'icon.png',
                createdAt: Date.now(),
                lastPlayedAt: 0,
                isBuiltinSelf: true
            });
            console.log('[Cart] 内置 "连绵雨" 已加载');
        } catch (e) {
            console.warn('[Cart] 内置加载失败:', e);
        }
    },

    // ===== 2.c.0 浮窗 UI 升级（拖动 + 半透明 + 操作面板） =====

    _fabPanelOutsideHandler(e) {
        const panel = document.getElementById('cart-fab-panel');
        const floating = document.getElementById('cart-floating-chat');
        if (!panel) return;
        if (panel.contains(e.target)) return;
        if (floating && floating.contains(e.target)) return;
        CartridgeApp.hideFabPanel();
    },

    enableDrag(el) {
        if (!el || el.dataset.draggable === '1') return;
        el.dataset.draggable = '1';
        el.style.cursor = 'move';
        el.style.userSelect = 'none';
        el.style.touchAction = 'none';
        // 恢复保存的位置
        try {
            const saved = sessionStorage.getItem(`cart_pos_${el.id}`);
            if (saved) el.style.transform = saved;
        } catch (e) {}

        let startX, startY, baseX, baseY, isDragging = false;
        const getTranslate = () => {
            const m = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(el.style.transform || '');
            return m ? [parseFloat(m[1]), parseFloat(m[2])] : [0, 0];
        };
        const onMove = (e) => {
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;
            if (Math.abs(dx) > 5 || Math.abs(dy) > 5) isDragging = true;
            if (isDragging) {
                el.style.transform = `translate(${baseX + dx}px, ${baseY + dy}px)`;
                e.preventDefault();
            }
        };
        const onUp = () => {
            document.removeEventListener('pointermove', onMove);
            document.removeEventListener('pointerup', onUp);
            // 恢复 iframe pointer-events
            const iframe = document.getElementById('cart-game-iframe');
            if (iframe) iframe.style.pointerEvents = '';
            if (isDragging) {
                try { sessionStorage.setItem(`cart_pos_${el.id}`, el.style.transform); } catch (e) {}
                // 防止拖动结束立刻触发 click
                const cancel = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
                el.addEventListener('click', cancel, { capture: true, once: true });
                setTimeout(() => el.removeEventListener('click', cancel, { capture: true }), 100);
            }
        };
        el.addEventListener('pointerdown', (e) => {
            isDragging = false;
            startX = e.clientX;
            startY = e.clientY;
            [baseX, baseY] = getTranslate();
            // 拖动期间禁用 iframe 接收 pointer（否则 pointermove 在 iframe 区域被吞）
            const iframe = document.getElementById('cart-game-iframe');
            if (iframe) iframe.style.pointerEvents = 'none';
            document.addEventListener('pointermove', onMove);
            document.addEventListener('pointerup', onUp);
        });
    },

    _setupFadeTimer() {
        const floating = document.getElementById('cart-floating-chat');
        if (!floating) return;
        const reset = () => {
            clearTimeout(this._fadeTimer);
            floating.classList.remove('faded');
            this._fadeTimer = setTimeout(() => floating.classList.add('faded'), 2000);
        };
        if (!floating.dataset.fadeBound) {
            floating.dataset.fadeBound = '1';
            floating.addEventListener('pointerenter', reset);
            floating.addEventListener('pointerdown', reset);
        }
        reset();
    },

    _teardownFadeTimer() {
        clearTimeout(this._fadeTimer);
        const floating = document.getElementById('cart-floating-chat');
        if (floating) floating.classList.remove('faded');
    },

    showFabPanel() {
        const panel = document.getElementById('cart-fab-panel');
        const floating = document.getElementById('cart-floating-chat');
        if (!panel || !floating) return;
        const rect = floating.getBoundingClientRect();
        panel.style.position = 'fixed';
        panel.style.bottom = (window.innerHeight - rect.top + 4) + 'px';
        panel.style.left = (rect.left + rect.width / 2) + 'px';
        panel.style.display = '';
        setTimeout(() => {
            document.addEventListener('pointerdown', this._fabPanelOutsideHandler, true);
        }, 50);
    },

    hideFabPanel() {
        const panel = document.getElementById('cart-fab-panel');
        if (panel) panel.style.display = 'none';
        document.removeEventListener('pointerdown', this._fabPanelOutsideHandler, true);
    },

    toggleFabPanel() {
        const panel = document.getElementById('cart-fab-panel');
        if (!panel) return;
        if (!panel.style.display || panel.style.display === 'none') {
            this.showFabPanel();
        } else {
            this.hideFabPanel();
        }
    },

    escapeHtml(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }
};

document.addEventListener('DOMContentLoaded', () => {
    CartridgeApp.init();
});
