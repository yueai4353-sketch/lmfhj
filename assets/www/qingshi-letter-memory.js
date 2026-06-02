// qingshi-letter-memory.js
// 诉情邮件记忆注入 (L9)
//
// 模块职责:
//   让 char 在主聊天 + 主动写信时知道自己之前给 user 写过什么信
//   仿查手机模式 (FPMemoryManager.getInjectionContent):
//     Tier 1 极简常驻概要 (有信才注入,无信 0 token)
//     Tier 2 关键词触发详情 (智能检索匹配的信件,无匹配则退化为最近 5 封)
//
// 加载顺序: qingshi-email-scheduler.js 后,qingshi-snow-scene.js 前
//
// 调用方:
//   wechat.js L12811 旁 - char 在主聊天能引用自己写过的信
//   qingshi-email-manual.js generateLetter - 主动写新信时知道之前写过啥
//
// 不调用方:
//   主聊天之外的场景(朋友圈/梦境/通话/emoji 等 10 处 fpContext 注入)
//   generateReplyDecision (已传 parentLog 全文 + reply 历史,不重复注入)
//
// 防御:
//   1) contactId 双 lookup 容错(数字/字符串)
//   2) Dexie sortBy 升序坑 → 用 toArray + JS sort 显式倒序
//   3) 单字"信/寄/邮" strip 损失 → 仅 strip ≥ 2 字触发词
//   4) userMessage undefined → 短路检查
//   5) 没写过信 → 完全不注入(0 token,无任何痕迹)

const QingShiLetterMemory = {

    // 检测触发用全部触发词;strip 时仅 ≥ 2 字(避免去单字影响 N-gram 提取)
    LETTER_TRIGGERS: [
        '信','写信','信件','邮件','邮箱','寄','寄信','寄给',
        '回信','那封信','上次的信','上一封','前几天写','给我写',
        '念你','思念','念信','邮'
    ],

    /**
     * 主入口
     * @param {string|number} contactId
     * @param {string} userMessage 当前 user 消息(用于 Tier 2 触发与检索,可空)
     * @returns {Promise<{ letterContext: string }>}
     */
    async getInjectionContent(contactId, userMessage) {
        if (!contactId) return { letterContext: '' };
        await AppDBReady;

        // 双 lookup contactId 容错(数字/字符串)
        let logs;
        try {
            const cidNum = parseInt(contactId);
            logs = (!isNaN(cidNum))
                ? await AppDB.qingshiEmailLog.where('contactId').equals(cidNum).toArray()
                : [];
            if (logs.length === 0) {
                logs = await AppDB.qingshiEmailLog.where('contactId').equals(String(contactId)).toArray();
            }
        } catch (e) {
            return { letterContext: '' };
        }

        // 仅取已成功发送的; 显式按 sentAt 倒序(避免 Dexie sortBy 升序坑)
        logs = logs.filter(log => log.status === 'sent');
        logs.sort((a, b) => (b.sentAt || 0) - (a.sentAt || 0));

        // 没写过信 → 完全不注入(0 token,无任何痕迹)
        if (logs.length === 0) return { letterContext: '' };

        const lines = [];

        // === Tier 1: 极简常驻概要(最近 3 封时间+主题 + 总数) ===
        lines.push('【你寄给对方的信】');
        lines.push('(以下是你之前用邮件给对方写过的信,你自己记得这些内容)');
        const top3 = logs.slice(0, 3);
        top3.forEach(log => {
            const time = new Date(log.sentAt).toLocaleString('zh-CN', {
                month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
            });
            const subject = log.subject || '(无主题)';
            lines.push(`· ${time} 主题:"${subject}"`);
        });
        if (logs.length > 3) {
            lines.push(`· (还有 ${logs.length - 3} 封更早的信)`);
        }

        // === Tier 2: 关键词触发详情 ===
        const triggered = userMessage
            && this.LETTER_TRIGGERS.some(t => userMessage.includes(t));

        if (triggered) {
            const terms = this._extractSearchTerms(userMessage);

            let matched = [];
            if (terms.length > 0) {
                matched = logs.filter(log => {
                    const text = (log.subject || '') + ' ' + (log.body || '');
                    return terms.some(t => text.includes(t));
                });
            }

            // 命中 → 注入命中的(最多 5 封,filter 保序故已倒序);
            // 无命中 → 退化为最近 5 封
            const detailLogs = matched.length > 0
                ? matched.slice(0, 5)
                : logs.slice(0, 5);

            lines.push('');
            lines.push(matched.length > 0
                ? '--- 与当前话题相关的信件 ---'
                : '--- 最近 5 封信的完整内容 ---');

            detailLogs.forEach(log => {
                const time = new Date(log.sentAt).toLocaleString('zh-CN');
                const body = (log.body || '').slice(0, 200)
                    + ((log.body && log.body.length > 200) ? '...' : '');
                lines.push('');
                lines.push(`[${time}] 主题: ${log.subject || '(无主题)'}`);
                lines.push(body);
            });
        }

        return { letterContext: '\n' + lines.join('\n') + '\n' };
    },

    /**
     * N-gram 关键词提取(2-3 字片段)
     * 仅 strip ≥ 2 字触发词,单字 "信/寄/邮" 保留以避免 N-gram 损失
     */
    _extractSearchTerms(userMessage) {
        const cleaned = userMessage.replace(/[\s\p{P}]+/gu, '');
        let stripped = cleaned;
        this.LETTER_TRIGGERS.filter(t => t.length >= 2).forEach(t => {
            stripped = stripped.split(t).join('');
        });
        if (stripped.length < 2) return [];

        const terms = new Set();
        const maxLen = Math.min(3, stripped.length);
        for (let len = 2; len <= maxLen; len++) {
            for (let i = 0; i + len <= stripped.length; i++) {
                terms.add(stripped.slice(i, i + len));
            }
        }
        return Array.from(terms);
    }
};

window.QingShiLetterMemory = QingShiLetterMemory;
console.log('✅ QingShiLetterMemory 模块已加载');
