/**
 * BackupCore - 手动导出/导入备份核心
 *
 * 用途：仅供 script.js SettingsManager 的 exportData / importData 调用
 * 隔离：auto-backup.js / web-backup.js 完全不调用本模块（保持各自独立路径）
 *
 * Sink 接口：{ open(), write(chunk), close() } → 返回 boolean 或 Promise<boolean>
 *
 * 表名清单同步要求：APPDB_TABLES 在 auto-backup.js、web-backup.js、
 *   script.js (importV2Data、clearAllDataSilent) 中各有副本，新增表请同步全部位置。
 */
const BackupCore = {

    APPDB_TABLES: [
        // 语音缓存
        'voiceCache',
        // 微信 - 联系人与社交
        'contacts', 'personas', 'friendRequests', 'groupChats', 'contactTags',
        // 微信 - 朋友圈
        'moments', 'myMoments', 'contactMoments', 'momentsCover', 'momentGroups',
        // 微信 - 记忆系统
        'memories',
        // 微信 - 线下见面
        'offlineMeetingStates',
        // 微信 - 联系人配置
        'contactSettings', 'contactAddresses',
        // 微信 - 其他数据
        'pinnedChats', 'customEmojis', 'dreams',
        // 钱包
        'wallet', 'bankCards',
        // meet.js - 人设系统
        'likedPersonas', 'worldbooks', 'worldbookCategories',
        // 无尽夏（社交论坛）
        'esPosts', 'esAccounts', 'esNotifications', 'esMessages', 'esSubsections', 'esUsers',
        // 全局配置
        'appSettings',
        // 系统设置
        'weatherData', 'virtualCalendar', 'cssSchemes', 'noteWidgets',
        // 其他应用
        'workRecords', 'traces', 'monitorLists', 'bottles', 'phoneChecks',
        // 眠梦（助眠系统）
        'dreamlandSessions', 'dreamlandSettings', 'dreamlandAssets', 'dreamlandPurchases',
        // 云栖（家园系统）
        'gardenMessages', 'gardenSaves',
        // 本地媒体系统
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
    ],

    IFLINEDB_TABLES: ['messages', 'sessions', 'activeState'],

    CHUNK_SIZE: 256 * 1024,

    _yieldMain() {
        return new Promise(r => setTimeout(r, 0));
    },

    /**
     * 仅收集 localStorage（小数据，一次性，≤10MB 安全）
     * indexedDB 不在此收集——由 streamWrite 主键分页游标边读边写，避免整库入内存 OOM
     */
    collectLocalStorage() {
        const ls = {};
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k === null) continue;
            try {
                const v = localStorage.getItem(k);
                if (v !== null) ls[k] = v;
            } catch (e) { /* 忽略损坏 */ }
        }
        return ls;
    },

    /**
     * 写一条记录（统一单字段游标分支与复合主键全量分支）
     * 超大单条不并入反复 substring 的 buf（O(n²)），先 flush 累积 buf，
     * 再对大串用 index 滑窗 slice（O(n)），防 CPU 卡死 / iOS watchdog 杀页
     * ctx: { firstItem:boolean, buf:string }
     */
    async _writeOneRecord(rec, ctx, writeChunk, CHUNK_SIZE) {
        const recStr = JSON.stringify(rec);
        const sep = ctx.firstItem ? '' : ',';
        ctx.firstItem = false;

        if (recStr.length >= CHUNK_SIZE) {
            ctx.buf += sep;
            if (ctx.buf.length > 0) { await writeChunk(ctx.buf); ctx.buf = ''; }
            for (let p = 0; p < recStr.length; p += CHUNK_SIZE) {
                await writeChunk(recStr.slice(p, p + CHUNK_SIZE));
            }
            return recStr.length;  // X8: 返回本条大小供自适应批；裸 return 会致 NaN→limit(NaN)
        }

        ctx.buf += sep + recStr;
        while (ctx.buf.length >= CHUNK_SIZE) {
            await writeChunk(ctx.buf.substring(0, CHUNK_SIZE));
            ctx.buf = ctx.buf.substring(CHUNK_SIZE);
        }
        return recStr.length;  // X8: 末尾同样返回，否则 batchBytes 累加 undefined→NaN
    },

    /**
     * 主键分页游标流式导出（边读边写，整库不入内存，根治大库 RenderProcessGone）
     * @param {{open,write,close}} sink
     * @param {{localStorage?:Object, trigger?:string, onProgress?:Function, chunkSize?:number}} opts
     *
     * 设计要点：
     * - 每批 where(':id').above(lastKey).limit(dynLimit) 独立短事务，瞬间完成即提交，
     *   dynLimit 按上批实测均值自适应（首批=1 探测，防大体积表首批 toArray 即爆 OOM）；
     *   耗时 writeChunk 在事务【间隙】，规避长事务游标的 IDB TransactionInactiveError
     * - 仅"空批"终止（禁 batch.length<M 提前 break，防并发删除漏数据）
     * - 复合主键表(仅 novelForwards)走全量 toArray 兜底（语义小表）
     * - 表级 finally 在 prefixWritten 时强制闭合 ']'，防半张表导致整备份 JSON 损坏
     * - writeChunk(sink) 致命错误打 __sinkFatal 冒泡触发整体回退；表数据错误局部降级
     * - 输出 JSON 字节与旧 streamWrite 完全一致，导入侧零回归
     */
    async streamWrite(sink, opts) {
        opts = opts || {};
        const CHUNK_SIZE = opts.chunkSize || this.CHUNK_SIZE;
        const trigger = opts.trigger || 'manual';
        const onProgress = opts.onProgress;
        const lsData = opts.localStorage || {};

        const openOk = await Promise.resolve(sink.open());
        if (openOk === false) throw new Error('sink.open 失败');

        // chunk 边界保护：streamWrite 按 UTF-16 码元切块，可能切断 surrogate pair；
        // 各 sink 逐 chunk 编码会把孤立 surrogate 编成非法 UTF-8(WTF-8) → 文件损坏。
        // 末尾孤立 high surrogate 留到下一 chunk 与 low 配对，保证每次 sink.write 的字符完整。
        let pendingSurrogate = '';
        // sink 写入失败 → 打 __sinkFatal，与"表数据读取错误"区分（修正 M）
        const writeChunk = async (str) => {
            if (pendingSurrogate) { str = pendingSurrogate + str; pendingSurrogate = ''; }
            if (str.length > 0) {
                const lastCode = str.charCodeAt(str.length - 1);
                if (lastCode >= 0xD800 && lastCode <= 0xDBFF) {  // 末尾孤立 high surrogate
                    pendingSurrogate = str.slice(-1);
                    str = str.slice(0, -1);
                }
            }
            if (str.length === 0) return;  // 整块只剩半个 surrogate，全留到下次
            let r;
            try {
                r = await Promise.resolve(sink.write(str));
            } catch (e) {
                if (e) e.__sinkFatal = true;
                throw e;
            }
            if (r === false) {
                const e = new Error('sink.write 失败');
                e.__sinkFatal = true;
                throw e;
            }
            await this._yieldMain();
        };

        // 待导出表清单（命名/顺序与旧 collectAllData 填充一致 → JSON 字节一致）
        const targets = [];
        for (const t of this.APPDB_TABLES) {
            if (typeof AppDB !== 'undefined' && AppDB[t]) {
                targets.push({ table: AppDB[t], jsonKey: 'AppDB_' + t });
            }
        }
        if (typeof ChatDB !== 'undefined' && ChatDB.messages) {
            targets.push({ table: ChatDB.messages, jsonKey: 'ChatDB_messages' });
        }
        if (typeof IFLineDB !== 'undefined') {
            for (const t of this.IFLINEDB_TABLES) {
                if (IFLineDB[t]) targets.push({ table: IFLineDB[t], jsonKey: 'IFLineDB_' + t });
            }
        }

        // 预 count：建 map（count 失败的表不入 → 等同跳过/表不存在），同时求进度分母（修正 H+J 整合）
        const countMap = new Map();
        let totalRecords = 0;
        for (const tg of targets) {
            try {
                const c = await tg.table.count();
                countMap.set(tg.jsonKey, c);
                totalRecords += c;
            } catch (e) {
                console.warn('[BackupCore] count 失败，跳过表 ' + tg.jsonKey + ':', e);
            }
        }
        if (totalRecords < 1) totalRecords = 1;  // 防除零

        let writtenRecords = 0;
        const reportProgress = () => {
            if (onProgress) onProgress(Math.min(0.95, writtenRecords / totalRecords));
        };

        try {
            // JSON 头部（逐字节复刻旧 streamWrite）
            const header = '{"version":"2.0"'
                + ',"timestamp":' + JSON.stringify(new Date().toISOString())
                + ',"trigger":' + JSON.stringify(trigger)
                + ',"indexedDB":{';
            await writeChunk(header);

            let firstTable = true;  // 等价旧逻辑的 k>0：首个实际写出的表前无逗号

            for (const tg of targets) {
                if (!countMap.has(tg.jsonKey)) continue;  // 修正 H：count 失败的表不写 key

                const table = tg.table;
                const prefix = (firstTable ? '' : ',') + JSON.stringify(tg.jsonKey) + ':[';
                let prefixWritten = false;
                const ctx = { firstItem: true, buf: '' };

                try {
                    await writeChunk(prefix);
                    prefixWritten = true;
                    firstTable = false;

                    const pk = table.schema.primKey.keyPath;

                    if (Array.isArray(pk)) {
                        // 复合主键（仅 novelForwards）：语义小表，全量 toArray 兜底
                        const arr = await table.toArray();
                        for (let i = 0; i < arr.length; i++) {
                            await this._writeOneRecord(arr[i], ctx, writeChunk, CHUNK_SIZE);
                            arr[i] = null;
                            writtenRecords++;
                            if (i % 50 === 49) { await this._yieldMain(); reportProgress(); }
                        }
                    } else {
                        // 单字段主键：主键分页游标，每批独立短事务
                        // 批大小按上一批实测均值自适应（按 recStr.length 估算，非精确字节，
                        // 目标 ~4M 码元；base64 ASCII 1码元≈1字节，JS 字符串 UTF-16 实际内存更紧→偏保守）
                        // 首批 limit=1：单条体积未知时唯一安全探测值（防 comics 单条~50MB 首批 toArray 即爆）
                        let lastKey = null;
                        let dynLimit = 1;
                        while (true) {
                            const coll = (lastKey === null)
                                ? table.orderBy(':id').limit(dynLimit)
                                : table.where(':id').above(lastKey).limit(dynLimit);
                            const batch = await coll.toArray();
                            if (batch.length === 0) break;  // 修正 A：仅空批终止（防并发删除漏数据）

                            const lastIdx = batch.length - 1;
                            let batchBytes = 0;
                            for (let i = 0; i < batch.length; i++) {
                                batchBytes += await this._writeOneRecord(batch[i], ctx, writeChunk, CHUNK_SIZE);
                                writtenRecords++;
                                // X2：即时释放已处理记录降峰值；末条暂留供下方取 lastKey（否则漏数据）
                                if (i < lastIdx) batch[i] = null;
                                if (i % 50 === 49) await this._yieldMain();
                            }
                            const lastRec = batch[lastIdx];
                            const newKey = lastRec ? lastRec[pk] : undefined;
                            batch[lastIdx] = null;
                            reportProgress();
                            if (newKey === undefined || newKey === null) break;  // 修正 I
                            lastKey = newKey;
                            // 自适应下批；X9：Number.isFinite 兜底（clamp 挡不住 NaN：Math.max(1,NaN)=NaN）
                            const avg = batchBytes / batch.length;  // batch.length 置 null 后不变，≥1 不除零
                            const nx = Math.round((4 * 1024 * 1024) / Math.max(1, avg));
                            dynLimit = (Number.isFinite(nx) && nx >= 1) ? Math.min(200, nx) : 1;
                        }
                    }

                    if (ctx.buf.length > 0) { await writeChunk(ctx.buf); ctx.buf = ''; }
                } catch (e) {
                    if (e && e.__sinkFatal) throw e;  // 修正 M：sink 致命错误冒泡 → 整体回退
                    console.warn('[BackupCore] 表 ' + tg.jsonKey + ' 读取失败，保留已读部分:', e);
                } finally {
                    // 修正 G+N：仅写过 prefix 才闭合 ]；闭合自身失败吞掉（让 catch 的 __sinkFatal 冒泡）
                    if (prefixWritten) {
                        try {
                            if (ctx.buf.length > 0) { await writeChunk(ctx.buf); ctx.buf = ''; }
                            await writeChunk(']');
                        } catch (ce) { /* sink 已坏，整体回退会重来 */ }
                    }
                }
            }

            // localStorage 段（逐字节复刻旧 streamWrite）
            await writeChunk('},"localStorage":{');
            const lsKeys = Object.keys(lsData);
            let lsBuf = '';
            for (let m = 0; m < lsKeys.length; m++) {
                const lk = lsKeys[m];
                lsBuf += (m > 0 ? ',' : '') + JSON.stringify(lk) + ':' + JSON.stringify(lsData[lk]);
                while (lsBuf.length >= CHUNK_SIZE) {
                    await writeChunk(lsBuf.substring(0, CHUNK_SIZE));
                    lsBuf = lsBuf.substring(CHUNK_SIZE);
                }
            }
            lsBuf += '}';
            if (lsBuf.length > 0) await writeChunk(lsBuf);

            // JSON 尾部（复刻旧 streamWrite）
            await writeChunk('}');
            // 防御：完整 JSON 以 } 结尾，pendingSurrogate 必空；极端损坏数据兜底
            if (pendingSurrogate) {
                try { await Promise.resolve(sink.write(pendingSurrogate)); } catch (_) {}
                pendingSurrogate = '';
            }

            const closeOk = await Promise.resolve(sink.close(true));   // 正常：交付文件
            if (closeOk === false) throw new Error('sink.close 失败');
            if (onProgress) onProgress(1);
        } catch (e) {
            // 失败时 close(false)：仅释放资源，不交付不完整/损坏的文件
            try { await Promise.resolve(sink.close(false)); } catch (_) {}
            throw e;
        }
    },

    // ===== Sinks =====

    /** APK Sink：通过 NativeApp 桥接写 Downloads 目录 */
    createAPKSink(filename) {
        return {
            open() { return NativeApp.openExportFile(filename); },
            write(chunk) { return NativeApp.writeExportChunk(chunk); },
            close() { return NativeApp.closeExportFile(); }
        };
    },

    /**
     * Web Sink（流式）：通过 Service Worker 流式下载，无大小限制
     * 内部用 fetch-ok ack 握手机制，确认 SW 真的拦截了请求，否则返回 false 让上层 fallback Blob
     */
    createWebStreamSink(filename) {
        let streamId = null;
        let iframe = null;
        let sw = null;
        let opened = false;
        let messageHandler = null;

        const cleanup = () => {
            if (messageHandler) {
                try { navigator.serviceWorker.removeEventListener('message', messageHandler); } catch (_) {}
                messageHandler = null;
            }
            if (iframe && iframe.parentNode) {
                try { iframe.parentNode.removeChild(iframe); } catch (_) {}
            }
            iframe = null;
        };

        return {
            async open() {
                if (!navigator.serviceWorker || !navigator.serviceWorker.controller) {
                    return false;
                }
                try {
                    const reg = await navigator.serviceWorker.ready;
                    sw = reg.active || navigator.serviceWorker.controller;
                    if (!sw) return false;

                    // 前置 fetch 探测：确认 SW(v9+) 真的拦截 /__phone_export__/
                    // 用 fetch（数据请求，永不触发下载）；旧 SW/网络返回 HTML 也只是字符串，
                    // 据此判断是否安全创建 iframe，从根杜绝 .json.html
                    let swIntercepts = false;
                    try {
                        const ac = new AbortController();
                        const probeTimer = setTimeout(() => ac.abort(), 3000);
                        try {
                            const probeResp = await fetch('/__phone_export__/__probe__', {
                                cache: 'no-store',
                                signal: ac.signal
                            });
                            if (probeResp && probeResp.ok) {
                                const txt = await probeResp.text();
                                swIntercepts = (txt.trim() === 'SW_PHONE_EXPORT_OK');
                            }
                        } finally {
                            clearTimeout(probeTimer);
                        }
                    } catch (e) {
                        swIntercepts = false;
                    }
                    if (!swIntercepts) {
                        console.warn('[BackupCore] SW 未拦截导出路径（可能旧 SW 未升级），回退 Blob');
                        return false;  // 未创建任何 iframe，杜绝 .json.html
                    }

                    streamId = 'exp_' + Date.now() + '_' + Math.random().toString(36).substr(2, 8);

                    // 监听 SW 的 fetch-ok 确认（证明 SW 真正拦截了 fetch）
                    const fetchOkPromise = new Promise((resolve) => {
                        messageHandler = (event) => {
                            const d = event.data;
                            if (d && d.type === 'phone-export-fetch-ok' && d.id === streamId) {
                                resolve(true);
                            }
                        };
                        navigator.serviceWorker.addEventListener('message', messageHandler);
                        setTimeout(() => resolve(false), 2000);
                    });

                    // 1. 通知 SW 准备接收
                    sw.postMessage({ type: 'phone-export-start', id: streamId, filename: filename });

                    // 2. 等 SW 处理 message
                    await new Promise(r => setTimeout(r, 50));

                    // 3. 触发"下载"：iframe 加载特殊 URL，SW 拦截并返回流式 Response
                    iframe = document.createElement('iframe');
                    iframe.style.display = 'none';
                    iframe.src = '/__phone_export__/' + encodeURIComponent(streamId)
                        + '/' + encodeURIComponent(filename);
                    document.body.appendChild(iframe);

                    // 4. 等待 SW 确认拦截
                    const fetchOk = await fetchOkPromise;
                    if (messageHandler) {
                        navigator.serviceWorker.removeEventListener('message', messageHandler);
                        messageHandler = null;
                    }

                    if (!fetchOk) {
                        // 前置探测已确认 SW(v9) 拦截，iframe 必走 SW attachment 流（非 HTML）；
                        // ack 未达仅说明确认慢，postMessage 保序 + sw.js pendingChunks 容错
                        // 保证 chunk 不丢。继续流式（不 cleanup/不回退，避免中断下载产生废文件）
                        console.warn('[BackupCore] 未及时收到 stream ack，但探测已确认 SW 拦截，继续流式');
                    }

                    opened = true;
                    return true;
                } catch (e) {
                    console.warn('[BackupCore] WebStreamSink.open 失败:', e);
                    cleanup();
                    return false;
                }
            },
            write(chunk) {
                if (!opened || !sw || !streamId) return false;
                try {
                    sw.postMessage({ type: 'phone-export-chunk', id: streamId, chunk: chunk });
                    return true;
                } catch (e) {
                    console.warn('[BackupCore] WebStreamSink.write 失败:', e);
                    return false;
                }
            },
            close(success) {
                // success 才发 end 让浏览器完成下载；失败则不发 end + 立即移除 iframe
                // 中断 fetch（SW cancel 清理 entry），浏览器下载失败而非"假完成"交付损坏文件
                if (success && opened && sw && streamId) {
                    try {
                        sw.postMessage({ type: 'phone-export-end', id: streamId });
                    } catch (_) {}
                }
                if (iframe) {
                    const el = iframe;
                    iframe = null;
                    setTimeout(() => {
                        if (el.parentNode) el.parentNode.removeChild(el);
                    }, success ? 5000 : 0);
                }
                opened = false;
                return true;
            }
        };
    },

    /**
     * Web Sink（Blob 兜底）：累积 chunks 到 Blob，最后单次下载
     * 适用于不支持 SW 且 pako 不可用的浏览器、小数据场景
     */
    createWebBlobSink(filename) {
        const chunks = [];
        return {
            open() { chunks.length = 0; return true; },
            write(chunk) { chunks.push(chunk); return true; },
            close(success) {
                // success=false（streamWrite 异常）或无数据：仅清理，不交付不完整文件
                if (!success || chunks.length === 0) { chunks.length = 0; return true; }
                try {
                    const blob = new Blob(chunks, { type: 'application/json' });
                    chunks.length = 0;  // 释放数组引用
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    const supportsDownload = 'download' in a;
                    a.style.display = 'none';
                    if (supportsDownload) {
                        a.href = url;
                        a.download = filename;
                        document.body.appendChild(a);
                        a.click();
                        document.body.removeChild(a);
                    } else {
                        // 不支持 download 属性的浏览器（雨见 / 部分 UC/QQ 内核）：
                        // 直接 click 会忽略文件名存成 .html，改用新标签打开供用户手动保存
                        try {
                            a.href = url;
                            a.target = '_blank';
                            a.rel = 'noopener noreferrer';
                            document.body.appendChild(a);
                            a.click();
                            document.body.removeChild(a);
                        } catch (e2) {
                            window.open(url, '_blank');
                        }
                    }
                    setTimeout(() => URL.revokeObjectURL(url), 5000);
                    return true;
                } catch (e) {
                    console.error('[BackupCore] WebBlobSink.close 失败:', e);
                    return false;
                }
            }
        };
    },

    /**
     * Web Sink（gzip 压缩单文件）：pako 流式 deflate(gzip) → 单个 .json.gz 下载
     * 给 iOS Safari / Edge 等 SW 流式不可靠的浏览器：压缩后体积小、单文件绕多文件拦截、
     * 纯 a.download 不碰 SW/iframe → 无 .json.html
     */
    createWebGzSink(filename) {
        let deflate = null;
        let parts = null;
        return {
            open() {
                try {
                    parts = [];
                    deflate = new pako.Deflate({ gzip: true, chunkSize: 1024 * 1024 });
                    deflate.onData = (chunk) => { parts.push(new Blob([chunk])); };
                    return true;
                } catch (e) {
                    console.error('[BackupCore] WebGzSink.open 失败:', e);
                    return false;
                }
            },
            write(chunk) {
                if (!deflate) return false;
                try {
                    deflate.push(chunk, false);
                    if (deflate.err) {
                        console.error('[BackupCore] gzip 压缩错误:', deflate.msg);
                        return false;
                    }
                    return true;
                } catch (e) {
                    console.error('[BackupCore] WebGzSink.write 失败:', e);
                    return false;
                }
            },
            close(success) {
                try {
                    if (!success || !deflate) { deflate = null; parts = null; return true; }
                    deflate.push('', true);  // finish
                    if (deflate.err) {
                        console.error('[BackupCore] gzip finish 错误:', deflate.msg);
                        deflate = null; parts = null;
                        return false;
                    }
                    const blob = new Blob(parts, { type: 'application/gzip' });
                    deflate = null; parts = null;
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    const supportsDownload = 'download' in a;
                    a.style.display = 'none';
                    if (supportsDownload) {
                        a.href = url;
                        a.download = filename + '.gz';
                        document.body.appendChild(a);
                        a.click();
                        document.body.removeChild(a);
                    } else {
                        try {
                            a.href = url;
                            a.target = '_blank';
                            a.rel = 'noopener noreferrer';
                            document.body.appendChild(a);
                            a.click();
                            document.body.removeChild(a);
                        } catch (e2) {
                            window.open(url, '_blank');
                        }
                    }
                    setTimeout(() => URL.revokeObjectURL(url), 5000);
                    return true;
                } catch (e) {
                    console.error('[BackupCore] WebGzSink.close 失败:', e);
                    return false;
                }
            }
        };
    },

    /** 检测 SW 流式下载是否可靠（iOS/Edge 不可靠 → 走 gz 兜底） */
    canStreamDownload() {
        try {
            if (!('serviceWorker' in navigator)) return false;
            if (!navigator.serviceWorker.controller) return false;
            const ua = navigator.userAgent;
            // iOS Safari：SW + iframe 流式下载不可靠 → 走 gz
            if (/iP(hone|ad|od)/.test(ua)) return false;
            // Edge：实证个别端 .json.html（各端 SW 状态不一致）→ 统一走 gz
            if (/Edg/i.test(ua)) return false;
            return true;
        } catch (e) {
            return false;
        }
    },

    /** 自动选择 Web sink：SW 流式 → gz 压缩 → Blob 兜底（pako 不可用时） */
    createWebSink(filename) {
        if (this.canStreamDownload()) {
            return { sink: this.createWebStreamSink(filename), mode: 'stream' };
        }
        if (typeof pako !== 'undefined' && pako.Deflate) {
            return { sink: this.createWebGzSink(filename), mode: 'gz' };
        }
        return { sink: this.createWebBlobSink(filename), mode: 'blob' };
    }
};

window.BackupCore = BackupCore;
console.log('[BackupCore] 初始化完成');
