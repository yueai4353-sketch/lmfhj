/**
 * Android Native Bridge
 * WebView ↔ Java @JavascriptInterface 桥接层
 * Web 环境中所有方法静默 no-op
 */
(function() {
    const native = window.AndroidNative; // Java 注入的对象
    
    window.NativeApp = {
        get isNative() {
            return !!native;
        },
        
        vibrate(ms) {
            if (native) native.vibrate(ms || 50);
        },
        
        getDeviceId() {
            return native ? native.getDeviceId() : null;
        },
        
        showNotification(title, body, extraJson) {
            if (native) native.showNotification(title, body, extraJson || '{}');
        },
        
        saveFile(filename, content, mimeType) {
            if (native) native.saveFile(filename, content, mimeType || 'application/octet-stream');
        },
        
        persistValue(key, value) {
            if (native) native.persistValue(key, value);
        },
        
        getPersistedValue(key) {
            return native ? native.getPersistedValue(key) : null;
        },
        
        requestBatteryOptimization() {
            if (native) native.requestBatteryOptimization();
        },
        
        getAppVersion() {
            return native ? native.getAppVersion() : null;
        },
        
        // 崩溃日志
        readCrashLog() {
            return native ? native.readCrashLog() : '';
        },
        
        clearCrashLog() {
            return native ? native.clearCrashLog() : false;
        },
        
        // 异步 HTTP 请求（Promise 包装，fetch-like API）
        // 用法: NativeApp.fetchAsync(url, { method, headers, body })
        // 返回: Promise<{ status, body, headers }>
        fetchAsync(url, options) {
            return new Promise((resolve, reject) => {
                if (!native) {
                    reject(new Error('NativeApp not available'));
                    return;
                }
                const requestId = 'req_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
                
                // 从 options 提取参数，序列化 headers 为 JSON 字符串传给 Java
                const method = options?.method || 'GET';
                const headersJson = options?.headers ? JSON.stringify(options.headers) : '{}';
                const body = options?.body || '';
                
                // 注册回调
                if (!window._nativeFetchCallbacks) window._nativeFetchCallbacks = {};
                window._nativeFetchCallbacks[requestId] = { resolve, reject };
                
                // 超时清理 (130s,比 Java 端 readTimeout 120s 多 10s 余量,确保 native 先超时清理连接)
                setTimeout(() => {
                    if (window._nativeFetchCallbacks[requestId]) {
                        window._nativeFetchCallbacks[requestId].reject(new Error('Native fetch timeout'));
                        delete window._nativeFetchCallbacks[requestId];
                    }
                }, 130000);
                
                // Java 签名: nativeFetchAsync(requestId, url, method, headersJson, body)
                native.nativeFetchAsync(requestId, url, method, headersJson, body);
            });
        },
        
        // Java 回调入口 — 由 NativeBridge.java 的 evaluateJavascript 调用
        // 数据通过 Base64 编码安全传输，避免 JSON 特殊字符破坏 JS 字符串
        _onFetchComplete(requestId, base64Data, isError) {
            const cb = window._nativeFetchCallbacks?.[requestId];
            if (cb) {
                try {
                    const bin = atob(base64Data);
                    const bytes = new Uint8Array(bin.length);
                    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
                    const decoded = new TextDecoder().decode(bytes);
                    if (isError) {
                        cb.reject(new Error(decoded));
                    } else {
                        cb.resolve(JSON.parse(decoded));
                    }
                } catch (e) {
                    cb.reject(new Error('Bridge decode error: ' + e.message));
                }
                delete window._nativeFetchCallbacks[requestId];
            }
        },
        
        // 原生语音识别（Promise 包装；Java 用 android.speech.SpeechRecognizer）
        // 用法: NativeApp.startSpeech('zh-CN') → Promise<识别文本字符串>
        startSpeech(lang) {
            return new Promise((resolve, reject) => {
                if (!native || typeof native.nativeStartSpeech !== 'function') {
                    reject(new Error('NOT_IMPLEMENTED'));
                    return;
                }
                const requestId = 'sp_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
                if (!window._nativeSpeechCallbacks) window._nativeSpeechCallbacks = {};
                window._nativeSpeechCallbacks[requestId] = { resolve, reject };
                setTimeout(() => {
                    if (window._nativeSpeechCallbacks[requestId]) {
                        window._nativeSpeechCallbacks[requestId].reject(new Error('Native speech timeout'));
                        delete window._nativeSpeechCallbacks[requestId];
                        try { native.nativeStopSpeech(requestId); } catch (e) {}
                    }
                }, 25000);
                native.nativeStartSpeech(requestId, lang || 'zh-CN');
            });
        },

        // 停止/取消当前识别（fire-and-forget）；reqId 传 '' 表示停当前会话
        stopSpeech(reqId) {
            try { if (native && typeof native.nativeStopSpeech === 'function') native.nativeStopSpeech(reqId || ''); } catch (e) {}
        },

        // Java 回调入口（与 _onFetchComplete 同款；成功 resolve 纯文本，失败 reject）
        _onSpeechComplete(requestId, base64Data, isError) {
            const cb = window._nativeSpeechCallbacks?.[requestId];
            if (!cb) return;
            try {
                const bin = atob(base64Data);
                const bytes = new Uint8Array(bin.length);
                for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
                const decoded = new TextDecoder().decode(bytes);
                if (isError) cb.reject(new Error(decoded)); else cb.resolve(decoded);
            } catch (e) {
                cb.reject(new Error('Bridge decode error: ' + e.message));
            }
            delete window._nativeSpeechCallbacks[requestId];
        },

        // 原生录音（Promise 包装；Java 用 MediaRecorder，配合用户自配 ASR 转写）
        // 用法: NativeApp.startRecord() → Promise<音频 base64>
        startRecord() {
            return new Promise((resolve, reject) => {
                if (!native || typeof native.nativeStartRecord !== 'function') {
                    reject(new Error('NOT_IMPLEMENTED'));
                    return;
                }
                const requestId = 'rec_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
                if (!window._nativeRecordCallbacks) window._nativeRecordCallbacks = {};
                window._nativeRecordCallbacks[requestId] = { resolve, reject };
                setTimeout(() => {
                    if (window._nativeRecordCallbacks[requestId]) {
                        window._nativeRecordCallbacks[requestId].reject(new Error('Native record timeout'));
                        delete window._nativeRecordCallbacks[requestId];
                        try { native.nativeStopRecord(requestId); } catch (e) {}
                    }
                }, 30000);
                native.nativeStartRecord(requestId);
            });
        },

        // 停止录音（fire-and-forget）；reqId 传 '' 表示停当前会话
        stopRecord(reqId) {
            try { if (native && typeof native.nativeStopRecord === 'function') native.nativeStopRecord(reqId || ''); } catch (e) {}
        },

        // Java 回调入口（成功 resolve 音频 base64；失败 reject 错误信息）
        _onRecordComplete(requestId, base64Data, isError) {
            const cb = window._nativeRecordCallbacks?.[requestId];
            if (!cb) return;
            try {
                if (isError) {
                    const bin = atob(base64Data);
                    const bytes = new Uint8Array(bin.length);
                    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
                    cb.reject(new Error(new TextDecoder().decode(bytes)));
                } else {
                    cb.resolve(base64Data);
                }
            } catch (e) {
                cb.reject(new Error('Bridge decode error: ' + e.message));
            }
            delete window._nativeRecordCallbacks[requestId];
        },

        // 生命周期回调 — 由 MainActivity 调用
        _onResume() {
            window.dispatchEvent(new Event('app-resume'));
        },
        _onPause() {
            window.dispatchEvent(new Event('app-pause'));
        },

        // 键盘状态回调 — 由 MainActivity.java ViewTreeObserver 调用
        // Java 端已通过 setLayoutParams 物理缩放 WebView 高度
        // JS 只需切换 body class + 滚动输入框到可视区域
        _onAndroidKeyboard(isOpen) {
            console.log('[KBD] isOpen=' + isOpen, 'innerH=' + window.innerHeight,
                'vpH=' + (window.visualViewport ? window.visualViewport.height : 'N/A'));
            if (isOpen) {
                document.body.classList.add('android-keyboard-open');
                setTimeout(function() {
                    var el = document.activeElement;
                    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) {
                        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }
                }, 100);
            } else {
                document.body.classList.remove('android-keyboard-open');
            }
        },

        // Android 系统返回键回调 — 由 MainActivity.onBackPressed() 调用
        // 支持经典三键导航和全面屏手势（两种模式统一入口 onBackPressed）
        _onBackPressed() {
            // 1. 优先关闭模态弹窗/覆盖层（z-index 9999+）
            var overlaySelectors = '.modal-overlay, .chat-modal-overlay, .api-error-modal, '
                + '.bottle-modal-overlay, .bottle-letter-modal, .bottle-delete-modal, '
                + '#auto-backup-restore-overlay, #auto-backup-restore-progress, '
                + '.post-moment-modal, .trace-bind-modal, .dreamland-name-modal, '
                + '.ifline-finish-overlay';
            var overlays = document.querySelectorAll(overlaySelectors);
            for (var i = overlays.length - 1; i >= 0; i--) {
                var cs = getComputedStyle(overlays[i]);
                if (cs.display !== 'none' && cs.visibility !== 'hidden') {
                    overlays[i].style.display = 'none';
                    return;
                }
            }

            // 2. 锁屏状态下忽略返回键
            var lockScreen = document.querySelector('.lock-screen');
            if (lockScreen) {
                var lcs = getComputedStyle(lockScreen);
                if (lcs.display !== 'none' && lcs.visibility !== 'hidden') {
                    return;
                }
            }

            // 2.5 眠梦app 专用层级检测（子页面/弹窗不在 NavigationManager 栈内）
            // 音量调节弹窗（沉浸模式内部）
            var dreamVolumeModal = document.getElementById('dreamland-volume-modal');
            if (dreamVolumeModal && dreamVolumeModal.classList.contains('show')) {
                dreamVolumeModal.classList.remove('show');
                return;
            }
            // 沉浸式播放界面
            var dreamImmersive = document.getElementById('dreamland-immersive');
            if (dreamImmersive && dreamImmersive.classList.contains('active')) {
                if (typeof ScriptEngine !== 'undefined' && ScriptEngine.confirmEnd) {
                    ScriptEngine.confirmEnd();
                }
                return;
            }
            // 音效/背景选择弹窗
            var dreamSelectModals = document.querySelectorAll('.dreamland-select-modal');
            for (var j = dreamSelectModals.length - 1; j >= 0; j--) {
                if (dreamSelectModals[j].classList.contains('show')) {
                    dreamSelectModals[j].classList.remove('show');
                    return;
                }
            }
            // 创建弹窗
            var dreamCreateModal = document.getElementById('dreamland-create-modal');
            if (dreamCreateModal && dreamCreateModal.classList.contains('active')) {
                dreamCreateModal.classList.remove('active');
                return;
            }
            // 子页面（素材管理、使用说明）
            var dreamSubpages = document.querySelectorAll('.dreamland-subpage');
            for (var k = dreamSubpages.length - 1; k >= 0; k--) {
                var dcs = getComputedStyle(dreamSubpages[k]);
                if (dcs.display !== 'none') {
                    dreamSubpages[k].style.display = 'none';
                    return;
                }
            }

            // 3. 获取当前导航状态
            var currentNav = (typeof NavigationManager !== 'undefined')
                ? NavigationManager.current() : null;

            // 4. 在 home 主屏 → 回到 Android 桌面
            if (!currentNav || currentNav === 'home') {
                this.moveTaskToBack();
                return;
            }

            // 5. 在聊天窗口（chat-window 不是 .page，是 #wechat 的子元素，需特殊处理）
            if (currentNav === 'chat-window') {
                var chatBackBtn = document.getElementById('chat-back-btn');
                if (chatBackBtn) { chatBackBtn.click(); return; }
            }

            // 5.5 在搜索预览模式（chat-window 露出但栈顶是 chat-search-preview）
            if (currentNav === 'chat-search-preview') {
                var chatBackBtn2 = document.getElementById('chat-back-btn');
                if (chatBackBtn2) { chatBackBtn2.click(); return; }
            }

            // 6. 在聊天设置页
            if (currentNav === 'chat-settings') {
                var csBack = document.getElementById('chat-settings-back');
                if (csBack) { csBack.click(); return; }
            }

            // 6.5 记忆app 子页面（NavigationManager 栈内，但多 .page 同时 active）
            if (currentNav === 'memory-detail') {
                if (typeof MemoryManager !== 'undefined') MemoryManager.hideDetail();
                return;
            }
            if (currentNav === 'memory-sea') {
                if (typeof MemoryManager !== 'undefined') MemoryManager.hideMemorySea();
                return;
            }
            if (currentNav === 'memory-day-detail') {
                if (typeof MemoryManager !== 'undefined') MemoryManager.hideDayDetail();
                return;
            }

            // 7. 通用：查找最顶层活跃页面的 .back-btn 并点击
            var activePages = document.querySelectorAll('.page.active');
            var activePage = activePages.length > 0 ? activePages[activePages.length - 1] : null;
            if (activePage) {
                var backBtn = activePage.querySelector('.back-btn');
                if (backBtn) { backBtn.click(); return; }
            }

            // 8. 兜底：回 Android 桌面
            this.moveTaskToBack();
        },

        // 将App切到后台（回Android桌面）
        moveTaskToBack() {
            if (native) native.moveTaskToBack();
        },

        // 生物识别认证（指纹/面容/设备PIN）
        authenticateBiometric() {
            return new Promise((resolve, reject) => {
                if (!native) {
                    reject(new Error('NativeApp not available'));
                    return;
                }
                const callbackId = 'bio_' + Date.now();
                this._biometricCallbacks = this._biometricCallbacks || {};
                this._biometricCallbacks[callbackId] = { resolve, reject };
                native.authenticateBiometric(callbackId);
            });
        },

        // 生物识别结果回调 — 由 NativeBridge.java 调用
        _onBiometricResult(callbackId, success, errorMsg) {
            const callbacks = this._biometricCallbacks && this._biometricCallbacks[callbackId];
            if (callbacks) {
                delete this._biometricCallbacks[callbackId];
                if (success) {
                    callbacks.resolve(true);
                } else {
                    callbacks.reject(new Error(errorMsg || 'Authentication failed'));
                }
            }
        },

        // ==================== Auto-Backup 文件操作 ====================

        // 分块写入备份 (避免大字符串 JNI OOM)
        openBackupFile(filename) {
            return native ? native.openBackupFile(filename) : false;
        },

        writeBackupChunk(chunk) {
            return native ? native.writeBackupChunk(chunk) : false;
        },

        closeBackupFile() {
            return native ? native.closeBackupFile() : false;
        },

        // 分块写入导出文件 (手动导出，直接写 Downloads)
        openExportFile(filename) {
            return native ? native.openExportFile(filename) : false;
        },

        writeExportChunk(chunk) {
            return native ? native.writeExportChunk(chunk) : false;
        },

        closeExportFile() {
            return native ? native.closeExportFile() : false;
        },

        // 异步写入备份文件，返回 Promise (保留用于小数据场景)
        writeAutoBackupAsync(filename, content) {
            return new Promise((resolve, reject) => {
                if (!native) {
                    reject(new Error('NativeApp not available'));
                    return;
                }
                const callbackId = 'bk_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
                if (!window._backupCallbacks) window._backupCallbacks = {};
                window._backupCallbacks[callbackId] = { resolve, reject };

                // 超时 120s (备份文件可能很大)
                setTimeout(() => {
                    if (window._backupCallbacks[callbackId]) {
                        window._backupCallbacks[callbackId].reject(new Error('Backup write timeout'));
                        delete window._backupCallbacks[callbackId];
                    }
                }, 120000);

                native.writeAutoBackupAsync(callbackId, filename, content);
            });
        },

        // 备份写入完成回调 — 由 NativeBridge.java 调用
        _onBackupComplete(callbackId, success, errorMsg) {
            const cb = window._backupCallbacks?.[callbackId];
            if (cb) {
                if (success) {
                    cb.resolve();
                } else {
                    cb.reject(new Error(errorMsg || 'Backup write failed'));
                }
                delete window._backupCallbacks[callbackId];
            }
        },

        // 列出所有内部备份文件 (同步)
        listAutoBackups() {
            if (!native) return [];
            try {
                const json = native.listAutoBackups();
                return JSON.parse(json || '[]');
            } catch (e) {
                console.error('[Bridge] listAutoBackups error:', e);
                return [];
            }
        },

        // 读取备份文件内容 (同步，可能阻塞较长)
        readAutoBackup(filename) {
            if (!native) return null;
            return native.readAutoBackup(filename);
        },

        // 删除备份文件 (同步)
        deleteAutoBackup(filename) {
            if (!native) return false;
            return native.deleteAutoBackup(filename);
        },

        // ==================== 推送相关 ====================

        getJPushRegistrationId() {
            return native ? native.getJPushRegistrationId() : '';
        },

        getFCMToken() {
            return native ? native.getFCMToken() : '';
        },

        saveBackendCredentials(token, secret, url) {
            if (native) native.saveBackendCredentials(token, secret, url);
        },

        clearBackendCredentials() {
            if (native) native.clearBackendCredentials();
        },

        setBackgroundKeepAlive(enabled) {
            if (native && typeof native.setBackgroundKeepAlive === 'function') {
                native.setBackgroundKeepAlive(!!enabled);
            }
        }
    };
    
    console.log('[Bridge] NativeApp 初始化完成, isNative:', !!native);
})();
