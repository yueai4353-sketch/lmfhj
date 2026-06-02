// qingshi.js
// 情事了了 - 主管理器（QingShiManager）
//
// 模块职责（红线）:
//   1) UI 主入口：app 三页（主页 / 现实痕迹 / 现实痕迹设置）的事件绑定 + 状态刷新
//   2) 不直接调 AI（去 BookBuilder）
//   3) 不直接处理消息（去 BookProcessor）
//   4) 不实现一次性回溯（去 BookRetrospect）
//   5) 不实现翻页阅读器（去 BookReader）
//   6) 不绑定 .back-btn —— 全局已统一绑定（script.js:980-1119），重复绑会双触发
//
// 文件分工（情事了了 共 5 个文件）:
//   qingshi.js              ← 本文件，主管理器
//   qingshi-processor.js    单条消息 → 标注 + 打分（被 retrospect / 实时 hook 共用）
//   qingshi-retrospect.js   一次性回溯（仿 memory-migration.js）
//   qingshi-builder.js      已处理数据 → 章节组装 / 旁白 / HTML 设计 / 注释策展
//   qingshi-reader.js       翻页阅读器、纸张纹理、笔记卡组件、ChatBGM 联动
//
// 现实痕迹轨道（v23+）依赖:
//   QingShiEmailCrypto (qingshi-email-crypto.js)  L2 凭据加密层
//   QingShiEmailClient (qingshi-email-client.js)  L3 发送 SDK
//
// 三页结构:
//   #qingshi                            主页（仅 现实痕迹 模块卡片）
//   #qingshi-reality-trace              现实痕迹主页（写一封信 placeholder + 邮件历史）
//   #qingshi-reality-trace-settings     现实痕迹设置（QQ 邮箱配置）
//
// 数据库依赖（AppDB v22+ 新增表）:
//   qingshiProcessed    每条消息的处理结果（标注/情绪分/章节归属）
//   qingshiBooks        生成的书（封面、标题、状态等）
//   qingshiChapters     书的章节（旁白、对话引用、章节 BGM）
//   qingshiDesign       书的角色设计选择（主题色、字体、装饰）
//   qingshiAnnotations  代码注释（含策展笔记卡）
//   qingshiEmailLog     邮件发送日志（v23,现实痕迹轨道）
//
// 调用链:
//   script.js DOMContentLoaded
//     → BookRetrospect.run()       一次性回溯，await
//     → QingShiManager.init()      绑定事件 + 刷新主页 stats
//   用户点 "情事了了" 图标
//     → script.js app-icon click handler
//     → QingShiManager.show()      激活时刷新主页 stats

