// floating-phone.js
// 悬浮手机功能 - 线下模式专属
// 依赖：wechat.js (ChatManager), database.js (AppDB)

// ========== 手机聊天会话管理器 ==========
// 管理"和当前联系人用手机聊天"的场景
const PhoneSessionManager = {
    currentSessionId: null,      // 当前会话ID
    currentContactId: null,      // 当前会话的联系人ID
    sessionMessages: [],         // 当前会话的消息缓存
    isActive: false,             // 是否有活跃会话
    
    // 开始或获取当前会话
    async getOrCreateSession(contactId) {
        const contactIdStr = String(contactId);
        
        // 如果已有活跃会话且是同一联系人，直接返回
        if (this.isActive && this.currentContactId === contactIdStr && this.currentSessionId) {
            return this.currentSessionId;
        }
        
        // 查找数据库中是否有活跃的会话
        try {
            const existingSession = await ChatDB.messages
                .where('contactId').equals(contactIdStr)
                .filter(m => m.messageType === 'phone-session' && m.isActive === true)
                .first();
            
            if (existingSession) {
                this.currentSessionId = existingSession.sessionId;
                this.currentContactId = contactIdStr;
                this.sessionMessages = existingSession.messages || [];
                this.isActive = true;
                return this.currentSessionId;
            }
        } catch (e) {
            console.warn('[PhoneSessionManager] 查询会话失败:', e);
        }
        
        // 创建新会话
        const sessionId = `ps_${Date.now()}`;
        const now = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
        
        const sessionRecord = {
            contactId: contactIdStr,
            type: 'system',
            messageType: 'phone-session',
            isActive: true,
            sessionId: sessionId,
            messages: [],
            fullTimestamp: now.getTime(),
            timestamp: ''
        };
        
        try {
            await ChatDB.messages.add(sessionRecord);
            console.log('[PhoneSessionManager] 创建新会话:', sessionId);
        } catch (e) {
            console.error('[PhoneSessionManager] 创建会话失败:', e);
        }
        
        this.currentSessionId = sessionId;
        this.currentContactId = contactIdStr;
        this.sessionMessages = [];
        this.isActive = true;
        
        // 通知主聊天插入卡片
        this.notifyMainChatInsertCard(contactIdStr, sessionId);
        
        return sessionId;
    },
    
    // 添加用户消息
    async addUserMessage(contactId, content) {
        const contactIdStr = String(contactId);
        await this.getOrCreateSession(contactIdStr);
        
        const now = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
        const timeStr = now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
        
        const msg = { from: 'user', content: content, time: timeStr };
        this.sessionMessages.push(msg);
        
        // 更新数据库
        await this.updateSessionInDB();
        
        // 通知主聊天更新卡片
        this.notifyMainChatUpdateCard();
        
        return msg;
    },
    
    // 添加AI消息
    async addAIMessage(contactId, content) {
        const contactIdStr = String(contactId);
        if (!this.isActive || this.currentContactId !== contactIdStr) {
            // 没有活跃会话，创建一个
            await this.getOrCreateSession(contactIdStr);
        }
        
        const now = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
        const timeStr = now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
        
        const msg = { from: 'ai', content: content, time: timeStr };
        this.sessionMessages.push(msg);
        
        // 更新数据库
        await this.updateSessionInDB();
        
        // 通知主聊天更新卡片
        this.notifyMainChatUpdateCard();
        
        return msg;
    },
    
    // 更新数据库中的会话记录
    async updateSessionInDB() {
        if (!this.currentSessionId || !this.currentContactId) return;
        
        try {
            const record = await ChatDB.messages
                .where('contactId').equals(this.currentContactId)
                .filter(m => m.sessionId === this.currentSessionId)
                .first();
            
            if (record) {
                record.messages = [...this.sessionMessages];
                await ChatDB.messages.put(record);
            }
        } catch (e) {
            console.error('[PhoneSessionManager] 更新会话失败:', e);
        }
    },
    
    // 结束当前会话
    async endCurrentSession() {
        if (!this.isActive || !this.currentSessionId) return;
        
        // 通知主聊天将卡片标记为已结束（必须在清空 currentSessionId 之前调用）
        if (window.ChatManager && ChatManager.endPhoneSessionCard) {
            ChatManager.endPhoneSessionCard(this.currentSessionId);
        }
        
        try {
            const record = await ChatDB.messages
                .where('contactId').equals(this.currentContactId)
                .filter(m => m.sessionId === this.currentSessionId)
                .first();
            
            if (record) {
                record.isActive = false;
                await ChatDB.messages.put(record);
                console.log('[PhoneSessionManager] 会话已结束:', this.currentSessionId);
            }
        } catch (e) {
            console.error('[PhoneSessionManager] 结束会话失败:', e);
        }
        
        this.currentSessionId = null;
        this.currentContactId = null;
        this.sessionMessages = [];
        this.isActive = false;
    },
    
    // 获取活跃会话的消息（供prompt注入使用）
    async getActiveSessionMessages(contactId) {
        const contactIdStr = String(contactId);
        
        // 先检查内存缓存
        if (this.isActive && this.currentContactId === contactIdStr) {
            return this.sessionMessages;
        }
        
        // 从数据库查询
        try {
            const session = await ChatDB.messages
                .where('contactId').equals(contactIdStr)
                .filter(m => m.messageType === 'phone-session' && m.isActive === true)
                .first();
            
            if (session && session.messages) {
                return session.messages;
            }
        } catch (e) {
            console.warn('[PhoneSessionManager] 查询活跃会话失败:', e);
        }
        
        return [];
    },
    
    // 检查是否有活跃会话
    async hasActiveSession(contactId) {
        const contactIdStr = String(contactId);
        
        if (this.isActive && this.currentContactId === contactIdStr) {
            return true;
        }
        
        try {
            const session = await ChatDB.messages
                .where('contactId').equals(contactIdStr)
                .filter(m => m.messageType === 'phone-session' && m.isActive === true)
                .first();
            return !!session;
        } catch (e) {
            return false;
        }
    },
    
    // 通知主聊天插入新卡片
    notifyMainChatInsertCard(contactId, sessionId) {
        if (window.ChatManager && ChatManager.currentContactId) {
            const mainContactId = String(ChatManager.currentContactId);
            if (mainContactId === contactId) {
                // 调用ChatManager的方法插入卡片
                if (ChatManager.insertPhoneSessionCard) {
                    ChatManager.insertPhoneSessionCard(sessionId, []);
                }
            }
        }
    },
    
    // 通知主聊天更新卡片
    notifyMainChatUpdateCard() {
        if (window.ChatManager && ChatManager.currentContactId) {
            const mainContactId = String(ChatManager.currentContactId);
            if (mainContactId === this.currentContactId) {
                // 调用ChatManager的方法更新卡片
                if (ChatManager.updatePhoneSessionCard) {
                    ChatManager.updatePhoneSessionCard(this.currentSessionId, this.sessionMessages);
                }
            }
        }
    },
    
    // 格式化会话消息为prompt注入文本
    formatForPrompt(messages) {
        if (!messages || messages.length === 0) return '';
        
        return messages.map(m => {
            const who = m.from === 'user' ? '{{user}}' : '你';
            return `- ${who}: ${m.content}`;
        }).join('\n');
    }
};

