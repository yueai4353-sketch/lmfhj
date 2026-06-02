/**
 * AutoBackupManager - 自动备份系统
 * 
 * 设计原则:
 * - 仅 APK 环境生效 (NativeApp.isNative)
 * - 零影响主线程: 备份数据通过只读 toArray() 收集,写入在 Java 后台线程
 * - 空闲触发: 用户停止操作 5s 后自动备份
 * - 防频繁: 同一 session 首次空闲无条件备份,后续间隔 ≥ 10 分钟
 * - app-pause 额外尝试: 切后台时如果数据已变更且距上次 ≥ 1 分钟则备份
 * - 保留策略: 内部最多 3 个备份文件,公共 Downloads 固定 1 个 (覆盖)
 * - 恢复: 仅手动,用户在设置页点击按钮选择恢复
 */
const AutoBackupManager = {
    // 状态
    _dataChanged: false,       // 数据是否有变化
    _isBackingUp: false,       // 是否正在备份
    _lastBackupTime: 0,        // 上次备份完成时间戳
    _sessionFirstIdle: true,   // 本次 session 是否还没备份过
    _idleTimer: null,          // 空闲检测定时器
    _initialized: false,       // 是否已初始化

    // 常量
    IDLE_DELAY: 5000,          // 空闲等待时间 5s
    MIN_INTERVAL: 10 * 60 * 1000,  // 最小备份间隔 10 分钟
    PAUSE_MIN_INTERVAL: 60 * 1000, // app-pause 最小间隔 1 分钟
    MAX_INTERNAL_BACKUPS: 6,   // 内部最多保留 6 个备份

    /**
     * 初始化自动备份系统
     * 在 DOMContentLoaded 后调用
     */
    init() {
        // 仅 APK 环境
        if (!window.NativeApp || !NativeApp.isNative) {
            console.log('[AutoBackup] 非 APK 环境,跳过初始化');
            return;
        }

        if (this._initialized) return;
        this._initialized = true;

        this._hookDexieWrites();
        this._bindActivityEvents();
        this._bindIdleDetection();

        console.log('[AutoBackup] 初始化完成');
    },

    /**
     * 钩入 Dexie 写操作,检测数据变化
     * 使用 Dexie 的 creating/updating/deleting hooks
     */
    _hookDexieWrites() {
        const self = this;
        const markChanged = function() { self._dataChanged = true; };

        // 钩入所有数据库的所有表
        const databases = [];
        if (typeof AppDB !== 'undefined') databases.push(AppDB);
        if (typeof ChatDB !== 'undefined') databases.push(ChatDB);
        if (typeof IFLineDB !== 'undefined') databases.push(IFLineDB);

        for (const db of databases) {
            try {
                const tableNames = db.tables.map(t => t.name);
                for (const name of tableNames) {
                    const table = db[name];
                    if (table && table.hook) {
                        table.hook('creating', markChanged);
                        table.hook('updating', markChanged);
                        table.hook('deleting', markChanged);
                    }
                }
            } catch (e) {
                console.warn('[AutoBackup] hook 数据库失败:', e);
            }
        }

        console.log('[AutoBackup] Dexie hooks 绑定完成');
    },

    /**
     * 绑定应用生命周期事件
     */
    _bindActivityEvents() {
        // app-pause: 切后台时尝试备份
        window.addEventListener('app-pause', () => {
            this._onAppPause();
        });

        // app-resume: 重置 session 状态
        window.addEventListener('app-resume', () => {
            this._sessionFirstIdle = true;
        });
    },

    /**
     * 绑定用户活动检测 (空闲触发)
     */
    _bindIdleDetection() {
        const resetIdle = () => {
            this._resetIdleTimer();
        };

        // 监听用户交互事件 (touchstart + click 足够，不监听 touchmove 减少开销)
        document.addEventListener('touchstart', resetIdle, { passive: true });
        document.addEventListener('keydown', resetIdle, { passive: true });
        document.addEventListener('click', resetIdle, { passive: true });

        // 初始启动一次空闲计时
        this._resetIdleTimer();
    },

    /**
     * 重置空闲定时器
     */
    _resetIdleTimer() {
        if (this._idleTimer) {
            clearTimeout(this._idleTimer);
        }
        this._idleTimer = setTimeout(() => {
            this._onIdle();
        }, this.IDLE_DELAY);
    },

    /**
     * 空闲触发 - 用户 5s 无操作
     */
    _onIdle() {
        // 条件检查
        if (this._isBackingUp) return;
        if (!this._dataChanged) return;

        const now = Date.now();
        if (this._sessionFirstIdle) {
            // 本 session 首次空闲: 无条件备份
            this._sessionFirstIdle = false;
            this._doBackup('idle-first');
        } else if (now - this._lastBackupTime >= this.MIN_INTERVAL) {
            // 后续空闲: 间隔 ≥ 10 分钟
            this._doBackup('idle-interval');
        }
        // 否则不备份,等下次空闲
    },

    /**
     * app-pause 触发 - 切后台
     */
    _onAppPause() {
        if (this._isBackingUp) return;
        if (!this._dataChanged) return;

        const now = Date.now();
        if (now - this._lastBackupTime >= this.PAUSE_MIN_INTERVAL) {
            this._doBackup('pause');
        }
    },

    /**
     * 执行备份 - 核心方法
     * @param {string} trigger - 触发源 ('idle-first', 'idle-interval', 'pause')
     */
    async _doBackup(trigger) {
        if (this._isBackingUp) return;
        this._isBackingUp = true;
        this._dataChanged = false; // 先重置,备份期间新变化会重新标记

        const startTime = Date.now();
        console.log(`[AutoBackup] 开始备份 (触发: ${trigger})`);

        try {
            // === 阶段 1: 收集数据 (只读 toArray, 分表 yield) ===
            const backupData = {
                version: '2.0',
                timestamp: new Date().toISOString(),
                trigger: trigger,
                indexedDB: {},
                localStorage: {}
            };

            // AppDB 所有表
            const appDbTables = [
                'voiceCache',
                'contacts', 'personas', 'friendRequests', 'groupChats', 'contactTags',
                'moments', 'myMoments', 'contactMoments', 'momentsCover', 'momentGroups',
                'memories',
                'offlineMeetingStates',
                'contactSettings', 'contactAddresses',
                'pinnedChats', 'customEmojis', 'dreams',
                'wallet', 'bankCards',
                'likedPersonas', 'worldbooks', 'worldbookCategories',
                'esPosts', 'esAccounts', 'esNotifications', 'esMessages', 'esSubsections', 'esUsers',
                'appSettings',
                'weatherData', 'virtualCalendar', 'cssSchemes', 'noteWidgets',
                'workRecords', 'traces', 'monitorLists', 'bottles', 'phoneChecks',
                'dreamlandSessions', 'dreamlandSettings', 'dreamlandAssets', 'dreamlandPurchases',
                'gardenMessages', 'gardenSaves',
                'novels', 'novelSettings', 'videos', 'videoSettings', 'comics', 'comicSettings',
                // AI 日程系统
                'aiSchedules', 'scheduleApiConfig',
                // 查手机系统
                'phoneProfiles', 'phoneContacts', 'phoneChatLogs', 'phoneFinance',
                'phoneAlbum', 'phoneSearchHistory', 'phoneMemos', 'phoneCheckLogs',
                'phoneContent', 'phoneEvidence',
                // 关系网系统
                'relationships',
                // 桌宠系统
                'petModels', 'petChats', 'petMemories', 'petPresetMessages',
                // 衣帽间系统
                'wardrobeItems', 'wardrobeOutfits', 'wardrobeDaily', 'wardrobeTrash', 'wardrobeRoomLayout',
                // 监视机器人系统
                'spyRobots', 'spyReports', 'spyUpgrade',
                // 小说转发注入（v17）
                'novelForwards',
                // 感知刺激值引擎（v18）
                'stimulusStates',
                // 记忆系统五层架构（v19）
                'core_memories', 'semantic_memories', 'emotional_memories',
                'self_memories', 'emotional_baselines', 'consolidated_memories',
                // 共伴音乐系统（v20）
                'musics', 'musicPlaylists', 'musicSettings',
                // 线下背景音/白噪音（v21）
                'ambientSounds',
                // 情事了了 - 数字创作 HTML（v22）
                'qingshiProcessed', 'qingshiBooks', 'qingshiChapters', 'qingshiDesign', 'qingshiAnnotations',
                // 情事了了 - 邮件发送日志（v23 + v25 索引扩展）
                'qingshiEmailLog',
                // 情事了了 - 定时寄信（v24）
                'qingshiEmailSchedules',
                // 物欲系统（v26）
                'wuyuItems', 'wuyuActive',
                // char 相册系统（v27）
                'charAlbumCategories', 'charAlbumImages',
                // 宴卡 - HTML 游戏卡带库（v28）
                'cartGames',
                // 宴卡 - char 游戏行动/独白日志（v29）
                'cartGameLogs'
            ];

            // 简单让出主线程 (用于 GC 和内存增量释放)
            const yieldMain = () => new Promise(r => setTimeout(r, 0));

            for (const tableName of appDbTables) {
                if (typeof AppDB !== 'undefined' && AppDB[tableName]) {
                    try {
                        backupData.indexedDB[`AppDB_${tableName}`] = await AppDB[tableName].toArray();
                    } catch (e) {
                        console.warn(`[AutoBackup] 读取 ${tableName} 失败:`, e);
                    }
                }
                await yieldMain();
            }

            // ChatDB 消息
            if (typeof ChatDB !== 'undefined' && ChatDB.messages) {
                try {
                    backupData.indexedDB['ChatDB_messages'] = await ChatDB.messages.toArray();
                } catch (e) {
                    console.warn('[AutoBackup] 读取 ChatDB.messages 失败:', e);
                }
                await yieldMain();
            }

            // IFLineDB
            if (typeof IFLineDB !== 'undefined') {
                const iflineTables = ['messages', 'sessions', 'activeState'];
                for (const tableName of iflineTables) {
                    if (IFLineDB[tableName]) {
                        try {
                            backupData.indexedDB[`IFLineDB_${tableName}`] = await IFLineDB[tableName].toArray();
                        } catch (e) {
                            console.warn(`[AutoBackup] 读取 IFLineDB.${tableName} 失败:`, e);
                        }
                    }
                }
                await yieldMain();
            }

            // localStorage
            for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i);
                try {
                    backupData.localStorage[key] = localStorage.getItem(key);
                } catch (e) { /* 忽略 */ }
            }

            // === 阶段 2+3: 分块序列化 + 分块写入 ===
            await yieldMain();

            // 空数据保护：所有 IndexedDB 表无任何记录时跳过备份，
            // 防止强清/数据丢失后用空备份覆盖掉有效旧备份（私有 6 份 + 公有 2 份）
            let totalRecords = 0;
            for (const tableKey of Object.keys(backupData.indexedDB)) {
                const tableVal = backupData.indexedDB[tableKey];
                if (Array.isArray(tableVal)) totalRecords += tableVal.length;
            }
            if (totalRecords === 0) {
                console.warn('[AutoBackup] 数据为空 (0 条记录)，跳过本次备份以保护旧备份');
                return;
            }

            const now = new Date();
            const pad = (n) => String(n).padStart(2, '0');
            const filename = `auto-backup-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.json`;

            // 打开文件句柄
            if (!NativeApp.openBackupFile(filename)) {
                throw new Error('无法打开备份文件');
            }

            let totalChars = 0;
            const CHUNK_SIZE = 256 * 1024; // 256KB per JNI call

            // 发送一块数据 + yield 让出主线程 (防止连续 JNI 调用阻塞渲染)
            const sendChunk = async (str) => {
                if (!NativeApp.writeBackupChunk(str)) {
                    throw new Error('writeBackupChunk 失败');
                }
                totalChars += str.length;
                await yieldMain();
            };

            try {
                // 写 JSON 头部
                const header = '{"version":"2.0","timestamp":' + JSON.stringify(backupData.timestamp) + ',"trigger":' + JSON.stringify(trigger) + ',"indexedDB":{';
                await sendChunk(header);

                // 逐表序列化 + 分块写入
                const dbKeys = Object.keys(backupData.indexedDB);
                for (let k = 0; k < dbKeys.length; k++) {
                    const key = dbKeys[k];
                    const tableData = backupData.indexedDB[key];

                    // 键名前缀 (很小，和首个数据块合并发送，减少 JNI 次数)
                    const prefix = (k > 0 ? ',' : '') + JSON.stringify(key) + ':';

                    if (Array.isArray(tableData)) {
                        // 数组: 逐条 stringify，避免整表序列化阻塞主线程
                        let buf = prefix + '[';
                        for (let j = 0; j < tableData.length; j++) {
                            const itemStr = (j > 0 ? ',' : '') + JSON.stringify(tableData[j]);
                            buf += itemStr;
                            while (buf.length >= CHUNK_SIZE) {
                                await sendChunk(buf.substring(0, CHUNK_SIZE));
                                buf = buf.substring(CHUNK_SIZE);
                            }
                            // 每 200 条 yield 一次 (防止 stringify 循环占用 CPU 过久)
                            if (j % 200 === 199) await yieldMain();
                        }
                        buf += ']';
                        if (buf.length > 0) await sendChunk(buf);
                    } else {
                        // 非数组 (对象/基本类型): 直接 stringify，通常很小
                        const valueStr = prefix + JSON.stringify(tableData);
                        for (let i = 0; i < valueStr.length; i += CHUNK_SIZE) {
                            await sendChunk(valueStr.substring(i, Math.min(i + CHUNK_SIZE, valueStr.length)));
                        }
                    }

                    // 释放已写入表的内存
                    delete backupData.indexedDB[key];
                }

                // 写 localStorage 部分 (逐条序列化)
                await sendChunk('},"localStorage":{');
                const lsKeys = Object.keys(backupData.localStorage);
                let lsBuf = '';
                for (let m = 0; m < lsKeys.length; m++) {
                    const lk = lsKeys[m];
                    const entry = (m > 0 ? ',' : '') + JSON.stringify(lk) + ':' + JSON.stringify(backupData.localStorage[lk]);
                    lsBuf += entry;
                    while (lsBuf.length >= CHUNK_SIZE) {
                        await sendChunk(lsBuf.substring(0, CHUNK_SIZE));
                        lsBuf = lsBuf.substring(CHUNK_SIZE);
                    }
                }
                lsBuf += '}';
                if (lsBuf.length > 0) await sendChunk(lsBuf);

                // 写 JSON 尾部
                await sendChunk('}');

                // 关闭文件 (flush + 后台拷到公共 Downloads)
                if (!NativeApp.closeBackupFile()) {
                    throw new Error('closeBackupFile 失败');
                }
            } catch (writeErr) {
                try { NativeApp.closeBackupFile(); } catch (_) {}
                throw writeErr;
            }

            // === 阶段 4: 清理旧备份 ===
            this._cleanOldBackups();

            this._lastBackupTime = Date.now();
            const elapsed = Date.now() - startTime;
            const sizeMB = (totalChars / 1024 / 1024).toFixed(2);
            console.log(`[AutoBackup] 备份完成: ${filename} (${sizeMB}MB, 耗时 ${elapsed}ms)`);

        } catch (e) {
            console.error('[AutoBackup] 备份失败:', e);
            // 备份失败,重新标记数据已变化,下次重试
            this._dataChanged = true;
        } finally {
            this._isBackingUp = false;
        }
    },

    /**
     * 清理旧备份,保留最新 MAX_INTERNAL_BACKUPS 个
     */
    _cleanOldBackups() {
        try {
            const backups = NativeApp.listAutoBackups();
            if (!backups || backups.length <= this.MAX_INTERNAL_BACKUPS) return;

            // 按时间降序排序 (最新的在前)
            backups.sort((a, b) => b.lastModified - a.lastModified);

            // 删除多余的
            for (let i = this.MAX_INTERNAL_BACKUPS; i < backups.length; i++) {
                NativeApp.deleteAutoBackup(backups[i].name);
                console.log(`[AutoBackup] 删除旧备份: ${backups[i].name}`);
            }
        } catch (e) {
            console.warn('[AutoBackup] 清理旧备份失败:', e);
        }
    },

    // ==================== 恢复功能 ====================

    /**
     * 显示恢复选择 UI
     * 由设置页"恢复自动备份"按钮触发
     */
    async showRestoreUI() {
        if (!NativeApp.isNative) {
            alert('此功能仅在 APK 版本中可用');
            return;
        }

        const backups = NativeApp.listAutoBackups();
        if (!backups || backups.length === 0) {
            alert('没有找到自动备份文件');
            return;
        }

        // 按时间降序
        backups.sort((a, b) => b.lastModified - a.lastModified);

        // 构建选择列表
        let html = '<div style="max-height:60vh;overflow-y:auto;">';
        html += '<p style="margin:0 0 12px;color:#666;font-size:13px;">选择要恢复的备份文件。恢复将覆盖当前所有数据，请谨慎操作。</p>';

        for (let i = 0; i < backups.length; i++) {
            const b = backups[i];
            const date = new Date(b.lastModified);
            const dateStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
            const sizeMB = (b.size / 1024 / 1024).toFixed(2);

            html += `<div class="auto-backup-item" data-filename="${b.name}" style="
                padding: 12px;
                margin-bottom: 8px;
                background: #f8f8f8;
                border-radius: 10px;
                border: 1px solid #e0e0e0;
                cursor: pointer;
                -webkit-tap-highlight-color: transparent;
            ">
                <div style="font-size:14px;font-weight:500;color:#333;">${dateStr}</div>
                <div style="font-size:12px;color:#999;margin-top:4px;">${sizeMB} MB · ${b.name}</div>
            </div>`;
        }
        html += '</div>';

        // 使用全局弹窗系统（如果存在），否则用简易弹窗
        this._showRestoreDialog(html, backups);
    },

    /**
     * 显示恢复确认弹窗
     */
    _showRestoreDialog(contentHtml, backups) {
        // 创建遮罩
        const overlay = document.createElement('div');
        overlay.id = 'auto-backup-restore-overlay';
        overlay.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.5);z-index:99999;display:flex;align-items:center;justify-content:center;';

        const dialog = document.createElement('div');
        dialog.style.cssText = 'background:white;border-radius:14px;padding:20px;width:85%;max-width:360px;box-shadow:0 8px 32px rgba(0,0,0,0.3);';

        dialog.innerHTML = `
            <h3 style="margin:0 0 12px;font-size:17px;text-align:center;">恢复自动备份</h3>
            ${contentHtml}
            <button id="auto-backup-cancel-btn" style="
                width:100%;
                padding:12px;
                margin-top:12px;
                background:#f0f0f0;
                border:none;
                border-radius:10px;
                font-size:15px;
                color:#333;
                cursor:pointer;
            ">取消</button>
        `;

        overlay.appendChild(dialog);
        document.body.appendChild(overlay);

        // 取消按钮
        document.getElementById('auto-backup-cancel-btn').addEventListener('click', () => {
            overlay.remove();
        });

        // 点击遮罩关闭
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) overlay.remove();
        });

        // 备份项点击
        dialog.querySelectorAll('.auto-backup-item').forEach(item => {
            item.addEventListener('click', () => {
                const filename = item.dataset.filename;
                overlay.remove();
                this._confirmAndRestore(filename);
            });
        });
    },

    /**
     * 二次确认并执行恢复
     */
    async _confirmAndRestore(filename) {
        const confirmed = confirm(`确定要恢复备份 "${filename}" 吗？\n\n⚠️ 这将覆盖当前所有数据！\n恢复后页面将自动刷新。`);
        if (!confirmed) return;

        // 显示进度
        const overlay = document.createElement('div');
        overlay.id = 'auto-backup-restore-progress';
        overlay.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.7);z-index:99999;display:flex;align-items:center;justify-content:center;';
        overlay.innerHTML = `
            <div style="background:white;border-radius:14px;padding:30px;text-align:center;width:80%;max-width:300px;">
                <div style="font-size:16px;font-weight:600;margin-bottom:16px;">正在恢复数据...</div>
                <div id="auto-backup-restore-status" style="font-size:13px;color:#666;">读取备份文件...</div>
                <div style="margin-top:16px;height:4px;background:#e0e0e0;border-radius:2px;overflow:hidden;">
                    <div id="auto-backup-restore-bar" style="height:100%;background:#07c160;width:0%;transition:width 0.3s;border-radius:2px;"></div>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);

        const statusEl = document.getElementById('auto-backup-restore-status');
        const barEl = document.getElementById('auto-backup-restore-bar');

        try {
            // 暂停自动备份
            this._isBackingUp = true;

            // 读取文件
            statusEl.textContent = '读取备份文件...';
            barEl.style.width = '5%';
            await new Promise(r => setTimeout(r, 50));

            const content = NativeApp.readAutoBackup(filename);
            if (!content) {
                throw new Error('无法读取备份文件');
            }

            barEl.style.width = '10%';
            statusEl.textContent = '解析数据...';
            await new Promise(r => setTimeout(r, 50));

            const data = JSON.parse(content);
            if (!data || !data.indexedDB) {
                throw new Error('备份数据格式无效');
            }

            // 恢复 localStorage
            barEl.style.width = '15%';
            statusEl.textContent = '恢复设置数据...';
            await new Promise(r => setTimeout(r, 50));

            if (data.localStorage) {
                // 保留部分关键设置不覆盖 (API key 等)
                const preserveKeys = ['ai-api-key', 'ai-base-url', 'ai-model-name'];
                const preserved = {};
                for (const k of preserveKeys) {
                    const v = localStorage.getItem(k);
                    if (v !== null) preserved[k] = v;
                }

                localStorage.clear();
                for (const [key, value] of Object.entries(data.localStorage)) {
                    try {
                        localStorage.setItem(key, value);
                    } catch (e) { /* 忽略 */ }
                }

                // 恢复保留的设置
                for (const [k, v] of Object.entries(preserved)) {
                    localStorage.setItem(k, v);
                }
            }

            // 使用 DataImportExport.importV2Data 恢复 IndexedDB
            barEl.style.width = '20%';
            statusEl.textContent = '恢复数据库...';

            if (typeof SettingsManager !== 'undefined' && SettingsManager.importV2Data) {
                await SettingsManager.importV2Data(data, (progress) => {
                    const pct = 20 + Math.round(progress * 75);
                    barEl.style.width = pct + '%';
                    if (progress < 0.3) {
                        statusEl.textContent = '恢复联系人和设置...';
                    } else if (progress < 0.95) {
                        statusEl.textContent = '恢复聊天消息...';
                    } else {
                        statusEl.textContent = '完成中...';
                    }
                });
            } else {
                throw new Error('导入功能不可用');
            }

            barEl.style.width = '100%';
            statusEl.textContent = '恢复完成，即将刷新...';
            await new Promise(r => setTimeout(r, 800));

            // 刷新页面
            location.reload();

        } catch (e) {
            console.error('[AutoBackup] 恢复失败:', e);
            overlay.remove();
            this._isBackingUp = false;
            alert('恢复失败: ' + e.message);
        }
    }
};

// DOMContentLoaded 后自动初始化
document.addEventListener('DOMContentLoaded', () => {
    // 延迟初始化,等其他模块加载完
    setTimeout(() => {
        AutoBackupManager.init();
    }, 3000);
});
