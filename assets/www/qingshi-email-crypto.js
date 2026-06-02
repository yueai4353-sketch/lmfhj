// qingshi-email-crypto.js
// 情事了了 - QQ 邮箱凭据加密存储 (L2)
//
// 模块职责（红线）：
//   1) WebCrypto AES-GCM 加密 / 解密 QQ 授权码
//   2) 凭据只存本地 AppDB.appSettings，不上传后端
//   3) 不碰 UI / 不碰 char 设置 / 不调 Worker / 不接 AI
//
// 加载顺序：必须在 database.js 之后（依赖 AppDB / AppDBReady）。
//
// 对外 API（window.QingShiEmailCrypto）：
//   setQQEmail(emailAddr, plainPass) - 配置 QQ 邮箱,授权码即时加密入库
//   getQQEmail()                      - 返回 {user, pass} 或 null
//   hasQQEmail()                      - 4 个键全齐才 true
//   clearQQEmail()                    - 删除全部相关数据
//
// AppDB.appSettings 中使用的键:
//   qq_email_user         邮箱地址(明文,地址不敏感)
//   qq_email_aes_key      CryptoKey 对象(extractable=false,IndexedDB 直存)
//   qq_email_pass_iv      AES-GCM IV (hex)
//   qq_email_pass_cipher  授权码密文 (hex)
//
// 加密参数：AES-GCM-256 / 12 字节 IV / 每次加密重新生成 IV / Key 不可导出
//
// 隐私边界（明确告知用户）：
//   ✓ 防止：浏览器导出 IndexedDB / 设备备份泄漏（密钥不可导出）
//   ✗ 不防：同源 XSS / 恶意浏览器扩展（浏览器自身安全模型边界）

const QingShiEmailCrypto = {

    // 键名（_ 前缀表示内部约定,不强制隐藏）
    _KEY_USER: 'qq_email_user',
    _KEY_AES: 'qq_email_aes_key',
    _KEY_IV: 'qq_email_pass_iv',
    _KEY_CIPHER: 'qq_email_pass_cipher',

    // ===== AppDB 访问 helpers（每个先 await AppDBReady）=====

    async _get(k) {
        await AppDBReady;
        const r = await AppDB.appSettings.get(k);
        return r ? r.value : null;
    },

    async _put(k, v) {
        await AppDBReady;
        await AppDB.appSettings.put({ key: k, value: v });
    },

    async _del(k) {
        await AppDBReady;
        await AppDB.appSettings.delete(k);
    },

    // ===== 字节 / hex 工具 =====

    _bytesToHex(buf) {
        return Array.from(new Uint8Array(buf))
            .map(b => b.toString(16).padStart(2, '0'))
            .join('');
    },

    _hexToBytes(hex) {
        const out = new Uint8Array(hex.length / 2);
        for (let i = 0; i < hex.length; i += 2) {
            out[i / 2] = parseInt(hex.substring(i, i + 2), 16);
        }
        return out;
    },

    // ===== 加密核心 =====

    async _getOrCreateKey() {
        let key = await this._get(this._KEY_AES);
        // 严格检测真正的 CryptoKey, 损坏的(如备份导入丢失)直接重建
        // 这是用户重填授权码时的自愈机制
        if (key && typeof CryptoKey !== 'undefined' && key instanceof CryptoKey) return key;
        key = await crypto.subtle.generateKey(
            { name: 'AES-GCM', length: 256 },
            false,  // extractable: false —— 防 IndexedDB 导出泄漏密钥字节
            ['encrypt', 'decrypt']
        );
        await this._put(this._KEY_AES, key);
        return key;
    },

    async _encryptPass(plainPass) {
        const key = await this._getOrCreateKey();
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const cipher = await crypto.subtle.encrypt(
            { name: 'AES-GCM', iv },
            key,
            new TextEncoder().encode(plainPass)
        );
        return { iv: this._bytesToHex(iv), cipher: this._bytesToHex(cipher) };
    },

    async _decryptPass() {
        const key = await this._get(this._KEY_AES);
        const ivHex = await this._get(this._KEY_IV);
        const cipherHex = await this._get(this._KEY_CIPHER);
        if (!key || !ivHex || !cipherHex) return null;
        try {
            const plain = await crypto.subtle.decrypt(
                { name: 'AES-GCM', iv: this._hexToBytes(ivHex) },
                key,
                this._hexToBytes(cipherHex)
            );
            return new TextDecoder().decode(plain);
        } catch {
            return null;  // IV/密文损坏时静默返 null,不抛
        }
    },

    // ===== 对外 API =====

    async setQQEmail(emailAddr, plainPass) {
        if (!emailAddr || !plainPass) {
            throw new Error('emailAddr 和 plainPass 都不能为空');
        }
        const { iv, cipher } = await this._encryptPass(plainPass);
        await this._put(this._KEY_USER, emailAddr);
        await this._put(this._KEY_IV, iv);
        await this._put(this._KEY_CIPHER, cipher);
    },

    async getQQEmail() {
        const user = await this._get(this._KEY_USER);
        if (!user) return null;
        const pass = await this._decryptPass();
        if (!pass) return null;
        return { user, pass };
    },

    async hasQQEmail() {
        const user = await this._get(this._KEY_USER);
        const key = await this._get(this._KEY_AES);
        const iv = await this._get(this._KEY_IV);
        const cipher = await this._get(this._KEY_CIPHER);
        // 严格检测: key 必须是真正的 CryptoKey 对象
        // 防御 APK ⇄ 网页 备份导入时 CryptoKey 被序列化为 {} 等垃圾值
        // (CryptoKey extractable=false 不可 JSON 序列化,备份会损坏)
        if (typeof CryptoKey !== 'undefined' && !(key instanceof CryptoKey)) return false;
        return !!(user && key && iv && cipher);
    },

    async clearQQEmail() {
        await this._del(this._KEY_USER);
        await this._del(this._KEY_AES);
        await this._del(this._KEY_IV);
        await this._del(this._KEY_CIPHER);
    },
};

window.QingShiEmailCrypto = QingShiEmailCrypto;
console.log('✅ QingShiEmailCrypto 模块已加载');
