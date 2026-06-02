// 踪迹App管理器
const TraceManager = {
    currentContactId: null,
    animationPlayed: false,
    
    async init() {
        this.updateWidgets();
    },
    
    async show() {
        const page = document.getElementById('trace');
        if (!page) {
            console.error('❌ 找不到 #trace 页面');
            return;
        }
        
        // 检查是否已绑定联系人
        const boundContact = await AppDB.appSettings.get('trace_bound_contact');
        
        if (!boundContact || !boundContact.value) {
            // 未绑定 - 播放动画
            await this.playIntroAnimation();
        } else {
            // 已绑定 - 直接显示主内容
            this.currentContactId = boundContact.value;
            this.showMainContent();
        }
    },
    
    async playIntroAnimation() {
        return new Promise(resolve => {
            const animLayer = document.getElementById('trace-animation-layer');
            const heart = document.getElementById('trace-heart');
            const ecg = document.getElementById('trace-ecg');
            
            if (!animLayer || !heart || !ecg) {
                console.error('❌ 动画元素未找到，直接显示弹窗');
                this.showBindModal();
                resolve();
                return;
            }
            
            // 显示动画层
            animLayer.style.display = 'flex';
            
            // 生成浮现文字
            this.generateFloatingTexts();
            
            // === 时间轴：爱心下落 → 斜插 → 心电图 → 爱心闪烁 → 自动弹窗 ===
            
            // T=100ms: 爱心开始丝滑下落
            setTimeout(() => {
                heart.classList.add('dropping');
                if (typeof vibrate === 'function') vibrate();
            }, 100);
            
            // T=2300ms: 爱心触底，触发斜插效果
            setTimeout(() => {
                heart.classList.add('splashed');
                if (typeof vibrate === 'function') vibrate([20, 40, 20]);
            }, 2300);
            
            // T=2500ms: 心电图开始从爱心中心向两侧绘制
            setTimeout(() => {
                ecg.classList.add('active');
            }, 2500);
            
            // T=3800ms: 爱心开始闪烁，可以点击
            setTimeout(() => {
                heart.classList.add('pulsing');
                if (typeof vibrate === 'function') vibrate([10, 20, 10]);
                
                // 绑定爱心点击事件
                heart.onclick = () => {
                    if (typeof vibrate === 'function') vibrate();
                    
                    // 隐藏动画层
                    animLayer.style.display = 'none';
                    
                    // 显示联系人选择弹窗
                    this.showBindModal();
                    resolve();
                };
            }, 3800);
        });
    },
    
    // 生成浮现文字
    generateFloatingTexts() {
        const textLayer = document.getElementById('trace-text-layer');
        if (!textLayer) return;
        
        // 清空之前的文字
        textLayer.innerHTML = '';
        
        const texts = [
            { content: '告白', position: {top: '12%', left: '8%'}, direction: 'horizontal', 
              letterSpacing: '0.1em', rotate: '-2deg', delay: 200, fontRange: [24, 32] },
            { content: '重度依赖', position: {top: '15%', right: '10%'}, direction: 'vertical',
              letterSpacing: '0.8em', rotate: '1deg', delay: 500, fontRange: [18, 28] },
            { content: '正在测量  你我', position: {top: '35%', left: '15%'}, direction: 'horizontal',
              letterSpacing: '0.3em', rotate: '0deg', delay: 800, fontRange: [16, 26] },
            { content: '靠近你靠近你靠近你', position: {top: '62%', left: '50%'}, direction: 'horizontal',
              letterSpacing: '0.05em', rotate: '1deg', delay: 1100, fontRange: [14, 22], center: true },
            { content: '能永远纠缠在一起吗', position: {bottom: '25%', right: '12%'}, direction: 'horizontal',
              letterSpacing: '0.4em', rotate: '2deg', delay: 1400, fontRange: [16, 28] },
            { content: '你即永恒', position: {bottom: '10%', left: '50%'}, direction: 'horizontal',
              letterSpacing: '0.6em', rotate: '0deg', delay: 1700, fontRange: [20, 30], center: true }
        ];
        
        texts.forEach(item => {
            const div = document.createElement('div');
            div.className = 'trace-text-item';
            if (item.direction === 'vertical') {
                div.classList.add('vertical');
            }
            
            // 设置位置
            Object.assign(div.style, item.position);
            let transformValue = '';
            if (item.center) {
                transformValue = 'translateX(-50%) translateY(20px)';
            } else {
                transformValue = 'translateY(20px)';
            }
            
            // 设置样式
            div.style.letterSpacing = item.letterSpacing;
            transformValue += ` rotate(${item.rotate})`;
            div.style.transform = transformValue;
            if (item.textAlign) {
                div.style.textAlign = item.textAlign;
            }
            if (item.fontFamily) {
                div.style.fontFamily = item.fontFamily;
            }
            
            // 拆分每个字，设置随机大小和透明度
            item.content.split('').forEach((char, index) => {
                const span = document.createElement('span');
                span.className = 'trace-text-char';
                span.textContent = char;
                
                // 随机字号
                const fontSize = Math.floor(Math.random() * (item.fontRange[1] - item.fontRange[0] + 1)) + item.fontRange[0];
                span.style.fontSize = fontSize + 'px';
                
                // 随机透明度
                const opacity = (Math.random() * 0.6 + 0.2).toFixed(2);
                span.style.color = `rgba(0, 0, 0, ${opacity})`;
                
                div.appendChild(span);
            });
            
            textLayer.appendChild(div);
            
            // 延迟浮现
            setTimeout(() => {
                div.classList.add('visible');
                if (typeof vibrate === 'function') vibrate(5);
            }, item.delay);
        });
    },
    
    async showBindModal() {
        const modal = document.getElementById('trace-bind-modal');
        const contactList = document.getElementById('trace-contact-list');
        
        // 从 IndexedDB 加载联系人
        const contacts = await AppDB.contacts.toArray();
        
        if (contacts.length === 0) {
            contactList.innerHTML = `
                <div style="text-align: center; padding: 40px 20px; color: #999;">
                    <div style="font-size: 48px; margin-bottom: 10px;">💔</div>
                    <p>暂无联系人</p>
                    <p style="font-size: 12px;">请先在微信添加好友</p>
                </div>
            `;
        } else {
            contactList.innerHTML = contacts.map(contact => {
                const avatar = contact.avatar || '';
                return `
                <div class="trace-contact-item" onclick="TraceManager.bindContact('${contact.id}')">
                    <div class="trace-contact-avatar" style="${avatar ? `background-image: url(${avatar}); background-size: cover; background-position: center; font-size: 0;` : ''}">${avatar ? '' : (contact.nickname ? contact.nickname[0] : '?')}</div>
                    <div class="trace-contact-info">
                        <div class="trace-contact-name">${contact.nickname || contact.name}</div>
                    </div>
                    <div class="trace-contact-arrow">›</div>
                </div>
                `;
            }).join('');
        }
        
        // 显示弹窗
        modal.style.display = 'flex';
        
        // 强制设置 modal-content 的样式以修复透明度问题
        const modalContent = modal.querySelector('.modal-content');
        if (modalContent) {
            modalContent.style.opacity = '1';
            modalContent.style.transform = 'translateY(0)';
        }
        
        setTimeout(() => modal.classList.add('show'), 10);
        if (typeof vibrate === 'function') vibrate();
    },
    
    async bindContact(contactId) {
        // 保存绑定关系
        await AppDB.appSettings.put({
            key: 'trace_bound_contact',
            value: contactId
        });
        
        this.currentContactId = contactId;
        
        // 关闭弹窗
        const modal = document.getElementById('trace-bind-modal');
        modal.classList.remove('show');
        setTimeout(() => {
            modal.style.display = 'none';
            this.showMainContent();
        }, 300);
        
        if (typeof vibrate === 'function') vibrate();
    },
    
    async showMainContent() {
        const mainContent = document.getElementById('trace-main-content');
        if (!mainContent) return;
        
        mainContent.style.display = 'block';
        await this.loadCoupleAvatars();
        await this.loadCardBackground();
        await this.loadFootprintCard();
    },

    // 加载卡片背景（预留）
    async loadCardBackground() {
        // 背景图功能预留
    },
    
    // 加载情侣头像
    async loadCoupleAvatars() {
        const container = document.getElementById('trace-couple-avatars');
        if (!container) return;
        
        try {
            const allContacts = await AppDB.contacts.toArray();
            const contact = allContacts.find(c => c.id === this.currentContactId || c.id == this.currentContactId);
            
            if (!contact) return;
            
            // 从 my_persona 获取我的微信信息（与微信头像同步）
            const myPersonaRecord = await AppDB.appSettings.get('my_persona');
            const myPersona = myPersonaRecord?.value || {};
            const myAvatar = myPersona.avatar || '';
            const myName = myPersona.name || '我';
            
            const myAvatarStyle = myAvatar 
                ? `background-image: url(${myAvatar}); background-size: cover; background-position: center;` 
                : 'background: #ffffff; color: #999999;';
                
            const contactAvatarStyle = contact.avatar 
                ? `background-image: url(${contact.avatar}); background-size: cover; background-position: center;` 
                : 'background: linear-gradient(135deg, #f093fb, #f5576c);';
            
            container.innerHTML = `
                <div class="couple-avatar-left">
                    <div class="avatar-img" style="${contactAvatarStyle}">
                        ${contact.avatar ? '' : (contact.nickname ? contact.nickname[0] : '?')}
                    </div>
                </div>
                <div class="couple-avatar-right">
                    <div class="avatar-img" style="${myAvatarStyle}">
                        ${myAvatar ? '' : myName[0]}
                    </div>
                </div>
            `;

            // 点击头像可重新绑定联系人
            if (!container._avatarClickBound) {
                container._avatarClickBound = true;
                container.addEventListener('click', () => {
                    if (typeof vibrate === 'function') vibrate();
                    this.showBindModal();
                });
            }
        } catch (error) {
            console.error('❌ 加载头像出错:', error);
        }
    },

    // ===== 痕迹卡片 =====

    async loadFootprintCard() {
        if (!this.currentContactId) return;

        try {
            const allTraces = await AppDB.traces
                .where('contactId').equals(String(this.currentContactId))
                .sortBy('timestamp');

            // 总数
            const totalEl = document.getElementById('trace-total-count');
            if (totalEl) totalEl.textContent = allTraces.length;

            // 今日数
            const now = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
            const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
            const todayTraces = allTraces.filter(t => t.timestamp >= todayStart);
            const todayEl = document.getElementById('trace-today-count');
            if (todayEl) todayEl.textContent = todayTraces.length;

            // 最新痕迹预览
            const previewEl = document.getElementById('trace-latest-preview');
            if (previewEl) {
                if (allTraces.length === 0) {
                    previewEl.innerHTML = '<div class="trace-empty-hint">暂未捕捉到痕迹</div>';
                } else {
                    const latest = allTraces[allTraces.length - 1];
                    const timeStr = this.formatTime(latest.timestamp);
                    const sourceTag = '📍';
                    previewEl.innerHTML = `
                        <div style="display:flex;align-items:center;gap:6px;">
                            <span>${sourceTag}</span>
                            <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${latest.content}</span>
                            <span style="color:#ccc;font-size:11px;flex-shrink:0;">${timeStr}</span>
                        </div>
                    `;
                }
            }

            // 绑定入口按钮
            const entryBtn = document.getElementById('trace-entry-btn');
            if (entryBtn && !entryBtn._bound) {
                entryBtn._bound = true;
                entryBtn.addEventListener('click', () => {
                    if (typeof vibrate === 'function') vibrate();
                    this.openTimeline();
                });
            }
        } catch (e) {
            console.warn('[痕迹卡片] 加载失败:', e);
        }
    },

    // ===== 时间线页面 =====

    // 当前热力图年月
    _heatmapYear: 0,
    _heatmapMonth: 0,
    _selectedDay: 0,
    _allTracesCache: [],
    _timelineEventsbound: false,

    openTimeline() {
        const tracePage = document.getElementById('trace');
        const timelinePage = document.getElementById('trace-timeline');
        if (!tracePage || !timelinePage) return;

        // 移除 display:none（仅首次需要）
        timelinePage.style.display = '';

        // 清除可能残留的滑动类
        tracePage.classList.remove('slide-in', 'slide-from-right');
        timelinePage.classList.remove('slide-out', 'slide-in', 'slide-from-right');

        // trace 页滑出到左侧（移除active，保留slide-out使其可见但不被querySelector匹配）
        tracePage.classList.remove('active');
        tracePage.classList.add('slide-out');

        // timeline 从右侧滑入
        timelinePage.style.transform = 'translateX(100%)';
        timelinePage.style.opacity = '1';
        timelinePage.style.visibility = 'visible';
        timelinePage.style.pointerEvents = 'auto';
        timelinePage.style.zIndex = '10';
        timelinePage.classList.add('active');

        // 强制重排后滑入
        void timelinePage.offsetWidth;
        timelinePage.classList.add('slide-in');
        timelinePage.style.transform = '';

        NavigationManager.push('trace-timeline');
        if (typeof vibrate === 'function') vibrate();

        // 绑定事件（仅首次）
        if (!this._timelineEventsbound) {
            this._timelineEventsbound = true;
            this.bindTimelineEvents();
        }

        // 加载当月数据
        const now = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
        this._heatmapYear = now.getFullYear();
        this._heatmapMonth = now.getMonth();
        this.loadTimeline();
    },

    bindTimelineEvents() {
        const prevBtn = document.getElementById('heatmap-prev-month');
        const nextBtn = document.getElementById('heatmap-next-month');

        if (prevBtn) {
            prevBtn.addEventListener('click', () => {
                if (typeof vibrate === 'function') vibrate();
                this.prevMonth();
            });
        }
        if (nextBtn) {
            nextBtn.addEventListener('click', () => {
                if (typeof vibrate === 'function') vibrate();
                this.nextMonth();
            });
        }
    },

    prevMonth() {
        this._heatmapMonth--;
        if (this._heatmapMonth < 0) {
            this._heatmapMonth = 11;
            this._heatmapYear--;
        }
        this.loadTimeline();
    },

    nextMonth() {
        this._heatmapMonth++;
        if (this._heatmapMonth > 11) {
            this._heatmapMonth = 0;
            this._heatmapYear++;
        }
        this.loadTimeline();
    },

    async loadTimeline() {
        if (!this.currentContactId) return;

        // 获取该联系人所有痕迹
        const allTraces = await AppDB.traces
            .where('contactId').equals(String(this.currentContactId))
            .sortBy('timestamp');
        this._allTracesCache = allTraces;

        // 更新月份标签
        this.updateMonthLabel();

        // 过滤当月痕迹
        const year = this._heatmapYear;
        const month = this._heatmapMonth;
        const monthStart = new Date(year, month, 1).getTime();
        const monthEnd = new Date(year, month + 1, 1).getTime();
        const monthTraces = allTraces.filter(t => t.timestamp >= monthStart && t.timestamp < monthEnd);

        // 渲染热力图
        this.renderHeatmap(year, month, monthTraces);

        // 选中今日（如果在当月）或当月1号
        const now = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
        if (now.getFullYear() === year && now.getMonth() === month) {
            this.selectDay(now.getDate(), monthTraces);
        } else {
            this.selectDay(1, monthTraces);
        }
    },

    updateMonthLabel() {
        const label = document.getElementById('heatmap-month-label');
        if (label) {
            label.textContent = `${this._heatmapYear}年${this._heatmapMonth + 1}月`;
        }

        // 更新标题
        const title = document.getElementById('trace-timeline-title');
        if (title) {
            title.textContent = '痕迹';
        }
    },

    renderHeatmap(year, month, monthTraces) {
        const grid = document.getElementById('heatmap-grid');
        if (!grid) return;

        // 统计每天的痕迹数量
        const dayCounts = {};
        monthTraces.forEach(t => {
            const d = new Date(t.timestamp);
            const day = d.getDate();
            dayCounts[day] = (dayCounts[day] || 0) + 1;
        });

        const firstDay = new Date(year, month, 1).getDay(); // 0=周日
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        const now = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
        const isCurrentMonth = now.getFullYear() === year && now.getMonth() === month;
        const today = isCurrentMonth ? now.getDate() : -1;

        let html = '';
        // 填充空格
        for (let i = 0; i < firstDay; i++) {
            html += '<div class="heatmap-day empty"></div>';
        }
        // 填充日期
        for (let d = 1; d <= daysInMonth; d++) {
            const count = dayCounts[d] || 0;
            let heatClass = '';
            if (count >= 10) heatClass = 'heat-4';
            else if (count >= 5) heatClass = 'heat-3';
            else if (count >= 2) heatClass = 'heat-2';
            else if (count >= 1) heatClass = 'heat-1';

            const todayClass = d === today ? 'today' : '';
            const selectedClass = d === this._selectedDay ? 'selected' : '';
            
            html += `<div class="heatmap-day ${heatClass} ${todayClass} ${selectedClass}" data-day="${d}">${d}</div>`;
        }

        grid.innerHTML = html;

        // 绑定日格子点击
        grid.querySelectorAll('.heatmap-day:not(.empty)').forEach(el => {
            el.addEventListener('click', () => {
                const day = parseInt(el.dataset.day);
                if (typeof vibrate === 'function') vibrate();
                this.selectDay(day, monthTraces);
            });
        });
    },

    selectDay(day, monthTraces) {
        this._selectedDay = day;

        // 更新选中状态
        const grid = document.getElementById('heatmap-grid');
        if (grid) {
            grid.querySelectorAll('.heatmap-day.selected').forEach(el => el.classList.remove('selected'));
            const target = grid.querySelector(`.heatmap-day[data-day="${day}"]`);
            if (target) target.classList.add('selected');
        }

        // 日期标签
        const dayLabel = document.getElementById('trace-day-label');
        if (dayLabel) {
            dayLabel.textContent = `${this._heatmapMonth + 1}月${day}日`;
        }

        // 过滤当天痕迹
        const dayStart = new Date(this._heatmapYear, this._heatmapMonth, day).getTime();
        const dayEnd = new Date(this._heatmapYear, this._heatmapMonth, day + 1).getTime();

        // monthTraces 可能由 renderHeatmap 绑定的闭包传入，也可能需要从缓存过滤
        let dayTraces;
        if (monthTraces) {
            dayTraces = monthTraces.filter(t => t.timestamp >= dayStart && t.timestamp < dayEnd);
        } else {
            dayTraces = this._allTracesCache.filter(t => t.timestamp >= dayStart && t.timestamp < dayEnd);
        }

        this.renderTimeline(dayTraces);
    },

    renderTimeline(dayTraces) {
        const list = document.getElementById('trace-timeline-list');
        if (!list) return;

        if (dayTraces.length === 0) {
            list.innerHTML = '<div class="trace-timeline-empty">暂未捕捉到痕迹</div>';
            return;
        }

        // 按时间排序（早→晚）
        dayTraces.sort((a, b) => a.timestamp - b.timestamp);

        list.innerHTML = dayTraces.map((trace, idx) => {
            const timeStr = this.formatTime(trace.timestamp);
            const sourceClass = 'schedule';
            const sourceTag = '📍 日程';

            // 详情区域
            let detailHtml = '';
            const detailRows = [];
            if (trace.mood) detailRows.push(`<div class="detail-row"><span class="detail-label">心情</span><span>${trace.mood}</span></div>`);
            if (trace.location) detailRows.push(`<div class="detail-row"><span class="detail-label">地点</span><span>${trace.location}</span></div>`);
            if (trace.time) detailRows.push(`<div class="detail-row"><span class="detail-label">时段</span><span>${trace.time}</span></div>`);
            
            if (detailRows.length > 0) {
                detailHtml = `
                    <div class="timeline-node-detail" id="trace-detail-${idx}">
                        <div class="timeline-node-detail-inner">
                            ${detailRows.join('')}
                        </div>
                    </div>
                `;
            }

            return `
                <div class="trace-timeline-node ${sourceClass}" data-idx="${idx}">
                    <div class="timeline-node-time">${timeStr} · ${sourceTag}</div>
                    <div class="timeline-node-content">${trace.content}</div>
                    ${detailHtml}
                </div>
            `;
        }).join('');

        // 绑定点击展开/收起
        list.querySelectorAll('.trace-timeline-node').forEach(node => {
            node.addEventListener('click', () => {
                const idx = node.dataset.idx;
                const detail = document.getElementById(`trace-detail-${idx}`);
                if (detail) {
                    detail.classList.toggle('expanded');
                    if (typeof vibrate === 'function') vibrate();
                }
            });
        });
    },

    // ===== 工具方法 =====

    formatTime(timestamp) {
        const d = new Date(timestamp);
        const h = String(d.getHours()).padStart(2, '0');
        const m = String(d.getMinutes()).padStart(2, '0');
        return `${h}:${m}`;
    },
    
    // 更新主屏部件内容
    updateWidgets() {
        this.updateMessageWidget();
    },
    
    // 更新消息框部件
    async updateMessageWidget() {
        const container = document.getElementById('trace-message-content');
        if (!container) return;
        
        // 获取联系人数据
        const contacts = await AppDB.contacts.toArray();
        if (contacts.length === 0) {
            container.textContent = '暂无联系人';
            return;
        }
        
        // 随机选择一个联系人的消息（示例）
        const randomContact = contacts[Math.floor(Math.random() * contacts.length)];
        container.textContent = `${randomContact.nickname}: 今天天气不错...`;
    }
};

// 挂载到全局
window.TraceManager = TraceManager;

// 初始化
document.addEventListener('DOMContentLoaded', () => {
    if (document.getElementById('trace')) {
        TraceManager.init();
    }
});
