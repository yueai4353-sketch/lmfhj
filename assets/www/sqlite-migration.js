/**
 * SQLite → IndexedDB (Dexie) 数据迁移脚本
 * 
 * 配合 SqliteMigration.java 使用。
 * Java 端逐表逐批读取旧 Capacitor SQLite 数据库，通过 evaluateJavascript 调用
 * 本脚本的回调方法，将数据写入对应的 Dexie store。
 * 
 * 三天后可安全删除此文件。
 * 删除后需同步从 index.html 中移除 <script src="sqlite-migration.js"> 标签
 * （如果没有该标签则无需操作，脚本不存在时 Java 端的调用会被 if(window._sqliteMigration) 守卫跳过）。
 */
(function() {
    'use strict';

    // 等待 DOM + Dexie 数据库全部就绪
    const waitForDBs = () => new Promise(async (resolve) => {
        // 等待 AppDB
        if (window.AppDBReady) {
            try { await window.AppDBReady; } catch(e) { console.warn('[Migration] AppDB ready failed:', e); }
        }
        // 等待 ChatDB
        if (window.ChatDBReady) {
            try { await window.ChatDBReady; } catch(e) { console.warn('[Migration] ChatDB ready failed:', e); }
        }
        // 等待 IFLineDB (可能尚未加载)
        if (window.IFLineDBReady) {
            try { await window.IFLineDBReady; } catch(e) { console.warn('[Migration] IFLineDB ready failed:', e); }
        }
        resolve();
    });

    // 保存 DB 就绪 Promise，所有写入操作必须先 await 此 Promise
    const dbReadyPromise = waitForDBs();

    // 迁移统计
    const stats = {
        startTime: 0,
        tablesProcessed: 0,
        recordsWritten: 0,
        errors: [],
        batchQueue: Promise.resolve() // 串行写入队列
    };

    /**
     * 获取目标 Dexie 数据库和 store
     * @param {string} target - 格式: "dbPrefix:storeName"
     * @returns {{ db: Dexie, store: Dexie.Table } | null}
     */
    function getTargetStore(target) {
        const [prefix, storeName] = target.split(':');
        
        let db;
        switch (prefix) {
            case 'app':
                db = window.AppDB || window.DexieAppDB;
                break;
            case 'chat':
                db = window.ChatDB || window.DexieChatDB;
                break;
            case 'ifline':
                db = window.IFLineDB || window.DexieIFLineDB;
                break;
            default:
                console.error('[Migration] 未知数据库前缀:', prefix);
                return null;
        }

        if (!db) {
            console.error('[Migration] 数据库未初始化:', prefix);
            return null;
        }

        const store = db[storeName];
        if (!store) {
            console.error('[Migration] Store 不存在:', target);
            return null;
        }

        return { db, store };
    }

    /**
     * 解码 Base64 数据
     */
    function decodeBase64(base64Str) {
        const bin = atob(base64Str);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
            bytes[i] = bin.charCodeAt(i);
        }
        return new TextDecoder().decode(bytes);
    }

    // ==================== 全局迁移对象 ====================

    window._sqliteMigration = {
        /**
         * Java 调用: 迁移开始
         */
        _onStart() {
            stats.startTime = Date.now();
            console.log('[Migration] ========== SQLite 数据迁移开始 ==========');
            
            // 显示迁移进度 UI
            showMigrationUI();
        },

        /**
         * Java 调用: 接收一批数据
         * @param {string} target - "dbPrefix:storeName"
         * @param {string} base64Data - Base64 编码的 JSON 数组
         * @param {number} totalCount - 该表总记录数
         */
        _onBatch(target, base64Data, totalCount) {
            // 加入串行队列，避免并发写入
            stats.batchQueue = stats.batchQueue.then(async () => {
                try {
                    // 确保数据库已就绪再写入
                    await dbReadyPromise;

                    const jsonStr = decodeBase64(base64Data);
                    const records = JSON.parse(jsonStr);
                    
                    if (!records || records.length === 0) return;

                    const targetInfo = getTargetStore(target);
                    if (!targetInfo) {
                        stats.errors.push({ target, error: 'Store not found' });
                        return;
                    }

                    // 批量写入 — 使用 bulkPut (upsert 模式，不会因重复 key 报错)
                    await targetInfo.store.bulkPut(records);
                    
                    stats.recordsWritten += records.length;
                    console.log(`[Migration] ${target}: +${records.length} 条 (总计 ${stats.recordsWritten})`);
                    
                    // 更新 UI
                    updateMigrationUI(target, records.length, totalCount);
                    
                } catch (e) {
                    console.error('[Migration] 批次写入失败:', target, e);
                    stats.errors.push({ target, error: e.message });
                }
            });
        },

        /**
         * Java 调用: 迁移完成
         */
        _onComplete(totalTables, totalRecords) {
            stats.batchQueue.then(() => {
                const elapsed = ((Date.now() - stats.startTime) / 1000).toFixed(1);
                console.log(`[Migration] ========== 迁移完成 ==========`);
                console.log(`[Migration] ${totalTables} 个表, ${totalRecords} 条记录, 耗时 ${elapsed}s`);
                
                if (stats.errors.length > 0) {
                    console.warn('[Migration] 部分表迁移出错:', stats.errors);
                }

                // 显示完成 UI
                showMigrationComplete(totalTables, totalRecords, elapsed);
            });
        },

        /**
         * Java 调用: 迁移出错
         */
        _onError(errorMessage) {
            console.error('[Migration] 迁移失败:', errorMessage);
            showMigrationError(errorMessage);
        }
    };

    // ==================== 迁移进度 UI ====================

    let migrationOverlay = null;
    let migrationProgress = null;
    let migrationStatus = null;

    function showMigrationUI() {
        migrationOverlay = document.createElement('div');
        migrationOverlay.id = 'sqlite-migration-overlay';
        migrationOverlay.style.cssText = `
            position: fixed; top: 0; left: 0; right: 0; bottom: 0;
            background: rgba(0,0,0,0.85); display: flex; flex-direction: column;
            justify-content: center; align-items: center; z-index: 999999;
            color: white; font-family: -apple-system, BlinkMacSystemFont, sans-serif;
        `;
        migrationOverlay.innerHTML = `
            <div style="font-size: 20px; margin-bottom: 20px;">📦 数据迁移中...</div>
            <div id="migration-status" style="font-size: 14px; opacity: 0.8; margin-bottom: 15px;">正在读取旧数据库...</div>
            <div style="width: 260px; height: 4px; background: rgba(255,255,255,0.2); border-radius: 2px; overflow: hidden;">
                <div id="migration-progress" style="width: 0%; height: 100%; background: #4CAF50; transition: width 0.3s;"></div>
            </div>
            <div style="font-size: 12px; opacity: 0.5; margin-top: 20px;">请勿关闭应用</div>
        `;
        document.body.appendChild(migrationOverlay);
        migrationProgress = document.getElementById('migration-progress');
        migrationStatus = document.getElementById('migration-status');
    }

    function updateMigrationUI(target, batchCount, totalCount) {
        if (migrationStatus) {
            const storeName = target.split(':')[1];
            migrationStatus.textContent = `正在迁移: ${storeName} (${stats.recordsWritten} 条)`;
        }
        // 进度条: 使用渐近函数 1 - e^(-x/500) 映射到 0~90%
        if (migrationProgress) {
            const pct = Math.min(90, Math.round((1 - Math.exp(-stats.recordsWritten / 500)) * 90));
            migrationProgress.style.width = pct + '%';
        }
    }

    function showMigrationComplete(tables, records, elapsed) {
        if (migrationOverlay) {
            migrationOverlay.innerHTML = `
                <div style="font-size: 24px; margin-bottom: 15px;">✅ 数据迁移完成</div>
                <div style="font-size: 14px; opacity: 0.8;">
                    已迁移 ${tables} 个数据表，共 ${records} 条记录<br>
                    耗时 ${elapsed} 秒
                </div>
                ${stats.errors.length > 0 ? `<div style="font-size: 12px; color: #FFB74D; margin-top: 10px;">${stats.errors.length} 个表迁移时出现警告</div>` : ''}
                <div style="margin-top: 25px; padding: 12px 30px; background: #4CAF50; border-radius: 8px; cursor: pointer; font-size: 16px;"
                     onclick="document.getElementById('sqlite-migration-overlay').remove()">
                    确定
                </div>
            `;
        }
    }

    function showMigrationError(errorMessage) {
        // 如果迁移 UI 尚未创建，先创建
        if (!migrationOverlay) {
            showMigrationUI();
        }
        migrationOverlay.innerHTML = `
            <div style="font-size: 24px; margin-bottom: 15px;">⚠️ 数据迁移出错</div>
            <div style="font-size: 14px; opacity: 0.8; max-width: 280px; text-align: center;">
                ${errorMessage}<br><br>
                已迁移的数据不受影响，未迁移的数据无法恢复。
            </div>
            <div style="margin-top: 25px; padding: 12px 30px; background: #FF5722; border-radius: 8px; cursor: pointer; font-size: 16px;"
                 onclick="document.getElementById('sqlite-migration-overlay').remove()">
                关闭
            </div>
        `;
    }

    // 迁移脚本需要等待数据库就绪后才能接收数据
    dbReadyPromise.then(() => {
        console.log('[Migration] Dexie 数据库已就绪，等待 Java 端发送迁移数据...');
    });

})();