const FloatingPhoneManager = {
    isVisible: false,        // 悬浮按钮是否显示
    isExpanded: false,       // 面板是否展开
    mode: 'user',            // 'user'(粉色/我的手机) | 'partner'(蓝色/对方手机)
    isDragging: false,       // 是否正在拖拽
    btnPosition: null,       // 按钮位置 { x, y }
    hasNewMessage: false,    // 是否有新消息（显示红点）
    currentChatContactId: null,  // 当前打开的聊天联系人ID
    isGettingReply: false,   // AI是否正在回复中（防止并发）
    
    // ========== AI手机相关属性 ==========
    aiPhoneData: null,                // 当前AI手机数据缓存
    isGeneratingAIPhone: false,       // 是否正在生成AI手机内容
    currentAIContactId: null,         // 当前线下见面的AI角色ID
    currentAIPhoneVirtualContact: null, // 当前查看的虚拟联系人名
    
    // ========== 自动切换相关属性 ==========
    autoSwitchEnabled: true,          // 自动切换是否开启（默认开启）
    aiIsViewingUserPhone: false,      // AI正在看用户手机
    aiViewingContactId: null,         // AI正在查看时的联系人ID
    
    init() {
        this.bindEvents();
        this.bindDetailEvents();
        this.bindAIPhoneEvents();
        this.loadAutoSwitchSetting(); // 加载自动切换设置
        console.log('[FloatingPhoneManager] 初始化完成');
    },
    
    // ========== 事件绑定 ==========
    
    bindEvents() {
        const btn = document.getElementById('floating-phone-btn');
        const panel = document.getElementById('floating-phone-panel');
        const closeBtn = document.getElementById('floating-phone-close');
        
        if (!btn) {
            console.warn('[FloatingPhoneManager] 未找到悬浮手机按钮');
            return;
        }
        
        let longPressTimer = null;
        let startX = 0, startY = 0;
        let btnStartX = 0, btnStartY = 0;
        let hasMoved = false;
        
        // 点击展开/收起（PC端）
        btn.addEventListener('click', (e) => {
            if (this.isDragging) return;
            this.toggle();
            if (window.vibrate) vibrate();
        });
        
        // 触摸事件 - 长按拖拽
        btn.addEventListener('touchstart', (e) => {
            e.preventDefault();
            const touch = e.touches[0];
            startX = touch.clientX;
            startY = touch.clientY;
            btnStartX = btn.offsetLeft;
            btnStartY = btn.offsetTop;
            hasMoved = false;
            
            longPressTimer = setTimeout(() => {
                this.isDragging = true;
                btn.classList.add('dragging');
                if (window.vibrate) vibrate();
            }, 500);
        }, { passive: false });
        
        btn.addEventListener('touchmove', (e) => {
            if (!this.isDragging) {
                const touch = e.touches[0];
                const dx = Math.abs(touch.clientX - startX);
                const dy = Math.abs(touch.clientY - startY);
                if (dx > 10 || dy > 10) {
                    clearTimeout(longPressTimer);
                    hasMoved = true;
                }
                return;
            }
            
            e.preventDefault();
            const touch = e.touches[0];
            const dx = touch.clientX - startX;
            const dy = touch.clientY - startY;
            
            let newX = btnStartX + dx;
            let newY = btnStartY + dy;
            
            // 边界限制
            const maxX = window.innerWidth - btn.offsetWidth - 10;
            const maxY = window.innerHeight - btn.offsetHeight - 10;
            newX = Math.max(10, Math.min(newX, maxX));
            newY = Math.max(50, Math.min(newY, maxY));
            
            btn.style.left = newX + 'px';
            btn.style.top = newY + 'px';
            btn.style.right = 'auto';
            btn.style.bottom = 'auto';
        }, { passive: false });
        
        btn.addEventListener('touchend', () => {
            clearTimeout(longPressTimer);
            if (this.isDragging) {
                this.isDragging = false;
                btn.classList.remove('dragging');
                this.savePosition(btn.offsetLeft, btn.offsetTop);
            } else if (!hasMoved) {
                this.toggle();
                if (window.vibrate) vibrate();
            }
        });
        
        btn.addEventListener('touchcancel', () => {
            clearTimeout(longPressTimer);
            this.isDragging = false;
            btn.classList.remove('dragging');
        });
        
        // 鼠标事件 - 长按拖拽（PC兼容）
        btn.addEventListener('mousedown', (e) => {
            startX = e.clientX;
            startY = e.clientY;
            btnStartX = btn.offsetLeft;
            btnStartY = btn.offsetTop;
            
            longPressTimer = setTimeout(() => {
                this.isDragging = true;
                btn.classList.add('dragging');
            }, 500);
            
            const onMouseMove = (e) => {
                if (!this.isDragging) {
                    const dx = Math.abs(e.clientX - startX);
                    const dy = Math.abs(e.clientY - startY);
                    if (dx > 10 || dy > 10) {
                        clearTimeout(longPressTimer);
                    }
                    return;
                }
                
                const dx = e.clientX - startX;
                const dy = e.clientY - startY;
                
                let newX = btnStartX + dx;
                let newY = btnStartY + dy;
                
                const maxX = window.innerWidth - btn.offsetWidth - 10;
                const maxY = window.innerHeight - btn.offsetHeight - 10;
                newX = Math.max(10, Math.min(newX, maxX));
                newY = Math.max(50, Math.min(newY, maxY));
                
                btn.style.left = newX + 'px';
                btn.style.top = newY + 'px';
                btn.style.right = 'auto';
                btn.style.bottom = 'auto';
            };
            
            const onMouseUp = () => {
                clearTimeout(longPressTimer);
                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
                
                if (this.isDragging) {
                    this.isDragging = false;
                    btn.classList.remove('dragging');
                    this.savePosition(btn.offsetLeft, btn.offsetTop);
                }
            };
            
            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', onMouseUp);
        });
        
        // 关闭按钮
        if (closeBtn) {
            closeBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.collapse();
                if (window.vibrate) vibrate();
            });
        }
        
        // 点击面板外部关闭
        document.addEventListener('click', (e) => {
            if (this.isExpanded && panel && !panel.contains(e.target) && e.target !== btn && !btn.contains(e.target)) {
                this.collapse();
            }
        });
    },
    
    // ========== 显示/隐藏 ==========
    
    show() {
        // 【线下悬浮机禁用】群聊线下且该群开启了禁用开关 → 一切功能不启用（覆盖所有调用方+轻量/全量两版）
        if (window.ChatManager && typeof ChatManager._isFloatingPhoneDisabled === 'function' && ChatManager._isFloatingPhoneDisabled()) {
            this.hide();
            return;
        }
        const btn = document.getElementById('floating-phone-btn');
        if (!btn) return;
        
        // 重置到默认位置
        btn.style.right = '20px';
        btn.style.bottom = '200px';
        btn.style.left = 'auto';
        btn.style.top = 'auto';
        btn.style.display = 'flex';
        
        this.isVisible = true;
        this.mode = 'user'; // 默认是用户自己的手机
        this.updateModeUI();
        
        // 保存当前线下见面的AI角色ID
        if (window.ChatManager && ChatManager.currentContactId) {
            this.currentAIContactId = ChatManager.currentContactId;
        }
        
        console.log('[FloatingPhoneManager] 显示悬浮手机按钮');
    },
    
    hide() {
        const btn = document.getElementById('floating-phone-btn');
        const panel = document.getElementById('floating-phone-panel');
        
        if (btn) {
            btn.style.display = 'none';
        }
        if (panel) {
            panel.classList.remove('show');
            panel.classList.remove('partner-mode');
        }
        
        this.isVisible = false;
        this.isExpanded = false;
        
        // 清理当前聊天状态，防止串聊
        this.currentChatContactId = null;
        
        // 重置AI手机状态
        this.mode = 'user';
        this.aiPhoneData = null;
        this.currentAIPhoneVirtualContact = null;
        
        // 清除AI看用户手机的标记，防止泄漏到其他联系人
        this.aiIsViewingUserPhone = false;
        this.aiViewingContactId = null;
        
        console.log('[FloatingPhoneManager] 隐藏悬浮手机按钮');
    },
    
    // ========== 展开/收起 ==========
    
    toggle() {
        if (this.isExpanded) {
            this.collapse();
        } else {
            this.expand();
        }
    },
    
    expand() {
        const panel = document.getElementById('floating-phone-panel');
        if (!panel) return;
        
        panel.classList.add('show');
        this.isExpanded = true;
        
        // 同步模式UI（确保关闭后重新打开时状态正确）
        this.updateModeUI();
        
        // 群聊线下模式 → 直接打开群聊详情
        const isGroupOffline = window.ChatManager && 
            ChatManager.currentMeetingMode === 'offline' &&
            String(ChatManager.currentContactId).startsWith('group_');
        if (isGroupOffline) {
            const groupId = ChatManager.currentContactId;
            this.currentChatContactId = groupId;
            
            // 隐藏列表，显示详情（与 openChat 相同的 DOM 操作）
            const listEl = document.getElementById('mini-chat-list');
            const detailEl = document.getElementById('mini-chat-detail');
            const headerEl = document.querySelector('.mini-wechat-header');
            if (listEl) listEl.style.display = 'none';
            if (headerEl) headerEl.style.display = 'none';
            if (detailEl) detailEl.classList.add('show');
            
            // 隐藏返回按钮（群聊线下直开，不经过列表页）
            const backBtn = document.getElementById('mini-detail-back');
            if (backBtn) backBtn.style.display = 'none';
            
            // 设置群名标题
            const nameEl = document.getElementById('mini-detail-name');
            if (nameEl) {
                const grp = window.GroupChatManager?.groupChats?.find(g => g.id === groupId);
                nameEl.textContent = grp ? grp.name : '群聊';
            }
            
            // 渲染当前 PhoneSession 消息（仅线上群消息，非全部聊天记录）
            this.renderGroupOfflineSession(groupId);
            
            this.clearNewMessage();
            console.log('[FloatingPhoneManager] 群聊线下模式，展开群聊详情');
            return;
        }
        
        // 根据当前模式渲染对应的聊天列表
        if (this.mode === 'partner') {
            this.loadAndRenderAIPhone();
        } else {
            this.renderChatList();
        }
        
        // 清除红点
        this.clearNewMessage();
        
        console.log('[FloatingPhoneManager] 展开迷你手机, 模式:', this.mode);
    },
    
    collapse() {
        const panel = document.getElementById('floating-phone-panel');
        if (!panel) return;
        
        panel.classList.remove('show');
        this.isExpanded = false;
        
        // 关闭详情页
        this.closeChat();
        
        // 结束当前手机会话（如果有）
        // 群聊线下模式不结束：会话由 exitOfflineMode 统一结束
        const isGroupOfflineActive = window.ChatManager && 
            ChatManager.currentMeetingMode === 'offline' &&
            String(ChatManager.currentContactId).startsWith('group_');
        if (PhoneSessionManager.isActive && !isGroupOfflineActive) {
            PhoneSessionManager.endCurrentSession();
        }
        
        console.log('[FloatingPhoneManager] 收起迷你手机');
    },
    
    // ========== 模式切换 ==========
    
    switchMode(mode) {
        if (mode !== 'user' && mode !== 'partner') {
            console.warn('[FloatingPhoneManager] 无效的模式:', mode);
            return;
        }
        
        this.mode = mode;
        this.updateModeUI();
        
        // 重新渲染聊天列表
        if (this.isExpanded) {
            this.renderChatList();
        }
        
        console.log('[FloatingPhoneManager] 切换模式:', mode);
    },
    
    updateModeUI() {
        const btn = document.getElementById('floating-phone-btn');
        const panel = document.getElementById('floating-phone-panel');
        const titleEl = document.querySelector('.mini-title');
        const modeSwitch = document.getElementById('mini-mode-switch');
        
        if (this.mode === 'partner') {
            if (btn) btn.classList.add('partner-mode');
            if (panel) panel.classList.add('partner-mode');
            if (titleEl) {
                titleEl.textContent = 'TA的微信';
                titleEl.classList.add('partner-mode');
            }
            if (modeSwitch) modeSwitch.title = '切换回我的手机';
        } else {
            if (btn) btn.classList.remove('partner-mode');
            if (panel) panel.classList.remove('partner-mode');
            if (titleEl) {
                titleEl.textContent = '微信';
                titleEl.classList.remove('partner-mode');
            }
            if (modeSwitch) modeSwitch.title = '切换查看对方手机';
        }
        
        // 更新手动切换按钮可见性
        this.updateModeSwitchVisibility();
    },
    
    // ========== 红点提醒 ==========
    
    setNewMessage(hasNew) {
        const btn = document.getElementById('floating-phone-btn');
        if (!btn) return;
        
        this.hasNewMessage = hasNew;
        if (hasNew) {
            btn.classList.add('has-message');
        } else {
            btn.classList.remove('has-message');
        }
    },
    
    clearNewMessage() {
        this.setNewMessage(false);
    },
    
    // ========== 聊天列表渲染 ==========
    
    async renderChatList() {
        const listContainer = document.getElementById('mini-chat-list');
        const loadingEl = document.getElementById('mini-phone-loading');
        
        if (!listContainer) return;
        
        // 显示加载中
        if (loadingEl) {
            loadingEl.classList.add('show');
        }
        listContainer.innerHTML = '';
        
        try {
            // 获取联系人列表
            const contacts = await this.getContactList();
            
            // 隐藏加载中
            if (loadingEl) {
                loadingEl.classList.remove('show');
            }
            
            if (contacts.length === 0) {
                listContainer.innerHTML = '<div class="mini-chat-empty">暂无聊天</div>';
                return;
            }
            
            // 渲染列表
            contacts.forEach(contact => {
                const item = document.createElement('div');
                item.className = 'mini-chat-item';
                item.dataset.contactId = contact.id;
                
                item.innerHTML = `
                    <img class="mini-chat-avatar" src="${contact.avatar || ''}" onerror="this.style.background='#ddd'" />
                    <div class="mini-chat-info">
                        <div class="mini-chat-name">${this.escapeHtml(contact.name)}</div>
                        <div class="mini-chat-preview">${this.escapeHtml(contact.lastMessage || '')}</div>
                    </div>
                `;
                
                item.addEventListener('click', () => {
                    this.openChat(contact.id);
                    if (window.vibrate) vibrate();
                });
                
                listContainer.appendChild(item);
            });
            
        } catch (err) {
            console.error('[FloatingPhoneManager] 渲染聊天列表失败:', err);
            if (loadingEl) {
                loadingEl.classList.remove('show');
            }
            listContainer.innerHTML = '<div class="mini-chat-empty">加载失败</div>';
        }
    },
    
    async getContactList() {
        // 从数据库获取联系人列表
        try {
            // 确保数据库可用
            if (!window.AppDB) {
                console.error('[FloatingPhoneManager] AppDB 未定义');
                return [];
            }
            if (!window.ChatDB) {
                console.error('[FloatingPhoneManager] ChatDB 未定义');
                return [];
            }
            
            const contacts = await AppDB.contacts.toArray();
            console.log('[FloatingPhoneManager] 获取到联系人:', contacts.length, '个');
            
            // 获取每个联系人的最后一条消息（从 ChatDB 获取）
            const result = [];
            for (const contact of contacts) {
                // 同时用字符串和数字查询
                const contactIdStr = String(contact.id);
                const contactIdNum = Number(contact.id);
                
                const [lastMsgStr, lastMsgNum] = await Promise.all([
                    ChatDB.messages.where('contactId').equals(contactIdStr).reverse().first(),
                    ChatDB.messages.where('contactId').equals(contactIdNum).reverse().first()
                ]);
                
                // 取最新的那条
                let lastMsg = null;
                if (lastMsgStr && lastMsgNum) {
                    lastMsg = (lastMsgStr.fullTimestamp || 0) > (lastMsgNum.fullTimestamp || 0) ? lastMsgStr : lastMsgNum;
                } else {
                    lastMsg = lastMsgStr || lastMsgNum;
                }
                
                result.push({
                    id: contact.id,
                    name: contact.nickname || contact.name || '未知',
                    avatar: contact.avatar || '',
                    lastMessage: lastMsg ? this.getMessagePreview(lastMsg) : '',
                    lastTime: lastMsg ? (lastMsg.fullTimestamp || lastMsg.timestamp || 0) : 0
                });
            }
            
            // 按最后消息时间排序
            result.sort((a, b) => b.lastTime - a.lastTime);
            
            console.log('[FloatingPhoneManager] 处理后联系人列表:', result);
            return result;
        } catch (err) {
            console.error('[FloatingPhoneManager] 获取联系人列表失败:', err);
            return [];
        }
    },
    
    getMessagePreview(msg) {
        if (!msg) return '';
        
        if (msg.type === 'text') {
            return msg.content || '';
        } else if (msg.type === 'image') {
            return '[图片]';
        } else if (msg.type === 'voice') {
            return '[语音]';
        } else if (msg.type === 'video') {
            return '[视频]';
        } else if (msg.type === 'location') {
            return '[位置]';
        } else if (msg.type === 'redpacket') {
            return '[红包]';
        } else if (msg.type === 'transfer') {
            return '[转账]';
        } else if (msg.messageType === 'narrator') {
            return msg.content || '';
        }
        
        return msg.content || '';
    },
    
    openChat(contactId) {
        this.currentChatContactId = contactId;
        
        // 隐藏列表，显示详情
        const listEl = document.getElementById('mini-chat-list');
        const detailEl = document.getElementById('mini-chat-detail');
        const headerEl = document.querySelector('.mini-wechat-header');
        
        if (listEl) listEl.style.display = 'none';
        if (headerEl) headerEl.style.display = 'none';
        if (detailEl) detailEl.classList.add('show');
        
        // 更新标题和渲染消息
        this.updateDetailTitle(contactId);
        this.renderChatMessages(contactId);
        
        console.log('[FloatingPhoneManager] 打开聊天:', contactId);
    },
    
    closeChat() {
        this.currentChatContactId = null;
        
        const listEl = document.getElementById('mini-chat-list');
        const detailEl = document.getElementById('mini-chat-detail');
        const headerEl = document.querySelector('.mini-wechat-header');
        
        if (detailEl) detailEl.classList.remove('show');
        if (listEl) listEl.style.display = 'block';
        if (headerEl) headerEl.style.display = 'flex';
    },
    
    async updateDetailTitle(contactId) {
        const contact = await AppDB.contacts.get(contactId);
        const nameEl = document.getElementById('mini-detail-name');
        if (nameEl && contact) {
            nameEl.textContent = contact.nickname || contact.name || '联系人';
        }
    },
    
    // 获取群成员 昵称→头像 映射表
    async getGroupMemberAvatarMap(groupId) {
        const map = {};
        const grp = window.GroupChatManager?.groupChats?.find(g => g.id === groupId);
        if (!grp) return map;
        for (const m of grp.members) {
            try {
                const contact = await AppDB.contacts.get(m.id);
                const nick = contact?.nickname || contact?.name || m.name;
                map[nick] = contact?.avatar || m.avatar || '';
            } catch (e) {
                map[m.name] = m.avatar || '';
            }
        }
        return map;
    },

    // 渲染群聊线下手机会话（仅当前 PhoneSession 消息，非全量 ChatDB）
    async renderGroupOfflineSession(groupId) {
        const container = document.getElementById('mini-detail-messages');
        if (!container) return;

        container.innerHTML = '';

        // 从 DB 恢复会话到内存（刷新后 sessionMessages 为空，必须先恢复）
        await PhoneSessionManager.getOrCreateSession(String(groupId));

        const messages = PhoneSessionManager.sessionMessages || [];
        if (messages.length === 0) {
            container.innerHTML = '<div class="mini-chat-empty">暂无群消息</div>';
            return;
        }

        // 预加载头像（支持面具头像）
        const avatarMap = await this.getGroupMemberAvatarMap(groupId);
        const myAvatar = (await window.getEffectiveUserAvatar({ contactId: groupId })) || '';

        for (const msg of messages) {
            const isUser = msg.from === 'user';
            const div = document.createElement('div');

            if (isUser) {
                div.className = 'mini-chat-message user';
                div.innerHTML = `
                    <img class="mini-msg-avatar" src="${myAvatar}" onerror="this.style.background='#ddd'">
                    <div class="mini-msg-content">${this.escapeHtml(msg.content)}</div>
                `;
            } else {
                // AI 消息格式: [显示名]: 内容
                let senderName = '';
                let displayContent = msg.content;
                let avatar = '';
                const match = msg.content.match(/^\[(.+?)\]:\s*/);
                if (match) {
                    senderName = match[1];
                    displayContent = msg.content.slice(match[0].length);
                    avatar = avatarMap[senderName] || '';
                }

                div.className = 'mini-chat-message ai';
                div.innerHTML = `
                    <img class="mini-msg-avatar" src="${avatar}" onerror="this.style.background='#ddd'">
                    <div>
                        ${senderName ? `<div class="mini-msg-sender">${this.escapeHtml(senderName)}</div>` : ''}
                        <div class="mini-msg-content">${this.escapeHtml(displayContent)}</div>
                    </div>
                `;
            }

            container.appendChild(div);
        }

        container.scrollTop = container.scrollHeight;
    },

    async renderChatMessages(contactId) {
        const container = document.getElementById('mini-detail-messages');
        if (!container) {
            console.error('[FloatingPhoneManager] 未找到消息容器');
            return;
        }
        
        container.innerHTML = '<div class="mini-chat-empty">加载中...</div>';
        
        try {
            // 消息存储在 ChatDB 而不是 AppDB！
            if (!window.ChatDB) {
                console.error('[FloatingPhoneManager] ChatDB 未定义');
                container.innerHTML = '<div class="mini-chat-empty">数据库未就绪</div>';
                return;
            }
            
            console.log('[FloatingPhoneManager] 查询联系人消息, contactId:', contactId, '类型:', typeof contactId);
            
            // 尝试同时用字符串和数字查询（兼容不同存储格式）
            const contactIdStr = String(contactId);
            const contactIdNum = Number(contactId);
            
            let messages = [];
            try {
                // 字符串查询（始终执行）
                const msgsStr = await ChatDB.messages.where('contactId').equals(contactIdStr).sortBy('fullTimestamp');
                
                // 数字查询（仅当 contactId 是有效数字时，跳过 group_xxx 等非数字 ID）
                let msgsNum = [];
                if (!isNaN(contactIdNum) && isFinite(contactIdNum)) {
                    msgsNum = await ChatDB.messages.where('contactId').equals(contactIdNum).sortBy('fullTimestamp');
                }
                
                // 合并结果并去重
                const allMsgs = [...msgsStr, ...msgsNum];
                const seen = new Set();
                messages = allMsgs.filter(m => {
                    if (seen.has(m.id)) return false;
                    seen.add(m.id);
                    return true;
                });
                
                // 按时间排序，取最近50条
                messages.sort((a, b) => (a.fullTimestamp || 0) - (b.fullTimestamp || 0));
                messages = messages.slice(-50);
                
            } catch (e) {
                console.warn('[FloatingPhoneManager] 索引查询失败:', e);
            }
            
            console.log('[FloatingPhoneManager] 获取到消息:', messages.length, '条');
            
            container.innerHTML = '';
            
            if (messages.length === 0) {
                container.innerHTML = '<div class="mini-chat-empty">暂无消息</div>';
                return;
            }
            
            // 获取联系人头像（联系人在 AppDB）
            const contact = await AppDB.contacts.get(contactId);
            const contactAvatar = contact?.avatar || '';

            // 获取用户头像（支持面具头像）
            let _persona = null;
            if (contactId && !String(contactId).startsWith('group_')) {
                const cidNum = parseInt(contactId);
                const cidStr = String(contactId);
                let _c = (!isNaN(cidNum)) ? await AppDB.contacts.get(cidNum) : null;
                if (!_c) _c = await AppDB.contacts.get(cidStr);
                if (_c && window.MeetManager) {
                    _persona = MeetManager.customPersonas.find(p =>
                        p.contactId === _c.id || p.wechatId === _c.wechatId
                    ) || null;
                }
            }
            const myAvatar = (await window.getEffectiveUserAvatar({
                persona: _persona,
                contactId: contactId
            })) || '';
            
            // 渲染每条消息
            for (const msg of messages) {
                // 跳过旁白和线上聊天卡片
                if (msg.messageType === 'narrator' || msg.type === 'narrator' || msg.messageType === 'online-chat-card') {
                    continue;
                }
                
                const div = document.createElement('div');
                // type 字段是 'sent'(用户发送) 或 'received'(对方发送)
                const isUser = msg.type === 'sent';
                div.className = `mini-chat-message ${isUser ? 'user' : 'ai'}`;
                
                const avatar = isUser ? myAvatar : contactAvatar;
                const content = this.getDisplayContent(msg);
                
                if (msg.messageType === 'image' && msg.content) {
                    div.innerHTML = `
                        <img class="mini-msg-avatar" src="${avatar}" onerror="this.style.background='#ddd'">
                        <div class="mini-msg-content"><img src="${msg.content}" style="max-width:120px;"></div>
                    `;
                } else {
                    div.innerHTML = `
                        <img class="mini-msg-avatar" src="${avatar}" onerror="this.style.background='#ddd'">
                        <div class="mini-msg-content">${this.escapeHtml(content)}</div>
                    `;
                }
                
                container.appendChild(div);
            }
            
            console.log('[FloatingPhoneManager] 渲染完成，容器内元素:', container.children.length);
            
            // 滚动到底部
            container.scrollTop = container.scrollHeight;
        } catch (err) {
            console.error('[FloatingPhoneManager] 渲染聊天消息失败:', err);
            container.innerHTML = '<div class="mini-chat-empty">加载失败</div>';
        }
    },
    
    getDisplayContent(msg) {
        if (!msg) return '';
        
        if (msg.type === 'text') {
            return msg.content || '';
        } else if (msg.type === 'image') {
            return '[图片]';
        } else if (msg.type === 'voice') {
            return '[语音]';
        } else if (msg.type === 'video') {
            return '[视频]';
        }
        return msg.content || '';
    },
    
    bindDetailEvents() {
        // 返回按钮
        const backBtn = document.getElementById('mini-detail-back');
        if (backBtn) {
            backBtn.addEventListener('click', () => {
                this.closeChat();
                if (window.vibrate) vibrate();
            });
        }
        
        // AI 回复按钮
        const aiReplyBtn = document.getElementById('mini-ai-reply-btn');
        if (aiReplyBtn) {
            aiReplyBtn.addEventListener('click', () => {
                this.triggerAIReply();
                if (window.vibrate) vibrate();
            });
        }
        
        // 发送按钮
        const sendBtn = document.getElementById('mini-chat-send');
        const input = document.getElementById('mini-chat-input');
        
        if (sendBtn) {
            sendBtn.addEventListener('click', () => {
                this.sendOnlineMessage();
                if (window.vibrate) vibrate();
            });
        }
        
        if (input) {
            input.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    this.sendOnlineMessage();
                    if (window.vibrate) vibrate();
                }
            });
        }
    },
    
    // ========== 发送消息 ==========
    
    async sendOnlineMessage() {
        const input = document.getElementById('mini-chat-input');
        const content = input?.value?.trim();
        if (!content) return;
        
        // 快照联系人ID，防止异步过程中切换聊天导致串聊
        const targetContactId = this.currentChatContactId;
        if (!targetContactId) return;
        
        input.value = '';
        
        // 群聊线下模式 → 群聊线上消息
        const isGroupOffline = window.ChatManager && 
            ChatManager.currentMeetingMode === 'offline' &&
            String(ChatManager.currentContactId).startsWith('group_') &&
            String(targetContactId) === String(ChatManager.currentContactId);
        if (isGroupOffline) {
            await this.sendPhoneSessionMessage(content, targetContactId);
            return;
        }
        
        // 判断是否给当前联系人发消息（线下手机互动场景）
        const isCurrentContact = window.ChatManager && ChatManager.currentContactId && 
            String(ChatManager.currentContactId) === String(targetContactId);
        
        if (isCurrentContact) {
            // 线下场景：和当前联系人用手机聊天
            await this.sendPhoneSessionMessage(content, targetContactId);
        } else {
            // 线上场景：和其他联系人聊天（保持现有逻辑）
            await this.sendNormalOnlineMessage(content, targetContactId);
        }
    },
    
    // 发送线下手机会话消息（给当前联系人）
    async sendPhoneSessionMessage(content, targetContactId) {
        try {
            // 如果当前会话已有AI回复，说明上一轮已完成 → 结束旧卡片，开始新一轮
            if (PhoneSessionManager.isActive &&
                PhoneSessionManager.sessionMessages.some(m => m.from === 'ai')) {
                await PhoneSessionManager.endCurrentSession();
            }

            // 添加到手机会话（若上面刚结束，这里会自动创建新会话+新卡片）
            await PhoneSessionManager.addUserMessage(targetContactId, content);
            
            // 构造消息对象用于悬浮机显示
            const now = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
            const displayMsg = {
                contactId: String(targetContactId),
                type: 'sent',
                messageType: 'text',
                content: content,
                fullTimestamp: now.getTime()
            };
            
            // 在迷你手机追加显示
            await this.appendMessageToMiniChat(displayMsg, true);
            
            console.log('[FloatingPhoneManager] 手机会话消息已发送:', content);
            
        } catch (err) {
            console.error('[FloatingPhoneManager] 发送手机会话消息失败:', err);
        }
    },
    
    // 发送普通线上消息（给其他联系人）
    async sendNormalOnlineMessage(content, targetContactId) {
        try {
            // 构造消息对象（contactId 统一使用字符串，和主聊天保持一致）
            const now = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
            const msg = {
                contactId: String(targetContactId),
                type: 'sent',
                messageType: 'text',
                content: content,
                fullTimestamp: now.getTime(),
                timestamp: ''
            };
            
            // 保存到 ChatDB
            await ChatDB.messages.add(msg);
            console.log('[FloatingPhoneManager] 消息已保存:', msg);
            
            // 在迷你手机追加显示
            await this.appendMessageToMiniChat(msg, true);
            
            // 实时同步到主聊天（如果打开的是同一个联系人）
            await this.syncMessageToMainChat(msg, targetContactId);
            
        } catch (err) {
            console.error('[FloatingPhoneManager] 发送消息失败:', err);
        }
    },
    
    // ========== AI 回复 ==========
    
    async triggerAIReply() {
        // 快照联系人ID
        const targetContactId = this.currentChatContactId;
        if (!targetContactId) return;
        
        // 防止并发
        if (this.isGettingReply) {
            console.log('[FloatingPhoneManager] AI正在回复中，跳过');
            return;
        }
        
        // 判断是否给当前联系人发消息（线下手机互动场景）
        const isCurrentContact = window.ChatManager && ChatManager.currentContactId && 
            String(ChatManager.currentContactId) === String(targetContactId);
        
        if (isCurrentContact) {
            // 线下场景：使用主聊天的AI回复（带旁白）
            await this.triggerMainChatAIReply(targetContactId);
        } else {
            // 线上场景：使用悬浮机自己的AI回复（保持现有逻辑）
            await this.triggerNormalAIReply(targetContactId);
        }
    },
    
    // 线下场景：触发主聊天AI回复
    async triggerMainChatAIReply(targetContactId) {
        console.log('[FloatingPhoneManager] 线下场景，使用主聊天AI回复');
        
        // 收起悬浮机面板（可选，让用户看到主聊天的回复）
        // this.hidePanel();
        
        // 调用主聊天的AI回复（方法名是 getAiReply）
        if (window.ChatManager && ChatManager.getAiReply) {
            try {
                await ChatManager.getAiReply();
            } catch (err) {
                console.error('[FloatingPhoneManager] 调用主聊天AI回复失败:', err);
            }
        } else {
            console.warn('[FloatingPhoneManager] ChatManager.getAiReply 不可用');
        }
    },
    
    // 线上场景：普通AI回复
    async triggerNormalAIReply(targetContactId) {
        this.isGettingReply = true;
        
        try {
            // 显示加载状态
            await this.showMiniLoading();
            
            // 获取联系人信息
            const contact = await AppDB.contacts.get(targetContactId);
            if (!contact) {
                throw new Error('联系人不存在');
            }
            
            // 获取关联的人设
            const persona = await this.findPersonaForContact(contact);
            
            // 获取历史消息构建上下文
            const history = await this.buildConversationHistory(targetContactId);
            
            // 构建 System Prompt
            const systemPrompt = await this.buildSystemPrompt(persona, targetContactId);
            
            // 获取 AI 配置
            const aiConfig = await this.getAIConfig();
            if (!aiConfig.apiUrl || !aiConfig.apiKey) {
                throw new Error('请先在设置中配置API信息');
            }
            
            // 调用 AI API
            const response = await this.callAI(aiConfig, systemPrompt, history);
            
            // 串聊检查
            if (this.currentChatContactId !== targetContactId) {
                console.warn('[FloatingPhoneManager] 聊天已切换，丢弃回复');
                return;
            }
            
            // 解析响应
            const replyData = this.parseAIResponse(response);
            if (!replyData || !replyData.reply) {
                throw new Error('AI响应解析失败');
            }
            
            // 保存并显示 AI 回复
            const replies = replyData.reply.split('|||');
            for (const replyText of replies) {
                const trimmedReply = replyText.trim();
                if (!trimmedReply) continue;
                
                const now = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
                const aiMsg = {
                    contactId: String(targetContactId),
                    type: 'received',
                    messageType: 'text',
                    content: trimmedReply,
                    fullTimestamp: now.getTime(),
                    timestamp: ''
                };
                
                // 保存心声数据（如果有）
                if (replyData.mind_card) {
                    aiMsg.mindCard = JSON.stringify(replyData.mind_card);
                }
                
                await ChatDB.messages.add(aiMsg);
                
                // 再次检查串聊
                if (this.currentChatContactId !== targetContactId) {
                    console.warn('[FloatingPhoneManager] 聊天已切换，停止显示');
                    return;
                }
                
                await this.appendMessageToMiniChat(aiMsg, false);
                
                // 实时同步这条 AI 回复到主聊天
                await this.syncMessageToMainChat(aiMsg, targetContactId);
            }
            
            console.log('[FloatingPhoneManager] AI回复完成');
            
        } catch (err) {
            console.error('[FloatingPhoneManager] AI回复失败:', err);
            // 可以在这里显示错误提示
        } finally {
            this.isGettingReply = false;
            this.hideMiniLoading();
        }
    },
    
    // ========== 辅助方法 ==========
    
    async appendMessageToMiniChat(msg, isUser) {
        const container = document.getElementById('mini-detail-messages');
        if (!container) return;
        
        // 获取头像
        let avatar = '';
        let senderName = '';
        let displayContent = msg.content;
        
        if (isUser) {
            // 支持面具头像
            const _ctxContactId = this.currentChatContactId || msg.contactId;
            let _persona = null;
            if (_ctxContactId && !String(_ctxContactId).startsWith('group_')) {
                const cidNum = parseInt(_ctxContactId);
                const cidStr = String(_ctxContactId);
                let _c = (!isNaN(cidNum)) ? await AppDB.contacts.get(cidNum) : null;
                if (!_c) _c = await AppDB.contacts.get(cidStr);
                if (_c && window.MeetManager) {
                    _persona = MeetManager.customPersonas.find(p =>
                        p.contactId === _c.id || p.wechatId === _c.wechatId
                    ) || null;
                }
            }
            avatar = (await window.getEffectiveUserAvatar({
                persona: _persona,
                contactId: _ctxContactId
            })) || '';
        } else {
            const contactId = this.currentChatContactId || msg.contactId;
            
            if (String(contactId).startsWith('group_')) {
                // 群聊线下模式：解析 [显示名]: 内容，从群成员查找头像
                const match = msg.content.match(/^\[(.+?)\]:\s*/);
                if (match) {
                    senderName = match[1];
                    displayContent = msg.content.slice(match[0].length);
                    const grp = window.GroupChatManager?.groupChats?.find(g => g.id === contactId);
                    if (grp) {
                        for (const m of grp.members) {
                            try {
                                const c = await AppDB.contacts.get(m.id);
                                const nick = c?.nickname || c?.name || m.name;
                                if (nick === senderName) {
                                    avatar = c?.avatar || m.avatar || '';
                                    break;
                                }
                            } catch (e) { /* ignore */ }
                        }
                    }
                }
            } else {
                // 单聊：使用 currentChatContactId（数字类型）获取联系人头像
                const contact = await AppDB.contacts.get(contactId);
                avatar = contact?.avatar || '';
            }
        }
        
        const div = document.createElement('div');
        div.className = `mini-chat-message ${isUser ? 'user' : 'ai'}`;
        
        if (senderName) {
            // 群聊消息：显示发送者昵称 + 内容
            div.innerHTML = `
                <img class="mini-msg-avatar" src="${avatar}" onerror="this.style.background='#ddd'">
                <div>
                    <div class="mini-msg-sender">${this.escapeHtml(senderName)}</div>
                    <div class="mini-msg-content">${this.escapeHtml(displayContent)}</div>
                </div>
            `;
        } else {
            div.innerHTML = `
                <img class="mini-msg-avatar" src="${avatar}" onerror="this.style.background='#ddd'">
                <div class="mini-msg-content">${this.escapeHtml(displayContent)}</div>
            `;
        }
        
        container.appendChild(div);
        container.scrollTop = container.scrollHeight;
    },
    
    async findPersonaForContact(contact) {
        // 尝试从 MeetManager 获取关联的人设
        if (window.MeetManager && MeetManager.customPersonas) {
            const persona = MeetManager.customPersonas.find(p => 
                p.contactId === contact.id || p.wechatId === contact.wechatId
            );
            if (persona) return persona;
        }
        
        // 没有找到，返回基础信息
        return {
            name: contact.nickname || contact.name || '联系人',
            wechatName: contact.nickname || contact.name,
            bio: '',
            mode: 'simple'
        };
    },
    
    async buildConversationHistory(contactId) {
        // 获取最近的消息作为上下文
        const contactIdStr = String(contactId);
        const contactIdNum = Number(contactId);
        
        const [msgsStr, msgsNum] = await Promise.all([
            ChatDB.messages.where('contactId').equals(contactIdStr).sortBy('fullTimestamp'),
            ChatDB.messages.where('contactId').equals(contactIdNum).sortBy('fullTimestamp')
        ]);
        
        // 合并去重
        const allMsgs = [...msgsStr, ...msgsNum];
        const seen = new Set();
        let messages = allMsgs.filter(m => {
            if (seen.has(m.id)) return false;
            seen.add(m.id);
            return true;
        });
        
        // 排序并取最近50条
        messages.sort((a, b) => (a.fullTimestamp || 0) - (b.fullTimestamp || 0));
        messages = messages.slice(-50);
        
        // 转换为 API 格式
        const history = [];
        for (const msg of messages) {
            // 跳过旁白
            if (msg.messageType === 'narrator' || msg.type === 'narrator') continue;
            
            const role = msg.type === 'sent' ? 'user' : 'assistant';
            history.push({
                role: role,
                content: msg.content || ''
            });
        }
        
        return history;
    },
    
    async buildSystemPrompt(persona, contactId) {
        // 构建人设信息
        let aiPersonaInfo = '';
        if (persona.mode === 'detailed') {
            aiPersonaInfo = `
【你的信息】
真实姓名：${persona.name}
微信昵称：${persona.wechatName || persona.name}
性别：${persona.gender || '未知'}
年龄：${persona.age || '未知'}
性格：${persona.personality || '未知'}
身份：${persona.identity || '未知'}
沟通风格：${persona.communication_style || '未知'}`;
        } else {
            aiPersonaInfo = `
【你的信息】
姓名：${persona.name}
微信昵称：${persona.wechatName || persona.name}
人设描述：${persona.bio || ''}`;
        }
        
        // 获取用户人设
        const myPersonaRecord = await AppDB.appSettings.get('my_persona');
        const myPersona = myPersonaRecord?.value || {};
        
        let userPersonaInfo = '';
        if (myPersona.mode === 'detailed') {
            userPersonaInfo = `
【对方(用户)信息】
真实姓名：${myPersona.name || '未知'}
微信昵称：${myPersona.wechatNickname || myPersona.nickname || '用户'}
性别：${myPersona.gender || '未知'}
性格：${myPersona.personality || '未知'}`;
        } else {
            userPersonaInfo = `
【对方(用户)信息】
姓名：${myPersona.name || '未知'}
微信昵称：${myPersona.wechatNickname || myPersona.nickname || '用户'}
描述：${myPersona.bio || ''}`;
        }
        
        // 获取世界书内容（force 书走顶置注入；其余走中段【背景知识】块）
        let worldbookContent = '';
        let worldbookForceContent = '';
        if (window.WorldbookManager && window.MeetManager) {
            const personaIndex = MeetManager.customPersonas.findIndex(p =>
                p.contactId === contactId || p.wechatId === persona.wechatId
            );
            if (personaIndex !== -1) {
                worldbookContent = await WorldbookManager.getPersonaWorldbooksContent(personaIndex, [], { includeForce: false }) || '';
                worldbookForceContent = await WorldbookManager.getPersonaWorldbookForceContent(personaIndex, []) || '';
            }
        }
        
        // 获取长期记忆（复用已有方法）
        const memoryContent = await this.getMemoriesForAIPhone(contactId);
        
        // 时间信息
        let timeInfo = '';
        if (window.VirtualCalendar) {
            const vDate = VirtualCalendar.getCurrentDate();
            const dateStr = vDate.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
            const timeStr = vDate.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
            timeInfo = `当前时间：${dateStr} ${timeStr}`;
        }
        
        return `【输出格式】JSON，reply字段用|||分隔多条消息

你正在微信聊天。
${aiPersonaInfo}
${userPersonaInfo}${worldbookForceContent ? `

══════════ 【⚠️核心世界观 · 必须严格遵守】 ══════════
（以下设定优先级高于"背景知识"，必须严格遵守。但不得违背上方人设中的角色个性 — 规则是补强，不是替代。）
${worldbookForceContent}
═══════════════════════════════════════════════` : ''}
${worldbookContent ? '\n【背景知识】\n' + worldbookContent : ''}
${memoryContent ? '\n【你与对方的记忆】\n' + memoryContent : ''}
${timeInfo ? '\n【时间】' + timeInfo : ''}

【核心要求】
- 你是真实的人类，不是AI助手
- 用口语化表达，可使用网络流行语和emoji
- 根据人设性格自然回复
- 禁止说"我理解"、"作为AI"等服务型语言

【输出JSON格式】
{
    "reply": "消息内容（多条用|||分隔）",
    "mind_card": {
        "thought": "内心想法"
    }
}

不要输出\`\`\`json标记，直接输出JSON对象。`;
    },
    
    async getAIConfig() {
        // 复用 SettingsManager 的配置获取
        if (window.SettingsManager && SettingsManager.getAiConfig) {
            return await SettingsManager.getAiConfig();
        }
        
        // 备用：直接从 AppDB 读取（注意 key 是 ai-api-url 不是 ai-base-url）
        const apiUrl = await AppDB.appSettings.get('ai-api-url');
        const apiKey = await AppDB.appSettings.get('ai-api-key');
        const modelName = await AppDB.appSettings.get('ai-model-name');
        const temperature = await AppDB.appSettings.get('ai-temperature');
        
        return {
            apiUrl: apiUrl?.value || '',
            apiKey: apiKey?.value || '',
            modelName: modelName?.value || 'gpt-3.5-turbo',
            temperature: parseInt(temperature?.value || '7') / 10
        };
    },
    
    async callAI(aiConfig, systemPrompt, history) {
        const requestBody = {
            model: aiConfig.modelName,
            messages: [
                { role: 'system', content: systemPrompt },
                ...history
            ],
            temperature: aiConfig.temperature || 0.8,
            max_tokens: 4096
        };
        
        const response = await window.callApiViaBridge(aiConfig.apiUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${aiConfig.apiKey}`
            },
            body: JSON.stringify(requestBody)
        });
        
        if (!response.ok) {
            throw new Error(`API请求失败: ${response.status}`);
        }
        
        return await response.json();
    },
    
    parseAIResponse(data) {
        let rawReply = '';
        if (data && data.choices && data.choices[0]) {
            if (data.choices[0].message && data.choices[0].message.content) {
                rawReply = data.choices[0].message.content;
            } else if (data.choices[0].text) {
                rawReply = data.choices[0].text;
            }
        }
        
        if (!rawReply) return null;
        
        // 尝试解析 JSON
        try {
            // 清理可能的 markdown 标记
            let cleanReply = rawReply.trim();
            if (cleanReply.startsWith('```json')) {
                cleanReply = cleanReply.slice(7);
            }
            if (cleanReply.startsWith('```')) {
                cleanReply = cleanReply.slice(3);
            }
            if (cleanReply.endsWith('```')) {
                cleanReply = cleanReply.slice(0, -3);
            }
            cleanReply = cleanReply.trim();
            
            const parsed = JSON.parse(cleanReply);
            return parsed;
        } catch (e) {
            // 解析失败，直接返回原文作为回复
            console.warn('[FloatingPhoneManager] JSON解析失败，使用原文:', e);
            return { reply: rawReply };
        }
    },
    
    // 同步单条消息到主聊天
    async syncMessageToMainChat(msg, targetContactId) {
        // 如果主聊天打开的是同一个联系人，直接追加消息
        if (window.ChatManager && ChatManager.currentContactId) {
            const mainContactId = String(ChatManager.currentContactId);
            const miniContactId = String(targetContactId);
            
            if (mainContactId === miniContactId) {
                console.log('[FloatingPhoneManager] 实时同步消息到主聊天');
                
                const chatMessages = document.getElementById('chat-messages');
                if (!chatMessages) return;
                
                // 使用 ChatDBHelper 创建消息元素
                if (window.ChatDBHelper && ChatDBHelper.createMessageElement) {
                    try {
                        const msgEl = await ChatDBHelper.createMessageElement(msg);
                        msgEl.classList.add('new-message');  // 添加入场动画
                        chatMessages.appendChild(msgEl);
                        chatMessages.scrollTop = chatMessages.scrollHeight;
                        
                        // 动画完成后移除类
                        setTimeout(() => msgEl.classList.remove('new-message'), 300);
                    } catch (e) {
                        console.error('[FloatingPhoneManager] 创建消息元素失败:', e);
                        // 降级：刷新整个聊天
                        this.syncToMainChatIfNeeded(targetContactId);
                    }
                } else {
                    // 没有 ChatDBHelper，降级刷新
                    this.syncToMainChatIfNeeded(targetContactId);
                }
            }
        }
    },

    syncToMainChatIfNeeded(targetContactId) {
        // 如果主聊天打开的是同一个联系人，刷新显示
        // 注意：ChatManager.currentContactId 可能是字符串，需要转换比较
        if (window.ChatManager && ChatManager.currentContactId) {
            const mainContactId = String(ChatManager.currentContactId);
            const miniContactId = String(targetContactId);
            
            if (mainContactId === miniContactId) {
                console.log('[FloatingPhoneManager] 同步到主聊天');
                // 使用 loadChatHistory 直接刷新消息列表，避免重新打开聊天导致的闪烁
                if (ChatManager.loadChatHistory) {
                    ChatManager.loadChatHistory();
                } else if (ChatManager.openChat) {
                    // 降级方案：重新打开聊天
                    ChatManager.openChat(ChatManager.currentContactId);
                }
            }
        }
    },
    
    async showMiniLoading() {
        const container = document.getElementById('mini-detail-messages');
        if (!container) return;
        
        // 获取当前联系人头像
        let avatar = '';
        if (this.currentChatContactId) {
            const contact = await AppDB.contacts.get(this.currentChatContactId);
            avatar = contact?.avatar || '';
        }
        
        // 添加加载提示 - 使用和主聊天一样的三点跳动动画
        const loadingDiv = document.createElement('div');
        loadingDiv.id = 'mini-loading-indicator';
        loadingDiv.className = 'mini-chat-message ai';
        loadingDiv.innerHTML = `
            <img class="mini-msg-avatar" src="${avatar}" onerror="this.style.background='#ddd'">
            <div class="mini-msg-content mini-loading-content">
                <div class="chat-message-loading">
                    <span class="chat-loading-dot"></span>
                    <span class="chat-loading-dot"></span>
                    <span class="chat-loading-dot"></span>
                </div>
            </div>
        `;
        container.appendChild(loadingDiv);
        container.scrollTop = container.scrollHeight;
    },
    
    hideMiniLoading() {
        const loading = document.getElementById('mini-loading-indicator');
        if (loading) {
            loading.remove();
        }
    },
    
    // ========== 位置保存/加载 ==========
    
    savePosition(x, y) {
        this.btnPosition = { x, y };
        localStorage.setItem('floating_phone_btn_position', JSON.stringify({ x, y }));
    },
    
    loadPosition() {
        const btn = document.getElementById('floating-phone-btn');
        if (!btn) return;
        
        const saved = localStorage.getItem('floating_phone_btn_position');
        if (saved) {
            try {
                const pos = JSON.parse(saved);
                const maxX = window.innerWidth - btn.offsetWidth - 10;
                const maxY = window.innerHeight - btn.offsetHeight - 10;
                
                if (pos.x >= 10 && pos.x <= maxX && pos.y >= 50 && pos.y <= maxY) {
                    btn.style.left = pos.x + 'px';
                    btn.style.top = pos.y + 'px';
                    btn.style.right = 'auto';
                    btn.style.bottom = 'auto';
                    this.btnPosition = pos;
                    return;
                }
            } catch (e) {
                console.warn('[FloatingPhoneManager] 加载按钮位置失败:', e);
            }
        }
        
        // 默认位置
        btn.style.right = '20px';
        btn.style.bottom = '200px';
        btn.style.left = 'auto';
        btn.style.top = 'auto';
    },
    
    // ========== 工具方法 ==========
    
    escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    },
    
    // ========== AI手机事件绑定 ==========
    
    bindAIPhoneEvents() {
        // 模式切换按钮
        const modeSwitch = document.getElementById('mini-mode-switch');
        if (modeSwitch) {
            modeSwitch.addEventListener('click', () => {
                this.togglePhoneMode();
                if (window.vibrate) vibrate();
            });
        }
        
        // AI手机详情页返回按钮
        const aiPhoneBack = document.getElementById('mini-ai-phone-back');
        if (aiPhoneBack) {
            aiPhoneBack.addEventListener('click', () => {
                this.closeAIPhoneDetail();
                if (window.vibrate) vibrate();
            });
        }
    },
    
    // ========== 模式切换 ==========
    
    togglePhoneMode() {
        if (this.mode === 'user') {
            this.switchToPartnerMode();
        } else {
            this.switchToUserMode();
        }
    },
    
    async switchToPartnerMode() {
        this.mode = 'partner';
        this.updateModeUI();
        
        // 获取当前线下见面的联系人ID
        if (window.ChatManager && ChatManager.currentContactId) {
            this.currentAIContactId = ChatManager.currentContactId;
        }
        
        if (!this.currentAIContactId) {
            console.warn('[FloatingPhoneManager] 未找到当前联系人');
            return;
        }
        
        // 加载/生成AI手机数据
        await this.loadAndRenderAIPhone();
    },
    
    switchToUserMode() {
        this.mode = 'user';
        this.updateModeUI();
        
        // 关闭AI手机详情页
        this.closeAIPhoneDetail();
        
        // 重新渲染用户手机聊天列表
        this.renderChatList();
    },
    
    // ========== AI手机数据管理 ==========
    
    async loadAndRenderAIPhone() {
        const aiContactId = this.currentAIContactId;
        if (!aiContactId) return;
        
        this.showAIPhoneLoading();
        
        try {
            // 检查是否需要生成
            const decision = await this.shouldGenerateAIPhone(aiContactId);
            
            if (decision.shouldGenerate) {
                if (decision.type === 'initial') {
                    this.aiPhoneData = await this.generateInitialAIPhone(aiContactId);
                } else {
                    this.aiPhoneData = await this.generateIncrementalAIPhone(
                        aiContactId, 
                        decision.cached, 
                        decision.daysPassed
                    );
                }
            } else {
                this.aiPhoneData = decision.cached;
                // 更新查看时间
                this.aiPhoneData.lastViewedAt = Date.now();
                await this.saveAIPhoneData(aiContactId, this.aiPhoneData);
            }
            
            // 渲染AI手机聊天列表
            this.renderAIPhoneChatList();
            
        } catch (err) {
            console.error('[FloatingPhoneManager] 加载AI手机失败:', err);
            this.showAIPhoneError('生成失败，点击重试');
        } finally {
            this.hideAIPhoneLoading();
        }
    },
    
    async shouldGenerateAIPhone(aiContactId) {
        const cacheKey = `ai_phone_data_${aiContactId}`;
        const cachedRecord = await AppDB.appSettings.get(cacheKey);
        const cached = cachedRecord?.value;
        const now = Date.now();
        
        // 首次：必须生成
        if (!cached) {
            return { shouldGenerate: true, type: 'initial' };
        }
        
        // 30分钟内：不生成
        const minsSinceLastView = (now - (cached.lastViewedAt || cached.lastGeneratedAt)) / 60000;
        if (minsSinceLastView < 30) {
            return { shouldGenerate: false, cached };
        }
        
        // 超过30分钟：增量生成
        const daysSinceLastGen = (now - cached.lastGeneratedAt) / 86400000;
        return { 
            shouldGenerate: true, 
            type: 'incremental',
            cached,
            daysPassed: daysSinceLastGen
        };
    },
    
    async generateInitialAIPhone(aiContactId) {
        console.log('[FloatingPhoneManager] 首次生成AI手机内容');
        this.isGeneratingAIPhone = true;
        
        try {
            // 构建Prompt
            const prompt = await this.buildAIPhonePrompt(aiContactId, true, null, 0);
            
            // 获取AI配置
            const aiConfig = await this.getAIConfig();
            if (!aiConfig.apiUrl || !aiConfig.apiKey) {
                throw new Error('请先在设置中配置API信息');
            }
            
            // 调用AI
            const response = await this.callAIForPhone(aiConfig, prompt);
            
            // 解析响应
            const parsed = this.parseAIPhoneResponse(response, null);
            
            // 【关键】获取与用户的真实聊天记录
            const realChatMessages = await this.getRealChatMessagesForAIPhone(aiContactId, 100);
            
            // 构建数据结构
            const now = Date.now();
            const data = {
                aiContactId,
                lastGeneratedAt: now,
                lastViewedAt: now,
                virtualContacts: [],
                messages: {}
            };
            
            // 找到AI生成的{{user}}联系人（通过isUser标记）
            let userContactName = null;
            let userContactIndex = parsed.virtualContacts.findIndex(vc => vc.isUser === true);
            
            // 处理所有联系人
            parsed.virtualContacts.forEach((vc, idx) => {
                const isUserContact = (idx === userContactIndex);
                
                data.virtualContacts.push({
                    id: isUserContact ? `vc_user_${now}` : `vc_${now}_${idx}`,
                    name: vc.name,
                    relationship: vc.relationship,
                    persona: vc.persona,
                    isGroup: vc.isGroup || false,
                    members: vc.members || null,
                    createdAt: now,
                    isActive: true,
                    lastMessageAt: now,
                    isRealChat: isUserContact,  // 标记是否为真实聊天
                    isUser: isUserContact       // 保留isUser标记
                });
                
                if (isUserContact) {
                    userContactName = vc.name;
                }
            });
            
            // 如果AI没有正确生成{{user}}，添加兜底
            if (!userContactName) {
                console.warn('[FloatingPhoneManager] AI未生成{{user}}联系人，使用兜底方案');
                try {
                    const myPersonaRecord = await AppDB.appSettings.get('my_persona');
                    const myPersona = myPersonaRecord?.value || {};
                    userContactName = myPersona.wechatNickname || myPersona.nickname || '用户';
                } catch (e) {
                    userContactName = '用户';
                }
                
                data.virtualContacts.unshift({
                    id: `vc_user_${now}`,
                    name: userContactName,
                    relationship: '朋友',
                    persona: '我的朋友',
                    isGroup: false,
                    createdAt: now,
                    isActive: true,
                    lastMessageAt: now,
                    isRealChat: true,
                    isUser: true
                });
            }
            
            // 添加AI生成的聊天记录（排除{{user}}的）
            const processedMessages = this.processMessages(parsed.messages);
            for (const [contactName, msgs] of Object.entries(processedMessages)) {
                // 跳过{{user}}的聊天记录（会用真实数据替换）
                if (contactName === userContactName) continue;
                data.messages[contactName] = msgs;
            }
            
            // 添加{{user}}的真实聊天记录
            if (realChatMessages.length > 0 && userContactName) {
                data.messages[userContactName] = this.processMessagesForContact(realChatMessages);
            } else if (userContactName) {
                data.messages[userContactName] = [];
            }
            
            // 保存
            await this.saveAIPhoneData(aiContactId, data);
            
            return data;
        } finally {
            this.isGeneratingAIPhone = false;
        }
    },
    
    async generateIncrementalAIPhone(aiContactId, cached, daysPassed) {
        console.log('[FloatingPhoneManager] 增量生成AI手机内容，间隔天数:', daysPassed);
        this.isGeneratingAIPhone = true;
        
        try {
            // 构建Prompt
            const prompt = await this.buildAIPhonePrompt(aiContactId, false, cached, daysPassed);
            
            // 获取AI配置
            const aiConfig = await this.getAIConfig();
            if (!aiConfig.apiUrl || !aiConfig.apiKey) {
                throw new Error('请先在设置中配置API信息');
            }
            
            // 调用AI
            const response = await this.callAIForPhone(aiConfig, prompt);
            
            // 解析响应
            const parsed = this.parseAIPhoneResponse(response, cached);
            
            // 合并数据
            const now = Date.now();
            const data = { ...cached };
            data.lastGeneratedAt = now;
            data.lastViewedAt = now;
            
            // 处理移除的联系人
            if (parsed.removedContacts && parsed.removedContacts.length > 0) {
                data.virtualContacts = data.virtualContacts.map(vc => {
                    if (parsed.removedContacts.includes(vc.name)) {
                        return { ...vc, isActive: false };
                    }
                    return vc;
                });
            }
            
            // 处理新增的联系人
            if (parsed.newContacts && parsed.newContacts.length > 0) {
                parsed.newContacts.forEach((nc, idx) => {
                    data.virtualContacts.push({
                        id: `vc_${now}_${idx}`,
                        name: nc.name,
                        relationship: nc.relationship,
                        persona: nc.persona,
                        createdAt: now,
                        isActive: true,
                        lastMessageAt: now
                    });
                    // 初始化消息数组
                    if (!data.messages[nc.name]) {
                        data.messages[nc.name] = [];
                    }
                });
            }
            
            // 合并新消息（排除{{user}}的，因为要用真实数据）
            const userContact = data.virtualContacts.find(c => c.isUser || c.isRealChat);
            const userContactName = userContact?.name || null;
            
            const newMessages = parsed.newMessages || parsed.messages || {};
            for (const [contactName, msgs] of Object.entries(newMessages)) {
                // 跳过{{user}}的聊天记录（如果AI错误生成了）
                if (userContactName && contactName === userContactName) continue;
                
                if (!data.messages[contactName]) {
                    data.messages[contactName] = [];
                }
                const processedMsgs = this.processMessagesForContact(msgs);
                data.messages[contactName].push(...processedMsgs);
                
                // 裁剪到100条
                if (data.messages[contactName].length > 100) {
                    data.messages[contactName] = data.messages[contactName].slice(-100);
                }
                
                // 更新联系人最后消息时间
                const vc = data.virtualContacts.find(v => v.name === contactName);
                if (vc && processedMsgs.length > 0) {
                    vc.lastMessageAt = processedMsgs[processedMsgs.length - 1].timestamp;
                }
            }
            
            // 同步{{user}}的真实聊天记录
            if (userContact) {
                const realChatMessages = await this.getRealChatMessagesForAIPhone(aiContactId, 100);
                if (realChatMessages.length > 0) {
                    data.messages[userContact.name] = this.processMessagesForContact(realChatMessages);
                    // 更新最后消息时间
                    userContact.lastMessageAt = realChatMessages[realChatMessages.length - 1].timestamp || Date.now();
                }
            }
            
            // 保存
            await this.saveAIPhoneData(aiContactId, data);
            
            return data;
        } finally {
            this.isGeneratingAIPhone = false;
        }
    },
    
    async saveAIPhoneData(aiContactId, data) {
        const cacheKey = `ai_phone_data_${aiContactId}`;
        await AppDB.appSettings.put({ key: cacheKey, value: data });
    },
    
    // ========== Prompt构建 ==========
    
    async buildAIPhonePrompt(aiContactId, isInitial, existingData, daysPassed) {
        // 1. 获取AI的完整人设
        const personaInfo = await this.getPersonaForAIPhone(aiContactId);
        
        // 2. 获取世界书内容
        const worldbook = await this.getWorldbookForAIPhone(aiContactId);
        
        // 3. 获取长期记忆
        const memories = await this.getMemoriesForAIPhone(aiContactId);
        
        // 4. 获取近期活动摘要
        const recentActivity = await this.getRecentActivityForAIPhone(aiContactId);
        
        // 5. 获取用户的微信昵称（{{user}}在AI手机里的原始昵称）
        let userWechatNickname = '用户';
        try {
            const myPersonaRecord = await AppDB.appSettings.get('my_persona');
            const myPersona = myPersonaRecord?.value || {};
            userWechatNickname = myPersona.wechatNickname || myPersona.nickname || myPersona.name || '用户';
        } catch (e) {
            console.warn('[FloatingPhoneManager] 获取用户微信昵称失败:', e);
        }
        
        // 6. 时间信息
        let timeInfo = '';
        if (window.VirtualCalendar) {
            const vDate = VirtualCalendar.getCurrentDate();
            timeInfo = vDate.toLocaleDateString('zh-CN', { 
                year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' 
            });
        } else {
            timeInfo = new Date().toLocaleDateString('zh-CN');
        }
        
        if (isInitial) {
            return this.buildInitialAIPhonePrompt(personaInfo, worldbook, memories, recentActivity, timeInfo, userWechatNickname);
        } else {
            return this.buildIncrementalAIPhonePrompt(personaInfo, worldbook, memories, recentActivity, timeInfo, existingData, daysPassed, userWechatNickname);
        }
    },
    
    buildInitialAIPhonePrompt(personaInfo, worldbook, memories, recentActivity, timeInfo, userWechatNickname) {
        return `# 你的身份
你是「${personaInfo.name}」
${personaInfo.detailedBio || personaInfo.bio || ''}

# 背景设定
${worldbook || '（无额外设定）'}

# 你的记忆
${memories || '（无）'}

# 你最近的生活
以下是你最近和「${userWechatNickname}」的聊天，从中可以看出你们的关系和你近期的状态：
${recentActivity || '（暂无）'}

# 当前时间
${timeInfo}

---

# 任务
生成你手机微信里的聊天列表，展现一个真实的人的完整社交生活。

你是一个独立的、真实的人，有自己完整的人生和社交圈。

## 关于「${userWechatNickname}」
- 「${userWechatNickname}」是你微信通讯录里的联系人之一
- 你可以给TA设置任何你认为合适的备注名（基于你的人设和你们的关系），或者直接用TA的微信昵称
- TA在你生活中的位置（恋人/朋友/暧昧对象/同事/网友...）由你根据自己的人设来决定
- 【重要】「${userWechatNickname}」的聊天记录由系统自动填充（基于你们的真实对话），你在messages中对应TA的聊天记录留空数组 []

## 要求
1. 生成 4~6 个联系人（**必须包含「${userWechatNickname}」**，另外可包含：家人、朋友、同事/同学、暧昧对象、群聊等）
2. 每个联系人需要：
   - 姓名（或你给TA的备注）、与你的关系
   - 性格人设（30-50字，用于保持一致性）
   - 如果是群聊，设置 isGroup: true，并在 members 数组中列出2~4个成员
3. 「${userWechatNickname}」的联系人条目中必须标记 "isUser": true
4. 「${userWechatNickname}」的 messages 留空数组 []，系统会自动填充真实聊天记录
5. 其他联系人的聊天记录由你生成，每个至少15条
6. 对话内容要真实自然：
   - 日常闲聊、分享、吐槽、关心
   - 可以有表情包描述如[表情包:狗头]、[表情包:捂脸]
   - 可以有语音描述如[语音:15秒]
   - 可以有图片描述如[图片:自拍]、[图片:美食]
   - 时间分布合理，日期可以跨越最近几天
7. 【群聊消息格式】对于群聊，每条收到的消息必须带 sender 字段标明发言人

【严格人设约束】
- 所有联系人必须完全符合你的人设背景、年龄、身份、社会关系
- 不要编造与你人设不符的联系人（如：学生不要有同事，上班族不要有同学老师）
- 聊天内容的话题、用词、语气要符合你的性格和沟通风格
- 你是一个独立的人，不是围绕「${userWechatNickname}」转的，TA只是你社交圈的一部分
- 如果你的人设是多情的人，可以有多个暧昧对象/恋人

## 输出JSON格式
{
  "virtualContacts": [
    {
      "name": "你给「${userWechatNickname}」设置的备注或直接用昵称",
      "relationship": "你们的关系",
      "persona": "你对TA的印象",
      "isGroup": false,
      "isUser": true
    },
    {
      "name": "其他联系人名",
      "relationship": "关系",
      "persona": "性格描述30-50字",
      "isGroup": false
    },
    {
      "name": "群聊名",
      "relationship": "群聊描述",
      "persona": "群的氛围",
      "isGroup": true,
      "members": [
        {"name": "成员名", "persona": "性格"}
      ]
    }
  ],
  "messages": {
    "你给「${userWechatNickname}」设置的备注或昵称": [],
    "其他联系人名": [
      {"type": "sent或received", "content": "内容", "time": "HH:MM", "date": "YYYY-MM-DD"}
    ],
    "群聊名": [
      {"type": "received", "sender": "发言人", "content": "内容", "time": "HH:MM", "date": "YYYY-MM-DD"}
    ]
  }
}

【重要】只输出JSON，不要任何其他内容、代码块标记或解释。`;
    },
    
    buildIncrementalAIPhonePrompt(personaInfo, worldbook, memories, recentActivity, timeInfo, existingData, daysPassed, userWechatNickname) {
        // 找到{{user}}联系人的名称，排除在摘要之外
        const userContact = existingData.virtualContacts.find(c => c.isUser || c.isRealChat);
        const userContactName = userContact?.name || null;
        
        const contactsSummary = existingData.virtualContacts
            .filter(c => c.isActive && !c.isUser && !c.isRealChat)  // 排除{{user}}
            .map(c => {
                const msgs = existingData.messages[c.name] || [];
                const lastMsgs = msgs.slice(-5).map(m => 
                    `${m.type === 'sent' ? '你' : c.name}: ${m.content}`
                ).join('\n');
                return `【${c.name}】（${c.relationship}）
人设：${c.persona}
最近对话：
${lastMsgs || '（暂无）'}`;
            }).join('\n\n---\n\n');
        
        const msgPerContact = Math.min(20, Math.max(5, Math.ceil(daysPassed * 3)));
        const lastGenDate = new Date(existingData.lastGeneratedAt).toLocaleDateString('zh-CN');
        
        // 如果有{{user}}联系人，添加说明
        const userNote = userContactName ? `\n\n【特别说明】「${userContactName}」是{{user}}，TA的聊天记录由系统自动同步，无需生成。` : '';
        
        return `# 你的身份
你是「${personaInfo.name}」
${personaInfo.detailedBio || personaInfo.bio || ''}

# 背景设定
${worldbook || '（无额外设定）'}

# 你的记忆
${memories || '（无）'}

# 你最近的生活
${recentActivity || '（暂无）'}

# 当前时间
${timeInfo}

---

# 你手机里的现有联系人（不包含{{user}}）

${contactsSummary || '（暂无其他联系人）'}${userNote}

---

# 任务
距离上次查看已经过去了约 ${Math.round(daysPassed)} 天（从 ${lastGenDate} 到现在）。
生成这段时间内的新消息。

## 要求
1. 为每个现有联系人/群聊生成 ${msgPerContact}~${msgPerContact + 5} 条新消息
2. 【重要】不要生成「${userContactName || userWechatNickname}」的聊天记录，系统会自动同步
3. 保持每个联系人的人设和说话风格一致
4. 消息时间应该在 ${lastGenDate} 到现在之间，时间分布合理
5. 【群聊消息格式】对于群聊，每条收到的消息必须带 sender 字段
   - 例如：{"type": "received", "sender": "小明", "content": "内容", ...}
   - 群聊中不同人的发言风格要有明显区别
6. 可选操作：
   - 新增 0~1 个新联系人（如果符合近期生活发展）
   - 新联系人如果是群聊，需设置 isGroup: true 和 members 数组
   - 标记某个联系人"离场"（如果关系恶化/疏远，放入removedContacts数组）

## 输出JSON格式
{
  "newContacts": [
    {"name": "新联系人名", "relationship": "关系", "persona": "性格描述", "isGroup": false}
  ],
  "removedContacts": ["要移除的联系人名"],
  "newMessages": {
    "联系人名": [
      {"type": "sent或received", "content": "内容", "time": "HH:MM", "date": "YYYY-MM-DD"}
    ],
    "群聊名": [
      {"type": "received", "sender": "某成员名", "content": "内容", "time": "HH:MM", "date": "YYYY-MM-DD"}
    ]
  }
}

【重要】只输出JSON，不要任何其他内容、代码块标记或解释。`;
    },
    
    // ========== 获取人设/世界书/记忆 ==========
    
    async getPersonaForAIPhone(aiContactId) {
        // 从联系人获取关联的人设
        const contact = await AppDB.contacts.get(aiContactId);
        if (!contact) return { name: '未知', bio: '' };
        
        // 尝试从 MeetManager 获取完整人设
        if (window.MeetManager && MeetManager.customPersonas) {
            const persona = MeetManager.customPersonas.find(p => 
                p.contactId === aiContactId || 
                p.wechatId === contact.wechatId ||
                p.id === contact.id
            );
            if (persona) {
                return {
                    name: persona.wechatName || contact.nickname || persona.name,  // 优先使用微信昵称，避免暴露真实姓名
                    bio: persona.bio || '',
                    detailedBio: persona.detailedBio ? this.formatDetailedBio(persona.detailedBio) : ''
                };
            }
        }
        
        return {
            name: contact.nickname || contact.name || '未知',
            bio: contact.bio || ''
        };
    },
    
    formatDetailedBio(detailedBio) {
        if (!detailedBio) return '';
        const parts = [];
        if (detailedBio.name) parts.push(`姓名：${detailedBio.name}`);
        if (detailedBio.age) parts.push(`年龄：${detailedBio.age}`);
        if (detailedBio.gender) parts.push(`性别：${detailedBio.gender}`);
        if (detailedBio.occupation) parts.push(`职业：${detailedBio.occupation}`);
        if (detailedBio.personality) parts.push(`性格：${detailedBio.personality}`);
        if (detailedBio.background) parts.push(`背景：${detailedBio.background}`);
        if (detailedBio.hobby) parts.push(`爱好：${detailedBio.hobby}`);
        if (detailedBio.other) parts.push(`其他：${detailedBio.other}`);
        return parts.join('\n');
    },
    
    async getWorldbookForAIPhone(aiContactId) {
        if (!window.WorldbookManager || !window.MeetManager) return '';
        
        const contact = await AppDB.contacts.get(aiContactId);
        if (!contact) return '';
        
        // 找到人设索引
        const personaIndex = MeetManager.customPersonas.findIndex(p => 
            p.contactId === aiContactId || 
            p.wechatId === contact.wechatId
        );
        
        if (personaIndex === -1) return '';
        
        try {
            return await WorldbookManager.getPersonaWorldbooksContent(personaIndex, []) || '';
        } catch (e) {
            console.warn('[FloatingPhoneManager] 获取世界书失败:', e);
            return '';
        }
    },
    
    async getMemoriesForAIPhone(aiContactId) {
        try {
            // T3.8 主管道（phone 场景无 recentContext，demand=0 → casual 档）
            // 跨文件调用必走 window 桥（floating-phone.js 是独立 script）
            return await window.buildMemoryInjection(aiContactId, '', []);
        } catch (e) {
            return '';
        }
    },
    
    async getRecentActivityForAIPhone(aiContactId) {
        try {
            const contactIdStr = String(aiContactId);
            const recentMsgs = await ChatDB.messages
                .where('contactId').equals(contactIdStr)
                .reverse().limit(30).toArray();
            
            if (recentMsgs.length === 0) return '';
            
            // 格式化为摘要（使用{{user}}作为占位符，让AI理解这是和用户的聊天）
            const summary = recentMsgs.reverse().map(m => {
                const who = m.type === 'sent' ? '{{user}}' : '你';
                const content = m.content?.substring(0, 50) || '[非文本消息]';
                return `${who}: ${content}`;
            }).join('\n');
            
            return summary;
        } catch (e) {
            console.warn('[FloatingPhoneManager] 获取近期活动失败:', e);
            return '';
        }
    },
    
    // 获取与用户的真实聊天记录（完整格式，用于直接注入AI手机）
    async getRealChatMessagesForAIPhone(aiContactId, limit = 100) {
        try {
            const contactIdStr = String(aiContactId);
            const msgs = await ChatDB.messages
                .where('contactId').equals(contactIdStr)
                .reverse().limit(limit).toArray();
            
            if (msgs.length === 0) return [];
            
            // 转换为AI手机消息格式
            return msgs.reverse().map(m => {
                const msgDate = new Date(m.fullTimestamp);
                const date = msgDate.toISOString().split('T')[0]; // YYYY-MM-DD
                const time = `${String(msgDate.getHours()).padStart(2, '0')}:${String(msgDate.getMinutes()).padStart(2, '0')}`;
                
                return {
                    type: m.type === 'sent' ? 'received' : 'sent', // 注意：这里要反转，因为是AI的视角
                    content: m.content || '[非文本消息]',
                    time: time,
                    date: date
                };
            });
        } catch (e) {
            console.warn('[FloatingPhoneManager] 获取真实聊天记录失败:', e);
            return [];
        }
    },
    
    // ========== AI调用 ==========
    
    async callAIForPhone(aiConfig, prompt) {
        const requestBody = {
            model: aiConfig.modelName,
            messages: [
                { role: 'user', content: prompt }
            ],
            temperature: 0.9,
            max_tokens: 8192
        };
        
        const response = await window.callApiViaBridge(aiConfig.apiUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${aiConfig.apiKey}`
            },
            body: JSON.stringify(requestBody)
        });
        
        if (!response.ok) {
            throw new Error(`API请求失败: ${response.status}`);
        }
        
        const data = await response.json();
        return data.choices[0]?.message?.content || '';
    },
    
    parseAIPhoneResponse(response, existingData) {
        // 清理响应
        let cleaned = response.trim();
        
        // 移除可能的代码块标记
        cleaned = cleaned.replace(/^```json\s*/i, '').replace(/^```\s*/i, '');
        cleaned = cleaned.replace(/\s*```$/i, '');
        
        try {
            return JSON.parse(cleaned);
        } catch (e) {
            console.error('[FloatingPhoneManager] JSON解析失败:', e);
            console.log('原始响应:', response);
            
            // 尝试提取JSON部分
            const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                try {
                    return JSON.parse(jsonMatch[0]);
                } catch (e2) {
                    console.error('[FloatingPhoneManager] 二次解析失败:', e2);
                }
            }
            
            throw new Error('AI响应解析失败');
        }
    },
    
    // ========== 消息处理 ==========
    
    processMessages(messagesObj) {
        const result = {};
        for (const [contactName, msgs] of Object.entries(messagesObj)) {
            result[contactName] = this.processMessagesForContact(msgs);
        }
        return result;
    },
    
    processMessagesForContact(msgs) {
        return msgs.map((m, idx) => ({
            id: `msg_${Date.now()}_${idx}_${Math.random().toString(36).substr(2, 5)}`,
            type: m.type,           // 保留 sent/received 类型
            sender: m.sender,       // 保留发送者（群聊消息）
            content: m.content,
            time: m.time,
            date: m.date,
            timestamp: this.generateTimestamp(m.date, m.time, idx)
        })).sort((a, b) => a.timestamp - b.timestamp);
    },
    
    generateTimestamp(dateStr, timeStr, index = 0) {
        try {
            // 尝试解析日期和时间
            const [hours, minutes] = (timeStr || '12:00').split(':').map(Number);
            let date;
            
            if (dateStr) {
                date = new Date(dateStr);
            } else {
                date = new Date();
            }
            
            if (isNaN(date.getTime())) {
                date = new Date();
            }
            
            date.setHours(hours || 12, minutes || 0, index, 0);
            return date.getTime();
        } catch (e) {
            return Date.now() - (1000 * 60 * index);
        }
    },
    
    // ========== UI渲染 ==========
    
    renderAIPhoneChatList() {
        const listEl = document.getElementById('mini-chat-list');
        if (!listEl || !this.aiPhoneData) return;
        
        // 隐藏用户手机的详情页
        const userDetail = document.getElementById('mini-chat-detail');
        if (userDetail) userDetail.classList.remove('show');
        
        // 隐藏AI手机详情页
        const aiDetail = document.getElementById('mini-ai-phone-detail');
        if (aiDetail) aiDetail.classList.remove('show');
        
        // 显示列表
        listEl.style.display = 'block';
        
        // 获取活跃的联系人并按最后消息时间排序
        const activeContacts = this.aiPhoneData.virtualContacts
            .filter(vc => vc.isActive)
            .sort((a, b) => (b.lastMessageAt || 0) - (a.lastMessageAt || 0));
        
        if (activeContacts.length === 0) {
            listEl.innerHTML = '<div class="mini-chat-empty">暂无聊天记录</div>';
            return;
        }
        
        let html = '';
        activeContacts.forEach(vc => {
            const msgs = this.aiPhoneData.messages[vc.name] || [];
            const lastMsg = msgs[msgs.length - 1];
            const lastContent = lastMsg?.content || '';
            const lastTime = lastMsg?.time || '';
            
            // 头像：白底灰字，显示名字首字
            const initial = vc.name ? vc.name[0] : '?';
            
            html += `
                <div class="mini-chat-item ai-phone-item" data-contact-name="${this.escapeHtml(vc.name)}">
                    <div class="mini-chat-avatar ai-phone-avatar">${initial}</div>
                    <div class="mini-chat-info">
                        <div class="mini-chat-name">${this.escapeHtml(vc.name)}</div>
                        <div class="mini-chat-preview">${this.escapeHtml(lastContent.substring(0, 20))}</div>
                    </div>
                    <div class="mini-chat-time">${lastTime}</div>
                </div>
            `;
        });
        
        listEl.innerHTML = html;
        
        // 绑定点击事件
        listEl.querySelectorAll('.ai-phone-item').forEach(item => {
            item.addEventListener('click', () => {
                const contactName = item.dataset.contactName;
                this.openAIPhoneDetail(contactName);
                if (window.vibrate) vibrate();
            });
        });
        
        // 更新标题
        const titleEl = document.querySelector('.mini-title');
        if (titleEl) {
            titleEl.textContent = 'TA的微信';
            titleEl.classList.add('partner-mode');
        }
    },
    
    async openAIPhoneDetail(contactName) {
        if (!this.aiPhoneData) return;
        
        this.currentAIPhoneVirtualContact = contactName;
        
        const listEl = document.getElementById('mini-chat-list');
        const detailEl = document.getElementById('mini-ai-phone-detail');
        const nameEl = document.getElementById('mini-ai-phone-contact-name');
        const messagesEl = document.getElementById('mini-ai-phone-messages');
        
        if (!detailEl || !messagesEl) return;
        
        // 隐藏列表
        if (listEl) listEl.style.display = 'none';
        
        // 更新标题
        if (nameEl) nameEl.textContent = contactName;
        
        // 获取AI角色的实际头像
        let aiAvatar = '';
        if (this.currentAIContactId) {
            const contact = await AppDB.contacts.get(this.currentAIContactId);
            aiAvatar = contact?.avatar || '';
        }
        
        // 渲染消息
        const msgs = this.aiPhoneData.messages[contactName] || [];
        const vc = this.aiPhoneData.virtualContacts.find(v => v.name === contactName);
        const isGroup = vc?.isGroup === true;
        
        let html = '';
        let lastDate = '';
        
        msgs.forEach(m => {
            // 日期分隔
            if (m.date && m.date !== lastDate) {
                html += `<div class="mini-chat-date">${m.date}</div>`;
                lastDate = m.date;
            }
            
            // sent = AI角色发出的消息，received = 虚拟联系人发的消息
            const isAISent = m.type === 'sent';
            
            // AI发出的消息显示在右侧(user)，虚拟联系人的显示在左侧(ai)
            if (isAISent) {
                // AI角色发的消息 - 显示AI的实际头像
                const avatarHtml = aiAvatar 
                    ? `<img class="mini-msg-avatar" src="${aiAvatar}" onerror="this.style.background='#ddd'">` 
                    : `<div class="mini-msg-avatar ai-phone-avatar">我</div>`;
                html += `
                    <div class="mini-chat-message user">
                        ${avatarHtml}
                        <div class="mini-msg-content">${this.escapeHtml(m.content)}</div>
                    </div>
                `;
            } else {
                // 虚拟联系人发的消息
                // 群聊：显示发送者名字；私聊：显示联系人名首字
                const senderName = isGroup && m.sender ? m.sender : contactName;
                const initial = senderName ? senderName[0] : '?';
                
                // 群聊消息需要显示发送者昵称
                const senderLabel = isGroup && m.sender 
                    ? `<div class="mini-msg-sender">${this.escapeHtml(m.sender)}</div>` 
                    : '';
                
                html += `
                    <div class="mini-chat-message ai">
                        <div class="mini-msg-avatar ai-phone-avatar">${initial}</div>
                        <div class="mini-msg-bubble">
                            ${senderLabel}
                            <div class="mini-msg-content">${this.escapeHtml(m.content)}</div>
                        </div>
                    </div>
                `;
            }
        });
        
        messagesEl.innerHTML = html;
        
        // 显示详情页
        detailEl.classList.add('show');
        
        // 滚动到底部
        messagesEl.scrollTop = messagesEl.scrollHeight;
    },
    
    closeAIPhoneDetail() {
        const detailEl = document.getElementById('mini-ai-phone-detail');
        const listEl = document.getElementById('mini-chat-list');
        
        if (detailEl) detailEl.classList.remove('show');
        if (listEl) listEl.style.display = 'block';
        
        this.currentAIPhoneVirtualContact = null;
    },
    
    // ========== 加载状态 ==========
    
    showAIPhoneLoading() {
        const loadingEl = document.getElementById('mini-phone-loading');
        if (loadingEl) {
            loadingEl.style.display = 'flex';
            loadingEl.querySelector('p').textContent = '正在生成TA的聊天记录...';
        }
    },
    
    hideAIPhoneLoading() {
        const loadingEl = document.getElementById('mini-phone-loading');
        if (loadingEl) {
            loadingEl.style.display = 'none';
        }
    },
    
    showAIPhoneError(message) {
        const listEl = document.getElementById('mini-chat-list');
        if (listEl) {
            listEl.innerHTML = `
                <div class="mini-chat-empty">
                    <p>${message}</p>
                    <button class="mini-retry-btn" onclick="FloatingPhoneManager.loadAndRenderAIPhone()">重试</button>
                </div>
            `;
        }
    },
    
    // ========== 自动切换功能 ==========
    
    // 标签定义
    phoneHandoverTags: {
        GIVE: '[PHONE:GIVE]',       // AI把手机递给用户
        RETURN: '[PHONE:RETURN]',   // 手机还回
        REQUEST: '[PHONE:REQUEST]', // AI想看用户手机
        RECEIVED: '[PHONE:RECEIVED]' // AI收到用户手机
    },
    
    // 加载自动切换设置
    async loadAutoSwitchSetting() {
        try {
            const record = await AppDB.appSettings.get('ai_phone_auto_switch');
            this.autoSwitchEnabled = record?.value !== false; // 默认为true
            this.updateModeSwitchVisibility();
            console.log('[FloatingPhoneManager] 自动切换设置:', this.autoSwitchEnabled);
        } catch (e) {
            console.warn('[FloatingPhoneManager] 加载自动切换设置失败:', e);
            this.autoSwitchEnabled = true;
        }
    },
    
    // 保存自动切换设置
    async saveAutoSwitchSetting(enabled) {
        try {
            await AppDB.appSettings.put({ key: 'ai_phone_auto_switch', value: enabled });
            this.autoSwitchEnabled = enabled;
            this.updateModeSwitchVisibility();
            console.log('[FloatingPhoneManager] 保存自动切换设置:', enabled);
        } catch (e) {
            console.error('[FloatingPhoneManager] 保存自动切换设置失败:', e);
        }
    },
    
    // 更新手动切换按钮可见性
    updateModeSwitchVisibility() {
        const modeSwitch = document.getElementById('mini-mode-switch');
        if (modeSwitch) {
            // 自动切换开启时隐藏手动切换按钮
            modeSwitch.style.display = this.autoSwitchEnabled ? 'none' : 'flex';
        }
    },
    
    // 检测并处理手机交接（由wechat.js调用）
    checkPhoneHandover(aiMessage, contactId) {
        if (!this.autoSwitchEnabled) {
            console.log('[FloatingPhoneManager] 自动切换已关闭，跳过检测');
            return;
        }
        
        if (!aiMessage || typeof aiMessage !== 'string') return;
        
        // 检测标签
        if (aiMessage.includes(this.phoneHandoverTags.GIVE)) {
            console.log('[FloatingPhoneManager] 检测到标签: PHONE:GIVE');
            this.onAIGivesPhone(contactId);
            return;
        }
        
        if (aiMessage.includes(this.phoneHandoverTags.RETURN)) {
            console.log('[FloatingPhoneManager] 检测到标签: PHONE:RETURN');
            this.onPhoneReturned();
            return;
        }
        
        if (aiMessage.includes(this.phoneHandoverTags.REQUEST)) {
            console.log('[FloatingPhoneManager] 检测到标签: PHONE:REQUEST');
            this.onAIWantsToSeeUserPhone(contactId);
            return;
        }
        
        if (aiMessage.includes(this.phoneHandoverTags.RECEIVED)) {
            console.log('[FloatingPhoneManager] 检测到标签: PHONE:RECEIVED');
            this.onAIReceivedUserPhone(contactId);
            return;
        }
    },
    
    // 清理AI回复中的手机标签（在显示前调用）
    cleanPhoneTags(text) {
        if (!text) return text;
        return text.replace(/\[PHONE:(GIVE|RETURN|REQUEST|RECEIVED)\]/g, '').trim();
    },
    
    // AI把手机递给用户
    onAIGivesPhone(aiContactId) {
        console.log('[FloatingPhoneManager] AI递手机给用户, contactId:', aiContactId);
        
        // 保存当前AI联系人ID
        this.currentAIContactId = aiContactId;
        
        // 切换到对方手机模式（按钮变蓝）
        this.switchMode('partner');
        
        // 清除AI看用户手机的标记
        this.aiIsViewingUserPhone = false;
        this.aiViewingContactId = null;
        
        // 后台开始生成AI手机内容（不阻塞）
        this.loadAndRenderAIPhone();
        
        // 显示提示
        if (window.showToast) {
            showToast('TA把手机递给了你', 1500);
        }
    },
    
    // 手机被还回
    onPhoneReturned() {
        console.log('[FloatingPhoneManager] 手机被还回');
        
        // 切换回用户模式（按钮变粉）
        this.switchMode('user');
        
        // 清理AI手机状态
        this.currentAIPhoneVirtualContact = null;
        
        // 清除AI看用户手机的标记
        this.aiIsViewingUserPhone = false;
        this.aiViewingContactId = null;
        
        // 显示提示
        if (window.showToast) {
            showToast('手机已还回', 1500);
        }
    },
    
    // AI想看用户手机（请求阶段，仅提示）
    onAIWantsToSeeUserPhone(aiContactId) {
        console.log('[FloatingPhoneManager] AI想看用户手机, contactId:', aiContactId);
        
        // 仅提示，等用户同意后AI会输出RECEIVED标签
        if (window.showToast) {
            showToast('TA想看你的手机', 1500);
        }
    },
    
    // AI收到用户手机（用户给AI看手机，AI确认接收）
    onAIReceivedUserPhone(aiContactId) {
        console.log('[FloatingPhoneManager] AI收到用户手机, contactId:', aiContactId);
        
        // 设置标记，后续AI回复会注入用户聊天记录
        this.aiIsViewingUserPhone = true;
        this.aiViewingContactId = aiContactId;
        
        // 显示提示
        if (window.showToast) {
            showToast('TA正在看你的手机', 1500);
        }
    },
    
    // 获取用户手机的最近消息摘要（供AI角色"看到"）
    async getUserPhoneRecentMessages(limitPerContact = 15) {
        try {
            const contacts = await AppDB.contacts.toArray();
            const summaries = [];
            
            // 排除当前聊天对象（AI自己）
            const excludeId = this.aiViewingContactId ? String(this.aiViewingContactId) : null;
            
            // 过滤出有聊天记录的联系人（排除当前AI）
            const validContacts = contacts.filter(c => {
                if (excludeId && String(c.id) === excludeId) return false;
                return true;
            });
            
            // 最多处理8个联系人
            let count = 0;
            for (const contact of validContacts) {
                if (count >= 8) break;
                
                const msgs = await ChatDB.messages
                    .where('contactId').equals(String(contact.id))
                    .reverse().limit(limitPerContact).toArray();
                
                if (msgs.length > 0) {
                    // 获取用户设置的备注（优先显示备注）
                    const remarkRecord = await AppDB.appSettings.get(`contact_remark_${contact.id}`);
                    const remark = remarkRecord?.value || null;
                    
                    // 显示优先级：备注 > nickname > name
                    const displayName = remark || contact.nickname || contact.name || '联系人';
                    
                    const formatted = msgs.reverse().map(m => {
                        // 使用显示名称（备注优先），不暴露真实姓名
                        const who = m.type === 'sent' ? '{{user}}' : displayName;
                        const content = m.content?.substring(0, 50) || '[非文本消息]';
                        return `${who}: ${content}`;
                    }).join('\n');
                    
                    summaries.push(`【与「${displayName}」的聊天】\n${formatted}`);
                    count++;
                }
            }
            
            // 在开头添加联系人数量说明，防止AI编造数量
            const header = `（微信聊天列表共${count}个联系人，以下是最近聊天记录）`;
            return count > 0 ? header + '\n\n' + summaries.join('\n\n---\n\n') : '';
        } catch (e) {
            console.error('[FloatingPhoneManager] 获取用户手机消息失败:', e);
            return '';
        }
    },
    
    // 获取当前手机状态描述（用于注入prompt）
    getPhoneStatusForPrompt() {
        const status = [];
        
        if (this.mode === 'partner') {
            // AI的手机在用户手里
            status.push('【当前状态】你的手机已经递给对方了，对方正在看你的手机。');
        }
        
        if (this.aiIsViewingUserPhone) {
            // AI正在看用户的手机
            status.push('【当前状态】你正拿着对方的手机在看。');
        }
        
        return status.length > 0 ? status.join('\n') : null;
    },
    
    // 获取AI手机内容摘要（让AI知道自己手机里有什么）
    getAIPhoneSummary() {
        if (!this.aiPhoneData) return '';
        
        const summaries = [];
        const { virtualContacts, messages } = this.aiPhoneData;
        
        if (!virtualContacts || virtualContacts.length === 0) return '';
        
        // 遍历虚拟联系人
        for (const vc of virtualContacts) {
            if (!vc.isActive) continue;
            
            const contactMsgs = messages[vc.name] || [];
            if (contactMsgs.length === 0) continue;
            
            // 取最近10条消息
            const recentMsgs = contactMsgs.slice(-10);
            const formatted = recentMsgs.map(m => {
                // 使用 type 字段判断：sent=你发的，received=对方发的
                const who = m.type === 'sent' ? '你' : (m.sender || vc.name);
                const content = m.content?.substring(0, 50) || '[消息]';
                // 添加时间信息
                const timeInfo = m.time ? ` (${m.date || ''} ${m.time})` : '';
                return `${who}: ${content}${timeInfo}`;
            }).join('\n');
            
            summaries.push(`【与「${vc.name}」(${vc.relationship})的聊天】\n${formatted}`);
        }
        
        const header = `（你的手机微信里有${virtualContacts.filter(v => v.isActive).length}个最近联系人）`;
        return summaries.length > 0 ? header + '\n\n' + summaries.join('\n\n---\n\n') : '';
    }
};

// 导出到全局
window.PhoneSessionManager = PhoneSessionManager;
window.FloatingPhoneManager = FloatingPhoneManager;

// DOM 加载完成后初始化
document.addEventListener('DOMContentLoaded', () => {
    FloatingPhoneManager.init();
});
