// qingshi-email-scheduler.js
// 情事了了 - 定时寄信调度器 (L8)
//
// 模块职责（红线）：
//   1) start() 后启动 30 分钟轮询,扫 enabled 任务,按 type 判定触发
//   2) 触发 → 调 QingShiEmailManual.generateLetter (无 customStyle/无 presetSubject)
//          → QingShiEmailClient.sendMailAndLog (mode='scheduled')
//   3) _inflight Set 防同一任务并发触发(慢 AI 期间下一轮不会再起)
//   4) random 类型触发后立即重算 nextTriggerAt
//   5) 不碰 UI / 不绑事件 (UI 在 qingshi.js)
//
// 加载顺序: wechat.js → qingshi-email-* (crypto/client/manual/auto-prompt/auto)
//          → 本文件 → qingshi.js
//
// 触发判定（_shouldTrigger）:
//   interval:  now - (lastTriggerAt || 0) >= intervalHours * 3600_000
//   daily:     当前时刻 ±15min 命中 dailyTime,且 lastTriggerAt 不在今天
//   random:    nextTriggerAt && now >= nextTriggerAt
//
// API: window.QingShiEmailScheduler.start()
//      window.QingShiEmailScheduler.computeNextRandom(cycleDays, fromTs)

const QingShiEmailScheduler = {

    _timer: null,
    _inflight: new Set(),
    _POLL_MS: 5 * 60 * 1000,            // 5 分钟轮询(精度 ±5min)

    start() {
        if (this._timer) return;
        // 先跑一次,兜住"重启即应触发"的场景
        this._tick().catch(e => console.warn('[QingShiEmailScheduler] tick error:', e));
        this._timer = setInterval(() => {
            this._tick().catch(e => console.warn('[QingShiEmailScheduler] tick error:', e));
        }, this._POLL_MS);
        console.log('[QingShiEmailScheduler] 已启动,轮询 30min');
    },

    async _tick() {
        await AppDBReady;
        const has = await QingShiEmailCrypto.hasQQEmail();
        if (!has) return;  // 邮箱未配置直接跳过

        const all = await AppDB.qingshiEmailSchedules.toArray();
        const now = Date.now();
        for (const s of all) {
            if (!s.enabled) continue;
            if (this._inflight.has(s.id)) continue;
            if (!this._shouldTrigger(s, now)) continue;
            this._inflight.add(s.id);
            this._triggerOne(s, now)
                .catch(e => console.warn('[QingShiEmailScheduler] trigger error:', e))
                .finally(() => this._inflight.delete(s.id));
        }

        // pending_send 队列(回信功能用): 到时自动 SMTP 发出
        // _inflight key 用 'log_'+id 前缀防与 schedule.id (数字) 撞键
        const pending = await AppDB.qingshiEmailLog
            .where('status').equals('pending_send')
            .toArray();
        for (const log of pending) {
            const key = 'log_' + log.id;
            if (this._inflight.has(key)) continue;
            if ((log.scheduledSendAt || 0) > now) continue;
            this._inflight.add(key);
            this._sendPendingLog(log)
                .catch(e => console.warn('[QingShiEmailScheduler] send pending log error:', e))
                .finally(() => this._inflight.delete(key));
        }
    },

    _shouldTrigger(s, now) {
        if (s.type === 'interval') {
            if (!s.intervalHours || s.intervalHours <= 0) return false;
            // 修复: 用 createdAt 兜底,避免新建时 lastTriggerAt=null 导致 last=0 立即触发
            const last = s.lastTriggerAt || s.createdAt || 0;
            return now - last >= s.intervalHours * 3600_000;
        }
        if (s.type === 'daily') {
            if (!s.dailyTime) return false;
            const m = s.dailyTime.match(/^(\d{1,2}):(\d{2})$/);
            if (!m) return false;
            const targetH = parseInt(m[1]);
            const targetM = parseInt(m[2]);
            const d = new Date(now);
            const targetTs = new Date(
                d.getFullYear(), d.getMonth(), d.getDate(),
                targetH, targetM, 0, 0
            ).getTime();
            // 修复: 改"补发"逻辑 - 已到点 + 12h 内未超 才触发
            //   提前 (now < targetTs) 不触发, 等到点
            //   错过 12h+ 不补发, 避免半夜补昨天的早晨信
            //   今天没触发过 + 已到点 → 触发(补发上来)
            if (targetTs > now) return false;
            if (now - targetTs > 12 * 3600_000) return false;
            if (s.lastTriggerAt) {
                const last = new Date(s.lastTriggerAt);
                if (last.getFullYear() === d.getFullYear() &&
                    last.getMonth() === d.getMonth() &&
                    last.getDate() === d.getDate()) {
                    return false;
                }
            }
            return true;
        }
        if (s.type === 'random') {
            if (!s.nextTriggerAt) return false;
            return now >= s.nextTriggerAt;
        }
        return false;
    },

    async _triggerOne(s, now) {
        // 取 char 名(双 lookup,容错 schedule 旧的 charName 字段)
        const cidNum = parseInt(s.contactId);
        let contact = (!isNaN(cidNum)) ? await AppDB.contacts.get(cidNum) : null;
        if (!contact) contact = await AppDB.contacts.get(String(s.contactId));
        if (!contact) {
            // Bug 7 修复: contact 不存在 → 自动 disable, 防 30min 死循环重试
            console.warn('[QingShiEmailScheduler] contact 不存在, 自动 disable schedule:', s.id);
            try {
                await AppDB.qingshiEmailSchedules.update(s.id, {
                    enabled: false,
                    updatedAt: Date.now()
                });
            } catch {}
            return;
        }
        const charName = contact.name || contact.persona?.name || s.charName || 'char';

        // 调 AI 生成
        let letter;
        try {
            letter = await QingShiEmailManual.generateLetter(s.contactId, '');
        } catch (e) {
            console.warn('[QingShiEmailScheduler] generateLetter 失败:', e?.message || e);
            return;  // 不更新 lastTriggerAt → 下次轮询重试
        }
        const { from_name, subject, body } = letter || {};
        if (!body) {
            console.warn('[QingShiEmailScheduler] 信件为空,跳过发送');
            return;  // 不更新 lastTriggerAt → 下次重试
        }

        // 发送
        const r = await QingShiEmailClient.sendMailAndLog({
            to: s.recipient,
            subject: subject || '(未命名)',
            body,
            fromName: from_name || charName,
            contactId: s.contactId,
            charName,
            mode: 'scheduled'
        });

        // Bug 4 + 5 修复: 仅在 SMTP 成功时才更新 lastTriggerAt / nextTriggerAt
        // 失败 → 不更新 → 下次轮询会重试(避免一次失败导致整周期/整天丢失)
        if (!r.ok) {
            console.warn('[QingShiEmailScheduler] SMTP 失败,下次重试:', r.code);
            return;
        }

        // Bug 3 修复: interval 用预期时刻作下次基准, 避免累积漂移
        //   预期时刻 = (lastTriggerAt 或 createdAt) + intervalHours
        //   如预期 ≤ now 且未错过整个周期 → 用预期作下次基准(防漂移)
        //   否则(新建首发或大幅错过补发)→ 用 now(避免一次性补发 N 封)
        let nextLastTriggerAt = now;
        if (s.type === 'interval' && s.intervalHours > 0) {
            const baseTs = s.lastTriggerAt || s.createdAt || 0;
            if (baseTs > 0) {
                const intervalMs = s.intervalHours * 3600_000;
                const expected = baseTs + intervalMs;
                if (expected <= now && (now - expected) < intervalMs) {
                    nextLastTriggerAt = expected;
                }
            }
        }

        const patch = { lastTriggerAt: nextLastTriggerAt, updatedAt: now };
        if (s.type === 'random') {
            // Bug 6 在 computeNextRandom 内修, nextTriggerAt 至少 +6h
            patch.nextTriggerAt = this.computeNextRandom(s.randomDays, now);
        }
        await AppDB.qingshiEmailSchedules.update(s.id, patch);

        // 成功 → 顶部 toast + 同步刷新 UI(若情事了了页正打开)
        this._showTopToast(`${charName} 给你寄了一封定时邮件`);
        if (typeof QingShiManager !== 'undefined') {
            if (QingShiManager._refreshHistoryList) {
                QingShiManager._refreshHistoryList().catch(() => {});
            }
            if (QingShiManager.refreshHomeStats) {
                QingShiManager.refreshHomeStats().catch(() => {});
            }
            if (QingShiManager._renderScheduleList) {
                QingShiManager._renderScheduleList().catch(() => {});
            }
        }
    },

    /**
     * pending_send 队列发送 (回信功能用):
     *   - log 已经是 char 决策好的内容,直接走 SMTP
     *   - 成功 → status='sent' + sentAt=now,toast + 刷 UI(含 modal thread)
     *   - 失败 → status='failed' (silent,不通知, 保持惊喜感)
     */
    async _sendPendingLog(log) {
        const cidNum = parseInt(log.contactId);
        let contact = (!isNaN(cidNum)) ? await AppDB.contacts.get(cidNum) : null;
        if (!contact) contact = await AppDB.contacts.get(String(log.contactId));
        const charName = contact?.name || contact?.persona?.name || log.charName || 'char';

        const recipient = log.recipient;
        if (!recipient) {
            await AppDB.qingshiEmailLog.update(log.id, {
                status: 'failed',
                errorCode: 'NO_RECIPIENT',
                sentAt: Date.now()
            });
            return;
        }

        const r = await QingShiEmailClient.sendMail({
            to: recipient,
            subject: log.subject || '(无主题)',
            body: log.body || '',
            fromName: log.fromName || charName
        });

        if (r.ok) {
            await AppDB.qingshiEmailLog.update(log.id, {
                status: 'sent',
                sentAt: Date.now()
            });
            this._showTopToast(`${charName} 给你寄了一封信`);
            if (typeof QingShiManager !== 'undefined') {
                QingShiManager._refreshHistoryList?.().catch(() => {});
                QingShiManager.refreshHomeStats?.().catch(() => {});
                QingShiManager._refreshOpenModalThread?.().catch(() => {});
            }
        } else {
            await AppDB.qingshiEmailLog.update(log.id, {
                status: 'failed',
                errorCode: r.code,
                sentAt: Date.now()
            });
        }
    },

    /**
     * 在 [now, now + cycleDays * 86400_000) 之间随机选一个时刻
     * @param {number} cycleDays 周期天数
     * @param {number} fromTs    起算时间戳
     */
    computeNextRandom(cycleDays, fromTs) {
        const days = (cycleDays && cycleDays > 0) ? cycleDays : 1;
        const totalMs = days * 86400_000;
        // Bug 6 修复: 最低间隔 6h, 避免 Math.random()=0 时立即重发
        const MIN_INTERVAL_MS = 6 * 3600_000;
        let offset;
        if (totalMs <= MIN_INTERVAL_MS) {
            // 周期 ≤ 6h(极端情况, UI 通常 ≥ 1 天) - 退化为全周期随机
            offset = Math.floor(Math.random() * totalMs);
        } else {
            // 偏移 ∈ [MIN_INTERVAL_MS, totalMs)
            offset = MIN_INTERVAL_MS + Math.floor(Math.random() * (totalMs - MIN_INTERVAL_MS));
        }
        return fromTs + offset;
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

window.QingShiEmailScheduler = QingShiEmailScheduler;
console.log('✅ QingShiEmailScheduler 模块已加载');
