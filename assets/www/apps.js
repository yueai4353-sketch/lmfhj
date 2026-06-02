// ===== 漂流瓶 App =====
const DriftBottleApp = {
    bottles: [],
    myBottles: [],
    pickedBottles: [],
    currentPickedBottle: null, // 暂存当前捡到的瓶子
    currentViewingBottle: null, // 当前查看的瓶子（用于回复）
    globalBottles: [], // 全局瓶子池
    pickedBottlesInRound: new Set(), // 本轮已捡起的瓶子ID集合
    lastRefreshTime: 0, // 上次刷新时间
    recentContactBottles: {}, // 最近生成过瓶子的联系人记录
    bottleIdCounter: 0, // 瓶子ID计数器
    personaCooldowns: {}, // 人设卡冷却记录
    isProcessingBottle: false, // 防止重复操作瓶子
    isRefreshingBottles: false, // 防止重复刷新瓶子
    
    async init() {
        await this.loadData();
        this.bindEvents();
        this.renderBottleList();
        this.updateCardCounts();
    },
    
    bindEvents() {
        // 投放瓶子卡片
        const throwCard = document.getElementById('throw-bottle');
        if (throwCard) {
            throwCard.addEventListener('click', () => {
                vibrate();
                this.showThrowModal();
            });
        }
        
        // 捡拾瓶子卡片
        const pickCard = document.getElementById('pick-bottle');
        if (pickCard) {
            pickCard.addEventListener('click', () => {
                vibrate();
                this.pickBottle();
            });
        }
        
        // 发送瓶子按钮
        const sendBtn = document.getElementById('bottle-send-btn');
        if (sendBtn) {
            sendBtn.addEventListener('click', () => {
                vibrate();
                this.throwBottle();
            });
        }
        
        // 取消投放按钮
        const cancelBtn = document.getElementById('cancel-throw-btn');
        if (cancelBtn) {
            cancelBtn.addEventListener('click', () => {
                vibrate();
                this.hideThrowModal();
            });
        }
        
        // 关闭投放弹窗按钮
        const closeBtn = document.getElementById('close-throw-modal');
        if (closeBtn) {
            closeBtn.addEventListener('click', () => {
                vibrate();
                this.hideThrowModal();
            });
        }
        
        // 输入框字数统计
        const textarea = document.getElementById('bottle-content-input');
        const charCount = document.getElementById('bottle-char-count');
        if (textarea && charCount) {
            textarea.addEventListener('input', () => {
                charCount.textContent = textarea.value.length;
            });
        }
        
        // 选择弹窗 - 打开瓶子
        const openBtn = document.getElementById('bottle-open-btn');
        if (openBtn) {
            openBtn.addEventListener('click', () => {
                vibrate();
                this.openBottle();
            });
        }
        
        // 选择弹窗 - 扔回去
        const throwbackBtn = document.getElementById('bottle-throwback-btn');
        if (throwbackBtn) {
            throwbackBtn.addEventListener('click', () => {
                vibrate();
                this.throwBackBottle();
            });
        }
        
        // 信页关闭按钮
        const letterCloseBtn = document.getElementById('letter-close-btn');
        if (letterCloseBtn) {
            letterCloseBtn.addEventListener('click', () => {
                vibrate();
                this.hideLetterModal();
            });
        }
        
        // 信页回复按钮
        const letterReplyBtn = document.getElementById('letter-reply-btn');
        if (letterReplyBtn) {
            letterReplyBtn.addEventListener('click', () => {
                vibrate();
                this.showReplyModal();
            });
        }
        
        // 刷新按钮
        const refreshBtn = document.getElementById('bottle-refresh-btn');
        if (refreshBtn) {
            refreshBtn.addEventListener('click', () => {
                vibrate();
                this.refreshBottles();
            });
        }
        
        // 删除确认按钮
        const deleteConfirmBtn = document.getElementById('bottle-delete-confirm');
        if (deleteConfirmBtn) {
            deleteConfirmBtn.addEventListener('click', () => {
                vibrate();
                this.deleteBottle();
            });
        }
        
        // 删除取消按钮
        const deleteCancelBtn = document.getElementById('bottle-delete-cancel');
        if (deleteCancelBtn) {
            deleteCancelBtn.addEventListener('click', () => {
                vibrate();
                this.hideDeleteConfirm();
            });
        }
        
        // 标签切换
        const tabs = document.querySelectorAll('.bottle-tab');
        tabs.forEach(tab => {
            tab.addEventListener('click', (e) => {
                tabs.forEach(t => t.classList.remove('active'));
                e.target.classList.add('active');
                this.switchTab(e.target.dataset.tab);
            });
        });
    },
    
    async loadData() {
        // 加载我的瓶子
        const myBottlesRecord = await AppDB.appSettings.get('my_bottles');
        this.myBottles = myBottlesRecord?.value || [];
        
        // 加载捡到的瓶子
        const pickedRecord = await AppDB.appSettings.get('picked_bottles');
        this.pickedBottles = pickedRecord?.value || [];
        
        // 加载全局瓶子池
        const globalRecord = await AppDB.appSettings.get('driftbottle_global_pool');
        this.globalBottles = globalRecord?.value || [];
        
        // 加载本轮已捡标记
        const pickedRoundRecord = await AppDB.appSettings.get('driftbottle_picked_round');
        this.pickedBottlesInRound = new Set(pickedRoundRecord?.value || []);
        
        // 加载上次刷新时间
        const lastRefreshRecord = await AppDB.appSettings.get('driftbottle_last_refresh');
        this.lastRefreshTime = lastRefreshRecord?.value || 0;
        
        // 加载联系人瓶子记录
        const recentContactsRecord = await AppDB.appSettings.get('driftbottle_recent_contacts');
        this.recentContactBottles = recentContactsRecord?.value || {};
        
        // 加载人设卡冷却记录
        const cooldownRecord = await AppDB.appSettings.get('persona_cooldowns');
        this.personaCooldowns = cooldownRecord?.value || {};
    },
    
    async saveData() {
        await Promise.all([
            AppDB.appSettings.put({ key: 'my_bottles', value: this.myBottles }),
            AppDB.appSettings.put({ key: 'picked_bottles', value: this.pickedBottles }),
            AppDB.appSettings.put({ key: 'driftbottle_global_pool', value: this.globalBottles }),
            AppDB.appSettings.put({ key: 'driftbottle_picked_round', value: Array.from(this.pickedBottlesInRound) }),
            AppDB.appSettings.put({ key: 'driftbottle_last_refresh', value: this.lastRefreshTime }),
            AppDB.appSettings.put({ key: 'driftbottle_recent_contacts', value: this.recentContactBottles }),
            AppDB.appSettings.put({ key: 'persona_cooldowns', value: this.personaCooldowns })
        ]);
    },
    
    // 生成唯一瓶子ID
    generateBottleId() {
        this.bottleIdCounter++;
        return `bottle_${Date.now()}_${this.bottleIdCounter}_${Math.random().toString(36).substr(2, 6)}`;
    },
    
    // 提取完整人设
    extractFullBio(persona) {
        if (persona.mode === 'detailed' && persona.detailedBio) {
            const bio = persona.detailedBio;
            return `【基本信息】
姓名：${bio.name || persona.name}
性别：${bio.gender || ''}
年龄：${bio.age || ''}
昵称：${bio.nickname || ''}

【性格特征】
${bio.personality || ''}

【外貌特征】
${bio.appearance || ''}

【兴趣爱好】
${bio.hobbies || ''}

【关系定位】
${bio.relationship || '普通朋友'}

【沟通风格】
${bio.communication_style || ''}

【生活方式】
${bio.lifestyle || ''}

【背景故事】
${bio.background || ''}`;
        }
        return `姓名：${persona.name}
人设：${persona.bio || ''}`;
    },
    
    // 获取世界书记忆
    async getWorldbookMemory(persona) {
        const memories = [];
        
        // 主世界书
        if (persona.worldbookId && window.WorldbookManager) {
            const wb = await WorldbookManager.getWorldbookById(persona.worldbookId);
            if (wb && wb.entries) {
                const content = wb.entries.map(e => e.content).join('\n');
                memories.push(content);
            }
        }
        
        // 关联世界书
        if (persona.linkedWorldbooks && persona.linkedWorldbooks.length > 0 && window.WorldbookManager) {
            for (const wbId of persona.linkedWorldbooks) {
                const wb = await WorldbookManager.getWorldbookById(wbId);
                if (wb && wb.entries) {
                    const content = wb.entries.map(e => e.content).join('\n');
                    memories.push(content);
                }
            }
        }
        
        return memories.length > 0 ? `【长期记忆】\n${memories.join('\n\n')}` : '';
    },
    
    // 获取用户身份
    async getUserIdentity(persona) {
        // 如果人设启用了面具
        if (persona.maskPersona && persona.useMask) {
            const mask = persona.maskPersona;
            
            if (mask.mode === 'detailed') {
                return `【对方身份】（在你眼中）
姓名：${mask.name}
性格：${mask.personality || ''}
关系：${mask.relationship || ''}`;
            }
            
            return `【对方身份】${mask.name}，${mask.bio || ''}`;
        }
        
        const myPersonaRecord = await AppDB.appSettings.get('my_persona');
        const myPersona = myPersonaRecord?.value || '普通用户';
        return `【对方身份】${myPersona}`;
    },
    
    // 生成点击提示
    generateHintMessage(persona) {
        const hints = [
            '我叫什么呢？你能猜到吗？',
            '猜猜我是谁～',
            '可能是你认识的某个人哦',
            '我们好像在哪见过？',
            '你觉得我是谁呢？'
        ];
        return hints[Math.floor(Math.random() * hints.length)];
    },
    
    // 权重选择人设
    selectPersonasByWeight(personas, count) {
        const weighted = personas.map(p => {
            let weight = 1;
            
            if (p.mode === 'detailed' && p.detailedBio) weight += 3;
            if (p.worldbookId || (p.linkedWorldbooks && p.linkedWorldbooks.length > 0)) weight += 2;
            if (p.avatar) weight += 1;
            if (p.maskPersona && p.useMask) weight += 1;
            
            return { persona: p, weight };
        });
        
        const selected = [];
        const pool = [...weighted];
        
        for (let i = 0; i < count && pool.length > 0; i++) {
            const totalWeight = pool.reduce((sum, item) => sum + item.weight, 0);
            let random = Math.random() * totalWeight;
            
            for (let j = 0; j < pool.length; j++) {
                random -= pool[j].weight;
                if (random <= 0) {
                    selected.push(pool[j].persona);
                    pool.splice(j, 1);
                    break;
                }
            }
        }
        
        return selected;
    },
    
    showThrowModal() {
        const overlay = document.getElementById('throw-modal-overlay');
        if (overlay) {
            overlay.classList.add('show');
        }
    },
    
    hideThrowModal() {
        const overlay = document.getElementById('throw-modal-overlay');
        if (overlay) {
            overlay.classList.remove('show');
        }
        const textarea = document.getElementById('bottle-content-input');
        const charCount = document.getElementById('bottle-char-count');
        if (textarea) textarea.value = '';
        if (charCount) charCount.textContent = '0';
    },
    
    // 播放投放动画
    playThrowAnimation() {
        return new Promise((resolve) => {
            const scene = document.querySelector('#driftbottle .app-ocean-scene');
            if (!scene) {
                resolve();
                return;
            }
            
            const bottleContainer = document.createElement('div');
            bottleContainer.className = 'app-bottle-anim throwing';
            bottleContainer.innerHTML = `
                <div class="bottle">
                    <div class="bottle-body">
                        <div class="bottle-message"></div>
                    </div>
                    <div class="bottle-neck"></div>
                    <div class="bottle-cap"></div>
                </div>
            `;
            scene.appendChild(bottleContainer);
            
            bottleContainer.addEventListener('animationend', () => {
                bottleContainer.remove();
                resolve();
            }, { once: true });
        });
    },
    
    // 播放捡拾动画
    playPickupAnimation() {
        return new Promise((resolve) => {
            const scene = document.querySelector('#driftbottle .app-ocean-scene');
            if (!scene) {
                resolve();
                return;
            }
            
            const bottleContainer = document.createElement('div');
            bottleContainer.className = 'app-bottle-anim picking';
            bottleContainer.innerHTML = `
                <div class="bottle">
                    <div class="bottle-body">
                        <div class="bottle-message"></div>
                    </div>
                    <div class="bottle-neck"></div>
                    <div class="bottle-cap"></div>
                </div>
            `;
            scene.appendChild(bottleContainer);
            
            bottleContainer.addEventListener('animationend', () => {
                bottleContainer.remove();
                resolve();
            }, { once: true });
        });
    },
    
    // 显示选择弹窗
    showChoiceModal() {
        const modal = document.getElementById('bottle-choice-modal');
        if (modal) {
            modal.style.display = 'block';
            setTimeout(() => modal.classList.add('show'), 10);
        }
    },
    
    // 隐藏选择弹窗
    hideChoiceModal() {
        const modal = document.getElementById('bottle-choice-modal');
        if (modal) {
            modal.classList.remove('show');
            setTimeout(() => modal.style.display = 'none', 300);
        }
    },
    
    // 显示信页内容弹窗
    showLetterModal(content, from, bottle = null) {
        const modal = document.getElementById('bottle-letter-modal');
        const textEl = document.getElementById('letter-text-content');
        const fromEl = document.getElementById('letter-from-text');
        const replyBtn = document.getElementById('letter-reply-btn');
        const repliesContainer = document.getElementById('letter-replies-container');
        
        if (modal && textEl && fromEl) {
            textEl.textContent = content;
            
            // 处理"来自"区域
            if (bottle && bottle.isFromContact) {
                // 联系人瓶子：浅灰色，可点击
                fromEl.innerHTML = `来自 <span class="anonymous-contact" id="anonymous-clickable">匿名</span>`;
                
                const anonymousSpan = document.getElementById('anonymous-clickable');
                if (anonymousSpan) {
                    anonymousSpan.onclick = () => {
                        vibrate();
                        alert(bottle.hintMessage || '我叫什么呢？');
                    };
                }
            } else {
                // 普通瓶子：黑色，不可点击
                fromEl.innerHTML = `来自 <span class="anonymous-normal">匿名</span>`;
            }
            
            // 显示回复列表
            if (repliesContainer) {
                if (bottle && bottle.replies && bottle.replies.length > 0) {
                    repliesContainer.style.display = 'block';
                    repliesContainer.innerHTML = `
                        <div class="replies-title">我的回复</div>
                        ${bottle.replies.map(reply => `
                            <div class="reply-item">
                                <div class="reply-content">${reply.content}</div>
                                <div class="reply-time">${this.formatTime(reply.timestamp)}</div>
                            </div>
                        `).join('')}
                    `;
                } else {
                    repliesContainer.style.display = 'none';
                    repliesContainer.innerHTML = '';
                }
            }
            
            // 保存当前查看的瓶子
            this.currentViewingBottle = bottle;
            
            // 只有捡到的瓶子才显示回复按钮
            if (replyBtn && bottle && bottle.type === 'received') {
                replyBtn.style.display = 'inline-block';
            } else if (replyBtn) {
                replyBtn.style.display = 'none';
            }
            
            modal.classList.add('show');
        }
    },
    
    // 隐藏信页内容弹窗
    hideLetterModal() {
        const modal = document.getElementById('bottle-letter-modal');
        if (modal) {
            modal.classList.remove('show');
        }
    },
    
    async throwBottle() {
        // 防止重复操作
        if (this.isProcessingBottle) {
            console.log('throwBottle: 正在处理中');
            return;
        }
        this.isProcessingBottle = true;
        
        try {
            const textarea = document.querySelector('#bottle-throw-modal textarea');
            if (!textarea) return;
            
            const content = textarea.value.trim();
            if (!content) {
                alert('请输入瓶子内容');
                return;
            }
            
            if (content.length > 200) {
                alert('内容不能超过200字');
                return;
            }
        
        // 关闭输入弹窗
        this.hideThrowModal();
        
        // 播放投放动画
        await this.playThrowAnimation();
        
        // 保存到"我的瓶子"
        const bottle = {
            id: Date.now(),
            type: 'sent',
            content: content,
            timestamp: Date.now()
        };
        
        this.myBottles.unshift(bottle);
        await this.saveData();
        
        // 更新卡片数量
        this.updateCardCounts();
        
        // 刷新列表
        this.renderBottleList();
        } finally {
            this.isProcessingBottle = false;
        }
    },
    
    async pickBottle() {
        // 防止重复操作
        if (this.isProcessingBottle) {
            console.log('pickBottle: 正在处理中');
            return;
        }
        this.isProcessingBottle = true;
        
        try {
            // 第一步：检查海里是否有瓶子
            if (this.globalBottles.length === 0) {
                alert('海上没有瓶子了，点击右上角刷新看看吧～');
                return;
            }
        
        // 第二步：计算本轮可捡瓶子
        const availableBottles = this.globalBottles.filter(b => 
            !this.pickedBottlesInRound.has(b.id)
        );
        
        // 第三步：检查本轮是否捡完
        if (availableBottles.length === 0) {
            alert('本轮瓶子都捡完了！\n\n你可以：\n1. 点击右上角刷新生成新瓶子\n2. 等待新瓶子漂来');
            return;
        }
        
        // 第四步：随机选一个瓶子
        const randomIndex = Math.floor(Math.random() * availableBottles.length);
        const bottle = availableBottles[randomIndex];
        
        // 第五步：标记为已捡
        this.pickedBottlesInRound.add(bottle.id);
        
        // 第六步：立即保存和更新显示
        await this.saveData();
        this.updateCardCounts();
        
        // 第七步：播放动画
        await this.playPickupAnimation();
        
        // 第八步：暂存并显示选择弹窗
        this.currentPickedBottle = {
            ...bottle,
            timestamp: Date.now()
        };
        
        this.showChoiceModal();
        } finally {
            this.isProcessingBottle = false;
        }
    },
    
    // 打开瓶子
    async openBottle() {
        if (!this.currentPickedBottle) return;
        
        // 防止重复操作
        if (this.isProcessingBottle) {
            console.log('openBottle: 正在处理中');
            return;
        }
        this.isProcessingBottle = true;
        
        try {
            // 隐藏选择弹窗
            this.hideChoiceModal();
        
        // 从海里永久移除
        this.globalBottles = this.globalBottles.filter(b => 
            b.id !== this.currentPickedBottle.id
        );
        
        // 从本轮标记中移除（因为已不在海里）
        this.pickedBottlesInRound.delete(this.currentPickedBottle.id);
        
        // 保存到"我的瓶子"，标记为 received 类型
        const bottle = {
            id: Date.now(),
            type: 'received',
            content: this.currentPickedBottle.content,
            timestamp: this.currentPickedBottle.timestamp,
            from: this.currentPickedBottle.from || '匿名用户'
        };
        
        this.myBottles.unshift(bottle);
        await this.saveData();
        
        // 更新卡片数量
        this.updateCardCounts();
        
        // 显示信页内容弹窗
        setTimeout(() => {
            this.showLetterModal(bottle.content, bottle.from, bottle);
        }, 300);
        
        // 清空暂存
        this.currentPickedBottle = null;
        
        // 刷新列表
        this.renderBottleList();
        } finally {
            this.isProcessingBottle = false;
        }
    },
    
    // 扔回去
    async throwBackBottle() {
        if (!this.currentPickedBottle) return;
        
        // 防止重复操作
        if (this.isProcessingBottle) {
            console.log('throwBackBottle: 正在处理中');
            return;
        }
        this.isProcessingBottle = true;
        
        try {
            // 隐藏选择弹窗
            this.hideChoiceModal();
        
        // 播放投放动画
        await this.playThrowAnimation();
        
        // 瓶子保留在海里（globalBottles 不变）
        // 本轮标记保留（pickedBottlesInRound 不变）
        
        // 清空暂存
        this.currentPickedBottle = null;
        
        // 更新显示（保持一致性）
        this.updateCardCounts();
        } finally {
            this.isProcessingBottle = false;
        }
    },
    
    showBottleDetail(bottle) {
        const detail = `
🍾 捡到一个漂流瓶！

${bottle.content}

━━━━━━━━━━━━
来自: ${bottle.from}
距离: ${bottle.distance}
时间: ${bottle.time}
━━━━━━━━━━━━

要回复这个瓶子吗？
        `;
        
        if (confirm(detail)) {
            const reply = prompt('输入回复内容:');
            if (reply) {
                alert('回复已发送！对方会在捡到瓶子时看到～');
            }
        }
        
        this.renderBottleList();
    },
    
    switchTab(tab) {
        const currentTab = tab || 'all';
        this.renderBottleList(currentTab);
    },
    
    renderBottleList(filter = 'all') {
        const listEl = document.querySelector('#driftbottle .bottles-list');
        if (!listEl) return;
        
        // 根据筛选条件获取瓶子列表
        let bottles = this.myBottles;
        if (filter === 'sent') {
            bottles = this.myBottles.filter(b => b.type === 'sent');
        } else if (filter === 'received') {
            bottles = this.myBottles.filter(b => b.type === 'received');
        }
        
        if (bottles.length === 0) {
            listEl.innerHTML = `
                <div class="bottle-item">
                    <div class="bottle-mini-icon"></div>
                    <div class="bottle-info">
                        <p class="bottle-preview">暂无瓶子</p>
                        <span class="bottle-time">--</span>
                    </div>
                </div>
            `;
            return;
        }
        
        listEl.innerHTML = bottles.map(bottle => {
            const isSent = bottle.type === 'sent';
            const typeText = isSent ? '已投放' : '捡拾的瓶子';
            const timeText = this.formatTime(bottle.timestamp);
            
            // 显示回复数量
            const replyCount = bottle.replies?.length || 0;
            const replyText = replyCount > 0 ? ` (${replyCount}条回复)` : '';
            
            return `
                <div class="bottle-item" data-id="${bottle.id}" data-type="${bottle.type}">
                    <div class="bottle-mini-icon"></div>
                    <div class="bottle-info">
                        <p class="bottle-preview">${typeText}${replyText}</p>
                        <span class="bottle-time">${timeText}</span>
                    </div>
                </div>
            `;
        }).join('');
        
        // 绑定点击和长按事件
        listEl.querySelectorAll('.bottle-item').forEach(item => {
            let pressTimer = null;
            
            // 点击事件
            item.addEventListener('click', (e) => {
                if (pressTimer) return; // 如果是长按，不触发点击
                vibrate();
                const id = parseInt(item.dataset.id);
                const bottle = this.myBottles.find(b => b.id === id);
                if (bottle) {
                    this.viewBottle(bottle);
                }
            });
            
            // 长按开始
            const startPress = (e) => {
                pressTimer = setTimeout(() => {
                    vibrate(50); // 长震动
                    const id = parseInt(item.dataset.id);
                    this.showDeleteConfirm(id);
                    pressTimer = null;
                }, 500); // 500ms 长按
            };
            
            // 长按取消
            const cancelPress = () => {
                if (pressTimer) {
                    clearTimeout(pressTimer);
                    pressTimer = null;
                }
            };
            
            item.addEventListener('touchstart', startPress);
            item.addEventListener('touchend', cancelPress);
            item.addEventListener('touchmove', cancelPress);
            item.addEventListener('mousedown', startPress);
            item.addEventListener('mouseup', cancelPress);
            item.addEventListener('mouseleave', cancelPress);
        });
    },
    
    formatTime(timestamp) {
        const now = Date.now();
        const diff = now - timestamp;
        
        const minute = 60 * 1000;
        const hour = 60 * minute;
        const day = 24 * hour;
        
        if (diff < minute) {
            return '刚刚';
        } else if (diff < hour) {
            return `${Math.floor(diff / minute)}分钟前`;
        } else if (diff < day) {
            return `${Math.floor(diff / hour)}小时前`;
        } else if (diff < 7 * day) {
            return `${Math.floor(diff / day)}天前`;
        } else {
            return new Date(timestamp).toLocaleDateString('zh-CN');
        }
    },
    
    viewBottle(bottle) {
        const isSent = bottle.type === 'sent';
        const from = isSent ? '我' : (bottle.from || '匿名用户');
        this.showLetterModal(bottle.content, from, bottle);
    },
    
    // 更新卡片数量显示
    updateCardCounts() {
        // 计算投放数（累计已投放的瓶子）
        const sentCount = this.myBottles.filter(b => b.type === 'sent').length;
        
        // 计算可捡数（本轮还可以捡的瓶子）
        const availableCount = this.globalBottles.filter(b => 
            !this.pickedBottlesInRound.has(b.id)
        ).length;
        
        // 更新 DOM 显示
        const throwCountEl = document.getElementById('throw-count');
        const pickCountEl = document.getElementById('pick-count');
        
        if (throwCountEl) throwCountEl.textContent = sentCount;
        if (pickCountEl) pickCountEl.textContent = availableCount;
    },
    
    // 显示删除确认弹窗
    showDeleteConfirm(bottleId) {
        const modal = document.getElementById('bottle-delete-modal');
        if (!modal) return;
        
        modal.style.display = 'flex';
        setTimeout(() => modal.classList.add('show'), 10);
        
        // 保存当前要删除的瓶子ID
        modal.dataset.bottleId = bottleId;
    },
    
    // 隐藏删除确认弹窗
    hideDeleteConfirm() {
        const modal = document.getElementById('bottle-delete-modal');
        if (!modal) return;
        
        modal.classList.remove('show');
        setTimeout(() => {
            modal.style.display = 'none';
            delete modal.dataset.bottleId;
        }, 300);
    },
    
    // 删除瓶子
    async deleteBottle() {
        // 防止重复操作
        if (this.isProcessingBottle) {
            console.log('deleteBottle: 正在处理中');
            return;
        }
        this.isProcessingBottle = true;
        
        try {
            const modal = document.getElementById('bottle-delete-modal');
            const bottleId = parseInt(modal?.dataset.bottleId);
            if (!bottleId) return;
            
            // 从列表中删除
            const index = this.myBottles.findIndex(b => b.id === bottleId);
            if (index !== -1) {
                this.myBottles.splice(index, 1);
                await this.saveData();
                this.updateCardCounts();
                this.renderBottleList();
            }
            
            this.hideDeleteConfirm();
        } finally {
            this.isProcessingBottle = false;
        }
    },
    
    // 显示回复弹窗
    async showReplyModal() {
        if (!this.currentViewingBottle) return;
        
        const reply = prompt('回复这个瓶子：');
        if (reply && reply.trim()) {
            await this.replyToBottle(this.currentViewingBottle, reply.trim());
        }
    },
    
    // 回复瓶子
    async replyToBottle(bottle, replyContent) {
        if (!bottle || !replyContent) return;
        
        // 添加回复到瓶子
        if (!bottle.replies) {
            bottle.replies = [];
        }
        
        bottle.replies.push({
            content: replyContent,
            timestamp: Date.now(),
            from: '我'
        });
        
        // 更新 myBottles 中的瓶子
        const index = this.myBottles.findIndex(b => b.id === bottle.id);
        if (index !== -1) {
            this.myBottles[index] = bottle;
        }
        
        // 保存数据
        await this.saveData();
        
        // 刷新信页显示
        this.showLetterModal(bottle.content, bottle.from, bottle);
        
        // 刷新列表
        this.renderBottleList();
        
        alert('回复已保存！');
    },
    
    // 刷新瓶子
    async refreshBottles() {
        const now = Date.now();
        const cooldown = 30 * 1000; // 30秒冷却
        
        // 检查冷却时间
        if (now - this.lastRefreshTime < cooldown) {
            const remaining = Math.ceil((cooldown - (now - this.lastRefreshTime)) / 1000);
            alert(`稍后再试，让瓶子在海上飘一会儿～\n(${remaining}秒后可刷新)`);
            return;
        }
        
        // 检查 API 配置
        const apiKeyRecord = await AppDB.appSettings.get('ai-api-key');
        const apiKey = apiKeyRecord?.value;
        if (!apiKey) {
            alert('请先在设置中配置 AI API');
            return;
        }
        
        const btn = document.getElementById('bottle-refresh-btn');
        if (btn) {
            btn.classList.add('spinning');
            btn.disabled = true;
        }
        
        try {
            // 生成新瓶子
            const newBottles = await this.generateNewBottles();
            
            // 为用户扔出的瓶子生成回复
            await this.generateRepliesForSentBottles();
            
            // 更新全局瓶子池
            this.globalBottles = [...newBottles, ...this.globalBottles].slice(0, 50);
            
            // 清空本轮标记，开始新一轮
            this.pickedBottlesInRound.clear();
            
            // 更新刷新时间
            this.lastRefreshTime = now;
            
            // 保存数据
            await this.saveData();
            
            // 更新卡片数量
            this.updateCardCounts();
            
            // 成功提示
            alert(`🌊 发现了 ${newBottles.length} 个新瓶子！`);
            
        } catch (error) {
            console.error('刷新失败:', error);
            alert('刷新失败: ' + error.message);
        } finally {
            if (btn) {
                btn.classList.remove('spinning');
                btn.disabled = false;
            }
            this.isRefreshingBottles = false;
        }
    },
    
    // 生成新瓶子
    async generateNewBottles() {
        const totalCount = Math.floor(Math.random() * 5) + 4; // 4-8个
        let bottles = [];
        
        // 40% 概率包含联系人瓶子
        const includeContactBottles = Math.random() < 0.4;
        
        if (includeContactBottles) {
            const contactCount = Math.floor(Math.random() * 2) + 1; // 1-2个
            const contactBottles = await this.generateContactBottles(contactCount);
            bottles.push(...contactBottles);
        }
        
        // 剩余用随机内容填充
        const randomCount = totalCount - bottles.length;
        const randomBottles = await this.generateRandomBottles(randomCount);
        bottles.push(...randomBottles);
        
        // 打乱顺序
        bottles = this.shuffleArray(bottles);
        
        return bottles;
    },
    
    // 生成随机瓶子
    async generateRandomBottles(count) {
        const prompt = `你是一个漂流瓶内容生成器，请生成${count}个真实、多样的漂流瓶内容。

内容要求：
1. 情感真实：孤独、焦虑、开心、失落、迷茫、兴奋、委屈、温暖、纠结、暗恋等各种情绪
2. 场景多样：
   - 深夜emo、凌晨失眠的碎碎念
   - 生活琐碎（今天的饭、路上看到的事、天气心情）
   - 职场社交压力（不敢说的话、人际关系）
   - 情感困惑（暗恋、失恋、说不出口的话）
   - 家庭琐事、回忆片段
   - 突然的感悟、人生困惑
   - 梦话般的诗意碎片、半句话
3. 风格要求：
   - 口语化，可以用"啊、呢、吧、唉、哎"等语气词
   - 长短不一：有的10-30字（一句话），有的80-150字（倾诉）
   - 不需要逻辑完整，可以是情绪碎片
   - 避免心灵鸡汤和说教
   - 真实接地气，像普通人的自言自语

示例风格参考：
- "今天奶茶店多给了一杯，小确幸"
- "凌晨三点还在想你说的那句话是什么意思"
- "好累啊，但是不知道跟谁说"
- "如果当时勇敢一点，现在会不会不一样"
- "突然很想吃妈妈做的番茄炒蛋"
- "做了一个梦，醒来忘了，只记得很温暖"
- "为什么成年人的崩溃都要自己消化呢"

直接返回JSON数组格式，不要其他说明：
[{"content": "内容1"}, {"content": "内容2"}, ...]`;
        
        try {
            let response = await this.callAI(prompt);
            
            // 清理可能的 markdown 代码块标记
            response = response.trim();
            if (response.startsWith('```json')) {
                response = response.replace(/^```json\s*/, '').replace(/```\s*$/, '');
            } else if (response.startsWith('```')) {
                response = response.replace(/^```\s*/, '').replace(/```\s*$/, '');
            }
            
            const contents = JSON.parse(response.trim());
            
            return contents.map((item, i) => ({
                id: this.generateBottleId(),
                content: item.content,
                from: '匿名用户',
                timestamp: this.generateBottleTimestamp(),
                replies: []
            }));
        } catch (error) {
            console.error('生成随机瓶子失败:', error);
            return [{
                id: this.generateBottleId(),
                content: '今天天气真好，希望你也能感受到这份美好。',
                from: '匿名用户',
                timestamp: this.generateBottleTimestamp(),
                replies: []
            }];
        }
    },
    
    // 生成联系人瓶子（从人设卡）
    async generateContactBottles(count) {
        try {
            // 从 AppDB.personas 获取所有人设卡
            const allPersonas = await AppDB.personas.toArray();
            
            // 筛选：有微信号且不在冷却期
            const now = Date.now();
            const oneHour = 3600000;
            const availablePersonas = allPersonas.filter(p => {
                if (!p.wechatId) return false;
                const lastGenTime = this.personaCooldowns[p.id] || 0;
                return (now - lastGenTime) > oneHour;
            });
            
            if (availablePersonas.length === 0) return [];
            
            // 权重选择
            const selected = this.selectPersonasByWeight(availablePersonas, count);
            
            // 生成瓶子
            const bottles = [];
            for (const persona of selected) {
                try {
                    // 提取完整人设
                    const fullBio = this.extractFullBio(persona);
                    
                    // 获取世界书记忆
                    const worldbookMemory = await this.getWorldbookMemory(persona);
                    
                    // 获取用户身份
                    const userIdentity = await this.getUserIdentity(persona);
                    
                    // AI 生成瓶子内容
                    const prompt = `你是${persona.name}，以下是你的完整信息：

${fullBio}

${worldbookMemory}

${userIdentity}

【任务】
你要以匿名身份在漂流瓶上写一段话（50-120字）。

【要求】
1. 内容要符合你的性格和说话方式
2. 可以表达：
   - 最近的心情、想法、困惑
   - 对生活的感悟
   - 对某件事或某个人的看法（可以隐晦提到与对方有关的事）
3. 语气自然真实，像真正的匿名倾诉
4. 不要直接暴露你的真实姓名
5. 不要刻意强调"匿名"这个身份

直接返回瓶子内容文本，不要其他说明或格式。`;
                    
                    const content = await this.callAI(prompt);
                    
                    // 生成点击提示
                    const hint = this.generateHintMessage(persona);
                    
                    bottles.push({
                        id: this.generateBottleId(),
                        content: content.trim(),
                        from: '匿名',
                        isFromContact: true,
                        fromPersonaId: persona.id,
                        hintMessage: hint,
                        timestamp: this.generateBottleTimestamp(),
                        replies: []
                    });
                    
                    // 记录冷却时间
                    this.personaCooldowns[persona.id] = now;
                    
                } catch (error) {
                    console.error(`生成人设${persona.name}的瓶子失败:`, error);
                }
            }
            
            return bottles;
        } catch (error) {
            console.error('生成联系人瓶子失败:', error);
            return [];
        }
    },
    
    // 获取可用的联系人
    async getAvailableContacts(count) {
        try {
            const contactsRecord = await AppDB.appSettings.get('wechat_contacts');
            if (!contactsRecord) return [];
            
            const allContacts = contactsRecord.value || [];
            const now = Date.now();
            const oneHour = 60 * 60 * 1000;
            
            // 过滤冷却中的联系人
            const available = allContacts.filter(contact => {
                const lastGenTime = this.recentContactBottles[contact.id] || 0;
                return (now - lastGenTime) > oneHour;
            });
            
            if (available.length === 0) return [];
            
            // 计算权重
            const weighted = available.map(contact => {
                let weight = 1;
                if (contact.detailedBio || contact.bio) weight += 2;
                if (contact.avatar) weight += 1;
                return { contact, weight };
            });
            
            // 基于权重随机选择
            return this.weightedRandomSelect(weighted, Math.min(count, available.length));
            
        } catch (error) {
            console.error('获取联系人失败:', error);
            return [];
        }
    },
    
    // 权重随机选择
    weightedRandomSelect(weighted, count) {
        const selected = [];
        const pool = [...weighted];
        
        for (let i = 0; i < count && pool.length > 0; i++) {
            const totalWeight = pool.reduce((sum, item) => sum + item.weight, 0);
            let random = Math.random() * totalWeight;
            
            for (let j = 0; j < pool.length; j++) {
                random -= pool[j].weight;
                if (random <= 0) {
                    selected.push(pool[j].contact);
                    pool.splice(j, 1);
                    break;
                }
            }
        }
        
        return selected;
    },
    
    // 生成随机时间戳
    generateBottleTimestamp() {
        const now = Date.now();
        const hoursAgo = Math.floor(Math.random() * 48) + 1;
        return now - (hoursAgo * 60 * 60 * 1000);
    },
    
    // 打乱数组
    shuffleArray(array) {
        const shuffled = [...array];
        for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        return shuffled;
    },
    
    // 为用户扔出的瓶子生成回复
    async generateRepliesForSentBottles() {
        const sentBottles = this.myBottles.filter(b => b.type === 'sent');
        if (sentBottles.length === 0) return;
        
        const bottlesToReply = [];
        for (const bottle of sentBottles) {
            if ((bottle.replies || []).length >= 2) continue;
            if (Math.random() < 0.4) {
                bottlesToReply.push(bottle);
            }
        }
        
        const selected = bottlesToReply.slice(0, 2);
        
        for (const bottle of selected) {
            try {
                const prompt = `有人扔出了漂流瓶：「${bottle.content}」
请作为一个陌生人写一个真实的回复（50-100字），表达你的感受或想法。
直接返回回复内容，不要JSON格式。`;
                
                const replyContent = await this.callAI(prompt);
                
                if (!bottle.replies) bottle.replies = [];
                bottle.replies.push({
                    id: Date.now() + Math.random(),
                    content: replyContent.trim(),
                    from: '匿名用户',
                    timestamp: Date.now()
                });
                
            } catch (error) {
                console.error('生成回复失败:', error);
            }
        }
    },
    
    // 调用 AI API
    async callAI(prompt) {
        const apiKey = (await AppDB.appSettings.get('ai-api-key'))?.value;
        const baseUrl = (await AppDB.appSettings.get('ai-api-url'))?.value || 'https://api.openai.com/v1';
        const modelName = (await AppDB.appSettings.get('ai-model-name'))?.value || 'gpt-3.5-turbo';
        
        const messages = [{ role: 'user', content: prompt }];
        const data = await window.adaptedAIFetch(baseUrl, apiKey, modelName, messages, 0.9);
        return data.choices[0].message.content;
    }
};


// 初始化
document.addEventListener('DOMContentLoaded', () => {
    if (document.getElementById('driftbottle')) {
        DriftBottleApp.init();
    }
});
