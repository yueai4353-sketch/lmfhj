// qingshi-email-auto.js
// 情事了了 - char 寄信触发编排 (L7)
//
// 模块职责:
//   1) 接收主聊天检测到的 [EMAIL]主题[/EMAIL] 触发
//   2) 调 generateLetter(预设主题) → sendMailAndLog (mode='auto')
//   3) 成功后顶部弹 toast + 同步刷新情事了了主页/历史
//   4) 任何失败静默 console.warn,不打扰用户
//
// 加载顺序: wechat.js → qingshi-email-crypto.js → qingshi-email-client.js
//          → qingshi-email-manual.js → qingshi-email-auto-prompt.js → 本文件 → qingshi.js
//
// API: window.QingShiEmailAuto.handleAutoTrigger(contactId, presetSubject)

const QingShiEmailAuto = {

    async handleAutoTrigger(contactId, presetSubject) {
        // 前置: 共享 manual 模式的 last_recipient
        const recRec = await AppDB.appSettings.get('qingshi_email_last_recipient');
        const recipient = recRec?.value;
        if (!recipient) return;

        const has = await QingShiEmailCrypto.hasQQEmail();
        if (!has) return;

        // 取 char (双 lookup,仿 wechat.js:4396-4397)
        const cidNum = parseInt(contactId);
        let contact = (!isNaN(cidNum)) ? await AppDB.contacts.get(cidNum) : null;
        if (!contact) contact = await AppDB.contacts.get(String(contactId));
        if (!contact) return;
        const charName = contact.name || contact.persona?.name || 'char';

        // 第二次调 generateLetter,带预设主题
        const { from_name, subject, body } = await QingShiEmailManual.generateLetter(
            contactId, '', { presetSubject }
        );

        // 发送
        const r = await QingShiEmailClient.sendMailAndLog({
            to: recipient,
            subject: subject || presetSubject || '(未命名)',
            body,
            fromName: from_name || charName,
            contactId,
            charName,
            mode: 'auto'
        });

        // 成功 → 顶部 toast + 刷新情事了了 UI
        if (r.ok) {
            this._showTopToast(`${charName} 给你寄了一封邮件`);
            if (typeof QingShiManager !== 'undefined') {
                if (QingShiManager._refreshHistoryList) {
                    QingShiManager._refreshHistoryList().catch(() => {});
                }
                if (QingShiManager.refreshHomeStats) {
                    QingShiManager.refreshHomeStats().catch(() => {});
                }
            }
        }
    },

    _showTopToast(message) {
        const toast = document.createElement('div');
        toast.className = 'qingshi-auto-toast';
        toast.textContent = '✉ ' + message;
        document.body.appendChild(toast);
        setTimeout(() => {
            if (toast.parentNode) toast.parentNode.removeChild(toast);
        }, 3000);
    }
};

window.QingShiEmailAuto = QingShiEmailAuto;
console.log('✅ QingShiEmailAuto 模块已加载');
