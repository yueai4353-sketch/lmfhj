/**
 * 打工模块 - WorkManager
 * 功能：通过玩游戏赚钱，提现到微信零钱
 * 门票系统：进入游戏需扣门票，胜利返还门票+奖励，失败损失门票
 */

const WorkManager = {
    balance: 0,
    history: [],
    
    // ===== 配置常量 =====
    INITIAL_BALANCE: 500,   // 初始余额
    MIN_BALANCE: 100,       // 保底金额
    
    // 游戏注册表
    games: {
        'jump': {
            name: '跳一跳',
            icon: '🦘',
            ticket: 100,        // 门票价格
            baseReward: 50,     // 基础胜利奖励
            description: '跳得越远，赚得越多'
        }
    },

    /**
     * 初始化打工模块
     */
    async init() {
        console.log('[WorkManager] 初始化打工模块');
        await this.loadData();
        this.bindEvents();
        this.updateUI();
    },

    /**
     * 加载本地数据
     */
    async loadData() {
        // 加载打工余额
        const balanceRecord = await AppDB.appSettings.get('work_balance');
        
        if (balanceRecord?.value !== undefined && balanceRecord?.value !== null) {
            this.balance = parseFloat(balanceRecord.value);
        } else {
            // 首次使用，初始化为500
            this.balance = this.INITIAL_BALANCE;
            await this.saveBalance();
        }

        // 加载打工记录
        this.history = await AppDB.workRecords.toArray() || [];

        console.log('[WorkManager] 加载数据完成', {
            balance: this.balance,
            historyCount: this.history.length
        });
    },

    /**
     * 保存余额到本地
     */
    async saveBalance() {
        await AppDB.appSettings.put({ key: 'work_balance', value: this.balance.toString() });
        console.log('[WorkManager] 保存余额:', this.balance);
    },

    /**
     * 保存记录到本地
     */
    async saveHistory() {
        await AppDB.workRecords.clear();
        if (this.history.length > 0) {
            await AppDB.workRecords.bulkPut(this.history);
        }
        console.log('[WorkManager] 保存记录:', this.history.length);
    },

    /**
     * 绑定事件
     */
    bindEvents() {
        // 提现按钮
        const withdrawBtn = document.getElementById('work-withdraw-btn');
        if (withdrawBtn) {
            withdrawBtn.addEventListener('click', () => {
                vibrate();
                this.handleWithdraw();
            });
        }

        // 游戏卡片点击
        const gameCards = document.querySelectorAll('.game-card');
        gameCards.forEach(card => {
            card.addEventListener('click', () => {
                vibrate();
                const gameType = card.getAttribute('data-game');
                this.launchGame(gameType);
            });
        });
    },

    /**
     * 启动游戏
     */
    launchGame(gameType) {
        if (gameType === 'jump' && typeof JumpGame !== 'undefined') {
            JumpGame.show();
        } else if (gameType === 'more') {
            this.showToast('更多游戏敬请期待！');
        } else {
            this.showGameComingSoon(gameType);
        }
    },

    /**
     * 更新UI
     */
    updateUI() {
        // 更新余额显示
        const balanceElement = document.getElementById('work-balance');
        if (balanceElement) {
            balanceElement.textContent = this.balance.toFixed(2);
        }

        // 更新保底金额显示
        const minBalanceElement = document.getElementById('work-min-balance');
        if (minBalanceElement) {
            minBalanceElement.textContent = this.MIN_BALANCE.toFixed(2);
        }

        // 计算可提现金额
        const withdrawable = Math.max(0, this.balance - this.MIN_BALANCE);
        
        // 更新提现按钮状态
        const withdrawBtn = document.getElementById('work-withdraw-btn');
        if (withdrawBtn) {
            if (withdrawable <= 0) {
                withdrawBtn.disabled = true;
                withdrawBtn.textContent = '暂无可提现金额';
            } else {
                withdrawBtn.disabled = false;
                withdrawBtn.textContent = `提现 ¥${withdrawable.toFixed(2)} 到零钱`;
            }
        }

        // 更新打工记录列表
        this.updateHistoryList();
    },

    /**
     * 更新打工记录列表
     */
    updateHistoryList() {
        const listElement = document.getElementById('work-history-list');
        if (!listElement) return;

        if (this.history.length === 0) {
            listElement.innerHTML = '<div class="empty-hint">暂无打工记录</div>';
            return;
        }

        // 按时间倒序显示最近20条记录
        const recentHistory = this.history.slice(-20).reverse();
        
        listElement.innerHTML = recentHistory.map(record => {
            const isPositive = record.amount > 0;
            const isNegative = record.amount < 0;
            const amountClass = isPositive ? 'positive' : (isNegative ? 'negative' : 'neutral');
            const amountText = isPositive ? `+${record.amount.toFixed(2)}` : record.amount.toFixed(2);
            
            return `
                <div class="history-item">
                    <div class="history-info">
                        <div class="history-game">${record.gameName}</div>
                        <div class="history-time">${this.formatTime(record.timestamp)}</div>
                    </div>
                    <div class="history-amount ${amountClass}">${amountText}</div>
                </div>
            `;
        }).join('');
    },

    /**
     * 格式化时间
     */
    formatTime(timestamp) {
        const date = new Date(timestamp);
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000);

        if (date >= today) {
            return `今天 ${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
        } else if (date >= yesterday) {
            return `昨天 ${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
        } else {
            return `${date.getMonth() + 1}/${date.getDate()} ${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
        }
    },

    /**
     * 处理提现
     */
    async handleWithdraw() {
        // 计算可提现金额（保留保底金额）
        const withdrawable = this.balance - this.MIN_BALANCE;
        
        if (withdrawable <= 0) {
            this.showToast(`需保留¥${this.MIN_BALANCE}保底金额`);
            return;
        }

        // 确认提现
        if (!confirm(`确认将 ¥${withdrawable.toFixed(2)} 提现到微信零钱？\n（保留¥${this.MIN_BALANCE}保底金额）`)) {
            return;
        }

        // 调用微信钱包管理器更新余额
        if (typeof WalletManager !== 'undefined' && WalletManager.updateBalance) {
            // ✅ 修复：await 获取当前余额
            const currentWalletBalance = await WalletManager.getBalance();
            
            // ✅ 修复：累加到钱包（不是直接设置）
            const newWalletBalance = currentWalletBalance + withdrawable;
            await WalletManager.updateBalance(newWalletBalance);
            
            // 保存提现金额用于显示
            const withdrawnAmount = withdrawable;
            
            // 扣除提现金额（保留MIN_BALANCE）
            this.balance = this.MIN_BALANCE;
            await this.saveBalance();
            
            // 添加提现记录（负数表示支出）
            await this.addHistory({
                gameName: '提现到零钱',
                amount: -withdrawnAmount,
                timestamp: Date.now()
            });

            this.updateUI();
            // ✅ 修复：用保存的金额显示
            this.showToast(`成功提现 ¥${withdrawnAmount.toFixed(2)} 到零钱`);
            
            console.log('[WorkManager] 提现成功', {
                amount: withdrawnAmount,
                newWalletBalance: newWalletBalance
            });
        } else {
            console.error('[WorkManager] WalletManager 未定义');
            this.showToast('提现失败：系统错误');
        }
    },

    /**
     * 添加收益（游戏胜利时调用）
     * @param {number} amount - 收益金额
     * @param {string} gameName - 游戏名称
     */
    async addEarning(amount, gameName) {
        if (amount <= 0) return;

        this.balance += amount;
        await this.saveBalance();

        // 添加记录
        await this.addHistory({
            gameName: gameName,
            amount: amount,
            timestamp: Date.now()
        });

        this.updateUI();
        this.showToast(`获得收益 ¥${amount.toFixed(2)}`);
        
        console.log('[WorkManager] 添加收益', {
            gameName: gameName,
            amount: amount,
            newBalance: this.balance
        });
    },

    /**
     * 添加打工记录
     */
    async addHistory(record) {
        this.history.push(record);
        
        // 最多保存500条记录
        if (this.history.length > 500) {
            this.history = this.history.slice(-500);
        }
        
        await this.saveHistory();
    },

    // ===== 门票系统方法（供游戏调用）=====
    
    /**
     * 检查是否能进入游戏
     */
    canEnterGame(gameId) {
        const game = this.games[gameId];
        if (!game) return { ok: false, msg: '游戏不存在' };
        
        // 检查扣门票后是否低于保底
        if (this.balance - game.ticket < this.MIN_BALANCE) {
            return { 
                ok: false, 
                msg: `余额不足，扣除门票后不能低于¥${this.MIN_BALANCE}保底金额` 
            };
        }
        
        return { ok: true, ticket: game.ticket, game: game };
    },

    /**
     * 扣除门票（进入游戏时调用）
     */
    async deductTicket(gameId) {
        const game = this.games[gameId];
        if (!game) return false;
        
        this.balance -= game.ticket;
        await this.saveBalance();
        
        await this.addHistory({
            gameName: `${game.name} - 门票`,
            amount: -game.ticket,
            timestamp: Date.now()
        });
        
        this.updateUI();
        return true;
    },

    /**
     * 游戏胜利（返还门票+奖励）
     */
    async onGameWin(gameId, scoreMultiplier = 1) {
        const game = this.games[gameId];
        if (!game) return;
        
        // 胜利 = 返还门票 + 基础奖励 × 倍数
        const reward = game.ticket + Math.floor(game.baseReward * scoreMultiplier);
        
        this.balance += reward;
        await this.saveBalance();
        
        await this.addHistory({
            gameName: `${game.name} - 胜利`,
            amount: reward,
            timestamp: Date.now()
        });
        
        this.updateUI();
        this.showToast(`🎉 胜利！+¥${reward.toFixed(2)}`);
    },

    /**
     * 游戏失败（门票已扣，记录失败）
     */
    async onGameLose(gameId) {
        const game = this.games[gameId];
        if (!game) return;
        
        // 记录失败（显示扣除的门票金额）
        await this.addHistory({
            gameName: `${game.name} - 失败 (-¥${game.ticket})`,
            amount: 0,  // 门票已在进入时扣除，这里只做记录
            timestamp: Date.now()
        });
        
        this.updateUI();
        this.showToast(`游戏失败，损失门票 ¥${game.ticket}`);
    },

    // ===== 跳一跳专用结算方法 =====

    /**
     * 跳一跳单人模式结算
     * 奖励 = 返还门票 + 分数（永远有奖励）
     */
    async onJumpSoloEnd(score) {
        const game = this.games['jump'];
        const reward = game.ticket + score;
        
        this.balance += reward;
        await this.saveBalance();
        
        await this.addHistory({
            gameName: `跳一跳 - 单人`,
            amount: reward,
            timestamp: Date.now()
        });
        
        this.updateUI();
        return reward;
    },

    /**
     * 跳一跳PK模式结算
     * 胜利：返还门票 + 我的分数 + 对方分数×0.5
     * 失败：0（门票已扣，无返还）
     * 平局：返还门票
     */
    async onJumpPKEnd(myScore, opponentScore) {
        const game = this.games['jump'];
        let reward = 0;
        let resultText = '';
        
        if (myScore > opponentScore) {
            // 胜利
            reward = game.ticket + myScore + Math.floor(opponentScore * 0.5);
            resultText = '胜利';
        } else if (myScore === opponentScore) {
            // 平局 - 只返还门票
            reward = game.ticket;
            resultText = '平局';
        } else {
            // 失败 - 无奖励
            reward = 0;
            resultText = '失败';
        }
        
        if (reward > 0) {
            this.balance += reward;
            await this.saveBalance();
        }
        
        await this.addHistory({
            gameName: `跳一跳PK - ${resultText}`,
            amount: reward > 0 ? reward : -game.ticket,  // 失败显示负数
            timestamp: Date.now()
        });
        
        this.updateUI();
        return { reward, result: resultText };
    },

    /**
     * 显示游戏即将推出提示
     */
    showGameComingSoon(gameType) {
        const game = this.games[gameType];
        if (game) {
            this.showToast(`${game.name}功能即将推出，敬请期待！`);
        } else {
            this.showToast('该游戏功能即将推出，敬请期待！');
        }
    },

    /**
     * 显示提示消息（自实现Toast）
     */
    showToast(message) {
        // 移除已存在的toast
        const existingToast = document.querySelector('.work-toast');
        if (existingToast) {
            existingToast.remove();
        }
        
        const toast = document.createElement('div');
        toast.className = 'work-toast';
        toast.textContent = message;
        document.body.appendChild(toast);
        
        // 动画显示
        setTimeout(() => toast.classList.add('show'), 10);
        
        // 2秒后移除
        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => toast.remove(), 300);
        }, 2000);
    },

    /**
     * 清空所有数据（开发调试用）
     */
    async clearAll() {
        if (!confirm('确认清空所有打工数据？此操作不可恢复！')) {
            return;
        }

        this.balance = 0;
        this.history = [];
        
        await AppDB.appSettings.delete('work_balance');
        await AppDB.workRecords.clear();
        
        this.updateUI();
        this.showToast('已清空所有打工数据');
        
        console.log('[WorkManager] 清空所有数据');
    }
};

// 初始化
document.addEventListener('DOMContentLoaded', async () => {
    await WorkManager.init();
});
