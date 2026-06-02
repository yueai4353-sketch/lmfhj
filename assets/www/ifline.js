// ===== IF线管理器 =====
// 平行世界对话系统 - 在当前聊天上层开启独立的IF线对话

// ===== IF线 IndexedDB 配置 (支持双后端) =====
// Web/PWA 使用 Dexie (IndexedDB), APK 使用 SQLite

// ===== Dexie 版本 (Web/PWA) =====
const DexieIFLineDB = new Dexie('IFLineMessages');
DexieIFLineDB.version(1).stores({
    messages: '++id, sessionId, contactId, fullTimestamp, [sessionId+fullTimestamp]'
});
DexieIFLineDB.version(2).stores({
    messages: '++id, sessionId, contactId, fullTimestamp, [sessionId+fullTimestamp]',
    sessions: 'id, contactId, status, createTime',     // IF线会话（id=业务时间戳ID）
    activeState: 'contactId'                            // 当前活跃IF线标记（主键=contactId）
});

// ===== 统一使用 IndexedDB (Dexie) =====
const IFLineDB = DexieIFLineDB;
const IFLineDBReady = DexieIFLineDB.open().then(() => {
    console.log('✅ IFLineDB 初始化成功');
    return true;
}).catch(error => {
    console.error('❌ IFLineDB 初始化失败:', error);
    return false;
});

