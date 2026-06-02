// ===== 监视机器人系统 =====
const SpyRobotManager = {
    // ========== 状态 ==========
    activeDeployments: {},   // { contactId: robotData } 内存缓存
    upgradeData: null,       // 升级数据缓存

    // ========== 初始化 ==========
    async init() {
        await this.loadData();
        this.bindEvents();

        // 【浮窗自动刷新】1 秒轮询,确保用户切回聊天页时浮窗自动恢复
        // 极简稳健:不依赖任何 page 切换机制,只在所有条件满足时渲染
        // 性能:浮窗已存在且匹配时只做 O(1) DOM 查询,不触发 reflow
        setInterval(() => this._tryRefreshFloatingWidget(), 1000);

        console.log('✅ SpyRobotManager 初始化完成');
    },

    // 浮窗刷新统一入口(轮询和 deploy 共用)
    // 检查顺序:O(1) 早退 → 才做可能 reflow 的 getBoundingClientRect
    _tryRefreshFloatingWidget() {
        // 浮窗仅在聊天页可见时显示,被其他 page/modal 覆盖时主动移除
        // 根因:openChatSettings(wechat.js:17867)直接给 #chat-settings 加 active 但不移除 #wechat
        // 所以 wechat.active 检查不可靠;改用 elementFromPoint 直接检测视觉覆盖
        if (typeof ChatManager === 'undefined') {
            this.removeFloatingWidget();
            return;
        }
        const cid = ChatManager.currentContactId ? String(ChatManager.currentContactId) : null;
        const robot = cid ? this.activeDeployments[cid] : null;
        if (!robot) {
            this.removeFloatingWidget();
            return;
        }
        const avatar = document.querySelector('#chat-window .chat-window-avatar');
        if (!avatar) {
            this.removeFloatingWidget();
            return;
        }
        const rect = avatar.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) {
            this.removeFloatingWidget();
            return;
        }
        // 关键:elementFromPoint 检测 avatar 中心点的实际可见元素
        // avatar 没有 pointer-events:none(已核对 styles.css:15516),返回准确
        // 浮窗本身在 avatar 右侧 6px,不遮挡中心点 → 检测不会被自己干扰
        const elemAtPoint = document.elementFromPoint(
            rect.left + rect.width / 2,
            rect.top + rect.height / 2
        );
        if (!elemAtPoint || !avatar.contains(elemAtPoint)) {
            this.removeFloatingWidget();
            return;
        }
        // 浮窗已正确显示 → 跳过
        const existingWidget = document.getElementById('spy-floating-widget');
        if (existingWidget && existingWidget.dataset.contactId === cid) return;
        this.renderFloatingWidget(cid);
    },

    // ========== 数据加载 ==========
    async loadData() {
        // 加载所有活跃的机器人部署
        const activeRobots = await AppDB.spyRobots
            .where('status').equals('active')
            .toArray();

        this.activeDeployments = {};
        activeRobots.forEach(robot => {
            // 老记录兼容:Phase 3/4 之前的 robot 无新字段,统一兜底
            robot.personalityType = robot.personalityType || 'strict';
            robot.missionType     = robot.missionType     || 'emotion';
            robot.missionProgress = robot.missionProgress || 0;
            robot.missionStatus   = robot.missionStatus   || 'in_progress';
            robot.isSacrifice     = !!robot.isSacrifice;
            this.activeDeployments[robot.contactId] = robot;
        });

        // 加载升级数据（全局唯一记录，id=1）
        this.upgradeData = await AppDB.spyUpgrade.get(1);
        if (!this.upgradeData) {
            // 首次使用，初始化升级数据
            this.upgradeData = {
                id: 1,
                level: 1,
                intelPoints: 0,
                pointsToNext: 100,
                totalPointsEarned: 0,
                unlockedDisguises: ['fly'],
                unlockedPersonalities: ['strict'],
                discoveredSecrets: [],
                intelLog: [],
                achievements: [],
                stats: {
                    totalDeployments: 0,
                    totalReports: 0,
                    timesDiscovered: 0,
                    longestSurvival: 0,
                    secretsFound: 0
                }
            };
            await AppDB.spyUpgrade.put(this.upgradeData);
        } else {
            // Phase 5 老数据兼容兜底
            this.upgradeData.intelLog = Array.isArray(this.upgradeData.intelLog) ? this.upgradeData.intelLog : [];
            this.upgradeData.achievements = Array.isArray(this.upgradeData.achievements) ? this.upgradeData.achievements : [];
            // stats 整体兜底(修复 Phase 2 遗留 latent bug:若 stats 缺失,timesDiscovered++ 会抛错)
            if (!this.upgradeData.stats) {
                this.upgradeData.stats = { totalDeployments: 0, totalReports: 0, timesDiscovered: 0, longestSurvival: 0, secretsFound: 0 };
            }
        }

        // 【aftermath 缓存】扫描最近 30 分钟内被识破销毁的记录,跨刷新恢复上下文
        // 供 buildSpyPromptSection 在无 active 部署时注入"char 已识破"提示
        this.recentDetections = {};
        const _aftermathCutoff = Date.now() - 30 * 60 * 1000;
        try {
            const _destroyedList = await AppDB.spyRobots.where('status').equals('destroyed').toArray();
            _destroyedList.forEach(r => {
                if (r.destroyReason === 'detected' && r.destroyTime && r.destroyTime > _aftermathCutoff) {
                    this.recentDetections[String(r.contactId)] = {
                        destroyTime: r.destroyTime,
                        disguiseType: r.disguiseType,
                        detectionScene: r.detectionScene || ''
                    };
                }
            });
        } catch (e) {
            // 扫描失败不阻塞 init,只是 aftermath 上下文失效
            console.warn('[SpyRobot] aftermath 扫描失败:', e);
        }
    },

    // ========== 事件绑定 ==========
    bindEvents() {
        // Tab 点击由 MonitorManager.switchTab 代理，不在此绑定
        // 此处预留给未来非 Tab 类的全局事件
    },

    // ========== 监控 App 机器人 Tab 渲染 ==========
    async renderRobotTab() {
        const container = document.getElementById('monitor-list');
        if (!container) return;

        // 刷新内存缓存
        const activeRobots = await AppDB.spyRobots
            .where('status').equals('active')
            .toArray();

        this.activeDeployments = {};
        activeRobots.forEach(robot => {
            // 老记录兼容:与 loadData 一致兜底,Phase 3/4 全字段
            robot.personalityType = robot.personalityType || 'strict';
            robot.missionType     = robot.missionType     || 'emotion';
            robot.missionProgress = robot.missionProgress || 0;
            robot.missionStatus   = robot.missionStatus   || 'in_progress';
            robot.isSacrifice     = !!robot.isSacrifice;
            this.activeDeployments[robot.contactId] = robot;
        });

        const contacts = await AppDB.contacts.toArray();

        let html = '<div class="spy-robot-panel">';

        // === 状态总览卡片 ===
        const _isMaxLevel = (this.upgradeData.level || 1) >= 5;
        const progressPercent = _isMaxLevel ? 100 : Math.min(100, ((this.upgradeData.intelPoints || 0) / (this.upgradeData.pointsToNext || 100)) * 100);
        const progressLabel = _isMaxLevel ? '★ 已满级' : `${this.upgradeData.intelPoints || 0} / ${this.upgradeData.pointsToNext || 100} 升级`;
        html += `
            <div class="spy-overview">
                <div class="spy-overview-title">🤖 机器人状态</div>
                <div class="spy-overview-stats">
                    <div class="spy-stat">
                        <span class="spy-stat-value">Lv.${this.upgradeData.level || 1}</span>
                        <span class="spy-stat-label">等级</span>
                    </div>
                    <div class="spy-stat">
                        <span class="spy-stat-value">${this.upgradeData.intelPoints || 0}</span>
                        <span class="spy-stat-label">情报值</span>
                    </div>
                    <div class="spy-stat">
                        <span class="spy-stat-value">${activeRobots.length}</span>
                        <span class="spy-stat-label">运行中</span>
                    </div>
                    <div class="spy-stat">
                        <span class="spy-stat-value">${(this.upgradeData.stats || {}).timesDiscovered || 0}</span>
                        <span class="spy-stat-label">被发现</span>
                    </div>
                </div>
                <div class="spy-progress-bar">
                    <div class="spy-progress-fill" style="width: ${progressPercent}%"></div>
                </div>
                <div class="spy-progress-label">${progressLabel}</div>
            </div>
        `;

        // === 派出 + 升级按钮 ===
        html += `
            <div class="spy-deploy-btn-wrapper">
                <button class="spy-deploy-btn" id="spy-deploy-new-btn">+ 派出机器人</button>
                <button class="spy-deploy-btn spy-upgrade-entry-btn" id="spy-upgrade-entry-btn">⭐ 升级面板</button>
            </div>
        `;

        // === 活跃部署列表 ===
        if (activeRobots.length > 0) {
            html += '<div class="spy-section-title">运行中</div>';
            for (const robot of activeRobots) {
                const contact = contacts.find(c => String(c.id) === String(robot.contactId));
                if (!contact) continue;

                const disguiseInfo = this.getDisguiseInfo(robot.disguiseType);
                const personalityInfo = this.getPersonalityInfo(robot.personalityType);
                const missionInfo = this.getMissionInfo(robot.missionType);
                const deployDuration = this.formatDuration(Date.now() - robot.deployTime);
                const statusInfo = this.getStatusIndicator(robot);
                const missionDoneMark = robot.missionStatus === 'done' ? ' ✓' : '';
                const sacrificeBadge = robot.isSacrifice ? '<span class="spy-sacrifice-badge" title="牺牲模式">🎯</span>' : '';

                html += `
                    <div class="spy-robot-card" data-contact-id="${robot.contactId}">
                        <div class="spy-robot-card-header">
                            <span class="spy-robot-disguise">${disguiseInfo.icon}${sacrificeBadge}</span>
                            <span class="spy-robot-personality">${personalityInfo.icon}</span>
                            <span class="spy-robot-arrow">→</span>
                            <div class="spy-robot-target-avatar">
                                ${contact.avatar ? `<img src="${contact.avatar}" alt="">` : '👤'}
                            </div>
                            <span class="spy-robot-target-name">${contact.nickname || contact.name || '未知'}</span>
                            <span class="spy-robot-status-indicator">
                                <span class="spy-status-icon" style="color:${statusInfo.color}">${statusInfo.icon}</span>
                                <span class="spy-status-text" style="color:${statusInfo.color}">${statusInfo.text}</span>
                            </span>
                        </div>
                        <div class="spy-robot-card-body">
                            <div class="spy-robot-info-row">
                                <span>伪装：${disguiseInfo.name}</span>
                                <span>性格：${personalityInfo.name}</span>
                            </div>
                            <div class="spy-robot-info-row">
                                <span>任务：${missionInfo.icon} ${missionInfo.name}${missionDoneMark}</span>
                                <span>${robot.missionProgress || 0}%</span>
                            </div>
                            <div class="spy-mission-bar">
                                <div class="spy-mission-fill" style="width:${robot.missionProgress || 0}%"></div>
                            </div>
                            <div class="spy-robot-info-row">
                                <span>危险度：${robot.risk || 0}%</span>
                                <span>报告：${robot.totalReports || 0} 条</span>
                            </div>
                            <div class="spy-risk-bar">
                                <div class="spy-risk-fill" style="width:${robot.risk || 0}%;background:${statusInfo.color}"></div>
                            </div>
                            <div class="spy-robot-info-row">
                                <span>已部署：${deployDuration}</span>
                            </div>
                        </div>
                        <div class="spy-robot-card-actions">
                            <button class="spy-card-btn spy-btn-reports" data-contact-id="${robot.contactId}">📋 报告</button>
                            <button class="spy-card-btn spy-btn-recall" data-contact-id="${robot.contactId}">↩ 召回</button>
                        </div>
                    </div>
                `;
            }
        }

        // === 历史记录入口 ===
        const historyCount = await AppDB.spyRobots
            .where('status').anyOf(['destroyed', 'recalled'])
            .count();

        if (historyCount > 0) {
            html += `
                <div class="spy-section-title">历史记录</div>
                <div class="spy-history-entry" id="spy-history-btn">
                    <span>📜 查看历史部署 (${historyCount})</span>
                    <span class="spy-history-arrow">›</span>
                </div>
            `;
        }

        // === 空状态 ===
        if (activeRobots.length === 0 && historyCount === 0) {
            html += `
                <div class="spy-empty-state">
                    <div class="spy-empty-icon">🤖</div>
                    <div class="spy-empty-text">还没有派出过机器人</div>
                    <div class="spy-empty-hint">点击上方按钮派出你的第一个监视机器人</div>
                </div>
            `;
        }

        html += '</div>';
        container.innerHTML = html;

        // 绑定动态按钮事件
        this.bindRobotTabEvents();
    },

    // ========== 绑定 Tab 内动态生成的按钮 ==========
    bindRobotTabEvents() {
        // 派出新机器人
        const deployBtn = document.getElementById('spy-deploy-new-btn');
        if (deployBtn) {
            deployBtn.addEventListener('click', () => {
                this.showDeployPanel();
                if (typeof vibrate === 'function') vibrate();
            });
        }

        // 升级面板入口(Phase 5)
        const upgradeBtn = document.getElementById('spy-upgrade-entry-btn');
        if (upgradeBtn) {
            upgradeBtn.addEventListener('click', () => {
                this.renderUpgradePanel();
                if (typeof vibrate === 'function') vibrate();
            });
        }

        // 召回按钮
        document.querySelectorAll('.spy-btn-recall').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.confirmRecall(btn.dataset.contactId);
                if (typeof vibrate === 'function') vibrate();
            });
        });

        // 查看报告按钮
        document.querySelectorAll('.spy-btn-reports').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.showReportsList(btn.dataset.contactId);
                if (typeof vibrate === 'function') vibrate();
            });
        });

        // 历史记录按钮
        const historyBtn = document.getElementById('spy-history-btn');
        if (historyBtn) {
            historyBtn.addEventListener('click', () => {
                this.showHistory();
                if (typeof vibrate === 'function') vibrate();
            });
        }
    },

    // ========== 部署面板（选择联系人 + 伪装）==========
    async showDeployPanel() {
        const contacts = await AppDB.contacts.toArray();
        // 过滤掉已有活跃机器人的联系人
        const available = contacts.filter(c => !this.activeDeployments[String(c.id)]);

        if (available.length === 0) {
            this.showToast('没有可派出的联系人');
            return;
        }

        const disguises = this.getAvailableDisguises();
        const personalities = this.getAvailablePersonalities();
        const missions = this.getAvailableMissions();

        const contactsHtml = available.map(c => `
            <div class="spy-contact-option" data-contact-id="${c.id}">
                <div class="spy-contact-avatar">
                    ${c.avatar ? `<img src="${c.avatar}" alt="">` : '👤'}
                </div>
                <span>${c.nickname || c.name || '未知'}</span>
            </div>
        `).join('');

        const disguisesHtml = disguises.map(d => `
            <div class="spy-disguise-option ${d.locked ? 'locked' : ''}" data-type="${d.type}" ${d.locked ? 'data-locked="true"' : ''}>
                <span class="spy-disguise-icon">${d.icon}</span>
                <span class="spy-disguise-name">${d.name}</span>
                <span class="spy-disguise-desc">${d.desc}</span>
                ${d.locked ? '<span class="spy-disguise-lock">🔒</span>' : ''}
            </div>
        `).join('');

        const personalitiesHtml = personalities.map(p => `
            <div class="spy-personality-option ${p.locked ? 'locked' : ''}" data-type="${p.type}" ${p.locked ? 'data-locked="true"' : ''}>
                <span class="spy-personality-icon">${p.icon}</span>
                <span class="spy-personality-name">${p.name}</span>
                <span class="spy-personality-desc">${p.desc}</span>
                ${p.locked ? '<span class="spy-personality-lock">🔒</span>' : ''}
            </div>
        `).join('');

        const missionsHtml = missions.map(m => `
            <div class="spy-mission-option ${m.locked ? 'locked' : ''}" data-type="${m.type}" ${m.locked ? 'data-locked="true"' : ''}>
                <span class="spy-mission-icon">${m.icon}</span>
                <span class="spy-mission-name">${m.name}</span>
                <span class="spy-mission-desc">${m.desc}</span>
                ${m.locked ? '<span class="spy-mission-lock">🔒</span>' : ''}
            </div>
        `).join('');

        const overlay = document.createElement('div');
        overlay.className = 'spy-deploy-overlay';
        overlay.innerHTML = `
            <div class="spy-deploy-modal">
                <div class="spy-deploy-header">
                    <span>派出监视机器人</span>
                    <button class="spy-deploy-close" id="spy-deploy-close">✕</button>
                </div>
                <div class="spy-deploy-section">
                    <div class="spy-deploy-label">选择目标</div>
                    <div class="spy-contact-list">${contactsHtml}</div>
                </div>
                <div class="spy-deploy-section">
                    <div class="spy-deploy-label">选择伪装</div>
                    <div class="spy-disguise-list">${disguisesHtml}</div>
                </div>
                <div class="spy-deploy-section">
                    <div class="spy-deploy-label">选择性格</div>
                    <div class="spy-personality-list">${personalitiesHtml}</div>
                </div>
                <div class="spy-deploy-section">
                    <div class="spy-deploy-label">下达任务</div>
                    <div class="spy-mission-list">${missionsHtml}</div>
                </div>
                <div class="spy-deploy-section spy-sacrifice-section">
                    <label class="spy-sacrifice-toggle">
                        <input type="checkbox" id="spy-sacrifice-checkbox">
                        <span class="spy-sacrifice-label">🎯 牺牲模式 — 强制暴露以获取 char 反应情报</span>
                    </label>
                </div>
                <div class="spy-risk-preview" id="spy-risk-preview" style="display:none">
                    <span class="spy-risk-preview-dot"></span>
                    <span class="spy-risk-preview-text"></span>
                </div>
                <button class="spy-deploy-confirm" id="spy-deploy-confirm" disabled>确认派出</button>
            </div>
        `;
        document.body.appendChild(overlay);
        // 触发显示动画
        requestAnimationFrame(() => overlay.classList.add('show'));

        // 选择状态
        let selectedContactId = null;
        let selectedDisguise = null;
        let selectedPersonality = null;
        let selectedMission = null;
        let selectedSacrifice = false;
        const confirmBtn = document.getElementById('spy-deploy-confirm');

        const updateConfirmState = () => {
            // 牺牲模式不是必选,只是 modifier;四个核心选择缺一不可
            confirmBtn.disabled = !(selectedContactId && selectedDisguise && selectedPersonality && selectedMission);
        };

        // 选择联系人
        overlay.querySelectorAll('.spy-contact-option').forEach(el => {
            el.addEventListener('click', () => {
                overlay.querySelectorAll('.spy-contact-option').forEach(o => o.classList.remove('selected'));
                el.classList.add('selected');
                selectedContactId = el.dataset.contactId;
                updateConfirmState();
                if (typeof vibrate === 'function') vibrate();
            });
        });

        // 选择伪装（锁定的不可选）
        overlay.querySelectorAll('.spy-disguise-option:not(.locked)').forEach(el => {
            el.addEventListener('click', () => {
                overlay.querySelectorAll('.spy-disguise-option').forEach(o => o.classList.remove('selected'));
                el.classList.add('selected');
                selectedDisguise = el.dataset.type;
                updateConfirmState();
                // 显示风险预估提示
                const riskPreview = document.getElementById('spy-risk-preview');
                if (riskPreview) {
                    const riskInfo = this.getDisguiseRiskPreview(selectedDisguise);
                    riskPreview.style.display = 'flex';
                    riskPreview.querySelector('.spy-risk-preview-dot').style.background = riskInfo.color;
                    riskPreview.querySelector('.spy-risk-preview-text').textContent = riskInfo.text;
                }
                if (typeof vibrate === 'function') vibrate();
            });
        });

        // 选择性格（锁定的不可选）
        overlay.querySelectorAll('.spy-personality-option:not(.locked)').forEach(el => {
            el.addEventListener('click', () => {
                overlay.querySelectorAll('.spy-personality-option').forEach(o => o.classList.remove('selected'));
                el.classList.add('selected');
                selectedPersonality = el.dataset.type;
                updateConfirmState();
                if (typeof vibrate === 'function') vibrate();
            });
        });

        // 选择任务（锁定的不可选）
        overlay.querySelectorAll('.spy-mission-option:not(.locked)').forEach(el => {
            el.addEventListener('click', () => {
                overlay.querySelectorAll('.spy-mission-option').forEach(o => o.classList.remove('selected'));
                el.classList.add('selected');
                selectedMission = el.dataset.type;
                updateConfirmState();
                if (typeof vibrate === 'function') vibrate();
            });
        });

        // 牺牲模式 toggle(可选 modifier,不影响 confirm 状态)
        const sacrificeCheckbox = document.getElementById('spy-sacrifice-checkbox');
        if (sacrificeCheckbox) {
            sacrificeCheckbox.addEventListener('change', () => {
                selectedSacrifice = sacrificeCheckbox.checked;
                if (typeof vibrate === 'function') vibrate();
            });
        }

        // 关闭面板
        const closePanel = () => {
            overlay.classList.remove('show');
            setTimeout(() => overlay.remove(), 200);
        };

        document.getElementById('spy-deploy-close').addEventListener('click', closePanel);
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) closePanel();
        });

        // 确认派出
        confirmBtn.addEventListener('click', async () => {
            if (!selectedContactId || !selectedDisguise || !selectedPersonality || !selectedMission) return;
            confirmBtn.disabled = true;
            confirmBtn.textContent = '派出中...';
            await this.deploy(selectedContactId, selectedDisguise, selectedPersonality, selectedMission, selectedSacrifice);
            closePanel();
            this.renderRobotTab();
        });
    },

    // ========== 核心：部署机器人 ==========
    async deploy(contactId, disguiseType, personalityType, missionType, isSacrifice) {
        const cid = String(contactId);

        // 检查是否已有活跃部署
        if (this.activeDeployments[cid]) {
            this.showToast('该联系人已有机器人在运行');
            return;
        }

        // 检查冷却
        const cooldownStatus = await this.getCooldownStatus(cid);
        if (cooldownStatus.inCooldown) {
            this.showToast(`冷却中，${cooldownStatus.remaining} 后可再次派出`);
            return;
        }

        // 起始风险:伪装基础值 + 任务加成(coffee=10,secret +10,可叠加;牺牲模式由 prompt 强制 detected,risk 不强制改 0)
        const disguiseInfo = this.getDisguiseInfo(disguiseType);
        const missionInfo = this.getMissionInfo(missionType);
        const robotData = {
            contactId: cid,
            status: 'active',
            disguiseType: disguiseType,
            personalityType: personalityType || 'strict',
            missionType: missionType || 'emotion',
            missionProgress: 0,
            missionStatus: 'in_progress',
            isSacrifice: !!isSacrifice,
            sacrificeReactionData: null,
            remnant: null,
            deployTime: Date.now(),
            destroyTime: null,
            destroyReason: null,
            detectionScene: '',
            risk: (disguiseInfo.startRisk || 0) + (missionInfo.startRiskBonus || 0),
            totalReports: 0,
            cooldownUntil: null
        };

        const id = await AppDB.spyRobots.add(robotData);
        robotData.id = id;
        this.activeDeployments[cid] = robotData;

        // 更新统计
        this.upgradeData.stats.totalDeployments++;
        await AppDB.spyUpgrade.put(this.upgradeData);

        this.showToast('🤖 机器人已派出');
        console.log(`🤖 机器人已部署 → 联系人:${cid}, 伪装:${disguiseType}`);

        // 【修复浮窗】派出后如果用户已在 wechat 主页且为该联系人,立即渲染浮窗
        // 用户在监控 App 派出时 #wechat 不 active,此处跳过 — 由 init 的 MutationObserver 接管
        if (typeof ChatManager !== 'undefined'
            && String(ChatManager.currentContactId) === cid
            && document.getElementById('wechat')?.classList.contains('active')) {
            this.renderFloatingWidget(cid);
        }
    },

    // ========== 核心：召回机器人 ==========
    confirmRecall(contactId) {
        const cid = String(contactId);
        const robot = this.activeDeployments[cid];
        if (!robot) return;

        // 使用自定义确认弹窗
        const overlay = document.createElement('div');
        overlay.className = 'spy-deploy-overlay';
        overlay.innerHTML = `
            <div class="spy-confirm-modal">
                <div class="spy-confirm-text">确定要召回机器人吗？</div>
                <div class="spy-confirm-hint">已收集的报告会保留</div>
                <div class="spy-confirm-actions">
                    <button class="spy-confirm-btn spy-confirm-cancel">取消</button>
                    <button class="spy-confirm-btn spy-confirm-ok">确认召回</button>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
        requestAnimationFrame(() => overlay.classList.add('show'));

        const close = () => {
            overlay.classList.remove('show');
            setTimeout(() => overlay.remove(), 200);
        };

        overlay.querySelector('.spy-confirm-cancel').addEventListener('click', close);
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) close();
        });
        overlay.querySelector('.spy-confirm-ok').addEventListener('click', async () => {
            close();
            await this.recall(cid);
        });
    },

    async recall(contactId) {
        const cid = String(contactId);
        const robot = this.activeDeployments[cid];
        if (!robot) return;

        robot.status = 'recalled';
        robot.destroyTime = Date.now();
        robot.destroyReason = 'recalled';
        await AppDB.spyRobots.put(robot);

        // 【Phase 5 修复】recall 也更新 longestSurvival,让"完美潜入者"成就可触发
        if (this.upgradeData && this.upgradeData.stats) {
            const survival = robot.destroyTime - robot.deployTime;
            if (survival > (this.upgradeData.stats.longestSurvival || 0)) {
                this.upgradeData.stats.longestSurvival = survival;
                try { await AppDB.spyUpgrade.put(this.upgradeData); } catch (e) {}
            }
        }
        // 【Phase 5】存活时长情报值结算
        this._awardSurvivalIntel(robot);
        // 检查成就(longestSurvival 可能跨过 24h 阈值)
        this.checkAchievements();

        delete this.activeDeployments[cid];
        this.removeFloatingWidget();
        this.renderRobotTab();
        this.showToast('↩ 机器人已安全撤回');
    },

    // ========== Phase 5:存活时长情报值结算(按 24h 周期)==========
    _awardSurvivalIntel(robot) {
        if (!robot || !robot.deployTime || !robot.destroyTime) return;
        const survivalMs = robot.destroyTime - robot.deployTime;
        const days = Math.floor(survivalMs / (24 * 60 * 60 * 1000));
        if (days >= 1) {
            this.addIntelPoints(days * 5, `🕐 存活时长 (${days} 天)`, 'survival').catch(() => {});
        }
    },

    // ========== 查询接口（供 wechat.js 钩子调用）==========
    isDeployed(contactId) {
        return !!this.activeDeployments[String(contactId)];
    },

    getDeployment(contactId) {
        return this.activeDeployments[String(contactId)] || null;
    },

    async getCooldownStatus(contactId) {
        const cid = String(contactId);
        const now = Date.now();
        // 查找该联系人最近被销毁且仍在冷却期的记录
        const records = await AppDB.spyRobots
            .where('contactId').equals(cid)
            .toArray();

        // 修复:多条 destroyed 记录都有未到期 cooldownUntil 时,取最晚到期的(最新一次销毁)
        // 原 find() 取第一个匹配,顺序通常按 id 升序,会拿到最旧记录导致剩余时间显示错误
        const cooldownRecord = records
            .filter(r => r.status === 'destroyed' && r.cooldownUntil && r.cooldownUntil > now)
            .sort((a, b) => b.cooldownUntil - a.cooldownUntil)[0];

        if (cooldownRecord) {
            return {
                inCooldown: true,
                remaining: this.formatDuration(cooldownRecord.cooldownUntil - now)
            };
        }
        return { inCooldown: false };
    },

    // ========== 伪装信息 ==========
    // stealthCoef: 风险累积系数(fly=0.7 慢 / cat=1.0 中 / coffee=1.3 快)
    // startRisk: 派出时起始风险(coffee 固定位置异物感更强,起步 +10)
    // capabilities: prompt 视角描述单一数据源(供 buildSpyPromptSection 使用)
    // destroyScene: 伪装被识破时的客观销毁场景(用于 handleDiscovery 弹窗 + aftermath 上下文)
    getDisguiseInfo(type) {
        const disguises = {
            fly:    { icon: '🐝', name: '小飞虫', desc: '近距离·能看到手机屏幕',
                      stealth: 'high',   stealthCoef: 0.7, startRisk: 0,
                      capabilities: '你伪装成一只小飞虫,紧贴在目标附近的物体上。视野极近,能看清目标的细微表情和手机屏幕内容,但听不清对话且活动范围有限',
                      destroyScene: '被一巴掌拍中,跌落在地' },
            cat:    { icon: '🐱', name: '路边猫', desc: '远距离·能跟踪移动',
                      stealth: 'medium', stealthCoef: 1.0, startRisk: 0,
                      capabilities: '你伪装成一只路边的猫,距离目标几米远观察。能看到目标的整体行为和移动轨迹,听见近距离声响,但听不清远距离对话细节',
                      destroyScene: '被一脚踢开,夺路而逃' },
            coffee: { icon: '☕', name: '咖啡杯', desc: '固定位置·能听到对话',
                      stealth: 'low',    stealthCoef: 1.3, startRisk: 10,
                      capabilities: '你伪装成一只咖啡杯,固定在桌上。能清晰听到目标周围的对话,但视角受限,看不到目标背后和远处的动作',
                      destroyScene: '被一把抓起摔在地上,瓷片四散' }
        };
        return disguises[type] || disguises.fly;
    },

    getAvailableDisguises() {
        const all = [
            { type: 'fly',    icon: '🐝', name: '小飞虫', desc: '近距离·能看屏幕', unlockLevel: 1 },
            { type: 'cat',    icon: '🐱', name: '路边猫', desc: '远距离·能跟踪',   unlockLevel: 2 },
            { type: 'coffee', icon: '☕', name: '咖啡杯', desc: '固定·能听对话',   unlockLevel: 3 }
        ];
        return all.map(d => ({
            ...d,
            locked: d.unlockLevel > this.upgradeData.level
        }));
    },

    // ========== 性格信息 ==========
    // promptHint: 客观风格指令,只描述输出风格(不描述人格特质),供 buildSpyPromptSection 注入
    getPersonalityInfo(type) {
        const personalities = {
            strict:     { icon: '📋', name: '严谨', desc: '只记录可直接观察到的事实', unlockLevel: 1,
                          promptHint: '记录监视报告(尤其 observation)时,用最简洁、最客观的语言记录事实(动作/位置/物体/时间序列),不做主观推测,不加入情感描述,不使用文学修辞' },
            theatrical: { icon: '🎭', name: '戏精', desc: '具有画面感的文学性描述',   unlockLevel: 3,
                          promptHint: '记录监视报告(尤其 observation)时,用具有画面感的文学性笔触描述,注重环境氛围、动作细节、感官信息,可使用修辞但不歪曲已观察到的事实' },
            intuitive:  { icon: '🔮', name: '直觉', desc: '尝试推测 char 的心理活动', unlockLevel: 4,
                          promptHint: '记录监视报告(尤其 observation)时,在事实描述基础上,基于可观察的微表情/肢体语言/语调推测 char 当下心理活动,并以"[推测]:..."的格式明确标注推测部分,事实与推测分开' }
        };
        return personalities[type] || personalities.strict;
    },

    getAvailablePersonalities() {
        const all = [
            { type: 'strict',     icon: '📋', name: '严谨', desc: '客观记录事实',     unlockLevel: 1 },
            { type: 'theatrical', icon: '🎭', name: '戏精', desc: '文学性氛围描述',   unlockLevel: 3 },
            { type: 'intuitive',  icon: '🔮', name: '直觉', desc: '推测心理活动',     unlockLevel: 4 }
        ];
        return all.map(p => ({
            ...p,
            locked: p.unlockLevel > (this.upgradeData?.level || 1)
        }));
    },

    // ========== 任务信息 ==========
    // startRiskBonus: 派出时叠加到 risk 上(任务越敏感风险越高)
    // promptHint: 注入给 AI 的任务指令,只描述观察重心,不引入主观偏置
    getMissionInfo(type) {
        const missions = {
            emotion: { icon: '👁', name: '观察情绪', desc: '记录 char 情绪和表情变化',  unlockLevel: 1, startRiskBonus: 0,
                       promptHint: '本次任务重点观察 char 的情绪状态、表情变化、情感波动,在 observation 中优先记录这类细节' },
            track:   { icon: '🐾', name: '跟踪移动', desc: '记录 char 位置和动线',      unlockLevel: 1, startRiskBonus: 2,
                       promptHint: '本次任务重点记录 char 的位置变化、移动轨迹、所到之处,在 observation 中优先描写动线' },
            screen:  { icon: '📱', name: '查看屏幕', desc: '观察 char 手机屏幕内容',    unlockLevel: 2, startRiskBonus: 4,
                       promptHint: '本次任务尽量观察 char 手机屏幕显示的内容、与谁聊天、看什么页面,在 observation 中详述屏幕信息' },
            listen:  { icon: '👂', name: '偷听对话', desc: '记录 char 对话与通话内容',  unlockLevel: 2, startRiskBonus: 6,
                       promptHint: '本次任务重点记录 char 与他人的对话内容、电话通话、语音消息,在 observation 中详述听到的话' },
            secret:  { icon: '🔍', name: '调查秘密', desc: '挖掘 char 隐瞒的事物',      unlockLevel: 3, startRiskBonus: 10,
                       promptHint: '本次任务重点挖掘 char 隐瞒的事物、不为人知的行为、刻意回避的话题,在 observation 中追踪可疑线索' }
        };
        return missions[type] || missions.emotion;
    },

    getAvailableMissions() {
        const all = [
            { type: 'emotion', icon: '👁', name: '观察情绪', desc: '记录情绪表情变化', unlockLevel: 1 },
            { type: 'track',   icon: '🐾', name: '跟踪移动', desc: '记录位置和动线',   unlockLevel: 1 },
            { type: 'screen',  icon: '📱', name: '查看屏幕', desc: '观察手机屏幕',     unlockLevel: 2 },
            { type: 'listen',  icon: '👂', name: '偷听对话', desc: '记录对话内容',     unlockLevel: 2 },
            { type: 'secret',  icon: '🔍', name: '调查秘密', desc: '挖掘隐瞒事物',     unlockLevel: 3 }
        ];
        return all.map(m => ({
            ...m,
            locked: m.unlockLevel > (this.upgradeData?.level || 1)
        }));
    },

    // ========== Phase 5:升级所需点数曲线 ==========
    // L1→L2=100, L2→L3=200, L3→L4=400, L4→L5=800;L≥5 返回 null (已满级)
    getUpgradeRequirement(currentLevel) {
        const map = { 1: 100, 2: 200, 3: 400, 4: 800 };
        return map[currentLevel] || null;
    },

    // ========== Phase 5:等级解锁内容(供升级面板 + 升级动画展示)==========
    getLevelUnlocks(level) {
        const unlocks = {
            1: { disguises: ['fly'],    personalities: ['strict'],     missions: ['emotion', 'track'], note: '初始等级:🐝 小飞虫 + 📋 严谨 + 基础任务' },
            2: { disguises: ['cat'],    personalities: [],             missions: ['screen', 'listen'], note: '解锁伪装 🐱 路边猫 · 任务 📱 查看屏幕 / 👂 偷听对话' },
            3: { disguises: ['coffee'], personalities: ['theatrical'], missions: ['secret'],          note: '解锁伪装 ☕ 咖啡杯 · 性格 🎭 戏精 · 任务 🔍 调查秘密' },
            4: { disguises: [],         personalities: ['intuitive'],  missions: [],                  note: '解锁性格 🔮 直觉 · 心理活动推测' },
            5: { disguises: [],         personalities: [],             missions: [],                  note: '★ 王牌特工 · 全功能解锁' }
        };
        return unlocks[level] || { disguises: [], personalities: [], missions: [], note: '' };
    },

    // ========== Phase 5:成就定义 ==========
    // placeholder: true 表示当前 Phase 暂无法自动判定(留待 Phase 6/7)
    getAchievements() {
        return [
            { id: 'perfect_infiltrator', icon: '🥷', name: '完美潜入者',   desc: '机器人存活超过 24 小时' },
            { id: 'ace_agent',           icon: '🏆', name: '王牌特工',     desc: '升级到 Lv.5' },
            { id: 'exposed_5',           icon: '💥', name: '东窗事发',     desc: '机器人被发现 5 次' },
            { id: 'sharp_eye',           icon: '👁', name: '火眼金睛',     desc: '正确识破 3 次陷阱(占位)',          placeholder: true },
            { id: 'evidence_master',     icon: '🔗', name: '证据链大师',   desc: '形成完整证据链(占位)',              placeholder: true }
        ];
    },

    // ========== Phase 5:加情报值 + 历史 log + 升级判定 + 成就判定 ==========
    // amount: 正整数;reason: 中文显示文案;source: 英文标识(便于日后筛选/统计)
    async addIntelPoints(amount, reason, source) {
        if (!this.upgradeData) return;
        const amt = Math.max(0, parseInt(amount, 10) || 0);
        if (amt <= 0) return;

        this.upgradeData.intelPoints = (this.upgradeData.intelPoints || 0) + amt;
        this.upgradeData.totalPointsEarned = (this.upgradeData.totalPointsEarned || 0) + amt;

        // 历史 log(限 200 条防膨胀)
        this.upgradeData.intelLog = Array.isArray(this.upgradeData.intelLog) ? this.upgradeData.intelLog : [];
        this.upgradeData.intelLog.push({
            time: Date.now(),
            amount: amt,
            reason: reason || '未知来源',
            source: source || 'unknown'
        });
        if (this.upgradeData.intelLog.length > 200) {
            this.upgradeData.intelLog = this.upgradeData.intelLog.slice(-200);
        }

        try { await AppDB.spyUpgrade.put(this.upgradeData); } catch (e) { /* 非阻塞 */ }
        this.showToast(`+${amt} 情报值 · ${reason || ''}`);

        // 触发升级检查 + 成就检查(链式触发安全:成就只解锁一次,等级最高 5)
        await this.checkLevelUp();
        this.checkAchievements();
        // 刷新监控 Tab(若打开)
        try { this.renderRobotTab(); } catch (e) { /* 未打开时 container 不存在 */ }
    },

    // ========== Phase 5:升级判定(while 循环处理多级跳跃)==========
    async checkLevelUp() {
        if (!this.upgradeData) return;
        while (this.upgradeData.level < 5
               && this.upgradeData.pointsToNext
               && this.upgradeData.intelPoints >= this.upgradeData.pointsToNext) {
            const _consume = this.upgradeData.pointsToNext;
            this.upgradeData.intelPoints -= _consume;
            this.upgradeData.level += 1;
            // 下一档点数(L=5 时返回 null,循环条件自动退出)
            const nextReq = this.getUpgradeRequirement(this.upgradeData.level);
            this.upgradeData.pointsToNext = nextReq;
            try { await AppDB.spyUpgrade.put(this.upgradeData); } catch (e) {}
            const unlocks = this.getLevelUnlocks(this.upgradeData.level);
            this.showLevelUpModal(this.upgradeData.level, unlocks);
        }
    },

    // ========== Phase 5:成就判定(在 addIntelPoints/handleDiscovery/recall 后调)==========
    checkAchievements() {
        if (!this.upgradeData) return;
        const ach = Array.isArray(this.upgradeData.achievements) ? this.upgradeData.achievements : [];
        const stats = this.upgradeData.stats || {};

        // 完美潜入者:最长存活 ≥ 24h
        if (!ach.includes('perfect_infiltrator') && (stats.longestSurvival || 0) >= 24 * 60 * 60 * 1000) {
            this._unlockAchievement('perfect_infiltrator');
        }
        // 王牌特工:level ≥ 5
        if (!ach.includes('ace_agent') && this.upgradeData.level >= 5) {
            this._unlockAchievement('ace_agent');
        }
        // 东窗事发:被发现 ≥ 5 次
        if (!ach.includes('exposed_5') && (stats.timesDiscovered || 0) >= 5) {
            this._unlockAchievement('exposed_5');
        }
    },

    // ========== Phase 5:解锁成就辅助(去重+持久化+弹窗+奖励)==========
    _unlockAchievement(id) {
        if (!this.upgradeData) return;
        this.upgradeData.achievements = Array.isArray(this.upgradeData.achievements) ? this.upgradeData.achievements : [];
        if (this.upgradeData.achievements.includes(id)) return;
        this.upgradeData.achievements.push(id);
        AppDB.spyUpgrade.put(this.upgradeData).catch(() => {});

        const info = this.getAchievements().find(a => a.id === id);
        if (info) {
            this.showAchievementModal(info);
            // 额外奖励 +20 情报值 fire-and-forget(catch 防 Promise rejection;成就已去重不会死循环)
            this.addIntelPoints(20, `🏆 成就解锁:${info.name}`, 'achievement').catch(() => {});
        }
    },

    // ========== Phase 5:升级动画弹窗 ==========
    showLevelUpModal(newLevel, unlocks) {
        document.getElementById('spy-levelup-overlay')?.remove();
        const overlay = document.createElement('div');
        overlay.id = 'spy-levelup-overlay';
        overlay.className = 'spy-deploy-overlay';
        overlay.innerHTML = `
            <div class="spy-levelup-card">
                <div class="spy-levelup-icon">⭐</div>
                <div class="spy-levelup-title">升级到 Lv.${newLevel}</div>
                <div class="spy-levelup-note">${unlocks?.note || '继续努力!'}</div>
                <button class="spy-levelup-ok">确认</button>
            </div>
        `;
        document.body.appendChild(overlay);
        requestAnimationFrame(() => overlay.classList.add('show'));
        const close = () => {
            overlay.classList.remove('show');
            setTimeout(() => { if (overlay.parentNode) overlay.remove(); }, 200);
        };
        overlay.querySelector('.spy-levelup-ok').addEventListener('click', close);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
        if (typeof vibrate === 'function') vibrate();
    },

    // ========== Phase 5:成就解锁弹窗 ==========
    showAchievementModal(achievement) {
        if (!achievement) return;
        document.getElementById('spy-achievement-overlay')?.remove();
        const overlay = document.createElement('div');
        overlay.id = 'spy-achievement-overlay';
        overlay.className = 'spy-deploy-overlay';
        overlay.innerHTML = `
            <div class="spy-achievement-card">
                <div class="spy-achievement-banner">🏆 成就解锁</div>
                <div class="spy-achievement-icon">${achievement.icon}</div>
                <div class="spy-achievement-name">${achievement.name}</div>
                <div class="spy-achievement-desc">${achievement.desc}</div>
                <div class="spy-achievement-reward">奖励:+20 情报值</div>
                <button class="spy-achievement-ok">确认</button>
            </div>
        `;
        document.body.appendChild(overlay);
        requestAnimationFrame(() => overlay.classList.add('show'));
        const close = () => {
            overlay.classList.remove('show');
            setTimeout(() => { if (overlay.parentNode) overlay.remove(); }, 200);
        };
        overlay.querySelector('.spy-achievement-ok').addEventListener('click', close);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
        if (typeof vibrate === 'function') vibrate();
    },

    // ========== Phase 5:升级面板(等级路线 + 成就列表 + 历史入口)==========
    renderUpgradePanel() {
        if (!this.upgradeData) return;
        document.getElementById('spy-upgrade-overlay')?.remove();

        const data = this.upgradeData;
        const isMax = (data.level || 1) >= 5;
        const progressPercent = isMax ? 100 : Math.min(100, ((data.intelPoints || 0) / (data.pointsToNext || 100)) * 100);

        // 等级路线
        const levels = [1, 2, 3, 4, 5];
        const levelRouteHtml = levels.map(lv => {
            const cls = lv < data.level ? 'unlocked' : (lv === data.level ? 'current' : 'locked');
            const unlock = this.getLevelUnlocks(lv);
            return `
                <div class="spy-upgrade-level-item ${cls}">
                    <span class="spy-upgrade-level-mark">Lv.${lv}</span>
                    <span class="spy-upgrade-level-note">${unlock.note || ''}</span>
                </div>
            `;
        }).join('');

        // 成就列表
        const achievements = this.getAchievements();
        const unlockedAchs = Array.isArray(data.achievements) ? data.achievements : [];
        const achHtml = achievements.map(a => {
            const unlocked = unlockedAchs.includes(a.id);
            return `
                <div class="spy-upgrade-ach-item ${unlocked ? 'unlocked' : 'locked'}">
                    <span class="spy-upgrade-ach-icon">${a.icon}</span>
                    <div class="spy-upgrade-ach-text">
                        <div class="spy-upgrade-ach-name">${a.name}${a.placeholder ? ' <span class="spy-upgrade-ach-placeholder">[占位]</span>' : ''}</div>
                        <div class="spy-upgrade-ach-desc">${a.desc}</div>
                    </div>
                </div>
            `;
        }).join('');

        const overlay = document.createElement('div');
        overlay.id = 'spy-upgrade-overlay';
        overlay.className = 'spy-deploy-overlay';
        overlay.innerHTML = `
            <div class="spy-deploy-modal spy-upgrade-modal">
                <div class="spy-deploy-header">
                    <span>⭐ 机器人升级</span>
                    <button class="spy-deploy-close" id="spy-upgrade-close">✕</button>
                </div>
                <div class="spy-upgrade-body">
                    <div class="spy-upgrade-current">
                        <div class="spy-upgrade-level-display">Lv.${data.level || 1}${isMax ? ' · 王牌特工' : ''}</div>
                        <div class="spy-upgrade-progress-bar">
                            <div class="spy-upgrade-progress-fill" style="width:${progressPercent}%"></div>
                        </div>
                        <div class="spy-upgrade-progress-label">${isMax ? '已满级 ★' : `${data.intelPoints || 0} / ${data.pointsToNext || 100} 情报值`}</div>
                        <div class="spy-upgrade-total">累计获得:${data.totalPointsEarned || 0}</div>
                    </div>
                    <div class="spy-upgrade-section">
                        <div class="spy-upgrade-section-title">等级路线</div>
                        <div class="spy-upgrade-level-route">${levelRouteHtml}</div>
                    </div>
                    <div class="spy-upgrade-section">
                        <div class="spy-upgrade-section-title">成就 (${unlockedAchs.length} / ${achievements.length})</div>
                        <div class="spy-upgrade-ach-list">${achHtml}</div>
                    </div>
                    <div class="spy-upgrade-section">
                        <button class="spy-upgrade-log-btn" id="spy-upgrade-log-btn">📜 查看情报值来源历史</button>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
        requestAnimationFrame(() => overlay.classList.add('show'));

        const close = () => {
            overlay.classList.remove('show');
            setTimeout(() => { if (overlay.parentNode) overlay.remove(); }, 200);
        };
        document.getElementById('spy-upgrade-close').addEventListener('click', close);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
        document.getElementById('spy-upgrade-log-btn').addEventListener('click', () => this.showIntelLogModal());
        if (typeof vibrate === 'function') vibrate();
    },

    // ========== Phase 5:情报值历史日志 ==========
    showIntelLogModal() {
        if (!this.upgradeData) return;
        document.getElementById('spy-intellog-overlay')?.remove();

        const log = Array.isArray(this.upgradeData.intelLog) ? this.upgradeData.intelLog.slice().reverse() : [];
        let listHtml;
        if (log.length === 0) {
            listHtml = '<div class="spy-empty-state"><div class="spy-empty-icon">📜</div><div class="spy-empty-text">暂无情报值记录</div></div>';
        } else {
            listHtml = log.map(entry => {
                const time = new Date(entry.time || Date.now());
                const timeStr = `${time.getMonth() + 1}/${time.getDate()} ${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`;
                return `
                    <div class="spy-intellog-item">
                        <span class="spy-intellog-time">${timeStr}</span>
                        <span class="spy-intellog-reason">${entry.reason || ''}</span>
                        <span class="spy-intellog-amount">+${entry.amount || 0}</span>
                    </div>
                `;
            }).join('');
        }

        const overlay = document.createElement('div');
        overlay.id = 'spy-intellog-overlay';
        overlay.className = 'spy-deploy-overlay';
        overlay.innerHTML = `
            <div class="spy-deploy-modal spy-intellog-modal">
                <div class="spy-deploy-header">
                    <span>📜 情报值历史</span>
                    <button class="spy-deploy-close" id="spy-intellog-close">✕</button>
                </div>
                <div class="spy-intellog-body">${listHtml}</div>
            </div>
        `;
        document.body.appendChild(overlay);
        requestAnimationFrame(() => overlay.classList.add('show'));

        const close = () => {
            overlay.classList.remove('show');
            setTimeout(() => { if (overlay.parentNode) overlay.remove(); }, 200);
        };
        document.getElementById('spy-intellog-close').addEventListener('click', close);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    },

    // ========== 工具方法 ==========
    getRiskColor(risk) {
        if (!risk || risk < 30) return '#5a8f5d';   // 降饱和绿
        if (risk < 70) return '#b88a3a';            // 降饱和橙
        return '#c73e3a';                            // 降饱和红
    },

    formatDuration(ms) {
        if (ms < 0) ms = 0;
        const seconds = Math.floor(ms / 1000);
        const minutes = Math.floor(seconds / 60);
        const hours = Math.floor(minutes / 60);
        const days = Math.floor(hours / 24);

        if (days > 0) return `${days}天${hours % 24}小时`;
        if (hours > 0) return `${hours}小时${minutes % 60}分`;
        if (minutes > 0) return `${minutes}分钟`;
        return '刚刚';
    },

    showToast(message, duration = 2000) {
        let toast = document.getElementById('spy-toast');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'spy-toast';
            toast.style.cssText = `
                position: fixed;
                top: 50%;
                left: 50%;
                transform: translate(-50%, -50%) scale(0.8);
                background: rgba(7, 8, 12, 0.95);
                color: #cad9f5;
                padding: 12px 24px;
                border-radius: 20px;
                font-size: 14px;
                z-index: 10001;
                box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
                opacity: 0;
                transition: all 0.2s ease;
                pointer-events: none;
            `;
            document.body.appendChild(toast);
        }
        toast.textContent = message;
        toast.style.opacity = '1';
        toast.style.transform = 'translate(-50%, -50%) scale(1)';

        clearTimeout(toast._timer);
        toast._timer = setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transform = 'translate(-50%, -50%) scale(0.8)';
        }, duration);
    },

    // ========== 状态指示器 ==========
    getStatusIndicator(robot) {
        if (robot.status === 'active') {
            if (robot.risk >= 90) return { icon: '◉', color: '#c73e3a', text: '极度危险' };
            if (robot.risk >= 70) return { icon: '◉', color: '#c73e3a', text: '危险' };
            if (robot.risk >= 30) return { icon: '◐', color: '#b88a3a', text: '信号微弱' };
            return { icon: '●', color: '#5a8f5d', text: '潜伏中' };
        }
        if (robot.status === 'destroyed') return { icon: '💥', color: '#546282', text: '已销毁' };
        if (robot.status === 'recalled') return { icon: '↩', color: '#9cb2e8', text: '已召回' };
        if (robot.cooldownUntil && robot.cooldownUntil > Date.now()) {
            return { icon: '⏳', color: '#cad9f5', text: '冷却中' };
        }
        return { icon: '●', color: '#5a8f5d', text: '潜伏中' };
    },

    // ========== 伪装风险预估 ==========
    getDisguiseRiskPreview(type) {
        const previews = {
            fly:    { color: '#5a8f5d', text: '基础风险:低 · 隐蔽系数 0.7 · 起始风险 0' },
            cat:    { color: '#b88a3a', text: '基础风险:中 · 隐蔽系数 1.0 · 起始风险 0' },
            coffee: { color: '#c73e3a', text: '基础风险:高 · 隐蔽系数 1.3 · 起始风险 10' }
        };
        return previews[type] || previews.fly;
    },

    // ========== Prompt 构建(供 wechat.js 调用)==========
    // 双轨:
    //   Path A — 有 active 机器人:正常监视 prompt,要求附 spy_report 字段
    //   Path B — 无 active 但最近 30 分钟内有 detected 销毁:aftermath 上下文 prompt,不附 spy_report
    //   其他:返回 ''
    // 完全去性别化,代词由 char 人设决定;模板拼接无副作用
    buildSpyPromptSection(contactId) {
        const cid = String(contactId);
        const robot = this.getDeployment(cid);

        // Path A: 有 active 部署
        if (robot) {
            const disguiseInfo = this.getDisguiseInfo(robot.disguiseType);
            const personalityInfo = this.getPersonalityInfo(robot.personalityType);
            const missionInfo = this.getMissionInfo(robot.missionType);
            const perspective = disguiseInfo.capabilities;
            const missionDoneNote = robot.missionStatus === 'done' ? '当前任务已完成,后续 mission_progress 保持 100,可继续基础观察。' : '';
            // 牺牲模式独立段(条件注入)
            const sacrificeSection = robot.isSacrifice ? `

【牺牲性派遣】本机器人为牺牲性派遣,核心情报是 char 被发现后的反应。本轮 detected 必须填 true,detection_scene 须详细记录 char 从识破到处置的完整反应过程:情绪变化、肢体动作、言语反应、表情细节、处置手段。这些反应数据是本次派遣的唯一价值,observation 可正常填写本轮观察。
` : '';

            return `

━━━━━━━━━━━━━━━━━━━━
【监视机器人 · ${disguiseInfo.name} · ${personalityInfo.name} · ${missionInfo.name}】
━━━━━━━━━━━━━━━━━━━━
${perspective}。

【监视风格】${personalityInfo.promptHint}

【反侦察】char 可基于自身人设、关系状态、当前情境,自主表现对周围环境异常的反应(无需被告知存在监视者)。任何此类反应通过 spy_report.suspicion_action 字段如实记录;若行为足以识破伪装则按 detected 字段规则处理。

【陷阱与误导】当 char 已警觉但未识破(suspicion_action 非空且 detected=false)时,可能采取虚假行为误导监视者判断。observation 仍按观察到的事实描述,但 reliability 应标为 uncertain。

【任务指令】${missionInfo.promptHint}。本轮 spy_report 须附加 mission_progress 字段(0-100 整数),由你自评本轮报告对任务推进的贡献度;100 表示任务核心目标已达成。${missionDoneNote}
${sacrificeSection}
本轮 JSON 须附 spy_report 字段:
- observation: 第三人称客观旁白,详细记录 char 从上轮回复结束到本轮最后消息发出之间的连续行动(顺序/互动/心境/动线/动作细节)。监视的是连续行为流,不是片面静态画面
- environment: 此刻明确地点 + 环境氛围
- suspicion_action: char 对监视的具体警觉行为(无则空)
- signal_quality: clear | weak | lost
- reliability: confirmed | speculated | uncertain
- detected: 仅当 char 已明确识破监视并采取识破/驱赶动作时填 true,否则填 false
- detection_scene: detected=true 时简述识破到驱赶的具体场景,否则空字符串
- mission_progress: 0-100 整数,本轮报告对任务推进的贡献度

⚠️ 机器人对 char 完全伪装。reply 中禁止出现"监视/间谍/机器人"概念,也禁止使用 🐝/🐱/☕/🤖 等 UI 专用图标。
━━━━━━━━━━━━━━━━━━━━`;
        }

        // Path B: aftermath 上下文(最近 30 分钟内被识破)
        const recent = this.recentDetections && this.recentDetections[cid];
        if (recent && (Date.now() - recent.destroyTime) < 30 * 60 * 1000) {
            const info = this.getDisguiseInfo(recent.disguiseType);
            const sceneNote = recent.detectionScene ? `具体场景:${recent.detectionScene}` : '';
            return `

━━━━━━━━━━━━━━━━━━━━
【aftermath 上下文】
━━━━━━━━━━━━━━━━━━━━
不久前 char 已识破并 ${info.destroyScene}。${sceneNote}
本轮无需附 spy_report 字段。reply 中禁止出现"监视/间谍/机器人"概念。
━━━━━━━━━━━━━━━━━━━━`;
        }
        // 过期清理
        if (recent && this.recentDetections) delete this.recentDetections[cid];
        return '';
    },

    // 返回 spy_report 在 JSON 输出格式模板里的字段片段
    // 前导逗号 + 换行 + 缩进，可直接拼到 mind_card 闭合括号之后
    // 无机器人时返回 ''，模板拼接无副作用
    buildSpyOutputFormat(contactId) {
        const robot = this.getDeployment(contactId);
        if (!robot) return '';
        return `,
    "spy_report": { "observation": "char本轮完整连续行动旁白", "environment": "明确地点+环境氛围", "suspicion_action": "", "signal_quality": "clear", "reliability": "confirmed", "detected": false, "detection_scene": "", "mission_progress": 0 }`;
    },

    // ========== 兜底过滤(防御 prompt 约束失效)==========
    // 移除 reply 中的 spy 相关 emoji,仅在该联系人有 active 机器人时启用
    // 用 split-join 而非 regex,规避 JS 处理 emoji surrogate pair 不可靠的问题
    filterReplyEmoji(contactId, reply) {
        if (!reply || typeof reply !== 'string') return reply;
        const cid = String(contactId);
        if (!this.activeDeployments[cid]) return reply;
        let result = reply;
        ['🐝', '🐱', '☕', '🤖'].forEach(emoji => {
            result = result.split(emoji).join('');
        });
        return result;
    },

    // ========== 报告处理(供 wechat.js 调用)==========
    // 把 AI 返回的 spy_report (snake_case) 写入 spyReports 表，并更新机器人计数
    // 含去重保护：同 (contactId, timestamp) 已存在则跳过
    async processSpyReport(contactId, spyReport, messageId, fullTimestamp) {
        const cid = String(contactId);
        const robot = this.activeDeployments[cid];
        if (!robot) return null;
        if (!spyReport || typeof spyReport !== 'object') return null;

        const ts = fullTimestamp || Date.now();

        // 【去重】先查是否已存在相同 (contactId, timestamp) 的报告
        try {
            const existing = await AppDB.spyReports
                .where('[contactId+timestamp]')
                .equals([cid, ts])
                .first();
            if (existing) {
                console.log('[SpyRobot] 报告已存在,跳过重复写入');
                return existing;
            }
        } catch (e) {
            // 索引查询失败不阻止后续写入,只是失去去重保护
        }

        // 任务进度本轮 AI 自评(0-100 整数,缺失或异常 fallback 0)
        const _newProg = Math.min(100, Math.max(0, parseInt(spyReport.mission_progress, 10) || 0));

        const reportRecord = {
            contactId: cid,
            messageId: messageId || null,
            timestamp: ts,
            observation: spyReport.observation || '',
            environment: spyReport.environment || '',
            suspicionAction: spyReport.suspicion_action || '',
            signalQuality: spyReport.signal_quality || 'clear',
            reliability: spyReport.reliability || 'speculated',
            missionProgress: _newProg,
            isIndependent: false
        };

        try {
            const id = await AppDB.spyReports.add(reportRecord);
            reportRecord.id = id;

            // 更新机器人累计报告数
            robot.totalReports = (robot.totalReports || 0) + 1;

            // 【任务进度累积】单调递增,防 AI 倒退;已完成态锁定为 100
            if (robot.missionStatus !== 'done') {
                robot.missionProgress = Math.max(robot.missionProgress || 0, _newProg);
                if (robot.missionProgress >= 100) {
                    robot.missionStatus = 'done';
                    robot.missionProgress = 100;
                    // Phase 6:任务完成一次性奖励 +15(状态机锁定,不会重复触发)
                    const _missionInfo = this.getMissionInfo(robot.missionType);
                    this.addIntelPoints(15, `✓ 任务完成:${_missionInfo.name}`, 'mission_complete').catch(() => {});
                }
            }

            // 【风险累积】纯客观字段触发,不带主观判断
            let riskDelta = 0;
            if (spyReport.suspicion_action && spyReport.suspicion_action.trim()) riskDelta += 12;
            if (spyReport.signal_quality === 'lost') riskDelta += 18;
            else if (spyReport.signal_quality === 'weak') riskDelta += 6;
            // 应用伪装隐蔽性系数(fly=0.7 慢累积 / cat=1.0 / coffee=1.3 快累积),Math.round 避免浮点显示
            const _coef = this.getDisguiseInfo(robot.disguiseType).stealthCoef || 1.0;
            robot.risk = Math.min(100, Math.round((robot.risk || 0) + riskDelta * _coef));

            // 【Phase 5 · 险中求胜】risk 跨过 70 未触发 detected,每个 robot 生命周期奖励一次
            if (robot.risk >= 70 && !robot.riskSurvivorAwarded) {
                robot.riskSurvivorAwarded = true;
                this.addIntelPoints(5, '🛡️ 险中求胜', 'risk_survivor').catch(() => {});
            }

            // 【被发现判定】AI 主动报 detected:true,或累积 risk≥90 强制销毁
            const detectedByAI = spyReport.detected === true;
            const detectedByRisk = robot.risk >= 90;
            if (detectedByAI || detectedByRisk) {
                // handleDiscovery 内部统一 put + 销毁动画 + 博弈/反应弹窗(传入 finalObservation 用于牺牲模式)
                await this.handleDiscovery(cid, spyReport.detection_scene || '', spyReport.observation || '');
            } else {
                await AppDB.spyRobots.put(robot);
                // 同步浮窗 UI(报告数 + 风险条 + 风险 class 实时刷新)
                this.updateFloatingWidget(cid);
            }

            return reportRecord;
        } catch (e) {
            console.warn('[SpyRobot] processSpyReport 失败:', e);
            return null;
        }
    },

    // ========== 报告弹窗(供 wechat.js 点击委托调用)==========
    // 兼容两种字段名:
    //   - 从消息 dataset 解析的 AI 原 snake_case (suspicion_action / signal_quality)
    //   - 从 spyReports 表读取的 camelCase  (suspicionAction / signalQuality)
    // Phase 5:msgContext = { contactId, timestamp } 用于查 spyReports 表更新 awarded 字段
    async showReportModal(report, msgContext) {
        if (!report) return;

        const observation = report.observation || '（无观察内容）';
        const environment = report.environment || '';
        const suspicion = report.suspicionAction || report.suspicion_action || '';
        const sigKey = report.signalQuality || report.signal_quality || 'clear';
        const relKey = report.reliability || 'speculated';

        // 查最新 awarded 状态(dataset 来源的 report 可能没有 awarded 字段;以 DB 为准)
        let isAwarded = report.awarded === true;
        if (!isAwarded && msgContext && msgContext.contactId && msgContext.timestamp) {
            try {
                const rec = await AppDB.spyReports
                    .where('[contactId+timestamp]')
                    .equals([String(msgContext.contactId), msgContext.timestamp])
                    .first();
                if (rec && rec.awarded) isAwarded = true;
            } catch (e) { /* 查询失败默认未领取 */ }
        }

        const signalLabels = {
            clear: { icon: '🟢', text: '信号清晰' },
            weak:  { icon: '🟡', text: '信号微弱' },
            lost:  { icon: '🔴', text: '信号丢失' }
        };
        const reliabilityLabels = {
            confirmed:  { icon: '🟢', text: '确认' },
            speculated: { icon: '🟡', text: '推测' },
            uncertain:  { icon: '🔴', text: '不确定' }
        };
        const signal = signalLabels[sigKey] || signalLabels.clear;
        const reliability = reliabilityLabels[relKey] || reliabilityLabels.speculated;

        // 防 XSS：转义所有 AI 输出内容
        const escapeHtml = (s) => String(s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

        // 【修复叠加 bug】单例 id:即使 click 委托重复绑定导致 N 次触发,也始终只剩 1 个 overlay
        document.getElementById('spy-report-modal-overlay')?.remove();

        // 根据信号质量差异化 observation:lost 替换为信号丢失提示,weak 追加断断续续 note
        const observationHtml = sigKey === 'lost'
            ? '█████ [信号丢失 · 无可解析内容] █████'
            : escapeHtml(observation) + (sigKey === 'weak' ? '<div class="spy-signal-note">……信号断断续续</div>' : '');

        // 不确定的报告:顶部警示条提示玩家此报告可能为 char 的误导
        const uncertainWarn = relKey === 'uncertain'
            ? '<div class="spy-report-modal-warn">⚠ 此报告可信度低,内容可能为 char 的误导</div>'
            : '';

        // Phase 6 修订:按 reliability 自动分配按钮,避免无脑刷分
        //   speculated → 「标记为已验证 +3」(推测级才需要 user 二次确认)
        //   uncertain  → 「识破陷阱 +5」(不确定的内容才能"识破")
        //   confirmed  → 无按钮(已是确认级,无需 user 介入)
        // 每条报告最多 1 按钮;砍掉"关键剧情"避免主观刷分
        const canAward = isAwarded === false && ((msgContext && msgContext.contactId && msgContext.timestamp) || report.id);
        let primaryBtn = '';
        if (relKey === 'speculated') {
            primaryBtn = `<button class="spy-report-action-btn" data-action="verify">✅ 标记为已验证 (+3)</button>`;
        } else if (relKey === 'uncertain') {
            primaryBtn = `<button class="spy-report-action-btn" data-action="trap">🎭 识破陷阱 (+5)</button>`;
        }
        let actionsHtml = '';
        if (isAwarded) {
            actionsHtml = '<div class="spy-report-awarded">✓ 已领取情报值奖励</div>';
        } else if (canAward && primaryBtn) {
            actionsHtml = `<div class="spy-report-modal-actions">${primaryBtn}</div>`;
        }

        const overlay = document.createElement('div');
        overlay.id = 'spy-report-modal-overlay';
        overlay.className = 'spy-deploy-overlay';
        overlay.innerHTML = `
            <div class="spy-deploy-modal spy-report-modal" data-signal="${sigKey}" data-reliability="${relKey}">
                <div class="spy-deploy-header">
                    <span>🤖 监视报告</span>
                    <button class="spy-deploy-close" id="spy-report-modal-close">✕</button>
                </div>
                ${uncertainWarn}
                <div class="spy-report-modal-body">
                    <div class="spy-report-modal-observation">${observationHtml}</div>
                    ${environment ? `<div class="spy-report-modal-env">📍 ${escapeHtml(environment)}</div>` : ''}
                    ${suspicion ? `<div class="spy-report-modal-suspicion">⚠️ ${escapeHtml(suspicion)}</div>` : ''}
                    <div class="spy-report-modal-meta">
                        <span>${signal.icon} ${signal.text}</span>
                        <span>${reliability.icon} ${reliability.text}</span>
                    </div>
                    ${actionsHtml}
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
        requestAnimationFrame(() => overlay.classList.add('show'));

        const close = () => {
            overlay.classList.remove('show');
            setTimeout(() => overlay.remove(), 200);
        };
        document.getElementById('spy-report-modal-close').addEventListener('click', close);
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) close();
        });
        // Phase 5/6:标记按钮事件 — 成功显示"✓ 已领取"过渡 800ms,失败立即关闭
        overlay.querySelectorAll('.spy-report-action-btn').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const action = btn.dataset.action;
                btn.disabled = true;
                btn.textContent = '⏳ 处理中...';
                const success = await this._claimReportAward(report, msgContext, action);
                if (success) {
                    btn.textContent = '✓ 已领取';
                    btn.classList.add('spy-report-action-btn-claimed');
                    setTimeout(() => close(), 800);
                } else {
                    // 失败(记录不存在 / 已 awarded):toast 已提示原因,直接关闭
                    close();
                }
            });
        });
        if (typeof vibrate === 'function') vibrate();
    },

    // ========== Phase 5:报告标记奖励发放(防重+持久化 awarded)==========
    async _claimReportAward(report, msgContext, awardType) {
        let reportRecord = null;
        try {
            if (report.id) {
                reportRecord = await AppDB.spyReports.get(report.id);
            } else if (msgContext && msgContext.contactId && msgContext.timestamp) {
                reportRecord = await AppDB.spyReports
                    .where('[contactId+timestamp]')
                    .equals([String(msgContext.contactId), msgContext.timestamp])
                    .first();
            }
        } catch (e) { /* 查询失败 */ }

        if (!reportRecord) {
            this.showToast('无法定位报告记录');
            return false;
        }
        if (reportRecord.awarded) {
            this.showToast('此报告已领取奖励');
            return false;
        }

        reportRecord.awarded = true;
        try { await AppDB.spyReports.put(reportRecord); } catch (e) {}

        // Phase 6 修订:砍 witness,数值降至 3/5(与按钮显示一致)
        const awardMap = {
            verify: { amount: 3, reason: '✅ 推测验证' },
            trap:   { amount: 5, reason: '🎭 识破陷阱' }
        };
        const award = awardMap[awardType];
        if (award) {
            await this.addIntelPoints(award.amount, award.reason, awardType);
        }
        return true;
    },

    // ========== 历史记录 ==========
    async showHistory() {
        const history = await AppDB.spyRobots
            .where('status').anyOf(['recalled', 'destroyed'])
            .sortBy('destroyTime');
        const validHistory = history.filter(r => r.destroyTime).reverse();

        const contacts = await AppDB.contacts.toArray();

        let listHtml = '';
        if (validHistory.length === 0) {
            listHtml = `
                <div class="spy-empty-state">
                    <div class="spy-empty-icon">📜</div>
                    <div class="spy-empty-text">暂无历史记录</div>
                </div>
            `;
        } else {
            listHtml = validHistory.map(robot => {
                const contact = contacts.find(c => String(c.id) === String(robot.contactId));
                const contactName = contact ? (contact.nickname || contact.name || '未知') : '已删除';
                const disguiseInfo = this.getDisguiseInfo(robot.disguiseType);
                const statusInfo = this.getStatusIndicator(robot);
                const deployDuration = this.formatDuration((robot.destroyTime || Date.now()) - robot.deployTime);
                const destroyDate = new Date(robot.destroyTime);
                const dateStr = `${destroyDate.getMonth() + 1}/${destroyDate.getDate()} ${String(destroyDate.getHours()).padStart(2, '0')}:${String(destroyDate.getMinutes()).padStart(2, '0')}`;

                // 冷却倒计时
                let cooldownHtml = '';
                if (robot.cooldownUntil && robot.cooldownUntil > Date.now()) {
                    cooldownHtml = `<div class="spy-history-cooldown">⏳ 冷却中：${this.formatDuration(robot.cooldownUntil - Date.now())}</div>`;
                }

                // Phase 4 修复:destroyReason 真实取值是 'detected'/'recalled',原代码用的 'discovered'/'signal_lost' 是死分支
                let reasonHtml = '';
                if (robot.destroyReason === 'detected') reasonHtml = '<div class="spy-history-reason">原因：被 char 发现</div>';
                else if (robot.destroyReason === 'recalled') reasonHtml = '<div class="spy-history-reason">原因：主动召回</div>';

                // 入口按钮(遗物/反应情报互斥)
                let actionBtn = '';
                if (robot.isSacrifice && robot.sacrificeReactionData) {
                    actionBtn = `<button class="spy-history-action-btn spy-history-reaction-btn" data-cid="${robot.contactId}">🎯 反应情报</button>`;
                } else if (robot.destroyReason === 'detected' && robot.remnant) {
                    actionBtn = `<button class="spy-history-action-btn spy-history-remnant-btn" data-cid="${robot.contactId}">📜 查看遗物</button>`;
                }

                return `
                    <div class="spy-history-item" data-robot-id="${robot.id}">
                        <div class="spy-history-item-header">
                            <span>${disguiseInfo.icon}${robot.isSacrifice ? '<span class="spy-sacrifice-badge">🎯</span>' : ''} → ${contactName}</span>
                            <span class="spy-history-status" style="color:${statusInfo.color}">${statusInfo.icon} ${statusInfo.text}</span>
                        </div>
                        <div class="spy-history-item-detail">
                            <span>部署时长：${deployDuration}</span>
                            <span>结束时间：${dateStr}</span>
                        </div>
                        <div class="spy-history-item-detail">
                            <span>报告数：${robot.totalReports || 0}</span>
                            <span>伪装：${disguiseInfo.name}</span>
                        </div>
                        ${reasonHtml}
                        ${cooldownHtml}
                        ${actionBtn ? `<div class="spy-history-actions">${actionBtn}</div>` : ''}
                    </div>
                `;
            }).join('');
        }

        const overlay = document.createElement('div');
        overlay.className = 'spy-deploy-overlay';
        overlay.innerHTML = `
            <div class="spy-deploy-modal spy-history-modal">
                <div class="spy-deploy-header">
                    <span>历史部署记录</span>
                    <button class="spy-deploy-close" id="spy-history-close">✕</button>
                </div>
                <div class="spy-history-list">${listHtml}</div>
            </div>
        `;
        document.body.appendChild(overlay);
        requestAnimationFrame(() => overlay.classList.add('show'));

        const closePanel = () => {
            overlay.classList.remove('show');
            setTimeout(() => overlay.remove(), 200);
        };
        document.getElementById('spy-history-close').addEventListener('click', closePanel);
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) closePanel();
        });

        // Phase 4:遗物/反应情报入口按钮事件委托(基于 data-cid 查 validHistory)
        overlay.querySelectorAll('.spy-history-remnant-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const cid = btn.dataset.cid;
                const robot = validHistory.find(r => String(r.contactId) === String(cid));
                if (robot && robot.remnant) {
                    const dinfo = this.getDisguiseInfo(robot.disguiseType);
                    this.showRemnantModal(robot.remnant, dinfo);
                }
                if (typeof vibrate === 'function') vibrate();
            });
        });
        overlay.querySelectorAll('.spy-history-reaction-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const cid = btn.dataset.cid;
                const robot = validHistory.find(r => String(r.contactId) === String(cid));
                if (robot && robot.sacrificeReactionData) {
                    const dinfo = this.getDisguiseInfo(robot.disguiseType);
                    this.showSacrificeReactionModal(cid, robot.sacrificeReactionData, dinfo);
                }
                if (typeof vibrate === 'function') vibrate();
            });
        });
    },

    // ========== 报告列表 ==========
    async showReportsList(contactId) {
        const cid = String(contactId);
        const reports = await AppDB.spyReports
            .where('contactId').equals(cid)
            .sortBy('timestamp');
        reports.reverse();

        const contact = await AppDB.contacts.get(cid);
        const contactName = contact ? (contact.nickname || contact.name || '未知') : '未知';

        let listHtml = '';
        if (reports.length === 0) {
            listHtml = `
                <div class="spy-empty-state">
                    <div class="spy-empty-icon">📋</div>
                    <div class="spy-empty-text">暂无报告</div>
                    <div class="spy-empty-hint">机器人正在潜伏中...</div>
                </div>
            `;
        } else {
            const signalIcons = { clear: '🟢', weak: '🟡', lost: '🔴' };
            const reliabilityLabels = { confirmed: '🟢 确认', speculated: '🟡 推测', uncertain: '🔴 不确定' };
            // 修复:补 escapeHtml 防 XSS(AI 输出可能含 <script>);加 data-report-id 用于点击展开详情
            const escapeHtml = (s) => String(s || '')
                .replace(/&/g, '&amp;').replace(/</g, '&lt;')
                .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
            listHtml = reports.map(report => {
                const time = new Date(report.timestamp);
                const timeStr = `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`;
                const signalIcon = signalIcons[report.signalQuality] || '⚪';
                const reliability = reliabilityLabels[report.reliability] || '';
                const observation = report.observation ? escapeHtml(report.observation) : '（无内容）';

                return `
                    <div class="spy-report-item" data-report-id="${report.id}">
                        <div class="spy-report-item-header">
                            <span class="spy-report-time">${timeStr}</span>
                            <span class="spy-report-signal">${signalIcon} 信号</span>
                            ${reliability ? `<span class="spy-report-reliability">${reliability}</span>` : ''}
                        </div>
                        <div class="spy-report-item-body">${observation}</div>
                        ${report.environment ? `<div class="spy-report-env">📍 ${escapeHtml(report.environment)}</div>` : ''}
                        ${report.suspicionAction ? `<div class="spy-report-suspicion">⚠️ ${escapeHtml(report.suspicionAction)}</div>` : ''}
                    </div>
                `;
            }).join('');
        }

        const overlay = document.createElement('div');
        overlay.className = 'spy-deploy-overlay';
        overlay.innerHTML = `
            <div class="spy-deploy-modal spy-reports-modal">
                <div class="spy-deploy-header">
                    <span>${contactName} 的监视报告</span>
                    <button class="spy-deploy-close" id="spy-reports-close">✕</button>
                </div>
                <div class="spy-reports-list">${listHtml}</div>
            </div>
        `;
        document.body.appendChild(overlay);
        requestAnimationFrame(() => overlay.classList.add('show'));

        const closePanel = () => {
            overlay.classList.remove('show');
            setTimeout(() => overlay.remove(), 200);
        };
        document.getElementById('spy-reports-close').addEventListener('click', closePanel);
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) closePanel();
        });
        // Phase 6 修复:列表项点击展开 detail modal(走 report.id 路径,可领取奖励)
        overlay.querySelectorAll('.spy-report-item').forEach(item => {
            item.addEventListener('click', async (e) => {
                e.stopPropagation();
                const rid = parseInt(item.dataset.reportId, 10);
                if (!rid) return;
                try {
                    const fullReport = await AppDB.spyReports.get(rid);
                    if (fullReport) this.showReportModal(fullReport);
                } catch (err) { /* 查询失败静默 */ }
                if (typeof vibrate === 'function') vibrate();
            });
        });
    },

    // ========== 聊天页浮窗 ==========
    renderFloatingWidget(contactId) {
        const cid = String(contactId);
        // 群聊不显示浮窗
        if (cid.startsWith('group_')) return;

        // 无部署则移除
        if (!this.activeDeployments[cid]) {
            this.removeFloatingWidget();
            return;
        }

        const robot = this.activeDeployments[cid];
        const disguiseInfo = this.getDisguiseInfo(robot.disguiseType);
        const statusInfo = this.getStatusIndicator(robot);

        // 获取头像位置来定位浮窗(贴在头像右侧)
        const avatar = document.querySelector('#chat-window .chat-window-avatar');
        if (!avatar) return;
        const avatarRect = avatar.getBoundingClientRect();

        let widget = document.getElementById('spy-floating-widget');
        if (!widget) {
            widget = document.createElement('div');
            widget.id = 'spy-floating-widget';
            widget.className = 'spy-floating-widget';
            document.body.appendChild(widget);
        }

        widget.dataset.contactId = cid;
        this._applyRiskClass(widget, robot.risk);
        widget.innerHTML = `
            <div class="spy-float-icon">${disguiseInfo.icon}</div>
            <div class="spy-float-risk-bar">
                <div class="spy-float-risk-fill" style="width:${robot.risk || 0}%;background:${statusInfo.color}"></div>
            </div>
            <div class="spy-float-signal" style="color:${statusInfo.color}">${statusInfo.icon}</div>
        `;

        // 用 fixed 定位,贴在头像右侧
        widget.style.position = 'fixed';
        widget.style.top = avatarRect.top + 'px';
        widget.style.left = (avatarRect.right + 6) + 'px';
        widget.style.zIndex = '1500';
        widget.style.display = 'flex';

        // 绑定点击事件（只绑一次）
        if (!widget._bindDone) {
            widget.addEventListener('click', (e) => {
                e.stopPropagation();
                const wCid = widget.dataset.contactId;
                if (wCid) this.toggleFloatingPanel(wCid);
                if (typeof vibrate === 'function') vibrate();
            });
            widget._bindDone = true;
        }
    },

    updateFloatingWidget(contactId) {
        const cid = String(contactId);
        const widget = document.getElementById('spy-floating-widget');
        if (!widget || widget.dataset.contactId !== cid) return;

        const robot = this.activeDeployments[cid];
        if (!robot) {
            this.removeFloatingWidget();
            return;
        }

        const statusInfo = this.getStatusIndicator(robot);
        const fill = widget.querySelector('.spy-float-risk-fill');
        if (fill) {
            fill.style.width = (robot.risk || 0) + '%';
            fill.style.background = statusInfo.color;
        }
        const signal = widget.querySelector('.spy-float-signal');
        if (signal) {
            signal.style.color = statusInfo.color;
            signal.textContent = statusInfo.icon;
        }
        // 风险 class 同步(修复隐藏 bug:跨越 70/90 阈值时 CSS 闪烁动画必定触发)
        this._applyRiskClass(widget, robot.risk);
    },

    removeFloatingWidget() {
        const widget = document.getElementById('spy-floating-widget');
        if (widget) widget.remove();

        // 同时关闭展开面板
        const panel = document.getElementById('spy-float-panel');
        if (panel) panel.remove();
    },

    toggleFloatingPanel(contactId) {
        const cid = String(contactId);
        const existingPanel = document.getElementById('spy-float-panel');
        if (existingPanel) {
            existingPanel.remove();
            return;
        }

        const robot = this.activeDeployments[cid];
        if (!robot) return;

        const disguiseInfo = this.getDisguiseInfo(robot.disguiseType);
        const deployDuration = this.formatDuration(Date.now() - robot.deployTime);

        const widget = document.getElementById('spy-floating-widget');
        if (!widget) return;
        const widgetRect = widget.getBoundingClientRect();

        const panel = document.createElement('div');
        panel.id = 'spy-float-panel';
        panel.className = 'spy-float-panel';
        panel.innerHTML = `
            <div class="spy-float-panel-row">伪装：${disguiseInfo.name} ${disguiseInfo.icon}</div>
            <div class="spy-float-panel-row">危险度：${robot.risk || 0}%</div>
            <div class="spy-float-panel-row">已部署：${deployDuration}</div>
            <div class="spy-float-panel-row">报告数：${robot.totalReports || 0}</div>
            <div class="spy-float-panel-actions">
                <button class="spy-float-recall-btn" id="spy-float-recall-btn">↩ 召回</button>
            </div>
        `;

        // 定位在浮窗下方
        panel.style.position = 'fixed';
        panel.style.top = (widgetRect.bottom + 6) + 'px';
        panel.style.left = (widgetRect.left - 100) + 'px';
        panel.style.zIndex = '1501';

        document.body.appendChild(panel);

        // 召回按钮
        document.getElementById('spy-float-recall-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            panel.remove();
            this.confirmRecall(cid);
            if (typeof vibrate === 'function') vibrate();
        });

        // 点击外部关闭
        const closeHandler = (e) => {
            if (!panel.contains(e.target) && e.target !== widget && !widget.contains(e.target)) {
                panel.remove();
                document.removeEventListener('click', closeHandler);
            }
        };
        setTimeout(() => document.addEventListener('click', closeHandler), 10);
    },

    // ========== 风险 class 同步(供 render/update 共用)==========
    // 修复隐藏 bug:risk 跨越 70/90 阈值时 CSS 闪烁动画必定触发
    _applyRiskClass(widget, risk) {
        if (!widget) return;
        widget.classList.remove('risk-danger', 'risk-critical');
        if ((risk || 0) >= 90) widget.classList.add('risk-critical');
        else if ((risk || 0) >= 70) widget.classList.add('risk-danger');
    },

    // ========== 遗物遮挡档位(基于销毁时 risk)==========
    // 4 档:risk 越高遮挡越严重,损坏程度递增
    _getRemnantMaskRatio(risk) {
        const r = risk || 0;
        if (r < 30) return { ratio: 0.20, level: '轻度损坏', cls: 'mask-light'    };
        if (r < 60) return { ratio: 0.35, level: '中度损坏', cls: 'mask-mid'      };
        if (r < 90) return { ratio: 0.55, level: '重度损坏', cls: 'mask-heavy'    };
        return       { ratio: 0.75, level: '严重损坏', cls: 'mask-critical' };
    },

    // 用确定性 LCG 伪随机 + 字符位置种子,保证同一字符串每次遮挡位置一致
    // 防止用户反复打开遗物对比拼出全文(同一遗物每次渲染相同遮挡)
    maskText(text, ratio) {
        if (!text || typeof text !== 'string') return '';
        if (!ratio || ratio <= 0) return text;
        if (ratio >= 1) return '█'.repeat(text.length);
        // 用字符串内容初始化种子(同 text 同 seed)
        let seed = 0;
        for (let i = 0; i < text.length; i++) seed = (seed * 31 + text.charCodeAt(i)) >>> 0;
        let out = '';
        for (let i = 0; i < text.length; i++) {
            const ch = text[i];
            // 保留换行、空白(避免破坏视觉结构)
            if (ch === '\n' || /\s/.test(ch)) { out += ch; continue; }
            // LCG 推进:seed = (seed * a + c + i) mod 2^32
            seed = (seed * 1103515245 + 12345 + i) >>> 0;
            const r = (seed % 1000) / 1000;
            out += r < ratio ? '█' : ch;
        }
        return out;
    },

    // ========== 被发现处理(销毁 + 博弈/反应弹窗)==========
    // finalObservation: 牺牲模式下用于保存最后一份观察记录(供反应情报弹窗展示)
    async handleDiscovery(contactId, detectionScene, finalObservation) {
        const cid = String(contactId);
        const robot = this.activeDeployments[cid];
        if (!robot) return;
        const disguiseInfo = this.getDisguiseInfo(robot.disguiseType);
        // 捕获 personalityType/missionType 用于 persist 路径继承(必须在 delete 之前)
        const _personality = robot.personalityType || 'strict';
        const _mission = robot.missionType || 'emotion';

        robot.status = 'destroyed';
        robot.destroyTime = Date.now();
        robot.destroyReason = 'detected';
        robot.detectionScene = detectionScene || '';
        robot.cooldownUntil = Date.now() + 24 * 60 * 60 * 1000;

        // 【牺牲模式】记录反应情报数据(供 showSacrificeReactionModal 展示)
        if (robot.isSacrifice) {
            robot.sacrificeReactionData = {
                time: robot.destroyTime,
                disguiseType: robot.disguiseType,
                detectionScene: robot.detectionScene,
                finalObservation: finalObservation || ''
            };
        } else {
            // 【遗物生成】非牺牲且 detected 销毁:基于最后一份 spyReport 生成残损遗物
            let lastReport = null;
            try {
                const arr = await AppDB.spyReports.where('contactId').equals(cid).sortBy('timestamp');
                lastReport = arr.length > 0 ? arr[arr.length - 1] : null;
            } catch (e) { /* 查询失败不生成遗物,robot.remnant 保持 null */ }
            if (lastReport) {
                const maskInfo = this._getRemnantMaskRatio(robot.risk);
                robot.remnant = {
                    timestamp: lastReport.timestamp,
                    maskedObservation: this.maskText(lastReport.observation, maskInfo.ratio),
                    maskedEnvironment: this.maskText(lastReport.environment, maskInfo.ratio * 0.7),
                    maskedSuspicion:   this.maskText(lastReport.suspicionAction, maskInfo.ratio * 0.5),
                    level: maskInfo.level,
                    cls: maskInfo.cls,
                    destroyScene: disguiseInfo.destroyScene
                };
            }
        }

        await AppDB.spyRobots.put(robot);

        // 内存 aftermath 缓存(供 buildSpyPromptSection 即时注入)
        this.recentDetections = this.recentDetections || {};
        this.recentDetections[cid] = {
            destroyTime: robot.destroyTime,
            disguiseType: robot.disguiseType,
            detectionScene: robot.detectionScene
        };

        // 升级数据统计
        if (this.upgradeData) {
            this.upgradeData.stats.timesDiscovered = (this.upgradeData.stats.timesDiscovered || 0) + 1;
            const survival = robot.destroyTime - robot.deployTime;
            if (survival > (this.upgradeData.stats.longestSurvival || 0)) {
                this.upgradeData.stats.longestSurvival = survival;
            }
            try { await AppDB.spyUpgrade.put(this.upgradeData); } catch (e) { /* 非关键路径 */ }
        }
        // 【Phase 5】存活时长情报值结算 + 成就检查(timesDiscovered/longestSurvival 都可能跨阈值)
        this._awardSurvivalIntel(robot);
        this.checkAchievements();

        delete this.activeDeployments[cid];
        this.playDestroyAnimation(disguiseInfo);
        this.removeFloatingWidget();
        // Phase 6 · 临终遗言:顶部 toast,与底部 modal 不冲突;recall 路径不触发
        this._showLastWords(finalObservation || '');
        // 牺牲模式直接展示反应情报,跳过 retreat/persist 博弈
        if (robot.isSacrifice) {
            this.showSacrificeReactionModal(cid, robot.sacrificeReactionData, disguiseInfo);
        } else {
            this.showRetreatOrPersistChoice(cid, robot.disguiseType, _personality, _mission, detectionScene, disguiseInfo);
        }
        try { this.renderRobotTab(); } catch (e) { /* 监控 App 未打开时无 container */ }
    },

    // ========== 销毁动画 ==========
    playDestroyAnimation(disguiseInfo) {
        const layer = document.createElement('div');
        layer.className = 'spy-destroy-anim';
        layer.textContent = disguiseInfo.icon;
        document.body.appendChild(layer);
        setTimeout(() => { if (layer.parentNode) layer.remove(); }, 1400);
    },

    // ========== Phase 6:临终遗言 toast(机器人销毁前最后一句观察)==========
    // 仅由 handleDiscovery 调用(被发现路径);召回路径不显示遗言
    _showLastWords(text) {
        if (!text || typeof text !== 'string') return;
        // 按句尾标点切句,取最后非空段(中文/英文标点都覆盖)
        const sentences = text.split(/(?<=[。!?.!?])/g).filter(s => s.trim().length > 0);
        const lastSentence = sentences.length > 0 ? sentences[sentences.length - 1].trim() : text.trim();
        if (!lastSentence) return;
        const escapeHtml = (s) => String(s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

        // 销毁动画 1.4s,延迟 1500ms 让动画播完再出 toast
        setTimeout(() => {
            const toast = document.createElement('div');
            toast.className = 'spy-lastwords-toast';
            toast.innerHTML = `
                <div class="spy-lastwords-icon">📡</div>
                <div class="spy-lastwords-body">
                    <div class="spy-lastwords-title">最终信号</div>
                    <div class="spy-lastwords-text">${escapeHtml(lastSentence)}</div>
                </div>
            `;
            document.body.appendChild(toast);
            requestAnimationFrame(() => toast.classList.add('show'));
            // 显示 3.5s 后淡出,再 300ms 后 remove
            setTimeout(() => {
                toast.classList.remove('show');
                setTimeout(() => { if (toast.parentNode) toast.remove(); }, 300);
            }, 3500);
        }, 1500);
    },

    // ========== 博弈弹窗:撤退 vs 强行再派 ==========
    showRetreatOrPersistChoice(contactId, disguiseType, personalityType, missionType, detectionScene, disguiseInfo) {
        // 避免重复弹窗
        const existing = document.getElementById('spy-discovery-modal');
        if (existing) existing.remove();

        const overlay = document.createElement('div');
        overlay.id = 'spy-discovery-modal';
        overlay.className = 'spy-deploy-overlay';
        const sceneText = detectionScene ? `<div class="spy-discovery-scene">${detectionScene}</div>` : '';
        overlay.innerHTML = `
            <div class="spy-discovery-card">
                <div class="spy-discovery-title">${disguiseInfo.name} ${disguiseInfo.destroyScene}</div>
                ${sceneText}
                <div class="spy-discovery-hint">伪装已暴露,机器人销毁</div>
                <div class="spy-discovery-actions">
                    <button class="spy-discovery-btn spy-discovery-retreat">撤退(进入 24h 冷却)</button>
                    <button class="spy-discovery-btn spy-discovery-persist">强行再派(忽略冷却,起始风险 50)</button>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
        requestAnimationFrame(() => overlay.classList.add('show'));

        const close = () => {
            overlay.classList.remove('show');
            setTimeout(() => { if (overlay.parentNode) overlay.remove(); }, 200);
        };
        overlay.querySelector('.spy-discovery-retreat').addEventListener('click', () => {
            close();
            this._handleRetreatChoice(contactId, disguiseType, personalityType, missionType, 'retreat');
        });
        overlay.querySelector('.spy-discovery-persist').addEventListener('click', () => {
            close();
            this._handleRetreatChoice(contactId, disguiseType, personalityType, missionType, 'persist');
        });
    },

    async _handleRetreatChoice(contactId, disguiseType, personalityType, missionType, choice) {
        const cid = String(contactId);
        if (choice === 'retreat') {
            this.showToast('撤退安全,等待冷却结束后再派出');
            return;
        }
        // persist: 绕过冷却 + 起始 risk=max(50, startRisk+missionBonus),继承 personality/mission;isSacrifice 不继承
        if (this.activeDeployments[cid]) return; // 防御:已有部署
        const _disguiseInfo = this.getDisguiseInfo(disguiseType);
        const _missionInfo = this.getMissionInfo(missionType);
        const robotData = {
            contactId: cid,
            status: 'active',
            disguiseType: disguiseType,
            personalityType: personalityType || 'strict',
            missionType: missionType || 'emotion',
            missionProgress: 0,                 // persist 重置任务进度
            missionStatus: 'in_progress',
            isSacrifice: false,                 // persist 不继承牺牲(再战不是再牺牲)
            sacrificeReactionData: null,
            remnant: null,
            deployTime: Date.now(),
            destroyTime: null,
            destroyReason: null,
            detectionScene: '',
            risk: Math.max(50, (_disguiseInfo.startRisk || 0) + (_missionInfo.startRiskBonus || 0)),
            totalReports: 0,
            cooldownUntil: null
        };
        const id = await AppDB.spyRobots.add(robotData);
        robotData.id = id;
        this.activeDeployments[cid] = robotData;
        if (this.upgradeData) {
            this.upgradeData.stats.totalDeployments = (this.upgradeData.stats.totalDeployments || 0) + 1;
            try { await AppDB.spyUpgrade.put(this.upgradeData); } catch (e) { /* 非关键路径 */ }
        }
        this.showToast('🤖 强行再派,char 已警觉');
        if (typeof ChatManager !== 'undefined'
            && String(ChatManager.currentContactId) === cid
            && document.getElementById('wechat')?.classList.contains('active')) {
            this.renderFloatingWidget(cid);
        }
        try { this.renderRobotTab(); } catch (e) { /* 监控 App 未打开时无 container */ }
    },

    // ========== 牺牲反应情报弹窗(供 handleDiscovery 调用 + showHistory 入口)==========
    showSacrificeReactionModal(contactId, reactionData, disguiseInfo) {
        if (!reactionData) return;
        const escapeHtml = (s) => String(s || '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
        document.getElementById('spy-sacrifice-modal-overlay')?.remove();

        const time = new Date(reactionData.time || Date.now());
        const timeStr = `${time.getMonth() + 1}/${time.getDate()} ${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`;

        const overlay = document.createElement('div');
        overlay.id = 'spy-sacrifice-modal-overlay';
        overlay.className = 'spy-deploy-overlay';
        overlay.innerHTML = `
            <div class="spy-deploy-modal spy-sacrifice-modal">
                <div class="spy-deploy-header">
                    <span>🎯 反应情报 · 牺牲性派遣</span>
                    <button class="spy-deploy-close" id="spy-sacrifice-modal-close">✕</button>
                </div>
                <div class="spy-sacrifice-body">
                    <div class="spy-sacrifice-destroyscene">销毁场景:${escapeHtml(disguiseInfo.destroyScene)}</div>
                    <div class="spy-sacrifice-section-title">【char 被发现反应】</div>
                    <div class="spy-sacrifice-reaction">${escapeHtml(reactionData.detectionScene) || '(无反应记录)'}</div>
                    ${reactionData.finalObservation ? `
                        <div class="spy-sacrifice-section-title">【最后观察】</div>
                        <div class="spy-sacrifice-observation">${escapeHtml(reactionData.finalObservation)}</div>
                    ` : ''}
                    <div class="spy-sacrifice-meta">记录时间:${timeStr}</div>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
        requestAnimationFrame(() => overlay.classList.add('show'));

        const close = () => {
            overlay.classList.remove('show');
            setTimeout(() => { if (overlay.parentNode) overlay.remove(); }, 200);
        };
        document.getElementById('spy-sacrifice-modal-close').addEventListener('click', close);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
        if (typeof vibrate === 'function') vibrate();
    },

    // ========== 机器人遗物弹窗(马赛克残损展示)==========
    showRemnantModal(remnant, disguiseInfo) {
        if (!remnant) return;
        const escapeHtml = (s) => String(s || '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
        document.getElementById('spy-remnant-modal-overlay')?.remove();

        const time = new Date(remnant.timestamp || Date.now());
        const timeStr = `${time.getMonth() + 1}/${time.getDate()} ${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`;

        const overlay = document.createElement('div');
        overlay.id = 'spy-remnant-modal-overlay';
        overlay.className = 'spy-deploy-overlay';
        overlay.innerHTML = `
            <div class="spy-deploy-modal spy-remnant-modal">
                <div class="spy-deploy-header">
                    <span>📜 机器人遗物 · ${escapeHtml(remnant.level)}</span>
                    <button class="spy-deploy-close" id="spy-remnant-modal-close">✕</button>
                </div>
                <div class="spy-remnant-body">
                    <div class="spy-remnant-destroyscene">销毁场景:${escapeHtml(remnant.destroyScene)}</div>
                    <div class="spy-remnant-text ${remnant.cls || ''}">${escapeHtml(remnant.maskedObservation) || '(无可解析观察)'}</div>
                    ${remnant.maskedEnvironment ? `<div class="spy-remnant-env">📍 ${escapeHtml(remnant.maskedEnvironment)}</div>` : ''}
                    ${remnant.maskedSuspicion ? `<div class="spy-remnant-suspicion">⚠️ ${escapeHtml(remnant.maskedSuspicion)}</div>` : ''}
                    <div class="spy-remnant-meta">[信号中断 · 机器人已销毁 · ${timeStr}]</div>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
        requestAnimationFrame(() => overlay.classList.add('show'));

        const close = () => {
            overlay.classList.remove('show');
            setTimeout(() => { if (overlay.parentNode) overlay.remove(); }, 200);
        };
        document.getElementById('spy-remnant-modal-close').addEventListener('click', close);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
        if (typeof vibrate === 'function') vibrate();
    }
};

// 初始化
document.addEventListener('DOMContentLoaded', () => {
    SpyRobotManager.init();
});
