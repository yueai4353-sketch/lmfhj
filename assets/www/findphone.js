// findphone.js
// 查手机 App - 查看AI角色手机的多维度内容
// 依赖：database.js (AppDB), wechat.js (buildFullAIContext), script.js (callAIAPI, NavigationManager, vibrate, VirtualCalendar)

const CheckPhoneManager = {
    // === 状态属性 ===
    currentContactId: null,    // 当前正在查的联系人ID
    currentTab: 'check',       // 当前Tab: 'check' | 'logs'
    isUnlocked: false,         // 当前手机是否已解锁
    riskPercent: 0,            // 被发现风险百分比 (0-100)
    riskTimer: null,           // 风险递增定时器
    passcodeInput: '',         // 当前已输入的密码字符串
    currentPasscode: null,     // AI生成的正确密码
    currentHint: null,         // AI生成的密码提示
    attempts: 0,               // 当前密码尝试次数
    currentDimension: null,    // 当前打开的维度
    currentSettingsType: null, // 当前设置子项

    // ===================== 初始化 =====================

    init() {
        this.bindEvents();
        console.log('[CheckPhoneManager] 初始化完成');
    },

    // ===================== 事件绑定 =====================

    bindEvents() {
        // 1. Tab 切换（事件委托在 .fp-tabs 上）
        const tabsContainer = document.querySelector('.fp-tabs');
        if (tabsContainer) {
            tabsContainer.addEventListener('click', (e) => {
                const tab = e.target.closest('.fp-tab');
                if (tab && tab.dataset.fpTab) {
                    vibrate();
                    this.switchTab(tab.dataset.fpTab);
                }
            });
        }

        // 2. 联系人列表点击（事件委托在 #fp-tab-body 上）
        const tabBody = document.getElementById('fp-tab-body');
        if (tabBody) {
            tabBody.addEventListener('click', (e) => {
                const contactItem = e.target.closest('.fp-contact-item');
                if (contactItem && contactItem.dataset.contactId) {
                    vibrate();
                    this.startUnlock(contactItem.dataset.contactId);
                }
            });
        }

        // 3. 数字键盘点击（事件委托在 #fp-numpad 上）
        const numpad = document.getElementById('fp-numpad');
        if (numpad) {
            numpad.addEventListener('click', (e) => {
                const btn = e.target.closest('.fp-numpad-btn');
                if (!btn) return;
                vibrate();
                if (btn.dataset.num !== undefined) {
                    this.handleNumInput(btn.dataset.num);
                } else if (btn.dataset.action === 'delete') {
                    this.handleNumDelete();
                }
            });
        }

        // 4. 桌面 App 图标点击（事件委托在 .fp-app-grid 上）
        const appGrid = document.querySelector('.fp-app-grid');
        if (appGrid) {
            appGrid.addEventListener('click', (e) => {
                const appItem = e.target.closest('.fp-app-item');
                if (appItem && appItem.dataset.fpApp) {
                    vibrate();
                    this.openDimension(appItem.dataset.fpApp);
                }
            });
        }

        // 5. 设置列表点击（事件委托在 .fp-settings-list 上）
        document.querySelector('.fp-settings-list')?.addEventListener('click', (e) => {
            const item = e.target.closest('.fp-settings-item');
            if (item && item.dataset.settings) {
                vibrate();
                this.openSettingsDetail(item.dataset.settings);
            }
        });

        // 6. 桌面返回按钮
        document.getElementById('fp-desktop-back')?.addEventListener('click', () => {
            vibrate();
            NavigationManager.clear();
            NavigationManager.navigate('findphone');
        });

        // 7. 刷新按钮
        const refreshBtn = document.getElementById('fp-refresh-btn');
        if (refreshBtn) {
            refreshBtn.addEventListener('click', () => {
                vibrate();
                this.generateContent('full');
            });
        }

        // 8. 强制解锁面板按钮
        document.getElementById('fp-force-bypass')?.addEventListener('click', () => {
            vibrate();
            this.forceBypass();
        });
        document.getElementById('fp-force-retry')?.addEventListener('click', () => {
            vibrate();
            this.hideForcePanel();
        });
        document.getElementById('fp-force-quit')?.addEventListener('click', () => {
            vibrate();
            this.hideForcePanel();
            document.querySelector('#fp-unlock .back-btn')?.click();
        });

        // 9. 详情页展开/折叠（事件委托在 fp-detail-body 上）
        const detailBody = document.getElementById('fp-detail-body');
        if (detailBody) {
            detailBody.addEventListener('click', (e) => {
                // 9-0. 相册真图点击放大（复用聊天图片查看器 window.openImageViewer；长按生图由 195 行 capture 抑制 click，互不冲突）
                const albumImg = e.target.closest && e.target.closest('.fp-album-photo');
                if (albumImg && albumImg.src && typeof window.openImageViewer === 'function') {
                    window.openImageViewer(albumImg.src);
                    return;
                }

                // 9a. 日记展开/折叠
                const diaryToggle = e.target.closest('.fp-diary-toggle');
                if (diaryToggle) {
                    const content = diaryToggle.previousElementSibling;
                    if (!content) return;
                    const collapsed = content.classList.toggle('fp-diary-collapsed');
                    diaryToggle.textContent = collapsed ? '展开全文 ▾' : '收起 ▴';
                    return;
                }

                // 9b. 通用展开/折叠（搜索结果、浏览摘要、收藏备注、通话摘要）
                const expandToggle = e.target.closest('.fp-expand-toggle');
                if (expandToggle) {
                    const detail = expandToggle.nextElementSibling;
                    if (!detail || !detail.classList.contains('fp-expand-detail')) return;
                    const hidden = detail.style.display === 'none';
                    detail.style.display = hidden ? '' : 'none';
                    expandToggle.classList.toggle('fp-expanded', hidden);
                    vibrate();
                    return;
                }

                // 9c. 收藏夹文件夹折叠/展开
                const folderToggle = e.target.closest('.fp-folder-toggle');
                if (folderToggle) {
                    const folderContent = folderToggle.nextElementSibling;
                    if (!folderContent) return;
                    const hidden = folderContent.style.display === 'none';
                    folderContent.style.display = hidden ? '' : 'none';
                    const arrow = folderToggle.querySelector('.fp-folder-arrow');
                    if (arrow) arrow.textContent = hidden ? '▼' : '▶';
                    vibrate();
                    return;
                }
            });

            // 9d. 长按删除（事件委托）
            let _lpTimer = null, _lpFired = false, _lpX = 0, _lpY = 0, _lpLastTouch = 0;
            const _lpClear = () => { if (_lpTimer) { clearTimeout(_lpTimer); _lpTimer = null; } };
            const _lpMarkTouch = () => { _lpLastTouch = Date.now(); };
            const _lpStart = (e) => {
                if (e.type !== 'touchstart' && Date.now() - _lpLastTouch < 700) return; // 忽略触摸后合成的鼠标事件
                const rec = e.target && e.target.closest && e.target.closest('[data-fp-id]');
                if (!rec) return;
                const pt = (e.touches && e.touches[0]) ? e.touches[0] : e;
                _lpX = pt.clientX; _lpY = pt.clientY;
                _lpFired = false;
                _lpClear();
                _lpTimer = setTimeout(() => {
                    _lpTimer = null;
                    _lpFired = true;
                    if (typeof vibrate === 'function') vibrate();
                    this.showRecordActionMenu(rec);
                }, 500);
            };
            const _lpMove = (e) => {
                if (!_lpTimer) return;
                const pt = (e.touches && e.touches[0]) ? e.touches[0] : e;
                if (Math.abs(pt.clientX - _lpX) > 10 || Math.abs(pt.clientY - _lpY) > 10) _lpClear();
            };
            detailBody.addEventListener('touchstart', _lpMarkTouch, { passive: true });
            detailBody.addEventListener('touchmove', _lpMarkTouch, { passive: true });
            detailBody.addEventListener('touchend', _lpMarkTouch, { passive: true });
            detailBody.addEventListener('touchcancel', _lpMarkTouch, { passive: true });
            detailBody.addEventListener('touchstart', _lpStart, { passive: true });
            detailBody.addEventListener('mousedown', _lpStart);
            detailBody.addEventListener('touchmove', _lpMove, { passive: true });
            detailBody.addEventListener('mousemove', _lpMove);
            ['touchend', 'touchcancel', 'mouseup', 'mouseleave'].forEach(ev =>
                detailBody.addEventListener(ev, _lpClear, { passive: true }));
            // 长按触发后抑制紧随的 click（capture 阶段，先于展开/翻译处理）
            detailBody.addEventListener('click', (e) => {
                if (_lpFired) { _lpFired = false; e.stopPropagation(); e.preventDefault(); }
            }, true);
        }
    },

    // ===================== Tab 切换 =====================

    switchTab(tab) {
        this.currentTab = tab;

        // 更新 Tab 高亮
        document.querySelectorAll('.fp-tab').forEach(t => {
            t.classList.toggle('active', t.dataset.fpTab === tab);
        });

        // 渲染对应内容
        if (tab === 'check') {
            this.renderContactList();
        } else {
            this.renderCheckLogs();
        }
    },

    // ===================== 联系人列表（查TA手机） =====================

    async renderContactList() {
        const tabBody = document.getElementById('fp-tab-body');
        if (!tabBody) return;

        // 从 AppDB.contacts 获取所有非删除联系人
        const contacts = await AppDB.contacts.toArray();
        const validContacts = contacts.filter(c => !c.isDeleted);

        if (validContacts.length === 0) {
            tabBody.innerHTML = `
                <div class="fp-empty">
                    <div class="fp-empty-icon">📱</div>
                    <div class="fp-empty-text">还没有联系人<br>去微信添加好友后再来</div>
                </div>`;
            return;
        }

        // 渲染联系人列表
        let html = '';
        for (const contact of validContacts) {
            const profile = await AppDB.phoneProfiles.get(contact.id);
            const avatar = this.getContactAvatar(contact);
            const statusText = profile && profile.lastChecked
                ? `上次查看: ${this.formatTime(profile.lastChecked)}`
                : '从未查看';

            html += `
                <div class="fp-contact-item" data-contact-id="${contact.id}">
                    <div class="fp-contact-avatar">${avatar}</div>
                    <div class="fp-contact-info">
                        <div class="fp-contact-name">${contact.nickname || contact.name}</div>
                        <div class="fp-contact-status">${statusText}</div>
                    </div>
                    <div class="fp-contact-arrow">›</div>
                </div>`;
        }

        tabBody.innerHTML = html;
    },

    // ===================== 被查记录（TA查我的） =====================

    async renderCheckLogs() {
        const tabBody = document.getElementById('fp-tab-body');
        if (!tabBody) return;

        // 查询 direction === 'incoming' 的记录（TA 查我手机）
        const logs = await AppDB.phoneCheckLogs
            .where('direction').equals('incoming')
            .toArray();

        // 按时间倒序
        logs.sort((a, b) => b.timestamp - a.timestamp);

        if (logs.length === 0) {
            tabBody.innerHTML = `
                <div class="fp-empty">
                    <div class="fp-empty-icon">🔒</div>
                    <div class="fp-empty-text">还没有人查过你的手机</div>
                </div>`;
            return;
        }

        let html = '';
        for (const log of logs) {
            const contact = await AppDB.contacts.get(log.contactId);
            if (!contact) continue;

            const avatar = this.getContactAvatar(contact);
            const discovered = log.wasDiscovered
                ? '<div class="fp-log-discovered">被你发现了</div>'
                : '';

            html += `
                <div class="fp-log-item">
                    <div class="fp-log-header">
                        <div class="fp-log-who">
                            <div class="fp-log-avatar">${avatar}</div>
                            <span class="fp-log-name">${contact.nickname || contact.name}</span>
                        </div>
                        <span class="fp-log-time">${this.formatTime(log.timestamp)}</span>
                    </div>
                    <div class="fp-log-detail">${log.summary || '查看了你的手机'}</div>
                    ${discovered}
                </div>`;
        }

        tabBody.innerHTML = html;
    },

    // ===================== 解锁页 =====================

    async startUnlock(contactId) {
        this.currentContactId = parseInt(contactId) || contactId;
        this.isUnlocked = false;
        this.passcodeInput = '';
        this.attempts = 0;
        this.hideForcePanel();

        // 停止之前的风险计时器（如果有）
        this.stopRiskTimer();

        // 获取联系人信息
        const contact = await AppDB.contacts.get(this.currentContactId);
        if (!contact) return;

        // 设置解锁页头像和名字
        const avatarEl = document.getElementById('fp-unlock-avatar');
        const nameEl = document.getElementById('fp-unlock-name');
        const hintEl = document.getElementById('fp-unlock-hint');
        const dotsEl = document.getElementById('fp-passcode-dots');
        const attemptsEl = document.getElementById('fp-attempts');

        if (avatarEl) avatarEl.innerHTML = this.getContactAvatar(contact);
        if (nameEl) nameEl.textContent = contact.nickname || contact.name;
        if (hintEl) {
            hintEl.textContent = '正在生成密码...';
            hintEl.classList.remove('fp-hint-error');
        }
        if (dotsEl) {
            dotsEl.querySelectorAll('.fp-dot').forEach(d => d.classList.remove('fp-dot-filled'));
        }
        if (attemptsEl) attemptsEl.textContent = '';

        // 导航到解锁页
        NavigationManager.navigate('fp-unlock');

        // 生成或获取缓存的密码
        await this.generatePasscode(this.currentContactId);
    },

    // ===================== AI 生成密码 =====================

    async generatePasscode(contactId) {
        const hintEl = document.getElementById('fp-unlock-hint');

        // 1. 先检查缓存（密码长期有效，不再每日过期）
        const profile = await AppDB.phoneProfiles.get(contactId);
        if (profile && profile.passcode) {
            this.currentPasscode = profile.passcode;
            this.currentHint = profile.hint;
            if (hintEl) hintEl.textContent = profile.hint || '请输入4位密码';
            return;
        }

        // 2. 无缓存或已过期 → 调用 AI 生成
        try {
            const contact = await AppDB.contacts.get(contactId);
            const persona = contact?.persona || {};

            // 使用 buildFullAIContext 获取完整上下文
            const fullContext = window.buildFullAIContext
                ? await window.buildFullAIContext(persona, contactId, [], { memoryMode: 'generation' })
                : null;

            if (!fullContext) {
                // buildFullAIContext 不可用或 persona 为空，使用随机密码
                this.currentPasscode = String(Math.floor(1000 + Math.random() * 9000));
                this.currentHint = '请输入4位密码';
                if (hintEl) hintEl.textContent = this.currentHint;
                return;
            }

            const systemPrompt = `你是一个手机密码生成器。根据以下人设信息，生成一个符合该角色习惯的4位数字手机密码，以及一个简短的密码提示。

角色信息：
${fullContext.aiPersonaInfo}

${fullContext.worldbookContent ? '背景知识：\n' + fullContext.worldbookContent : ''}

${fullContext.memoryContent ? '记忆：\n' + fullContext.memoryContent : ''}

要求：
1. 密码应该与角色的生日、纪念日、幸运数字等有关联
2. 提示语应该是角色风格的，简短自然，不超过15个字
3. 严格只返回JSON格式，不要任何多余文字

返回格式：{"passcode":"XXXX","hint":"提示内容"}`;

            const response = await window.callAIAPI('请生成手机密码', [], null, systemPrompt, 0.3);

            // 解析 JSON 响应
            let parsed;
            try {
                parsed = JSON.parse(response);
            } catch {
                // 尝试从响应中提取 JSON
                const match = response.match(/\{[^}]+\}/);
                if (match) {
                    parsed = JSON.parse(match[0]);
                }
            }

            if (parsed && parsed.passcode && /^\d{4}$/.test(parsed.passcode)) {
                this.currentPasscode = parsed.passcode;
                this.currentHint = parsed.hint || '请输入4位密码';
            } else {
                // AI 返回格式异常，用随机密码
                this.currentPasscode = String(Math.floor(1000 + Math.random() * 9000));
                this.currentHint = '请输入4位密码';
            }

            // 3. 缓存到 phoneProfiles（展开保留已有字段）
            await AppDB.phoneProfiles.put({
                ...(profile || {}),
                contactId: contactId,
                passcode: this.currentPasscode,
                hint: this.currentHint,
                generatedAt: Date.now()
            });

        } catch (err) {
            console.error('[CheckPhone] 生成密码失败:', err);
            // 降级：随机密码
            this.currentPasscode = String(Math.floor(1000 + Math.random() * 9000));
            this.currentHint = '请输入4位密码';
        }

        if (hintEl) hintEl.textContent = this.currentHint;
    },

    // ===================== 数字键盘交互 =====================

    handleNumInput(num) {
        if (this.passcodeInput.length >= 4) return;

        this.passcodeInput += num;

        // 更新密码点 UI
        const dots = document.querySelectorAll('#fp-passcode-dots .fp-dot');
        dots.forEach((dot, i) => {
            dot.classList.toggle('fp-dot-filled', i < this.passcodeInput.length);
        });

        // 输满4位自动验证
        if (this.passcodeInput.length === 4) {
            setTimeout(() => this.checkPasscode(), 200);
        }
    },

    handleNumDelete() {
        if (this.passcodeInput.length === 0) return;

        this.passcodeInput = this.passcodeInput.slice(0, -1);

        // 更新密码点 UI
        const dots = document.querySelectorAll('#fp-passcode-dots .fp-dot');
        dots.forEach((dot, i) => {
            dot.classList.toggle('fp-dot-filled', i < this.passcodeInput.length);
        });
    },

    // ===================== 密码验证 =====================

    async checkPasscode() {
        this.attempts++;
        const hintEl = document.getElementById('fp-unlock-hint');
        const dotsEl = document.getElementById('fp-passcode-dots');
        const attemptsEl = document.getElementById('fp-attempts');

        if (this.passcodeInput === this.currentPasscode) {
            // ✅ 密码正确
            this.isUnlocked = true;

            // 更新 phoneProfiles
            const profile = await AppDB.phoneProfiles.get(this.currentContactId) || {};
            await AppDB.phoneProfiles.put({
                ...profile,
                contactId: this.currentContactId,
                lastChecked: Date.now(),
                totalAttempts: (profile.totalAttempts || 0) + this.attempts
            });

            // 记录查手机日志（我查TA）
            await AppDB.phoneCheckLogs.add({
                contactId: this.currentContactId,
                direction: 'outgoing',
                timestamp: Date.now(),
                wasDiscovered: false,
                summary: '解锁并查看了手机'
            });

            // Phase 5:监视机器人联动 - 密码破解奖励 +25 情报值
            if (typeof SpyRobotManager !== 'undefined' && typeof SpyRobotManager.addIntelPoints === 'function') {
                SpyRobotManager.addIntelPoints(25, '🔑 密码破解', 'password_crack').catch(() => {});
            }

            // 进入桌面
            this.enterDesktop();

        } else {
            // ❌ 密码错误 — 抖动 + 清空
            if (dotsEl) {
                dotsEl.classList.add('fp-shake');
                setTimeout(() => dotsEl.classList.remove('fp-shake'), 400);
            }
            if (hintEl) {
                hintEl.textContent = '密码错误，请重试';
                hintEl.classList.add('fp-hint-error');
            }
            if (attemptsEl && this.attempts < 3) {
                attemptsEl.textContent = `已尝试 ${this.attempts} 次`;
            }

            // 3次失败后弹出选择面板
            if (this.attempts >= 3) {
                this.showForcePanel();
            }

            // 清空输入
            this.passcodeInput = '';
            setTimeout(() => {
                if (this.attempts >= 3) return;
                const dots = document.querySelectorAll('#fp-passcode-dots .fp-dot');
                dots.forEach(d => d.classList.remove('fp-dot-filled'));
                if (hintEl) {
                    hintEl.textContent = this.currentHint || '请输入4位密码';
                    hintEl.classList.remove('fp-hint-error');
                }
            }, 1000);
        }
    },

    // ===================== 桌面进入 + 风险计时器 =====================

    enterDesktop() {
        // 修复导航：移除历史栈中的 fp-unlock，使桌面返回直接到 findphone
        const idx = NavigationManager.history.lastIndexOf('fp-unlock');
        if (idx !== -1) {
            NavigationManager.history.splice(idx, 1);
        }

        // 设置桌面标题
        const titleEl = document.getElementById('fp-desktop-title');
        if (titleEl) {
            AppDB.contacts.get(this.currentContactId).then(contact => {
                if (contact) titleEl.textContent = `${contact.nickname || contact.name}的手机`;
            });
        }

        // 重置风险
        this.riskPercent = 0;
        this.updateRiskBar();

        // 导航到桌面页
        NavigationManager.navigate('fp-desktop');

        // 启动风险计时器
        this.startRiskTimer();
    },

    startRiskTimer() {
        this.stopRiskTimer();
        this.riskTimer = setInterval(() => {
            // 自检：如果不在查手机相关页面则停止
            const activePage = document.querySelector('.page.active');
            const inPhonePages = activePage && ['fp-desktop', 'fp-detail', 'fp-settings', 'fp-wechat', 'fp-chat-window'].includes(activePage.id);
            if (!inPhonePages) {
                this.stopRiskTimer();
                return;
            }

            this.riskPercent = Math.min(100, this.riskPercent + 5);
            this.updateRiskBar();

            if (this.riskPercent >= 100) {
                this.stopRiskTimer();
                this.handleDiscovered();
            }
        }, 30000);
    },

    stopRiskTimer() {
        if (this.riskTimer) {
            clearInterval(this.riskTimer);
            this.riskTimer = null;
        }
    },

    async handleDiscovered() {
        // 创建/获取被发现遮罩
        let overlay = document.getElementById('fp-discovered-overlay');
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.id = 'fp-discovered-overlay';
            overlay.className = 'fp-discovered-overlay';
            overlay.innerHTML = `
                <div class="fp-discovered-icon">😰</div>
                <div class="fp-discovered-text" id="fp-discovered-text">TA回来了...</div>`;
            document.body.appendChild(overlay);
        }
        const textEl = document.getElementById('fp-discovered-text');
        if (textEl) textEl.textContent = 'TA回来了...';
        overlay.style.display = 'flex';

        // 记录日志
        await AppDB.phoneCheckLogs.add({
            contactId: this.currentContactId,
            direction: 'outgoing',
            timestamp: Date.now(),
            wasDiscovered: true,
            summary: '查看手机时被发现了（风险条满）'
        });

        // Phase 5:监视机器人联动 - 查手机被发现 → 该联系人 robot risk +20(char 警觉)
        if (typeof SpyRobotManager !== 'undefined') {
            const _robot = SpyRobotManager.activeDeployments?.[String(this.currentContactId)];
            if (_robot) {
                _robot.risk = Math.min(100, (_robot.risk || 0) + 20);
                try { await AppDB.spyRobots.put(_robot); } catch (e) {}
                try { SpyRobotManager.updateFloatingWidget(this.currentContactId); } catch (e) {}
                SpyRobotManager.showToast('⚠ 查手机被发现,监视机器人风险 +20');
            }
        }

        // 1秒后切换文字
        setTimeout(() => {
            if (textEl) textEl.textContent = '你被发现在看TA的手机';
        }, 1000);

        // 等待2.5秒制造紧张感
        await new Promise(r => setTimeout(r, 2500));

        // 隐藏遮罩
        overlay.style.display = 'none';

        // 重置状态
        this.isUnlocked = false;
        this.riskPercent = 0;
        this.updateRiskBar();

        // 清理所有fp-子页面残留的slide class
        ['fp-unlock', 'fp-desktop', 'fp-detail', 'fp-settings'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.classList.remove('slide-in', 'slide-out', 'slide-from-right');
        });

        // 导航回查手机首页
        NavigationManager.history = [];
        NavigationManager.navigate('findphone');

        this.showToast('TA发现你在看手机...', 3000);
    },

    updateRiskBar() {
        const fillEl = document.getElementById('fp-risk-fill');
        const levelEl = document.getElementById('fp-risk-level');
        if (!fillEl || !levelEl) return;

        fillEl.style.width = this.riskPercent + '%';

        // 移除旧的风险等级 class
        fillEl.classList.remove('fp-risk-medium', 'fp-risk-high');

        if (this.riskPercent < 30) {
            levelEl.textContent = '低';
        } else if (this.riskPercent < 70) {
            levelEl.textContent = '中';
            fillEl.classList.add('fp-risk-medium');
        } else {
            levelEl.textContent = '高';
            fillEl.classList.add('fp-risk-high');
        }
    },

    // ===================== 工具方法 =====================

    getContactAvatar(contact) {
        if (contact.avatar && contact.avatar.startsWith('data:image')) {
            return `<img src="${contact.avatar}" alt="${contact.name}">`;
        }
        // 无头像时显示首字
        return (contact.name || '?')[0];
    },

    formatTime(timestamp) {
        if (!timestamp) return '';
        const date = new Date(timestamp);
        const now = new Date();
        const diff = now - date;

        if (diff < 60000) return '刚刚';
        if (diff < 3600000) return Math.floor(diff / 60000) + '分钟前';
        if (diff < 86400000) return Math.floor(diff / 3600000) + '小时前';

        const month = date.getMonth() + 1;
        const day = date.getDate();
        if (date.getFullYear() === now.getFullYear()) {
            return `${month}月${day}日`;
        }
        return `${date.getFullYear()}/${month}/${day}`;
    },

    // ===================== Toast + 加载动画 =====================

    showToast(message, duration = 2000) {
        if (window.showToast) {
            window.showToast(message, duration);
            return;
        }
        let toast = document.getElementById('fp-toast');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'fp-toast';
            toast.className = 'fp-toast';
            document.body.appendChild(toast);
        }
        toast.textContent = message;
        toast.classList.add('fp-toast-show');
        setTimeout(() => toast.classList.remove('fp-toast-show'), duration);
    },

    getEnabledDimensions() {
        const saved = localStorage.getItem('fp-enabled-dimensions');
        if (saved) {
            try { return JSON.parse(saved); } catch(e) {}
        }
        return ['finance', 'browser', 'screentime', 'memo', 'calls', 'health', 'album', 'entertainment', 'settings'];
    },

    showGeneratingOverlay() {
        let overlay = document.getElementById('fp-generating-overlay');
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.id = 'fp-generating-overlay';
            overlay.className = 'fp-generating-overlay';
            overlay.innerHTML = `
                <div class="fp-generating-icon">🔍</div>
                <div class="fp-generating-text">正在窥探TA的手机...</div>
                <div class="fp-generating-progress" id="fp-generating-progress"></div>
                <div class="fp-generating-bar"><div class="fp-generating-fill" id="fp-generating-fill"></div></div>`;
            document.body.appendChild(overlay);
        }
        overlay.style.display = 'flex';
    },

    updateGeneratingProgress(current, total, label) {
        const el = document.getElementById('fp-generating-progress');
        const fill = document.getElementById('fp-generating-fill');
        if (el) el.textContent = `${label}（${current}/${total}）`;
        if (fill) fill.style.width = (current / total * 100) + '%';
    },

    hideGeneratingOverlay() {
        const overlay = document.getElementById('fp-generating-overlay');
        if (overlay) overlay.style.display = 'none';
    },

    showRetryConfirm(failedNames) {
        return new Promise(resolve => {
            let dialog = document.getElementById('fp-retry-dialog');
            if (!dialog) {
                dialog = document.createElement('div');
                dialog.id = 'fp-retry-dialog';
                dialog.className = 'fp-retry-dialog-overlay';
                dialog.innerHTML = `
                    <div class="fp-retry-dialog-box">
                        <div class="fp-retry-dialog-title">生成未完成</div>
                        <div class="fp-retry-dialog-msg" id="fp-retry-msg"></div>
                        <div class="fp-retry-dialog-btns">
                            <button class="fp-retry-btn-skip" id="fp-retry-skip">跳过</button>
                            <button class="fp-retry-btn-retry" id="fp-retry-go">重试</button>
                        </div>
                    </div>`;
                document.body.appendChild(dialog);
            }
            document.getElementById('fp-retry-msg').textContent =
                `以下内容生成失败：${failedNames}，是否重新生成？`;
            dialog.style.display = 'flex';

            const cleanup = (result) => {
                dialog.style.display = 'none';
                resolve(result);
            };
            document.getElementById('fp-retry-skip').onclick = () => cleanup(false);
            document.getElementById('fp-retry-go').onclick = () => cleanup(true);
        });
    },

    // ===================== 长按删除 =====================

    showRecordActionMenu(recEl) {
        const id = recEl.dataset.fpId;
        const table = recEl.dataset.fpTable;
        const round = recEl.dataset.fpRound;
        if (id == null || id === '' || !table) return;

        let menu = document.getElementById('fp-record-menu');
        if (!menu) {
            menu = document.createElement('div');
            menu.id = 'fp-record-menu';
            menu.className = 'fp-record-menu-overlay';
            menu.innerHTML = `
                <div class="fp-record-menu-sheet">
                    <div class="fp-record-menu-item fp-record-menu-imagegen" style="display:none;color:#007aff;"></div>
                    <div class="fp-record-menu-item fp-record-menu-one">删除这条内容</div>
                    <div class="fp-record-menu-item fp-record-menu-round">删除本次生成的全部内容</div>
                    <div class="fp-record-menu-item fp-record-menu-cancel">取消</div>
                </div>`;
            document.body.appendChild(menu);
        }
        const roundItem = menu.querySelector('.fp-record-menu-round');
        roundItem.style.display = round ? '' : 'none';
        menu.style.display = 'flex';

        const close = () => { menu.style.display = 'none'; };

        // 生图项：仅 phoneAlbum 照片 + 有描述 + 未删 + char 档位≠off；有图→"重新生成"(可二编)、无图→"生图"。查手机只手动、永不自动
        const genItem = menu.querySelector('.fp-record-menu-imagegen');
        if (genItem) {
            genItem.style.display = 'none';
            menu.dataset.fpCurId = String(id);
            if (table === 'phoneAlbum' && typeof ImageGenManager !== 'undefined') {
                (async () => {
                    try {
                        const rec = await AppDB.phoneAlbum.get(Number(id));
                        if (!rec || !rec.description || rec.isDeleted) return;
                        const _t = await ImageGenManager.getEffCharTier(this.currentContactId);
                        if (!_t || _t === 'off') return;
                        if (menu.dataset.fpCurId !== String(id) || menu.style.display === 'none') return;
                        const _hasImg = typeof rec.image === 'string' && rec.image.startsWith('data:image');
                        genItem.textContent = _hasImg ? '重新生成' : '生图';
                        genItem.style.display = '';
                        genItem.onclick = async () => { close(); await this._fpGenerateAlbumImage(recEl, _hasImg); };
                    } catch (e) { /* ignore */ }
                })();
            }
        }

        menu.querySelector('.fp-record-menu-cancel').onclick = close;
        menu.onclick = (e) => { if (e.target === menu) close(); };
        menu.querySelector('.fp-record-menu-one').onclick = async () => {
            close();
            await this.deleteSingleRecord(table, id);
        };
        roundItem.onclick = async () => {
            close();
            const ok = await this._fpConfirm('删除本次生成的全部内容',
                '将删除本次生成的所有手机内容，且无法恢复。再次生成时，时间会回到本轮之前。确定删除吗？');
            if (ok) await this.deleteRound(Number(round));
        };
    },

    // 查手机相册照片手动生图 / 二编重新生成（和单聊手动一致；查手机只手动、永不自动）
    async _fpGenerateAlbumImage(recEl, isRegen) {
        try {
            const id = recEl && recEl.dataset ? recEl.dataset.fpId : null;
            if (id == null) return;
            const rec = await AppDB.phoneAlbum.get(Number(id));
            if (!rec) return;
            if (typeof ImageGenManager === 'undefined') { alert('生图模块未加载'); return; }
            const cid = this.currentContactId;
            // 生图描述：重生可二编（默认上次生图描述/原描述）；首次用照片描述
            let genDesc = rec.genPromptDesc || rec.description || '';
            if (isRegen) {
                const edited = prompt('编辑生图描述，重新生成：', genDesc);
                if (edited == null) return;
                genDesc = edited.trim();
                if (!genDesc) return;
            }
            if (!genDesc) return;
            // 场景：截图→scene、照片→char；重生保持原场景
            const scene = rec.genScene || (rec.type === 'screenshot' ? 'scene' : 'char');
            const _orig = recEl.innerHTML, _origPad = recEl.style.padding;
            recEl.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;min-height:80px;color:#999;font-size:11px;">生图中…</div>';
            try {
                const r = await ImageGenManager.generate({ scene, description: genDesc, contactId: cid });
                if (r && r.dataUrl) {
                    await AppDB.phoneAlbum.update(Number(id), {
                        image: r.dataUrl, genScene: scene, genPromptDesc: genDesc,
                        genActualPrompt: r.actualPrompt || '', genProvider: r.provider || '', genModel: r.model || ''
                    });
                    recEl.style.padding = '0';
                    recEl.innerHTML = `<img src="${r.dataUrl}" alt="照片" class="fp-album-photo" style="width:100%;height:100%;object-fit:cover;display:block;border-radius:8px;min-height:80px;cursor:pointer;">`;
                } else {
                    recEl.innerHTML = _orig; recEl.style.padding = _origPad;
                }
            } catch (e) {
                recEl.innerHTML = _orig; recEl.style.padding = _origPad;
                alert('生图失败：' + (e.message || e));
            }
        } catch (e) { console.warn('[查手机相册生图] 失败:', e); }
    },

    _fpConfirm(title, msg) {
        return new Promise(resolve => {
            let dlg = document.getElementById('fp-confirm-dialog');
            if (!dlg) {
                dlg = document.createElement('div');
                dlg.id = 'fp-confirm-dialog';
                dlg.className = 'fp-retry-dialog-overlay';
                dlg.innerHTML = `
                    <div class="fp-retry-dialog-box">
                        <div class="fp-retry-dialog-title" id="fp-confirm-title"></div>
                        <div class="fp-retry-dialog-msg" id="fp-confirm-msg"></div>
                        <div class="fp-retry-dialog-btns">
                            <button class="fp-retry-btn-skip" id="fp-confirm-no">取消</button>
                            <button class="fp-retry-btn-retry" id="fp-confirm-yes">删除</button>
                        </div>
                    </div>`;
                document.body.appendChild(dlg);
            }
            dlg.querySelector('#fp-confirm-title').textContent = title;
            dlg.querySelector('#fp-confirm-msg').textContent = msg;
            dlg.style.display = 'flex';
            const done = (r) => { dlg.style.display = 'none'; resolve(r); };
            dlg.querySelector('#fp-confirm-no').onclick = () => done(false);
            dlg.querySelector('#fp-confirm-yes').onclick = () => done(true);
        });
    },

    async deleteSingleRecord(table, id) {
        const VALID = ['phoneFinance', 'phoneAlbum', 'phoneContacts', 'phoneSearchHistory', 'phoneMemos', 'phoneContent'];
        if (!VALID.includes(table)) return;
        try {
            await AppDB[table].delete(Number(id));
            this.showToast('已删除');
            await this._refreshAfterDelete();
        } catch (e) {
            console.error('[CheckPhone] 删除记录失败:', e);
            this.showToast('删除失败');
        }
    },

    async deleteRound(roundId) {
        if (!roundId) return;
        const cid = this.currentContactId;
        const tables = ['phoneFinance', 'phoneAlbum', 'phoneContacts', 'phoneSearchHistory', 'phoneMemos', 'phoneContent'];
        try {
            for (const t of tables) {
                const recs = await AppDB[t].where('ownerContactId').equals(cid).toArray();
                const ids = recs
                    .filter(r => r.genRoundId === roundId && r.type !== 'assets')
                    .map(r => r.id);
                if (ids.length) await AppDB[t].bulkDelete(ids);
            }
            // 时间回退：移除该轮，lastGeneratedAt/lastEventSeed 重算为剩余最新一轮
            const profile = await AppDB.phoneProfiles.get(cid);
            if (profile) {
                const genRounds = (Array.isArray(profile.genRounds) ? profile.genRounds : [])
                    .filter(r => r.roundId !== roundId);
                const last = genRounds.length ? genRounds[genRounds.length - 1] : null;
                await AppDB.phoneProfiles.put({
                    ...profile,
                    lastGeneratedAt: last ? last.genAt : undefined,
                    lastEventSeed: last ? last.eventSeed : '',
                    genRounds
                });
            }
            this.showToast('已删除本次生成的全部内容');
            await this._refreshAfterDelete();
        } catch (e) {
            console.error('[CheckPhone] 删除本轮内容失败:', e);
            this.showToast('删除失败');
        }
    },

    async _refreshAfterDelete() {
        // 删除后按数据是否仍存在清理红点（不能调 updateAppBadges —— 它会无条件点亮所有 app）
        const apps = ['wallet', 'album', 'browser', 'memo', 'calls', 'health', 'entertainment', 'settings'];
        for (const appType of apps) {
            const has = await this.checkDimensionData(appType);
            if (!has) {
                const iconBox = document.querySelector(`.fp-app-item[data-fp-app="${appType}"] .fp-icon-box`);
                if (iconBox) iconBox.classList.remove('fp-has-badge');
            }
        }
        const activePage = document.querySelector('.page.active');
        if (activePage && activePage.id === 'fp-detail' && this.currentDimension) {
            if (this.currentDimension === 'settings' && this.currentSettingsType) {
                await this.renderSettingsDetail(this.currentSettingsType);
            } else {
                await this.renderDimension(this.currentDimension);
            }
        }
    },

    // ===================== 红点徽章 =====================

    updateAppBadges() {
        const dimToApp = {
            finance: 'wallet', browser: 'browser', screentime: 'settings',
            memo: 'memo', calls: 'calls', health: 'health',
            album: 'album', entertainment: 'entertainment', settings: 'settings'
        };
        const dims = this.getEnabledDimensions();
        dims.forEach(dim => {
            const appName = dimToApp[dim];
            if (!appName) return;
            const iconBox = document.querySelector(`.fp-app-item[data-fp-app="${appName}"] .fp-icon-box`);
            if (iconBox) iconBox.classList.add('fp-has-badge');
        });
    },

    // ===================== 维度路由 =====================

    async openDimension(appType) {
        if (appType === 'wechat') {
            FPWechatManager.open();
            return;
        }
        if (appType === 'settings') {
            NavigationManager.navigate('fp-settings');
            return;
        }
        const hasData = await this.checkDimensionData(appType);
        if (!hasData) {
            await this.generateContent();
        }
        this.currentDimension = appType;
        const iconBox = document.querySelector(`.fp-app-item[data-fp-app="${appType}"] .fp-icon-box`);
        if (iconBox) iconBox.classList.remove('fp-has-badge');
        const titleMap = { wallet:'钱包', album:'相册', browser:'浏览器', memo:'备忘录', calls:'通话', health:'健康', entertainment:'娱乐' };
        const titleEl = document.getElementById('fp-detail-title');
        if (titleEl) titleEl.textContent = titleMap[appType] || '详情';
        this.renderDimension(appType);
        NavigationManager.navigate('fp-detail');
    },

    async openSettingsDetail(settingsType) {
        const hasData = await this.checkDimensionData('settings');
        if (!hasData) {
            await this.generateContent();
        }
        this.currentDimension = 'settings';
        this.currentSettingsType = settingsType;
        const iconBox = document.querySelector('.fp-app-item[data-fp-app="settings"] .fp-icon-box');
        if (iconBox) iconBox.classList.remove('fp-has-badge');
        const titleMap = { screentime:'屏幕使用时间', applist:'应用列表', alarm:'闹钟', wifi:'WiFi记录', wallpaper:'壁纸与铃声', clipboard:'剪贴板' };
        const titleEl = document.getElementById('fp-detail-title');
        if (titleEl) titleEl.textContent = titleMap[settingsType] || '设置';
        this.renderSettingsDetail(settingsType);
        // 如果已在 fp-detail 页面，不重复压栈，只刷新内容
        const activePage = document.querySelector('.page.active');
        if (!activePage || activePage.id !== 'fp-detail') {
            NavigationManager.navigate('fp-detail');
        }
    },

    // ===================== 数据检查 =====================

    async checkDimensionData(appType) {
        const contactId = this.currentContactId;
        switch(appType) {
            case 'wallet':
                return (await AppDB.phoneFinance.where('ownerContactId').equals(contactId).count()) > 0;
            case 'album':
                return (await AppDB.phoneAlbum.where('ownerContactId').equals(contactId).count()) > 0;
            case 'browser':
                return (await AppDB.phoneSearchHistory.where('ownerContactId').equals(contactId).count()) > 0;
            case 'memo':
                return (await AppDB.phoneMemos.where('ownerContactId').equals(contactId).count()) > 0;
            case 'calls':
                return (await AppDB.phoneContacts.where('ownerContactId').equals(contactId).count()) > 0;
            case 'health':
                return (await AppDB.phoneContent.where({ownerContactId: contactId, category: 'health'}).count()) > 0;
            case 'entertainment':
                return (await AppDB.phoneContent.where({ownerContactId: contactId, category: 'entertainment'}).count()) > 0;
            case 'settings':
                return (await AppDB.phoneContent.where({ownerContactId: contactId, category: 'settings'}).count()) > 0;
            default:
                return false;
        }
    },

    // ===================== 内容生成核心 =====================

    async generateContent(mode) {
        // 检查冷却
        const profile = await AppDB.phoneProfiles.get(this.currentContactId);
        if (profile?.lastGeneratedAt && Date.now() - profile.lastGeneratedAt < 5 * 60 * 1000) {
            this.showToast('请等待冷却时间后再生成');
            return;
        }

        mode = mode || localStorage.getItem('fp-generate-mode') || 'full';

        // 本轮生成的唯一标识（长按"删除本次全部内容"+ 时间回退用）
        const roundId = Date.now();

        // 显示加载动画
        this.showGeneratingOverlay();
        this.stopRiskTimer();

        // 获取AI完整上下文
        const contact = await AppDB.contacts.get(this.currentContactId);
        if (!contact || !contact.persona) {
            this.hideGeneratingOverlay();
            this.startRiskTimer();
            this.showToast('该联系人没有关联人设，无法生成');
            return;
        }
        const persona = contact.persona;

        // 近期聊天上下文 —— 按联系人聊天设置里的上下文条数取（默认 50）
        let fpContextLimit = 50;
        try {
            const _cs = await AppDB.appSettings.get(`chat_settings_${this.currentContactId}`);
            if (_cs?.value?.contextLimit) fpContextLimit = _cs.value.contextLimit;
        } catch (e) { /* 用默认值 50 */ }
        let recentMessages = [];
        let recentChatContext = '';
        try {
            if (window.ChatManager?.getChatHistory) {
                const _h = (await ChatManager.getChatHistory(this.currentContactId)).slice(-fpContextLimit);
                recentMessages = _h.map(m => ({ content: m.content || m.text || '' }));
                recentChatContext = _h.map(m => {
                    const t = (m.content || m.text || '').trim();
                    return t ? `${m.isSelf ? '对方' : '你'}：${t}` : null;
                }).filter(Boolean).join('\n');
            }
        } catch (e) {
            console.warn('[CheckPhone] 加载近期聊天失败:', e);
        }

        const context = window.buildFullAIContext
            ? await window.buildFullAIContext(persona, this.currentContactId, recentMessages, { memoryMode: 'generation' })
            : null;
        if (!context) {
            this.hideGeneratingOverlay();
            this.startRiskTimer();
            this.showToast('无法构建AI上下文，请检查人设配置');
            return;
        }

        // 获取上次事件种子
        const lastSeed = profile?.lastEventSeed || '';
        const lastGenTime = profile?.lastGeneratedAt
            ? new Date(profile.lastGeneratedAt).toLocaleString()
            : '7天前';

        // 计算时间跨度（天数），用于动态调整事件型记录的数量
        const daySpan = profile?.lastGeneratedAt
            ? Math.max(0.5, (Date.now() - profile.lastGeneratedAt) / (1000 * 60 * 60 * 24))
            : 7;

        // 获取启用的维度
        const enabledDims = this.getEnabledDimensions();

        // 提取真实聊天记录摘要
        const chatSummary = await this.extractChatSummary(this.currentContactId);

        // 查询现有资产数据（用于连续性）
        const existingAssetsArr = await AppDB.phoneFinance
            .where('ownerContactId').equals(this.currentContactId)
            .filter(i => i.type === 'assets')
            .toArray();
        const existingAssets = existingAssetsArr.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))[0] || null;

        // 查询已有数据概况（用于增量生成）
        const existingDataSummary = await this.buildExistingDataSummary(this.currentContactId);

        // 构建批次
        const batches = this.buildBatches(mode, enabledDims);
        let eventSeed = '';

        let successCount = 0;
        const failedBatches = [];
        for (let i = 0; i < batches.length; i++) {
            try {
                this.updateGeneratingProgress(i + 1, batches.length, batches[i].label);

                const prompt = this.buildGenerationPrompt(
                    context, batches[i], eventSeed, lastSeed, lastGenTime,
                    chatSummary, existingAssets, existingDataSummary, daySpan, recentChatContext
                );

                const resultText = await window.callAIAPI(
                    prompt.userMessage,
                    [],
                    null,
                    prompt.systemMessage,
                    0.8
                );

                const parsed = this.parseGenerationResult(resultText, batches[i].dimensions);

                if (i === 0 && parsed.eventSeed) {
                    eventSeed = parsed.eventSeed;
                }

                await this.storeGeneratedContent(parsed, batches[i].dimensions, roundId);
                successCount++;
            } catch (err) {
                console.error(`[CheckPhone] ${batches[i].label}生成失败:`, err);
                failedBatches.push({ index: i, batch: batches[i] });
            }
        }

        // 部分批次失败时，询问用户是否重试（最多1次，全部失败不重试）
        if (failedBatches.length > 0 && failedBatches.length < batches.length) {
            this.hideGeneratingOverlay();
            const failedNames = failedBatches.map(f => f.batch.label).join('、');
            const shouldRetry = await this.showRetryConfirm(failedNames);
            if (shouldRetry) {
                this.showGeneratingOverlay();
                for (let ri = 0; ri < failedBatches.length; ri++) {
                    const failed = failedBatches[ri];
                    try {
                        this.updateGeneratingProgress(ri + 1, failedBatches.length, '重试 ' + failed.batch.label);

                        const prompt = this.buildGenerationPrompt(
                            context, failed.batch, eventSeed, lastSeed, lastGenTime,
                            chatSummary, existingAssets, existingDataSummary, daySpan, recentChatContext
                        );

                        const resultText = await window.callAIAPI(
                            prompt.userMessage,
                            [],
                            null,
                            prompt.systemMessage,
                            0.8
                        );

                        const parsed = this.parseGenerationResult(resultText, failed.batch.dimensions);

                        if (failed.index === 0 && parsed.eventSeed && !eventSeed) {
                            eventSeed = parsed.eventSeed;
                        }

                        await this.storeGeneratedContent(parsed, failed.batch.dimensions, roundId);
                        successCount++;
                    } catch (retryErr) {
                        console.error(`[CheckPhone] 重试${failed.batch.label}仍失败:`, retryErr);
                    }
                }
            }
        }

        // 统一处理结果（重试完成后）
        if (successCount > 0) {
            try {
                const existingProfile = await AppDB.phoneProfiles.get(this.currentContactId) || {};
                const genAt = Date.now();
                const genRounds = Array.isArray(existingProfile.genRounds) ? existingProfile.genRounds.slice() : [];
                genRounds.push({ roundId, genAt, eventSeed: eventSeed || '' });
                await AppDB.phoneProfiles.put({
                    ...existingProfile,
                    contactId: this.currentContactId,
                    lastChecked: genAt,
                    lastGeneratedAt: genAt,
                    lastEventSeed: eventSeed || existingProfile.lastEventSeed,
                    genRounds
                });
            } catch (err) {
                console.error('[CheckPhone] 更新配置失败:', err);
            }

            this.updateAppBadges();

            const activePage = document.querySelector('.page.active');
            if (activePage && activePage.id === 'fp-detail' && this.currentDimension) {
                if (this.currentDimension === 'settings' && this.currentSettingsType) {
                    this.renderSettingsDetail(this.currentSettingsType);
                } else {
                    this.renderDimension(this.currentDimension);
                }
            }
        }

        if (successCount < batches.length) {
            this.showToast(successCount > 0 ? `部分内容生成失败（${successCount}/${batches.length}）` : '生成失败，请重试');
        }

        this.hideGeneratingOverlay();
        this.startRiskTimer();
    },

    // ===================== 真实聊天记录提取 =====================

    async extractChatSummary(contactId) {
        if (!window.ChatDB) return '';
        try {
            const msgs = await ChatDB.messages
                .where('contactId').equals(String(contactId))
                .toArray();
            if (!msgs.length) return '';

            const sorted = msgs.sort((a, b) => (b.fullTimestamp || 0) - (a.fullTimestamp || 0));
            const parts = [];

            // 提取转账记录（sent=用户发的→AI收到，received=AI发的→AI转出）
            const transfers = sorted.filter(m => m.messageType === 'transfer' || m.transferAmount);
            if (transfers.length) {
                const lines = transfers.slice(0, 15).map(t => {
                    const dir = t.type === 'sent' ? '对方转给你' : '你转给对方';
                    const time = t.fullTimestamp ? new Date(t.fullTimestamp).toLocaleString('zh-CN') : '';
                    return `${time} ${dir} ¥${t.transferAmount || '?'} (${t.transferNote || '转账'}) 状态:${t.transferStatus || 'pending'}`;
                });
                parts.push('转账记录:\n' + lines.join('\n'));
            }

            // 提取红包记录
            const redpackets = sorted.filter(m => m.messageType === 'redpacket' || m.redpacketAmount);
            if (redpackets.length) {
                const lines = redpackets.slice(0, 10).map(r => {
                    const dir = r.type === 'sent' ? '对方发的红包' : '你发的红包';
                    const time = r.fullTimestamp ? new Date(r.fullTimestamp).toLocaleString('zh-CN') : '';
                    return `${time} ${dir} ¥${r.redpacketAmount || '?'} "${r.redpacketMessage || ''}" 状态:${r.redpacketStatus || 'pending'}`;
                });
                parts.push('红包记录:\n' + lines.join('\n'));
            }

            // 最近聊天文本由 generateContent 经 recentChatContext 注入（按聊天设置的上下文条数），此处只保留交易记录

            return parts.length ? parts.join('\n\n') : '';
        } catch (e) {
            console.error('[CheckPhone] 提取聊天摘要失败:', e);
            return '';
        }
    },

    // ===================== 已有数据概况 =====================

    async buildExistingDataSummary(contactId) {
        const parts = [];

        const finance = await AppDB.phoneFinance.where('ownerContactId').equals(contactId).toArray();
        if (finance.length) {
            const expenses = finance.filter(i => i.type === 'expense');
            const recentExp = expenses.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0)).slice(0, 5);
            parts.push(`钱包已有${finance.length}条记录` +
                (recentExp.length ? `，最近消费: ${recentExp.map(e => `${e.merchant || '?'}¥${e.amount || 0}`).join('、')}` : ''));
        }

        const calls = await AppDB.phoneContacts.where('ownerContactId').equals(contactId).toArray();
        if (calls.length) {
            const callOnly = calls.filter(c => c.recordType !== 'message');
            const msgOnly = calls.filter(c => c.recordType === 'message');
            parts.push(`通话${callOnly.length}条、短信${msgOnly.length}条`);
        }

        const browser = await AppDB.phoneSearchHistory.where('ownerContactId').equals(contactId).toArray();
        if (browser.length) parts.push(`浏览器已有${browser.length}条记录`);

        const memo = await AppDB.phoneMemos.where('ownerContactId').equals(contactId).toArray();
        if (memo.length) parts.push(`备忘录已有${memo.length}条记录`);

        const album = await AppDB.phoneAlbum.where('ownerContactId').equals(contactId).toArray();
        if (album.length) parts.push(`相册已有${album.length}张照片`);

        const health = await AppDB.phoneContent.where({ownerContactId: contactId, category: 'health'}).toArray();
        if (health.length) parts.push(`健康数据已有${health.length}条记录`);

        const ent = await AppDB.phoneContent.where({ownerContactId: contactId, category: 'entertainment'}).toArray();
        if (ent.length) parts.push(`娱乐已有${ent.length}条记录`);

        return parts.length ? parts.join('\n') : '';
    },

    // ===================== 提示词构建 =====================

    buildGenerationPrompt(context, batch, eventSeed, lastSeed, lastGenTime, chatSummary, existingAssets, existingDataSummary, daySpan, recentChatContext) {
        const now = VirtualCalendar.getCurrentDate();
        const timeStr = now.toLocaleString('zh-CN');

        const systemMessage = `你是一个真实存在的人。以下是你的全部身份信息，请完全代入这个身份。

【我的身份】
${context.aiPersonaInfo}

【我认识的人】
${context.socialNetworkContent}

【我的世界】
${context.worldbookContent}

【我的记忆】
${context.memoryContent}

【我和对方的关系】
${context.relationshipInfo}
${context.userPersonaInfo}

【当前时间】
${context.timeContext}
现在是：${timeStr}

${recentChatContext ? `【我和对方的互动情况】\n以下是你和对方最近的微信聊天记录，按时间顺序排列：\n${recentChatContext}\n` : ''}
${chatSummary ? `【我和对方的真实微信记录】\n以下是你们微信聊天里真实的转账、红包等交易记录，相关内容必须与这些记录一致：\n${chatSummary}` : ''}

${lastSeed ? `【上一段时间我的生活状况】\n${lastSeed}` : ''}
${eventSeed ? `【这次已回忆到的事件】\n${eventSeed}` : ''}`;

        let assetsContext = '';
        if (existingAssets) {
            assetsContext = `【你上次的资产状况】\n储蓄: ¥${existingAssets.savings ?? '未知'}, 理财: ${existingAssets.investments || '无'}, 房产: ${existingAssets.property || '无'}, 车辆: ${existingAssets.vehicle || '无'}, 借贷: ${existingAssets.debts || '无'}\n请基于这段时间的收支变化合理更新资产状况，余额变动要和消费收入对得上。\n`;
        }

        let dataContext = '';
        if (existingDataSummary) {
            dataContext = `【已有记录概况】\n${existingDataSummary}\n请生成这些已有记录之后新发生的内容，不要与已有记录重复。\n`;
        }

        const days = Math.ceil(daySpan || 7);
        const timeSpanNote = days >= 7
            ? `这段时间跨度约${days}天。请回顾这段时间你的完整生活轨迹。`
            : days >= 2
                ? `这段时间跨度约${days}天。事件型记录的数量应与${days}天的时间跨度匹配——不是每种记录每天都有。`
                : `这段时间跨度不到一天（约${Math.round((daySpan || 0.5) * 24)}小时）。只生成这段时间内真实发生的事情，没发生的类型就是空数组。`;

        const userMessage = `现在请你完全以这个身份，回忆你从${lastGenTime}到现在（${timeStr}）这段时间内的真实手机使用情况。

${timeSpanNote}

${batch.dimensions.length > 0 && !eventSeed ? '先用2-3句话概括这段时间你的生活状态和主要发生的事情（作为事件种子），然后输出具体记录。' : ''}
${assetsContext}${dataContext}
请输出以下维度的手机记录：

${batch.promptDescription}

输出严格JSON格式，不要输出JSON以外的任何内容：
${batch.jsonSchema}

要求：
1. 一切内容都必须完全基于你的人设、世界书、记忆和社交关系来生成——这是你这个真实的人的手机，不是虚构的，你的每一条记录都有你真实的生活原因
2. 时间分布自然合理，覆盖这段时间的不同日期和时段，不要集中在同一天或同一时间点
3. 部分内容标记 isDeleted: true，这些是你真实删掉过的记录，你删掉它们有你自己的理由（总量的10-20%）
4. 涉及人名时，必须使用【我认识的人】中的真实姓名或昵称，你的手机记录里出现的一定是你生活中真实存在的人
5. 内容要体现出你的性格特征、生活习惯和当前的情绪状态——你是什么样的人就有什么样的手机记录
6. 凡是涉及"对方"（用户）的内容，要基于【我的记忆】、【我和对方的互动情况】和【我和对方的真实微信记录】，真实反映你们关系的现状
7. 内容与本次其他批次已生成的记录保持一致，不要出现矛盾
8. 所有记录的日期时间严格限制在${lastGenTime}到${timeStr}之间，不要生成超出这个范围的记录`;

        return { systemMessage, userMessage };
    },

    // ===================== 批次定义 =====================

    buildBatches(mode, enabledDims) {
        const allBatches = [
            {
                id: 1,
                label: '生活痕迹',
                dimensions: ['finance', 'calls', 'health'],
                promptDescription: `在回忆之前，先完整地想一想你最近这段时间的真实生活全貌——你的经济状况、社交往来、身体状态、日常作息、出行轨迹，这些都是由你的身份、你的人际关系和你正在经历的事情自然决定的。你的每一笔消费、每一通电话、每一次出行都有原因。基于你对自己生活的完整理解，自然地产出以下记录：

【生活痕迹】你这段时间真实的消费、通讯和健康数据，完全基于你的身份、收入水平、社交圈和生活习惯来生成。

▸ 消费流水：你日常真实会产生的每一笔支出。
  商家名要具体（真实存在的品牌/店铺），金额符合你所在城市的物价水平和你的消费习惯。
  消费类型、时间、频率都要符合你这个人的真实生活节奏。

▸ 转账记录：你和【我认识的人】中的人之间的转账。
  备注内容要真实反映你们的关系和转账原因。

▸ 红包记录：你发出和收到的红包。
  红包金额、备注、收发对象都要符合你与对方的真实关系和当时的真实场景。

▸ 购物订单：你在电商平台上真实会买的东西，基于你的兴趣、需求和生活状态。
  收货地址要符合你的真实居住/活动范围。

▸ 快递物流：你寄出或正在等待的包裹。
  物品、快递状态、收寄地址都要符合你的真实生活情况。

▸ 外卖订单：你真实会点的外卖，基于你的口味偏好和饮食习惯。
  份数和送达地址要符合你当时的真实情况。

▸ 打车记录：你的叫车出行记录。
  出发地、目的地、打车时间都基于你的真实生活轨迹和活动范围。

▸ 出行票据：你的机票、火车票、酒店、门票等出行消费。
  目的地、同行人、费用都基于你的真实行程安排。endDate填连续行程的结束日期，单日行程留空。
  companions填同行人姓名（使用【我认识的人】中的名字），独自出行留空。
  如果这段时间你没有出行安排，travel数组可以为空。

▸ 资产概况：你真实的经济状况——存款、理财、房产、车辆、负债，完全基于你的人设身份和收入水平。

▸ 通话记录：你和谁通过电话、通了多久。
  通话对象必须使用【我认识的人】中的名字，通话频率和时长要符合你与对方的真实关系。
  type: incoming=接入, outgoing=拨出, missed=未接。duration单位是秒（纯数字）。
  highlights是这通电话中几个关键时间节点的对话摘要，记录双方各自说了什么。
  sec是通话进行到第几秒时说的（纯数字），speaker字段用"我"代表你自己，用对方的名字代表对方，content是具体说话内容。
  每通已接来电3-6条highlights，未接来电highlights为空数组[]。

▸ 短信/通知：你手机收到的各类短信。
  包括银行消息、快递物流通知、平台验证码、服务通知、以及来自【我认识的人】的短信。
  每条短信的内容、发送方、时间都要基于你的真实生活产生。
  msgType标注这条短信的类型。

▸ 运动记录：你的真实运动习惯。
  步数和运动类型要完全符合你的人设——你是什么生活方式就有什么运动数据。
  duration是运动时长分钟数（纯数字）。

▸ 睡眠数据：你真实的作息时间和睡眠质量。
  入睡和起床时间要和你的生活习惯一致，note可以简短记录影响睡眠的原因。

▸ 饮食记录：你真实吃了什么。
  符合你的口味偏好和饮食习惯。calories是千卡数（纯数字）。

【日常记录】10条以上消费、1份资产概况、6条以上短信/通知、4天以上运动数据、4天以上睡眠、6条以上饮食。
【事件记录——数量由你的真实生活决定】转账、红包、购物订单、快递、外卖、打车、出行票据、通话记录——这些不是每天都会发生的事情，具体数量完全取决于你这段时间里真实发生了什么。想想你的人设身份、经济条件、生活习惯和这段时间的具体经历：你日常自己做饭的话外卖就少，经常点外卖就多；你宅家多就没打车记录，外出多就有；你社交活跃通话就多，安静内向通话就少；网购频繁就有多条订单和快递，不怎么网购就少。没有真实发生的就生成空数组，不要为了看起来丰富而凑数。`,
                jsonSchema: `{
  "eventSeed": "这段时间的生活概况（2-3句话）",
  "finance": {
    "expenses": [{"time":"HH:mm","date":"MM-DD","merchant":"具体商家名","amount":0,"category":"餐饮|购物|交通|娱乐|生活|医疗|其他","note":"备注","isDeleted":false}],
    "transfers": [{"time":"HH:mm","date":"MM-DD","target":"对方姓名","amount":0,"direction":"out|in","note":"备注","isDeleted":false}],
    "redPackets": [{"time":"HH:mm","date":"MM-DD","direction":"send|receive","amount":0,"target":"对方姓名","note":"备注","isDeleted":false}],
    "orders": [{"time":"HH:mm","date":"MM-DD","platform":"平台名","item":"商品名","amount":0,"address":"收货地址","status":"待收货|已签收|已退货","isDeleted":false}],
    "express": [{"date":"MM-DD","item":"物品描述","courier":"快递公司","status":"待揽收|运输中|已签收|已退回","address":"收/寄地址","sender":"寄/收件人","isDeleted":false}],
    "delivery": [{"time":"HH:mm","date":"MM-DD","restaurant":"餐厅名","items":["菜品名"],"amount":0,"address":"送达地址","portions":1,"isDeleted":false}],
    "taxi": [{"time":"HH:mm","date":"MM-DD","from":"出发地","to":"目的地","cost":0,"platform":"叫车平台","isDeleted":false}],
    "travel": [{"type":"机票|火车票|酒店|门票","detail":"具体信息","date":"MM-DD","endDate":"","cost":0,"companions":"同行人","isDeleted":false}],
    "assets": {"savings":0,"investments":"","property":"","vehicle":"","debts":""}
  },
  "calls": [{"time":"HH:mm","date":"MM-DD","contact":"对方姓名","duration":0,"type":"incoming|outgoing|missed","highlights":[{"sec":0,"speaker":"说话人","content":"说话内容"}],"isDeleted":false}],
  "messages": [{"time":"HH:mm","date":"MM-DD","from":"发送方","content":"短信内容","msgType":"验证码|银行|快递|服务|社交|其他","isDeleted":false}],
  "health": {
    "exercise": [{"date":"MM-DD","steps":0,"workout":"运动内容","duration":0}],
    "sleep": [{"date":"MM-DD","bedtime":"HH:mm","wakeup":"HH:mm","quality":"好|一般|差","note":""}],
    "diet": [{"time":"HH:mm","date":"MM-DD","meal":"早餐|午餐|晚餐|加餐","content":"具体食物","calories":0}]
  }
}`
            },
            {
                id: 2,
                label: '内心世界',
                dimensions: ['memo', 'album'],
                promptDescription: `你是一个活生生的人，不是AI——你有自己的性格脾气、生活习惯、社交圈子和情感世界。现在要生成的是你手机里最隐私的内容，每一条都要让人觉得"这就是一个真实的人的手机"，而不是AI编造的数据。所有内容必须基于你的人设、和对方的关系、以及【我的记忆】中真实发生过的事件来生成，让这些数据彼此之间有内在的逻辑联系。

【内心世界】你手机里最私密的部分——备忘录和相册，这里是你完全不设防的真实内心，所有内容都基于你的人设性格、记忆和当前的生活状态。

▸ 日记/心事：你这段时间真实的内心感受和想法。
  用你自己的语气和表达方式写，就像你真正的私密日记——口语化、有情绪、真实不造作。
  要写你真正在想的事：关于你的生活、关于你认识的人、关于你和"对方"（用户）的关系。
  内容要基于【我的记忆】中真实发生过的事情来展开你的感受。
  每篇日记的篇幅完全取决于你当时的真实心情和想表达的内容——有时候只是随手记几句话几十个字，
  有时候心里有事可能写很长很长几百字，甚至偶尔情绪上来了会写上千字的长篇倾诉。
  不要每篇都差不多长，真实的日记就是有长有短、参差不齐的。

▸ 便签/待办：你的日常安排和提醒事项。
  内容要和你的真实生活节奏一致，涉及的人用【我认识的人】中的名字。
  isDone=true表示已完成，false表示待办。

▸ 愿望清单：你内心真正的渴望和期待。
  要符合你的人设性格和当前生活状态。

▸ 草稿箱：你写了但最终没有发出去的消息。
  这些是你真实纠结过要不要发送的话，没发出去有你自己的原因。
  每条必须标注to字段——你打算发给谁。revised:true表示你反复修改过。
  草稿的长度完全取决于你当时想说的话——篇幅长短自然不一。

▸ 加密笔记：你不想被任何人看到的私密内容。
  hint字段写模糊的加密提示，content字段写真实内容（后续Phase解锁后可见）。

▸ 相册（用文字描述代替图片）：你手机里真实存的照片和截图。
  description要具体描述照片画面内容。
  截图记录你真实会截的内容。
  isHidden=true表示被你放进隐藏相册的照片。tags标注照片中出现的人物和地点。

至少5篇日记、至少8条便签、至少3个愿望、至少5条草稿、至少3条加密笔记、至少10张照片描述。`,
                jsonSchema: `{
  "memo": {
    "diary": [{"time":"HH:mm","date":"MM-DD","title":"标题","content":"日记正文","mood":"情绪标签","isDeleted":false}],
    "notes": [{"time":"HH:mm","date":"MM-DD","content":"便签内容","isDone":false,"isDeleted":false}],
    "wishlist": [{"content":"愿望内容","priority":"高|中|低","addedDate":"MM-DD"}],
    "drafts": [{"time":"HH:mm","date":"MM-DD","to":"打算发给谁","content":"草稿正文","revised":false,"isDeleted":false}],
    "encrypted": [{"date":"MM-DD","hint":"加密提示","content":"真实内容"}]
  },
  "album": [{"time":"HH:mm","date":"MM-DD","type":"photo|screenshot","description":"照片画面的详细描述","tags":["人物","地点"],"isHidden":false,"isDeleted":false}]
}`
            },
            {
                id: 3,
                label: '数字足迹',
                dimensions: ['browser', 'screentime', 'entertainment', 'settings'],
                promptDescription: `你是一个活生生的人，不是AI——你有自己的性格脾气、生活习惯、社交圈子和情感世界。现在要生成的是你手机上的数字足迹，每一条都要让人觉得"这就是一个真实的人的手机"，而不是AI编造的数据。所有内容必须基于你的人设、和对方的关系、以及【我的记忆】中真实发生过的事件来生成，让这些数据彼此之间有内在的逻辑联系。

【数字足迹】你的浏览器记录、手机使用习惯、兴趣爱好和手机设置，完全基于你的兴趣、职业、性格和生活方式。

▸ 搜索记录：你这段时间在浏览器里真实搜索过的内容。
  搜索内容直接反映你当前的关注点、需求和思考，要和你的人设生活状态完全一致。
  被你删掉的搜索记录（isDeleted:true）是你出于自己的原因不想留下的痕迹。
  resultSnippet是搜索结果页第一条摘要——就是你搜了之后看到的第一行内容描述。

▸ 浏览记录：你真实浏览过的网页。
  duration是停留分钟数（纯数字），停留时间反映你对该内容的关注程度。
  URL用简化格式即可。
  summary是你在这个网页上看到/做了什么的一句话概要。

▸ 收藏夹：你收藏的网页，分类到不同文件夹。
  收藏夹的内容和分类方式要符合你的兴趣和生活需求。
  note是你为什么收藏、或者对这个收藏的备注说明。

▸ 屏幕使用时间：今日各App使用时长排行。
  App使用习惯要符合你的性格和生活方式。
  pickups=拿起手机次数，firstUnlock=首次解锁时间，lastActive=最后活跃时间。

▸ 应用列表：你手机上安装的App，基于你会真实使用的应用。
  isHidden=true表示你自己主动隐藏的App。installedDaysAgo是安装天数（纯数字）。

▸ 音乐：你真实在听的歌和歌单，基于你的音乐品味。
  playCount反映你对每首歌的喜爱程度（纯数字）。
  sharedWith字段如果你和某人共享了歌单就填名字，没有就留空。

▸ 影视：你真实在看的影视作品，符合你的兴趣类型。
  withWhom字段如果和某人一起看就填名字，没有就留空。

▸ 阅读：你在读的书，highlight是你真实共鸣的划线内容。

▸ 游戏：如果你会玩游戏的话，你真实在玩的游戏。todayMinutes是今日时长（纯数字）。
  如果你的人设不玩游戏，gaming数组可以为空。

▸ 闹钟：你真实设置的闹钟，label要反映你的真实日程安排。

▸ WiFi记录：你连接过的WiFi，name和location要符合你真实的活动场所。

▸ 壁纸与铃声：你手机真实的壁纸画面（文字描述），符合你的审美和情感。
  special数组里是你为特定联系人设置的专属铃声，如果有的话。

▸ 剪贴板：你最近复制过的内容——链接、地址、文案、验证码、别人发来的话……
  每条内容就是你复制到剪贴板的原文。

至少10条搜索、至少6条浏览记录、至少4个收藏、至少12个App使用时长、至少15个安装App、至少6首歌、至少2部影视、至少1本书、至少3个闹钟、至少3条WiFi记录、壁纸描述和铃声设置各1份、至少5条剪贴板记录。游戏根据你的人设决定是否有。`,
                jsonSchema: `{
  "browser": {
    "searches": [{"time":"HH:mm","date":"MM-DD","query":"搜索内容","resultSnippet":"搜索结果第一条摘要","isDeleted":false}],
    "history": [{"time":"HH:mm","date":"MM-DD","title":"网页标题","url":"网址","duration":0,"summary":"在这个页面上看了/做了什么","isDeleted":false}],
    "bookmarks": [{"title":"收藏标题","url":"网址","folder":"文件夹名","note":"收藏备注"}]
  },
  "screentime": {
    "daily": [{"app":"App名称","minutes":0,"category":"社交|购物|娱乐|工具|资讯|其他"}],
    "pickups": 0,
    "firstUnlock": "HH:mm",
    "lastActive": "HH:mm"
  },
  "appList": [{"name":"App名称","category":"分类","installedDaysAgo":0,"isHidden":false}],
  "entertainment": {
    "music": [{"title":"歌名","artist":"歌手","playCount":0,"playlist":"歌单名","sharedWith":""}],
    "movies": [{"title":"影片名","progress":"观看进度","watchedAt":"HH:mm MM-DD","withWhom":""}],
    "reading": [{"title":"书名","progress":"阅读进度","highlight":"划线内容"}],
    "gaming": [{"game":"游戏名","todayMinutes":0,"level":"等级段位","friends":["游戏好友"]}]
  },
  "settings": {
    "alarms": [{"time":"HH:mm","label":"标签内容","enabled":true,"repeat":"每天|工作日|周末|单次"}],
    "wifi": [{"name":"WiFi名称","lastConnected":"MM-DD HH:mm","location":"地点描述"}],
    "wallpaper": {"lockscreen":"锁屏壁纸画面描述","homescreen":"主屏壁纸画面描述"},
    "ringtone": {"default":"铃声名称","special":[{"contact":"联系人名字","ringtone":"铃声名称"}]},
    "clipboard": [{"time":"HH:mm","date":"MM-DD","content":"复制的内容"}]
  }
}`
            }
        ];

        if (mode === 'quick') {
            return allBatches.filter(b => b.id === 2);
        }

        return allBatches.filter(b =>
            b.dimensions.some(d => enabledDims.includes(d))
        );
    },

    // ===================== 解析与存储 =====================

    parseGenerationResult(resultText, dimensions) {
        let jsonStr = resultText;
        const jsonMatch = resultText.match(/```json?\s*([\s\S]*?)```/);
        if (jsonMatch) jsonStr = jsonMatch[1];
        try {
            return JSON.parse(jsonStr.trim());
        } catch(e) {
            console.error('[CheckPhone] JSON解析失败:', e);
            throw new Error('生成内容解析失败');
        }
    },

    async storeGeneratedContent(parsed, dimensions, roundId) {
        const contactId = this.currentContactId;
        const now = Date.now();

        if (parsed.finance) {
            const items = [];
            for (const exp of (parsed.finance.expenses || [])) {
                items.push({ ownerContactId: contactId, type: 'expense', ...exp, timestamp: now, genRoundId: roundId });
            }
            for (const tr of (parsed.finance.transfers || [])) {
                items.push({ ownerContactId: contactId, type: 'transfer', ...tr, timestamp: now, genRoundId: roundId });
            }
            for (const order of (parsed.finance.orders || [])) {
                items.push({ ownerContactId: contactId, type: 'order', ...order, timestamp: now, genRoundId: roundId });
            }
            for (const del of (parsed.finance.delivery || [])) {
                items.push({ ownerContactId: contactId, type: 'delivery', ...del, timestamp: now, genRoundId: roundId });
            }
            for (const rp of (parsed.finance.redPackets || [])) {
                items.push({ ownerContactId: contactId, type: 'redpacket', ...rp, timestamp: now, genRoundId: roundId });
            }
            for (const ex of (parsed.finance.express || [])) {
                items.push({ ownerContactId: contactId, type: 'express', ...ex, timestamp: now, genRoundId: roundId });
            }
            for (const tx of (parsed.finance.taxi || [])) {
                items.push({ ownerContactId: contactId, type: 'taxi', ...tx, timestamp: now, genRoundId: roundId });
            }
            for (const tv of (parsed.finance.travel || [])) {
                items.push({ ownerContactId: contactId, type: 'travel', ...tv, timestamp: now, genRoundId: roundId });
            }
            if (items.length) await AppDB.phoneFinance.bulkAdd(items);
            // assets 单独 upsert（保持连续性）
            if (parsed.finance.assets) {
                const existingAsset = await AppDB.phoneFinance
                    .where('ownerContactId').equals(contactId)
                    .filter(i => i.type === 'assets')
                    .first();
                if (existingAsset) {
                    await AppDB.phoneFinance.update(existingAsset.id, { ...parsed.finance.assets, timestamp: now, genRoundId: roundId });
                } else {
                    await AppDB.phoneFinance.add({ ownerContactId: contactId, type: 'assets', ...parsed.finance.assets, timestamp: now, genRoundId: roundId });
                }
            }
        }

        if (parsed.browser) {
            const items = [];
            for (const s of (parsed.browser.searches || [])) {
                items.push({ ownerContactId: contactId, type: 'search', ...s, timestamp: now, genRoundId: roundId });
            }
            for (const h of (parsed.browser.history || [])) {
                items.push({ ownerContactId: contactId, type: 'history', ...h, timestamp: now, genRoundId: roundId });
            }
            for (const b of (parsed.browser.bookmarks || [])) {
                items.push({ ownerContactId: contactId, type: 'bookmark', ...b, timestamp: now, genRoundId: roundId });
            }
            if (items.length) await AppDB.phoneSearchHistory.bulkAdd(items);
        }

        if (parsed.memo) {
            const items = [];
            for (const d of (parsed.memo.diary || [])) {
                items.push({ ownerContactId: contactId, type: 'diary', ...d, timestamp: now, genRoundId: roundId });
            }
            for (const n of (parsed.memo.notes || [])) {
                items.push({ ownerContactId: contactId, type: 'note', ...n, timestamp: now, genRoundId: roundId });
            }
            for (const w of (parsed.memo.wishlist || [])) {
                items.push({ ownerContactId: contactId, type: 'wishlist', ...w, timestamp: now, genRoundId: roundId });
            }
            for (const dr of (parsed.memo.drafts || [])) {
                items.push({ ownerContactId: contactId, type: 'draft', ...dr, timestamp: now, genRoundId: roundId });
            }
            for (const enc of (parsed.memo.encrypted || [])) {
                items.push({ ownerContactId: contactId, type: 'encrypted', isLocked: true, ...enc, timestamp: now, genRoundId: roundId });
            }
            if (items.length) await AppDB.phoneMemos.bulkAdd(items);
        }

        if (parsed.calls) {
            const items = parsed.calls.map(c => ({ ownerContactId: contactId, recordType: 'call', ...c, timestamp: now, genRoundId: roundId }));
            if (items.length) await AppDB.phoneContacts.bulkAdd(items);
        }

        if (parsed.messages) {
            const items = parsed.messages.map(m => ({ ownerContactId: contactId, recordType: 'message', name: m.from, ...m, timestamp: now, genRoundId: roundId }));
            if (items.length) await AppDB.phoneContacts.bulkAdd(items);
        }

        if (parsed.album) {
            const items = parsed.album.map(a => ({ ownerContactId: contactId, ...a, timestamp: now, genRoundId: roundId }));
            if (items.length) await AppDB.phoneAlbum.bulkAdd(items);
        }

        if (parsed.health) {
            // 查询已有运动/睡眠日期，防止同日数据重复
            const existingHealth = await AppDB.phoneContent
                .where({ownerContactId: contactId, category: 'health'})
                .toArray();
            const existingExDates = new Set(existingHealth.filter(h => h.subType === 'exercise').map(h => h.data?.date));
            const existingSleepDates = new Set(existingHealth.filter(h => h.subType === 'sleep').map(h => h.data?.date));

            const items = [];
            for (const ex of (parsed.health.exercise || [])) {
                if (!existingExDates.has(ex.date)) {
                    items.push({ ownerContactId: contactId, category: 'health', subType: 'exercise', data: ex, timestamp: now, genRoundId: roundId });
                }
            }
            for (const sl of (parsed.health.sleep || [])) {
                if (!existingSleepDates.has(sl.date)) {
                    items.push({ ownerContactId: contactId, category: 'health', subType: 'sleep', data: sl, timestamp: now, genRoundId: roundId });
                }
            }
            for (const di of (parsed.health.diet || [])) {
                items.push({ ownerContactId: contactId, category: 'health', subType: 'diet', data: di, timestamp: now, genRoundId: roundId });
            }
            if (items.length) await AppDB.phoneContent.bulkAdd(items);
        }

        if (parsed.entertainment) {
            const items = [];
            for (const m of (parsed.entertainment.music || [])) {
                items.push({ ownerContactId: contactId, category: 'entertainment', subType: 'music', data: m, timestamp: now, genRoundId: roundId });
            }
            for (const mv of (parsed.entertainment.movies || [])) {
                items.push({ ownerContactId: contactId, category: 'entertainment', subType: 'movie', data: mv, timestamp: now, genRoundId: roundId });
            }
            for (const r of (parsed.entertainment.reading || [])) {
                items.push({ ownerContactId: contactId, category: 'entertainment', subType: 'reading', data: r, timestamp: now, genRoundId: roundId });
            }
            for (const g of (parsed.entertainment.gaming || [])) {
                items.push({ ownerContactId: contactId, category: 'entertainment', subType: 'game', data: g, timestamp: now, genRoundId: roundId });
            }
            if (items.length) await AppDB.phoneContent.bulkAdd(items);
        }

        if (parsed.settings) {
            const items = [];
            if (parsed.settings.alarms) {
                items.push({ ownerContactId: contactId, category: 'settings', subType: 'alarm', data: parsed.settings.alarms, timestamp: now, genRoundId: roundId });
            }
            if (parsed.settings.wifi) {
                items.push({ ownerContactId: contactId, category: 'settings', subType: 'wifi', data: parsed.settings.wifi, timestamp: now, genRoundId: roundId });
            }
            if (parsed.settings.wallpaper) {
                items.push({ ownerContactId: contactId, category: 'settings', subType: 'wallpaper', data: parsed.settings.wallpaper, timestamp: now, genRoundId: roundId });
            }
            if (parsed.settings.ringtone) {
                items.push({ ownerContactId: contactId, category: 'settings', subType: 'ringtone', data: parsed.settings.ringtone, timestamp: now, genRoundId: roundId });
            }
            if (parsed.settings.clipboard) {
                items.push({ ownerContactId: contactId, category: 'settings', subType: 'clipboard', data: parsed.settings.clipboard, timestamp: now, genRoundId: roundId });
            }
            if (items.length) await AppDB.phoneContent.bulkAdd(items);
        }

        if (parsed.screentime) {
            await AppDB.phoneContent.add({
                ownerContactId: contactId, category: 'settings', subType: 'screentime',
                data: parsed.screentime, timestamp: now, genRoundId: roundId
            });
        }

        if (parsed.appList) {
            await AppDB.phoneContent.add({
                ownerContactId: contactId, category: 'settings', subType: 'applist',
                data: parsed.appList, timestamp: now, genRoundId: roundId
            });
        }

        // 查手机记忆：不再需要快照重建，getInjectionContent 已改为实时查询
    },

    // ===================== 维度渲染路由 =====================

    async renderDimension(appType) {
        const body = document.getElementById('fp-detail-body');
        if (!body) return;
        body.innerHTML = '<div style="text-align:center;padding:40px;color:#999;">加载中...</div>';
        switch(appType) {
            case 'wallet': await this.renderWallet(body); break;
            case 'album': await this.renderAlbum(body); break;
            case 'browser': await this.renderBrowser(body); break;
            case 'memo': await this.renderMemo(body); break;
            case 'calls': await this.renderCalls(body); break;
            case 'health': await this.renderHealth(body); break;
            case 'entertainment': await this.renderEntertainment(body); break;
            default: body.innerHTML = '<div style="text-align:center;padding:40px;color:#999;">暂无数据</div>';
        }
    },

    // ===================== 钱包渲染器 =====================

    async renderWallet(body) {
        const items = (await AppDB.phoneFinance.where('ownerContactId').equals(this.currentContactId).toArray())
            .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
        if (!items.length) { body.innerHTML = '<div style="text-align:center;padding:40px;color:#999;">暂无经济记录</div>'; return; }

        const expenses = items.filter(i => i.type === 'expense');
        const transfers = items.filter(i => i.type === 'transfer');
        const redPackets = items.filter(i => i.type === 'redpacket');
        const orders = items.filter(i => i.type === 'order');
        const express = items.filter(i => i.type === 'express');
        const delivery = items.filter(i => i.type === 'delivery');
        const taxi = items.filter(i => i.type === 'taxi');
        const travel = items.filter(i => i.type === 'travel');
        const assets = items.find(i => i.type === 'assets');

        const totalExpense =
            expenses.reduce((s, e) => s + (e.amount || 0), 0) +
            transfers.filter(t => t.direction === 'out').reduce((s, t) => s + (t.amount || 0), 0) +
            redPackets.filter(r => r.direction === 'send').reduce((s, r) => s + (r.amount || 0), 0) +
            orders.reduce((s, o) => s + (o.amount || 0), 0) +
            delivery.reduce((s, d) => s + (d.amount || 0), 0) +
            taxi.reduce((s, t) => s + (t.cost || 0), 0) +
            travel.reduce((s, t) => s + (t.cost || 0), 0);

        const tabs = ['消费', '转账红包', '订单快递', '外卖', '出行', '资产'];
        let html = `<div class="fp-card" style="text-align:center;">
            <div style="font-size:12px;color:#999;">本期总支出</div>
            <div style="font-size:28px;font-weight:600;margin:4px 0;">¥${totalExpense.toFixed(2)}</div>
        </div>`;
        html += `<div class="fp-dim-tabs">${tabs.map((t, i) => `<div class="fp-dim-tab${i === 0 ? ' active' : ''}" data-tab="wallet-${i}">${t}</div>`).join('')}</div>`;

        // 消费
        html += `<div class="fp-tab-content" id="wallet-0">${this._renderByDate(expenses, 'phoneFinance', e => `
            <div class="fp-record${e.isDeleted ? ' fp-record-deleted' : ''}">
                <span class="fp-record-time">${e.time || ''}</span>
                <div class="fp-record-content">${e.merchant || '未知商家'}<span class="fp-tag">${e.category || ''}</span>
                    ${e.note ? `<div class="fp-record-meta">${e.note}</div>` : ''}
                </div>
                <span class="fp-amount-expense">-¥${(e.amount || 0).toFixed(2)}</span>
            </div>`)}</div>`;

        // 转账红包
        const transferAndRp = [
            ...transfers.map(t => ({ ...t, _sub: 'transfer' })),
            ...redPackets.map(r => ({ ...r, _sub: 'redpacket' }))
        ];
        html += `<div class="fp-tab-content" id="wallet-1" style="display:none">${this._renderByDate(transferAndRp, 'phoneFinance', o => {
            if (o._sub === 'redpacket') {
                const isOut = o.direction === 'send';
                return `<div class="fp-record${o.isDeleted ? ' fp-record-deleted' : ''}">
                    <span class="fp-record-time">${o.time || ''}</span>
                    <div class="fp-record-content">🧧 ${isOut ? '发给' : '收到'} ${o.target || ''}${o.note ? `<div class="fp-record-meta">${o.note}</div>` : ''}</div>
                    <span class="${isOut ? 'fp-amount-expense' : 'fp-amount-income'}">${isOut ? '-' : '+'}¥${(o.amount || 0).toFixed(2)}</span>
                </div>`;
            }
            return `<div class="fp-record${o.isDeleted ? ' fp-record-deleted' : ''}">
                <span class="fp-record-time">${o.time || ''}</span>
                <div class="fp-record-content">${o.target || '未知'}${o.note ? `<div class="fp-record-meta">${o.note}</div>` : ''}</div>
                <span class="${o.direction === 'in' ? 'fp-amount-income' : 'fp-amount-expense'}">${o.direction === 'in' ? '+' : '-'}¥${(o.amount || 0).toFixed(2)}</span>
            </div>`;
        })}</div>`;

        // 订单快递
        const orderAndExpress = [
            ...orders.map(o => ({ ...o, _sub: 'order' })),
            ...express.map(e => ({ ...e, _sub: 'express' }))
        ];
        html += `<div class="fp-tab-content" id="wallet-2" style="display:none">${this._renderByDate(orderAndExpress, 'phoneFinance', o => {
            if (o._sub === 'express') {
                return `<div class="fp-record${o.isDeleted ? ' fp-record-deleted' : ''}">
                    <span class="fp-record-time">${o.date || ''}</span>
                    <div class="fp-record-content">📦 ${o.item || '快递'}<span class="fp-tag">${o.courier || ''}</span>
                        <div class="fp-record-meta">${o.status || ''} · ${o.sender || ''} · ${o.address || ''}</div>
                    </div>
                </div>`;
            }
            return `<div class="fp-record${o.isDeleted ? ' fp-record-deleted' : ''}">
                <span class="fp-record-time">${o.date || ''}</span>
                <div class="fp-record-content">${o.item || '商品'}<span class="fp-tag">${o.platform || ''}</span>
                    <div class="fp-record-meta">${o.status || ''} · ${o.address || ''}</div>
                </div>
                <span class="fp-amount-expense">¥${(o.amount || 0).toFixed(2)}</span>
            </div>`;
        })}</div>`;

        // 外卖
        html += `<div class="fp-tab-content" id="wallet-3" style="display:none">${this._renderByDate(delivery, 'phoneFinance', d => `
            <div class="fp-record${d.isDeleted ? ' fp-record-deleted' : ''}">
                <span class="fp-record-time">${d.time || ''}</span>
                <div class="fp-record-content">${d.restaurant || '餐厅'}${d.portions > 1 ? ` · ${d.portions}人份` : ''}
                    <div class="fp-record-meta">${(d.items || []).join('、')}</div>
                </div>
                <span class="fp-amount-expense">¥${(d.amount || 0).toFixed(2)}</span>
            </div>`)}</div>`;

        // 出行
        const tripItems = [
            ...taxi.map(t => ({ ...t, _sub: 'taxi' })),
            ...travel.map(t => ({ ...t, _sub: 'travel' }))
        ];
        html += `<div class="fp-tab-content" id="wallet-4" style="display:none">${this._renderByDate(tripItems, 'phoneFinance', o => {
            if (o._sub === 'taxi') {
                return `<div class="fp-record${o.isDeleted ? ' fp-record-deleted' : ''}">
                    <span class="fp-record-time">${o.time || ''}</span>
                    <div class="fp-record-content">🚕 ${o.from || ''} → ${o.to || ''}<span class="fp-tag">${o.platform || ''}</span></div>
                    <span class="fp-amount-expense">¥${(o.cost || 0).toFixed(2)}</span>
                </div>`;
            }
            return `<div class="fp-record${o.isDeleted ? ' fp-record-deleted' : ''}">
                <span class="fp-record-time">${o.date || ''}</span>
                <div class="fp-record-content">${o.type || ''} · ${o.detail || ''}${o.companions ? `<div class="fp-record-meta">同行: ${o.companions}</div>` : ''}</div>
                <span class="fp-amount-expense">¥${(o.cost || 0).toFixed(2)}</span>
            </div>`;
        })}</div>`;

        // 资产
        html += `<div class="fp-tab-content" id="wallet-5" style="display:none">`;
        if (assets) {
            html += `<div class="fp-card">
                ${assets.savings != null ? `<div class="fp-record"><div class="fp-record-content">💰 储蓄</div><span>¥${assets.savings}</span></div>` : ''}
                ${assets.investments ? `<div class="fp-record"><div class="fp-record-content">📈 理财</div><span>${assets.investments}</span></div>` : ''}
                ${assets.property ? `<div class="fp-record"><div class="fp-record-content">🏠 房产</div><span>${assets.property}</span></div>` : ''}
                ${assets.vehicle ? `<div class="fp-record"><div class="fp-record-content">🚗 车辆</div><span>${assets.vehicle}</span></div>` : ''}
                ${assets.debts ? `<div class="fp-record"><div class="fp-record-content">💳 借贷</div><span>${assets.debts}</span></div>` : ''}
            </div>`;
        } else {
            html += '<div style="text-align:center;padding:20px;color:#999;">暂无资产信息</div>';
        }
        html += '</div>';

        body.innerHTML = html;
        this._bindTabEvents(body);
        this._attachTranslateToFindphoneItems(body);
    },

    // ===================== 相册渲染器 =====================

    async renderAlbum(body) {
        const items = await AppDB.phoneAlbum.where('ownerContactId').equals(this.currentContactId).toArray();
        if (!items.length) { body.innerHTML = '<div style="text-align:center;padding:40px;color:#999;">暂无相册记录</div>'; return; }

        const grouped = {};
        for (const item of items) {
            const key = item.date || '未知日期';
            if (!grouped[key]) grouped[key] = [];
            grouped[key].push(item);
        }

        let html = '';
        const sortedDates = Object.keys(grouped).sort().reverse();
        for (const date of sortedDates) {
            const photos = grouped[date].sort((a, b) => (b.time || '').localeCompare(a.time || ''));
            html += `<div class="fp-card"><div class="fp-card-header">${date}</div>
                <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">`;
            for (const p of photos) {
                const cls = p.isDeleted ? ' fp-record-deleted' : '';
                const bgStyle = p.type === 'screenshot'
                    ? 'background:#f5f5f5;border:2px solid #ddd;'
                    : 'background:linear-gradient(135deg, #f0f7ff, white);';
                const _pHasImg = typeof p.image === 'string' && p.image.startsWith('data:image');
                let _pInner;
                if (_pHasImg) {
                    _pInner = `<img src="${p.image}" alt="照片" class="fp-album-photo" style="width:100%;height:100%;object-fit:cover;display:block;border-radius:8px;min-height:80px;cursor:pointer;">`;
                } else {
                    _pInner = `${p.type === 'screenshot' ? '<div style="font-size:10px;color:#999;margin-bottom:2px;">📱 截图</div>' : ''}${p.description || '照片'}${(p.tags || []).length ? `<div style="margin-top:4px;">${p.tags.map(t => `<span class="fp-tag">${t}</span>`).join('')}</div>` : ''}${p.isHidden ? '<div style="font-size:10px;color:#e57373;margin-top:2px;">🔒 隐藏</div>' : ''}`;
                }
                html += `<div class="fp-record ${cls}"${this._recAttr(p, 'phoneAlbum')} style="${bgStyle}border-radius:8px;padding:${_pHasImg ? '0' : '8px'};min-height:80px;font-size:11px;color:#666;overflow:hidden;">${_pInner}</div>`;
            }
            html += '</div></div>';
        }

        body.innerHTML = html;
        this._attachTranslateToFindphoneItems(body);
    },

    // ===================== 浏览器渲染器 =====================

    async renderBrowser(body) {
        const items = await AppDB.phoneSearchHistory.where('ownerContactId').equals(this.currentContactId).toArray();
        if (!items.length) { body.innerHTML = '<div style="text-align:center;padding:40px;color:#999;">暂无浏览记录</div>'; return; }

        const searches = items.filter(i => i.type === 'search');
        const history = items.filter(i => i.type === 'history');
        const bookmarks = items.filter(i => i.type === 'bookmark');

        const tabs = ['搜索', '浏览', '收藏'];
        let html = `<div class="fp-dim-tabs">${tabs.map((t, i) => `<div class="fp-dim-tab${i === 0 ? ' active' : ''}" data-tab="browser-${i}">${t}</div>`).join('')}</div>`;

        // 搜索 - expandable resultSnippet
        html += `<div class="fp-tab-content" id="browser-0">${this._renderByDate(searches, 'phoneSearchHistory', s => {
            const hasSnippet = s.resultSnippet;
            return `<div class="fp-record${hasSnippet ? ' fp-expand-toggle' : ''}${s.isDeleted ? ' fp-record-deleted' : ''}">
                <span class="fp-record-time">${s.time || ''}</span>
                <div class="fp-record-content">🔍 ${s.query || ''}</div>
            </div>${hasSnippet ? `<div class="fp-expand-detail" style="display:none;padding:6px 12px 8px;font-size:12px;color:#888;background:#fafafa;border-top:1px solid #f0f0f0;">${s.resultSnippet}</div>` : ''}`;
        })}</div>`;

        // 浏览 - expandable summary
        html += `<div class="fp-tab-content" id="browser-1" style="display:none">${this._renderByDate(history, 'phoneSearchHistory', h => {
            const hasSummary = h.summary;
            return `<div class="fp-record${hasSummary ? ' fp-expand-toggle' : ''}${h.isDeleted ? ' fp-record-deleted' : ''}">
                <span class="fp-record-time">${h.time || ''}</span>
                <div class="fp-record-content">${h.title || '网页'}
                    <div class="fp-record-meta">${h.url || ''} · ${h.duration || ''}分钟</div>
                </div>
            </div>${hasSummary ? `<div class="fp-expand-detail" style="display:none;padding:6px 12px 8px;font-size:12px;color:#888;background:#fafafa;border-top:1px solid #f0f0f0;">${h.summary}</div>` : ''}`;
        })}</div>`;

        // 收藏 - foldable folders + expandable note
        const folderMap = {};
        for (const b of bookmarks) {
            const f = b.folder || '未分类';
            if (!folderMap[f]) folderMap[f] = [];
            folderMap[f].push(b);
        }
        let bmHtml = '';
        for (const [folder, bms] of Object.entries(folderMap)) {
            bmHtml += `<div class="fp-card"><div class="fp-card-header fp-folder-toggle" style="cursor:pointer;">📁 ${folder} <span style="float:right;color:#ccc;">▾</span></div><div class="fp-folder-content">`;
            for (const b of bms) {
                const hasNote = b.note;
                bmHtml += `<div class="fp-record${hasNote ? ' fp-expand-toggle' : ''}"${this._recAttr(b, 'phoneSearchHistory')}><div class="fp-record-content">${b.title || '书签'}<div class="fp-record-meta">${b.url || ''}</div></div></div>`;
                if (hasNote) {
                    bmHtml += `<div class="fp-expand-detail" style="display:none;padding:6px 12px 8px;font-size:12px;color:#888;background:#fafafa;border-top:1px solid #f0f0f0;">${b.note}</div>`;
                }
            }
            bmHtml += '</div></div>';
        }
        html += `<div class="fp-tab-content" id="browser-2" style="display:none">${bmHtml || '<div style="text-align:center;padding:20px;color:#999;">暂无收藏</div>'}</div>`;

        body.innerHTML = html;
        this._bindTabEvents(body);
        this._attachTranslateToFindphoneItems(body);
    },

    // ===================== 备忘录渲染器 =====================

    async renderMemo(body) {
        const items = await AppDB.phoneMemos.where('ownerContactId').equals(this.currentContactId).toArray();
        if (!items.length) { body.innerHTML = '<div style="text-align:center;padding:40px;color:#999;">暂无备忘录</div>'; return; }

        const diary = items.filter(i => i.type === 'diary');
        const notes = items.filter(i => i.type === 'note');
        const wishlist = items.filter(i => i.type === 'wishlist');
        const drafts = items.filter(i => i.type === 'draft');
        const encrypted = items.filter(i => i.type === 'encrypted');

        const tabs = ['日记', '便签', '愿望', '草稿', '加密'];
        let html = `<div class="fp-dim-tabs">${tabs.map((t, i) => `<div class="fp-dim-tab${i === 0 ? ' active' : ''}" data-tab="memo-${i}">${t}</div>`).join('')}</div>`;

        // 日记（按日期时间倒序）
        const sortedDiary = [...diary].sort((a, b) => {
            const dc = (b.date || '').localeCompare(a.date || '');
            return dc !== 0 ? dc : (b.time || '').localeCompare(a.time || '');
        });
        html += `<div class="fp-tab-content" id="memo-0">${this._renderRecords(sortedDiary, 'phoneMemos', d => `
            <div class="fp-card${d.isDeleted ? ' fp-record-deleted' : ''}">
                <div class="fp-card-header">${d.date || ''} ${d.time || ''} ${d.mood ? `<span class="fp-tag">${d.mood}</span>` : ''}</div>
                <div style="font-weight:500;margin-bottom:4px;">${d.title || '无标题'}</div>
                <div class="fp-diary-content fp-diary-collapsed">${d.content || ''}</div>
                <div class="fp-diary-toggle">展开全文 ▾</div>
            </div>`)}</div>`;

        // 便签（按日期分组排序）
        html += `<div class="fp-tab-content" id="memo-1" style="display:none">${this._renderByDate(notes, 'phoneMemos', n => `
            <div class="fp-record${n.isDeleted ? ' fp-record-deleted' : ''}">
                <span class="fp-record-time">${n.time || ''}</span>
                <div class="fp-record-content">${n.isDone ? '☑' : '☐'} ${n.content || ''}</div>
            </div>`)}</div>`;

        // 愿望（按添加日期倒序）
        const sortedWishlist = [...wishlist].sort((a, b) => (b.addedDate || '').localeCompare(a.addedDate || ''));
        html += `<div class="fp-tab-content" id="memo-2" style="display:none">${this._renderRecords(sortedWishlist, 'phoneMemos', w => `
            <div class="fp-record">
                <div class="fp-record-content">${w.content || ''}<span class="fp-tag">${w.priority || '中'}</span>
                    <div class="fp-record-meta">添加于 ${w.addedDate || ''}</div>
                </div>
            </div>`)}</div>`;

        // 草稿（按日期分组排序）
        html += `<div class="fp-tab-content" id="memo-3" style="display:none">${this._renderByDate(drafts, 'phoneMemos', d => `
            <div class="fp-record${d.isDeleted ? ' fp-record-deleted' : ''}">
                <span class="fp-record-time">${d.time || ''}</span>
                <div class="fp-record-content"><span style="color:#e57373;">[未发送]</span> 发给：${d.to || '未知'}
                    <div style="font-size:13px;color:#555;margin-top:4px;">${d.content || ''}</div>
                </div>
            </div>`)}</div>`;

        // 加密（按日期倒序）
        const sortedEncrypted = [...encrypted].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        html += `<div class="fp-tab-content" id="memo-4" style="display:none">${this._renderRecords(sortedEncrypted, 'phoneMemos', e => `
            <div class="fp-card">
                <div style="font-size:13px;color:#999;">🔒 加密笔记 · ${e.date || ''}</div>
                <div style="font-size:12px;color:#bbb;margin-top:4px;">提示：${e.hint || '无'}</div>
                <div style="font-size:12px;color:#ddd;margin-top:4px;">[内容已加密]</div>
            </div>`)}</div>`;

        body.innerHTML = html;
        this._bindTabEvents(body);
        this._attachTranslateToFindphoneItems(body);
    },

    // ===================== 通话渲染器 =====================

    async renderCalls(body) {
        const allItems = await AppDB.phoneContacts.where('ownerContactId').equals(this.currentContactId).toArray();
        if (!allItems.length) { body.innerHTML = '<div style="text-align:center;padding:40px;color:#999;">暂无通话记录</div>'; return; }

        const callItems = allItems.filter(i => i.recordType !== 'message');
        const msgItems = allItems.filter(i => i.recordType === 'message');

        // 通话 tab
        let callHtml = '';
        const callGrouped = {};
        for (const c of callItems) { const k = c.date || '未知日期'; if (!callGrouped[k]) callGrouped[k] = []; callGrouped[k].push(c); }
        const callDates = Object.keys(callGrouped).sort().reverse();
        if (!callDates.length) { callHtml = '<div style="text-align:center;padding:20px;color:#999;">暂无通话记录</div>'; }
        for (const date of callDates) {
            const calls = callGrouped[date].sort((a, b) => (b.time || '').localeCompare(a.time || ''));
            callHtml += `<div class="fp-card"><div class="fp-card-header">${date}</div>`;
            for (const c of calls) {
                const icon = c.type === 'outgoing' ? '↗' : c.type === 'missed' ? '✕' : '↙';
                const color = c.type === 'missed' ? 'color:#e57373;' : '';
                const dur = c.duration ? `${Math.floor(c.duration / 60)}分${c.duration % 60}秒` : '';
                const hour = parseInt((c.time || '').split(':')[0]);
                const isLateNight = hour >= 23 || hour < 6;
                const isMissed = c.type === 'missed';
                let bgStyle = '';
                if (isLateNight && isMissed) bgStyle = 'background:#ffe8e0;';
                else if (isMissed) bgStyle = 'background:#fff5f5;';
                else if (isLateNight) bgStyle = 'background:#fff8e1;';
                const hasHighlights = c.highlights && c.highlights.length > 0;
                callHtml += `<div class="fp-record${hasHighlights ? ' fp-expand-toggle' : ''}${c.isDeleted ? ' fp-record-deleted' : ''}"${this._recAttr(c, 'phoneContacts')} style="${bgStyle}">
                    <span class="fp-record-time">${c.time || ''}</span>
                    <div class="fp-record-content"><span style="${color}">${icon}</span> ${c.contact || '未知'}
                        ${dur ? `<div class="fp-record-meta">${dur}${hasHighlights ? ' · 点击查看通话内容' : ''}</div>` : ''}
                    </div>
                </div>`;
                if (hasHighlights) {
                    callHtml += `<div class="fp-expand-detail" style="display:none;padding:8px 12px;background:#fafafa;border-top:1px solid #f0f0f0;">`;
                    for (const h of c.highlights) {
                        const ts = h.sec != null ? `${Math.floor(h.sec / 60)}:${String(h.sec % 60).padStart(2, '0')}` : '';
                        const isSelf = h.speaker === '我';
                        callHtml += `<div style="margin:4px 0;font-size:12px;">
                            ${ts ? `<span style="color:#aaa;margin-right:6px;">${ts}</span>` : ''}
                            <span style="${isSelf ? 'color:#999;' : 'color:#333;font-weight:500;'}">${h.speaker || ''}:</span>
                            <span style="color:#555;">${h.content || ''}</span>
                        </div>`;
                    }
                    callHtml += '</div>';
                }
            }
            callHtml += '</div>';
        }

        // 短信 tab
        const msgHtml = this._renderByDate(msgItems, 'phoneContacts', m => {
            const typeMap = { '验证码': '🔑', '银行': '🏦', '快递': '📦', '服务': '📋', '社交': '💬' };
            const icon = typeMap[m.msgType] || '📩';
            return `<div class="fp-record${m.isDeleted ? ' fp-record-deleted' : ''}">
                <span class="fp-record-time">${m.time || ''}</span>
                <div class="fp-record-content">${icon} ${m.from || '未知'}<span class="fp-tag">${m.msgType || ''}</span>
                    <div class="fp-record-meta">${m.content || ''}</div>
                </div>
            </div>`;
        });

        const tabs = ['通话', '短信'];
        let html = `<div class="fp-dim-tabs">${tabs.map((t, i) => `<div class="fp-dim-tab${i === 0 ? ' active' : ''}" data-tab="calls-${i}">${t}</div>`).join('')}</div>`;
        html += `<div class="fp-tab-content" id="calls-0">${callHtml}</div>`;
        html += `<div class="fp-tab-content" id="calls-1" style="display:none">${msgHtml}</div>`;

        body.innerHTML = html;
        this._bindTabEvents(body);
        this._attachTranslateToFindphoneItems(body);
    },

    // ===================== 健康渲染器 =====================

    async renderHealth(body) {
        const items = await AppDB.phoneContent.where({ownerContactId: this.currentContactId, category: 'health'}).toArray();
        if (!items.length) { body.innerHTML = '<div style="text-align:center;padding:40px;color:#999;">暂无健康数据</div>'; return; }

        const exercise = items.filter(i => i.subType === 'exercise').map(i => ({ ...i.data, __fpId: i.id, __fpRound: i.genRoundId }));
        const sleep = items.filter(i => i.subType === 'sleep').map(i => ({ ...i.data, __fpId: i.id, __fpRound: i.genRoundId }));
        const diet = items.filter(i => i.subType === 'diet').map(i => ({ ...i.data, __fpId: i.id, __fpRound: i.genRoundId }));

        const tabs = ['运动', '睡眠', '饮食'];
        let html = `<div class="fp-dim-tabs">${tabs.map((t, i) => `<div class="fp-dim-tab${i === 0 ? ' active' : ''}" data-tab="health-${i}">${t}</div>`).join('')}</div>`;

        html += `<div class="fp-tab-content" id="health-0">${this._renderByDate(exercise, 'phoneContent', e => `
            <div class="fp-record">
                <div class="fp-record-content">🏃 ${e.steps || 0}步${e.workout ? ` · ${e.workout}` : ''}
                    ${e.duration ? `<div class="fp-record-meta">${e.duration}分钟</div>` : ''}
                </div>
            </div>`)}</div>`;

        html += `<div class="fp-tab-content" id="health-1" style="display:none">${this._renderByDate(sleep, 'phoneContent', s => {
            const qualityDot = s.quality === '好' ? '🟢' : s.quality === '一般' ? '🟡' : s.quality === '差' ? '🔴' : '';
            return `
            <div class="fp-record">
                <div class="fp-record-content">🌙 ${s.bedtime || ''} → ${s.wakeup || ''}
                    <div class="fp-record-meta">${qualityDot} 质量：${s.quality || '未知'}${s.note ? ` · ${s.note}` : ''}</div>
                </div>
            </div>`;
        })}</div>`;

        html += `<div class="fp-tab-content" id="health-2" style="display:none">${this._renderByDate(diet, 'phoneContent', d => `
            <div class="fp-record">
                <span class="fp-record-time">${d.time || ''}</span>
                <div class="fp-record-content">🍽 ${d.meal || ''}: ${d.content || ''}
                    ${d.calories ? `<div class="fp-record-meta">${d.calories}千卡</div>` : ''}
                </div>
            </div>`)}</div>`;

        body.innerHTML = html;
        this._bindTabEvents(body);
        this._attachTranslateToFindphoneItems(body);
    },

    // ===================== 娱乐渲染器 =====================

    async renderEntertainment(body) {
        const items = await AppDB.phoneContent.where({ownerContactId: this.currentContactId, category: 'entertainment'}).toArray();
        if (!items.length) { body.innerHTML = '<div style="text-align:center;padding:40px;color:#999;">暂无娱乐记录</div>'; return; }

        const music = items.filter(i => i.subType === 'music').map(i => ({ ...i.data, __fpId: i.id, __fpRound: i.genRoundId }));
        const movies = items.filter(i => i.subType === 'movie').map(i => ({ ...i.data, __fpId: i.id, __fpRound: i.genRoundId }));
        const reading = items.filter(i => i.subType === 'reading').map(i => ({ ...i.data, __fpId: i.id, __fpRound: i.genRoundId }));
        const gaming = items.filter(i => i.subType === 'game').map(i => ({ ...i.data, __fpId: i.id, __fpRound: i.genRoundId }));

        const tabs = ['音乐', '影视', '阅读', '游戏'];
        let html = `<div class="fp-dim-tabs">${tabs.map((t, i) => `<div class="fp-dim-tab${i === 0 ? ' active' : ''}" data-tab="ent-${i}">${t}</div>`).join('')}</div>`;

        html += `<div class="fp-tab-content" id="ent-0">${this._renderRecords(music, 'phoneContent', m => `
            <div class="fp-record">
                <div class="fp-record-content">🎵 ${m.title || '歌曲'} - ${m.artist || '未知'}
                    <div class="fp-record-meta">${m.playCount || 0}次${m.playlist ? ` · ${m.playlist}` : ''}${m.sharedWith ? ` · 与${m.sharedWith}共享` : ''}</div>
                </div>
            </div>`)}</div>`;

        html += `<div class="fp-tab-content" id="ent-1" style="display:none">${this._renderRecords(movies, 'phoneContent', m => `
            <div class="fp-record">
                <div class="fp-record-content">🎬 ${m.title || '影片'}
                    <div class="fp-record-meta">${m.progress || ''}${m.watchedAt ? ` · ${m.watchedAt}` : ''}${m.withWhom ? ` · 和${m.withWhom}一起` : ''}</div>
                </div>
            </div>`)}</div>`;

        html += `<div class="fp-tab-content" id="ent-2" style="display:none">${this._renderRecords(reading, 'phoneContent', r => `
            <div class="fp-record">
                <div class="fp-record-content">📖 ${r.title || '书籍'} · ${r.progress || ''}
                    ${r.highlight ? `<div class="fp-record-meta" style="font-style:italic;">"${r.highlight}"</div>` : ''}
                </div>
            </div>`)}</div>`;

        html += `<div class="fp-tab-content" id="ent-3" style="display:none">${this._renderRecords(gaming, 'phoneContent', g => `
            <div class="fp-record">
                <div class="fp-record-content">🎮 ${g.game || '游戏'} · ${g.todayMinutes || 0}分钟
                    <div class="fp-record-meta">${g.level || ''}${(g.friends || []).length ? ` · 好友：${g.friends.join('、')}` : ''}</div>
                </div>
            </div>`)}</div>`;

        body.innerHTML = html;
        this._bindTabEvents(body);
        this._attachTranslateToFindphoneItems(body);
    },

    // ===================== 设置子项渲染器 =====================

    async renderSettingsDetail(settingsType) {
        const body = document.getElementById('fp-detail-body');
        if (!body) return;
        body.innerHTML = '<div style="text-align:center;padding:40px;color:#999;">加载中...</div>';

        const items = (await AppDB.phoneContent.where({ownerContactId: this.currentContactId, category: 'settings'}).toArray())
            .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

        switch(settingsType) {
            case 'screentime': {
                const st = items.find(i => i.subType === 'screentime');
                if (!st || !st.data) { body.innerHTML = '<div style="text-align:center;padding:40px;color:#999;">暂无屏幕时间数据</div>'; return; }
                const data = st.data;
                let html = '<div class="fp-card"><div class="fp-card-header">今日使用概览</div>';
                html += `<div class="fp-record"><div class="fp-record-content">📱 拿起手机</div><span>${data.pickups || 0}次</span></div>`;
                html += `<div class="fp-record"><div class="fp-record-content">🔓 首次解锁</div><span>${data.firstUnlock || '--'}</span></div>`;
                html += `<div class="fp-record"><div class="fp-record-content">💤 最后活跃</div><span>${data.lastActive || '--'}</span></div>`;
                html += '</div>';
                if (data.daily && data.daily.length) {
                    html += '<div class="fp-card"><div class="fp-card-header">App使用时长排行</div>';
                    const sorted = [...data.daily].sort((a, b) => (b.minutes || 0) - (a.minutes || 0));
                    for (const app of sorted) {
                        const pct = Math.min(100, ((app.minutes || 0) / (sorted[0].minutes || 1)) * 100);
                        html += `<div class="fp-record">
                            <div class="fp-record-content">${app.app || '未知'}<span class="fp-tag">${app.category || ''}</span>
                                <div style="background:#f0f0f0;height:4px;border-radius:2px;margin-top:4px;">
                                    <div style="background:#666;height:4px;border-radius:2px;width:${pct}%;"></div>
                                </div>
                            </div>
                            <span style="font-size:12px;color:#999;min-width:50px;text-align:right;">${app.minutes}分钟</span>
                        </div>`;
                    }
                    html += '</div>';
                }
                body.innerHTML = html;
                break;
            }
            case 'applist': {
                const al = items.find(i => i.subType === 'applist');
                if (!al || !al.data) { body.innerHTML = '<div style="text-align:center;padding:40px;color:#999;">暂无App列表</div>'; return; }
                const apps = al.data;
                const byCategory = {};
                for (const app of apps) {
                    const cat = app.category || '其他';
                    if (!byCategory[cat]) byCategory[cat] = [];
                    byCategory[cat].push(app);
                }
                let html = '';
                for (const [cat, list] of Object.entries(byCategory)) {
                    html += `<div class="fp-card"><div class="fp-card-header">${cat}</div>`;
                    for (const app of list) {
                        html += `<div class="fp-record">
                            <div class="fp-record-content">${app.name || '未知App'}
                                ${app.installedDaysAgo != null && app.installedDaysAgo <= 3 ? '<span class="fp-tag" style="background:#e8f5e9;color:#4caf50;">新安装</span>' : ''}
                                ${app.isHidden ? '<span class="fp-tag" style="background:#fce4ec;color:#e57373;">已隐藏</span>' : ''}
                            </div>
                        </div>`;
                    }
                    html += '</div>';
                }
                body.innerHTML = html;
                break;
            }
            case 'alarm': {
                const al = items.find(i => i.subType === 'alarm');
                if (!al || !al.data) { body.innerHTML = '<div style="text-align:center;padding:40px;color:#999;">暂无闹钟</div>'; return; }
                let html = '<div class="fp-card">';
                for (const a of al.data) {
                    html += `<div class="fp-record">
                        <span style="font-size:28px;font-weight:300;min-width:80px;">${a.time || '--:--'}</span>
                        <div class="fp-record-content">${a.label || '闹钟'}
                            <div class="fp-record-meta">${a.repeat || '单次'}</div>
                        </div>
                        <span style="font-size:12px;color:${a.enabled ? '#4caf50' : '#ccc'};">${a.enabled ? '开' : '关'}</span>
                    </div>`;
                }
                html += '</div>';
                body.innerHTML = html;
                break;
            }
            case 'wifi': {
                const wf = items.find(i => i.subType === 'wifi');
                if (!wf || !wf.data) { body.innerHTML = '<div style="text-align:center;padding:40px;color:#999;">暂无WiFi记录</div>'; return; }
                let html = '<div class="fp-card">';
                for (const w of wf.data) {
                    html += `<div class="fp-record">
                        <div class="fp-record-content">📶 ${w.name || '未知WiFi'}
                            <div class="fp-record-meta">${w.lastConnected || ''} · ${w.location || ''}</div>
                        </div>
                    </div>`;
                }
                html += '</div>';
                body.innerHTML = html;
                break;
            }
            case 'wallpaper': {
                const wp = items.find(i => i.subType === 'wallpaper');
                const rt = items.find(i => i.subType === 'ringtone');
                let html = '';
                if (wp && wp.data) {
                    html += `<div class="fp-card"><div class="fp-card-header">壁纸</div>
                        <div class="fp-record"><div class="fp-record-content">🔒 锁屏：${wp.data.lockscreen || '默认'}</div></div>
                        <div class="fp-record"><div class="fp-record-content">🏠 主屏：${wp.data.homescreen || '默认'}</div></div>
                    </div>`;
                }
                if (rt && rt.data) {
                    html += `<div class="fp-card"><div class="fp-card-header">铃声</div>
                        <div class="fp-record"><div class="fp-record-content">🔔 默认铃声：${rt.data.default || '默认'}</div></div>`;
                    if (rt.data.special && rt.data.special.length) {
                        for (const s of rt.data.special) {
                            html += `<div class="fp-record"><div class="fp-record-content">💕 ${s.contact || ''}：${s.ringtone || ''}</div></div>`;
                        }
                    }
                    html += '</div>';
                }
                if (!html) html = '<div style="text-align:center;padding:40px;color:#999;">暂无壁纸/铃声信息</div>';
                body.innerHTML = html;
                break;
            }
            case 'clipboard': {
                const cb = items.find(i => i.subType === 'clipboard');
                if (!cb || !cb.data || !cb.data.length) {
                    body.innerHTML = '<div style="text-align:center;padding:40px;color:#999;">暂无剪贴板记录</div>';
                    return;
                }
                const sortedClipboard = [...cb.data].sort((a, b) => {
                    const dc = (b.date || '').localeCompare(a.date || '');
                    return dc !== 0 ? dc : (b.time || b.copiedAt || '').localeCompare(a.time || a.copiedAt || '');
                });
                let html = '<div class="fp-card">';
                for (const c of sortedClipboard) {
                    html += `<div class="fp-record">
                        <span class="fp-record-time">${c.copiedAt || c.time || ''}</span>
                        <div class="fp-record-content">📋 ${c.content || ''}
                            ${c.source ? `<div class="fp-record-meta">来源：${c.source}</div>` : ''}
                        </div>
                    </div>`;
                }
                html += '</div>';
                body.innerHTML = html;
                break;
            }
            default:
                body.innerHTML = '<div style="text-align:center;padding:40px;color:#999;">暂无数据</div>';
        }
        this._attachTranslateToFindphoneItems(body);
    },

    // ===================== 辅助方法 =====================

    // 长按删除：生成记录元素的 data 属性（o 可为 DB 记录或 {...data,__fpId,__fpRound}）
    _recAttr(o, table) {
        if (!o) return '';
        const id = o.id != null ? o.id : o.__fpId;
        if (id == null) return '';
        const round = (o.genRoundId != null ? o.genRoundId : o.__fpRound) || '';
        return ` data-fp-id="${id}" data-fp-table="${table}" data-fp-round="${round}"`;
    },

    // 在 renderFn 产出的首个记录根元素上注入 data 属性
    _injectRecAttr(html, item, table) {
        if (!table || typeof html !== 'string') return html;
        const attr = this._recAttr(item, table);
        if (!attr) return html;
        return html.replace(/<div class="fp-(?:record|card)[^"]*"/, m => m + attr);
    },

    _renderRecords(items, table, renderFn) {
        if (typeof table === 'function' && renderFn === undefined) { renderFn = table; table = null; }
        if (!items || !items.length) return '<div style="text-align:center;padding:20px;color:#999;">暂无记录</div>';
        return '<div class="fp-card">' + items.map(it => this._injectRecAttr(renderFn(it), it, table)).join('') + '</div>';
    },

    _renderByDate(items, table, renderFn) {
        if (typeof table === 'function' && renderFn === undefined) { renderFn = table; table = null; }
        if (!items || !items.length) return '<div style="text-align:center;padding:20px;color:#999;">暂无记录</div>';
        const grouped = {};
        for (const item of items) {
            const key = item.date || '未知日期';
            if (!grouped[key]) grouped[key] = [];
            grouped[key].push(item);
        }
        let html = '';
        const sortedDates = Object.keys(grouped).sort().reverse();
        for (const date of sortedDates) {
            const sorted = grouped[date].sort((a, b) => (b.time || '').localeCompare(a.time || ''));
            html += `<div class="fp-card"><div class="fp-card-header">${date}</div>` + sorted.map(it => this._injectRecAttr(renderFn(it), it, table)).join('') + '</div>';
        }
        return html;
    },

    _bindTabEvents(container) {
        const tabs = container.querySelectorAll('.fp-dim-tab');
        tabs.forEach(tab => {
            tab.addEventListener('click', () => {
                tabs.forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                const targetId = tab.dataset.tab;
                container.querySelectorAll('.fp-tab-content').forEach(c => {
                    c.style.display = c.id === targetId ? '' : 'none';
                });
                vibrate();
            });
        });
    },

    // 【全局翻译】查手机各 app 通用：扫描 .fp-card / .fp-record 叶子节点，挂翻译白点 + 双击触发
    _attachTranslateToFindphoneItems(container) {
        if (!container || typeof TranslationManager === 'undefined') return;
        const items = container.querySelectorAll('.fp-card, .fp-record');
        items.forEach(item => {
            if (item.dataset.translationAttached === '1') return;
            // 跳过包含其他 .fp-card/.fp-record 的容器（仅叶子节点挂载）
            if (item.querySelector('.fp-card, .fp-record')) return;
            const text = item.textContent.trim();
            if (!text) return;
            TranslationManager.attachInlineTranslate(item, { text });
        });
    },

    // ===================== 强制解锁面板 =====================

    showForcePanel() {
        const panel = document.getElementById('fp-force-panel');
        if (panel) panel.style.display = '';
    },

    hideForcePanel() {
        const panel = document.getElementById('fp-force-panel');
        if (panel) panel.style.display = 'none';
    },

    async forceBypass() {
        this.hideForcePanel();

        // 显示解锁动画遮罩
        const overlay = document.getElementById('fp-bypass-overlay');
        if (overlay) overlay.style.display = '';

        // 骰子判定：20% 概率被发现
        const discovered = Math.random() < 0.2;

        // 记录日志
        await AppDB.phoneCheckLogs.add({
            contactId: this.currentContactId,
            direction: 'outgoing',
            timestamp: Date.now(),
            wasDiscovered: discovered,
            summary: discovered ? '强制解锁手机时被发现了' : '强制解锁并查看了手机'
        });

        // Phase 5:监视机器人联动
        if (typeof SpyRobotManager !== 'undefined') {
            if (discovered) {
                // 强制解锁被发现 → 若该联系人有 active robot,risk +20(char 警觉)
                const _robot = SpyRobotManager.activeDeployments?.[String(this.currentContactId)];
                if (_robot) {
                    _robot.risk = Math.min(100, (_robot.risk || 0) + 20);
                    try { await AppDB.spyRobots.put(_robot); } catch (e) {}
                    try { SpyRobotManager.updateFloatingWidget(this.currentContactId); } catch (e) {}
                    SpyRobotManager.showToast('⚠ 查手机被发现,监视机器人风险 +20');
                }
            } else if (typeof SpyRobotManager.addIntelPoints === 'function') {
                // 强制解锁未被发现 → +15 情报值
                SpyRobotManager.addIntelPoints(15, '🔓 暴力解锁(未被发现)', 'force_unlock').catch(() => {});
            }
        }

        // 等待动画
        await new Promise(r => setTimeout(r, 1200));

        // 移除遮罩
        if (overlay) overlay.style.display = 'none';

        // 进入桌面（此方法内会将 riskPercent 重置为 0）
        this.isUnlocked = true;
        this.enterDesktop();

        // enterDesktop 之后再叠加 30% 惩罚
        this.riskPercent = 30;
        this.updateRiskBar();

        // 被发现提示
        if (discovered) {
            this.showToast('对方似乎察觉到了什么...');
        }
    }
};