const QingShiManager = {
    isInitialized: false,
    currentView: 'home',

    _historyOffset: 0,
    _historyPageSize: 20,

    // 历史项 单击/双击 识别状态(单击进详情,双击弹删除)
    _historyClickInfo: { id: null, time: 0, timer: null },

    async init() {
        if (this.isInitialized) return;
        this.bindEvents();
        this._observePageActive();
        await this.refreshHomeStats();
        // 启动定时寄信调度器(L8)
        if (typeof QingShiEmailScheduler !== 'undefined') {
            QingShiEmailScheduler.start();
        }
        this.isInitialized = true;
        console.log('✅ QingShiManager 初始化完成');
    },

    /**
     * 监听 #qingshi 的 active class 变化
     *   active 加上 → mount + start + 刷新 badge
     *   active 失去(切到子页 / 返回主屏 / 切其他 app) → stop
     */
    _observePageActive() {
        const pageEl = document.getElementById('qingshi');
        if (!pageEl) return;
        const observer = new MutationObserver((mutations) => {
            for (const m of mutations) {
                if (m.type === 'attributes' && m.attributeName === 'class') {
                    const active = m.target.classList.contains('active');
                    if (active) {
                        this._startSnow();
                        // 防御性 refresh: 子页返回路径不调 show(),靠这里同步 badge
                        this.refreshHomeStats().catch(() => {});
                    } else {
                        if (window.QingShiSnowScene) QingShiSnowScene.stop();
                    }
                }
            }
        });
        observer.observe(pageEl, { attributes: true, attributeFilter: ['class'] });
    },

    /**
     * 懒挂载 + 启动雪景渲染 (idempotent)
     * 入口由 HTML 卡片 (.qingshi-entry-card) 承担,本函数只管渲染
     * canvas 不可用时直接 return —— 卡片仍在 DOM 中可点,不影响入口功能
     */
    _startSnow() {
        if (!window.QingShiSnowScene) return;
        const canvas = document.getElementById('qingshi-snow-canvas');
        const hint = document.getElementById('qingshi-snow-hint');
        if (!canvas || !canvas.getContext || !canvas.getContext('2d')) return;
        QingShiSnowScene.mount(canvas, hint);
        QingShiSnowScene.start();
    },

    bindEvents() {
        // 注意：.back-btn 由 script.js:980-1119 全局绑定，本管理器不要重复绑

        // 主页 卡片入口 → 进入诉情主页
        const entryCard = document.getElementById('qingshi-reality-trace-card');
        if (entryCard) {
            entryCard.addEventListener('click', () => {
                vibrate();
                this._openRealityTrace();
            });
        }

        // 齿轮 → 进入设置
        const gearBtn = document.getElementById('qingshi-reality-trace-gear');
        if (gearBtn) {
            gearBtn.addEventListener('click', () => this._openRealityTraceSettings());
        }

        // 设置页 保存/清除按钮
        const saveBtn = document.getElementById('qingshi-qq-save');
        if (saveBtn) {
            saveBtn.addEventListener('click', () => {
                vibrate();
                this._handleSaveQQEmail();
            });
        }

        const clearBtn = document.getElementById('qingshi-qq-clear');
        if (clearBtn) {
            clearBtn.addEventListener('click', () => {
                vibrate();
                this._handleClearQQEmail();
            });
        }

        // 邮件历史"加载更多"按钮（事件委托，因为按钮是动态渲染）
        const historyList = document.getElementById('qingshi-history-list');
        if (historyList) {
            historyList.addEventListener('click', (e) => {
                if (e.target.closest('.qingshi-history-more-btn')) {
                    vibrate();
                    this._loadMoreHistory();
                }
            });
        }

        // 自定义 back 按钮（绕开全局处理器的 slide 动画,改用 _navigateForward 的缩放淡入）
        const traceBackBtn = document.getElementById('qingshi-reality-trace-back');
        if (traceBackBtn) {
            traceBackBtn.addEventListener('click', () => this._navigateBack(traceBackBtn));
        }

        const settingsBackBtn = document.getElementById('qingshi-reality-trace-settings-back');
        if (settingsBackBtn) {
            settingsBackBtn.addEventListener('click', () => this._navigateBack(settingsBackBtn));
        }

        // 写一封信入口卡片
        const writeEntry = document.getElementById('qingshi-write-entry');
        if (writeEntry) {
            writeEntry.addEventListener('click', () => this._openWritePage());
        }

        // 写信页 back btn
        const writeBackBtn = document.getElementById('qingshi-reality-trace-write-back');
        if (writeBackBtn) {
            writeBackBtn.addEventListener('click', () => this._navigateBack(writeBackBtn));
        }

        // 寄出
        const sendBtn = document.getElementById('qingshi-write-send');
        if (sendBtn) {
            sendBtn.addEventListener('click', () => {
                vibrate();
                this._handleSend();
            });
        }

        // ===== 定时寄信 =====

        // "+ 新建定时" 按钮
        const newScheduleBtn = document.getElementById('qingshi-schedule-new');
        if (newScheduleBtn) {
            newScheduleBtn.addEventListener('click', () => {
                vibrate();
                this._openScheduleEditor(null);
            });
        }

        // 定时列表事件委托(切换 / 编辑 / 删除)
        const scheduleList = document.getElementById('qingshi-schedule-list');
        if (scheduleList) {
            scheduleList.addEventListener('click', (e) => {
                const toggle = e.target.closest('.qingshi-schedule-toggle');
                const editBtn = e.target.closest('.qingshi-schedule-edit');
                const delBtn = e.target.closest('.qingshi-schedule-del');
                const item = e.target.closest('.qingshi-schedule-item');
                if (!item) return;
                const id = parseInt(item.dataset.scheduleId);
                if (!Number.isFinite(id)) return;
                if (toggle) {
                    vibrate();
                    this._handleToggleSchedule(id);
                } else if (editBtn) {
                    vibrate();
                    this._openScheduleEditor(id);
                } else if (delBtn) {
                    vibrate();
                    this._handleDeleteSchedule(id);
                }
            });
        }

        // 定时编辑 modal: 类型切换
        const scheduleType = document.getElementById('qingshi-schedule-type');
        if (scheduleType) {
            scheduleType.addEventListener('change', () => {
                this._updateScheduleFieldVisibility(scheduleType.value);
            });
        }

        // 定时编辑 modal: 保存 / 关闭
        const scheduleSaveBtn = document.getElementById('qingshi-schedule-save');
        if (scheduleSaveBtn) {
            scheduleSaveBtn.addEventListener('click', () => {
                vibrate();
                this._handleSaveSchedule();
            });
        }
        const scheduleCloseBtn = document.getElementById('qingshi-schedule-close');
        if (scheduleCloseBtn) {
            scheduleCloseBtn.addEventListener('click', () => {
                vibrate();
                this._closeScheduleEditor();
            });
        }
        const scheduleModal = document.getElementById('qingshi-schedule-modal');
        if (scheduleModal) {
            scheduleModal.addEventListener('click', (e) => {
                if (e.target === scheduleModal) this._closeScheduleEditor();
            });
        }

        // ===== 历史详情 modal =====

        // 历史项 单击/双击 识别(事件委托,排除 加载更多按钮)
        //   单击 → 打开详情(400ms 后触发,允许第二击取消)
        //   400ms 内同 ID 第二击 → 弹删除确认
        if (historyList) {
            historyList.addEventListener('click', (e) => {
                if (e.target.closest('.qingshi-history-more-btn')) return;
                const item = e.target.closest('.qingshi-history-item');
                if (!item) return;
                const id = parseInt(item.dataset.logId);
                if (!Number.isFinite(id)) return;

                const info = this._historyClickInfo;
                const now = Date.now();
                // 双击识别(400ms 内同 ID 第二击)
                if (info.id === id && now - info.time < 400) {
                    if (info.timer) clearTimeout(info.timer);
                    this._historyClickInfo = { id: null, time: 0, timer: null };
                    vibrate();
                    this._openHistoryDeleteConfirm(id);
                    return;
                }
                // 首击,启动 400ms 定时器,超时则触发详情
                this._historyClickInfo = {
                    id, time: now,
                    timer: setTimeout(() => {
                        vibrate();
                        this._openHistoryDetail(id);
                        this._historyClickInfo = { id: null, time: 0, timer: null };
                    }, 400)
                };
            });
        }

        const historyCloseBtn = document.getElementById('qingshi-history-modal-close');
        if (historyCloseBtn) {
            historyCloseBtn.addEventListener('click', () => {
                vibrate();
                this._closeHistoryDetail();
            });
        }
        const historyModal = document.getElementById('qingshi-history-modal');
        if (historyModal) {
            historyModal.addEventListener('click', (e) => {
                if (e.target === historyModal) this._closeHistoryDetail();
            });
        }

        // ===== 删除确认 modal =====
        const histDelClose = document.getElementById('qingshi-history-delete-close');
        if (histDelClose) {
            histDelClose.addEventListener('click', () => {
                vibrate();
                this._closeHistoryDeleteConfirm();
            });
        }
        const histDelCancel = document.getElementById('qingshi-history-delete-cancel');
        if (histDelCancel) {
            histDelCancel.addEventListener('click', () => {
                vibrate();
                this._closeHistoryDeleteConfirm();
            });
        }
        const histDelConfirm = document.getElementById('qingshi-history-delete-confirm');
        if (histDelConfirm) {
            histDelConfirm.addEventListener('click', () => {
                vibrate();
                this._handleConfirmDeleteHistory();
            });
        }
        const histDelModal = document.getElementById('qingshi-history-delete-modal');
        if (histDelModal) {
            histDelModal.addEventListener('click', (e) => {
                if (e.target === histDelModal) this._closeHistoryDeleteConfirm();
            });
        }

        // ===== thread 容器事件委托 (子 log 点击 + 提交按钮) =====
        // 容器静态存在,内部 textarea/按钮由 _renderHistoryThread innerHTML 重渲染
        // 事件委托绑在容器上,子元素重建不影响
        const threadContainer = document.getElementById('qingshi-thread-container');
        if (threadContainer) {
            threadContainer.addEventListener('click', (e) => {
                // child log 卡片 → modal 内 navigate 到子 log
                const childCard = e.target.closest('.qingshi-thread-childlog');
                if (childCard) {
                    const childId = parseInt(childCard.dataset.childLogId);
                    if (Number.isFinite(childId)) {
                        vibrate();
                        this._openHistoryDetail(childId);
                    }
                    return;
                }
                // 提交按钮
                const submitBtn = e.target.closest('.qingshi-reply-submit');
                if (submitBtn && !submitBtn.disabled) {
                    const parentId = parseInt(submitBtn.dataset.parentLogId);
                    if (!Number.isFinite(parentId)) return;
                    const ta = document.getElementById('qingshi-reply-textarea-' + parentId);
                    const text = ta?.value || '';
                    if (!text.trim()) { alert('回信内容不能为空'); return; }
                    vibrate();
                    submitBtn.disabled = true;
                    this._handleSubmitUserReply(parentId, text)
                        .catch(err => console.error('[QingShi] submit user reply failed:', err))
                        .finally(() => { submitBtn.disabled = false; });
                }
            });
        }
    },

    /**
     * App 图标点击进入主页时调用 - 启动雪景 + 刷新 badge
     * (子页返回路径不走这里,由 _observePageActive 兜底)
     */
    async show() {
        this._startSnow();              // 同步 mount + start (幂等)
        await this.refreshHomeStats();  // 异步 updateBadge
    },

    async _openRealityTrace() {
        vibrate();
        await this._refreshHistoryList();
        await this._renderScheduleList();
        const targetPage = document.getElementById('qingshi-reality-trace');
        if (!targetPage) return;
        this._navigateForward(targetPage);
        if (typeof NavigationManager !== 'undefined') {
            NavigationManager.push('qingshi-reality-trace');
        }
    },

    async _openRealityTraceSettings() {
        vibrate();
        await this._refreshSettingsForm();
        const targetPage = document.getElementById('qingshi-reality-trace-settings');
        if (!targetPage) return;
        this._navigateForward(targetPage);
        if (typeof NavigationManager !== 'undefined') {
            NavigationManager.push('qingshi-reality-trace-settings');
        }
    },

    /**
     * 子页面前进导航（仿 script.js:1147+1169 app-icon 模式）:
     *   1) 当前 active 页清 active + 滑动动画 class + app-icon 强制的 inline 样式
     *   2) target 页清残留的滑动动画 class 再加 active
     *
     * 必须做这三步,不然全局 back-btn 处理器(script.js:1012)会因多个
     * .page.active 同时存在 / inline 样式残留 / slide-in class 残留
     * 而拿到错误的 currentPage,导致返回键失灵或跳错位。
     */
    _navigateForward(targetPage) {
        const currentPage = document.querySelector('.page.active');
        if (currentPage && currentPage !== targetPage) {
            currentPage.classList.remove('active', 'slide-in', 'slide-out', 'slide-from-right');
            currentPage.style.opacity = '';
            currentPage.style.visibility = '';
            currentPage.style.transform = '';
            currentPage.style.pointerEvents = '';
            currentPage.style.zIndex = '';
        }
        targetPage.classList.remove('slide-in', 'slide-out', 'slide-from-right');
        targetPage.classList.add('active');
    },

    /**
     * 自定义返回（绕开全局 back-btn 处理器的 slide 动画）。
     * 仅用于已加入 script.js skip 列表的两个特殊 ID 按钮。
     * 视觉:用 _navigateForward 的"清当前页 + 激活 target"逻辑,
     *      只剩 .page CSS 自带的 0.35s 缩放/0.25s 淡入,无横向 slide。
     */
    _navigateBack(btn) {
        vibrate();
        let targetId;
        if (typeof NavigationManager !== 'undefined') {
            targetId = NavigationManager.pop();
        }
        if (!targetId && btn) targetId = btn.dataset.back;
        if (!targetId) targetId = 'home';

        const targetPage = document.getElementById(targetId);
        if (!targetPage) return;

        this._navigateForward(targetPage);
    },

    /**
     * 主页 入口卡片 stats 文字刷新
     */
    async refreshHomeStats() {
        await AppDBReady;
        const has = await QingShiEmailCrypto.hasQQEmail();
        let logCount = 0;
        try { logCount = await AppDB.qingshiEmailLog.where('status').equals('sent').count(); } catch {}

        let text;
        if (!has) text = '未配置';
        else if (logCount === 0) text = '已配置 · 暂无信件';
        else text = '已配置 · ' + logCount + ' 封信';

        const statsEl = document.getElementById('qingshi-reality-trace-stats');
        if (statsEl) statsEl.textContent = text;
    },

    /**
     * 邮件历史首屏刷新（最新 N 条 + 加载更多按钮）
     */
    async _refreshHistoryList() {
        await AppDBReady;
        const listEl = document.getElementById('qingshi-history-list');
        if (!listEl) return;

        this._historyOffset = 0;
        // 仅显示 status='sent' 的 log (pending_send/failed 不展示, 保持惊喜)
        const total = await AppDB.qingshiEmailLog.where('status').equals('sent').count();
        if (total === 0) {
            listEl.innerHTML = '<div class="qingshi-history-empty">暂无邮件</div>';
            return;
        }

        const logs = await AppDB.qingshiEmailLog
            .orderBy('sentAt').reverse()
            .filter(log => log.status === 'sent')
            .limit(this._historyPageSize).toArray();
        this._historyOffset = logs.length;

        listEl.innerHTML = this._renderHistoryItems(logs)
            + (this._historyOffset < total ? this._renderLoadMore() : '');
    },

    /**
     * 加载更多历史（追加下 N 条）
     */
    async _loadMoreHistory() {
        await AppDBReady;
        const listEl = document.getElementById('qingshi-history-list');
        if (!listEl) return;

        const total = await AppDB.qingshiEmailLog.where('status').equals('sent').count();
        const logs = await AppDB.qingshiEmailLog
            .orderBy('sentAt').reverse()
            .filter(log => log.status === 'sent')
            .offset(this._historyOffset).limit(this._historyPageSize).toArray();
        this._historyOffset += logs.length;

        const moreBtn = listEl.querySelector('.qingshi-history-more-btn');
        const itemsHtml = this._renderHistoryItems(logs);
        if (moreBtn) {
            moreBtn.insertAdjacentHTML('beforebegin', itemsHtml);
            if (this._historyOffset >= total) moreBtn.remove();
        }
    },

    _renderHistoryItems(logs) {
        return logs.map(log => {
            const time = new Date(log.sentAt).toLocaleString('zh-CN', {
                month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
            });
            const sent = log.status === 'sent';
            const statusCls = sent ? 'qingshi-history-status-sent' : 'qingshi-history-status-failed';
            const statusText = sent ? '✓ 已送达' : '✗ ' + (log.errorCode || '失败');
            const subject = this._esc(log.subject || '(无主题)');
            const recipient = this._esc(log.recipient || '');
            return `
                <div class="qingshi-history-item" data-log-id="${log.id}">
                    <div class="qingshi-history-row1">
                        <span>${subject}</span>
                        <span class="${statusCls}">${statusText}</span>
                    </div>
                    <div class="qingshi-history-row2">
                        <span>→ ${recipient}</span>
                        <span>${time}</span>
                    </div>
                </div>
            `;
        }).join('');
    },

    _renderLoadMore() {
        return '<button class="qingshi-history-more-btn">加载更多</button>';
    },

    /**
     * 设置页 表单刷新
     */
    async _refreshSettingsForm() {
        await AppDBReady;

        // 防御: crypto 链路任何抛错降级为 "未配置",不让设置页打不开
        let has = false;
        let cred = null;
        try {
            has = await QingShiEmailCrypto.hasQQEmail();
            if (has) cred = await QingShiEmailCrypto.getQQEmail();
        } catch (e) {
            console.warn('[QingShi] _refreshSettingsForm crypto check failed:', e);
            has = false;
            cred = null;
        }
        // has=true 但 cred=null = 数据损坏(常见于备份导入 CryptoKey 丢失)
        // 降级为未配置, UI 显示 "○ 未配置", 用户可重新填写覆盖损坏数据
        if (has && !cred) {
            console.warn('[QingShi] QQ email cred decrypt failed, treating as not configured');
            has = false;
        }

        const statusEl = document.getElementById('qingshi-qq-status');
        const emailInput = document.getElementById('qingshi-qq-email');
        const passInput = document.getElementById('qingshi-qq-pass');

        if (statusEl) {
            statusEl.textContent = has ? '✓ 已配置 · ' + cred.user : '○ 未配置';
            statusEl.classList.toggle('configured', has);
        }
        if (emailInput) emailInput.value = has ? cred.user : '';
        if (passInput) {
            passInput.value = '';
            passInput.placeholder = has ? '已配置（输入新值覆盖,留空保留）' : '不是 QQ 登录密码';
        }
    },

    async _handleSaveQQEmail() {
        const emailInput = document.getElementById('qingshi-qq-email');
        const passInput = document.getElementById('qingshi-qq-pass');
        if (!emailInput || !passInput) return;

        const email = emailInput.value.trim();
        const pass = passInput.value.trim();
        if (!email) { alert('请填写 QQ 邮箱地址'); return; }

        if (!pass) {
            // 留空 = 保留原授权码（仅修改邮箱地址不动密码）
            const has = await QingShiEmailCrypto.hasQQEmail();
            if (!has) { alert('首次配置请填写授权码'); return; }
            const cred = await QingShiEmailCrypto.getQQEmail();
            // 防御: 数据损坏(备份导入)时 cred 可能为 null
            if (!cred) { alert('原授权码已损坏(可能来自备份导入),请重新填写授权码'); return; }
            await QingShiEmailCrypto.setQQEmail(email, cred.pass);
        } else {
            await QingShiEmailCrypto.setQQEmail(email, pass);
        }

        alert('已保存');
        await this._refreshSettingsForm();
        await this.refreshHomeStats();  // 同步主页卡片描述
    },

    async _handleClearQQEmail() {
        if (!confirm('确定清除 QQ 邮箱配置？')) return;
        await QingShiEmailCrypto.clearQQEmail();
        await this._refreshSettingsForm();
        await this.refreshHomeStats();
    },

    /**
     * HTML 转义（仅用于历史列表渲染,数据来源是用户自己的 qingshiEmailLog 不是 AI）
     */
    _esc(s) {
        return String(s).replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[c]));
    },

    // ===== L6: 手动写信 =====

    /**
     * 双 lookup 拿 contact (仿 wechat.js:4396-4397)
     */
    async _getContactDual(contactId) {
        const cidNum = parseInt(contactId);
        let c = (!isNaN(cidNum)) ? await AppDB.contacts.get(cidNum) : null;
        if (!c) c = await AppDB.contacts.get(String(contactId));
        return c;
    },

    async _openWritePage() {
        vibrate();

        // 前置: QQ 邮箱必须已配置
        const has = await QingShiEmailCrypto.hasQQEmail();
        if (!has) {
            if (confirm('请先配置 QQ 邮箱。是否进入设置页?')) {
                await this._openRealityTraceSettings();
            }
            return;
        }

        // 填 char 下拉 + 默认收件人
        await this._populateCharSelector();
        await this._loadLastUsedRecipient();

        // 显示 Phase 1
        this._showFormPhase();

        // 导航
        const targetPage = document.getElementById('qingshi-reality-trace-write');
        if (!targetPage) return;
        this._navigateForward(targetPage);
        if (typeof NavigationManager !== 'undefined') {
            NavigationManager.push('qingshi-reality-trace-write');
        }
    },

    async _populateCharSelector(selectId = 'qingshi-write-char') {
        await AppDBReady;
        const select = document.getElementById(selectId);
        if (!select) return;
        const contacts = await AppDB.contacts.toArray();
        const options = ['<option value="">请选择 char</option>'];
        contacts.forEach(c => {
            const name = this._esc(c.name || c.persona?.name || c.id);
            options.push(`<option value="${this._esc(c.id)}">${name}</option>`);
        });
        select.innerHTML = options.join('');
    },

    async _loadLastUsedRecipient() {
        const rec = await AppDB.appSettings.get('qingshi_email_last_recipient');
        const input = document.getElementById('qingshi-write-recipient');
        if (input && rec?.value) input.value = rec.value;
    },

    _showFormPhase() {
        const f = document.getElementById('qingshi-write-form');
        const l = document.getElementById('qingshi-write-loading');
        if (f) f.style.display = '';
        if (l) l.style.display = 'none';
    },

    _showLoadingPhase(charName) {
        const f = document.getElementById('qingshi-write-form');
        const l = document.getElementById('qingshi-write-loading');
        const t = document.getElementById('qingshi-write-loading-text');
        if (f) f.style.display = 'none';
        if (l) l.style.display = '';
        if (t) t.textContent = `${charName} 正在写信...`;
    },

    /**
     * 寄出 - 表单校验 → 调 AI 生成 → 直接发送 (无预览,封装即送出,像真实信件)
     */
    async _handleSend() {
        const charSelect = document.getElementById('qingshi-write-char');
        const recipientInput = document.getElementById('qingshi-write-recipient');
        const styleInput = document.getElementById('qingshi-write-style');
        if (!charSelect || !recipientInput || !styleInput) return;

        const contactId = charSelect.value;
        const recipient = recipientInput.value.trim();
        const customStyle = styleInput.value.trim();

        if (!contactId) { alert('请选择 char'); return; }
        if (!recipient) { alert('请填写收件人邮箱'); return; }
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(recipient)) {
            alert('收件人邮箱格式不正确'); return;
        }

        // 取 char 名 (双 lookup)
        const contact = await this._getContactDual(contactId);
        const charName = contact?.name || contact?.persona?.name || 'char';

        this._showLoadingPhase(charName);

        // 禁用按钮防并发
        const sendBtn = document.getElementById('qingshi-write-send');
        if (sendBtn) sendBtn.disabled = true;

        try {
            // 1. 调 AI 生成
            const { from_name, subject, body } = await QingShiEmailManual.generateLetter(contactId, customStyle);

            // 2. 直接发送 (无预览,无编辑机会)
            const r = await QingShiEmailClient.sendMailAndLog({
                to: recipient,
                subject: subject || '(未命名)',
                body,
                fromName: from_name || charName,
                contactId,
                charName,
                mode: 'manual'
            });

            if (r.ok) {
                // 存上次用过的收件人
                await AppDB.appSettings.put({ key: 'qingshi_email_last_recipient', value: recipient });

                alert('已寄出 ✓');
                // 重置 (recipient 和 customStyle 自然保留在 input 里)
                this._showFormPhase();
                await this.refreshHomeStats();
                await this._refreshHistoryList();
            } else {
                const errMap = {
                    'AUTH_FAILED': '授权码失效',
                    'RECIPIENT_REJECTED': '收件人地址有误',
                    'TIMEOUT': '网络超时',
                    'NO_CONFIG': 'QQ 邮箱未配置'
                };
                alert(errMap[r.code] || `发送失败: ${r.code}`);
                this._showFormPhase();
            }
        } catch (e) {
            const errMap = {
                'CONTACT_NOT_FOUND': '联系人未找到',
                'PERSONA_NOT_FOUND': 'char 没有人设,无法写信',
                'CONTEXT_BUILD_FAILED': '加载 char 上下文失败'
            };
            alert(errMap[e.message] || `异常: ${e.message || e}`);
            this._showFormPhase();
        } finally {
            if (sendBtn) sendBtn.disabled = false;
        }
    },

    // ===== L8: 定时寄信 UI =====

    async _renderScheduleList() {
        await AppDBReady;
        const listEl = document.getElementById('qingshi-schedule-list');
        if (!listEl) return;

        const all = await AppDB.qingshiEmailSchedules.toArray();
        if (all.length === 0) {
            listEl.innerHTML = '<div class="qingshi-history-empty">暂无定时</div>';
            return;
        }

        listEl.innerHTML = all.map(s => {
            const meta = this._formatScheduleMeta(s);
            const charName = this._esc(s.charName || 'char');
            const recipient = this._esc(s.recipient || '');
            const checked = s.enabled ? 'qingshi-toggle-on' : '';
            return `
                <div class="qingshi-schedule-item" data-schedule-id="${s.id}">
                    <div class="qingshi-schedule-main">
                        <div class="qingshi-schedule-row1">
                            <span class="qingshi-schedule-name">${charName}</span>
                            <span class="qingshi-toggle qingshi-schedule-toggle ${checked}"></span>
                        </div>
                        <div class="qingshi-schedule-meta">${this._esc(meta)}</div>
                        <div class="qingshi-schedule-meta">→ ${recipient}</div>
                    </div>
                    <div class="qingshi-schedule-actions">
                        <button class="qingshi-schedule-edit">编辑</button>
                        <button class="qingshi-schedule-del">删除</button>
                    </div>
                </div>
            `;
        }).join('');
    },

    _formatScheduleMeta(s) {
        if (s.type === 'interval') {
            return `每 ${s.intervalHours || 0} 小时寄一封`;
        }
        if (s.type === 'daily') {
            return `每天 ${s.dailyTime || '--:--'} 寄一封`;
        }
        if (s.type === 'random') {
            return `每 ${s.randomDays || 0} 天内随机寄一封`;
        }
        return '(未知类型)';
    },

    async _openScheduleEditor(scheduleId) {
        const modal = document.getElementById('qingshi-schedule-modal');
        if (!modal) return;

        // 填 char 下拉(复用同一函数)
        await this._populateCharSelector('qingshi-schedule-char');

        const charSel = document.getElementById('qingshi-schedule-char');
        const recipientInput = document.getElementById('qingshi-schedule-recipient');
        const typeSel = document.getElementById('qingshi-schedule-type');
        const intervalInput = document.getElementById('qingshi-schedule-interval');
        const dailyInput = document.getElementById('qingshi-schedule-daily');
        const randomInput = document.getElementById('qingshi-schedule-random');
        const enabledToggle = document.getElementById('qingshi-schedule-enabled');
        const titleEl = document.getElementById('qingshi-schedule-modal-title');

        if (Number.isFinite(scheduleId)) {
            // 编辑模式
            const s = await AppDB.qingshiEmailSchedules.get(scheduleId);
            if (!s) { alert('定时不存在'); return; }
            modal.dataset.editingId = String(scheduleId);
            if (titleEl) titleEl.textContent = '编辑定时';
            if (charSel) charSel.value = String(s.contactId || '');
            if (recipientInput) recipientInput.value = s.recipient || '';
            if (typeSel) typeSel.value = s.type || 'interval';
            if (intervalInput) intervalInput.value = s.intervalHours || '';
            if (dailyInput) dailyInput.value = s.dailyTime || '';
            if (randomInput) randomInput.value = s.randomDays || '';
            if (enabledToggle) enabledToggle.classList.toggle('qingshi-toggle-on', !!s.enabled);
        } else {
            // 新建模式 — 默认收件人取上次手动模式用过的
            modal.dataset.editingId = '';
            if (titleEl) titleEl.textContent = '新建定时';
            if (charSel) charSel.value = '';
            const rec = await AppDB.appSettings.get('qingshi_email_last_recipient');
            if (recipientInput) recipientInput.value = rec?.value || '';
            if (typeSel) typeSel.value = 'interval';
            if (intervalInput) intervalInput.value = '24';
            if (dailyInput) dailyInput.value = '20:00';
            if (randomInput) randomInput.value = '3';
            if (enabledToggle) enabledToggle.classList.add('qingshi-toggle-on');
        }

        // 类型切换字段可见性
        this._updateScheduleFieldVisibility(typeSel ? typeSel.value : 'interval');

        // enabled 切换(modal 内的 toggle)
        if (enabledToggle && !enabledToggle.dataset.bound) {
            enabledToggle.dataset.bound = '1';
            enabledToggle.addEventListener('click', () => {
                vibrate();
                enabledToggle.classList.toggle('qingshi-toggle-on');
            });
        }

        modal.classList.add('qingshi-modal-active');
    },

    _closeScheduleEditor() {
        const modal = document.getElementById('qingshi-schedule-modal');
        if (modal) modal.classList.remove('qingshi-modal-active');
    },

    _updateScheduleFieldVisibility(type) {
        const intervalRow = document.getElementById('qingshi-schedule-interval-row');
        const dailyRow = document.getElementById('qingshi-schedule-daily-row');
        const randomRow = document.getElementById('qingshi-schedule-random-row');
        if (intervalRow) intervalRow.style.display = (type === 'interval') ? '' : 'none';
        if (dailyRow) dailyRow.style.display = (type === 'daily') ? '' : 'none';
        if (randomRow) randomRow.style.display = (type === 'random') ? '' : 'none';
    },

    async _handleSaveSchedule() {
        const modal = document.getElementById('qingshi-schedule-modal');
        if (!modal) return;

        const editingIdRaw = modal.dataset.editingId || '';
        const editingId = editingIdRaw ? parseInt(editingIdRaw) : null;
        const isEdit = Number.isFinite(editingId);

        const charSel = document.getElementById('qingshi-schedule-char');
        const recipientInput = document.getElementById('qingshi-schedule-recipient');
        const typeSel = document.getElementById('qingshi-schedule-type');
        const intervalInput = document.getElementById('qingshi-schedule-interval');
        const dailyInput = document.getElementById('qingshi-schedule-daily');
        const randomInput = document.getElementById('qingshi-schedule-random');
        const enabledToggle = document.getElementById('qingshi-schedule-enabled');

        const contactId = charSel ? charSel.value : '';
        const recipient = recipientInput ? recipientInput.value.trim() : '';
        const type = typeSel ? typeSel.value : 'interval';

        if (!contactId) { alert('请选择 char'); return; }
        if (!recipient) { alert('请填写收件人邮箱'); return; }
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(recipient)) {
            alert('收件人邮箱格式不正确'); return;
        }

        let intervalHours, dailyTime, randomDays;
        if (type === 'interval') {
            intervalHours = parseInt(intervalInput?.value || '0');
            if (!Number.isFinite(intervalHours) || intervalHours <= 0) {
                alert('间隔小时数必须是正整数'); return;
            }
        } else if (type === 'daily') {
            dailyTime = (dailyInput?.value || '').trim();
            if (!/^\d{1,2}:\d{2}$/.test(dailyTime)) {
                alert('时间格式错误,请填 HH:MM'); return;
            }
        } else if (type === 'random') {
            randomDays = parseInt(randomInput?.value || '0');
            if (!Number.isFinite(randomDays) || randomDays <= 0) {
                alert('随机周期天数必须是正整数'); return;
            }
        }

        // 取 char 名
        const contact = await this._getContactDual(contactId);
        const charName = contact?.name || contact?.persona?.name || 'char';

        const enabled = enabledToggle ? enabledToggle.classList.contains('qingshi-toggle-on') : true;
        const now = Date.now();

        try {
            if (isEdit) {
                const old = await AppDB.qingshiEmailSchedules.get(editingId);
                if (!old) { alert('定时不存在,刷新重试'); return; }

                const patch = {
                    contactId, charName, recipient, enabled, type,
                    intervalHours: intervalHours ?? null,
                    dailyTime: dailyTime ?? null,
                    randomDays: randomDays ?? null,
                    updatedAt: now
                };

                // random nextTriggerAt 保护:
                // 仅当 type 变成 random、或 randomDays 变化、或 nextTriggerAt 缺失 时才重算
                if (type === 'random') {
                    const typeChanged = old.type !== 'random';
                    const cycleChanged = old.randomDays !== randomDays;
                    if (typeChanged || cycleChanged || !old.nextTriggerAt) {
                        patch.nextTriggerAt = QingShiEmailScheduler.computeNextRandom(randomDays, now);
                    }
                    // 否则保留 old.nextTriggerAt(不写入 patch 即保留原值)
                } else {
                    // 切换到非 random 类型,清掉 nextTriggerAt
                    patch.nextTriggerAt = null;
                }

                await AppDB.qingshiEmailSchedules.update(editingId, patch);
            } else {
                const record = {
                    contactId, charName, recipient, enabled, type,
                    intervalHours: intervalHours ?? null,
                    dailyTime: dailyTime ?? null,
                    randomDays: randomDays ?? null,
                    lastTriggerAt: null,
                    nextTriggerAt: (type === 'random')
                        ? QingShiEmailScheduler.computeNextRandom(randomDays, now)
                        : null,
                    createdAt: now,
                    updatedAt: now
                };
                await AppDB.qingshiEmailSchedules.add(record);
            }

            this._closeScheduleEditor();
            await this._renderScheduleList();
        } catch (e) {
            console.error('[QingShi] save schedule failed:', e);
            alert('保存失败: ' + (e?.message || e));
        }
    },

    async _handleToggleSchedule(id) {
        if (!Number.isFinite(id)) return;
        try {
            const s = await AppDB.qingshiEmailSchedules.get(id);
            if (!s) return;
            await AppDB.qingshiEmailSchedules.update(id, {
                enabled: !s.enabled,
                updatedAt: Date.now()
            });
            await this._renderScheduleList();
        } catch (e) {
            console.error('[QingShi] toggle schedule failed:', e);
        }
    },

    async _handleDeleteSchedule(id) {
        if (!Number.isFinite(id)) return;
        if (!confirm('确定删除这个定时寄信?')) return;
        try {
            await AppDB.qingshiEmailSchedules.delete(id);
            await this._renderScheduleList();
        } catch (e) {
            console.error('[QingShi] delete schedule failed:', e);
            alert('删除失败');
        }
    },

    // ===== 历史详情 modal =====

    async _openHistoryDetail(logId) {
        if (!Number.isFinite(logId)) return;
        await AppDBReady;
        const log = await AppDB.qingshiEmailLog.get(logId);
        if (!log) { alert('记录不存在'); return; }

        const modal = document.getElementById('qingshi-history-modal');
        if (!modal) return;

        const modeMap = { manual: '手动', auto: 'char主动', scheduled: '定时' };
        const modeLabel = modeMap[log.mode] || (log.mode || '');
        const time = new Date(log.sentAt).toLocaleString('zh-CN');
        const sent = log.status === 'sent';
        const statusText = sent ? '✓ 已送达' : '✗ ' + (log.errorCode || '失败');
        const statusCls = sent ? 'qingshi-history-status-sent' : 'qingshi-history-status-failed';

        const setText = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.textContent = val;
        };
        setText('qingshi-history-modal-subject', log.subject || '(无主题)');
        setText('qingshi-history-modal-from', `${log.fromName || ''} <${log.charName || 'char'}>`);
        setText('qingshi-history-modal-to', log.recipient || '');
        setText('qingshi-history-modal-time', time);
        setText('qingshi-history-modal-body', log.body || '');

        const modeEl = document.getElementById('qingshi-history-modal-mode');
        if (modeEl) {
            modeEl.textContent = modeLabel;
            modeEl.className = 'qingshi-history-modal-mode-tag qingshi-history-modal-mode-' + (log.mode || 'manual');
        }
        const statusEl = document.getElementById('qingshi-history-modal-status');
        if (statusEl) {
            statusEl.textContent = statusText;
            statusEl.className = 'qingshi-history-modal-status ' + statusCls;
        }

        // 渲染 thread (user 回信链 + 输入框)
        modal.dataset.logId = String(logId);
        await this._renderHistoryThread(logId);

        modal.classList.add('qingshi-modal-active');
    },

    _closeHistoryDetail() {
        const modal = document.getElementById('qingshi-history-modal');
        if (modal) modal.classList.remove('qingshi-modal-active');
    },

    // ===== 邮件 thread (user 在 app 内回信链) =====

    /**
     * 渲染 thread: user 回信块 + char 反应块 + 末尾输入框(条件显示)
     * 状态机:
     *   reply.decided=false                            → "···" 等待
     *   reply.decided=true, wantReply=false            → 柔和拒绝 + rejectReason
     *   reply.decided=true, wantReply=true, child sent → child log 卡片
     *   reply.decided=true, wantReply=true, 其他状态   → 不显示(silent 保持惊喜)
     */
    async _renderHistoryThread(parentLogId) {
        const container = document.getElementById('qingshi-thread-container');
        if (!container) return;

        const log = await AppDB.qingshiEmailLog.get(parentLogId);
        if (!log) {
            container.innerHTML = '';
            return;
        }

        const charName = log.charName || 'char';
        const replies = Array.isArray(log.userReplies) ? log.userReplies : [];

        // 收集所有 child logs(用于状态判断)
        const childLogIds = replies.filter(r => r.childLogId).map(r => r.childLogId);
        const childLogs = {};
        if (childLogIds.length > 0) {
            const arr = await AppDB.qingshiEmailLog.where('id').anyOf(childLogIds).toArray();
            arr.forEach(cl => { childLogs[cl.id] = cl; });
        }

        let html = '';

        replies.forEach((r) => {
            const at = new Date(r.at).toLocaleString('zh-CN', {
                month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
            });
            // user 回信块
            html += `
                <div class="qingshi-thread-user">
                    <div class="qingshi-thread-label">你 · ${this._esc(at)}</div>
                    <div class="qingshi-thread-text">${this._esc(r.text)}</div>
                </div>
            `;

            // char 反应
            if (!r.decided) {
                html += `<div class="qingshi-thread-pending">···</div>`;
            } else if (r.wantReply === false) {
                const reason = r.rejectReason
                    ? `<div class="qingshi-thread-reject-reason">${this._esc(r.rejectReason)}</div>`
                    : '';
                html += `
                    <div class="qingshi-thread-rejection">
                        <div class="qingshi-thread-rejection-line">···</div>
                        <div class="qingshi-thread-rejection-text">${this._esc(charName)} 这一刻没有回应</div>
                        ${reason}
                    </div>
                `;
            } else if (r.wantReply === true && r.childLogId) {
                const childLog = childLogs[r.childLogId];
                if (childLog && childLog.status === 'sent') {
                    const subj = this._esc(childLog.subject || '(无主题)');
                    const bodyTxt = childLog.body || '';
                    const preview = bodyTxt.slice(0, 80) + (bodyTxt.length > 80 ? '...' : '');
                    html += `
                        <div class="qingshi-thread-childlog" data-child-log-id="${childLog.id}">
                            <div class="qingshi-thread-childlog-label">${this._esc(charName)} 回了你</div>
                            <div class="qingshi-thread-childlog-subject">${subj}</div>
                            <div class="qingshi-thread-childlog-preview">${this._esc(preview)}</div>
                            <div class="qingshi-thread-childlog-arrow">展开 →</div>
                        </div>
                    `;
                }
                // pending_send / failed: 不显示(silent)
            }
        });

        // 末尾输入框规则:
        //   decided=false (decision 中) → 隐藏
        //   decided=true, wantReply=true → 隐藏(等真发, 用户应转 child 续聊)
        //   decided=true, wantReply=false → 显示(允许追问)
        //   无 reply → 显示(首次)
        const lastReply = replies[replies.length - 1];
        let showInput = true;
        if (lastReply) {
            if (!lastReply.decided) showInput = false;
            else if (lastReply.wantReply === true) showInput = false;
        }

        if (showInput) {
            const placeholder = replies.length > 0 ? '再发一封…' : '回信…';
            html += `
                <div class="qingshi-reply-input-wrap">
                    <textarea class="qingshi-input qingshi-reply-textarea"
                        id="qingshi-reply-textarea-${parentLogId}"
                        rows="3"
                        maxlength="1000"
                        placeholder="${placeholder}"></textarea>
                    <button class="qingshi-btn-save qingshi-reply-submit"
                        data-parent-log-id="${parentLogId}">让 ${this._esc(charName)} 看见</button>
                </div>
            `;
        }

        container.innerHTML = html;
    },

    /**
     * user 提交回信:
     *   1. 写新 reply (decided=false) 入 log.userReplies
     *   2. 立即刷 thread (输入框消失/···等待)
     *   3. 异步调 generateReplyDecision
     *   4. 回写 reply.decided + (如 want_reply 则建 pending_send log + 关联 childLogId)
     *   5. 触发 scheduler 立即处理 (delay=0 时秒发)
     *   6. 刷 thread
     */
    async _handleSubmitUserReply(parentLogId, text) {
        if (!Number.isFinite(parentLogId)) return;
        if (!text || !text.trim()) return;

        await AppDBReady;
        const parent = await AppDB.qingshiEmailLog.get(parentLogId);
        if (!parent) { alert('原信不存在'); return; }

        // 1. 写入新 reply
        const newReply = {
            text: text.trim(),
            at: Date.now(),
            decided: false,
            wantReply: false,
            decidedAt: null,
            rejectReason: '',
            childLogId: null
        };
        const replies = Array.isArray(parent.userReplies) ? parent.userReplies.slice() : [];
        replies.push(newReply);
        await AppDB.qingshiEmailLog.update(parentLogId, { userReplies: replies });

        // 2. 立即刷 thread (用户看到 ··· 等待)
        await this._renderHistoryThread(parentLogId);

        // 3. 异步 generateReplyDecision (失败 → 视为不回 silent)
        let decision;
        try {
            decision = await QingShiEmailManual.generateReplyDecision(
                parent.contactId, parent, replies
            );
        } catch (e) {
            console.warn('[QingShi] reply decision failed:', e);
            decision = { want_reply: false, from_name: '', subject: '', body: '', delay_hours: 0, reject_reason: '' };
        }

        // 4. 重读 parent + 回写最后一条 reply 的 decision
        const parent2 = await AppDB.qingshiEmailLog.get(parentLogId);
        if (!parent2) return;
        const replies2 = Array.isArray(parent2.userReplies) ? parent2.userReplies.slice() : [];
        if (replies2.length === 0) return;

        const lastIdx = replies2.length - 1;
        replies2[lastIdx].decided = true;
        replies2[lastIdx].decidedAt = Date.now();
        replies2[lastIdx].wantReply = !!decision.want_reply;
        replies2[lastIdx].rejectReason = decision.reject_reason || '';

        // 5. want_reply=true → 写 pending_send log
        if (decision.want_reply) {
            const delayHours = decision.delay_hours || 0;
            const scheduledSendAt = Date.now() + delayHours * 3600_000;

            const cidNum = parseInt(parent2.contactId);
            let contact = (!isNaN(cidNum)) ? await AppDB.contacts.get(cidNum) : null;
            if (!contact) contact = await AppDB.contacts.get(String(parent2.contactId));
            const charName = contact?.name || contact?.persona?.name || parent2.charName || 'char';

            const childLogId = await AppDB.qingshiEmailLog.add({
                contactId: parent2.contactId,
                charName,
                mode: 'reply',
                parentId: parentLogId,
                subject: decision.subject || '(无主题)',
                body: decision.body || '',
                recipient: parent2.recipient,
                recipientName: parent2.recipientName || '',
                fromName: decision.from_name || charName,
                status: 'pending_send',
                scheduledSendAt,
                sentAt: scheduledSendAt  // 占位; 列表 filter status='sent' 不影响排序
            });

            replies2[lastIdx].childLogId = childLogId;
        }

        await AppDB.qingshiEmailLog.update(parentLogId, { userReplies: replies2 });

        // 6. 触发 scheduler 立即处理 (delay=0 时秒发)
        if (window.QingShiEmailScheduler) {
            QingShiEmailScheduler._tick().catch(() => {});
        }

        // 7. 刷 thread
        await this._renderHistoryThread(parentLogId);
    },

    /**
     * scheduler 真发出 sent log 后调用,通知打开的 modal 刷新 thread
     * (modal 当前打开的 logId 可能是 parentLog,刷新后 child 卡片显现)
     */
    async _refreshOpenModalThread() {
        const modal = document.getElementById('qingshi-history-modal');
        if (!modal || !modal.classList.contains('qingshi-modal-active')) return;
        const currentLogId = parseInt(modal.dataset.logId || '');
        if (!Number.isFinite(currentLogId)) return;
        await this._renderHistoryThread(currentLogId);
    },

    // ===== 删除历史邮件 =====

    async _openHistoryDeleteConfirm(logId) {
        if (!Number.isFinite(logId)) return;
        await AppDBReady;
        const log = await AppDB.qingshiEmailLog.get(logId);
        if (!log) { alert('记录不存在'); return; }

        const modal = document.getElementById('qingshi-history-delete-modal');
        if (!modal) return;
        modal.dataset.logId = String(logId);

        const target = document.getElementById('qingshi-history-delete-target');
        if (target) {
            const time = new Date(log.sentAt).toLocaleString('zh-CN', {
                month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
            });
            target.textContent = `${time} · ${log.subject || '(无主题)'}`;
        }

        modal.classList.add('qingshi-modal-active');
    },

    _closeHistoryDeleteConfirm() {
        const modal = document.getElementById('qingshi-history-delete-modal');
        if (modal) modal.classList.remove('qingshi-modal-active');
    },

    async _handleConfirmDeleteHistory() {
        const modal = document.getElementById('qingshi-history-delete-modal');
        if (!modal) return;
        const id = parseInt(modal.dataset.logId || '');
        if (!Number.isFinite(id)) return;
        try {
            await AppDB.qingshiEmailLog.delete(id);
            this._closeHistoryDeleteConfirm();
            await this._refreshHistoryList();
            await this.refreshHomeStats();
        } catch (e) {
            console.error('[QingShi] delete history failed:', e);
            alert('删除失败');
        }
    },

    hide() {
        // 切走时停雪景渲染省 GPU (保留资源 / 不 dispose)
        if (window.QingShiSnowScene) QingShiSnowScene.stop();
    },
};

window.QingShiManager = QingShiManager;
