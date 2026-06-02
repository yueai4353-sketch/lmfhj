// 监控App管理器
const MonitorManager = {
    currentTab: 'monitoring', // 当前标签页：monitoring（我监控的）/ monitored（监控我的）
    
    init() {
        this.bindEvents();
        console.log('✅ MonitorManager 初始化完成');
    },
    
    bindEvents() {
        // 标签页切换事件
        const tabs = document.querySelectorAll('.monitor-tab');
        tabs.forEach(tab => {
            tab.addEventListener('click', () => {
                this.switchTab(tab.dataset.tab);
                vibrate();
            });
        });
    },
    
    show() {
        const page = document.getElementById('monitor');
        if (page) {
            page.classList.add('active');
            NavigationManager.push('monitor');
            this.loadMonitorList();
            vibrate();
        }
    },
    
    hide() {
        const page = document.getElementById('monitor');
        if (page) {
            page.classList.remove('active');
        }
    },
    
    switchTab(tab) {
        this.currentTab = tab;
        
        // 更新标签样式
        document.querySelectorAll('.monitor-tab').forEach(t => {
            t.classList.toggle('active', t.dataset.tab === tab);
        });
        
        // 重新加载列表
        this.loadMonitorList();
    },
    
    async loadMonitorList() {
        const container = document.getElementById('monitor-list');
        if (!container) return;

        // 机器人 Tab 由 SpyRobotManager 处理
        if (this.currentTab === 'robots') {
            if (typeof SpyRobotManager !== 'undefined') {
                SpyRobotManager.renderRobotTab();
            }
            return;
        }
        
        const contacts = await AppDB.contacts.toArray();
        
        if (contacts.length === 0) {
            container.innerHTML = `
                <div style="text-align: center; padding: 60px 20px; color: #999;">
                    <div style="font-size: 48px; margin-bottom: 16px;">📹</div>
                    <div>暂无联系人</div>
                </div>
            `;
            return;
        }
        
        if (this.currentTab === 'monitoring') {
            await this.renderMonitoringList(contacts);
        } else {
            await this.renderMonitoredList(contacts);
        }
    },
    
    async renderMonitoringList(contacts) {
        const container = document.getElementById('monitor-list');
        if (!container) return;
        
        // 获取我监控的联系人列表（从 IndexedDB 读取）
        const monitoringRecord = await AppDB.appSettings.get('monitoring_list');
        const monitoringList = monitoringRecord?.value || [];
        
        if (monitoringList.length === 0) {
            container.innerHTML = `
                <div style="text-align: center; padding: 60px 20px; color: #999;">
                    <div style="font-size: 48px; margin-bottom: 16px;">📹</div>
                    <div>你还没有监控任何人</div>
                    <div style="margin-top: 8px; font-size: 13px;">点击联系人添加监控</div>
                </div>
            `;
            return;
        }
        
        let html = '<div style="padding: 16px;">';
        
        monitoringList.forEach(contactId => {
            const contact = contacts.find(c => c.id === contactId);
            if (!contact) return;
            
            html += `
                <div class="monitor-item" data-contact-id="${contact.id}">
                    <div class="monitor-avatar">
                        ${contact.avatar ? `<img src="${contact.avatar}" alt="${contact.nickname}">` : '👤'}
                    </div>
                    <div class="monitor-info">
                        <div class="monitor-name">${contact.nickname}</div>
                        <div class="monitor-status">正在监控中...</div>
                    </div>
                    <button class="monitor-action-btn" data-action="stop" data-contact-id="${contact.id}">停止</button>
                </div>
            `;
        });
        
        html += '</div>';
        container.innerHTML = html;
        
        // 绑定按钮事件
        this.bindListEvents();
    },
    
    async renderMonitoredList(contacts) {
        const container = document.getElementById('monitor-list');
        if (!container) return;
        
        // 获取监控我的联系人列表（从 IndexedDB 读取）
        const monitoredRecord = await AppDB.appSettings.get('monitored_by_list');
        const monitoredList = monitoredRecord?.value || [];
        
        if (monitoredList.length === 0) {
            container.innerHTML = `
                <div style="text-align: center; padding: 60px 20px; color: #999;">
                    <div style="font-size: 48px; margin-bottom: 16px;">🔒</div>
                    <div>暂无人监控你</div>
                </div>
            `;
            return;
        }
        
        let html = '<div style="padding: 16px;">';
        
        monitoredList.forEach(contactId => {
            const contact = contacts.find(c => c.id === contactId);
            if (!contact) return;
            
            html += `
                <div class="monitor-item" data-contact-id="${contact.id}">
                    <div class="monitor-avatar">
                        ${contact.avatar ? `<img src="${contact.avatar}" alt="${contact.nickname}">` : '👤'}
                    </div>
                    <div class="monitor-info">
                        <div class="monitor-name">${contact.nickname}</div>
                        <div class="monitor-status">正在监控你...</div>
                    </div>
                    <button class="monitor-action-btn" data-action="block" data-contact-id="${contact.id}">屏蔽</button>
                </div>
            `;
        });
        
        html += '</div>';
        container.innerHTML = html;
        
        // 绑定按钮事件
        this.bindListEvents();
    },
    
    bindListEvents() {
        const actionBtns = document.querySelectorAll('.monitor-action-btn');
        actionBtns.forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const action = btn.dataset.action;
                const contactId = parseInt(btn.dataset.contactId);
                
                if (action === 'stop') {
                    this.stopMonitoring(contactId);
                } else if (action === 'block') {
                    this.blockMonitor(contactId);
                }
                
                vibrate();
            });
        });
    },
    
    async stopMonitoring(contactId) {
        const monitoringRecord = await AppDB.appSettings.get('monitoring_list');
        let monitoringList = monitoringRecord?.value || [];
        monitoringList = monitoringList.filter(id => id !== contactId);
        await AppDB.appSettings.put({ key: 'monitoring_list', value: monitoringList });
        
        this.loadMonitorList();
    },
    
    async blockMonitor(contactId) {
        const monitoredRecord = await AppDB.appSettings.get('monitored_by_list');
        let monitoredList = monitoredRecord?.value || [];
        monitoredList = monitoredList.filter(id => id !== contactId);
        await AppDB.appSettings.put({ key: 'monitored_by_list', value: monitoredList });
        
        this.loadMonitorList();
    }
};

// 初始化
document.addEventListener('DOMContentLoaded', () => {
    MonitorManager.init();
});
