// qingshi-email-client.js
// 情事了了 - QQ 邮件客户端 SDK (L3)
//
// 模块职责（红线）：
//   1) 调 L2 (QingShiEmailCrypto) 取明文凭据
//   2) 调 wechat.js 顶层全局 backendSha256Hex / backendBufferToHex 算 HMAC
//   3) POST 到 L1 Worker /send 端点
//   4) 透传服务端归类码 + 客户端兜底归类码
//   5) 不碰: UI / sent log / char 设置 / AI 钩子
//
// 加载顺序: 必须在 wechat.js + qingshi-email-crypto.js 之后
// 依赖:
//   window.QingShiEmailCrypto      - L2 模块
//   backendSha256Hex(str)          - wechat.js:38406 顶层全局 function
//   backendBufferToHex(buf)        - wechat.js:38415 顶层全局 function
//
// 部署前必填:
//   _sb 字段填入 btoa('你的真实 SHARED_SECRET hex 字符串')
//
// 错误归类码:
//   ✓ ok:true                            - 邮件已被 SMTP 接受
//   ✗ NO_CONFIG                           - L2 没存凭据
//   ✗ CONFIG_ERROR                        - SECRET 占位未替换 / 签名异常
//   ✗ NETWORK_ERROR                       - fetch 网络层失败
//   ✗ FORBIDDEN / SERVICE_UNAVAILABLE     - Worker 裸 403 / 503
//   ✗ SERVER_ERROR / BAD_RESPONSE         - Worker 裸 500 / 非合法 JSON
//   ✗ AUTH_FAILED / RECIPIENT_REJECTED / TIMEOUT / CONNECTION_CLOSED /
//     DELIVERY_FAILED / PROTOCOL_ERROR / INTERNAL                  - SMTP 阶段错误
//   ✗ BAD_PAYLOAD / BAD_SENDER / BAD_AUTH / BAD_RECIPIENT /
//     BAD_SUBJECT / BAD_BODY / BODY_TOO_LARGE                      - Worker 字段校验
//
// API: window.QingShiEmailClient.sendMail(opts)

const QingShiEmailClient = {

    // ===== Worker URL（运行时拼接,非真正加密,只是提高 grep 门槛）=====
    // 自定义域名(Cloudflare Custom Domain): mail.rain520continuous927.win
    // 用自定义域绕开 *.workers.dev 在国内网络的不稳定问题
    _u: ['mail', 'rain520continuous927', 'win'],

    // ===== SHARED_SECRET (base64,部署前替换 REPLACE_ME_BASE64)=====
    // 生成方法（控制台）: btoa('你的 64 hex 字符串')
    _sb: 'MDE5MzBiNGJmNTRmMTk5MjlkN2E1MDE0ZmU4MTg0NjY1OWNiNDM0MmI4ZWM2YjA1OGY5MWU0YmUzMTA1MmY4Nw==',

    _url() {
        return `https://${this._u.join('.')}/send`;
    },

    _secret() {
        return atob(this._sb);
    },

    // ===== HMAC 签名（与 wechat.js:38557 对齐）=====

    async _signRequest(path, bodyStr) {
        const ts = String(Date.now());
        const bodyHash = await backendSha256Hex(bodyStr);
        const signContent = `POST\n${path}\n${ts}\n${bodyHash}`;
        const key = await crypto.subtle.importKey(
            'raw',
            new TextEncoder().encode(this._secret()),
            { name: 'HMAC', hash: 'SHA-256' },
            false,
            ['sign']
        );
        const sig = await crypto.subtle.sign(
            'HMAC', key,
            new TextEncoder().encode(signContent)
        );
        return { signature: backendBufferToHex(sig), timestamp: ts };
    },

    // ===== 对外 API =====

    /**
     * 发送邮件
     * @param {object} opts
     *   to:        string  收件人邮箱（必填）
     *   subject:   string  主题（必填）
     *   body:      string  正文（必填）
     *   toName?:   string  收件人显示名
     *   fromName?: string  发件人显示名（一般是 char 名）
     * @returns {Promise<{ok: true} | {ok: false, code: string}>}
     */
    async sendMail({ to, subject, body, toName, fromName }) {
        // 1. 取凭据
        const cred = await QingShiEmailCrypto.getQQEmail();
        if (!cred) return { ok: false, code: 'NO_CONFIG' };

        // 2. 拼 payload
        const payload = {
            smtp: { user: cred.user, pass: cred.pass },
            mail: {
                from_name: fromName || '',
                to,
                to_name: toName || '',
                subject,
                body
            }
        };
        const bodyStr = JSON.stringify(payload);

        // 3. 签名（_sb 占位未替换 / base64 格式错时抛异常）
        let signed;
        try {
            signed = await this._signRequest('/send', bodyStr);
        } catch {
            return { ok: false, code: 'CONFIG_ERROR' };
        }

        // 4. fetch
        let response;
        try {
            response = await fetch(this._url(), {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Timestamp': signed.timestamp,
                    'X-Signature': signed.signature
                },
                body: bodyStr
            });
        } catch {
            return { ok: false, code: 'NETWORK_ERROR' };
        }

        // 5. 解析（先 JSON,失败按状态码归类）
        try {
            return await response.json();
        } catch {
            if (response.status === 403) return { ok: false, code: 'FORBIDDEN' };
            if (response.status === 503) return { ok: false, code: 'SERVICE_UNAVAILABLE' };
            if (response.status === 500) return { ok: false, code: 'SERVER_ERROR' };
            return { ok: false, code: 'BAD_RESPONSE' };
        }
    },

    /**
     * 发送邮件并写本地日志（best-effort,日志失败不影响发送结果）
     * @param {object} opts - sendMail 的 opts + 以下额外字段（仅日志用,不发给 Worker）:
     *   contactId?: string  哪个 char 触发的
     *   charName?:  string  当时的 char 名
     *   mode?:      'manual' | 'auto'  触发模式（默认 manual）
     */
    async sendMailAndLog(opts) {
        const result = await this.sendMail(opts);

        try {
            await AppDBReady;
            await AppDB.qingshiEmailLog.add({
                contactId: opts.contactId || null,
                charName: opts.charName || '',
                mode: opts.mode || 'manual',
                subject: opts.subject,
                body: opts.body,
                recipient: opts.to,
                recipientName: opts.toName || '',
                fromName: opts.fromName || '',
                status: result.ok ? 'sent' : 'failed',
                errorCode: result.ok ? null : result.code,
                sentAt: Date.now()
            });
        } catch { /* 日志失败静默吞,不影响发送结果 */ }

        return result;
    },
};

window.QingShiEmailClient = QingShiEmailClient;
console.log('✅ QingShiEmailClient 模块已加载');
