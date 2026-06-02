/**
 * 格式修正管理器 - FormatFixerManager (v2 - 智能拆分 + 交互式编辑)
 * 
 * 功能: 对AI回复的消息进行智能拆分和格式修正
 * 
 * 核心机制:
 *   - smartSplit: 四级递进式智能拆分
 *     Phase 0: 结构提取 (JSON / [MIND_CARD] / |||)
 *     Phase 2b: 标准标记 (「」+ *旁白* + [NARRATOR:])
 *     Phase 2c: 变体标记 (\u201C\u201D / "" / \u2018\u2019)
 *     Phase 2d: 说话动词 (说/道/问/喊...)
 *     Phase 2e: 中文括号旁白 （动作描述）
 *     Phase 2f: 兜底 → 整行作为 text
 *   - 交互式编辑: 类型切换 / 合并 / 拆分 / 删除 / 内容编辑
 * 
 * 数据策略:
 *   - rawContent 存储在 DOM dataset 中 (不写入数据库)
 *   - replyGroupId 存储在 DOM dataset 中 (不写入数据库)
 *   - 历史消息通过 DOM 反推重建原始内容
 */

var FormatFixerManager = {

    // ========== 入口方法 ==========

    /**
     * 从上下文菜单发起修正 (单条消息)
     */
    startFixFromContext(messageDiv) {
        if (!messageDiv) return;
        const group = this.findReplyGroup(messageDiv);
        this.startFix(group);
    },

    /**
     * 单条修正 - 只修正点击的那一条消息（不扩展整组）
     */
    startFixSingle(messageDiv) {
        if (!messageDiv) return;
        // 单条模式：从DOM重建该条内容，绕过getRawContent（避免取到整组rawContent）
        const rawContent = this.reconstructRaw([messageDiv]);
        if (!rawContent || rawContent.trim() === '') {
            this.showToast('无法获取消息内容');
            return;
        }
        this.showPreviewModal([messageDiv], rawContent, true);
    },

    /**
     * 查找通话"一轮"：以 el 为中心，连续的 call-message ai/旁白节点，
     * 遇 call-message user 为界；loading 气泡跳过但不算界
     */
    _findCallRound(el) {
        const list = el && el.parentNode;
        if (!list) return el ? [el] : [];
        const all = Array.from(list.children);
        const idx = all.indexOf(el);
        if (idx === -1) return [el];
        const isLoading = (n) => (n.id && n.id.indexOf('call-loading') >= 0) || !!(n.querySelector && n.querySelector('.chat-message-loading'));
        const isMember = (n) => n.classList && n.classList.contains('call-message') && !n.classList.contains('user') && !isLoading(n);
        const isBreaker = (n) => n.classList && n.classList.contains('call-message') && n.classList.contains('user');
        const group = [el];
        for (let i = idx - 1; i >= 0; i--) { const n = all[i]; if (isBreaker(n)) break; if (isMember(n)) group.unshift(n); }
        for (let i = idx + 1; i < all.length; i++) { const n = all[i]; if (isBreaker(n)) break; if (isMember(n)) group.push(n); }
        return group;
    },

    /**
     * 通话消息格式修正入口（修一轮）— 完全复用单聊预览/编辑/重新解析/应用 UI，
     * 仅"应用"由 applyFix 走 _applyFixCall 分支按通话整轮写回
     */
    startFixCall(el, callType) {
        if (!el) return;
        const group = this._findCallRound(el);
        const raw = group.map(n => {
            const t = (n.textContent || '').trim();
            if (!t) return '';
            return n.classList.contains('narrator') ? `*${t}*` : t;
        }).filter(Boolean).join('|||');
        if (!raw || !raw.trim()) {
            this.showToast('无法获取消息内容');
            return;
        }
        this._callFixActive = true;
        this._callFixType = callType || 'voice';
        this.showPreviewModal(group, raw, true);
    },

    /**
     * 从多选模式发起修正
     */
    startFixFromMultiSelect(selectedDivs) {
        if (!selectedDivs || selectedDivs.length === 0) return;
        // 按 DOM 顺序排序
        const sorted = Array.from(selectedDivs).sort((a, b) => {
            return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
        });
        this.startFix(sorted);
    },

    /**
     * 通用入口 - 接收消息 DOM 数组，启动修正流程
     */
    startFix(group) {
        if (!group || group.length === 0) return;

        // 获取原始内容
        const rawContent = this.getRawContent(group);
        if (!rawContent || rawContent.trim() === '') {
            this.showToast('无法获取消息原始内容');
            return;
        }

        this.showPreviewModal(group, rawContent);
    },

    // ========== 分组查找 ==========

    /**
     * 查找消息所属的回复组
     * 优先使用 replyGroupId，否则按 DOM 连续 AI 消息判定
     */
    findReplyGroup(messageDiv) {
        const groupId = messageDiv.dataset.replyGroupId;
        
        if (groupId) {
            // 有 replyGroupId，查找同组所有消息
            const chatMessages = document.getElementById('chat-messages');
            if (!chatMessages) return [messageDiv];
            const allMsgs = chatMessages.querySelectorAll('.chat-message, .narrator-message, .proactive-message');
            const group = [];
            allMsgs.forEach(msg => {
                if (msg.dataset.replyGroupId === groupId) {
                    group.push(msg);
                }
            });
            return group.length > 0 ? group : [messageDiv];
        }

        // 无 replyGroupId，查找连续的 AI 消息作为一组
        return this.findContiguousAiMessages(messageDiv);
    },

    /**
     * 查找围绕 messageDiv 的连续 AI 消息
     */
    findContiguousAiMessages(messageDiv) {
        const chatMessages = document.getElementById('chat-messages');
        if (!chatMessages) return [messageDiv];

        const allElements = Array.from(chatMessages.children);
        const idx = allElements.indexOf(messageDiv);
        if (idx === -1) return [messageDiv];

        // 当前消息的 replyGroupId（可能为空）
        const myGroupId = messageDiv.dataset.replyGroupId || '';

        // 判断消息是否属于AI回复 (ai消息、旁白、主动消息)
        const isAiElement = (el) => {
            if (el.classList.contains('chat-date')) return false; // 时间戳跳过但不断
            if (el.classList.contains('narrator-message')) return !el.classList.contains('user-narrator');
            if (el.classList.contains('proactive-message')) return true;
            if (el.classList.contains('chat-message') && el.classList.contains('ai')) return true;
            return false;
        };

        const isBreaker = (el) => {
            // 用户消息是断点
            if (el.classList.contains('chat-message') && el.classList.contains('user')) return true;
            // 用户旁白是断点（不应与AI消息混为一组）
            if (el.classList.contains('user-narrator')) return true;
            // 系统消息是断点
            if (el.classList.contains('system-message')) return true;
            // 梦境消息是断点（系统生成，不参与格式修正分组）
            if (el.classList.contains('dream-message')) return true;
            return false;
        };

        // 检查是否属于不同的回复组（不同 replyGroupId 视为边界）
        const isDifferentGroup = (el) => {
            const elGroupId = el.dataset.replyGroupId || '';
            // 两边都没有 groupId → 无法区分，不算边界（旧消息兼容）
            if (!myGroupId && !elGroupId) return false;
            // groupId 不同（包括一有一无）→ 不同组
            if (myGroupId !== elGroupId) return true;
            return false;
        };

        const group = [messageDiv];

        // 向上查找
        for (let i = idx - 1; i >= 0; i--) {
            const el = allElements[i];
            if (isBreaker(el)) break;
            if (isAiElement(el)) {
                if (isDifferentGroup(el)) break;
                group.unshift(el);
            }
            // chat-date 不断开组但不加入组
        }

        // 向下查找
        for (let i = idx + 1; i < allElements.length; i++) {
            const el = allElements[i];
            if (isBreaker(el)) break;
            if (isAiElement(el)) {
                if (isDifferentGroup(el)) break;
                group.push(el);
            }
        }

        return group;
    },

    // ========== 群聊辅助 ==========

    _groupMemberCandidates: [],
    _groupMemberLoadGen: 0,

    /**
     * 判断当前消息组是否属于群聊
     */
    isGroupChatGroup(group) {
        if (!group || group.length === 0) return false;
        if (typeof ChatManager !== 'undefined') {
            const cc = String(ChatManager.currentContactId || '');
            const ch = String(ChatManager.currentChat || '');
            if (cc.startsWith('group_') || ch.startsWith('group_')) return true;
        }
        return group.some(m => m.querySelector && m.querySelector('.chat-message-nickname'));
    },

    /**
     * 从消息 DOM 提取发言人昵称
     */
    extractSenderName(msg) {
        if (!msg) return '';
        if (msg.dataset && msg.dataset.nickname) return msg.dataset.nickname.trim();
        const el = msg.querySelector && msg.querySelector('.chat-message-nickname');
        if (el) return el.textContent.trim();
        return '';
    },

    /**
     * 同步获取群成员候选（读缓存）
     */
    getGroupMemberCandidates() {
        return Array.isArray(this._groupMemberCandidates) ? this._groupMemberCandidates : [];
    },

    /**
     * 异步加载完整群成员候选（含代际锁防数据竞争 + bulkGet 性能优化）
     */
    async _loadGroupMemberCandidatesAsync(group) {
        const myGen = ++this._groupMemberLoadGen;
        // Phase 1（sync）：已显示发言人兜底
        const set = new Set();
        if (group) {
            for (const msg of group) {
                const n = this.extractSenderName(msg);
                if (n) set.add(n);
            }
        }
        if (myGen !== this._groupMemberLoadGen) return;
        this._groupMemberCandidates = Array.from(set);

        // Phase 2（async）：完整群成员表（bulkGet 单次事务）
        try {
            if (typeof ChatManager === 'undefined' || typeof AppDB === 'undefined') return;
            const groupId = String(ChatManager.currentContactId || '');
            if (!groupId.startsWith('group_')) return;
            const grp = await AppDB.groupChats.get(groupId);
            if (myGen !== this._groupMemberLoadGen) return;
            if (!grp || !Array.isArray(grp.members) || grp.members.length === 0) return;

            const memberIds = grp.members.map(m => m.id);
            const contacts = await AppDB.contacts.bulkGet(memberIds);
            if (myGen !== this._groupMemberLoadGen) return;

            const personas = (window.MeetManager && Array.isArray(MeetManager.customPersonas))
                ? MeetManager.customPersonas : [];

            for (let idx = 0; idx < grp.members.length; idx++) {
                const m = grp.members[idx];
                const c = contacts[idx] || null;
                // 与 wechat.js _nameDisplayMap 算法一致：c.nickname || c.name || m.name
                const wechatNick = (c && (c.nickname || c.name)) || m.name;
                if (wechatNick) set.add(wechatNick);
                // 真名（Level 2 头像匹配）
                const persona = personas.find(p =>
                    p.contactId === m.id || (c && p.wechatId === c.wechatId)
                );
                if (persona && persona.name && persona.name !== wechatNick) {
                    set.add(persona.name);
                }
            }
            if (myGen !== this._groupMemberLoadGen) return;
            this._groupMemberCandidates = Array.from(set);
            if (document.getElementById('format-fix-sender-datalist')) {
                this._refreshSenderDatalist();
            }
        } catch (e) {
            console.warn('[FormatFixer] 加载群成员失败:', e);
        }
    },

    /**
     * 刷新 datalist DOM
     */
    _refreshSenderDatalist() {
        const datalist = document.getElementById('format-fix-sender-datalist');
        if (!datalist) return;
        datalist.innerHTML = '';
        for (const n of this.getGroupMemberCandidates()) {
            const opt = document.createElement('option');
            opt.value = n;
            datalist.appendChild(opt);
        }
    },

    // ========== 原始内容获取/重建 ==========

    /**
     * 获取消息组的原始 AI 回复内容
     */
    getRawContent(group) {
        // 优先从 dataset 获取
        for (const msg of group) {
            if (msg.dataset.rawContent) {
                return msg.dataset.rawContent;
            }
        }
        // 无 rawContent，从 DOM 反推
        return this.reconstructRaw(group);
    },

    /**
     * 从 DOM 元素反推重建原始内容
     * 策略: 将各消息类型还原为可再解析的文本
     */
    reconstructRaw(group) {
        // 群聊场景：还原成 messages JSON（对应 wechat.js extractGroupChatResponse 输入格式）
        if (this.isGroupChatGroup(group)) {
            const messages = [];
            for (const msg of group) {
                const type = msg.dataset.type || this.guessMessageType(msg);
                const text = this.extractMessageText(msg, type);
                const name = this.extractSenderName(msg);
                let textForJson;
                switch (type) {
                    case 'emoji':     textForJson = `[表情包:${text}]`; break;
                    case 'voice':     textForJson = `[voice:${text}]`; break;
                    case 'image':     textForJson = `[image:${text}]`; break;
                    case 'redpacket': {
                        const d = this.extractRedpacketData(msg);
                        textForJson = `[REDPACKET:${d.amount}:${d.message}]`;
                        break;
                    }
                    case 'transfer': {
                        const d = this.extractTransferData(msg);
                        textForJson = `[TRANSFER:${d.amount}:${d.note}]`;
                        break;
                    }
                    case 'narrator': textForJson = text || ''; break;
                    case 'text':
                    default:         textForJson = text || '';
                }
                if (!textForJson) continue;
                messages.push({ name: name || '群成员', text: textForJson });
            }
            return JSON.stringify({ messages, silent: [], chain: false }, null, 2);
        }

        // 单聊原逻辑保持
        const parts = [];

        for (const msg of group) {
            const type = msg.dataset.type || this.guessMessageType(msg);
            const text = this.extractMessageText(msg, type);

            switch (type) {
                case 'text':
                    parts.push(text);
                    break;
                case 'narrator':
                    parts.push(`*${text}*`);
                    break;
                case 'emoji':
                    parts.push(`[表情包:${text}]`);
                    break;
                case 'voice':
                    parts.push(`[voice:${text}]`);
                    break;
                case 'image':
                    parts.push(`[image:${text}]`);
                    break;
                case 'redpacket': {
                    const data = this.extractRedpacketData(msg);
                    parts.push(`[REDPACKET:${data.amount}:${data.message}]`);
                    break;
                }
                case 'transfer': {
                    const data = this.extractTransferData(msg);
                    parts.push(`[TRANSFER:${data.amount}:${data.note}]`);
                    break;
                }
                case 'proactive':
                    parts.push(text);
                    break;
                default:
                    if (text) parts.push(text);
                    break;
            }
        }

        // 默认用 ||| 连接 (线上模式格式)
        return parts.join('|||');
    },

    /**
     * 从DOM元素直接构建items列表（用于二次修正/单条修正，保留消息类型）
     */
    buildItemsFromDom(group) {
        const items = [];
        const isGroup = this.isGroupChatGroup(group);
        // 【心声保留】记录最后一条 mindCard，用于同步 this._mindCardData，
        // 让用户后续在预览面板里合并/拆分/类型切换时 reattachMindCard 能正确归位
        let lastMindCard = null;
        for (const msg of group) {
            const type = msg.dataset.type || this.guessMessageType(msg);
            const content = (type === 'redpacket') ? this.extractRedpacketData(msg) :
                            (type === 'transfer') ? this.extractTransferData(msg) :
                            this.extractMessageText(msg, type);
            // 跳过空内容
            if (!content || (typeof content === 'string' && !content.trim())) continue;
            const item = {
                type: 'ai',
                content: content,
                messageType: type
            };
            if (isGroup) item.senderName = this.extractSenderName(msg);
            // 【心声保留】从 DOM dataset.mindCard (JSON 字符串) 回填到对应 item，避免 applyFix 走
            // `item.mindCard || null` 时传 null，进而 addMessage 不写新 dataset.mindCard、saveMessage 不存
            // mindCardData 字段，重进聊天 dataset 也无从恢复——最终心声彻底丢失。按 msg→item 一一对应。
            if (msg.dataset && msg.dataset.mindCard) {
                try {
                    const mc = JSON.parse(msg.dataset.mindCard);
                    if (mc) {
                        item.mindCard = mc;
                        lastMindCard = mc;
                    }
                } catch (e) {
                    // dataset.mindCard 形态异常时静默跳过，不影响主流程
                }
            }
            items.push(item);
        }
        // 【心声保留-同步全局】与 smartSplit 路径一致：把发现的 mindCard 同步到 this._mindCardData，
        // showPreviewModal 进入本函数前已将其 reset 为 null，这里按需恢复——否则用户在预览里做
        // 合并/拆分/类型切换时 reattachMindCard 因 _mindCardData=null 直接 return，导致心声丢失。
        if (lastMindCard) this._mindCardData = lastMindCard;
        return items;
    },

    /**
     * 猜测消息类型 (适用于没有 dataset.type 的旧消息)
     */
    guessMessageType(msg) {
        if (msg.classList.contains('dream-message')) return 'dream';
        if (msg.classList.contains('narrator-message')) return 'narrator';
        if (msg.classList.contains('proactive-message')) return 'proactive';
        if (msg.querySelector('.voice-bubble')) return 'voice';
        if (msg.querySelector('.emoji-display, .chat-emoji-img')) return 'emoji';
        if (msg.querySelector('.ai-image-container, .image-message')) return 'image';
        if (msg.querySelector('.redpacket-card')) return 'redpacket';
        if (msg.querySelector('.transfer-card')) return 'transfer';
        return 'text';
    },

    /**
     * 从 DOM 提取消息文本内容
     */
    extractMessageText(msg, type) {
        switch (type) {
            case 'narrator': {
                const contentEl = msg.querySelector('.narrator-content, .narrator-text');
                return contentEl ? contentEl.textContent.trim() : msg.textContent.trim();
            }
            case 'proactive': {
                const lifeEl = msg.querySelector('.proactive-life, .proactive-content');
                return lifeEl ? lifeEl.textContent.trim() : msg.textContent.trim();
            }
            case 'voice': {
                const voiceText = msg.querySelector('.voice-text');
                return voiceText ? voiceText.textContent.trim() : '';
            }
            case 'emoji': {
                // Level 1: .chat-emoji-img.alt（未来兼容预留；当前 addMessage 未设此 class）
                const emojiImg = msg.querySelector('.chat-emoji-img');
                if (emojiImg && emojiImg.alt) return emojiImg.alt;
                // Level 2: 内容区任意 img.alt（防御性，兼容未来增强）
                const anyImg = msg.querySelector('.chat-message-content img');
                if (anyImg && anyImg.alt) return anyImg.alt;
                // Level 3: 通过 img.src 反查 EmojiManager.customEmojis（与 wechat.js:21194-21199 同模式）
                if (anyImg && anyImg.src && typeof EmojiManager !== 'undefined'
                    && Array.isArray(EmojiManager.customEmojis)) {
                    const matched = EmojiManager.customEmojis.find(e => e.url === anyImg.src);
                    if (matched && matched.description) return matched.description;
                }
                // 兜底：DOM 文本（保持原版降级行为）
                const contentDiv = msg.querySelector('.chat-message-content');
                return contentDiv ? contentDiv.textContent.trim() : '';
            }
            case 'image': {
                const imgEl = msg.querySelector('.ai-image-container img, .image-message img');
                if (imgEl && imgEl.alt) return imgEl.alt;
                const descEl = msg.querySelector('.image-description, .image-desc');
                return descEl ? descEl.textContent.trim() : '图片';
            }
            case 'text': {
                const contentDiv = msg.querySelector('.chat-message-content');
                if (!contentDiv) return msg.textContent.trim();
                // 排除引用块和心声指示器
                const textSpan = contentDiv.querySelector('span:not(.mind-card-indicator)');
                return textSpan ? textSpan.textContent.trim() : contentDiv.textContent.trim();
            }
            default:
                return msg.textContent.trim();
        }
    },

    /**
     * 提取红包数据
     */
    extractRedpacketData(msg) {
        const card = msg.querySelector('.redpacket-card');
        if (!card) return { amount: '0.00', message: '恭喜发财' };
        const amountEl = card.querySelector('.redpacket-amount');
        const msgEl = card.querySelector('.redpacket-message');
        return {
            amount: amountEl ? amountEl.textContent.replace('¥', '').trim() : '0.00',
            message: msgEl ? msgEl.textContent.trim() : '恭喜发财'
        };
    },

    /**
     * 提取转账数据
     */
    extractTransferData(msg) {
        const card = msg.querySelector('.transfer-card');
        if (!card) return { amount: '0.00', note: '转账给你' };
        const amountEl = card.querySelector('.transfer-amount');
        const noteEl = card.querySelector('.transfer-target');
        return {
            amount: amountEl ? amountEl.textContent.replace('¥', '').trim() : '0.00',
            note: noteEl ? noteEl.textContent.replace('转账给 ', '').trim() : '转账给你'
        };
    },

    // ========== 模式检测 ==========

    /**
     * 自动检测原始文本应该使用的目标模式
     */
    detectTargetMode(rawContent) {
        if (!rawContent) return 'online';

        const trimmed = rawContent.trim();

        // 检测主动消息格式
        if (trimmed.startsWith('{') && (trimmed.includes('"life"') || trimmed.includes('"want_send"'))) {
            try {
                const obj = JSON.parse(trimmed);
                if (obj.life !== undefined || obj.want_send !== undefined) return 'proactive';
            } catch (e) { /* not valid JSON */ }
        }

        // 检测线上 JSON 格式
        if (trimmed.startsWith('{') && (trimmed.includes('"reply"') || trimmed.includes('"mind_card"'))) {
            try {
                const obj = JSON.parse(trimmed);
                if (obj.reply !== undefined) return 'online';
            } catch (e) { /* not valid JSON */ }
        }

        // 检测线下格式特征
        const hasDialogue = /「[^」]+」/.test(trimmed);
        const hasNarrator = /(?:^|\n)\*[^*]+\*(?:\n|$)/.test(trimmed);
        
        if (hasDialogue || (hasNarrator && !trimmed.includes('|||'))) {
            return 'offline';
        }

        // 包含 ||| 分隔符 → 线上模式
        if (trimmed.includes('|||')) {
            return 'online';
        }

        return 'online'; // 默认
    },

    // ========== 智能拆分 ==========

    /**
     * 通用清理: 去除 AI 回复中的常见污染
     */
    cleanupCommon(text) {
        if (!text) return '';
        let cleaned = text;
        // 移除 ```json ... ``` 包裹
        cleaned = cleaned.replace(/```json\s*/gi, '').replace(/```\s*/g, '');
        // 移除多余的转义引号
        cleaned = cleaned.replace(/\\"/g, '"');
        return cleaned.trim();
    },

    /**
     * 群聊 JSON 纯净解析（绕开 cleanupCommon 的破坏性 \" 替换）
     * 返回 items 数组（命中）或 null（未命中，让其他分支处理）
     */
    trySplitGroupJSON(rawContent) {
        const fenced = (rawContent || '')
            .replace(/```(?:json)?\s*/gi, '')
            .replace(/```\s*/g, '')
            .trim();
        if (!fenced.startsWith('{') || !fenced.includes('"messages"')) return null;

        try {
            const obj = JSON.parse(fenced);
            if (Array.isArray(obj.messages) && obj.messages.length > 0) {
                const firstMsg = obj.messages[0];
                // 仅识别群聊在线 lite 结构：{name, text}（含 text/name 且不含 type 字段）
                if (firstMsg && typeof firstMsg === 'object'
                    && firstMsg.type === undefined
                    && (firstMsg.text !== undefined || firstMsg.name !== undefined)) {
                    const items = [];
                    for (const m of obj.messages) {
                        if (!m || typeof m !== 'object') continue;
                        const text = String(m.text || '').trim();
                        if (!text) continue;
                        const senderName = String(m.name || '').trim();
                        const special = this.identifySpecialFormat(text);
                        items.push(Object.assign({}, special, { senderName }));
                    }
                    if (items.length > 0) return items;
                }
            }
            return null;
        } catch (e) {
            // JSON 损坏 → 正则降级（对未经清理的串扫描，\\. 模式天然兼容转义）
            const groupRegex = /\{\s*"name"\s*:\s*"((?:[^"\\]|\\.)*)"\s*,\s*"text"\s*:\s*"((?:[^"\\]|\\.)*)"\s*\}/g;
            const reverseRegex = /\{\s*"text"\s*:\s*"((?:[^"\\]|\\.)*)"\s*,\s*"name"\s*:\s*"((?:[^"\\]|\\.)*)"\s*\}/g;
            const groupItems = [];
            let mm;
            while ((mm = groupRegex.exec(fenced)) !== null) {
                const nm = mm[1].replace(/\\"/g, '"');
                const tx = mm[2].replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
                if (!tx.trim()) continue;
                groupItems.push(Object.assign({}, this.identifySpecialFormat(tx), { senderName: nm }));
            }
            if (groupItems.length === 0) {
                while ((mm = reverseRegex.exec(fenced)) !== null) {
                    const tx = mm[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
                    const nm = mm[2].replace(/\\"/g, '"');
                    if (!tx.trim()) continue;
                    groupItems.push(Object.assign({}, this.identifySpecialFormat(tx), { senderName: nm }));
                }
            }
            return groupItems.length > 0 ? groupItems : null;
        }
    },

    /**
     * 智能拆分 - 核心解析入口
     * 四级递进: 标准标记 → 变体标记 → 说话动词 → 兜底
     * @param {string} rawContent - 原始AI回复内容
     * @returns {Array<{type:string, content:string|object, messageType:string}>}
     */
    smartSplit(rawContent) {
        // 群聊 JSON 优先纯净解析（必须在 cleanupCommon 之前，避免 \" 被破坏）
        const groupItems = this.trySplitGroupJSON(rawContent);
        if (groupItems) {
            this._mindCardData = null;
            return groupItems;
        }

        let content = this.cleanupCommon(rawContent);
        let mindCardData = null;

        // === Phase 0: 结构提取 ===

        // 提取 [MIND_CARD]...[/MIND_CARD]
        const mcBlockMatch = content.match(/\[MIND_CARD\]([\s\S]*?)\[\/MIND_CARD\]/);
        if (mcBlockMatch) {
            mindCardData = this.parseMindCardText(mcBlockMatch[1]);
            content = content.replace(/\[MIND_CARD\][\s\S]*?\[\/MIND_CARD\]/, '').trim();
        }
        // 兜底：未闭合的 [MIND_CARD] 块（AI 遗漏了 [/MIND_CARD]）
        if (!mindCardData) {
            const mcUnclosed = content.match(/\[MIND_CARD\]([\s\S]+)$/i);
            if (mcUnclosed) {
                mindCardData = this.parseMindCardText(mcUnclosed[1]);
                content = content.replace(/\[MIND_CARD\][\s\S]+$/i, '').trim();
            }
        }

        // 提取 [LOCATION:...]
        content = content.replace(/\[LOCATION:[^\]]+\]/, '').trim();

        // JSON 检测
        if (content.trim().startsWith('{')) {
            try {
                const obj = JSON.parse(content);
                // 主动消息
                if (obj.life !== undefined || obj.want_send !== undefined) {
                    const items = [];
                    if (obj.life) items.push({ type: 'ai', content: obj.life, messageType: 'proactive', isLife: true });
                    if (obj.want_send && obj.message) {
                        items.push(this.identifySpecialFormat(obj.message));
                    }
                    this._mindCardData = mindCardData;
                    if (mindCardData && items.length > 0) items[items.length - 1].mindCard = mindCardData;
                    return items.length > 0 ? items : [{ type: 'ai', content: content, messageType: 'text' }];
                }
                // 在线 JSON
                if (obj.reply !== undefined) {
                    content = obj.reply;
                    if (obj.mind_card && !mindCardData) mindCardData = obj.mind_card;
                }
            } catch (e) {
                // 非有效 JSON，尝试正则提取
                // 尝试 proactive 格式
                const lifeMatch = content.match(/"life"\s*:\s*"((?:[^"\\]|\\.)*)"/);
                const wantMatch = content.match(/"want_send"\s*:\s*(true|false)/);
                const msgMatch = content.match(/"message"\s*:\s*"((?:[^"\\]|\\.)*)"/);
                if (lifeMatch || msgMatch) {
                    const items = [];
                    if (lifeMatch) items.push({ type: 'ai', content: lifeMatch[1].replace(/\\n/g, '\n').replace(/\\"/g, '"'), messageType: 'proactive', isLife: true });
                    if (wantMatch && wantMatch[1] === 'true' && msgMatch) {
                        items.push(this.identifySpecialFormat(msgMatch[1].replace(/\\n/g, '\n').replace(/\\"/g, '"')));
                    }
                    if (items.length > 0) {
                        this._mindCardData = mindCardData;
                        if (mindCardData && items.length > 0) items[items.length - 1].mindCard = mindCardData;
                        return items;
                    }
                }
                // 尝试 online 格式
                const replyMatch = content.match(/"reply"\s*:\s*"((?:[^"\\]|\\.)*)"/);
                if (replyMatch) {
                    content = replyMatch[1].replace(/\\n/g, '\n').replace(/\\"/g, '"');
                }
                const mcMatch = content.match(/"mind_card"\s*:\s*(\{[^}]+\})/);
                if (mcMatch && !mindCardData) {
                    try { mindCardData = JSON.parse(mcMatch[1]); } catch (e2) {}
                }
            }
        }

        // === Phase 1: 初步切块 ===

        // ||| 分隔 → 按 ||| 分割；否则按换行分行
        let chunks;
        if (content.includes('|||')) {
            chunks = content.split('|||').map(s => s.trim()).filter(s => s);
        } else {
            chunks = content.split('\n').map(s => s.trim()).filter(s => s);
        }

        if (chunks.length === 0 && content.trim()) {
            chunks = [content.trim()];
        }

        // === Phase 2: 逐 chunk 智能分类 ===
        let items = [];

        for (const chunk of chunks) {
            // 2a: 特殊格式检测
            const special = this.identifySpecialFormat(chunk);
            if (special.messageType !== 'text') {
                items.push(special);
                continue;
            }

            // 2b: 标准标记 (「」+ *旁白* + [NARRATOR:])
            const stdResult = this.tryStandardMarkers(chunk);
            if (stdResult) {
                items.push(...stdResult);
                continue;
            }

            // 2c: 变体标记 (\u201C\u201D / "" / \u2018\u2019)
            const altResult = this.tryAlternateMarkers(chunk);
            if (altResult) {
                items.push(...altResult);
                continue;
            }

            // 2d: 说话动词
            const verbResult = this.trySpeechVerbSplit(chunk);
            if (verbResult) {
                items.push(...verbResult);
                continue;
            }

            // 2e: 中文括号旁白 （动作描述）
            const bracketResult = this.tryBracketNarrator(chunk);
            if (bracketResult) {
                items.push(...bracketResult);
                continue;
            }

            // 2f: 兜底 → 整行作为 text
            items.push({ type: 'ai', content: chunk, messageType: 'text' });
        }

        // === Phase 3: 后处理 ===

        // 过滤空项
        items = items.filter(item => {
            if (typeof item.content === 'string') return item.content.trim() !== '';
            return true;
        });

        // 合并连续同类型 narrator
        const merged = [];
        for (const item of items) {
            const prev = merged[merged.length - 1];
            if (prev && prev.messageType === 'narrator' && item.messageType === 'narrator'
                && typeof prev.content === 'string' && typeof item.content === 'string') {
                prev.content += '\n' + item.content;
            } else {
                merged.push({ ...item });
            }
        }

        // mindCard 挂到最后一条 text
        this._mindCardData = mindCardData;
        if (mindCardData) {
            let attached = false;
            for (let i = merged.length - 1; i >= 0; i--) {
                if (merged[i].messageType === 'text') {
                    merged[i].mindCard = mindCardData;
                    attached = true;
                    break;
                }
            }
            if (!attached && merged.length > 0) {
                merged[merged.length - 1].mindCard = mindCardData;
            }
        }

        return merged;
    },

    /**
     * Phase 2b: 标准标记拆分
     * 匹配 「对话」+ *旁白* + [NARRATOR:...]
     * @returns {Array|null} 拆分结果，无匹配返回 null
     */
    tryStandardMarkers(text) {
        const PATTERN = /「([^」]+)」|\*([^*\n]+)\*|\[NARRATOR:([^\]]+)\]/g;
        let match;
        let lastEnd = 0;
        const items = [];
        let found = false;

        while ((match = PATTERN.exec(text)) !== null) {
            found = true;
            // 标记之前的文本 → narrator
            if (match.index > lastEnd) {
                const before = text.substring(lastEnd, match.index).trim();
                if (before) {
                    const cleaned = before.replace(/^\*|\*$/g, '').trim();
                    if (cleaned) items.push({ type: 'ai', content: cleaned, messageType: 'narrator' });
                }
            }

            if (match[1]) {
                // 「对话」→ text
                items.push({ type: 'ai', content: match[1].trim(), messageType: 'text' });
            } else if (match[2]) {
                // *旁白* → narrator
                items.push({ type: 'ai', content: match[2].trim(), messageType: 'narrator' });
            } else if (match[3]) {
                // [NARRATOR:内容] → narrator
                items.push({ type: 'ai', content: match[3].trim(), messageType: 'narrator' });
            }

            lastEnd = match.index + match[0].length;
        }

        if (!found) return null;

        // 剩余文本 → narrator
        if (lastEnd < text.length) {
            const after = text.substring(lastEnd).trim().replace(/^\*|\*$/g, '').trim();
            if (after) items.push({ type: 'ai', content: after, messageType: 'narrator' });
        }

        return items;
    },

    /**
     * Phase 2c: 变体标记拆分
     * 匹配 \u201C...\u201D / "..." / \u2018...\u2019
     * @returns {Array|null} 拆分结果，无匹配返回 null
     */
    tryAlternateMarkers(text) {
        const PATTERN = /\u201C([^\u201D]+)\u201D|"([^"]+)"|\u2018([^\u2019]+)\u2019/g;
        let match;
        let lastEnd = 0;
        const items = [];
        let found = false;

        while ((match = PATTERN.exec(text)) !== null) {
            const content = (match[1] || match[2] || match[3] || '').trim();
            if (content.length < 2) continue; // 太短跳过

            found = true;
            // 引号前 → narrator
            if (match.index > lastEnd) {
                const before = text.substring(lastEnd, match.index).trim();
                if (before) items.push({ type: 'ai', content: before, messageType: 'narrator' });
            }
            // 引号内 → text
            items.push({ type: 'ai', content: content, messageType: 'text' });
            lastEnd = match.index + match[0].length;
        }

        if (!found) return null;

        // 引号后剩余 → narrator
        if (lastEnd < text.length) {
            const after = text.substring(lastEnd).trim();
            if (after) items.push({ type: 'ai', content: after, messageType: 'narrator' });
        }

        return items;
    },

    /**
     * Phase 2d: 说话动词拆分
     * 匹配说/道/问/喊等说话动词，将 [叙述+动词] 归为 narrator，[动词后内容] 归为 text
     * @returns {Array|null} 拆分结果，无匹配返回 null
     */
    trySpeechVerbSplit(text) {
        const EXCLUSIONS = [
            '说不出', '说不清', '说不定', '说不上', '说来', '说起', '说了算', '说明', '说法', '说服',
            '叫做', '叫作', '问不出', '问题', '问号'
        ];

        // 用占位符替换排除词，防止干扰
        let processed = text;
        const placeholders = [];
        for (const excl of EXCLUSIONS) {
            let idx;
            while ((idx = processed.indexOf(excl)) !== -1) {
                const ph = '\x00PH' + placeholders.length + '\x00';
                placeholders.push(excl);
                processed = processed.substring(0, idx) + ph + processed.substring(idx + excl.length);
            }
        }

        // 按长度降序匹配，避免短词先匹配
        const VERB_REGEX = /(?:轻声说道|大声说道|冷冷地说|温柔地说|笑着说道|说道|问道|喊道|叫道|笑道|答道|嘟囔道|嘀咕道|叹道|吼道|呢喃道|低语道|喃喃道|回答道|回答说|追问道|说|问|喊|叫|答)/g;

        let m;
        const verbPositions = [];
        while ((m = VERB_REGEX.exec(processed)) !== null) {
            verbPositions.push({ start: m.index, end: VERB_REGEX.lastIndex });
        }

        if (verbPositions.length === 0) return null;

        // 还原占位符
        const restore = (s) => {
            let r = s;
            for (let i = 0; i < placeholders.length; i++) {
                r = r.split('\x00PH' + i + '\x00').join(placeholders[i]);
            }
            return r;
        };

        // 拆分: [叙述+动词] → narrator, [最后一个动词之后] → text
        const items = [];
        let pos = 0;

        for (const vp of verbPositions) {
            const narratorText = restore(processed.substring(pos, vp.end)).trim();
            if (narratorText) {
                items.push({ type: 'ai', content: narratorText, messageType: 'narrator' });
            }
            pos = vp.end;
        }

        // 最后一个动词之后的内容 → text (说话内容)
        if (pos < processed.length) {
            const speechText = restore(processed.substring(pos)).trim();
            if (speechText) {
                items.push({ type: 'ai', content: speechText, messageType: 'text' });
            }
        }

        // 必须有至少一条 text 才算有效拆分
        if (!items.some(i => i.messageType === 'text')) return null;

        return items;
    },

    /**
     * Phase 2e: 中文括号旁白拆分
     * 匹配 （动作描述） 作为旁白，括号外内容作为文字
     * 仅匹配中文全角括号，避免英文括号误判
     * @returns {Array|null}
     */
    tryBracketNarrator(text) {
        const PATTERN = /（([^）]{2,})）/g;
        let match;
        let lastEnd = 0;
        const items = [];
        let found = false;

        while ((match = PATTERN.exec(text)) !== null) {
            found = true;
            if (match.index > lastEnd) {
                const before = text.substring(lastEnd, match.index).trim();
                if (before) items.push({ type: 'ai', content: before, messageType: 'text' });
            }
            items.push({ type: 'ai', content: match[1].trim(), messageType: 'narrator' });
            lastEnd = match.index + match[0].length;
        }

        if (!found) return null;

        if (lastEnd < text.length) {
            const after = text.substring(lastEnd).trim();
            if (after) items.push({ type: 'ai', content: after, messageType: 'text' });
        }

        return items;
    },

    /**
     * 识别特殊消息格式
     * @returns {{ type: string, content: any, messageType: string }}
     */
    identifySpecialFormat(text) {
        if (!text) return { type: 'ai', content: '', messageType: 'text' };
        const trimmed = text.trim();

        // [表情包:描述]
        const emojiMatch = trimmed.match(/^\[表情包\s*[:：]\s*(.+?)\s*\]$/);
        if (emojiMatch) {
            return { type: 'ai', content: emojiMatch[1], messageType: 'emoji' };
        }

        // [voice:内容] 或 [语音:内容]
        const voiceMatch = trimmed.match(/^\[(voice|语音)\s*[:：]\s*(.+?)\s*\]$/i);
        if (voiceMatch) {
            return { type: 'ai', content: voiceMatch[2], messageType: 'voice' };
        }

        // [image:描述] 或 [图片:描述] 或 [照片:描述]
        const imageMatch = trimmed.match(/^\[(image|图片|照片|图)\s*[:：]\s*(.+?)\s*\]$/i);
        if (imageMatch) {
            return { type: 'ai', content: imageMatch[2], messageType: 'image' };
        }

        // [REDPACKET:金额:祝福] 或 [红包:金额:祝福]
        const redpacketMatch = trimmed.match(/^\[(REDPACKET|redpacket|红包)\s*[:：]\s*(\d+(?:\.\d{1,2})?)\s*(?:[:：]\s*(.+?))?\s*\]$/i);
        if (redpacketMatch) {
            return {
                type: 'ai',
                content: { message: redpacketMatch[3] || '恭喜发财，大吉大利', amount: redpacketMatch[2], status: 'pending' },
                messageType: 'redpacket'
            };
        }

        // 红包:金额 (无方括号)
        const redpacketNoBracket = trimmed.match(/^红包\s*[:：]\s*(\d+(?:\.\d{1,2})?)\s*(?:[:：]\s*(.+?))?$/);
        if (redpacketNoBracket) {
            return {
                type: 'ai',
                content: { message: redpacketNoBracket[2] || '恭喜发财，大吉大利', amount: redpacketNoBracket[1], status: 'pending' },
                messageType: 'redpacket'
            };
        }

        // ￥金额 / ¥金额
        const moneyMatch = trimmed.match(/^[￥¥]\s*[:：]?\s*(\d+(?:\.\d{1,2})?)$/);
        if (moneyMatch) {
            return {
                type: 'ai',
                content: { message: '恭喜发财，大吉大利', amount: moneyMatch[1], status: 'pending' },
                messageType: 'redpacket'
            };
        }

        // [TRANSFER:金额:备注] 或 [转账:金额:备注]
        const transferMatch = trimmed.match(/^\[(TRANSFER|transfer|转账)\s*[:：]\s*(\d+(?:\.\d{1,2})?)\s*(?:[:：]\s*(.+?))?\s*\]$/i);
        if (transferMatch) {
            return {
                type: 'ai',
                content: { note: transferMatch[3] || '转账给你', amount: transferMatch[2], status: 'pending' },
                messageType: 'transfer'
            };
        }

        // 转账:金额 (无方括号)
        const transferNoBracket = trimmed.match(/^转账\s*[:：]\s*(\d+(?:\.\d{1,2})?)\s*(?:[:：]\s*(.+?))?$/);
        if (transferNoBracket) {
            return {
                type: 'ai',
                content: { note: transferNoBracket[2] || '转账给你', amount: transferNoBracket[1], status: 'pending' },
                messageType: 'transfer'
            };
        }

        // [NARRATOR:内容]
        const narratorMatch = trimmed.match(/^\[NARRATOR:(.*?)\]$/);
        if (narratorMatch) {
            return { type: 'ai', content: narratorMatch[1].trim(), messageType: 'narrator' };
        }

        // 普通文本
        return { type: 'ai', content: trimmed, messageType: 'text' };
    },

    /**
     * 解析文本格式的 MIND_CARD 块
     */
    parseMindCardText(text) {
        if (!text) return null;
        const result = {};
        const lines = text.trim().split('\n');
        for (const line of lines) {
            const match = line.match(/^(\w+)\s*[:：]\s*(.+)/);
            if (match) {
                result[match[1].trim()] = match[2].trim();
            }
        }
        return Object.keys(result).length > 0 ? result : null;
    },

    // ========== 预览 UI ==========

    /**
     * 显示格式修正预览弹窗
     */
    showPreviewModal(group, rawContent, forceFromDom) {
        const modal = document.getElementById('format-fix-modal');
        if (!modal) return;

        // 保存当前状态
        this._currentGroup = group;
        this._rawContent = rawContent;
        this._mindCardData = null;
        this._splitIndex = null;
        this._groupMemberCandidates = [];  // 群聊候选缓存（异步加载）

        // 填充原始内容
        const rawTextEl = document.getElementById('format-fix-raw-text');
        if (rawTextEl) rawTextEl.value = rawContent;

        // 设置模式提示
        const modeSelect = document.getElementById('format-fix-mode');

        // 渲染修正前预览
        this.renderBeforePreview(group);
        const countEl = document.getElementById('format-fix-before-count');
        if (countEl) countEl.textContent = '(' + group.length + '条)';

        // 智能拆分 or 从 DOM 还原
        if (!forceFromDom && group.some(m => m.dataset.rawContent)) {
            this._parsedItems = this.smartSplit(rawContent);
        } else {
            this._parsedItems = this.buildItemsFromDom(group);
        }

        // 根据解析结果设置模式
        if (modeSelect) {
            if (this._parsedItems.some(it => it.messageType === 'proactive')) {
                modeSelect.value = 'proactive';
            } else {
                const recommended = this.detectTargetMode(rawContent);
                modeSelect.value = recommended === 'proactive' ? 'proactive' : 'auto';
            }
        }

        // 渲染交互卡片
        this.renderInteractiveItems();

        // 群聊：fire-and-forget 异步加载完整成员候选（不阻塞 UI）
        if (this.isGroupChatGroup(group)) {
            this._loadGroupMemberCandidatesAsync(group);
        }

        // 重置折叠状态
        ['format-fix-raw-wrap', 'format-fix-before-wrap'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
        document.querySelectorAll('.format-fix-collapse-arrow').forEach(a => a.classList.remove('expanded'));

        // 显示弹窗
        modal.style.display = 'flex';
    },

    /**
     * 渲染修正前的消息预览 (折叠区内)
     */
    renderBeforePreview(group) {
        const container = document.getElementById('format-fix-before');
        if (!container) return;
        container.innerHTML = '';

        const isGroup = this.isGroupChatGroup(group);

        for (const msg of group) {
            const type = msg.dataset.type || this.guessMessageType(msg);
            const text = this.extractMessageText(msg, type);
            const name = isGroup ? this.extractSenderName(msg) : '';

            const item = document.createElement('div');
            item.className = 'format-fix-preview-item';

            const badge = document.createElement('span');
            badge.className = 'format-fix-type-badge';
            badge.textContent = this.getTypeName(type);

            // 群聊：显示发言人标签
            let nameBadge = null;
            if (isGroup && name) {
                nameBadge = document.createElement('span');
                nameBadge.className = 'format-fix-preview-sender';
                nameBadge.textContent = name;
            }

            const content = document.createElement('span');
            content.className = 'format-fix-preview-text';
            content.textContent = typeof text === 'object' ? JSON.stringify(text) : text;

            item.appendChild(badge);
            if (nameBadge) item.appendChild(nameBadge);
            item.appendChild(content);
            container.appendChild(item);
        }

        if (group.length === 0) {
            container.innerHTML = '<div class="format-fix-empty">无消息</div>';
        }
    },

    /**
     * 渲染交互卡片列表
     */
    renderInteractiveItems() {
        const container = document.getElementById('format-fix-items');
        if (!container) return;
        container.innerHTML = '';

        const items = this._parsedItems || [];

        // 更新结果条数
        const countEl = document.getElementById('format-fix-result-count');
        if (countEl) countEl.textContent = '(' + items.length + '条)';

        if (items.length === 0) {
            container.innerHTML = '<div class="format-fix-empty">解析结果为空，请编辑原始内容后点击重新解析</div>';
            const confirmBtn = document.getElementById('format-fix-confirm');
            if (confirmBtn) confirmBtn.disabled = true;
            return;
        }

        // 群聊场景标识（提到循环外避免重复判定）
        const isGroup = this.isGroupChatGroup(this._currentGroup);

        for (let i = 0; i < items.length; i++) {
            const item = items[i];
            const isObjectContent = typeof item.content === 'object';
            const badgeClass = ['text', 'narrator', 'proactive'].includes(item.messageType)
                ? ('type-' + item.messageType) : 'type-special';
            let displayText;
            if (item.messageType === 'redpacket' && isObjectContent) {
                displayText = `¥${item.content.amount} ${item.content.message || ''}`;
            } else if (item.messageType === 'transfer' && isObjectContent) {
                displayText = `¥${item.content.amount} ${item.content.note || ''}`;
            } else {
                displayText = isObjectContent ? JSON.stringify(item.content) : item.content;
            }

            const card = document.createElement('div');
            card.className = 'format-fix-item-card';
            card.dataset.index = i;

            // 类型徽章
            const badge = document.createElement('span');
            badge.className = 'format-fix-item-badge ' + badgeClass;
            if (!isObjectContent) badge.dataset.fixAction = 'toggle-type';
            badge.textContent = this.getTypeName(item.messageType);

            // 内容
            const contentSpan = document.createElement('span');
            contentSpan.className = 'format-fix-item-content';
            contentSpan.dataset.fixAction = 'edit';
            contentSpan.textContent = displayText;

            // mindCard 标记
            if (item.mindCard) {
                const mc = document.createElement('span');
                mc.className = 'format-fix-item-mindcard';
                mc.textContent = ' 💭';
                contentSpan.appendChild(mc);
            }

            // 操作按钮
            const actions = document.createElement('div');
            actions.className = 'format-fix-item-actions';

            const mergeBtn = document.createElement('button');
            mergeBtn.className = 'format-fix-item-btn';
            mergeBtn.dataset.fixAction = 'merge-up';
            mergeBtn.textContent = '↑';
            mergeBtn.title = '向上合并';
            const prevIsObject = i > 0 && typeof items[i - 1].content === 'object';
            if (i === 0 || isObjectContent || prevIsObject) mergeBtn.disabled = true;
            // 群聊：不同发言人禁止合并
            if (isGroup && i > 0 && items[i - 1].senderName !== item.senderName) {
                mergeBtn.disabled = true;
            }

            const splitBtn = document.createElement('button');
            splitBtn.className = 'format-fix-item-btn';
            splitBtn.dataset.fixAction = 'split';
            splitBtn.textContent = '✂';
            splitBtn.title = '拆分';
            if (typeof item.content !== 'string') splitBtn.disabled = true;

            const deleteBtn = document.createElement('button');
            deleteBtn.className = 'format-fix-item-btn';
            deleteBtn.dataset.fixAction = 'delete';
            deleteBtn.textContent = '✕';
            deleteBtn.title = '删除';

            actions.appendChild(mergeBtn);
            actions.appendChild(splitBtn);
            actions.appendChild(deleteBtn);

            // 序号标记
            const seqNum = document.createElement('span');
            seqNum.className = 'format-fix-item-seq';
            seqNum.textContent = i + 1;
            seqNum.title = '点击修改顺序';
            seqNum.dataset.fixAction = 'reorder';

            // 群聊：发言人标签（点击修改）
            let nameTag = null;
            if (isGroup) {
                nameTag = document.createElement('span');
                nameTag.className = 'format-fix-item-sender';
                nameTag.dataset.fixAction = 'edit-sender';
                nameTag.textContent = item.senderName || '?';
                nameTag.title = '点击修改发言人';
            }

            card.appendChild(seqNum);
            card.appendChild(badge);
            if (nameTag) card.appendChild(nameTag);
            card.appendChild(contentSpan);
            card.appendChild(actions);
            container.appendChild(card);
        }

        // 添加消息按钮
        const addBtnWrap = document.createElement('div');
        addBtnWrap.className = 'format-fix-add-wrap';
        const addBtn = document.createElement('button');
        addBtn.className = 'format-fix-add-btn';
        addBtn.textContent = '+ 添加消息';
        const addMenu = document.createElement('div');
        addMenu.className = 'format-fix-add-menu';
        addMenu.style.display = 'none';
        const addTypes = [
            { type: 'text', label: '文字' },
            { type: 'narrator', label: '旁白' },
            { type: 'emoji', label: '表情' },
            { type: 'voice', label: '语音' },
            { type: 'image', label: '图片' },
            { type: 'redpacket', label: '红包' },
            { type: 'transfer', label: '转账' }
        ];
        const _modeSelect = document.getElementById('format-fix-mode');
        if (_modeSelect && _modeSelect.value === 'proactive') {
            addTypes.push({ type: 'proactive', label: '主动' });
        }
        for (const t of addTypes) {
            const btn = document.createElement('button');
            btn.className = 'format-fix-add-type-btn';
            btn.textContent = t.label;
            btn.addEventListener('click', () => {
                this.addNewItem(t.type);
                addMenu.style.display = 'none';
                vibrate();
            });
            addMenu.appendChild(btn);
        }
        addBtn.addEventListener('click', () => {
            addMenu.style.display = addMenu.style.display === 'none' ? 'flex' : 'none';
            vibrate();
        });
        addBtnWrap.appendChild(addBtn);
        addBtnWrap.appendChild(addMenu);
        container.appendChild(addBtnWrap);

        // 更新确认按钮状态
        const confirmBtn = document.getElementById('format-fix-confirm');
        if (confirmBtn) confirmBtn.disabled = items.length === 0;
    },

    /**
     * 重新解析 (从 textarea 内容重新执行 smartSplit)
     */
    reparse() {
        const rawTextEl = document.getElementById('format-fix-raw-text');
        if (rawTextEl) {
            this._rawContent = rawTextEl.value;
        }
        this._parsedItems = this.smartSplit(this._rawContent);
        this.renderInteractiveItems();

        // 自动展开原始内容区域
        const rawWrap = document.getElementById('format-fix-raw-wrap');
        if (rawWrap) rawWrap.style.display = 'block';
        const rawArrow = document.querySelector('[data-fix-action="toggle-raw-wrap"]');
        if (rawArrow) rawArrow.classList.add('expanded');

        // 提示
        if (typeof showToast === 'function') {
            showToast('已重新解析 (' + this._parsedItems.length + '条)');
        }
    },

    // ========== 交互操作 ==========

    /**
     * 切换卡片消息类型
     */
    toggleItemType(index) {
        const item = this._parsedItems[index];
        if (!item) return;
        if (typeof item.content !== 'string') return;

        const modeSelect = document.getElementById('format-fix-mode');
        const isProactiveMode = modeSelect && modeSelect.value === 'proactive';

        if (isProactiveMode) {
            // text → narrator → emoji → voice → image → proactive → text
            const cycle = { 'text': 'narrator', 'narrator': 'emoji', 'emoji': 'voice',
                            'voice': 'image', 'image': 'proactive', 'proactive': 'text' };
            item.messageType = cycle[item.messageType] || 'text';
        } else {
            // text → narrator → emoji → voice → image → text
            const cycle = { 'text': 'narrator', 'narrator': 'emoji', 'emoji': 'voice',
                            'voice': 'image', 'image': 'text' };
            item.messageType = cycle[item.messageType] || 'text';
        }
        this.reattachMindCard();
        this.renderInteractiveItems();
    },

    /**
     * 向上合并
     */
    mergeItemUp(index) {
        if (index <= 0) return;
        const items = this._parsedItems;
        const prev = items[index - 1];
        const curr = items[index];
        if (typeof prev.content === 'string' && typeof curr.content === 'string') {
            prev.content += '\n' + curr.content;
        }
        items.splice(index, 1);
        this.reattachMindCard();
        this.renderInteractiveItems();
    },

    /**
     * 进入拆分模式
     */
    splitItem(index) {
        const item = this._parsedItems[index];
        if (!item || typeof item.content !== 'string') return;
        this._splitIndex = index;

        const card = document.querySelector('.format-fix-item-card[data-index="' + index + '"]');
        if (!card) return;

        // 使用 DOM API 构建拆分编辑区 (避免 innerHTML 注入)
        card.innerHTML = '';

        const area = document.createElement('div');
        area.className = 'format-fix-split-area';

        const hint = document.createElement('div');
        hint.className = 'format-fix-split-hint';
        hint.textContent = '在要拆分的位置插入 || 标记，支持多处拆分';

        const textarea = document.createElement('textarea');
        textarea.className = 'format-fix-split-textarea';
        textarea.id = 'format-fix-split-input';
        textarea.value = item.content;

        const btns = document.createElement('div');
        btns.className = 'format-fix-split-actions';

        const confirmBtn = document.createElement('button');
        confirmBtn.className = 'format-fix-split-btn';
        confirmBtn.textContent = '确认拆分';
        confirmBtn.onclick = () => { this.confirmSplit(index); vibrate(); };

        const cancelBtn = document.createElement('button');
        cancelBtn.className = 'format-fix-split-btn format-fix-split-cancel';
        cancelBtn.textContent = '取消';
        cancelBtn.onclick = () => { this.cancelSplit(); vibrate(); };

        btns.appendChild(confirmBtn);
        btns.appendChild(cancelBtn);

        // 插入 || 快捷按钮
        const insertBtn = document.createElement('button');
        insertBtn.className = 'format-fix-split-btn';
        insertBtn.textContent = '插入 ||';
        insertBtn.onclick = () => {
            const ta = document.getElementById('format-fix-split-input');
            if (!ta) return;
            const pos = ta.selectionStart;
            ta.value = ta.value.substring(0, pos) + '||' + ta.value.substring(pos);
            ta.selectionStart = ta.selectionEnd = pos + 2;
            ta.focus();
            vibrate();
        };

        area.appendChild(hint);
        area.appendChild(textarea);
        area.appendChild(insertBtn);
        area.appendChild(btns);
        card.appendChild(area);
    },

    /**
     * 确认拆分
     */
    confirmSplit(index) {
        const textarea = document.getElementById('format-fix-split-input');
        if (!textarea) return;
        const parts = textarea.value.split('||').map(s => s.trim()).filter(s => s);
        if (parts.length <= 1) {
            this.cancelSplit();
            return;
        }
        const origItem = this._parsedItems[index];
        const newItems = parts.map(p => {
            const it = { type: 'ai', content: p, messageType: origItem.messageType };
            // 群聊：拆分继承原 senderName
            if (origItem.senderName !== undefined) it.senderName = origItem.senderName;
            return it;
        });
        this._parsedItems.splice(index, 1, ...newItems);
        this._splitIndex = null;
        this.reattachMindCard();
        this.renderInteractiveItems();
    },

    /**
     * 取消拆分
     */
    cancelSplit() {
        this._splitIndex = null;
        this.renderInteractiveItems();
    },

    /**
     * 删除卡片
     */
    deleteItem(index) {
        this._parsedItems.splice(index, 1);
        this.reattachMindCard();
        this.renderInteractiveItems();
    },

    /**
     * 编辑卡片内容 (点击内容区进入编辑)
     */
    editItemContent(index) {
        const item = this._parsedItems[index];
        if (!item) return;
        if (typeof item.content === 'object') {
            this.editSpecialItem(index);
            return;
        }
        if (typeof item.content !== 'string') return;

        const contentEl = document.querySelector(
            '.format-fix-item-card[data-index="' + index + '"] .format-fix-item-content'
        );
        if (!contentEl || contentEl.tagName === 'TEXTAREA') return;

        const textarea = document.createElement('textarea');
        textarea.className = 'format-fix-item-edit-textarea';
        textarea.value = item.content;
        contentEl.replaceWith(textarea);
        textarea.focus();

        const save = () => {
            const newVal = textarea.value.trim();
            if (newVal) item.content = newVal;
            this.renderInteractiveItems();
        };
        textarea.addEventListener('blur', save);
        textarea.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') textarea.blur();
        });
    },

    /**
     * 编辑红包/转账的专用编辑器
     */
    editSpecialItem(index) {
        const item = this._parsedItems[index];
        if (!item || typeof item.content !== 'object') return;

        const contentEl = document.querySelector(
            '.format-fix-item-card[data-index="' + index + '"] .format-fix-item-content'
        );
        if (!contentEl) return;

        const isRedpacket = item.messageType === 'redpacket';
        const editDiv = document.createElement('div');
        editDiv.className = 'format-fix-special-edit';

        const amountInput = document.createElement('input');
        amountInput.type = 'number';
        amountInput.step = '0.01';
        amountInput.min = '0.01';
        amountInput.placeholder = '金额';
        amountInput.value = item.content.amount || '0.01';
        amountInput.className = 'format-fix-special-input';

        const textInput = document.createElement('input');
        textInput.type = 'text';
        textInput.placeholder = isRedpacket ? '祝福语' : '备注';
        textInput.value = isRedpacket ? (item.content.message || '') : (item.content.note || '');
        textInput.className = 'format-fix-special-input';

        const saveBtn = document.createElement('button');
        saveBtn.textContent = '✓';
        saveBtn.className = 'format-fix-special-save';

        editDiv.appendChild(amountInput);
        editDiv.appendChild(textInput);
        editDiv.appendChild(saveBtn);
        contentEl.replaceWith(editDiv);
        amountInput.focus();

        const save = () => {
            const amount = amountInput.value || '0.01';
            if (isRedpacket) {
                item.content = { message: textInput.value || '恭喜发财，大吉大利', amount, status: 'pending' };
            } else {
                item.content = { note: textInput.value || '转账给你', amount, status: 'pending' };
            }
            this.renderInteractiveItems();
        };

        saveBtn.addEventListener('click', save);
        textInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') save();
            if (e.key === 'Escape') this.renderInteractiveItems();
        });
        editDiv.addEventListener('focusout', () => {
            setTimeout(() => {
                if (!editDiv.contains(document.activeElement)) {
                    save();
                }
            }, 100);
        });
    },

    /**
     * 添加新消息项
     */
    addNewItem(type) {
        let content;
        if (type === 'redpacket') {
            content = { message: '恭喜发财，大吉大利', amount: '0.01', status: 'pending' };
        } else if (type === 'transfer') {
            content = { note: '转账给你', amount: '0.01', status: 'pending' };
        } else {
            content = '';
        }
        const newItem = { type: 'ai', content, messageType: type };
        // 群聊：继承上一条 senderName（用户可点击发言人标签修改）
        if (this.isGroupChatGroup(this._currentGroup)) {
            const prev = this._parsedItems[this._parsedItems.length - 1];
            newItem.senderName = (prev && prev.senderName) || '';
        }
        this._parsedItems.push(newItem);
        this.reattachMindCard();
        this.renderInteractiveItems();
        const lastIndex = this._parsedItems.length - 1;
        setTimeout(() => this.editItemContent(lastIndex), 100);
    },

    /**
     * 修改卡片顺序 - 点击序号输入新位置
     */
    changeItemOrder(index) {
        const card = document.querySelector('.format-fix-item-card[data-index="' + index + '"]');
        if (!card) return;
        const seqEl = card.querySelector('.format-fix-item-seq');
        if (!seqEl || seqEl.tagName === 'INPUT') return;

        const input = document.createElement('input');
        input.type = 'number';
        input.className = 'format-fix-item-seq-input';
        input.value = index + 1;
        input.min = 1;
        input.max = this._parsedItems.length;
        seqEl.replaceWith(input);
        input.focus();
        input.select();

        let committed = false;
        const commit = () => {
            if (committed) return;
            committed = true;
            const target = parseInt(input.value, 10) - 1;
            if (!isNaN(target) && target >= 0 && target < this._parsedItems.length && target !== index) {
                const [moved] = this._parsedItems.splice(index, 1);
                this._parsedItems.splice(target, 0, moved);
                this.reattachMindCard();
            }
            this.renderInteractiveItems();
        };
        input.addEventListener('blur', commit);
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); commit(); }
            if (e.key === 'Escape') { committed = true; this.renderInteractiveItems(); }
        });
    },

    /**
     * 编辑发言人（群聊）- 通过点击发言人标签触发
     */
    editItemSender(index) {
        const item = this._parsedItems[index];
        if (!item) return;
        const card = document.querySelector('.format-fix-item-card[data-index="' + index + '"]');
        if (!card) return;
        const tag = card.querySelector('.format-fix-item-sender');
        if (!tag || tag.tagName === 'INPUT') return;

        // 确保 datalist 存在并已填充候选
        let datalist = document.getElementById('format-fix-sender-datalist');
        if (!datalist) {
            datalist = document.createElement('datalist');
            datalist.id = 'format-fix-sender-datalist';
            document.body.appendChild(datalist);
        }
        this._refreshSenderDatalist();

        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'format-fix-item-sender-input';
        input.value = item.senderName || '';
        input.placeholder = '发言人';
        input.setAttribute('list', 'format-fix-sender-datalist');
        tag.replaceWith(input);
        input.focus();
        input.select();

        let committed = false;
        const commit = () => {
            if (committed) return;
            committed = true;
            item.senderName = input.value.trim();
            this.renderInteractiveItems();
        };
        input.addEventListener('blur', commit);
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); commit(); }
            if (e.key === 'Escape') { committed = true; this.renderInteractiveItems(); }
        });
    },

    /**
     * 将 mindCard 重新挂到最后一条 text 类型项上
     */
    reattachMindCard() {
        if (!this._mindCardData) return;
        // 清除所有项的 mindCard
        for (const item of this._parsedItems) {
            delete item.mindCard;
        }
        // 挂到最后一条 text
        for (let i = this._parsedItems.length - 1; i >= 0; i--) {
            if (this._parsedItems[i].messageType === 'text') {
                this._parsedItems[i].mindCard = this._mindCardData;
                return;
            }
        }
        // fallback: 挂到最后一条
        if (this._parsedItems.length > 0) {
            this._parsedItems[this._parsedItems.length - 1].mindCard = this._mindCardData;
        }
    },

    /**
     * 获取类型的中文名称
     */
    getTypeName(type) {
        const names = {
            'text': '文字',
            'narrator': '旁白',
            'emoji': '表情',
            'voice': '语音',
            'image': '图片',
            'redpacket': '红包',
            'transfer': '转账',
            'proactive': '主动',
            'scene': '场景'
        };
        return names[type] || type;
    },

    // ========== 应用修正 ==========

    /**
     * 确认应用修正
     */
    async applyFix() {
        if (this._callFixActive) { this._applyFixCall(); return; }
        const group = this._currentGroup;
        const items = this._parsedItems;

        if (!group || !items || items.length === 0) {
            this.showToast('没有有效的修正结果');
            return;
        }

        try {
            console.log('[FormatFixer] 开始修正，原消息数:', group.length, '新消息数:', items.length);

            // 获取第一条消息的联系人和发送者信息
            const firstMsg = group[0];
            const contactId = ChatManager.currentContactId;
            const isGroup = this.isGroupChatGroup(group);
            let defaultSenderName = null;

            // 从现有消息中提取默认发送者名（修正错误的 .chat-message-name 选择器）
            const nicknameEl = firstMsg.querySelector('.chat-message-nickname');
            if (nicknameEl) {
                defaultSenderName = nicknameEl.textContent.trim();
            }
            // dataset 兜底（历史重载后 dataset.nickname 仍可用）
            if (!defaultSenderName && firstMsg.dataset.nickname) {
                defaultSenderName = firstMsg.dataset.nickname.trim();
            }
            if (!defaultSenderName) {
                defaultSenderName = ChatManager.currentPersona?.name || null;
            }

            console.log('[FormatFixer] contactId:', contactId, 'defaultSender:', defaultSenderName, 'isGroup:', isGroup);

            // 1. 删除旧消息 (DOM + 数据库)
            const timestampsToDelete = [];
            for (const msg of group) {
                const ts = msg.dataset?.timestamp;
                if (ts) {
                    timestampsToDelete.push(parseInt(ts));
                }
            }

            console.log('[FormatFixer] 待删除时间戳:', timestampsToDelete);

            // 从数据库批量删除（一次范围查询替代 N 次独立事务，与多选删除/重回同模式）
            if (timestampsToDelete.length > 0 && contactId) {
                const _isIFLine = typeof IFLineManager !== 'undefined' && IFLineManager.isActive && IFLineManager.currentSession;
                const fixTsSet = new Set(timestampsToDelete);
                if (_isIFLine) {
                    const sessionId = IFLineManager.currentSession.id;
                    await IFLineDB.messages
                        .where('sessionId').equals(sessionId)
                        .and(msg => fixTsSet.has(msg.fullTimestamp))
                        .delete();
                } else {
                    const contactIdStr = String(contactId);
                    const contactIdNum = typeof contactId === 'number' ? contactId : parseInt(contactId);
                    // 【NaN修复】群聊ID如 "group_xxx" parseInt后为NaN，不是合法IDB键值
                    const contactIds = isNaN(contactIdNum) ? [contactIdStr] : [contactIdStr, contactIdNum];
                    try {
                        const deleted = await ChatDB.messages
                            .where('contactId').anyOf(contactIds)
                            .and(msg => fixTsSet.has(msg.fullTimestamp) || fixTsSet.has(msg.timestamp))
                            .delete();
                        console.log('[FormatFixer] 批量删除DB记录, 删除数:', deleted);
                    } catch (e) {
                        console.warn('[FormatFixer] 批量删除失败:', e);
                    }
                }
            }

            // 【格式修正定位】记录插入锚点（最后一条旧消息的下一个兄弟节点）
            const insertAnchor = group[group.length - 1].nextSibling;

            // 从 DOM 移除旧消息
            for (const msg of group) {
                msg.remove();
            }
            console.log('[FormatFixer] DOM旧消息已移除');

            // 2. 添加新消息（复用原始时间戳）
            const rawContent = this._rawContent;
            const replyGroupId = 'rg_fix_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);

            // 收集原始时间戳，用于新消息复用
            const originalTimestamps = timestampsToDelete.slice().sort((a, b) => a - b);

            for (let i = 0; i < items.length; i++) {
                const item = items[i];
                // 复用原始时间戳：如果新消息数 <= 原消息数，用对应位置的时间戳；否则基于最后一条时间戳递增
                let fixTs;
                if (i < originalTimestamps.length) {
                    fixTs = originalTimestamps[i];
                } else {
                    fixTs = originalTimestamps[originalTimestamps.length - 1] + (i - originalTimestamps.length + 1);
                }
                const extraData = {
                    replyGroupId: replyGroupId,
                    fixTimestamp: fixTs,
                    insertBeforeEl: insertAnchor,
                    _preserveTimestamp: true,  // 【排序错位根治】格式修正=在位重建/故意复用原时间戳，豁免 addMessage 单调钳制
                    _batchSkipOverhead: true  // ★ 批量优化：跳过单条 renderWechatChatList / isDeleted / 通知
                };

                // emoji 描述 → URL 解析（findEmojiByDescription 是 async，必须 await；传 contactId 以走完整三池查找）
                let resolvedContent = item.content;
                if (item.messageType === 'emoji' && typeof resolvedContent === 'string'
                    && !resolvedContent.startsWith('data:') && !resolvedContent.startsWith('http')
                    && !resolvedContent.startsWith('blob:')) {
                    if (typeof EmojiManager !== 'undefined' && EmojiManager.findEmojiByDescription) {
                        const matched = await EmojiManager.findEmojiByDescription(resolvedContent, contactId);
                        if (matched && matched.url) {
                            resolvedContent = matched.url;
                        }
                    }
                }

                // 群聊：每条用自带 senderName；单聊：用 defaultSenderName
                const itemSender = isGroup
                    ? (item.senderName || defaultSenderName)
                    : defaultSenderName;

                console.log('[FormatFixer] 添加消息', i + 1, '/', items.length, ':', item.messageType, 'sender:', itemSender, typeof resolvedContent === 'string' ? resolvedContent.substring(0, 30) : resolvedContent);
                await ChatManager.addMessage(
                    'ai',
                    resolvedContent,
                    item.messageType,
                    extraData,
                    itemSender,
                    item.mindCard || null,
                    contactId
                );
            }

            console.log('[FormatFixer] 所有新消息添加完成');

            // ★ 批量模式优化：循环结束后单次触发聊天列表刷新（替代每条 addMessage 内的 renderWechatChatList）
            if (typeof ChatManager !== 'undefined' && ChatManager.renderWechatChatList) {
                ChatManager.renderWechatChatList();
            }

            // 3. 清理
            this.hidePreviewModal();
            this.showToast(`已修正 ${group.length} → ${items.length} 条消息`);

            // 如果是多选模式，退出
            if (ChatManager.isMultiSelectMode) {
                ChatManager.exitMultiSelectMode();
            }
        } catch (error) {
            console.error('[FormatFixer] 修正失败:', error);
            this.showToast('修正失败: ' + (error.message || '未知错误'));
        }
    },

    /**
     * 通话写回：用弹窗审完的 _parsedItems，仅取 text/旁白（特殊类型按通话需求省略），
     * 替换通话气泡列表中的原节点；voice 且开"对方语音"时顺序二转
     */
    _applyFixCall() {
        const group = this._currentGroup;
        const items = this._parsedItems;
        const callType = this._callFixType;
        if (!Array.isArray(group) || group.length === 0 || !Array.isArray(items) || items.length === 0) {
            this.showToast('没有有效的修正结果');
            this.hidePreviewModal();
            return;
        }
        const last = group[group.length - 1];
        const parent = last && last.parentNode;
        if (!parent) {
            this.showToast('原消息已不存在');
            this.hidePreviewModal();
            return;
        }
        const anchor = last.nextSibling;
        const created = [];
        for (const it of items) {
            if (!it) continue;
            const mt = it.messageType;
            if (mt !== 'text' && mt !== 'narrator') continue;
            const txt = (typeof it.content === 'string') ? it.content.trim() : '';
            if (!txt) continue;
            const d = document.createElement('div');
            d.className = mt === 'narrator' ? 'call-message narrator' : 'call-message ai';
            d.textContent = txt;
            parent.insertBefore(d, anchor);
            created.push(d);
        }
        if (created.length === 0) {
            this.showToast('无可应用的对话/旁白内容');
            this.hidePreviewModal();
            return;
        }
        for (const n of group) { if (n && n.parentNode) n.remove(); }
        this.showToast(`已修正 → ${created.length} 条`);
        const doTts = (callType === 'voice'
            && typeof window.CallManager !== 'undefined'
            && CallManager.callTtsOn
            && typeof CallManager._ttsSpeak === 'function');
        this.hidePreviewModal();
        if (doTts) {
            (async () => {
                for (const d of created) {
                    if (d.classList.contains('ai')) {
                        try { await CallManager._ttsSpeak(d.textContent); } catch (e) {}
                    }
                }
            })();
        }
    },

    /**
     * 隐藏预览弹窗
     */
    hidePreviewModal() {
        const modal = document.getElementById('format-fix-modal');
        if (modal) {
            modal.style.display = 'none';
        }
        this._currentGroup = null;
        this._rawContent = null;
        this._parsedItems = null;
        this._mindCardData = null;
        this._splitIndex = null;
        this._callFixActive = false;
        this._callFixType = null;
        // 重置折叠状态
        ['format-fix-raw-wrap', 'format-fix-before-wrap'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
        document.querySelectorAll('.format-fix-collapse-arrow').forEach(a => a.classList.remove('expanded'));
    },

    /**
     * 显示提示消息
     */
    showToast(msg) {
        if (typeof showToast === 'function') {
            showToast(msg);
        } else {
            console.log('[FormatFixer]', msg);
        }
    },

    // ========== 初始化 ==========

    init() {
        this.bindEvents();
        console.log('[FormatFixerManager] 已初始化');
    },

    bindEvents() {
        // 折叠标题: 原始内容
        const rawToggle = document.getElementById('format-fix-raw-toggle');
        if (rawToggle) {
            rawToggle.addEventListener('click', () => {
                const wrap = document.getElementById('format-fix-raw-wrap');
                const arrow = rawToggle.querySelector('.format-fix-collapse-arrow');
                if (!wrap) return;
                if (wrap.style.display === 'none') {
                    wrap.style.display = 'block';
                    if (arrow) arrow.classList.add('expanded');
                } else {
                    wrap.style.display = 'none';
                    if (arrow) arrow.classList.remove('expanded');
                }
                vibrate();
            });
        }

        // 折叠标题: 修正前
        const beforeToggle = document.getElementById('format-fix-before-toggle');
        if (beforeToggle) {
            beforeToggle.addEventListener('click', () => {
                const wrap = document.getElementById('format-fix-before-wrap');
                const arrow = beforeToggle.querySelector('.format-fix-collapse-arrow');
                if (!wrap) return;
                if (wrap.style.display === 'none') {
                    wrap.style.display = 'block';
                    if (arrow) arrow.classList.add('expanded');
                } else {
                    wrap.style.display = 'none';
                    if (arrow) arrow.classList.remove('expanded');
                }
                vibrate();
            });
        }

        // 重新解析按钮
        const reparseBtn = document.getElementById('format-fix-reparse');
        if (reparseBtn) {
            reparseBtn.addEventListener('click', () => {
                this.reparse();
                vibrate();
            });
        }

        // 交互卡片事件委托
        const itemsContainer = document.getElementById('format-fix-items');
        if (itemsContainer) {
            itemsContainer.addEventListener('click', (e) => {
                const actionEl = e.target.closest('[data-fix-action]');
                if (!actionEl) return;
                const card = actionEl.closest('.format-fix-item-card');
                if (!card) return;
                const index = parseInt(card.dataset.index);
                if (isNaN(index)) return;

                switch (actionEl.dataset.fixAction) {
                    case 'toggle-type': this.toggleItemType(index); break;
                    case 'merge-up': this.mergeItemUp(index); break;
                    case 'split': this.splitItem(index); break;
                    case 'delete': this.deleteItem(index); break;
                    case 'edit': this.editItemContent(index); break;
                    case 'reorder': this.changeItemOrder(index); break;
                    case 'edit-sender': this.editItemSender(index); break;
                }
                vibrate();
            });
        }

        // 确认按钮
        const confirmBtn = document.getElementById('format-fix-confirm');
        if (confirmBtn) {
            confirmBtn.addEventListener('click', async () => {
                confirmBtn.disabled = true;
                confirmBtn.textContent = '修正中...';
                try {
                    await this.applyFix();
                } catch (e) {
                    console.error('[FormatFixer] 确认修正异常:', e);
                } finally {
                    confirmBtn.disabled = false;
                    confirmBtn.textContent = '确认修正';
                }
                vibrate();
            });
        }

        // 取消按钮
        const cancelBtn = document.getElementById('format-fix-cancel');
        if (cancelBtn) {
            cancelBtn.addEventListener('click', () => {
                this.hidePreviewModal();
                vibrate();
            });
        }

        // 遮罩层点击关闭
        const modal = document.getElementById('format-fix-modal');
        if (modal) {
            modal.addEventListener('click', (e) => {
                if (e.target === modal) {
                    this.hidePreviewModal();
                }
            });
        }
    }
};