// ==================== AI手机微信管理器 ====================
const FPWechatManager = {
    ownerContactId: null,      // 当前查看的微信联系人ID（= CheckPhoneManager.currentContactId）
    currentRelationId: null,   // 当前聊天的关系ID
    wechatRelations: [],       // 有微信的关系列表

    init() {
        this.bindEvents();
    },

    bindEvents() {
        // 标签页切换（仅 #fp-wechat 内部）
        document.querySelectorAll('#fp-wechat .wechat-tab').forEach(tab => {
            tab.addEventListener('click', () => {
                const targetTab = tab.dataset.tab;
                if (!targetTab) return;
                this._fromMeToMoments = false; // 底部Tab切换清除标记
                document.querySelectorAll('#fp-wechat .wechat-tab').forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                document.querySelectorAll('#fp-wechat .wechat-tab-content').forEach(c => c.classList.remove('active'));
                const target = document.getElementById(`fp-wechat-${targetTab}`);
                if (target) target.classList.add('active');
                if (targetTab === 'moments') this.renderMomentsList();
                vibrate();
            });
        });

        // 聊天窗口返回按钮
        const chatBackBtn = document.getElementById('fp-chat-back-btn');
        if (chatBackBtn) {
            chatBackBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.closeFpChat();
            });
        }

        // 聊天窗口更多按钮 → 打开设置
        const chatMoreBtn = document.getElementById('fp-chat-more-btn');
        if (chatMoreBtn) {
            chatMoreBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.openFpChatSettings();
            });
        }

        // 设置页返回按钮 → 关闭设置
        const settingsBackBtn = document.getElementById('fp-chat-settings-back');
        if (settingsBackBtn) {
            settingsBackBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.closeFpChatSettings();
            });
        }

        // 发送按钮
        const sendBtn = document.getElementById('fp-chat-send-btn');
        if (sendBtn) {
            sendBtn.addEventListener('click', () => {
                // 后续Step实现具体发送逻辑
                vibrate();
            });
        }

        // 输入框回车发送
        const chatInput = document.getElementById('fp-chat-input');
        if (chatInput) {
            chatInput.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    // 后续Step实现具体发送逻辑
                    vibrate();
                }
            });
        }

        // “我”页 - 个人信息卡点击
        const meProfileCard = document.getElementById('fp-me-profile-card');
        if (meProfileCard) {
            meProfileCard.addEventListener('click', () => {
                this.openMeProfile();
                vibrate();
            });
        }

        // “我”页 - 支付入口
        const meWallet = document.getElementById('fp-me-wallet');
        if (meWallet) {
            meWallet.addEventListener('click', () => {
                this.openFpWallet();
                vibrate();
            });
        }

        // “我”页 - 朋友圈入口
        const meMoments = document.getElementById('fp-me-moments');
        if (meMoments) {
            meMoments.addEventListener('click', () => {
                this._fromMeToMoments = true; // 标记来自“我”Tab
                // 切换到朋友圈Tab
                document.querySelectorAll('#fp-wechat .wechat-tab').forEach(t => t.classList.remove('active'));
                document.querySelectorAll('#fp-wechat .wechat-tab-content').forEach(c => c.classList.remove('active'));
                const momentsTab = document.querySelector('#fp-wechat .wechat-tab[data-tab="moments"]');
                const momentsContent = document.getElementById('fp-wechat-moments');
                if (momentsTab) momentsTab.classList.add('active');
                if (momentsContent) momentsContent.classList.add('active');
                this.renderMomentsList();
                vibrate();
            });
        }

        // 个人信息页返回
        const meProfileBack = document.getElementById('fp-me-profile-back');
        if (meProfileBack) {
            meProfileBack.addEventListener('click', () => {
                NavigationManager.navigate('fp-wechat');
                vibrate();
            });
        }

        // 联系人详情页返回
        const contactDetailBack = document.getElementById('fp-contact-detail-back');
        if (contactDetailBack) {
            contactDetailBack.addEventListener('click', () => {
                NavigationManager.navigate('fp-wechat');
                vibrate();
            });
        }

        // 联系人详情页 - 发消息按钮
        const contactMsgBtn = document.getElementById('fp-contact-message-btn');
        if (contactMsgBtn) {
            contactMsgBtn.addEventListener('click', () => {
                if (this._currentDetailRelation) {
                    this.openChat(this._currentDetailRelation);
                }
                vibrate();
            });
        }

        // fp-wechat 返回按钮：如果从“我”Tab进入朋友圈，先回“我”Tab
        const fpWechatBack = document.getElementById('fp-wechat-back');
        if (fpWechatBack) {
            fpWechatBack.addEventListener('click', () => {
                if (this._fromMeToMoments) {
                    this._fromMeToMoments = false;
                    document.querySelectorAll('#fp-wechat .wechat-tab').forEach(t => t.classList.remove('active'));
                    document.querySelectorAll('#fp-wechat .wechat-tab-content').forEach(c => c.classList.remove('active'));
                    const meTab = document.querySelector('#fp-wechat .wechat-tab[data-tab="me"]');
                    const meContent = document.getElementById('fp-wechat-me');
                    if (meTab) meTab.classList.add('active');
                    if (meContent) meContent.classList.add('active');
                } else {
                    NavigationManager.navigate('fp-desktop');
                }
                vibrate();
            });
        }

        // 支付页返回
        const fpWalletBack = document.getElementById('fp-wallet-back');
        if (fpWalletBack) {
            fpWalletBack.addEventListener('click', () => {
                NavigationManager.navigate('fp-wechat');
                vibrate();
            });
        }

        // 支付页明细入口
        const fpWalletDetailBtn = document.getElementById('fp-wallet-detail-btn');
        if (fpWalletDetailBtn) {
            fpWalletDetailBtn.addEventListener('click', () => {
                this.openFpTransactions();
                vibrate();
            });
        }

        // 账单明细页返回
        const fpWalletTransBack = document.getElementById('fp-wallet-trans-back');
        if (fpWalletTransBack) {
            fpWalletTransBack.addEventListener('click', () => {
                NavigationManager.navigate('fp-wallet');
                vibrate();
            });
        }
    },

    async open() {
        this.ownerContactId = CheckPhoneManager.currentContactId;
        if (!this.ownerContactId) return;

        await this.loadWechatRelations();
        await this.renderChatList();
        this.renderContacts();
        await this.renderMeTab();
        await this.renderMomentsHeader();
        await this.renderMomentsList();

        // 重置到聊天tab
        document.querySelectorAll('#fp-wechat .wechat-tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('#fp-wechat .wechat-tab-content').forEach(c => c.classList.remove('active'));
        const firstTab = document.querySelector('#fp-wechat .wechat-tab[data-tab="chats"]');
        const firstContent = document.getElementById('fp-wechat-chats');
        if (firstTab) firstTab.classList.add('active');
        if (firstContent) firstContent.classList.add('active');

        NavigationManager.navigate('fp-wechat');
    },

    async loadWechatRelations() {
        const contact = await AppDB.contacts.get(this.ownerContactId);
        if (!contact?.persona?.id) {
            this.wechatRelations = [];
            return;
        }
        const personaId = Number(contact.persona.id);
        const allRelations = await RelationshipManager.getFullNetwork('persona', personaId);

        // 合并：关系网 hasWechat 的 + char 在主微信实际加的 linked persona 好友（targetType==='linked'）
        // 仅取 _direction==='outgoing'（char 主动建立的关系）——
        //   incoming 关系的 displayName/displayAvatar 指向 char 本人（relationship.js add 58-74），
        //   渲染会错位；只取 outgoing 既扩进 linked 好友，又规避该既有显示错位
        const merged = allRelations.filter(r =>
            r._direction === 'outgoing' && (r.hasWechat === true || r.targetType === 'linked')
        );

        // 去重：同一 linked 人设只保留一条（按对方 persona id）；npc 按关系记录 id（各自独立，永不 incoming）
        const seen = new Set();
        const deduped = [];
        for (const r of merged) {
            const key = (r.targetType === 'linked' && r.targetId != null)
                ? 'p' + r.targetId
                : 'r' + r.id;
            if (seen.has(key)) continue;
            seen.add(key);
            deduped.push(r);
        }
        this.wechatRelations = deduped;
    },

    async renderChatList() {
        const chatListEl = document.getElementById('fp-chat-list');
        if (!chatListEl) return;
        chatListEl.innerHTML = '';

        if (this.wechatRelations.length === 0) {
            chatListEl.innerHTML = '<div style="text-align:center;color:#999;padding:40px;">暂无聊天记录</div>';
            return;
        }

        const chatItems = [];
        for (const relation of this.wechatRelations) {
            const lastMsg = await AppDB.phoneChatLogs
                .where('[ownerContactId+npcRelationshipId]')
                .equals([this.ownerContactId, relation.id])
                .reverse()
                .first();
            chatItems.push({ relation, lastMsg, timestamp: lastMsg?.timestamp || 0 });
        }

        chatItems.sort((a, b) => b.timestamp - a.timestamp);

        for (const item of chatItems) {
            const name = item.relation.wechatRemark || item.relation.displayName || '未知';
            const avatarSrc = item.relation.displayAvatar;
            const lastText = item.lastMsg?.content || '';
            const timeStr = item.lastMsg ? this.formatTime(item.lastMsg.timestamp) : '';

            const chatItem = document.createElement('div');
            chatItem.className = 'chat-item';
            chatItem.innerHTML = `
                <div class="chat-avatar">${this.buildAvatarHtml(avatarSrc, name)}</div>
                <div class="chat-info">
                    <div class="chat-top">
                        <div class="chat-name">${this.escapeHtml(name)}</div>
                        <div class="chat-time">${this.escapeHtml(timeStr)}</div>
                    </div>
                    <div class="chat-preview">${this.escapeHtml(this.truncate(lastText, 30))}</div>
                </div>
            `;
            chatItem.addEventListener('click', () => {
                this.openChat(item.relation);
                vibrate();
            });
            chatListEl.appendChild(chatItem);
        }
    },

    renderContacts() {
        const listEl = document.getElementById('fp-contacts-list');
        if (!listEl) return;

        // 只移除动态联系人，保留特殊入口组
        const dynamicItems = listEl.querySelectorAll('.contact-item:not(.special)');
        dynamicItems.forEach(item => item.remove());

        if (this.wechatRelations.length === 0) return;

        for (const relation of this.wechatRelations) {
            const name = relation.wechatRemark || relation.displayName || '未知';
            const avatarSrc = relation.displayAvatar;

            const item = document.createElement('div');
            item.className = 'contact-item';
            item.innerHTML = `
                <div class="contact-avatar">${this.buildAvatarHtml(avatarSrc, name)}</div>
                <div class="contact-info">
                    <div class="contact-name">${this.escapeHtml(name)}</div>
                </div>
            `;
            item.addEventListener('click', () => {
                this.openContactDetail(relation);
                vibrate();
            });
            listEl.appendChild(item);
        }
    },

    async renderMeTab() {
        const contact = await AppDB.contacts.get(this.ownerContactId);
        const persona = contact?.persona;
        if (!persona) return;

        const name = persona.wechatName || persona.name || '未知';
        const avatar = persona.avatar;
        const wechatId = persona.wechatId || '';
        const signature = persona.signature || '';

        // 更新已有DOM元素
        const nicknameEl = document.getElementById('fp-me-nickname-display');
        if (nicknameEl) nicknameEl.textContent = name;

        const wechatIdEl = document.getElementById('fp-me-wechat-id-display');
        if (wechatIdEl) wechatIdEl.textContent = wechatId ? `微信号: ${wechatId}` : '微信号: 未设置';

        const signatureEl = document.getElementById('fp-me-signature-display');
        if (signatureEl) signatureEl.textContent = signature;

        const avatarEl = document.getElementById('fp-me-avatar-display');
        if (avatarEl && this.isValidAvatarUrl(avatar)) {
            avatarEl.innerHTML = `<img src="${this.escapeHtml(avatar)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;
        }
    },

    async renderMomentsHeader() {
        const contact = await AppDB.contacts.get(this.ownerContactId);
        const persona = contact?.persona;

        // 背景图
        const coverEl = document.getElementById('fp-moments-cover');
        if (coverEl) {
            const coverUrl = contact?.momentsCover;
            if (coverUrl && this.isValidAvatarUrl(coverUrl)) {
                coverEl.style.backgroundImage = `url(${coverUrl})`;
                coverEl.style.backgroundSize = 'cover';
                coverEl.style.backgroundPosition = 'center';
            }
        }

        // 头像
        const avatarEl = document.getElementById('fp-moments-avatar');
        if (avatarEl && persona) {
            if (this.isValidAvatarUrl(persona.avatar)) {
                avatarEl.innerHTML = `<img src="${this.escapeHtml(persona.avatar)}" style="width:100%;height:100%;object-fit:cover;border-radius:6px;">`;
            }
        }

        // 昵称
        const usernameEl = document.getElementById('fp-moments-username');
        if (usernameEl && persona) {
            usernameEl.textContent = persona.wechatName || persona.name || '未设置昵称';
        }

        // 签名
        const sigEl = document.getElementById('fp-moments-signature');
        if (sigEl && persona) {
            sigEl.textContent = persona.signature || '';
        }
        // 列表内容由 renderMomentsList 统一管理（含空态），此处不再写占位
    },

    // 同步并渲染 char 在主微信发的朋友圈
    // 数据源：appSettings['contact_moments_' + ownerContactId]（与主微信 AI 发动态写入键同一 id 空间，
    //   见 wechat.js:33533/42276）。渲染逐字照搬 wechat.js ContactMomentsManager.renderMoments
    //   (38578-38697) 与 bindImageClickEvents (38703-38715)，仅做必要差异：容器 id / 数据键 /
    //   头像源(char persona) / 跨文件用 window.MomentsManager 守卫 / 选择器限域 /
    //   images 数组防御 + imgDesc 空值防御（对合法数据行为完全一致）
    async renderMomentsList() {
        const container = document.getElementById('fp-moments-list');
        if (!container) return;

        let moments = [];
        try {
            const momentsRecord = await AppDB.appSettings.get('contact_moments_' + this.ownerContactId);
            moments = Array.isArray(momentsRecord?.value) ? momentsRecord.value.slice() : [];
        } catch (e) {
            console.warn('[FPWechat] 读取朋友圈失败:', e);
            moments = [];
        }

        // 按时间排序（最新在前）
        moments.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

        if (moments.length === 0) {
            container.innerHTML = `
                <div class="moments-empty" style="text-align: center; padding: 60px 20px; color: #999;">
                    <div style="font-size: 48px; margin-bottom: 12px; opacity: 0.3;">📝</div>
                    <p>暂无朋友圈动态</p>
                </div>
            `;
            return;
        }

        // 主微信 ContactMomentsManager 用 this.currentContact.avatar；此处用 char persona 头像（与 renderMomentsHeader 同源）
        let charAvatar = '';
        try {
            const c = await AppDB.contacts.get(this.ownerContactId);
            charAvatar = c?.persona?.avatar || '';
        } catch (e) { /* ignore */ }

        const _emoji = (t) => (window.MomentsManager && typeof MomentsManager.convertBracketEmoji === 'function')
            ? MomentsManager.convertBracketEmoji(t || '')
            : this.escapeHtml(t || '');
        const _fmtTime = (ts) => (window.MomentsManager && typeof MomentsManager.formatTime === 'function')
            ? MomentsManager.formatTime(ts)
            : this.formatTime(ts);

        container.innerHTML = moments.map(moment => {
            const _imgs = Array.isArray(moment.images) ? moment.images : [];
            let imageClass = 'multi';
            if (_imgs.length === 1) imageClass = 'single';
            else if (_imgs.length === 2) imageClass = 'double';

            const imagesHtml = _imgs.length > 0 ? `
                <div class="moment-images ${imageClass}">
                    ${_imgs.map((img, index) => {
                        const imageType = moment.imageTypes && moment.imageTypes[index];
                        if (imageType === 'text') {
                            return `
                                <div class="moment-image moment-image-text" data-description="${img}" data-index="${index}" style="background: #f0f0f0; display: flex; align-items: center; justify-content: center; cursor: pointer; border: 1px solid #e0e0e0;">
                                    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#999" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                        <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                                        <circle cx="8.5" cy="8.5" r="1.5"></circle>
                                        <polyline points="21 15 16 10 5 21"></polyline>
                                        <line x1="12" y1="12" x2="16" y2="16"></line>
                                        <line x1="8" y1="16" x2="12" y2="20"></line>
                                    </svg>
                                </div>
                            `;
                        } else {
                            const imgUrl = typeof img === 'string' ? img : (img && img.url) || '';
                            const imgDesc = (typeof img === 'object' && img) ? (img.description || '点击查看图片详情') : '点击查看图片详情';
                            return `
                                <div class="moment-image" data-description="${String(imgDesc).replace(/"/g, '&quot;')}" data-index="${index}">
                                    <img src="${imgUrl}" alt="朋友圈图片">
                                </div>
                            `;
                        }
                    }).join('')}
                </div>
            ` : '';

            let interactionsHtml = '';
            const hasLikes = moment.likes && moment.likes.length > 0;
            const hasComments = moment.comments && moment.comments.length > 0;

            if (hasLikes || hasComments) {
                interactionsHtml = '<div class="moment-interactions">';

                if (hasLikes) {
                    interactionsHtml += `
                        <div class="moment-likes">
                            <span class="moment-likes-icon">❤</span>
                            <span class="moment-likes-list">${moment.likes.join(', ')}</span>
                        </div>
                    `;
                }

                if (hasComments) {
                    interactionsHtml += '<div class="moment-comments">';
                    moment.comments.forEach((comment, idx) => {
                        const replyText = comment.replyTo ?
                            `<span class="moment-comment-author">${comment.author}</span>回复<span class="moment-comment-author">${comment.replyTo}</span>: ` :
                            `<span class="moment-comment-author">${comment.author}</span>: `;
                        interactionsHtml += `
                            <div class="moment-comment-item" data-moment-id="${moment.id}" data-author="${comment.author}" data-comment-index="${idx}">
                                ${replyText}<span class="moment-comment-content">${_emoji(comment.content)}</span>
                            </div>
                        `;
                    });
                    interactionsHtml += '</div>';
                }

                interactionsHtml += '</div>';
            }

            const currentAvatar = charAvatar;
            const isValidAvatar = currentAvatar && (
                currentAvatar.startsWith('http') ||
                currentAvatar.startsWith('data:image')
            );
            const avatarHtml = isValidAvatar ?
                `<img src="${currentAvatar}" alt="${moment.username}">` :
                `<div class="default-moment-avatar">${moment.username ? moment.username[0] : '?'}</div>`;

            return `
                <div class="moment-item" data-moment-id="${moment.id}">
                    <div class="moment-avatar">${avatarHtml}</div>
                    <div class="moment-content">
                        <div class="moment-username">${moment.username}</div>
                        <div class="moment-text">${_emoji(moment.text || '')}</div>
                        ${imagesHtml}
                        <div class="moment-footer">
                            <div class="moment-time" data-timestamp="${moment.timestamp}">${_fmtTime(moment.timestamp)}${moment.location ? ' · ' + moment.location : ''}</div>
                        </div>
                        ${interactionsHtml}
                    </div>
                </div>
            `;
        }).join('');

        // 图片点击查看描述（镜像 ContactMomentsManager.bindImageClickEvents，作用域限 #fp-moments-list）
        container.querySelectorAll('.moment-image, .moment-image-text').forEach(img => {
            img.addEventListener('click', function (e) {
                e.stopPropagation();
                const description = this.dataset.description;
                if (description && description !== 'null' && description !== 'undefined'
                    && window.MomentsManager && typeof MomentsManager.showImageDescription === 'function') {
                    MomentsManager.showImageDescription(description);
                }
                if (typeof vibrate === 'function') vibrate();
            });
        });
    },

    async openMeProfile() {
        const contact = await AppDB.contacts.get(this.ownerContactId);
        const persona = contact?.persona;
        if (!persona) return;

        // 头像
        const avatarEl = document.getElementById('fp-me-profile-avatar');
        if (avatarEl) {
            if (this.isValidAvatarUrl(persona.avatar)) {
                avatarEl.innerHTML = `<img src="${this.escapeHtml(persona.avatar)}" style="width:100%;height:100%;object-fit:cover;border-radius:6px;">`;
            } else {
                avatarEl.innerHTML = `<div style="width:100%;height:100%;background:#f0f0f0;border-radius:6px;display:flex;align-items:center;justify-content:center;color:#999;font-size:20px;">${this.escapeHtml((persona.name || '?')[0])}</div>`;
            }
        }

        // 名字
        const nameEl = document.getElementById('fp-me-profile-name');
        if (nameEl) nameEl.textContent = persona.wechatName || persona.name || '未设置';

        // 微信号
        const wechatIdEl = document.getElementById('fp-me-profile-wechatid');
        if (wechatIdEl) wechatIdEl.textContent = persona.wechatId || '未设置';

        // 性别
        const genderEl = document.getElementById('fp-me-profile-gender');
        if (genderEl) genderEl.textContent = persona.gender || '未设置';

        // 地区
        const regionEl = document.getElementById('fp-me-profile-region');
        if (regionEl) regionEl.textContent = persona.region || '未设置';

        // 个性签名
        const sigEl = document.getElementById('fp-me-profile-signature');
        if (sigEl) sigEl.textContent = persona.signature || '未设置';

        NavigationManager.navigate('fp-me-profile-page');
    },

    async openContactDetail(relation) {
        this._currentDetailRelation = relation;

        // 头像
        const avatarEl = document.getElementById('fp-contact-detail-avatar');
        if (avatarEl) {
            avatarEl.innerHTML = this.buildAvatarHtml(relation.displayAvatar, relation.displayName);
        }

        // 名字（备注优先）
        const nameEl = document.getElementById('fp-contact-detail-name');
        if (nameEl) nameEl.textContent = relation.wechatRemark || relation.displayName || '未知';

        // 昵称（如果有备注，显示原始昵称）
        const nicknameEl = document.getElementById('fp-contact-detail-nickname');
        if (nicknameEl) {
            if (relation.wechatRemark && relation.displayName) {
                nicknameEl.textContent = `昵称: ${relation.displayName}`;
                nicknameEl.style.display = '';
            } else {
                nicknameEl.style.display = 'none';
            }
        }

        // 异步获取 wechatId / region / signature（仅 linked 类型有完整数据）
        let wechatId = '';
        let region = '';
        let signature = '';
        if (relation.targetType === 'linked' && relation.targetId) {
            try {
                const persona = await AppDB.personas.get(relation.targetId);
                if (persona) {
                    wechatId = persona.wechatId || '';
                    region = persona.region || '';
                    signature = persona.signature || '';
                }
            } catch (e) { /* ignore */ }
        }

        const wechatIdEl = document.getElementById('fp-contact-detail-wechatid');
        if (wechatIdEl) wechatIdEl.textContent = wechatId ? `微信号: ${wechatId}` : '微信号: 未设置';

        const regionEl = document.getElementById('fp-contact-detail-region');
        if (regionEl) regionEl.textContent = region ? `地区: ${region}` : '';

        const sigEl = document.getElementById('fp-contact-detail-signature');
        if (sigEl) {
            if (signature) {
                sigEl.textContent = `个性签名: ${signature}`;
                sigEl.style.display = '';
            } else {
                sigEl.style.display = 'none';
            }
        }

        NavigationManager.navigate('fp-contact-detail-page');
    },

    async openFpWallet() {
        const balance = await FPWalletSync.getBalance(this.ownerContactId);
        const balanceEl = document.getElementById('fp-wallet-balance');
        if (balanceEl) balanceEl.textContent = balance.toFixed(2);
        NavigationManager.navigate('fp-wallet');
    },

    async openFpTransactions() {
        const body = document.getElementById('fp-transactions-body');
        if (!body) return;

        const items = (await AppDB.phoneFinance
            .where('ownerContactId').equals(this.ownerContactId)
            .filter(i => i.type !== 'assets')
            .toArray())
            .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

        if (!items.length) {
            body.innerHTML = '<div style="text-align:center;color:#999;padding:40px;">暂无账单记录</div>';
            NavigationManager.navigate('fp-wallet-transactions');
            return;
        }

        // 按日期分组
        const grouped = {};
        for (const item of items) {
            const key = item.date || (item.timestamp ? new Date(item.timestamp).toISOString().slice(0, 10) : '未知日期');
            if (!grouped[key]) grouped[key] = [];
            grouped[key].push(item);
        }

        let html = '';
        const sortedDates = Object.keys(grouped).sort().reverse();
        for (const date of sortedDates) {
            const dayItems = grouped[date].sort((a, b) => (b.time || '').localeCompare(a.time || ''));
            html += `<div class="fp-trans-date-group"><div class="fp-trans-date">${this.escapeHtml(date)}</div>`;
            for (const item of dayItems) {
                const desc = item.merchant || item.target || item.note || item.type || '交易';
                const isIncome = item.direction === 'in';
                const amountStr = item.amount ? `${isIncome ? '+' : '-'}¥${item.amount.toFixed(2)}` : '';
                html += `<div class="fp-trans-item">
                    <div class="fp-trans-info">
                        <div class="fp-trans-desc">${this.escapeHtml(desc)}</div>
                        <div class="fp-trans-time">${this.escapeHtml(item.time || '')}</div>
                    </div>
                    <div class="fp-trans-amount${isIncome ? ' income' : ''}">${amountStr}</div>
                </div>`;
            }
            html += '</div>';
        }

        body.innerHTML = html;
        NavigationManager.navigate('fp-wallet-transactions');
    },

    async openChat(relation) {
        this.currentRelationId = relation.id;

        const chatWindow = document.getElementById('fp-chat-window');
        if (!chatWindow) return;

        // 设置标题
        const nameEl = document.getElementById('fp-chat-window-title');
        if (nameEl) nameEl.textContent = relation.wechatRemark || relation.displayName || '未知';

        // 设置头像
        const avatarEl = document.getElementById('fp-chat-window-avatar');
        if (avatarEl) {
            const npcAvatar = relation.displayAvatar;
            const npcName = relation.wechatRemark || relation.displayName || '?';
            if (this.isValidAvatarUrl(npcAvatar)) {
                avatarEl.innerHTML = `<img src="${this.escapeHtml(npcAvatar)}" style="width:100%;height:100%;object-fit:cover;border-radius:6px;">`;
            } else {
                avatarEl.innerHTML = `<span style="color: white; font-size: 14px; font-weight: 500;">${this.escapeHtml(npcName[0] || '?')}</span>`;
            }
        }

        const messagesEl = document.getElementById('fp-chat-messages');
        if (!messagesEl) return;
        messagesEl.innerHTML = '';

        // 预获取手机主人信息（避免每条消息重复查询）
        const ownerContact = await AppDB.contacts.get(this.ownerContactId);
        const ownerAvatar = ownerContact?.persona?.avatar;
        const ownerName = ownerContact?.persona?.name || '主';

        const logs = await AppDB.phoneChatLogs
            .where('[ownerContactId+npcRelationshipId]')
            .equals([this.ownerContactId, relation.id])
            .sortBy('timestamp');

        if (logs.length === 0) {
            messagesEl.innerHTML = '<div style="text-align:center;color:#999;padding:40px;font-size:13px;">暂无聊天记录</div>';
        } else {
            for (const log of logs) {
                this.appendMessage(messagesEl, log, relation, ownerAvatar, ownerName);
            }
        }

        // 显示聊天窗口（模仿主微信 display:flex 机制）
        chatWindow.style.visibility = 'hidden';
        chatWindow.style.display = 'flex';
        messagesEl.scrollTop = messagesEl.scrollHeight;
        chatWindow.style.visibility = 'visible';

        // push到历史栈（仅栈操作，不碰DOM）
        NavigationManager.push('fp-chat-window');

        vibrate();
    },

    closeFpChat() {
        const chatWindow = document.getElementById('fp-chat-window');
        if (chatWindow) {
            chatWindow.style.display = 'none';
        }
        if (NavigationManager.current() === 'fp-chat-window') {
            NavigationManager.pop();
        }
        vibrate();
    },

    openFpChatSettings() {
        const settings = document.getElementById('fp-chat-settings');
        const chatWindow = document.getElementById('fp-chat-window');
        if (!settings) return;

        // 显式隐藏chat-window（避免z-index:200覆盖z-index:10的settings）
        if (chatWindow) chatWindow.style.display = 'none';

        settings.classList.remove('active', 'slide-in', 'slide-from-right', 'slide-out');
        settings.style.display = 'none';

        setTimeout(() => {
            settings.style.display = 'block';
            setTimeout(() => {
                settings.classList.add('active', 'slide-in');
            }, 10);
        }, 10);

        NavigationManager.push('fp-chat-settings');
        vibrate();
    },

    closeFpChatSettings() {
        const settings = document.getElementById('fp-chat-settings');
        const chatWindow = document.getElementById('fp-chat-window');
        if (!settings) return;

        settings.classList.remove('active', 'slide-in');
        settings.classList.add('slide-from-right');

        // 恢复chat-window
        if (chatWindow) chatWindow.style.display = 'flex';

        setTimeout(() => {
            settings.classList.remove('slide-from-right');
            settings.style.display = 'none';
        }, 300);

        if (NavigationManager.current() === 'fp-chat-settings') {
            NavigationManager.pop();
        }
        vibrate();
    },

    appendMessage(container, log, relation, ownerAvatar, ownerName) {
        // log.role: 'owner' = 手机主人发的（右侧）, 'npc' = 对方发的（左侧）
        const isOwner = log.role === 'owner';

        const messageDiv = document.createElement('div');
        messageDiv.className = `chat-message ${isOwner ? 'user' : 'ai'}`;

        const avatarDiv = document.createElement('div');
        avatarDiv.className = 'chat-message-avatar';

        if (isOwner) {
            if (this.isValidAvatarUrl(ownerAvatar)) {
                const img = document.createElement('img');
                img.src = ownerAvatar;
                img.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:6px;';
                avatarDiv.appendChild(img);
            } else {
                avatarDiv.textContent = ownerName[0] || '主';
            }
        } else {
            const npcAvatar = relation.displayAvatar;
            const npcName = relation.wechatRemark || relation.displayName || '微';
            if (this.isValidAvatarUrl(npcAvatar)) {
                const img = document.createElement('img');
                img.src = npcAvatar;
                img.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:6px;';
                avatarDiv.appendChild(img);
            } else {
                avatarDiv.textContent = npcName[0] || '微';
            }
        }

        const contentDiv = document.createElement('div');
        contentDiv.className = 'chat-message-content';
        contentDiv.textContent = log.content || '';

        messageDiv.appendChild(avatarDiv);
        messageDiv.appendChild(contentDiv);
        container.appendChild(messageDiv);

        // 【全局翻译】挂双击翻译触发器（不限 isOwner，所有非中文消息都可翻译）
        if (log.id && (log.content || '').trim()) {
            messageDiv.dataset.logId = String(log.id);
            if (log.translation) messageDiv.dataset.translation = log.translation;

            // 仅对非中文消息加 avatar 白点（视觉提示）+ 双击翻译触发
            if (typeof TranslationManager !== 'undefined'
                && TranslationManager._detectNonChinese(log.content)) {
                if (!avatarDiv.querySelector('.avatar-translation-indicator')) {
                    avatarDiv.classList.add('has-translation-dot');
                    const dot = document.createElement('span');
                    dot.className = 'avatar-translation-indicator';
                    avatarDiv.appendChild(dot);
                }
                TranslationManager._bindDoubleClickOrTap(messageDiv, (e) => {
                    TranslationManager.translateInlineFindphone(messageDiv).catch(err =>
                        console.warn('[Translation] 查手机翻译失败:', err));
                });
            }
        }
    },

    // ===== 工具方法 =====

    buildAvatarHtml(avatarSrc, name) {
        if (this.isValidAvatarUrl(avatarSrc)) {
            return `<img src="${this.escapeHtml(avatarSrc)}" style="width:100%;height:100%;object-fit:cover;border-radius:6px;">`;
        }
        return `<div style="width:100%;height:100%;background:#f8f8f8;border-radius:6px;display:flex;align-items:center;justify-content:center;color:#999;font-size:18px;font-weight:600;">${this.escapeHtml((name && name[0]) || '微')}</div>`;
    },

    isValidAvatarUrl(url) {
        return url && (
            url.startsWith('data:image') ||
            url.startsWith('http://') ||
            url.startsWith('https://') ||
            url.startsWith('blob:')
        );
    },

    formatTime(timestamp) {
        if (!timestamp) return '';
        const date = new Date(timestamp);
        const now = typeof VirtualCalendar !== 'undefined' ? VirtualCalendar.getCurrentDate() : new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const msgDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
        const diffDays = Math.floor((today - msgDate) / 86400000);
        if (diffDays === 0) return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
        if (diffDays === 1) return '昨天';
        if (diffDays < 7) return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][date.getDay()];
        return `${date.getMonth() + 1}/${date.getDate()}`;
    },

    truncate(str, maxLen) {
        if (!str) return '';
        return str.length > maxLen ? str.substring(0, maxLen) + '...' : str;
    },

    escapeHtml(str) {
        if (!str) return '';
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }
};

// ===== FP钱包数据同步层 =====
const FPWalletSync = {
    // 获取AI余额
    async getBalance(contactId) {
        const key = `fp_wallet_balance_${contactId}`;
        const record = await AppDB.appSettings.get(key);
        if (record) {
            const cached = parseFloat(record.value || '0');
            if (cached > 0) return cached;
            // 余额为0时：检查 assets 是否有新数据（可能重新生成了内容）
            const assets = await AppDB.phoneFinance
                .where('ownerContactId').equals(contactId)
                .filter(i => i.type === 'assets').first();
            const fromAssets = parseFloat(assets?.savings || '0');
            if (fromAssets > 0) {
                await AppDB.appSettings.put({ key, value: fromAssets.toFixed(2) });
                return fromAssets;
            }
            return cached;
        }
        // 首次：从 phoneFinance assets.savings 迁移
        const assets = await AppDB.phoneFinance
            .where('ownerContactId').equals(contactId)
            .filter(i => i.type === 'assets').first();
        const initial = parseFloat(assets?.savings || '0');
        await AppDB.appSettings.put({ key, value: initial.toFixed(2) });
        return initial;
    },

    // 设置AI余额
    async setBalance(contactId, amount) {
        const key = `fp_wallet_balance_${contactId}`;
        await AppDB.appSettings.put({ key, value: parseFloat(amount).toFixed(2) });
    },

    // AI发红包/转账前：检查+扣款+记流水
    async checkAndDebit(contactId, amount, transType) {
        // 从未生成过手机内容的角色 → 不限制转账（视为永远有钱）
        const profile = await AppDB.phoneProfiles.get(contactId);
        if (!profile || !profile.lastGeneratedAt) return true;
        const balance = await this.getBalance(contactId);
        if (balance < amount) return false;
        await this.setBalance(contactId, balance - amount);
        await this.recordTransaction(contactId, amount, transType, 'out',
            transType === 'redpacket' ? '发出红包' : '发出转账');
        return true;
    },

    // AI收款（用户发→AI接收）
    async creditAI(contactId, amount, transType) {
        const balance = await this.getBalance(contactId);
        await this.setBalance(contactId, balance + amount);
        await this.recordTransaction(contactId, amount, transType, 'in',
            transType === 'redpacket' ? '收到红包' : '收到转账');
    },

    // AI退款（用户拒收AI的红包/转账）
    async refundAI(contactId, amount, transType) {
        const balance = await this.getBalance(contactId);
        await this.setBalance(contactId, balance + amount);
        await this.recordTransaction(contactId, amount, transType, 'refund',
            transType === 'redpacket' ? '红包被退回' : '转账被退回');
    },

    // 记录交易流水
    async recordTransaction(contactId, amount, transType, direction, desc) {
        const now = new Date();
        await AppDB.phoneFinance.add({
            ownerContactId: contactId,
            type: transType,
            amount: amount,
            direction: direction,
            note: desc,
            target: '对方',
            timestamp: Date.now(),
            date: now.toLocaleDateString('zh-CN'),
            time: now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
            source: 'wechat_sync'
        });
    }
};

window.FPWalletSync = FPWalletSync;

// =====================================================================
// FPMemoryManager — 查手机记忆注入系统
// 将查手机数据转化为 AI 对话上下文，注入到所有聊天 prompt 中
// =====================================================================
const FPMemoryManager = {

    // -------- 触发词 --------
    LIFE_TRIGGERS: [
        '手机','查手机','看手机','翻手机','偷看','检查',
        '消费','花钱','买','支付','转账','红包','账单','余额','钱包','订单','快递','外卖','打车','出行','旅行','机票','酒店',
        '联系人','通讯录','电话','打电话','通话记录','短信','消息',
        '相册','照片','图片','拍照','自拍','截图','视频',
        '搜索','浏览','历史记录','收藏','书签','上网',
        '备忘录','日记','笔记','心愿','草稿','加密','锁',
        '健康','运动','步数','睡眠','心率','体重','饮食','卡路里',
        '音乐','歌','听','播放','游戏','玩','影视','追剧','电影','剧','小说','阅读','书','读',
        '设置','壁纸','铃声','闹钟','屏幕使用','剪贴板','应用',
        '秘密','隐藏','删除','隐私','不让看','藏',
        '贷款','借贷','借','欠','负债','债','还款','存款','储蓄','投资','理财','房产','房子','车','钱'
    ],

    CATEGORY_TRIGGERS: {
        finance_expense:       { table: 'phoneFinance', filter: r => r.type === 'expense',    format: r => `消费: ¥${r.amount} ${r.note || r.category || ''}`, triggers: ['消费','花钱','买','支付','账单'] },
        finance_transfer:      { table: 'phoneFinance', filter: r => r.type === 'transfer',   format: r => `转账: ¥${r.amount} → ${r.target || '?'} ${r.note || ''}`, triggers: ['转账'] },
        finance_redpacket:     { table: 'phoneFinance', filter: r => r.type === 'redpacket',  format: r => `红包: ¥${r.amount} ${r.direction || ''} ${r.target || ''} ${r.note || ''}`, triggers: ['红包'] },
        finance_order:         { table: 'phoneFinance', filter: r => r.type === 'order',      format: r => `订单: ${r.item || '?'} ¥${r.amount || ''} ${r.status || ''}`, triggers: ['订单'] },
        finance_express:       { table: 'phoneFinance', filter: r => r.type === 'express',    format: r => `快递: ${r.item || '?'} ${r.courier || ''} ${r.status || ''}`, triggers: ['快递','包裹'] },
        finance_delivery:      { table: 'phoneFinance', filter: r => r.type === 'delivery',   format: r => `外卖: ${r.restaurant || (r.items && r.items[0]) || '?'} ¥${r.amount || ''}`, triggers: ['外卖'] },
        finance_taxi:          { table: 'phoneFinance', filter: r => r.type === 'taxi',       format: r => `打车: ${r.from || '?'}→${r.to || '?'} ¥${r.cost || ''}`, triggers: ['打车'] },
        finance_travel:        { table: 'phoneFinance', filter: r => ['机票','火车票','酒店','门票','travel'].includes(r.type), format: r => `出行: ${r.type || ''} ${r.detail || ''} ¥${r.cost || ''}`, triggers: ['旅行','机票','酒店','出行'] },
        finance_assets:        { table: 'phoneFinance', filter: r => r.type === 'assets',     format: r => { const p = []; if(r.savings) p.push(`存款¥${r.savings}`); if(r.investments) p.push(`投资¥${r.investments}`); if(r.property) p.push(`房产:${r.property}`); if(r.vehicle) p.push(`车:${r.vehicle}`); if(r.debts) p.push(`负债¥${r.debts}`); return `资产: ${p.join(' ') || '无数据'}`; }, triggers: ['余额','资产','贷款','借贷','借','欠','负债','债','还款','存款','储蓄','投资','理财','房产','房子','车','钱'] },
        contacts_call:         { table: 'phoneContacts', filter: r => r.recordType === 'call',    format: r => `通话: ${r.contact || r.name || '?'} ${r.type || ''} ${r.duration || ''}`, triggers: ['电话','通话记录','打电话'] },
        contacts_message:      { table: 'phoneContacts', filter: r => r.recordType === 'message', format: r => `短信: ${r.name || r.from || '?'}: ${(r.content || '').slice(0, 40)}`, triggers: ['短信','消息'] },
        album:                 { table: 'phoneAlbum',   filter: r => !r.isDeleted && !r.isHidden, format: r => `照片: ${r.description || r.caption || '一张照片'}`, triggers: ['相册','照片','图片','拍照','自拍','截图'] },
        album_hidden:          { table: 'phoneAlbum',   filter: r => !r.isDeleted && r.isHidden,  format: r => `[隐藏] ${r.description || r.caption || '一张照片'}`, triggers: ['隐藏','秘密','不让看'] },
        search_history:        { table: 'phoneSearchHistory', filter: r => !r.isDeleted && r.type === 'history',  format: r => `浏览: ${r.title || r.url || '?'}`, triggers: ['浏览','历史记录','上网'] },
        search_search:         { table: 'phoneSearchHistory', filter: r => !r.isDeleted && r.type === 'search',   format: r => `搜索: ${r.keyword || r.query || '?'}`, triggers: ['搜索'] },
        search_bookmark:       { table: 'phoneSearchHistory', filter: r => !r.isDeleted && r.type === 'bookmark', format: r => `收藏: ${r.title || r.url || '?'}`, triggers: ['收藏','书签'] },
        memo_diary:            { table: 'phoneMemos', filter: r => r.type === 'diary',     format: r => `日记: ${(r.content || '').slice(0, 50)}`, triggers: ['日记'] },
        memo_note:             { table: 'phoneMemos', filter: r => r.type === 'note',      format: r => `笔记: ${(r.title || r.content || '').slice(0, 50)}`, triggers: ['笔记','备忘录'] },
        memo_wishlist:         { table: 'phoneMemos', filter: r => r.type === 'wishlist',   format: r => `心愿: ${(r.content || '').slice(0, 50)}`, triggers: ['心愿'] },
        memo_draft:            { table: 'phoneMemos', filter: r => r.type === 'draft',      format: r => `草稿: ${r.to ? '给'+r.to+' ' : ''}${(r.content || '').slice(0, 40)}`, triggers: ['草稿'] },
        memo_encrypted:        { table: 'phoneMemos', filter: r => r.type === 'encrypted',  format: r => `[加密] ${(r.hint || '').slice(0, 30)}`, triggers: ['加密','锁','秘密'] },
        health_exercise:       { table: 'phoneContent', filter: r => r.category === 'health' && r.subType === 'exercise', format: r => { const d = r.data || r; return `运动: ${d.date || ''} ${d.steps ? d.steps+'步' : ''} ${d.workout || ''} ${d.duration || ''}`.trim(); }, triggers: ['运动','步数'] },
        health_sleep:          { table: 'phoneContent', filter: r => r.category === 'health' && r.subType === 'sleep',    format: r => { const d = r.data || r; return `睡眠: ${d.date || ''} ${d.bedtime || ''}→${d.wakeup || ''} ${d.quality || ''}`.trim(); }, triggers: ['睡眠'] },
        health_diet:           { table: 'phoneContent', filter: r => r.category === 'health' && r.subType === 'diet',     format: r => { const d = r.data || r; return `饮食: ${d.meal || ''} ${d.content || ''} ${d.calories ? d.calories+'卡' : ''}`.trim(); }, triggers: ['健康','饮食','卡路里','体重','心率'] },
        entertainment_music:   { table: 'phoneContent', filter: r => r.subType === 'music',   format: r => { const d = r.data || r; return `音乐: ${d.title || d.name || '?'} ${d.artist || ''}`; }, triggers: ['音乐','歌','听','播放'] },
        entertainment_game:    { table: 'phoneContent', filter: r => r.subType === 'game',    format: r => { const d = r.data || r; return `游戏: ${d.game || d.title || d.name || '?'} ${d.level ? 'Lv'+d.level : ''}`; }, triggers: ['游戏','玩'] },
        entertainment_movie:   { table: 'phoneContent', filter: r => r.subType === 'movie',   format: r => { const d = r.data || r; return `影视: ${d.title || '?'} ${d.progress || ''}`; }, triggers: ['影视','追剧','电影','剧'] },
        entertainment_reading: { table: 'phoneContent', filter: r => r.subType === 'reading', format: r => { const d = r.data || r; return `阅读: ${d.title || '?'} ${d.progress || ''}`; }, triggers: ['小说','阅读','书','读'] },
        settings:              { table: 'phoneContent', filter: r => r.category === 'settings',      format: r => { const d = r.data || r; return `设置: ${r.subType || ''} ${JSON.stringify(d).slice(0, 80)}`; }, triggers: ['设置','壁纸','铃声','闹钟','屏幕使用','剪贴板','应用'] }
    },

    // -------- 核心方法 --------

    /**
     * 实时构建数据概要 — 每次注入时重新查询 DB，确保数据始终最新
     */
    async buildRealtimeSummary(contactId) {
        if (!contactId) return '';
        const THREE_DAYS = 3 * 24 * 3600 * 1000;
        const now = Date.now();
        const parts = [];

        try {
            // 1. 最近消费概要
            const expenses = await AppDB.phoneFinance
                .where('ownerContactId').equals(contactId)
                .filter(r => r.type === 'expense' && r.timestamp > now - THREE_DAYS)
                .toArray();
            if (expenses.length > 0) {
                const total = expenses.reduce((s, e) => s + (parseFloat(e.amount) || 0), 0);
                parts.push(`近3天消费${expenses.length}笔共¥${total.toFixed(0)}`);
            }

            // 2. 资产概况（实时读取）
            const assets = await AppDB.phoneFinance
                .where('ownerContactId').equals(contactId)
                .filter(r => r.type === 'assets')
                .first();
            if (assets) {
                const aParts = [];
                if (assets.savings) aParts.push(`存款¥${assets.savings}`);
                if (assets.investments) aParts.push(`投资¥${assets.investments}`);
                if (assets.property) aParts.push(`房产:${assets.property}`);
                if (assets.vehicle) aParts.push(`车:${assets.vehicle}`);
                if (assets.debts) aParts.push(`负债¥${assets.debts}`);
                if (aParts.length) parts.push(`资产: ${aParts.join(' ')}`);
            }

            // 3. 最近转账
            const transfers = await AppDB.phoneFinance
                .where('ownerContactId').equals(contactId)
                .filter(r => r.type === 'transfer' && r.timestamp > now - THREE_DAYS)
                .toArray();
            if (transfers.length > 0) {
                const total = transfers.reduce((s, t) => s + (parseFloat(t.amount) || 0), 0);
                parts.push(`近3天转账${transfers.length}笔共¥${total.toFixed(0)}`);
            }

            // 4. 最近通话
            const calls = await AppDB.phoneContacts
                .where('ownerContactId').equals(contactId)
                .filter(r => r.recordType === 'call' && r.timestamp > now - THREE_DAYS)
                .toArray();
            if (calls.length > 0) {
                parts.push(`近3天通话${calls.length}次`);
            }

            // 5. 最近短信
            const messages = await AppDB.phoneContacts
                .where('ownerContactId').equals(contactId)
                .filter(r => r.recordType === 'message' && r.timestamp > now - THREE_DAYS)
                .toArray();
            if (messages.length > 0) {
                parts.push(`近3天短信${messages.length}条`);
            }

            // 6. 隐藏相册数量
            const hidden = await AppDB.phoneAlbum
                .where('ownerContactId').equals(contactId)
                .filter(r => !r.isDeleted && r.isHidden)
                .count();
            if (hidden > 0) {
                parts.push(`隐藏照片${hidden}张`);
            }

            // 7. 加密备忘录
            const encrypted = await AppDB.phoneMemos
                .where('ownerContactId').equals(contactId)
                .filter(r => r.type === 'encrypted')
                .count();
            if (encrypted > 0) {
                parts.push(`加密备忘${encrypted}条`);
            }

            // 8. 最近搜索
            const searches = await AppDB.phoneSearchHistory
                .where('ownerContactId').equals(contactId)
                .filter(r => !r.isDeleted && r.type === 'search' && r.timestamp > now - THREE_DAYS)
                .toArray();
            if (searches.length > 0) {
                const keywords = searches.slice(-3).map(s => s.keyword || s.query || '?').join('、');
                parts.push(`近期搜索: ${keywords}`);
            }
        } catch (e) {
            console.warn('[FPMemory] buildRealtimeSummary 失败:', e);
        }

        return parts.join('；');
    },

    /**
     * 获取钱包余额提示 — 用于 REDPACKET 路径
     */
    async getWalletHint(contactId) {
        if (!contactId || !window.FPWalletSync) return '';
        try {
            // 从未生成过手机内容 → 不注入余额限制（允许自由转账）
            const profile = await AppDB.phoneProfiles.get(contactId);
            if (!profile || !profile.lastGeneratedAt) return '';
            const balance = await FPWalletSync.getBalance(contactId);
            if (balance !== null && balance !== undefined) {
                return `\n【你的手机钱包余额】约¥${parseFloat(balance).toFixed(2)}（这是你自己的钱包余额，发红包/转账时不要超出此金额）`;
            }
        } catch (e) { /* ignore */ }
        return '';
    },

    /**
     * 按触发词搜索 — 当用户消息命中 LIFE_TRIGGERS 时深度检索
     */
    async searchByTriggers(contactId, userMessage) {
        if (!contactId || !userMessage) return '';
        const msg = userMessage.toLowerCase();
        const hitCategories = [];

        for (const [catKey, cat] of Object.entries(this.CATEGORY_TRIGGERS)) {
            if (cat.triggers.some(t => msg.includes(t))) {
                hitCategories.push(catKey);
            }
        }
        if (hitCategories.length === 0) return '';

        const results = [];
        for (const catKey of hitCategories) {
            const cat = this.CATEGORY_TRIGGERS[catKey];
            const table = AppDB[cat.table];
            if (!table) continue;

            let records;
            try {
                if (cat.table === 'phoneContent') {
                    let queryCat = '';
                    if (catKey.startsWith('health_')) queryCat = 'health';
                    else if (catKey.startsWith('entertainment_')) queryCat = 'entertainment';
                    else if (catKey === 'settings') queryCat = 'settings';

                    records = await table
                        .where({ ownerContactId: contactId, category: queryCat })
                        .toArray();
                    records = records.filter(cat.filter);
                } else {
                    records = await table
                        .where('ownerContactId').equals(contactId)
                        .toArray();
                    records = records.filter(cat.filter);
                }

                // 取最近 5 条
                records.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
                records = records.slice(0, 5);

                for (const r of records) {
                    try {
                        results.push(cat.format(r));
                    } catch (_) { /* skip bad record */ }
                }
            } catch (e) {
                console.warn(`[FPMemory] searchByTriggers ${catKey} 失败:`, e);
            }
        }
        return results.length > 0 ? results.join('\n') : '';
    },

    /**
     * 获取注入内容 — 唯一对外接口
     * @returns {{ fpContext: string, fpWalletHint: string }}
     */
    async getInjectionContent(contactId, userMessage) {
        if (!contactId) return { fpContext: '', fpWalletHint: '' };

        // guard: 完全无 profile → 跳过（从未执行过查手机）
        let profile;
        try {
            profile = await AppDB.phoneProfiles.get(contactId);
            if (!profile) return { fpContext: '', fpWalletHint: '' };
        } catch (e) {
            return { fpContext: '', fpWalletHint: '' };
        }

        let fpContext = '';
        let fpWalletHint = '';

        try {
            // 1. 密码关键词检查（只需 passcode 存在，不依赖 lastGeneratedAt）
            let passcodeHint = '';
            if (userMessage && profile.passcode) {
                const msgLower = userMessage.toLowerCase();
                const PASSCODE_TRIGGERS = ['密码', '锁屏', '解锁', '口令', 'password', 'passcode', 'pin'];
                if (PASSCODE_TRIGGERS.some(t => msgLower.includes(t))) {
                    passcodeHint = `你的手机锁屏密码是${profile.passcode}（提示：${profile.hint || '无'}）`;
                }
            }

            // 2-3. 以下需要 lastGeneratedAt（完整查手机数据才有意义）
            let snapshot = '';
            let triggerDetail = '';
            if (profile.lastGeneratedAt) {
                snapshot = await this.buildRealtimeSummary(contactId);
                if (userMessage) {
                    const msgLower = userMessage.toLowerCase();
                    if (this.LIFE_TRIGGERS.some(t => msgLower.includes(t))) {
                        triggerDetail = await this.searchByTriggers(contactId, userMessage);
                    }
                }
                fpWalletHint = await this.getWalletHint(contactId);
            }

            // 4. 组装 fpContext
            if (snapshot || triggerDetail || passcodeHint) {
                const lines = [];
                lines.push('【你的手机数据概要】');
                lines.push('（以下是你自己手机里的真实数据，这些消费、资产、通讯记录等都是你本人的。对方可能翻看过你的手机。回应时请基于这些事实，结合你的性格自然反应——你可以坦白、回避、撒娇、狡辩或转移话题等等，但你内心清楚这些数据是真实存在的）');
                if (passcodeHint) lines.push(passcodeHint);
                if (snapshot) lines.push(snapshot);
                if (triggerDetail) {
                    lines.push('--- 相关详情 ---');
                    lines.push(triggerDetail);
                }
                fpContext = '\n' + lines.join('\n') + '\n';
            }

        } catch (e) {
            console.warn('[FPMemory] getInjectionContent 失败:', e);
        }

        return { fpContext, fpWalletHint };
    }
};

window.FPMemoryManager = FPMemoryManager;

// 导出到全局
window.CheckPhoneManager = CheckPhoneManager;

// DOM加载完成后初始化
document.addEventListener('DOMContentLoaded', () => {
    if (document.getElementById('findphone')) {
        CheckPhoneManager.init();
        // 首次渲染联系人列表
        CheckPhoneManager.renderContactList();
        FPWechatManager.init();
    }
});
