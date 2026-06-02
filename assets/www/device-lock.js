/**
 * 设备锁模块 - APK 端专用
 * 用于防止 APK 被随意分发
 */

const DeviceLock = {
    // 版本号
    VERSION: '1.0.0',
    
    // 密钥分片（混淆存储，运行时拼接）
    _k1: 'xMp8',
    _k2: 'Qj3K',
    _k3: 'vL9n',
    _k4: 'Yw2R',
    
    // 获取完整密钥
    _getKey() {
        return this._k1 + this._k2 + this._k3 + this._k4;
    },
    
    // 存储键名
    STORAGE_KEYS: {
        ACTIVATION_CODE: 'dl_activation_code',
        DEVICE_ID: 'dl_device_id',
        ACTIVATED_AT: 'dl_activated_at',
        CHECK_HASH: 'dl_check_hash'
    },
    
    /**
     * 初始化设备锁 - 在 APP 启动时最先调用
     */
    async init() {
        console.log('[DeviceLock] 初始化...');
        
        // 检测是否为 APK 环境
        if (!this.isNativePlatform()) {
            console.log('[DeviceLock] 非 APK 环境，跳过设备锁');
            return true;
        }
        
        console.log('[DeviceLock] 检测到 APK 环境，开始验证...');
        
        try {
            // 获取设备ID
            const deviceId = await this.getDeviceId();
            console.log('[DeviceLock] 设备ID:', deviceId);
            
            // 检查激活状态
            const isActivated = await this.checkActivation(deviceId);
            
            if (isActivated) {
                console.log('[DeviceLock] 设备已激活');
                // 静默补领 Netlify token（如果没有），失败静默
                this._ensureNetlifyToken(deviceId).catch(() => {});
                // 启动定期校验
                this.startPeriodicCheck();
                return true;
            } else {
                console.log('[DeviceLock] 设备未激活，显示锁定界面');
                this.showLockScreen(deviceId);
                return false;
            }
        } catch (error) {
            console.error('[DeviceLock] 初始化错误:', error);
            // 出错时显示锁定界面，宁可误杀不可放过
            this.showLockScreen('ERROR-' + Date.now());
            return false;
        }
    },
    
    /**
     * 检测是否为原生平台（APK）
     */
    isNativePlatform() {
        return typeof NativeApp !== 'undefined' && NativeApp.isNative;
    },
    
    /**
     * 获取设备唯一标识
     * 首次获取后会持久化，之后都使用持久化的值，确保稳定
     */
    async getDeviceId() {
        // 先检查是否已经有持久化的设备ID（激活过的设备）
        const PERSISTED_DEVICE_ID_KEY = 'dl_persisted_device_id';
        
        // 优先从 NativeApp 持久化存储读取
        if (typeof NativeApp !== 'undefined' && NativeApp.isNative) {
            try {
                const persistedId = NativeApp.getPersistedValue(PERSISTED_DEVICE_ID_KEY);
                if (persistedId) {
                    console.log('[DeviceLock] 使用持久化的设备ID:', persistedId);
                    return persistedId;
                }
            } catch (e) {
                console.warn('[DeviceLock] 读取 NativeApp 持久化存储失败:', e);
            }
        }
        
        // 再从 localStorage 读取
        let persistedId = localStorage.getItem(PERSISTED_DEVICE_ID_KEY);
        if (persistedId) {
            console.log('[DeviceLock] 使用 localStorage 中的设备ID:', persistedId);
            return persistedId;
        }
        
        // 没有持久化的ID，需要生成新的
        let newDeviceId = null;
        
        try {
            // 优先使用 NativeApp 获取设备ID
            if (typeof NativeApp !== 'undefined' && NativeApp.isNative) {
                newDeviceId = NativeApp.getDeviceId();
                if (newDeviceId) {
                    console.log('[DeviceLock] 从 NativeApp 获取ID:', newDeviceId);
                }
            }
            
            // 备用：生成 UUID
            if (!newDeviceId) {
                newDeviceId = this.generateUUID();
                console.log('[DeviceLock] 生成 UUID:', newDeviceId);
            }
            
            // 持久化保存（首次生成时）
            localStorage.setItem(PERSISTED_DEVICE_ID_KEY, newDeviceId);
            if (typeof NativeApp !== 'undefined' && NativeApp.isNative) {
                try {
                    NativeApp.persistValue(PERSISTED_DEVICE_ID_KEY, newDeviceId);
                } catch (e) {
                    console.warn('[DeviceLock] 保存到 NativeApp 失败:', e);
                }
            }
            
            return newDeviceId;
            
        } catch (error) {
            console.error('[DeviceLock] 获取设备ID失败:', error);
            const fallbackId = this.generateUUID();
            localStorage.setItem(PERSISTED_DEVICE_ID_KEY, fallbackId);
            return fallbackId;
        }
    },
    
    /**
     * 生成 UUID
     */
    generateUUID() {
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
            const r = Math.random() * 16 | 0;
            const v = c === 'x' ? r : (r & 0x3 | 0x8);
            return v.toString(16);
        });
    },
    
    /**
     * 字符串哈希
     */
    async hashString(str) {
        const encoder = new TextEncoder();
        const data = encoder.encode(str);
        const hashBuffer = await crypto.subtle.digest('SHA-256', data);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        return hashArray.map(b => b.toString(16).padStart(2, '0')).join('').substring(0, 16);
    },
    
    /**
     * 显示锁定界面
     */
    showLockScreen(deviceId) {
        // 移除可能存在的旧锁定界面
        const oldScreen = document.getElementById('device-lock-screen');
        if (oldScreen) {
            oldScreen.remove();
        }
        
        // 创建锁定界面
        const lockScreen = document.createElement('div');
        lockScreen.id = 'device-lock-screen';
        lockScreen.innerHTML = `
            <style>
                #device-lock-screen {
                    position: fixed;
                    top: 0;
                    left: 0;
                    width: 100%;
                    height: 100%;
                    background: #000;
                    z-index: 999999;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                    color: #fff;
                    padding: 20px;
                    box-sizing: border-box;
                }
                
                #device-lock-screen .lock-icon {
                    font-size: 48px;
                    margin-bottom: 20px;
                }
                
                #device-lock-screen .lock-title {
                    font-size: 20px;
                    font-weight: 600;
                    margin-bottom: 30px;
                }
                
                #device-lock-screen .device-id-section {
                    background: rgba(255,255,255,0.1);
                    border-radius: 12px;
                    padding: 16px 20px;
                    margin-bottom: 30px;
                    text-align: center;
                    width: 100%;
                    max-width: 300px;
                }
                
                #device-lock-screen .device-id-label {
                    font-size: 12px;
                    color: rgba(255,255,255,0.6);
                    margin-bottom: 8px;
                }
                
                #device-lock-screen .device-id-value {
                    font-size: 16px;
                    font-family: 'Courier New', monospace;
                    color: #4FC3F7;
                    word-break: break-all;
                    user-select: all;
                    -webkit-user-select: all;
                }
                
                #device-lock-screen .copy-btn {
                    background: rgba(255,255,255,0.2);
                    border: none;
                    color: #fff;
                    padding: 8px 16px;
                    border-radius: 6px;
                    margin-top: 10px;
                    font-size: 12px;
                    cursor: pointer;
                }
                
                #device-lock-screen .copy-btn:active {
                    background: rgba(255,255,255,0.3);
                }
                
                #device-lock-screen .activation-section {
                    width: 100%;
                    max-width: 300px;
                }
                
                #device-lock-screen .activation-label {
                    font-size: 14px;
                    color: rgba(255,255,255,0.8);
                    margin-bottom: 10px;
                }
                
                #device-lock-screen .activation-input {
                    width: 100%;
                    padding: 14px 16px;
                    font-size: 16px;
                    border: 2px solid rgba(255,255,255,0.2);
                    border-radius: 10px;
                    background: rgba(255,255,255,0.05);
                    color: #fff;
                    text-align: center;
                    font-family: 'Courier New', monospace;
                    letter-spacing: 2px;
                    box-sizing: border-box;
                    outline: none;
                }
                
                #device-lock-screen .activation-input:focus {
                    border-color: #4FC3F7;
                }
                
                #device-lock-screen .activation-input::placeholder {
                    color: rgba(255,255,255,0.3);
                    letter-spacing: normal;
                }
                
                #device-lock-screen .activate-btn {
                    width: 100%;
                    padding: 14px;
                    font-size: 16px;
                    font-weight: 600;
                    border: none;
                    border-radius: 10px;
                    background: linear-gradient(135deg, #4FC3F7, #2196F3);
                    color: #fff;
                    margin-top: 16px;
                    cursor: pointer;
                    transition: transform 0.1s, opacity 0.1s;
                }
                
                #device-lock-screen .activate-btn:active {
                    transform: scale(0.98);
                    opacity: 0.9;
                }
                
                #device-lock-screen .activate-btn:disabled {
                    background: #666;
                    cursor: not-allowed;
                }
                
                #device-lock-screen .error-msg {
                    color: #FF5252;
                    font-size: 13px;
                    margin-top: 12px;
                    text-align: center;
                    min-height: 20px;
                }
                
                #device-lock-screen .success-msg {
                    color: #4CAF50;
                    font-size: 13px;
                    margin-top: 12px;
                    text-align: center;
                }
                
                #device-lock-screen .hint {
                    font-size: 12px;
                    color: rgba(255,255,255,0.4);
                    margin-top: 30px;
                    text-align: center;
                }
            </style>
            
            <div class="lock-icon">🔐</div>
            <div class="lock-title">设备激活</div>
            
            <div class="device-id-section">
                <div class="device-id-label">您的设备码</div>
                <div class="device-id-value" id="lock-device-id">${deviceId}</div>
                <button class="copy-btn" id="copy-device-id-btn">复制设备码</button>
            </div>
            
            <div class="activation-section">
                <div class="activation-label">请输入激活码</div>
                <input type="text" 
                       class="activation-input" 
                       id="activation-code-input" 
                       placeholder="请输入激活码"
                       autocomplete="off"
                       autocapitalize="off"
                       spellcheck="false">
                <button class="activate-btn" id="activate-btn">激 活</button>
                <div class="error-msg" id="activation-error"></div>
            </div>
            
            <div class="hint">请联系管理员获取激活码</div>
        `;
        
        document.body.appendChild(lockScreen);
        
        // 绑定事件
        this.bindLockScreenEvents(deviceId);
    },
    
    /**
     * 绑定锁定界面事件
     */
    bindLockScreenEvents(deviceId) {
        // 复制设备码
        const copyBtn = document.getElementById('copy-device-id-btn');
        copyBtn.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(deviceId);
                copyBtn.textContent = '已复制!';
                setTimeout(() => {
                    copyBtn.textContent = '复制设备码';
                }, 2000);
            } catch (e) {
                // 备用复制方法
                const input = document.createElement('input');
                input.value = deviceId;
                document.body.appendChild(input);
                input.select();
                document.execCommand('copy');
                document.body.removeChild(input);
                copyBtn.textContent = '已复制!';
                setTimeout(() => {
                    copyBtn.textContent = '复制设备码';
                }, 2000);
            }
        });
        
        // 激活按钮
        const activateBtn = document.getElementById('activate-btn');
        const input = document.getElementById('activation-code-input');
        const errorEl = document.getElementById('activation-error');
        
        activateBtn.addEventListener('click', async () => {
            const code = input.value.trim();
            if (!code) {
                errorEl.textContent = '请输入激活码';
                return;
            }
            
            activateBtn.disabled = true;
            activateBtn.textContent = '验证中...';
            errorEl.textContent = '';
            
            try {
                const result = await this.validateAndActivate(code, deviceId);
                if (result.success) {
                    errorEl.className = 'success-msg';
                    errorEl.textContent = '激活成功，正在启动...';
                    // 激活成功后刷新页面，让应用正常初始化
                    setTimeout(() => {
                        window.location.reload();
                    }, 1500);
                } else {
                    errorEl.className = 'error-msg';
                    errorEl.textContent = result.message || '激活码无效';
                    activateBtn.disabled = false;
                    activateBtn.textContent = '激 活';
                }
            } catch (e) {
                errorEl.className = 'error-msg';
                errorEl.textContent = '验证失败，请重试';
                activateBtn.disabled = false;
                activateBtn.textContent = '激 活';
            }
        });
        
        // 回车键激活
        input.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                activateBtn.click();
            }
        });
    },
    
    /**
     * 验证并激活
     */
    async validateAndActivate(code, deviceId) {
        try {
            // 解码激活码
            const decoded = this.decodeActivationCode(code);
            
            if (!decoded) {
                return { success: false, message: '激活码格式错误' };
            }
            
            // 验证设备ID是否匹配
            if (decoded.deviceId !== deviceId) {
                return { success: false, message: '激活码与设备不匹配' };
            }
            
            // 验证是否过期（如果有过期时间）
            if (decoded.expireAt && new Date(decoded.expireAt) < new Date()) {
                return { success: false, message: '激活码已过期' };
            }
            
            // 保存激活状态
            await this.saveActivation(code, deviceId);

            // 静默拉取 Netlify token（失败不阻塞激活，下次启动会自动补领）
            try {
                await this.fetchAndStoreNetlifyToken(code, deviceId);
            } catch (_) {}

            return { success: true };
            
        } catch (error) {
            console.error('[DeviceLock] 验证失败:', error);
            return { success: false, message: '验证失败' };
        }
    },
    
    /**
     * 解码激活码
     */
    decodeActivationCode(code) {
        try {
            // 激活码格式: Base64(JSON)，使用密钥进行简单异或混淆
            const key = this._getKey();
            
            // 先尝试 Base64 解码
            let decoded;
            try {
                decoded = atob(code);
            } catch (e) {
                return null;
            }
            
            // 异或解密
            let decrypted = '';
            for (let i = 0; i < decoded.length; i++) {
                decrypted += String.fromCharCode(decoded.charCodeAt(i) ^ key.charCodeAt(i % key.length));
            }
            
            // 解析 JSON
            const data = JSON.parse(decrypted);
            
            // 验证必要字段
            if (!data.deviceId || !data.timestamp) {
                return null;
            }
            
            return data;
            
        } catch (error) {
            console.error('[DeviceLock] 解码失败:', error);
            return null;
        }
    },
    
    /**
     * 保存激活状态
     */
    async saveActivation(code, deviceId) {
        const activationData = {
            code: code,
            deviceId: deviceId,
            activatedAt: new Date().toISOString()
        };
        
        const checkHash = await this.hashString(JSON.stringify(activationData) + this._getKey());
        
        // 存储到 localStorage
        localStorage.setItem(this.STORAGE_KEYS.ACTIVATION_CODE, code);
        localStorage.setItem(this.STORAGE_KEYS.DEVICE_ID, deviceId);
        localStorage.setItem(this.STORAGE_KEYS.ACTIVATED_AT, activationData.activatedAt);
        localStorage.setItem(this.STORAGE_KEYS.CHECK_HASH, checkHash);
        
        // 同时存储到 NativeApp 持久化存储
        if (typeof NativeApp !== 'undefined' && NativeApp.isNative) {
            NativeApp.persistValue(this.STORAGE_KEYS.ACTIVATION_CODE, code);
            NativeApp.persistValue(this.STORAGE_KEYS.DEVICE_ID, deviceId);
            NativeApp.persistValue(this.STORAGE_KEYS.ACTIVATED_AT, activationData.activatedAt);
            NativeApp.persistValue(this.STORAGE_KEYS.CHECK_HASH, checkHash);
        }
        
        console.log('[DeviceLock] 激活状态已保存');
    },

    /**
     * 调 Netlify activate 端点用激活码 + deviceId 换 30 天 Bearer token，存 localStorage
     * 双站回退由 schedule.js 提供的 window.fetchAPKBackend 处理
     */
    async fetchAndStoreNetlifyToken(code, deviceId) {
        if (typeof window.fetchAPKBackend !== 'function') {
            throw new Error('fetchAPKBackend unavailable (schedule.js not loaded)');
        }
        const resp = await window.fetchAPKBackend('/.netlify/functions/activate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code, deviceId })
        });
        if (!resp.ok) throw new Error(`activate failed: ${resp.status}`);
        const data = await resp.json();
        if (!data.token) throw new Error('no token in response');
        localStorage.setItem('apk_netlify_token', data.token);
        return data.token;
    },

    /**
     * 启动时检测是否已有 token，没有则用本地激活码补领
     * 老用户更新版本 / 重装恢复后的无感切换
     */
    async _ensureNetlifyToken(deviceId) {
        if (localStorage.getItem('apk_netlify_token')) return;
        const code = localStorage.getItem(this.STORAGE_KEYS.ACTIVATION_CODE);
        if (!code) return;
        await this.fetchAndStoreNetlifyToken(code, deviceId);
    },

    /**
     * 检查激活状态
     */
    async checkActivation(currentDeviceId) {
        try {
            // 从 localStorage 读取
            let code = localStorage.getItem(this.STORAGE_KEYS.ACTIVATION_CODE);
            let savedDeviceId = localStorage.getItem(this.STORAGE_KEYS.DEVICE_ID);
            let activatedAt = localStorage.getItem(this.STORAGE_KEYS.ACTIVATED_AT);
            let savedHash = localStorage.getItem(this.STORAGE_KEYS.CHECK_HASH);
            
            // 如果 localStorage 没有，尝试从 NativeApp 持久化存储读取
            if (!code && typeof NativeApp !== 'undefined' && NativeApp.isNative) {
                code = NativeApp.getPersistedValue(this.STORAGE_KEYS.ACTIVATION_CODE);
                if (code) {
                    savedDeviceId = NativeApp.getPersistedValue(this.STORAGE_KEYS.DEVICE_ID);
                    activatedAt = NativeApp.getPersistedValue(this.STORAGE_KEYS.ACTIVATED_AT);
                    savedHash = NativeApp.getPersistedValue(this.STORAGE_KEYS.CHECK_HASH);
                    
                    // 恢复到 localStorage
                    localStorage.setItem(this.STORAGE_KEYS.ACTIVATION_CODE, code);
                    localStorage.setItem(this.STORAGE_KEYS.DEVICE_ID, savedDeviceId);
                    localStorage.setItem(this.STORAGE_KEYS.ACTIVATED_AT, activatedAt);
                    localStorage.setItem(this.STORAGE_KEYS.CHECK_HASH, savedHash);
                }
            }
            
            // 如果没有激活码，未激活
            if (!code) {
                console.log('[DeviceLock] 未找到激活码');
                return false;
            }
            
            // 验证数据完整性
            const activationData = {
                code: code,
                deviceId: savedDeviceId,
                activatedAt: activatedAt
            };
            const expectedHash = await this.hashString(JSON.stringify(activationData) + this._getKey());
            
            if (savedHash !== expectedHash) {
                console.log('[DeviceLock] 数据完整性校验失败');
                // 清除可能被篡改的数据
                this.clearActivation();
                return false;
            }
            
            // 验证设备ID是否匹配当前设备
            if (savedDeviceId !== currentDeviceId) {
                console.log('[DeviceLock] 设备ID不匹配');
                return false;
            }
            
            // 验证激活码是否有效
            const decoded = this.decodeActivationCode(code);
            if (!decoded) {
                console.log('[DeviceLock] 激活码解析失败');
                return false;
            }
            
            // 检查过期时间
            if (decoded.expireAt && new Date(decoded.expireAt) < new Date()) {
                console.log('[DeviceLock] 激活码已过期');
                return false;
            }
            
            return true;
            
        } catch (error) {
            console.error('[DeviceLock] 检查激活状态失败:', error);
            return false;
        }
    },
    
    /**
     * 清除激活状态
     */
    async clearActivation() {
        // 清除 localStorage
        localStorage.removeItem(this.STORAGE_KEYS.ACTIVATION_CODE);
        localStorage.removeItem(this.STORAGE_KEYS.DEVICE_ID);
        localStorage.removeItem(this.STORAGE_KEYS.ACTIVATED_AT);
        localStorage.removeItem(this.STORAGE_KEYS.CHECK_HASH);
        
        // 清除 NativeApp 持久化存储
        if (typeof NativeApp !== 'undefined' && NativeApp.isNative) {
            NativeApp.persistValue(this.STORAGE_KEYS.ACTIVATION_CODE, '');
            NativeApp.persistValue(this.STORAGE_KEYS.DEVICE_ID, '');
            NativeApp.persistValue(this.STORAGE_KEYS.ACTIVATED_AT, '');
            NativeApp.persistValue(this.STORAGE_KEYS.CHECK_HASH, '');
        }
        
        console.log('[DeviceLock] 激活状态已清除');
    },
    
    /**
     * 启动定期校验
     */
    startPeriodicCheck() {
        // 每 5 分钟校验一次
        setInterval(async () => {
            console.log('[DeviceLock] 定期校验...');
            const deviceId = await this.getDeviceId();
            const isValid = await this.checkActivation(deviceId);
            
            if (!isValid) {
                console.log('[DeviceLock] 校验失败，显示锁定界面');
                this.showLockScreen(deviceId);
            }
        }, 5 * 60 * 1000);
    }
};

// 导出到全局
window.DeviceLock = DeviceLock;