// ===== IF线管理器 =====
const IFLineManager = {
    // 状态
    isActive: false,              // 当前是否在IF线模式中
    currentSession: null,         // 当前IF线会话
    currentContactId: null,       // 当前联系人ID
    mainScrollPosition: 0,        // 主聊天滚动位置（用于返回时恢复）
    activeRoutes: {},             // 【串聊根治】contactId(String) → sessionId 的内存路由表；pause 不清，finish/解锁退出才清
    aiInflightRoutes: {},         // 【串聊根治】AI 调用 in-flight 期间的路由快照（getAiReply 启动写入、finally 清除），即使 activeRoutes 中途被清也能正确归属
    
    // 初始化
    init() {
        this.bindEvents();
        console.log('✅ IFLineManager 初始化完成');
    },
    
    // 绑定事件
    bindEvents() {
        // IF线按钮点击（横向滑动功能栏）
        const iflineBtn = document.getElementById('ifline-btn');
        if (iflineBtn) {
            iflineBtn.addEventListener('click', () => {
                vibrate();
                this.showModal();
            });
        }
        
        // IF线按钮点击（弹窗网格）
        const iflinePopupBtn = document.querySelector('[data-func="ifline"]');
        if (iflinePopupBtn) {
            iflinePopupBtn.addEventListener('click', () => {
                vibrate();
                // 先关闭弹窗
                const popup = document.getElementById('chat-func-popup');
                if (popup) popup.style.display = 'none';
                this.showModal();
            });
        }
        
        // 关闭弹窗按钮
        const closeBtn = document.getElementById('close-ifline-modal');
        if (closeBtn) {
            closeBtn.addEventListener('click', () => {
                vibrate();
                this.hideModal();
            });
        }
        
        // 点击遮罩关闭弹窗
        const modal = document.getElementById('ifline-modal');
        if (modal) {
            modal.addEventListener('click', (e) => {
                if (e.target === modal) {
                    this.hideModal();
                }
            });
        }
        
        // 创建新IF线按钮
        const createBtn = document.getElementById('ifline-create-btn');
        if (createBtn) {
            createBtn.addEventListener('click', () => {
                vibrate();
                this.createNewSession();
            });
        }
        
        // IF线badge点击 → 打开控制面板
        const badge = document.getElementById('ifline-badge');
        if (badge) {
            badge.addEventListener('click', () => {
                vibrate();
                if (this.isActive) {
                    this.showControlPanel();
                }
            });
        }
        
        // 氛围条点击 → 打开控制面板
        const atmosphereBar = document.getElementById('ifline-atmosphere-bar');
        if (atmosphereBar) {
            atmosphereBar.addEventListener('click', () => {
                vibrate();
                if (this.isActive) {
                    this.showControlPanel();
                }
            });
        }
        
        // 控制面板关闭按钮
        const cpCloseBtn = document.getElementById('ifline-cp-close');
        if (cpCloseBtn) {
            cpCloseBtn.addEventListener('click', () => {
                vibrate();
                this.hideControlPanel();
            });
        }
        
        // 控制面板遮罩点击关闭
        const controlPanel = document.getElementById('ifline-control-panel');
        if (controlPanel) {
            controlPanel.addEventListener('click', (e) => {
                if (e.target === controlPanel) {
                    this.hideControlPanel();
                }
            });
        }
        
        // 控制面板结束IF线按钮
        const cpEndBtn = document.getElementById('ifline-cp-end-btn');
        if (cpEndBtn) {
            cpEndBtn.addEventListener('click', () => {
                vibrate();
                this.hideControlPanel();
                this.showFinishConfirm();
            });
        }
        
        // 控制面板关闭回看按钮
        const cpReviewCloseBtn = document.getElementById('ifline-cp-review-close');
        if (cpReviewCloseBtn) {
            cpReviewCloseBtn.addEventListener('click', () => {
                vibrate();
                this.hideControlPanel();
                this.closeReview();
            });
        }
        
        // 控制面板上下文条数
        const cpContextInput = document.getElementById('ifline-cp-context-limit');
        if (cpContextInput) {
            cpContextInput.addEventListener('change', async (e) => {
                let val = parseInt(e.target.value);
                if (isNaN(val) || val < 5) val = 5;
                e.target.value = val;
                if (this.currentSession) {
                    this.currentSession.contextLimit = val;
                    await this.updateSession(this.currentContactId, this.currentSession.id, { contextLimit: val });
                }
                vibrate();
            });
        }
        
        // 控制面板缓存记忆按钮
        const cpCacheBtn = document.getElementById('ifline-cp-cache-memory');
        if (cpCacheBtn) {
            cpCacheBtn.addEventListener('click', async () => {
                vibrate();
                await this.cacheCurrentMemory();
            });
        }
        
        // 图标选择器 — 天气/时间/季节组（单选toggle）
        document.querySelectorAll('#ifline-modal .ifline-icon-group').forEach(group => {
            group.addEventListener('click', (e) => {
                const btn = e.target.closest('.ifline-icon-btn');
                if (!btn) return;
                vibrate();
                // 同组其他按钮取消选中
                const wasSelected = btn.classList.contains('selected');
                group.querySelectorAll('.ifline-icon-btn').forEach(b => b.classList.remove('selected'));
                if (!wasSelected) btn.classList.add('selected');
            });
        });
        
        // 虚拟时间开关 → 显示/隐藏时间选项
        const virtualTimeToggle = document.getElementById('ifline-virtual-time-toggle');
        if (virtualTimeToggle) {
            virtualTimeToggle.addEventListener('change', () => {
                const timeOptions = document.getElementById('ifline-time-options');
                if (timeOptions) {
                    timeOptions.style.display = virtualTimeToggle.checked ? '' : 'none';
                }
            });
        }
        
        // 时间模式切换 → 日历/流逝/自定义
        document.querySelectorAll('input[name="ifline-time-mode"]').forEach(radio => {
            radio.addEventListener('change', () => {
                const calendarOpts = document.getElementById('ifline-calendar-options');
                const customOpts = document.getElementById('ifline-custom-time-options');
                if (radio.value === 'calendar') {
                    if (calendarOpts) calendarOpts.style.display = 'none';
                    if (customOpts) customOpts.style.display = 'none';
                } else if (radio.value === 'fixed') {
                    if (calendarOpts) calendarOpts.style.display = '';
                    if (customOpts) customOpts.style.display = 'none';
                } else {
                    if (calendarOpts) calendarOpts.style.display = 'none';
                    if (customOpts) customOpts.style.display = '';
                }
            });
        });

        // 【锁】顶栏锁按钮
        const lockBtn = document.getElementById('ifline-lock-btn');
        if (lockBtn) {
            lockBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                vibrate();
                this.toggleLock();
            });
        }

        // 控制面板世界观实时编辑（blur 保存 + 视觉反馈 + 空值恢复）
        const cpWorldEdit = document.getElementById('ifline-cp-world-edit');
        if (cpWorldEdit) {
            cpWorldEdit.addEventListener('blur', async (e) => {
                if (!this.currentSession || this.currentSession.reviewMode) return;
                const newVal = e.target.value.trim();
                if (!newVal) {
                    e.target.value = this.currentSession.worldSetting || '';
                    return;
                }
                if (newVal === this.currentSession.worldSetting) return;
                this.currentSession.worldSetting = newVal;
                await this.updateSession(this.currentContactId, this.currentSession.id, { worldSetting: newVal });
                this.updateAtmosphereBar();
                e.target.classList.add('ifline-cp-saved');
                setTimeout(() => e.target.classList.remove('ifline-cp-saved'), 600);
            });
        }

        // 缓存记忆区展开/折叠
        const cacheToggle = document.getElementById('ifline-cp-cache-toggle');
        if (cacheToggle) {
            cacheToggle.addEventListener('click', () => {
                vibrate();
                const list = document.getElementById('ifline-cp-cache-list');
                const arrow = cacheToggle.querySelector('.ifline-cp-cache-arrow');
                if (!list) return;
                const expanded = list.style.display !== 'none';
                list.style.display = expanded ? 'none' : '';
                if (arrow) arrow.textContent = expanded ? '▶' : '▼';
            });
        }
        // 缓存段 textarea blur 保存（事件委托 + capture）
        const cacheList = document.getElementById('ifline-cp-cache-list');
        if (cacheList) {
            cacheList.addEventListener('blur', async (e) => {
                if (e.target.classList.contains('ifline-cp-cache-item-text')) {
                    const idx = parseInt(e.target.dataset.idx);
                    await this.saveCachedMemoryEdit(idx, e.target.value, e.target);
                }
            }, true);
        }
    },
    
    // ===== 弹窗相关 =====
    
    // 显示IF线弹窗
    async showModal() {
        const modal = document.getElementById('ifline-modal');
        if (!modal) return;
        
        // 获取当前联系人ID
        this.currentContactId = ChatManager?.currentContactId;
        if (!this.currentContactId) {
            alert('请先打开聊天窗口');
            return;
        }
        
        // 渲染已有IF线列表
        await this.renderSessionList();
        
        // 重置表单
        this.resetForm();
        
        // 显示弹窗
        modal.style.display = 'flex';
    },
    
    // 隐藏IF线弹窗
    hideModal() {
        const modal = document.getElementById('ifline-modal');
        if (modal) {
            modal.style.display = 'none';
        }
    },
    
    // 重置表单
    resetForm() {
        const titleInput = document.getElementById('ifline-title-input');
        const worldInput = document.getElementById('ifline-world-input');
        const memoryFormInput = document.getElementById('ifline-memory-form-input');
        const useMemoryCheck = document.getElementById('ifline-use-memory');
        const generateMemoryCheck = document.getElementById('ifline-generate-memory');
        const autoOpeningCheck = document.getElementById('ifline-auto-opening');
        
        if (titleInput) titleInput.value = '';
        if (worldInput) worldInput.value = '';
        if (memoryFormInput) memoryFormInput.value = '';
        if (useMemoryCheck) useMemoryCheck.checked = true;
        if (generateMemoryCheck) generateMemoryCheck.checked = true;
        if (autoOpeningCheck) autoOpeningCheck.checked = false;
        
        // 重置环境字段
        const envLocation = document.getElementById('ifline-env-location');
        const envAtmosphere = document.getElementById('ifline-env-atmosphere');
        if (envLocation) envLocation.value = '';
        if (envAtmosphere) envAtmosphere.value = '';
        
        // 清除图标选中状态
        document.querySelectorAll('#ifline-modal .ifline-icon-btn.selected').forEach(btn => {
            btn.classList.remove('selected');
        });
        
        // 重置身份字段
        const identityMask = document.getElementById('ifline-identity-mask');
        const roleSwap = document.getElementById('ifline-role-swap');
        if (identityMask) identityMask.value = '';
        if (roleSwap) roleSwap.checked = false;
        
        // 重置时间字段
        const virtualTimeToggle = document.getElementById('ifline-virtual-time-toggle');
        const timeOptions = document.getElementById('ifline-time-options');
        const startDatetime = document.getElementById('ifline-start-datetime');
        const timeSpeed = document.getElementById('ifline-time-speed');
        const customSpacetime = document.getElementById('ifline-custom-spacetime');
        if (virtualTimeToggle) virtualTimeToggle.checked = false;
        if (timeOptions) timeOptions.style.display = 'none';
        if (startDatetime) startDatetime.value = '';
        if (timeSpeed) timeSpeed.value = '1';
        if (customSpacetime) customSpacetime.value = '';
        
        // 重置radio到默认
        const calendarRadio = document.querySelector('input[name="ifline-time-mode"][value="calendar"]');
        if (calendarRadio) calendarRadio.checked = true;
        
        // 重置时间子面板显示状态
        const calendarOpts = document.getElementById('ifline-calendar-options');
        const customTimeOpts = document.getElementById('ifline-custom-time-options');
        if (calendarOpts) calendarOpts.style.display = 'none';
        if (customTimeOpts) customTimeOpts.style.display = 'none';
        
        // 折叠所有details
        document.querySelectorAll('#ifline-modal .ifline-details').forEach(d => {
            d.removeAttribute('open');
        });
    },
    
    // 渲染已有IF线列表
    async renderSessionList() {
        const container = document.getElementById('ifline-session-list');
        const completedContainer = document.getElementById('ifline-completed-list');
        if (!container) return;
        
        const sessions = await this.getSessions(this.currentContactId);
        const activeSessions = sessions.filter(s => s.status === 'active');
        const completedSessions = sessions.filter(s => s.status === 'completed')
            .sort((a, b) => (b.endTime || b.createTime) - (a.endTime || a.createTime));
        
        // 渲染进行中的IF线
        if (activeSessions.length === 0) {
            container.innerHTML = `
                <div class="ifline-empty-list">
                    <span>暂无进行中的IF线</span>
                </div>
            `;
        } else {
            container.innerHTML = activeSessions.map(session => {
                const date = new Date(session.lastActiveTime || session.createTime);
                const dateStr = `${date.getMonth() + 1}/${date.getDate()}`;
                const preview = session.lastMessage ? 
                    (session.lastMessage.substring(0, 20) + (session.lastMessage.length > 20 ? '...' : '')) : 
                    '点击继续...';
                
                return `
                    <div class="ifline-session-item" data-session-id="${session.id}">
                        <div class="ifline-session-info">
                            <div class="ifline-session-title">${this.escapeHtml(session.title)}</div>
                            <div class="ifline-session-preview">${this.escapeHtml(preview)}</div>
                        </div>
                        <div class="ifline-session-meta">
                            <span class="ifline-session-date">${dateStr}</span>
                            <span class="ifline-session-count">${session.messageCount || 0}条</span>
                        </div>
                        <button class="ifline-session-continue" onclick="IFLineManager.continueSession(${session.id})">
                            继续 ▶
                        </button>
                        <button class="ifline-session-delete" onclick="event.stopPropagation(); IFLineManager.deleteSession(${session.id})">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <polyline points="3 6 5 6 21 6"></polyline>
                                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                            </svg>
                        </button>
                    </div>
                `;
            }).join('');
        }
        
        // 渲染已完成的IF线
        if (completedContainer) {
            if (completedSessions.length === 0) {
                completedContainer.innerHTML = `
                    <div class="ifline-empty-list">
                        <span>暂无已完成的IF线</span>
                    </div>
                `;
            } else {
                completedContainer.innerHTML = completedSessions.map(session => {
                    const date = new Date(session.endTime || session.createTime);
                    const dateStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
                    const summaryPreview = session.summary ?
                        (session.summary.substring(0, 30) + (session.summary.length > 30 ? '...' : '')) :
                        '无总结';
                    
                    return `
                        <div class="ifline-session-item ifline-session-completed" data-session-id="${session.id}">
                            <div class="ifline-session-info">
                                <div class="ifline-session-title">${this.escapeHtml(session.title)}</div>
                                <div class="ifline-session-preview">${this.escapeHtml(summaryPreview)}</div>
                            </div>
                            <div class="ifline-session-meta">
                                <span class="ifline-session-date">${dateStr}</span>
                                <span class="ifline-session-count">${session.messageCount || 0}条</span>
                            </div>
                            <button class="ifline-session-continue" onclick="IFLineManager.review(${session.id})">
                                回看 ▶
                            </button>
                            <button class="ifline-session-delete" onclick="event.stopPropagation(); IFLineManager.deleteSession(${session.id})">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <polyline points="3 6 5 6 21 6"></polyline>
                                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                                </svg>
                            </button>
                        </div>
                    `;
                }).join('');
            }
        }
    },
    
    // ===== 会话管理（IndexedDB） =====
    
    // 获取联系人的所有IF线会话
    async getSessions(contactId) {
        try {
            return await IFLineDB.sessions
                .where('contactId').equals(String(contactId))
                .toArray();
        } catch (e) {
            console.error('获取IF线会话列表失败:', e);
            return [];
        }
    },
    
    // 保存/更新单个会话
    async saveSession(session) {
        try {
            session.contactId = String(session.contactId);
            await IFLineDB.sessions.put(session);
        } catch (e) {
            console.error('保存IF线会话失败:', e);
        }
    },
    
    // 获取单个会话
    async getSession(contactId, sessionId) {
        try {
            const sessions = await this.getSessions(contactId);
            return sessions.find(s => s.id === sessionId);
        } catch (e) {
            console.error('获取IF线会话失败:', e);
            return null;
        }
    },
    
    // 更新会话
    async updateSession(contactId, sessionId, updates) {
        try {
            const session = await this.getSession(contactId, sessionId);
            if (session) {
                Object.assign(session, updates);
                await IFLineDB.sessions.put(session);
            }
        } catch (e) {
            console.error('更新IF线会话失败:', e);
        }
    },
    
    // ===== 活跃状态管理（IndexedDB） =====
    
    async setActiveState(contactId, sessionId) {
        try {
            await IFLineDB.activeState.put({
                contactId: String(contactId),
                sessionId: sessionId,
                enteredAt: Date.now()
            });
        } catch (e) {
            console.error('设置IF线活跃状态失败:', e);
        }
    },
    
    async getActiveState(contactId) {
        try {
            return await IFLineDB.activeState.get(String(contactId));
        } catch (e) {
            console.error('获取IF线活跃状态失败:', e);
            return null;
        }
    },
    
    async clearActiveState(contactId) {
        try {
            await IFLineDB.activeState.delete(String(contactId));
        } catch (e) {
            console.error('清除IF线活跃状态失败:', e);
        }
    },
    
    // 创建新IF线会话
    async createNewSession() {
        // 获取基础表单值
        const title = document.getElementById('ifline-title-input')?.value.trim();
        const worldSetting = document.getElementById('ifline-world-input')?.value.trim();
        const memoryForm = document.getElementById('ifline-memory-form-input')?.value.trim();
        const useMemory = document.getElementById('ifline-use-memory')?.checked ?? true;
        const generateMemory = document.getElementById('ifline-generate-memory')?.checked ?? true;
        const autoOpening = document.getElementById('ifline-auto-opening')?.checked ?? false;
        
        // 验证必填项
        if (!title) {
            alert('请输入IF线标题');
            return;
        }
        if (!worldSetting) {
            alert('请输入世界观设定');
            return;
        }
        
        // 读取场景环境
        const envLocation = document.getElementById('ifline-env-location')?.value.trim() || '';
        const envAtmosphere = document.getElementById('ifline-env-atmosphere')?.value.trim() || '';
        const weatherGroup = document.getElementById('ifline-weather-group');
        const timeOfDayGroup = document.getElementById('ifline-timeofday-group');
        const seasonGroup = document.getElementById('ifline-season-group');
        const weather = weatherGroup?.querySelector('.ifline-icon-btn.selected')?.dataset.value || '';
        const timeOfDay = timeOfDayGroup?.querySelector('.ifline-icon-btn.selected')?.dataset.value || '';
        const season = seasonGroup?.querySelector('.ifline-icon-btn.selected')?.dataset.value || '';
        
        // 读取身份设定
        const identityMask = document.getElementById('ifline-identity-mask')?.value.trim() || '';
        const roleSwap = document.getElementById('ifline-role-swap')?.checked ?? false;
        
        // 读取时间设定
        const virtualTimeEnabled = document.getElementById('ifline-virtual-time-toggle')?.checked ?? false;
        const timeMode = document.querySelector('input[name="ifline-time-mode"]:checked')?.value || 'calendar';
        const startDatetime = document.getElementById('ifline-start-datetime')?.value || '';
        const timeSpeed = parseInt(document.getElementById('ifline-time-speed')?.value) || 1;
        const customSpacetime = document.getElementById('ifline-custom-spacetime')?.value.trim() || '';
        
        // 创建会话对象
        const session = {
            id: Date.now(),
            title: title,
            worldSetting: worldSetting,
            memoryForm: memoryForm || '经历了一场沉浸式的想象游戏',
            useMemory: useMemory,
            generateMemory: generateMemory,
            autoOpening: autoOpening,
            environment: {
                location: envLocation,
                weather: weather,
                timeOfDay: timeOfDay,
                season: season,
                atmosphereText: envAtmosphere
            },
            identity: {
                mask: identityMask,
                roleSwap: roleSwap
            },
            timeConfig: {
                enabled: virtualTimeEnabled,
                mode: timeMode,
                startDatetime: startDatetime,
                timeSpeed: timeSpeed,
                customSpacetime: customSpacetime
            },
            status: 'active',
            createTime: Date.now(),
            lastActiveTime: Date.now(),
            messageCount: 0,
            lastMessage: null,
            contextLimit: 30,
            cachedMemories: [],
            lastCachedCount: 0,
            locked: false                 // 【锁】默认解锁，需手动点击锁定才会保留 IF线
        };
        
        // 保存会话到IndexedDB
        session.contactId = String(this.currentContactId);
        await this.saveSession(session);
        
        // 隐藏弹窗
        this.hideModal();
        
        // 进入IF线
        await this.enter(session);
    },
    
    // 继续已有IF线
    async continueSession(sessionId) {
        const session = await this.getSession(this.currentContactId, sessionId);
        if (!session) {
            alert('IF线不存在');
            return;
        }
        
        // 隐藏弹窗
        this.hideModal();
        
        // 进入IF线
        await this.enter(session);
    },
    
    // 删除IF线会话
    async deleteSession(sessionId) {
        if (!confirm('确定要删除这条IF线吗？\n删除后无法恢复。')) {
            return;
        }
        
        // 从IndexedDB删除会话
        try {
            await IFLineDB.sessions.delete(sessionId);
        } catch (e) {
            console.error('删除IF线会话失败:', e);
        }
        
        // 删除消息数据
        await IFLineDB.messages.where('sessionId').equals(sessionId).delete();
        
        // 重新渲染列表
        await this.renderSessionList();
        
        vibrate();
    },
    
    // ===== 进入/退出IF线 =====
    
    // 进入IF线
    async enter(session) {
        // 保存当前滚动位置
        const chatMessages = document.getElementById('chat-messages');
        if (chatMessages) {
            this.mainScrollPosition = chatMessages.scrollTop;
        }
        
        // 更新状态
        this.isActive = true;
        this.currentSession = session;
        // 【串聊根治】内存路由表立即同步（必须在任何 await 之前，避免 IDB 写入期间
        // 到达的 AI 回包/proactive 因 activeRoutes 未就绪而误路由到主聊天）
        this.activeRoutes[String(this.currentContactId)] = session.id;

        // 重置主聊天的时间戳追踪（防止IF线虚拟时间污染主聊天）
        if (typeof ChatManager !== 'undefined') ChatManager._lastMessageTimestamp = 0;

        // 保存当前活跃状态到IndexedDB
        await this.setActiveState(this.currentContactId, session.id);

        // 显示IF线UI
        this.showIFLineUI();
        
        // 加载IF线消息
        await this.loadMessages();

        // 【修 Bug4】进入 IF 线时以 IF session 状态强制覆盖主聊天残留卡片
        if (typeof ChatManager !== 'undefined') {
            if (session.offlineState?.isOffline) {
                ChatManager.currentMeetingMode = 'offline';
                ChatManager.currentOfflineLocation = session.offlineState.location;
                ChatManager.offlineStartTime = session.offlineState.startTime;
                await ChatManager.showOfflineCardUI();
                const locationDiv = document.getElementById('offline-location');
                if (locationDiv) {
                    locationDiv.textContent = `📍 ${session.offlineState.location || '见面中'}`;
                }
                // 【修】IF线线下 → 显示悬浮手机（与主聊天线下行为一致）
                if (typeof FloatingPhoneManager !== 'undefined') FloatingPhoneManager.show();
            } else {
                ChatManager.currentMeetingMode = 'online';
                ChatManager.currentOfflineLocation = null;
                ChatManager.offlineStartTime = null;
                if (typeof ChatManager.updateOfflineModeUI === 'function') {
                    await ChatManager.updateOfflineModeUI(false);
                }
                ChatManager.hideOfflineCardUI();
                // 【修】IF线线上 → 隐藏悬浮手机（防止主聊天线下状态残留）
                if (typeof FloatingPhoneManager !== 'undefined') FloatingPhoneManager.hide();
            }
        }

        // 如果是新IF线且开启自动开场
        const messages = await IFLineDB.messages.where('sessionId').equals(session.id).toArray();
        if (messages.length === 0 && session.autoOpening) {
            await this.generateOpening();
        }
        
        // 更新最后活跃时间
        await this.updateSession(this.currentContactId, session.id, {
            lastActiveTime: Date.now()
        });
    },
    
    // 暂时离开IF线（不结束，用于返回上级页面时）
    async pause() {
        if (!this.isActive) return;

        // 更新最后活跃时间
        if (this.currentSession) {
            await this.updateSession(this.currentContactId, this.currentSession.id, {
                lastActiveTime: Date.now()
            });
        }

        // 【锁】未锁定状态下退出 → 清 activeState 和 activeRoutes
        // 注意：activeRoutes 清掉不会让 in-flight AI 串聊，因为 getAiReply 启动时已快照到 aiInflightRoutes
        // locked !== true 涵盖：false（用户解锁）+ undefined（老 session 默认解锁）
        if (this.currentSession && this.currentSession.locked !== true) {
            await this.clearActiveState(this.currentContactId);
            delete this.activeRoutes[String(this.currentContactId)];
        }

        // 隐藏IF线UI
        this.hideIFLineUI();

        // 重置状态（锁定时保留 activeState/activeRoutes，下次打开聊天时会恢复）
        this.isActive = false;
    },
    
    // 恢复IF线（重新打开聊天时）
    async restore() {
        const activeState = await this.getActiveState(this.currentContactId);
        if (!activeState) return false;
        
        const { sessionId } = activeState;
        const session = await this.getSession(this.currentContactId, sessionId);
        
        if (!session || session.status !== 'active') {
            // 清除无效的活跃标记
            await this.clearActiveState(this.currentContactId);
            // 【串聊根治】同步清内存路由表，防止异常残留导致后续 AI 写入归档 session
            delete this.activeRoutes[String(this.currentContactId)];
            return false;
        }

        // 恢复IF线
        this.isActive = true;
        this.currentSession = session;
        // 【串聊根治】内存路由表同步
        this.activeRoutes[String(this.currentContactId)] = session.id;

        // 重置主聊天的时间戳追踪（防止IF线虚拟时间污染主聊天）
        if (typeof ChatManager !== 'undefined') ChatManager._lastMessageTimestamp = 0;
        
        this.showIFLineUI();
        await this.loadMessages();
        
        // 【修 Bug4】恢复 IF 线时同步线下卡片：以 IF session 状态为准，覆盖主聊天 restoreOfflineState 已渲染的卡片
        if (typeof ChatManager !== 'undefined') {
            if (session.offlineState?.isOffline) {
                ChatManager.currentMeetingMode = 'offline';
                ChatManager.currentOfflineLocation = session.offlineState.location;
                ChatManager.offlineStartTime = session.offlineState.startTime;
                await ChatManager.showOfflineCardUI();
                const locationDiv = document.getElementById('offline-location');
                if (locationDiv) {
                    locationDiv.textContent = `📍 ${session.offlineState.location || '见面中'}`;
                }
                // 【修】IF线线下 → 显示悬浮手机（与主聊天线下行为一致）
                if (typeof FloatingPhoneManager !== 'undefined') FloatingPhoneManager.show();
            } else {
                ChatManager.currentMeetingMode = 'online';
                ChatManager.currentOfflineLocation = null;
                ChatManager.offlineStartTime = null;
                if (typeof ChatManager.updateOfflineModeUI === 'function') {
                    await ChatManager.updateOfflineModeUI(false);
                }
                ChatManager.hideOfflineCardUI();
                // 【修】IF线线上 → 隐藏悬浮手机（防止主聊天线下状态残留）
                if (typeof FloatingPhoneManager !== 'undefined') FloatingPhoneManager.hide();
            }
        }
        
        return true;
    },
    
    // 更新IF线session的线下状态（与主聊天DB隔离）
    async updateSessionOfflineState(offlineState) {
        if (!this.currentSession) return;
        await this.updateSession(this.currentContactId, this.currentSession.id, {
            offlineState: offlineState
        });
    },
    
    // 结束IF线
    async finish() {
        if (!this.currentSession) return;
        
        const session = this.currentSession;
        
        // 先标记会话为已完成（确保即使后续步骤失败，状态也已更新）
        await this.updateSession(this.currentContactId, session.id, {
            status: 'completed',
            endTime: Date.now()
        });
        
        let summary = '';
        
        if (session.generateMemory) {
            // 显示进度UI
            this.showFinishProgress();
            
            try {
                // 步骤1: 生成总结
                this.updateFinishProgress('step1', 'loading');
                summary = await this.generateSummary();
                this.updateFinishProgress('step1', 'done');
                
                // 更新summary到session
                await this.updateSession(this.currentContactId, session.id, { summary });
                
                // 步骤2: 生成长期记忆
                this.updateFinishProgress('step2', 'loading');
                const memoryOk = await this.generateMemory(session, summary);
                
                if (!memoryOk) {
                    this.updateFinishProgress('step2', 'failed');
                    const retry = confirm('记忆总结生成失败，是否重试？\n\n选择"取消"将跳过记忆生成。');
                    if (retry) {
                        this.updateFinishProgress('step2', 'loading');
                        const retryOk = await this.generateMemory(session, summary);
                        this.updateFinishProgress('step2', retryOk ? 'done' : 'failed');
                        if (!retryOk) {
                            alert('记忆生成仍然失败，已跳过。');
                        }
                    }
                } else {
                    this.updateFinishProgress('step2', 'done');
                }
                
                await new Promise(r => setTimeout(r, 500));
            } catch (error) {
                console.error('IF线结束流程出错:', error);
            }
            
            this.hideFinishProgress();
        }
        
        // 发送IF线卡片到主聊天
        await this.sendCard(session, summary);
        
        // 清理状态
        await this.clearActiveState(this.currentContactId);
        delete this.activeRoutes[String(this.currentContactId)];   // 【串聊根治】路由表同步清除
        this.hideIFLineUI();
        this.isActive = false;
        this.currentSession = null;
        await this.reloadMainChat();
    },
    
    // 重新加载主聊天消息
    async reloadMainChat() {
        const chatMessages = document.getElementById('chat-messages');
        if (!chatMessages || !this.currentContactId) return;
        
        // 重置时间戳追踪（防止IF线虚拟时间戳污染主聊天）
        if (typeof ChatManager !== 'undefined') ChatManager._lastMessageTimestamp = 0;
        
        try {
            // 无条件清空DOM（确保IF线消息不残留）
            chatMessages.innerHTML = '';
            
            // ★ 并行：消息查询 + 预加载渲染上下文（避免每条消息都走兼容路径 preload）
            const [messages, renderCtx] = await Promise.all([
                ChatDBHelper.getMessagesWithLimit(this.currentContactId, 200),
                ChatDBHelper.preloadRenderContext(this.currentContactId)
            ]);
            if (messages.length > 0) {
                const fragment = document.createDocumentFragment();
                for (const msgData of messages) {
                    try {
                        const el = ChatDBHelper.createMessageElement(msgData, renderCtx);
                        if (el) fragment.appendChild(el);
                    } catch (e) {
                        console.error('主聊天消息渲染失败:', e);
                    }
                }
                chatMessages.appendChild(fragment);
            } else {
                // 主聊天无消息时显示日期（与openChat行为一致）
                const now = typeof VirtualCalendar !== 'undefined' ? VirtualCalendar.getCurrentDate() : new Date();
                const dateText = typeof ChatManager !== 'undefined' ? ChatManager.formatTimestamp(now) : '';
                if (dateText) {
                    chatMessages.innerHTML = `<div class="chat-date">${dateText}</div>`;
                }
            }
            
            // 应用字体大小（使用per-contact字体设置，与主聊天一致）
            if (typeof ChatManager !== 'undefined' && ChatManager.applyAllFontSettings) {
                await ChatManager.applyAllFontSettings();
            }
            
            // 恢复滚动位置
            chatMessages.scrollTop = this.mainScrollPosition;
            
            // 重新绑定聊天点击委托
            if (typeof ChatManager !== 'undefined' && ChatManager.setupChatClickDelegation) {
                ChatManager.setupChatClickDelegation();
            }
            
            // 恢复主聊天的线下状态（防止IF线数据残留在线下卡片上）
            if (typeof ChatManager !== 'undefined' && ChatManager.restoreOfflineState) {
                await ChatManager.restoreOfflineState(this.currentContactId);
            }
        } catch (e) {
            console.error('重新加载主聊天失败:', e);
        }
    },
    
    // 显示结束确认弹窗
    async showFinishConfirm() {
        if (!this.currentSession) return;
        
        // 获取统计信息
        const messages = await IFLineDB.messages.where('sessionId').equals(this.currentSession.id).toArray();
        const messageCount = messages.length;
        const duration = Math.round((Date.now() - this.currentSession.createTime) / 60000);
        
        const confirmed = confirm(
            `确认结束这条IF线吗？\n\n` +
            `📊 共进行了 ${messageCount} 条消息\n` +
            `⏱️ 持续 ${duration} 分钟\n\n` +
            `结束后将生成IF线回忆卡片`
        );
        
        if (confirmed) {
            await this.finish();
        }
    },
    
    // ===== UI =====
    
    // 显示IF线UI
    showIFLineUI() {
        // 显示IF标签（灰色 ·if线 文本）
        const badge = document.getElementById('ifline-badge');
        if (badge) {
            badge.style.display = 'inline';
            badge.textContent = '·if线';
        }

        // 【锁】显示锁按钮并同步状态
        const lockBtn = document.getElementById('ifline-lock-btn');
        if (lockBtn) {
            lockBtn.style.display = 'inline-flex';
            this.updateLockBtnState();
        }

        // 显示氛围条
        const atmosphereBar = document.getElementById('ifline-atmosphere-bar');
        if (atmosphereBar && this.currentSession) {
            atmosphereBar.style.display = 'flex';
            this.updateAtmosphereBar();
        }

        // 隐藏IF线按钮（已经在IF线中了）
        const iflineBtn = document.getElementById('ifline-btn');
        const iflinePopupBtn = document.querySelector('[data-func="ifline"]');
        if (iflineBtn) iflineBtn.style.display = 'none';
        if (iflinePopupBtn) iflinePopupBtn.style.display = 'none';
    },
    
    // 隐藏IF线UI
    hideIFLineUI() {
        // 隐藏IF标签
        const badge = document.getElementById('ifline-badge');
        if (badge) {
            badge.style.display = 'none';
        }

        // 【锁】隐藏锁按钮
        const lockBtn = document.getElementById('ifline-lock-btn');
        if (lockBtn) {
            lockBtn.style.display = 'none';
        }

        // 隐藏氛围条
        const atmosphereBar = document.getElementById('ifline-atmosphere-bar');
        if (atmosphereBar) {
            atmosphereBar.style.display = 'none';
        }

        // 显示IF线按钮
        const iflineBtn = document.getElementById('ifline-btn');
        const iflinePopupBtn = document.querySelector('[data-func="ifline"]');
        if (iflineBtn) iflineBtn.style.display = 'flex';
        if (iflinePopupBtn) iflinePopupBtn.style.display = 'flex';
    },
    
    // 更新氛围条内容
    updateAtmosphereBar() {
        const bar = document.getElementById('ifline-atmosphere-bar');
        if (!bar || !this.currentSession) return;
        
        const s = this.currentSession;
        const env = s.environment || {};
        const parts = [];
        
        // 时间图标
        if (env.timeOfDay) parts.push(env.timeOfDay);
        // 天气图标
        if (env.weather) parts.push(env.weather);
        // 季节图标
        if (env.season) parts.push(env.season);
        // 地点
        if (env.location) parts.push(env.location);
        // 自定义氛围文本
        if (env.atmosphereText) parts.push(env.atmosphereText);
        
        const textEl = bar.querySelector('.ifline-atmosphere-text');
        if (textEl) {
            textEl.textContent = parts.length > 0 ? parts.join(' · ') : (s.title || 'IF线');
        }
    },
    
    // 显示控制面板
    showControlPanel() {
        const panel = document.getElementById('ifline-control-panel');
        if (!panel || !this.currentSession) return;
        
        // 填充当前会话信息
        const s = this.currentSession;
        
        // 标题
        const titleEl = panel.querySelector('.ifline-cp-title');
        if (titleEl) titleEl.textContent = s.title;
        
        // 世界观
        const worldEl = panel.querySelector('#ifline-cp-world-edit');
        if (worldEl) {
            worldEl.value = s.worldSetting || '';
            worldEl.disabled = !!s.reviewMode;
        }
        
        // 消息数
        const countEl = panel.querySelector('.ifline-cp-count');
        if (countEl) countEl.textContent = `${s.messageCount || 0}条消息`;
        
        // 时长
        const durationMin = Math.round((Date.now() - s.createTime) / 60000);
        const durationEl = panel.querySelector('.ifline-cp-duration');
        if (durationEl) durationEl.textContent = `${durationMin}分钟`;
        
        // 上下文条数
        const contextInput = panel.querySelector('#ifline-cp-context-limit');
        if (contextInput) contextInput.value = s.contextLimit || 30;
        
        // 缓存记忆按钮（回看模式隐藏）
        const cacheBtn = panel.querySelector('#ifline-cp-cache-memory');
        if (cacheBtn) {
            cacheBtn.style.display = s.reviewMode ? 'none' : '';
            cacheBtn.textContent = '缓存当前记忆';
            cacheBtn.disabled = false;
        }
        
        // 设置区（回看模式隐藏）
        const settingsDiv = panel.querySelector('.ifline-cp-settings');
        if (settingsDiv) settingsDiv.style.display = s.reviewMode ? 'none' : '';
        
        // 缓存记忆区（可展开/编辑）
        this.renderCacheSection();
        
        // 根据模式显示/隐藏按钮
        const endBtn = panel.querySelector('#ifline-cp-end-btn');
        const reviewCloseBtn = panel.querySelector('#ifline-cp-review-close');
        if (s.reviewMode) {
            if (endBtn) endBtn.style.display = 'none';
            if (reviewCloseBtn) reviewCloseBtn.style.display = '';
        } else {
            if (endBtn) endBtn.style.display = '';
            if (reviewCloseBtn) reviewCloseBtn.style.display = 'none';
        }
        
        panel.style.display = 'flex';
    },
    
    // 隐藏控制面板
    hideControlPanel() {
        const panel = document.getElementById('ifline-control-panel');
        if (panel) panel.style.display = 'none';
    },
    
    // 显示结束进度UI
    showFinishProgress() {
        let progressEl = document.getElementById('ifline-finish-progress');
        if (!progressEl) {
            progressEl = document.createElement('div');
            progressEl.id = 'ifline-finish-progress';
            progressEl.className = 'modal-overlay ifline-control-panel-overlay';
            progressEl.style.display = 'flex';
            progressEl.innerHTML = `
                <div class="ifline-cp-dialog">
                    <div class="ifline-cp-header">
                        <span class="ifline-cp-label">正在结束...</span>
                    </div>
                    <div class="ifline-cp-body">
                        <div class="ifline-finish-step" id="ifline-fp-step1">
                            <span class="ifline-fp-icon">○</span>
                            <span>生成总结</span>
                        </div>
                        <div class="ifline-finish-step" id="ifline-fp-step2">
                            <span class="ifline-fp-icon">○</span>
                            <span>生成长期记忆</span>
                        </div>
                    </div>
                </div>
            `;
            document.getElementById('chat-window')?.appendChild(progressEl);
        }
        progressEl.style.display = 'flex';
    },
    
    // 更新结束进度
    updateFinishProgress(stepId, status) {
        const stepEl = document.getElementById(`ifline-fp-${stepId}`);
        if (!stepEl) return;
        const icon = stepEl.querySelector('.ifline-fp-icon');
        if (!icon) return;
        if (status === 'loading') { icon.textContent = '◌'; icon.style.animation = 'ifline-spin 1s linear infinite'; }
        else if (status === 'done') { icon.textContent = '✓'; icon.style.animation = ''; icon.style.color = '#4CAF50'; }
        else if (status === 'failed') { icon.textContent = '✗'; icon.style.animation = ''; icon.style.color = '#f44336'; }
    },
    
    // 隐藏结束进度
    hideFinishProgress() {
        const el = document.getElementById('ifline-finish-progress');
        if (el) el.remove();
    },
    
    // ===== 消息处理 =====
    
    // 加载IF线消息（分页200条，复用主聊天的 createMessageElement 渲染）
    async loadMessages() {
        if (!this.currentSession) return;
        
        const chatMessages = document.getElementById('chat-messages');
        if (!chatMessages) return;
        
        // 清空消息区
        chatMessages.innerHTML = '';

        // ★ 并行：IF线消息查询 + 预加载渲染上下文（用主聊天 contactId）
        const [allMessages, renderCtx] = await Promise.all([
            IFLineDB.messages
                .where('sessionId')
                .equals(this.currentSession.id)
                .sortBy('fullTimestamp'),
            ChatDBHelper.preloadRenderContext(this.currentContactId)
        ]);

        const PAGE_LIMIT = 200;
        const totalCount = allMessages.length;
        
        // 如果没有消息，显示提示
        if (totalCount === 0) {
            chatMessages.innerHTML = `
                <div class="ifline-start-hint">
                    <div class="hint-icon">──</div>
                    <div class="hint-text">IF线已开启</div>
                    <div class="hint-subtext">开始你的平行故事吧</div>
                </div>
            `;
            return;
        }
        
        // 只取最近 PAGE_LIMIT 条
        const messages = totalCount > PAGE_LIMIT ? allMessages.slice(-PAGE_LIMIT) : allMessages;
        
        const fragment = document.createDocumentFragment();
        
        // 如果有更早的消息被折叠，显示折叠提示
        if (totalCount > PAGE_LIMIT) {
            const collapseDiv = document.createElement('div');
            collapseDiv.className = 'ifline-collapsed-hint';
            collapseDiv.textContent = `── 已折叠 ${totalCount - PAGE_LIMIT} 条更早的消息 ──`;
            collapseDiv.addEventListener('click', () => {
                vibrate();
                this.loadAllMessages();
            });
            fragment.appendChild(collapseDiv);
        }
        
        // 使用 createMessageElement 逐条渲染（与主聊天完全一致；同步使用预加载 ctx）
        for (const msgData of messages) {
            try {
                const el = ChatDBHelper.createMessageElement(msgData, renderCtx);
                if (el) {
                    fragment.appendChild(el);
                }
            } catch (e) {
                console.error('IF线消息渲染失败:', e, msgData);
            }
        }
        chatMessages.appendChild(fragment);
        
        // 应用字体大小（使用per-contact字体设置，与主聊天一致）
        if (typeof ChatManager !== 'undefined' && ChatManager.applyAllFontSettings) {
            await ChatManager.applyAllFontSettings();
        }
        
        // 滚动到底部
        chatMessages.scrollTop = chatMessages.scrollHeight;
        
        // 重新绑定聊天点击委托
        if (typeof ChatManager !== 'undefined' && ChatManager.setupChatClickDelegation) {
            ChatManager.setupChatClickDelegation();
        }
    },
    
    // 加载全部IF线消息（点击折叠提示时调用）
    async loadAllMessages() {
        if (!this.currentSession) return;
        
        const chatMessages = document.getElementById('chat-messages');
        if (!chatMessages) return;
        
        chatMessages.innerHTML = '';

        // ★ 并行：IF线消息查询 + 预加载渲染上下文
        const [allMessages, renderCtx] = await Promise.all([
            IFLineDB.messages
                .where('sessionId')
                .equals(this.currentSession.id)
                .sortBy('fullTimestamp'),
            ChatDBHelper.preloadRenderContext(this.currentContactId)
        ]);

        const fragment = document.createDocumentFragment();
        for (const msgData of allMessages) {
            try {
                const el = ChatDBHelper.createMessageElement(msgData, renderCtx);
                if (el) fragment.appendChild(el);
            } catch (e) {
                console.error('IF线消息渲染失败:', e, msgData);
            }
        }
        chatMessages.appendChild(fragment);
        
        // 应用字体大小（使用per-contact字体设置，与主聊天一致）
        if (typeof ChatManager !== 'undefined' && ChatManager.applyAllFontSettings) {
            await ChatManager.applyAllFontSettings();
        }
        
        chatMessages.scrollTop = chatMessages.scrollHeight;
        
        if (typeof ChatManager !== 'undefined' && ChatManager.setupChatClickDelegation) {
            ChatManager.setupChatClickDelegation();
        }
    },
    
    // 保存IF线消息（简化版 —— 用于内部生成的消息，如开场白）
    async saveMessage(message) {
        if (!this.currentSession) return;
        
        let now = this.getCurrentTimestamp();
        // 【排序错位根治】IF线虚拟时间(尤其 fixed 过去时空)可能小于本 session 已有最大值，
        // 直接作 fullTimestamp 会令重进后排到最上方。这里仅把"排序键"钳为单调（复合索引
        // O(log n) 取 session 最大值）；显示/AI 时间感知另由 getIFLineTime / getIFLineCurrentDate
        // 独立计算，不受影响。开场白(空 session)_ifMax=0 → 行为不变。
        {
            const _intended = message.fullTimestamp || now;
            try {
                const _last = await IFLineDB.messages
                    .where('[sessionId+fullTimestamp]')
                    .between([this.currentSession.id, 0], [this.currentSession.id, Infinity])
                    .reverse().first();
                const _ifMax = (_last && typeof _last.fullTimestamp === 'number') ? _last.fullTimestamp : 0;
                now = (_ifMax > 0 && _intended <= _ifMax) ? _ifMax + 1 : _intended;
            } catch (e) {
                now = _intended;
            }
        }
        const msgData = {
            sessionId: this.currentSession.id,
            contactId: String(this.currentContactId),
            type: message.isUser ? 'sent' : 'received',
            messageType: message.type || 'text',
            content: message.content || '',
            fullTimestamp: now,
            timestamp: '',
            isDate: false,
            nickname: '',
            avatar: '',
            isRecalled: false,
            recalledBy: '',
            originalContent: '',
            quotedText: '',
            meetingMode: message.meetingMode || 'online',
            image: message.image || '',
            voiceText: message.voiceText || '',
            voiceDuration: message.voiceDuration || '',
        };
        
        // 保存到数据库
        await IFLineDB.messages.put(msgData);
        
        // 更新会话统计
        await this.updateSessionStats();
    },
    
    // 从DOM元素保存IF线消息（完整版 —— 与主聊天同源数据提取）
    async saveMessageFromElement(contactId, element) {
        if (!this.currentSession) return;

        // 移除"IF线已开启"提示（首条消息到达时自动清除）
        const hint = document.querySelector('.ifline-start-hint');
        if (hint) hint.remove();

        // 复用主聊天的数据提取逻辑，确保所有消息类型数据完整
        const msgData = ChatDBHelper.extractMessageData(contactId, element);

        // 附加IF线会话ID
        msgData.sessionId = this.currentSession.id;

        // 保存到IF线数据库
        await IFLineDB.messages.put(msgData);

        // 更新会话统计
        await this.updateSessionStats();
    },

    // 【串聊根治】按 sessionId 直接写入（不依赖 currentSession，给 addMessage 兜底用）
    async saveMessageFromElementBySession(sessionId, contactId, element) {
        if (!sessionId || !element) return;
        try {
            // 仅当目标会话就是当前显示的会话时才清掉"IF线已开启"提示
            if (this.currentSession?.id === sessionId) {
                const hint = document.querySelector('.ifline-start-hint');
                if (hint) hint.remove();
            }
            const msgData = ChatDBHelper.extractMessageData(contactId, element);
            msgData.sessionId = sessionId;
            await IFLineDB.messages.put(msgData);
            // 仅当目标会话仍是当前会话时刷新统计（updateSessionStats 内部按 currentSession.id 查询）
            if (this.currentSession?.id === sessionId) {
                await this.updateSessionStats();
            }
        } catch (e) {
            console.error('[IF线] saveMessageFromElementBySession 失败:', e);
        }
    },
    
    // 更新会话统计信息
    async updateSessionStats() {
        if (!this.currentSession) return;
        try {
            const allMessages = await IFLineDB.messages
                .where('sessionId').equals(this.currentSession.id)
                .toArray();
            // 只统计非日期分隔符的消息
            const contentMessages = allMessages.filter(m => !m.isDate);
            const lastMsg = contentMessages[contentMessages.length - 1];
            
            // 同步更新内存中的会话对象（修复控制面板显示0的问题）
            this.currentSession.messageCount = contentMessages.length;
            this.currentSession.lastMessage = lastMsg?.content || '';
            
            await this.updateSession(this.currentContactId, this.currentSession.id, {
                messageCount: contentMessages.length,
                lastMessage: lastMsg?.content || '',
                lastActiveTime: Date.now()
            });
        } catch (e) {
            console.error('更新IF线会话统计失败:', e);
        }
    },
    
    // 缓存当前IF线记忆（增量总结）
    async cacheCurrentMemory() {
        if (!this.currentSession) return;
        
        const cacheBtn = document.getElementById('ifline-cp-cache-memory');
        if (cacheBtn) { cacheBtn.textContent = '生成中...'; cacheBtn.disabled = true; }
        
        try {
            const session = this.currentSession;
            const lastCached = session.lastCachedCount || 0;
            
            const allMessages = await IFLineDB.messages
                .where('sessionId').equals(session.id)
                .sortBy('fullTimestamp');
            const contentMessages = allMessages.filter(m => !m.isDate);
            const currentCount = contentMessages.length;
            
            if (currentCount <= lastCached) {
                alert('没有新的未缓存消息');
                if (cacheBtn) { cacheBtn.textContent = '缓存当前记忆'; cacheBtn.disabled = false; }
                return;
            }
            
            const newMessages = contentMessages.slice(lastCached);
            const dialogText = newMessages
                .map(m => `${m.type === 'sent' ? '[用户]' : '[AI角色]'}: ${m.content}`)
                .join('\n')
                .substring(0, 3000);
            
            const prompt = `请为以下对话片段生成一段简洁的记忆摘要（100字以内）。
要求：
1. 用"我"指代AI角色，用"对方"指代用户
2. 只记录对话中实际发生的事实，不要主观推测
3. 保留重要的具体细节（地点、承诺、关键事件等）
4. 客观描述，不添加任何编造内容

场景设定：${session.worldSetting}

第${lastCached + 1}条 ~ 第${currentCount}条对话：
${dialogText}

直接输出摘要文本，不要加任何格式标记。`;
            
            const response = await this.callAI(prompt);
            
            if (!response) {
                alert('缓存记忆生成失败，请重试');
                if (cacheBtn) { cacheBtn.textContent = '缓存当前记忆'; cacheBtn.disabled = false; }
                return;
            }
            
            const cachedMemories = session.cachedMemories || [];
            cachedMemories.push({
                index: cachedMemories.length,
                fromCount: lastCached + 1,
                toCount: currentCount,
                summary: response.trim(),
                timestamp: Date.now()
            });
            
            session.cachedMemories = cachedMemories;
            session.lastCachedCount = currentCount;
            
            await this.updateSession(this.currentContactId, session.id, {
                cachedMemories: cachedMemories,
                lastCachedCount: currentCount
            });
            
            if (cacheBtn) {
                cacheBtn.textContent = '已缓存 ✓';
                setTimeout(() => { cacheBtn.textContent = '缓存当前记忆'; cacheBtn.disabled = false; }, 2000);
            }
            const cacheCountEl = document.querySelector('.ifline-cp-cache-count');
            if (cacheCountEl) {
                cacheCountEl.textContent = `已缓存 ${cachedMemories.length} 段记忆`;
                cacheCountEl.style.display = '';
            }
            
        } catch (error) {
            alert('缓存记忆失败，请重试');
            if (cacheBtn) { cacheBtn.textContent = '缓存当前记忆'; cacheBtn.disabled = false; }
        }
    },
    
    // ===== 内容生成 =====
    
    // 生成开场白
    async generateOpening() {
        if (!this.currentSession) return;
        
        const session = this.currentSession;
        
        // 显示typing指示器
        if (typeof ChatManager !== 'undefined') {
            ChatManager.showTypingIndicator?.();
        }
        
        try {
            // 构建环境描述
            const env = session.environment || {};
            const envText = this.buildEnvDescription(env);
            const envSection = envText ? `\n场景环境：\n${envText}\n` : '';
            
            // 角色互换说明
            const roleSwapNote = session.identity?.roleSwap ?
                '\n注意：本次IF线视角互换，你现在扮演的是【对方(用户)人设】中描述的角色。请以该角色的身份和口吻开场。\n' : '';
            
            const prompt = `你现在要开始一段IF线对话。

场景设定：
${session.worldSetting}
${envSection}${roleSwapNote}
请直接用角色的口吻，说出进入这个场景后的第一句话。
- 自然切入场景${envText ? '，体现环境氛围' : ''}
- 不要解释这是什么
- 直接开始扮演
- 50字以内`;

            // 调用AI
            const response = await this.callAI(prompt);
            
            // 隐藏typing指示器
            if (typeof ChatManager !== 'undefined') {
                ChatManager.hideTypingIndicator?.();
            }
            
            if (response) {
                // 保存AI消息
                await this.saveMessage({
                    type: 'text',
                    content: response,
                    isUser: false
                });
                
                // 重新加载消息
                await this.loadMessages();
            }
        } catch (error) {
            console.error('生成开场白失败:', error);
            if (typeof ChatManager !== 'undefined') {
                ChatManager.hideTypingIndicator?.();
            }
        }
    },
    
    // 生成IF线总结
    async generateSummary() {
        if (!this.currentSession) return '';
        
        const session = this.currentSession;
        const cachedMemories = session.cachedMemories || [];
        const lastCached = session.lastCachedCount || 0;
        
        // 获取所有非日期消息
        const allMessages = await IFLineDB.messages
            .where('sessionId').equals(session.id)
            .sortBy('fullTimestamp');
        const contentMessages = allMessages.filter(m => !m.isDate);
        
        if (contentMessages.length === 0) return '一段短暂的相遇...';
        
        // 构建输入：缓存摘要 + 未缓存原文
        let inputText = '';
        
        if (cachedMemories.length > 0) {
            inputText += '【已总结的前半段记忆】\n';
            cachedMemories.forEach(mem => {
                inputText += `[第${mem.fromCount}-${mem.toCount}条] ${mem.summary}\n`;
            });
            inputText += '\n';
        }
        
        const uncachedMessages = contentMessages.slice(lastCached);
        if (uncachedMessages.length > 0) {
            inputText += '【未总结的对话】\n';
            inputText += uncachedMessages
                .map(m => `${m.type === 'sent' ? '[用户]' : '[AI角色]'}: ${m.content}`)
                .join('\n')
                .substring(0, 2000);
        }
        
        const env = session.environment || {};
        const envParts = [env.location, env.weather, env.timeOfDay, env.season].filter(Boolean);
        const envBrief = envParts.length > 0 ? `\n场景环境：${envParts.join('、')}` : '';
        
        const prompt = `请为以下IF线对话生成一段简短总结（50字以内），要求：
1. 客观概括主要事件和结果
2. 用第三人称视角
3. 不要添加主观评价

IF线标题：${session.title}
场景设定：${session.worldSetting}${envBrief}

${inputText}`;
        
        const response = await this.callAI(prompt);
        return response || '一段平行世界的故事...';
    },
    
    // 生成长期记忆（写入 AppDB.memories）
    async generateMemory(session, summary) {
        if (!session || !this.currentContactId) return false;
        
        try {
            const cachedMemories = session.cachedMemories || [];
            const lastCached = session.lastCachedCount || 0;
            
            // 获取所有非日期消息
            const allMessages = await IFLineDB.messages
                .where('sessionId').equals(session.id)
                .sortBy('fullTimestamp');
            const contentMessages = allMessages.filter(m => !m.isDate);
            if (contentMessages.length === 0) return false;
            
            // 构建输入：缓存摘要 + 未缓存原文
            let dialogSection = '';
            
            if (cachedMemories.length > 0) {
                dialogSection += '【已缓存的阶段记忆】\n';
                cachedMemories.forEach(mem => {
                    dialogSection += `[第${mem.fromCount}-${mem.toCount}条] ${mem.summary}\n`;
                });
                dialogSection += '\n';
            }
            
            const uncachedMessages = contentMessages.slice(lastCached);
            if (uncachedMessages.length > 0) {
                dialogSection += '【未缓存的对话原文】\n';
                dialogSection += uncachedMessages
                    .map(m => `${m.type === 'sent' ? '[用户]' : '[AI角色]'}: ${m.content}`)
                    .join('\n')
                    .substring(0, 3000);
            }
            
            // 环境简述
            const env = session.environment || {};
            const envParts = [env.location, env.weather, env.timeOfDay, env.season].filter(Boolean);
            const envBrief = envParts.length > 0 ? `\n场景环境：${envParts.join('、')}` : '';
            
            const userPrompt = `# 对话记录
以下对话是以「${session.memoryForm}」的形式进行的。
记忆形式：${session.memoryForm}

场景设定：${session.worldSetting}${envBrief}
${summary ? '总结：' + summary : ''}

${dialogSection}

请根据以上内容生成一条记忆。
重要规则：
1. 在summary中，以「${session.memoryForm}」的形式描述这段经历
2. 不要说"在IF线中"或"在平行世界中"
3. 例如记忆形式是"一起玩了沉浸式剧本杀游戏"，那summary应该类似"今天和对方玩了沉浸式剧本杀游戏，在游戏中..."
4. 严格遵循系统提示中的人称规范：用"我"指代AI角色，用"对方"指代用户
5. 只记录实际发生的事实，不要编造或主观推测`;
            
            const systemPrompt = await window.getRemotePrompt('auto_summary');
            
            // 直接调用 callAIAPI 并锁定温度 0.3（结构化JSON需要低温度）
            let response;
            if (typeof callAIAPI === 'function') {
                response = await callAIAPI(userPrompt, [], null, systemPrompt, 0.3);
            } else {
                response = await this.callAI(userPrompt, systemPrompt);
            }
            if (!response) {
                return false;
            }
            
            // 解析JSON
            let memoryData;
            try {
                memoryData = JSON.parse(response);
            } catch {
                const jsonMatch = response.match(/\{[\s\S]*\}/);
                if (jsonMatch) {
                    memoryData = JSON.parse(jsonMatch[0]);
                } else {
                    return false;
                }
            }
            
            // 兼容嵌套格式（T1.2）和旧平面格式
            const ep = memoryData.episodic || memoryData;
            
            // 写入 AppDB.memories（使用本地日期，避免 UTC 跨天偏移）
            const virtualDate = (typeof VirtualCalendar !== 'undefined') ?
                VirtualCalendar.getCurrentDate() : new Date();
            const dateStr = `${virtualDate.getFullYear()}-${String(virtualDate.getMonth()+1).padStart(2,'0')}-${String(virtualDate.getDate()).padStart(2,'0')}`;
            
            const memoryRecord = {
                contactId: String(this.currentContactId),
                date: dateStr,
                timeSpan: ep.timeSpan || '未知',
                summary: ep.summary || summary || session.memoryForm,
                keywords: ep.keywords || [],
                entities: ep.entities || [],
                importance: ep.importance ?? 5,
                mainTopic: ep.mainTopic || 'IF线',
                emotionalTone: ep.emotionalTone || '',
                emotionalIntensity: ep.emotionalIntensity ?? 0,
                tags: [...new Set([...(ep.tags || []), 'IF线'])],
                relationshipImpact: ep.relationshipImpact ?? 0,
                partnerReaction: ep.partnerReaction || '',
                myReaction: ep.myReaction || '',
                unspoken: ep.unspoken || '',
                sensoryDetails: ep.sensoryDetails || '',
                emotionalSnapshot: memoryData.emotional_snapshot || null,
                coreWorthy: memoryData.core_nomination?.worthy || false,
                coreReason: memoryData.core_nomination?.reason || '',
                messageCount: contentMessages.length,
                timestamp: virtualDate.getTime(),
                source: 'ifline',
                iflineSessionId: session.id,
                iflineTitle: session.title,
                memoryForm: session.memoryForm,
                stability: window.MemoryMigration?.calculateInitialStability?.({
                    importance: ep.importance ?? 5,
                    emotionalIntensity: ep.emotionalIntensity ?? 0,
                    messageCount: contentMessages.length,
                    relationshipImpact: ep.relationshipImpact ?? 0,
                    tags: [...new Set([...(ep.tags || []), 'IF线'])]
                }) ?? 5,
                recallCount: 0,
                lastRecallTime: null,
                archived: false,
                corrections: [],
                reconsolidationLog: []
            };
            
            const newMemoryId = await AppDB.memories.add(memoryRecord);

            // [T7.7 原则] IF 线记忆永远只属于情节分类，不写入 semantic_memories / core_memories
            // 原 semantic_extractions / T6.5 conflict / core_nomination 写入逻辑已移除
            void newMemoryId;

            return true;
        } catch (error) {
            return false;
        }
    },
    
    // ===== 卡片 =====
    
    // 发送IF线卡片到主聊天
    async sendCard(session, summary) {
        if (!session) return;
        
        try {
            // 获取消息统计
            const allMessages = await IFLineDB.messages.where('sessionId').equals(session.id).toArray();
            const messageCount = allMessages.filter(m => !m.isDate).length;
            const duration = Math.round((Date.now() - session.createTime) / 60000);
            const endTime = Date.now();
            
            // 直接构建完整的 msgData 对象写入 ChatDB（绕过DOM，因为卡片此时不在页面上）
            const msgData = {
                contactId: String(this.currentContactId),
                type: 'received',
                messageType: 'ifline_card',
                content: JSON.stringify({
                    sessionId: session.id,
                    title: session.title,
                    summary: summary,
                    messageCount: messageCount,
                    duration: duration,
                    createTime: session.createTime,
                    endTime: endTime
                }),
                fullTimestamp: endTime,
                timestamp: '',
                isDate: false,
                nickname: '',
                avatar: '',
                isRecalled: false,
                recalledBy: '',
                originalContent: '',
                quotedText: '',
                meetingMode: 'online'
            };
            
            await ChatDB.messages.put(msgData);
        } catch (e) {
        }
    },
    
    // ===== 辅助方法 =====
    
    // 调用AI（可选自定义系统提示）
    async callAI(prompt, systemContent) {
        // 复用全局 callAIAPI 函数
        if (typeof callAIAPI === 'function') {
            try {
                return await callAIAPI(prompt, [], null, systemContent || '你是一个角色扮演助手。');
            } catch (e) {
                console.error('AI调用失败:', e);
                return null;
            }
        }
        return null;
    },
    
    // 获取IF线当前时间（统一提供Date、时间戳、模式信息）
    getIFLineCurrentDate() {
        const tc = this.currentSession?.timeConfig;
        
        // 未启用虚拟时间 → 跟随VirtualCalendar/真实时间
        if (!tc?.enabled) {
            const d = typeof VirtualCalendar !== 'undefined' ? VirtualCalendar.getCurrentDate() : new Date();
            return { date: d, timestamp: d.getTime(), mode: 'normal' };
        }
        
        switch (tc.mode) {
            case 'calendar': {
                const vd = typeof VirtualCalendar !== 'undefined' ? VirtualCalendar.getCurrentDate() : new Date();
                return { date: vd, timestamp: vd.getTime(), mode: 'calendar' };
            }
            case 'fixed': {
                const start = new Date(tc.startDatetime);
                if (isNaN(start.getTime())) {
                    return { date: new Date(), timestamp: Date.now(), mode: 'normal' };
                }
                const realElapsed = Date.now() - this.currentSession.createTime;
                const virtualElapsed = realElapsed * (tc.timeSpeed || 1);
                const ifTime = new Date(start.getTime() + virtualElapsed);
                return { date: ifTime, timestamp: ifTime.getTime(), mode: 'fixed' };
            }
            case 'custom': {
                // 自定义时空 — 无具体时间点，用真实时间保证排序
                return { 
                    date: new Date(),
                    timestamp: Date.now(),
                    mode: 'custom',
                    displayText: tc.customSpacetime || '未知时空'
                };
            }
            default:
                return { date: new Date(), timestamp: Date.now(), mode: 'normal' };
        }
    },

    // 获取当前时间戳（数字型毫秒值，与ChatDB格式一致）
    getCurrentTimestamp() {
        if (this.isActive && this.currentSession) {
            return this.getIFLineCurrentDate().timestamp;
        }
        const now = typeof VirtualCalendar !== 'undefined' ? 
            VirtualCalendar.getCurrentDate() : new Date();
        return now.getTime();
    },
    
    // HTML转义
    escapeHtml(str) {
        if (!str) return '';
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    },
    
    // ===== 提示词注入 =====
    
    // 获取IF线虚拟时间字符串
    getIFLineTime() {
        const tc = this.currentSession?.timeConfig;
        if (!tc?.enabled) return '';
        
        const fmt = {
            year: 'numeric', month: 'long', day: 'numeric',
            weekday: 'long', hour: '2-digit', minute: '2-digit'
        };
        
        switch (tc.mode) {
            case 'calendar': {
                const vd = (typeof VirtualCalendar !== 'undefined') ?
                    VirtualCalendar.getCurrentDate() : new Date();
                return vd.toLocaleString('zh-CN', fmt);
            }
            case 'fixed': {
                const start = new Date(tc.startDatetime);
                if (isNaN(start.getTime())) return tc.startDatetime || '';
                const elapsed = (Date.now() - this.currentSession.createTime) * (tc.timeSpeed || 1);
                const ifTime = new Date(start.getTime() + elapsed);
                return ifTime.toLocaleString('zh-CN', fmt);
            }
            case 'custom':
                return tc.customSpacetime || '未知时空';
            default:
                return '';
        }
    },
    
    // 构建环境描述文本（供 getContextPrompt 和 generateOpening 共用）
    buildEnvDescription(env) {
        if (!env) return '';
        const parts = [];
        if (env.weather) parts.push(env.weather);
        if (env.timeOfDay) parts.push(env.timeOfDay);
        if (env.season) parts.push(env.season);
        if (env.location) parts.push('📍' + env.location);
        
        let text = '';
        if (parts.length > 0) text += parts.join(' · ');
        if (env.atmosphereText) {
            if (text) text += '\n';
            text += '氛围：' + env.atmosphereText;
        }
        return text;
    },
    
    // 获取IF线上下文（用于注入到系统提示词）
    getContextPrompt() {
        if (!this.isActive || !this.currentSession) return '';
        if (this.currentSession.reviewMode) return '';

        const s = this.currentSession;
        const env = s.environment || {};
        const identity = s.identity || {};
        const tc = s.timeConfig || {};

        let prompt = '\n\n═══════════════════════════════════════\n【IF线·平行世界模式】\n═══════════════════════════════════════\n';

        // 【优先级规则】明确列出本段覆盖的上方主线标签
        prompt += `\n【优先级规则】\n本段是当前对话的最高级设定。本段内容与下列上方标签内容冲突时，以本段为准：\n- 【你们的回忆】\n- 【你们的关系】\n- 【背景信息】\n- 【⚠️核心世界观 · 必须严格遵守】\n`;

        // 【本IF线的边界】禁止把主线事件/关系/共同记忆带入
        prompt += `\n【本IF线的边界】\n本IF线与上方主线对话相互独立。\n- 上方【你们的回忆】中记录的事件、对话、关系状态不属于本IF线。在本IF线中不作为已发生事件引用。\n- 上方【你们的关系】描述的关系阶段不属于本IF线。本IF线的关系状态由【场景设定】和本IF线对话历史决定。\n- 不使用"我们之前说过/做过/经历过 X"这类句式，除非 X 发生在本IF线的对话历史中。\n`;

        // 【保留项】明确哪些上方内容仍生效
        prompt += `\n【保留项】\n以下来自上方主系统提示的内容在本IF线中保留：\n- 角色基础设定（性格、说话方式、背景）\n- 输出格式（JSON 字段、特殊消息格式、引用/撤回/红包/转账/手机交互等）\n除非下方【IF线身份覆盖】或【IF线角色互换】明确改写。\n`;

        // 1. 场景设定（始终显示）
        prompt += `\n【场景设定】\n${s.worldSetting}\n`;

        // 2. 场景环境（任一字段有值时显示）
        const envText = this.buildEnvDescription(env);
        if (envText) {
            prompt += `\n【场景环境】\n${envText}\n`;
        }

        // 3. 身份覆盖（identity.mask 非空时显示）
        if (identity.mask) {
            prompt += `\n【IF线身份覆盖】\n在此IF线中，对方(用户)的身份变更为：${identity.mask}\n此身份覆盖上方人设中对对方身份的描述。\n`;
        }

        // 4. 角色互换（identity.roleSwap 为 true 时显示）
        if (identity.roleSwap) {
            prompt += `\n【IF线角色互换】\n本次IF线的视角已互换：\n- 上方【你的人设】描述的角色 → 由用户扮演\n- 上方【对方人设】描述的角色 → 由你(AI)扮演\n回复时使用【对方人设】的身份、性格、说话方式。\n用户发来的消息视为以【你的人设】中角色的身份说的话。\n上方【你们的回忆】和【背景信息】中的内容仍有效，但角色对调理解。\n`;
        }

        // 5. 虚拟时间（timeConfig.enabled 为 true 时显示）
        if (tc.enabled) {
            if (tc.mode === 'custom') {
                // 自定义时空：让AI自动合理化，不插具体时间
                prompt += `\n【IF线时空设定】\n当前时空状态：${tc.customSpacetime || '未知时空'}\n这是本IF线的世界观设定，作为事实处理。\n不对此表示惊讶或质疑，在这个时空状态下展开对话。\n例如"永恒的白昼"意味着这个世界一直是白天；"时空静止"意味着时间流动极慢或凝固但意识和对话仍在进行。\n自行合理化这种时空状态下的生活细节。\n（以此为准，忽略上方其他时间信息。）\n`;
            } else {
                // calendar / fixed 模式：给出具体时间
                const timeInfo = this.getIFLineCurrentDate();
                const timeStr = timeInfo.date.toLocaleString('zh-CN', {
                    year: 'numeric', month: 'long', day: 'numeric',
                    weekday: 'long', hour: '2-digit', minute: '2-digit'
                });
                const speedNote = (tc.mode === 'fixed' && tc.timeSpeed && tc.timeSpeed !== 1) ?
                    `\n时间流速：${tc.timeSpeed}倍（现实中的1分钟=故事中的${tc.timeSpeed}分钟）` : '';
                prompt += `\n【IF线时间】\n当前时间：${timeStr}${speedNote}\n（以此为准，忽略上方其他时间信息。）\n`;
            }
        }

        // 6. 记忆使用规则（分 useMemory=true / false 两支）
        if (s.useMemory === false) {
            // 代码层已阻断【你们的回忆】注入，此处为防御性二次声明
            prompt += `\n【IF线记忆设定】（useMemory=off）\n本IF线不使用长期记忆。\n仅基于本IF线【场景设定】和下方对话历史回复。\n`;
        } else {
            // 核心新增：useMemory=on 时给出可机械执行的边界判定
            prompt += `\n【IF线记忆使用规则】（useMemory=on）\n上方【你们的回忆】中的内容按下列规则处理：\n- 描述"角色长期属性"（例：角色喜欢 X / 角色童年经历 Y / 角色性格 Z）→ 可参考，用于保持角色一致性\n- 描述"已发生事件或当前进展"（例：上周做了 X / 我们现在是 Y 关系 / 之前发生了 Z）→ 不带入本IF线\n判定方法：信息描述的是"角色是什么样的人"→ 可参考；信息描述的是"发生了什么事/现在状态是什么"→ 不带入。\n`;
        }

        // 6.5 IF线缓存记忆（有缓存时注入，让AI保持剧情连贯）
        const cached = s.cachedMemories || [];
        if (cached.length > 0) {
            prompt += `\n【IF线剧情记忆】（本IF线已发生事件摘要）\n以下事件发生在本IF线中，回复时保持连贯：\n`;
            cached.forEach(mem => {
                prompt += `[第${mem.fromCount}-${mem.toCount}条] ${mem.summary}\n`;
            });
        }

        // 7. 执行确认（末尾 recency 强化）
        prompt += `\n═══════════════════════════════════════\n【执行确认】\n- 当前对话场景 = 本段【场景设定】描述的场景\n- 当前关系状态 = 由本IF线对话历史决定\n- 上方【你们的回忆】【你们的关系】中描述的事件、关系阶段、剧情进展 = 不属于本IF线，不带入\n- 角色性格、说话方式、输出格式 = 与上方主系统提示一致\n基于本【IF线】回复。\n═══════════════════════════════════════\n`;

        return prompt;
    },
    
    // ===== 回看功能 =====
    
    // 回看已完成的IF线
    async review(sessionId) {
        // 先关闭弹窗（从归档列表点击时弹窗还开着）
        this.hideModal();
        
        const session = await this.getSession(this.currentContactId, sessionId);
        if (!session) {
            alert('IF线不存在');
            return;
        }
        
        // 保存当前滚动位置
        const chatMessages = document.getElementById('chat-messages');
        if (chatMessages) {
            this.mainScrollPosition = chatMessages.scrollTop;
        }
        
        // 进入回看模式（只读）
        this.isActive = true;
        this.currentSession = { ...session, reviewMode: true };
        
        // 显示回看UI
        this.showReviewUI();
        
        // 加载消息
        await this.loadMessages();
    },
    
    // 显示回看UI
    showReviewUI() {
        // 显示IF标签（回看模式）
        const badge = document.getElementById('ifline-badge');
        if (badge) {
            badge.style.display = 'inline';
            badge.textContent = '·if线回看';
        }

        // 【锁】回看模式不显示锁按钮（防御性，与语义契约对齐）
        const lockBtn = document.getElementById('ifline-lock-btn');
        if (lockBtn) lockBtn.style.display = 'none';

        // 显示氛围条
        const atmosphereBar = document.getElementById('ifline-atmosphere-bar');
        if (atmosphereBar && this.currentSession) {
            atmosphereBar.style.display = 'flex';
            this.updateAtmosphereBar();
        }
        
        // 隐藏IF线功能按钮
        const iflineBtn = document.getElementById('ifline-btn');
        const iflinePopupBtn = document.querySelector('[data-func="ifline"]');
        if (iflineBtn) iflineBtn.style.display = 'none';
        if (iflinePopupBtn) iflinePopupBtn.style.display = 'none';
        
        // 隐藏聊天输入区域（回看模式不可发送）
        const chatInputContainer = document.querySelector('#chat-page .chat-input-container');
        if (chatInputContainer) chatInputContainer.style.display = 'none';
    },
    
    // 关闭回看
    async closeReview() {
        this.isActive = false;
        this.currentSession = null;
        // 防御性清理：review() 不写 activeRoutes，正常情况下 key 不存在，delete 不存在的 key 是 no-op
        if (this.currentContactId) {
            delete this.activeRoutes[String(this.currentContactId)];
        }
        this.hideIFLineUI();

        // 恢复IF标签文本
        const badge = document.getElementById('ifline-badge');
        if (badge) {
            badge.textContent = '·if线';
        }

        // 恢复聊天输入区域
        const chatInputContainer = document.querySelector('#chat-page .chat-input-container');
        if (chatInputContainer) chatInputContainer.style.display = '';

        // 重新加载主聊天
        await this.reloadMainChat();
    },

    // 【锁】切换锁定状态
    async toggleLock() {
        if (!this.currentSession || this.currentSession.reviewMode) return;
        const newLocked = !this.currentSession.locked;
        this.currentSession.locked = newLocked;
        await this.updateSession(this.currentContactId, this.currentSession.id, { locked: newLocked });
        this.updateLockBtnState();
    },

    // 【锁】同步锁按钮的 DOM 显示
    updateLockBtnState() {
        const btn = document.getElementById('ifline-lock-btn');
        if (!btn) return;
        const locked = !!this.currentSession?.locked;
        btn.classList.toggle('locked', locked);
        btn.title = locked
            ? '已锁定IF线（点击解锁，解锁后退出聊天将回到主聊天）'
            : '已解锁（退出后回到主聊天，点击重新锁定）';
    },

    // 渲染缓存记忆区（可展开/编辑）
    renderCacheSection() {
        const section = document.getElementById('ifline-cp-cache-section');
        const countEl = section?.querySelector('.ifline-cp-cache-count');
        const listEl = document.getElementById('ifline-cp-cache-list');
        if (!section || !listEl) return;
        const cached = this.currentSession?.cachedMemories || [];
        if (cached.length === 0) {
            section.style.display = 'none';
            return;
        }
        section.style.display = '';
        if (countEl) countEl.textContent = `已缓存 ${cached.length} 段记忆（点击展开/折叠）`;
        const isReview = !!this.currentSession?.reviewMode;
        listEl.innerHTML = cached.map((mem, idx) => `
            <div class="ifline-cp-cache-item" data-idx="${idx}">
                <div class="ifline-cp-cache-item-header">
                    <span class="ifline-cp-cache-item-range">第 ${idx + 1} 段（消息 ${mem.fromCount}-${mem.toCount}）</span>
                    <span class="ifline-cp-cache-item-time">${new Date(mem.timestamp).toLocaleString('zh-CN', {month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit'})}</span>
                </div>
                <textarea class="ifline-cp-cache-item-text" data-idx="${idx}" ${isReview ? 'readonly' : ''}>${this.escapeHtml(mem.summary)}</textarea>
            </div>
        `).join('');
    },

    // 缓存段编辑保存（空值恢复 + 视觉反馈）
    async saveCachedMemoryEdit(idx, newSummary, textareaEl) {
        if (!this.currentSession || this.currentSession.reviewMode) return;
        const cached = this.currentSession.cachedMemories || [];
        if (idx < 0 || idx >= cached.length) return;
        const trimmed = String(newSummary || '').trim();
        if (!trimmed) {
            if (textareaEl) textareaEl.value = cached[idx].summary || '';
            return;
        }
        if (cached[idx].summary === trimmed) return;
        cached[idx].summary = trimmed;
        cached[idx].editedAt = Date.now();
        this.currentSession.cachedMemories = cached;
        await this.updateSession(this.currentContactId, this.currentSession.id, { cachedMemories: cached });
        if (textareaEl) {
            textareaEl.classList.add('ifline-cp-saved');
            setTimeout(() => textareaEl.classList.remove('ifline-cp-saved'), 600);
        }
    }
};

// 导出到全局
window.IFLineManager = IFLineManager;
window.IFLineDB = IFLineDB;
window.IFLineDBReady = IFLineDBReady;
window.DexieIFLineDB = DexieIFLineDB;  // 保留 Dexie 版本用于迁移
