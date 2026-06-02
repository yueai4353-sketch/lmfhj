/**
 * ChatSearchManager — 查找聊天记录模块（单聊）
 * 依赖（全局）: ChatDB, ChatDBHelper, ChatManager, NavigationManager, vibrate, AppDB
 *
 * 入口：ChatSearchManager.open(contactId)
 * 跳转：ChatSearchManager.jumpToMessage(contactId, fullTimestamp)
 */
(function () {
    'use strict';

    const HIDDEN_TYPES = new Set(['group-silent', 'proactive']);

    const ChatSearchManager = {
        _contactId: null,
        _bound: false,
        _filter: 'all',
        _keyword: '',
        _dateMs: 0,
        _debounceTimer: null,
        _msgsCache: null,
        _msgsCacheContactId: null,
        _resultsListenerBound: false,
        _closeTimer: null,
        _previewState: null,
        _calYear: null,
        _calMonth: null,
        _loadingDown: false,

        async open(contactId) {
            if (!contactId) return;
            if (String(contactId).startsWith('group_')) {
                alert('群聊查找正在开发中');
                return;
            }
            const page = document.getElementById('chat-search');
            if (!page) {
                console.error('[ChatSearch] 找不到 chat-search 页面');
                return;
            }

            // 取消任何 pending 的 close cleanup（防快速 close→open 竞态）
            if (this._closeTimer) {
                clearTimeout(this._closeTimer);
                this._closeTimer = null;
            }

            this._contactId = String(contactId);
            this._filter = 'all';
            this._keyword = '';
            this._dateMs = 0;
            this._msgsCache = null;
            this._msgsCacheContactId = null;
            this._calYear = null;
            this._calMonth = null;

            const input = document.getElementById('chat-search-input');
            const clearBtn = document.getElementById('chat-search-clear');
            const calWrap = document.getElementById('chat-search-calendar-wrap');
            if (input) input.value = '';
            if (clearBtn) clearBtn.style.display = 'none';
            if (calWrap) calWrap.style.display = 'none';
            document.querySelectorAll('#chat-search .chat-search-chip').forEach(b => {
                b.classList.toggle('active', b.dataset.filter === 'all');
            });
            this._renderEmpty();

            // 显示页面（叠在 chat-settings 之上，DOM 顺序在后）
            page.classList.remove('active', 'slide-in', 'slide-from-right', 'slide-out');
            page.style.display = 'none';
            setTimeout(() => {
                page.style.display = 'flex';
                setTimeout(() => page.classList.add('active', 'slide-in'), 10);
            }, 10);

            NavigationManager.push('chat-search');

            if (!this._bound) {
                this._bindEvents();
                this._bound = true;
            }
            setTimeout(() => { try { input && input.focus(); } catch (_) {} }, 350);
        },

        close(opts) {
            opts = opts || {};
            const page = document.getElementById('chat-search');
            if (!page) return;
            page.classList.remove('active', 'slide-in');
            page.classList.add('slide-from-right');
            if (this._closeTimer) clearTimeout(this._closeTimer);
            this._closeTimer = setTimeout(() => {
                page.classList.remove('slide-from-right');
                page.style.display = 'none';
                const list = document.getElementById('chat-search-results');
                if (list) list.innerHTML = '';
                this._msgsCache = null;
                this._msgsCacheContactId = null;
                this._closeTimer = null;
            }, 300);
            if (NavigationManager.current() === 'chat-search') {
                NavigationManager.pop();
            }
            if (!opts.skipVibrate && typeof vibrate === 'function') vibrate();
        },

        _bindEvents() {
            const backBtn = document.getElementById('chat-search-back');
            if (backBtn) {
                backBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.close();
                });
            }
            const input = document.getElementById('chat-search-input');
            const clearBtn = document.getElementById('chat-search-clear');
            if (input) {
                let imeComposing = false;
                const triggerSearch = (immediate) => {
                    const v = input.value.trim();
                    this._keyword = v;
                    if (clearBtn) clearBtn.style.display = v ? 'inline-flex' : 'none';
                    clearTimeout(this._debounceTimer);
                    if (immediate) {
                        this._run();
                    } else {
                        this._debounceTimer = setTimeout(() => this._run(), 200);
                    }
                };
                input.addEventListener('compositionstart', () => { imeComposing = true; });
                input.addEventListener('compositionend', () => {
                    imeComposing = false;
                    triggerSearch();
                });
                input.addEventListener('input', () => {
                    if (imeComposing) return;
                    triggerSearch();
                });
                input.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter' && !imeComposing) {
                        e.preventDefault();
                        try { input.blur(); } catch (_) {}
                        triggerSearch(true);
                    }
                });
            }
            if (clearBtn) {
                clearBtn.addEventListener('click', () => {
                    if (input) input.value = '';
                    this._keyword = '';
                    clearBtn.style.display = 'none';
                    this._run();
                    if (typeof vibrate === 'function') vibrate();
                });
            }
            document.querySelectorAll('#chat-search .chat-search-chip').forEach(btn => {
                btn.addEventListener('click', () => {
                    const f = btn.dataset.filter;
                    this._filter = f;
                    document.querySelectorAll('#chat-search .chat-search-chip').forEach(b => {
                        b.classList.toggle('active', b === btn);
                    });
                    const calWrap = document.getElementById('chat-search-calendar-wrap');
                    if (f === 'date') {
                        if (calWrap) calWrap.style.display = 'block';
                        this._renderEmpty('请点击日历上的日期跳转到当天聊天');
                        this._initCalendar();
                    } else {
                        if (calWrap) calWrap.style.display = 'none';
                        this._run();
                    }
                    if (typeof vibrate === 'function') vibrate();
                });
            });
            this._bindCalendar();

            // 结果列表事件委托（一次绑定，N 行共用）
            const list = document.getElementById('chat-search-results');
            if (list && !this._resultsListenerBound) {
                list.addEventListener('click', (e) => {
                    const row = e.target.closest('.chat-search-result-item');
                    if (!row || !row.dataset.timestamp || !this._contactId) return;
                    this.jumpToMessage(this._contactId, parseInt(row.dataset.timestamp));
                });
                this._resultsListenerBound = true;
            }
        },

        _renderEmpty(text) {
            const list = document.getElementById('chat-search-results');
            if (!list) return;
            list.classList.remove('image-grid-mode');  // 切回普通文本提示布局
            list.innerHTML = '';
            const div = document.createElement('div');
            div.className = 'chat-search-empty';
            div.textContent = text || '输入关键词或选择类型，开始查找';
            list.appendChild(div);
        },

        async _fetchAllMessages(contactId) {
            if (this._msgsCache && this._msgsCacheContactId === String(contactId)) {
                return this._msgsCache;
            }
            const cidStr = String(contactId);
            const cidNumParsed = parseInt(cidStr);
            const cidNum = !isNaN(cidNumParsed) ? cidNumParsed : null;
            const queries = [
                ChatDB.messages
                    .where('[contactId+fullTimestamp]')
                    .between([cidStr, 0], [cidStr, Infinity])
                    .toArray()
            ];
            if (cidNum !== null) {
                queries.push(
                    ChatDB.messages
                        .where('[contactId+fullTimestamp]')
                        .between([cidNum, 0], [cidNum, Infinity])
                        .toArray()
                );
            }
            const results = await Promise.all(queries);
            const all = [...(results[0] || []), ...(results[1] || [])];
            const msgs = this._dedup(all);
            this._msgsCache = msgs;
            this._msgsCacheContactId = String(contactId);
            return msgs;
        },

        _dedup(allMsgs) {
            const map = new Map();
            for (const m of allMsgs) {
                const existing = map.get(m.fullTimestamp);
                if (!existing) {
                    map.set(m.fullTimestamp, m);
                    continue;
                }
                const newStatus = m.redpacketStatus || m.transferStatus || 'pending';
                const oldStatus = existing.redpacketStatus || existing.transferStatus || 'pending';
                if ((newStatus === 'accepted' || newStatus === 'rejected') && oldStatus === 'pending') {
                    map.set(m.fullTimestamp, m);
                } else if (newStatus === oldStatus && m.id > existing.id) {
                    map.set(m.fullTimestamp, m);
                }
            }
            return Array.from(map.values()).sort((a, b) => a.fullTimestamp - b.fullTimestamp);
        },

        async _run() {
            const list = document.getElementById('chat-search-results');
            if (!list || !this._contactId) return;
            // 默认清除图片网格模式，仅 image filter 分支会重新添加
            list.classList.remove('image-grid-mode');
            const filter = this._filter, keyword = this._keyword, dateMs = this._dateMs;

            if (filter === 'all' && !keyword) return this._renderEmpty();
            // date 模式不列表，由 date.change 单独触发 jumpToMessage
            if (filter === 'date') {
                return this._renderEmpty(dateMs ? '请选择日期跳转到当天聊天' : '请选择日期查看当天聊天');
            }

            try {
                const msgs = await this._fetchAllMessages(this._contactId);
                const kw = (keyword || '').toLowerCase();

                const matched = msgs.filter(m => {
                    if (m.isDate) return false;
                    if (HIDDEN_TYPES.has(m.messageType)) return false;
                    if (filter !== 'all' && !this._typeMatch(m, filter)) return false;
                    if (kw && !this._kwMatch(m, kw)) return false;
                    return true;
                });

                matched.reverse(); // 最新在上
                if (matched.length === 0) return this._renderEmpty('没有找到相关聊天记录');

                // 图片网格视图（仿真实微信"图片及视频"搜索结果）
                if (filter === 'image') {
                    list.classList.add('image-grid-mode');
                    const frag = document.createDocumentFragment();
                    for (const msg of matched) frag.appendChild(this._buildImageGridItem(msg));
                    list.innerHTML = '';
                    list.appendChild(frag);
                    return;
                }

                // 其他 filter 保持原列表渲染
                const ctx = await ChatDBHelper.preloadRenderContext(this._contactId);
                const frag = document.createDocumentFragment();
                for (const msg of matched) frag.appendChild(this._buildRow(msg, ctx, kw));
                list.innerHTML = '';
                list.appendChild(frag);
            } catch (err) {
                console.error('[ChatSearch] 查询失败:', err);
                this._renderEmpty('查询出错，请重试');
            }
        },

        _typeMatch(msg, filter) {
            const t = msg.messageType;
            switch (filter) {
                case 'image':   return t === 'image' || t === 'emoji' || t === 'video';
                case 'voice':   return t === 'voice';
                case 'file':    return t === 'file';
                case 'payment': return t === 'redpacket' || t === 'transfer';
                case 'bgm':     return t === 'bgm';
                case 'call':    return t === 'call';
                default:        return true;
            }
        },

        _kwMatch(msg, kw) {
            const fields = [msg.content, msg.voiceText, msg.redpacketMessage, msg.transferNote, msg.nickname];
            for (const f of fields) {
                if (f && String(f).toLowerCase().includes(kw)) return true;
            }
            return false;
        },

        async _initCalendar() {
            try {
                const msgs = await this._fetchAllMessages(this._contactId);
                // 首次进入 date 模式时定位到最新一条消息所在月
                if (this._calYear === null || this._calMonth === null) {
                    let latestTs = 0;
                    for (let i = msgs.length - 1; i >= 0; i--) {
                        const m = msgs[i];
                        if (m.isDate || HIDDEN_TYPES.has(m.messageType)) continue;
                        latestTs = m.fullTimestamp;
                        break;
                    }
                    const refDate = latestTs > 0 ? new Date(latestTs) : new Date();
                    this._calYear = refDate.getFullYear();
                    this._calMonth = refDate.getMonth();
                }
                this._renderCalendar(msgs);
            } catch (e) {
                console.error('[ChatSearch] 日历初始化失败:', e);
            }
        },

        _renderCalendar(msgs) {
            const grid = document.getElementById('chat-search-cal-grid');
            const title = document.getElementById('chat-search-cal-title');
            if (!grid || !title) return;
            title.textContent = `${this._calYear}年${this._calMonth + 1}月`;

            // 收集当月有消息的天数（用 Y-M-D 字符串作 key）
            const daySet = new Set();
            const yearKey = this._calYear;
            const monthKey = this._calMonth;
            for (const m of msgs) {
                if (m.isDate || HIDDEN_TYPES.has(m.messageType)) continue;
                const d = new Date(m.fullTimestamp);
                if (d.getFullYear() === yearKey && d.getMonth() === monthKey) {
                    daySet.add(d.getDate());
                }
            }

            grid.innerHTML = '';
            const firstDay = new Date(this._calYear, this._calMonth, 1);
            const startWeekday = firstDay.getDay();  // 0=星期日
            const daysInMonth = new Date(this._calYear, this._calMonth + 1, 0).getDate();

            // 月初前的空格（上月日期占位）
            for (let i = 0; i < startWeekday; i++) {
                const span = document.createElement('span');
                span.className = 'chat-search-cal-day other-month';
                grid.appendChild(span);
            }
            // 当月日期
            for (let d = 1; d <= daysInMonth; d++) {
                const btn = document.createElement('button');
                btn.type = 'button';
                const hasMsg = daySet.has(d);
                btn.className = 'chat-search-cal-day ' + (hasMsg ? 'has-msg' : 'no-msg');
                btn.textContent = String(d);
                if (hasMsg) btn.dataset.day = String(d);
                grid.appendChild(btn);
            }
        },

        _bindCalendar() {
            const prev = document.getElementById('chat-search-cal-prev');
            const next = document.getElementById('chat-search-cal-next');
            const grid = document.getElementById('chat-search-cal-grid');
            if (prev) {
                prev.addEventListener('click', async () => {
                    if (--this._calMonth < 0) { this._calMonth = 11; this._calYear--; }
                    try {
                        const msgs = await this._fetchAllMessages(this._contactId);
                        this._renderCalendar(msgs);
                    } catch (e) { console.error('[ChatSearch] 上月切换失败:', e); }
                    if (typeof vibrate === 'function') vibrate();
                });
            }
            if (next) {
                next.addEventListener('click', async () => {
                    if (++this._calMonth > 11) { this._calMonth = 0; this._calYear++; }
                    try {
                        const msgs = await this._fetchAllMessages(this._contactId);
                        this._renderCalendar(msgs);
                    } catch (e) { console.error('[ChatSearch] 下月切换失败:', e); }
                    if (typeof vibrate === 'function') vibrate();
                });
            }
            if (grid) {
                grid.addEventListener('click', async (e) => {
                    const btn = e.target.closest('.chat-search-cal-day.has-msg');
                    if (!btn || !btn.dataset.day || !this._contactId) return;
                    const d = parseInt(btn.dataset.day);
                    if (isNaN(d)) return;
                    const dayStart = new Date(this._calYear, this._calMonth, d).getTime();
                    const dayEnd = dayStart + 86400000;
                    this._dateMs = dayStart;
                    try {
                        const msgs = await this._fetchAllMessages(this._contactId);
                        const target = msgs.find(m =>
                            !m.isDate &&
                            !HIDDEN_TYPES.has(m.messageType) &&
                            m.fullTimestamp >= dayStart &&
                            m.fullTimestamp < dayEnd
                        );
                        if (target) this.jumpToMessage(this._contactId, target.fullTimestamp);
                    } catch (err) {
                        console.error('[ChatSearch] 日期跳转失败:', err);
                    }
                });
            }
        },

        // 通用：tap 触发 onTap，长按 500ms 触发 onLongPress（带 vibrate 反馈）
        // 触摸/鼠标二选一绑定，避免 mousedown synthesize 误重启 timer
        _attachLongPressAndTap(item, onTap, onLongPress) {
            let timer = null;
            let longPressed = false;

            const startPress = () => {
                longPressed = false;
                if (timer) clearTimeout(timer);
                timer = setTimeout(() => {
                    timer = null;
                    longPressed = true;
                    if (typeof vibrate === 'function') vibrate();
                    try { if (typeof onLongPress === 'function') onLongPress(); } catch (_) {}
                }, 500);
            };
            const cancelPress = () => {
                if (timer) { clearTimeout(timer); timer = null; }
            };

            const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
            if (isTouch) {
                item.addEventListener('touchstart', startPress, { passive: true });
                item.addEventListener('touchmove', cancelPress, { passive: true });
                item.addEventListener('touchend', cancelPress, { passive: true });
                item.addEventListener('touchcancel', cancelPress, { passive: true });
            } else {
                item.addEventListener('mousedown', startPress);
                item.addEventListener('mousemove', cancelPress);
                item.addEventListener('mouseup', cancelPress);
                item.addEventListener('mouseleave', cancelPress);
            }

            item.addEventListener('click', (e) => {
                e.stopPropagation();
                if (longPressed) {
                    longPressed = false;
                    e.preventDefault();
                    return;
                }
                if (typeof onTap === 'function') {
                    try { onTap(); } catch (_) {}
                }
            });
        },

        _buildImageGridItem(msg) {
            const item = document.createElement('div');
            item.className = 'chat-search-img-item';
            item.dataset.timestamp = msg.fullTimestamp;

            const t = msg.messageType;
            const hasRealImage = (t === 'image' || t === 'emoji')
                && msg.image
                && (msg.image.startsWith('data:image')
                    || msg.image.startsWith('http')
                    || msg.image.startsWith('blob:'));

            // 长按 → 跳转聊天位置（复用 jumpToMessage 完整逻辑：cap 500 + prepend 200 + 查看更多消息按钮 + preview / reload latest，全部与关键词/日期搜索一致）
            const jumpAction = () => this.jumpToMessage(this._contactId, msg.fullTimestamp);

            if (hasRealImage) {
                // 真实图片：缩略图，tap 看图 / 长按跳转
                const img = document.createElement('img');
                img.src = msg.image;
                img.loading = 'lazy';
                img.alt = '';
                item.appendChild(img);
                this._attachLongPressAndTap(item,
                    () => {
                        if (typeof window.openImageViewer === 'function') {
                            window.openImageViewer(msg.image);
                        }
                    },
                    jumpAction
                );
            } else if (t === 'video') {
                // 视频占位：tap 无操作 / 长按跳转
                const inner = document.createElement('div');
                inner.className = 'chat-search-img-item-text';
                inner.textContent = '[视频]';
                item.appendChild(inner);
                this._attachLongPressAndTap(item, null, jumpAction);
            } else {
                // AI 文字描述图片 → 灰底显示截断描述，tap 看描述 / 长按跳转
                const inner = document.createElement('div');
                inner.className = 'chat-search-img-item-text';
                inner.textContent = (msg.content || '[图片]').slice(0, 150);
                item.appendChild(inner);
                this._attachLongPressAndTap(item,
                    () => {
                        if (window.ChatManager && typeof ChatManager.showImageDescription === 'function') {
                            ChatManager.showImageDescription(msg.content || '');
                        }
                    },
                    jumpAction
                );
            }
            return item;
        },

        _buildRow(msg, ctx, kw) {
            const row = document.createElement('div');
            row.className = 'chat-search-result-item';
            row.dataset.timestamp = msg.fullTimestamp;

            const isUser = msg.type === 'sent' || (msg.type === 'narrator' && msg.sender === 'user');
            const avatar = document.createElement('div');
            avatar.className = 'chat-search-result-avatar';

            let src = '', name = '';
            if (isUser) {
                src = (window.getEffectiveUserAvatarFromCtx ? window.getEffectiveUserAvatarFromCtx(ctx, {}) : null) || '';
                name = (ctx.myPersona && ctx.myPersona.name) || '我';
            } else {
                const c = ctx.contacts.get(parseInt(msg.contactId)) || ctx.contacts.get(String(msg.contactId));
                src = (c && c.avatar) || msg.avatar || '';
                name = (c && (c.remark || c.remarkName || c.nickname || c.name)) || msg.nickname || '对方';
            }
            const valid = src && (src.startsWith('data:image') || src.startsWith('http') || src.startsWith('blob:'));
            if (valid) {
                const img = document.createElement('img');
                img.src = src;
                img.alt = '';
                avatar.appendChild(img);
            } else {
                avatar.textContent = (name[0] || '?');
            }
            row.appendChild(avatar);

            const main = document.createElement('div');
            main.className = 'chat-search-result-main';
            const top = document.createElement('div');
            top.className = 'chat-search-result-top';
            const nameEl = document.createElement('span');
            nameEl.className = 'chat-search-result-name';
            nameEl.textContent = name;
            const timeEl = document.createElement('span');
            timeEl.className = 'chat-search-result-time';
            timeEl.textContent = this._fmtTime(msg.fullTimestamp);
            top.appendChild(nameEl);
            top.appendChild(timeEl);
            const snippet = document.createElement('div');
            snippet.className = 'chat-search-result-snippet';
            snippet.innerHTML = this._buildSnippet(msg, kw);
            main.appendChild(top);
            main.appendChild(snippet);
            row.appendChild(main);
            return row;
        },

        _buildSnippet(msg, kw) {
            let raw = '';
            switch (msg.messageType) {
                case 'voice':       raw = `[语音] ${msg.voiceText || ''}`; break;
                case 'image':       raw = msg.content ? `[图片] ${msg.content}` : '[图片]'; break;
                case 'emoji':       raw = '[表情]'; break;
                case 'video':       raw = '[视频]'; break;
                case 'redpacket':   raw = `[红包] ${msg.redpacketMessage || ''}`; break;
                case 'transfer':    raw = `[转账] ${msg.transferNote || ''}`; break;
                case 'location':    raw = `[位置] ${msg.content || ''}`; break;
                case 'file': {
                    // file content 为 JSON 字符串 {name, charCount, mode, chapterCount}
                    let fname = '';
                    try {
                        const fd = typeof msg.content === 'string' ? JSON.parse(msg.content) : msg.content;
                        fname = (fd && fd.name) || '';
                    } catch (_) {}
                    raw = fname ? `📄 ${fname}` : '[文件]';
                    break;
                }
                case 'call':        raw = `[通话] ${msg.content || ''}`; break;
                case 'bgm': {
                    // bgm content 为 JSON 字符串 {title, artist, feeling, color, audioUrl}
                    let title = '', artist = '';
                    try {
                        const bd = typeof msg.content === 'string' ? JSON.parse(msg.content) : msg.content;
                        title = (bd && bd.title) || '';
                        artist = (bd && bd.artist) || '';
                    } catch (_) {}
                    const display = title && artist ? `${title} - ${artist}` : (title || artist || '');
                    raw = display ? `🎧 ${display}` : '[音乐]';
                    break;
                }
                case 'dream_report':raw = `[梦境] ${msg.dreamPreview || msg.content || ''}`; break;
                case 'moment_share':raw = `[朋友圈] ${msg.content || ''}`; break;
                case 'scene':       raw = '[小剧场]'; break;
                case 'narrator':    raw = msg.content || ''; break;
                default:            raw = msg.content || '';
            }
            raw = String(raw).slice(0, 240);
            const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            if (!kw) return esc(raw);
            const idx = raw.toLowerCase().indexOf(kw);
            if (idx < 0) return esc(raw);
            const a = Math.max(0, idx - 30);
            const b = Math.min(raw.length, idx + kw.length + 60);
            return `${a > 0 ? '…' : ''}${esc(raw.slice(a, idx))}<em>${esc(raw.slice(idx, idx + kw.length))}</em>${esc(raw.slice(idx + kw.length, b))}${b < raw.length ? '…' : ''}`;
        },

        _fmtTime(ts) {
            if (!ts) return '';
            const d = new Date(ts), now = new Date();
            const pad = (n) => String(n).padStart(2, '0');
            if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()) {
                return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
            }
            if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1}月${d.getDate()}日`;
            return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
        },

        _savePreviewState() {
            const input = document.getElementById('chat-search-input');
            const list = document.getElementById('chat-search-results');
            this._previewState = {
                contactId: this._contactId,
                keyword: this._keyword,
                filter: this._filter,
                dateMs: this._dateMs,
                inputValue: input ? input.value : '',
                calYear: this._calYear,
                calMonth: this._calMonth,
                resultsScrollTop: list ? list.scrollTop : 0
            };
        },

        isInPreviewMode() {
            return NavigationManager.current() === 'chat-search-preview';
        },

        async restoreFromPreview() {
            const state = this._previewState;
            if (!state) return;
            this._previewState = null;

            // 1. 取消 pending close cleanup
            if (this._closeTimer) {
                clearTimeout(this._closeTimer);
                this._closeTimer = null;
            }

            // 2. 弹出预览标记
            if (NavigationManager.current() === 'chat-search-preview') {
                NavigationManager.pop();
            }

            // 3. 还原状态变量（同步）
            this._contactId = state.contactId;
            this._filter = state.filter;
            this._keyword = state.keyword;
            this._dateMs = state.dateMs;
            this._calYear = state.calYear;
            this._calMonth = state.calMonth;

            // 4. 还原 UI（同步）
            const input = document.getElementById('chat-search-input');
            const clearBtn = document.getElementById('chat-search-clear');
            const calWrap = document.getElementById('chat-search-calendar-wrap');
            if (input) input.value = state.inputValue;
            if (clearBtn) clearBtn.style.display = state.keyword ? 'inline-flex' : 'none';
            if (calWrap) calWrap.style.display = state.filter === 'date' ? 'block' : 'none';
            document.querySelectorAll('#chat-search .chat-search-chip').forEach(b => {
                b.classList.toggle('active', b.dataset.filter === state.filter);
            });

            // 5. 显示 chat-settings — 瞬间，无动画（在 chat-search 之下）
            const settingsPage = document.getElementById('chat-settings');
            if (settingsPage) {
                settingsPage.classList.remove('slide-from-right', 'slide-out');
                settingsPage.style.transition = 'none';
                settingsPage.style.display = 'block';
                settingsPage.classList.add('active', 'slide-in');
                settingsPage.offsetHeight; // force layout commit
                settingsPage.style.transition = '';
            }
            NavigationManager.push('chat-settings');

            // 6. 显示 chat-search — 瞬间，无动画（用户直接看到搜索页）
            const searchPage = document.getElementById('chat-search');
            if (searchPage) {
                searchPage.classList.remove('slide-from-right', 'slide-out');
                searchPage.style.transition = 'none';
                searchPage.style.display = 'flex';
                searchPage.classList.add('active', 'slide-in');
                searchPage.offsetHeight; // force layout commit
                searchPage.style.transition = '';
            }
            NavigationManager.push('chat-search');

            // 7. 异步：渲染日历（如 date 模式）+ 重跑查询
            if (state.filter === 'date') {
                try {
                    const msgs = await this._fetchAllMessages(this._contactId);
                    this._renderCalendar(msgs);
                } catch (e) {
                    console.error('[ChatSearch] 日历渲染失败:', e);
                }
            }
            await this._run();
            if (state.filter !== 'date') {
                const list = document.getElementById('chat-search-results');
                if (list && state.resultsScrollTop > 0) {
                    requestAnimationFrame(() => {
                        list.scrollTop = state.resultsScrollTop;
                    });
                }
            }
        },

        async _prependOlderMessages(chatMessages, contactId, target) {
            // 计算 target 上方已有多少 chat-message — 智能 cap 避免冗余加载
            let aboveCount = 0;
            if (target) {
                let prev = target.previousElementSibling;
                while (prev) {
                    if (prev.classList && prev.classList.contains('chat-message')) aboveCount++;
                    prev = prev.previousElementSibling;
                }
            }
            const toLoad = Math.max(0, 200 - aboveCount);
            if (toLoad === 0) return;   // 已有 200+ 上文，跳过 IDB 查询和渲染

            // 找当前 DOM 中最早消息（含 chat-date）的 timestamp
            const allTsEls = Array.from(chatMessages.children).filter(
                el => el.dataset && el.dataset.timestamp
            );
            if (allTsEls.length === 0) return;
            const earliestTs = parseInt(allTsEls[0].dataset.timestamp);
            if (isNaN(earliestTs) || earliestTs <= 0) return;

            try {
                const cidStr = String(contactId);
                const cidNumParsed = parseInt(cidStr);
                const cidNum = !isNaN(cidNumParsed) ? cidNumParsed : null;
                // upperOpen=true 排除 earliestTs 自身，避免重复
                const queries = [
                    ChatDB.messages
                        .where('[contactId+fullTimestamp]')
                        .between([cidStr, 0], [cidStr, earliestTs], true, false)
                        .reverse()
                        .limit(toLoad)
                        .toArray()
                ];
                if (cidNum !== null) {
                    queries.push(
                        ChatDB.messages
                            .where('[contactId+fullTimestamp]')
                            .between([cidNum, 0], [cidNum, earliestTs], true, false)
                            .reverse()
                            .limit(toLoad)
                            .toArray()
                    );
                }
                const results = await Promise.all(queries);
                const all = [...(results[0] || []), ...(results[1] || [])];
                const olderMsgs = this._dedup(all);
                if (olderMsgs.length === 0) return;

                const ctx = await ChatDBHelper.preloadRenderContext(contactId);
                const frag = document.createDocumentFragment();
                for (const m of olderMsgs) {
                    const el = ChatDBHelper.createMessageElement(m, ctx);
                    if (el && typeof el.appendChild === 'function') {
                        frag.appendChild(el);
                    } else if (el && el.then) {
                        const real = await el;
                        if (real) frag.appendChild(real);
                    }
                }
                const firstChild = chatMessages.firstElementChild;
                if (firstChild) {
                    chatMessages.insertBefore(frag, firstChild);
                } else {
                    chatMessages.appendChild(frag);
                }
            } catch (e) {
                console.error('[ChatSearch] prepend 上文失败:', e);
            }
        },

        _attachScrollToTopListener(chatMessages) {
            // 清掉旧 listener，避免多次累积
            if (chatMessages._chatSearchScrollHandler) {
                chatMessages.removeEventListener('scroll', chatMessages._chatSearchScrollHandler);
                chatMessages._chatSearchScrollHandler = null;
            }

            let ready = false;
            const trigger = () => {
                chatMessages.removeEventListener('scroll', handler);
                chatMessages._chatSearchScrollHandler = null;
                if (typeof ChatManager !== 'undefined' && ChatManager.showCollapsedTip) {
                    try { ChatManager.showCollapsedTip(); } catch (_) {}
                }
            };
            const handler = () => {
                if (!ready) return;
                if (chatMessages.scrollTop < 80) trigger();
            };
            chatMessages._chatSearchScrollHandler = handler;
            chatMessages.addEventListener('scroll', handler, { passive: true });
            // 500ms 后 ready，跳过 jumpToMessage 自身 scrollIntoView 的程序触发；
            // 如果跳转后用户本就在顶部（target 在内容最前），立即弹按钮
            setTimeout(() => {
                ready = true;
                if (chatMessages.scrollTop < 80) trigger();
            }, 500);
        },

        // 加载 target 之后更多消息（搜索跳转后慢路径 cap 触发时由"查看更多消息"按钮调用）
        async loadMoreDown(chatMessages) {
            if (this._loadingDown) return;
            const contactId = (typeof ChatManager !== 'undefined') ? ChatManager.currentContactId : null;
            if (!contactId || !chatMessages) return;

            this._loadingDown = true;
            try {
                const allMsgs = chatMessages.querySelectorAll('.chat-message');
                if (allMsgs.length === 0) return;
                const lastTs = parseInt(allMsgs[allMsgs.length - 1].dataset.timestamp);
                if (isNaN(lastTs)) return;

                const cidStr = String(contactId);
                const cidNumParsed = parseInt(cidStr);
                const cidNum = !isNaN(cidNumParsed) ? cidNumParsed : null;
                // includeLower=false 排除 lastTs 自身（已加载）
                const queries = [
                    ChatDB.messages
                        .where('[contactId+fullTimestamp]')
                        .between([cidStr, lastTs], [cidStr, Infinity], false, true)
                        .limit(200)
                        .toArray()
                ];
                if (cidNum !== null) {
                    queries.push(
                        ChatDB.messages
                            .where('[contactId+fullTimestamp]')
                            .between([cidNum, lastTs], [cidNum, Infinity], false, true)
                            .limit(200)
                            .toArray()
                    );
                }
                const results = await Promise.all(queries);

                // Race 保护：IDB 查询期间 chat-messages 可能被 reload 清空或替换
                const stillValid = chatMessages.querySelectorAll('.chat-message');
                if (stillValid.length === 0) return;
                const currentLastTs = parseInt(stillValid[stillValid.length - 1].dataset.timestamp);
                if (currentLastTs !== lastTs) return;

                const hasMoreNext = (results[0] && results[0].length === 200)
                                 || (results[1] && results[1].length === 200);
                const all = [...(results[0] || []), ...(results[1] || [])];
                const newer = this._dedup(all);
                const btn = chatMessages.querySelector('.chat-search-load-more-down');
                if (newer.length === 0) {
                    if (btn) btn.remove();
                    return;
                }
                const ctx = await ChatDBHelper.preloadRenderContext(contactId);
                const frag = document.createDocumentFragment();
                for (const m of newer) {
                    const el = ChatDBHelper.createMessageElement(m, ctx);
                    if (el && typeof el.appendChild === 'function') {
                        frag.appendChild(el);
                    } else if (el && el.then) {
                        const real = await el;
                        if (real) frag.appendChild(real);
                    }
                }
                if (btn) {
                    chatMessages.insertBefore(frag, btn);
                } else {
                    chatMessages.appendChild(frag);
                }
                if (!hasMoreNext && btn) {
                    btn.remove();
                }
                // 同步 messageCollapseConfig 总数
                if (typeof ChatManager !== 'undefined' && ChatManager.messageCollapseConfig) {
                    ChatManager.messageCollapseConfig.totalMessageCount =
                        chatMessages.querySelectorAll('.chat-message').length;
                }
            } catch (e) {
                console.error('[ChatSearch] loadMoreDown failed:', e);
            } finally {
                this._loadingDown = false;
            }
        },

        async jumpToMessage(contactId, fullTimestamp) {
            const ts = Number(fullTimestamp);
            const sameContact = (typeof ChatManager !== 'undefined'
                && String(ChatManager.currentContactId) === String(contactId));

            // 不同联系人路径（罕见）：先关 overlays + pop chat-window，再 openChat
            if (!sameContact) {
                this.close({ skipVibrate: true });
                if (typeof ChatManager !== 'undefined') {
                    // 防止旧 contact 的 _searchJumpedTo 标志触发 reload 与新 contact 的 openChat 竞态
                    ChatManager._searchJumpedTo = false;
                    if (ChatManager.closeChatSettings) ChatManager.closeChatSettings();
                }
                if (NavigationManager.current() === 'chat-window') {
                    NavigationManager.pop();
                }
                if (typeof ChatManager !== 'undefined' && ChatManager.openChat) {
                    await ChatManager.openChat(String(contactId));
                }
                await new Promise(r => setTimeout(r, 50));
            }

            const chatMessages = document.getElementById('chat-messages');
            if (!chatMessages) {
                if (sameContact) {
                    if (typeof ChatManager !== 'undefined') {
                        // 防御性 reset，避免后续 closeChatSettings 触发错误 reload
                        ChatManager._searchJumpedTo = false;
                    }
                    this.close({ skipVibrate: true });
                    if (typeof ChatManager !== 'undefined' && ChatManager.closeChatSettings) {
                        ChatManager.closeChatSettings();
                    }
                }
                return;
            }

            // 在 overlays 仍覆盖时更新底下的 chat-window DOM（用户看不见这一过程）
            let target = chatMessages.querySelector(`.chat-message[data-timestamp="${ts}"]`);

            if (target) {
                // === 快路径：目标已在 DOM ===
                chatMessages.querySelectorAll('.chat-message.collapsed-message').forEach(el => {
                    el.classList.remove('collapsed-message');
                });
                // messageCollapseConfig 由 prepend 后的统一更新设置
            } else {
                // === 慢路径：仅载 [target.ts, target.ts+199 后续]（cap 200 性能优化）===
                try {
                    const cidStr = String(contactId);
                    const cidNumParsed = parseInt(cidStr);
                    const cidNum = !isNaN(cidNumParsed) ? cidNumParsed : null;
                    const queries = [
                        ChatDB.messages
                            .where('[contactId+fullTimestamp]')
                            .between([cidStr, ts], [cidStr, Infinity])
                            .limit(500)
                            .toArray()
                    ];
                    if (cidNum !== null) {
                        queries.push(
                            ChatDB.messages
                                .where('[contactId+fullTimestamp]')
                                .between([cidNum, ts], [cidNum, Infinity])
                                .limit(500)
                                .toArray()
                        );
                    }
                    const results = await Promise.all(queries);
                    // 任一 query 返回 500 即 DB 可能还有更多（不依赖 dedup 后 msgs.length）
                    const hasMore = (results[0] && results[0].length === 500)
                                 || (results[1] && results[1].length === 500);
                    const all = [...(results[0] || []), ...(results[1] || [])];
                    const msgs = this._dedup(all);
                    const ctx = await ChatDBHelper.preloadRenderContext(contactId);
                    chatMessages.innerHTML = '';
                    const frag = document.createDocumentFragment();
                    for (const m of msgs) {
                        const el = ChatDBHelper.createMessageElement(m, ctx);
                        if (el && typeof el.appendChild === 'function') {
                            frag.appendChild(el);
                        } else if (el && el.then) {
                            const real = await el;
                            if (real) frag.appendChild(real);
                        }
                    }
                    chatMessages.appendChild(frag);

                    // 标记：慢路径替换了 chat-messages，不再含真实 latest
                    // closeChatSettings 检测此标志后会 reload 最新 200 条
                    if (typeof ChatManager !== 'undefined') {
                        ChatManager._searchJumpedTo = true;
                    }

                    // 若 cap 触发（DB 还有更多）→ 在末尾加"查看更多消息"按钮（仅搜索跳转的专用 UI）
                    if (hasMore) {
                        const moreBtn = document.createElement('div');
                        moreBtn.className = 'chat-search-load-more-down';
                        moreBtn.textContent = '↓ 查看更多消息';
                        moreBtn.addEventListener('click', () => this.loadMoreDown(chatMessages));
                        chatMessages.appendChild(moreBtn);
                    }

                    // messageCollapseConfig 由 prepend 后的统一更新设置
                    target = chatMessages.querySelector(`.chat-message[data-timestamp="${ts}"]`);
                } catch (e) {
                    console.error('[ChatSearch] 慢路径加载失败:', e);
                }
            }

            // 预加载 target 之前的上文（智能 cap：根据 target 已有上文动态决定加载数量）
            await this._prependOlderMessages(chatMessages, contactId, target);

            // 基于最终 DOM 统一更新 messageCollapseConfig
            if (typeof ChatManager !== 'undefined' && ChatManager.messageCollapseConfig) {
                const loadedCount = chatMessages.querySelectorAll('.chat-message').length;
                let unloaded = 0;
                try {
                    const total = await ChatDBHelper.getMessageCount(contactId);
                    unloaded = Math.max(0, total - loadedCount);
                } catch (_) {}
                ChatManager.messageCollapseConfig.totalMessageCount = loadedCount;
                ChatManager.messageCollapseConfig.currentVisibleIndex = 0;
                ChatManager.messageCollapseConfig.collapsedCount = 0;
                ChatManager.messageCollapseConfig.unloadedCount = unloaded;
            }

            // 移除"加载更多/展开"按钮（让 _attachScrollToTopListener 在用户滚到顶时弹出）
            chatMessages.querySelectorAll('.expand-messages-btn').forEach(b => b.remove());

            // 滚动到目标（在 overlays 之下，用户看不见这一步）
            if (target) {
                chatMessages.offsetHeight; // 强制布局
                // 找 target 上方紧邻的 chat-date 分隔符（典型为日期跳转：当天首条上方就是分隔符）
                let scrollAnchor = null;
                let prev = target.previousElementSibling;
                while (prev) {
                    if (prev.classList && prev.classList.contains('chat-date')) {
                        scrollAnchor = prev;
                        break;
                    }
                    if (prev.classList && prev.classList.contains('chat-message')) break;
                    prev = prev.previousElementSibling;
                }
                if (scrollAnchor) {
                    // 日期分隔符顶部对齐视图顶部 → 时间戳 + 目标消息都完整露出
                    scrollAnchor.scrollIntoView({ block: 'start', behavior: 'auto' });
                } else {
                    // 关键词跳转中段消息 → 目标居中
                    target.scrollIntoView({ block: 'center', behavior: 'auto' });
                }
            } else {
                console.warn('[ChatSearch] 目标消息未找到', ts);
            }

            // 附加滚动响应式按钮显示：用户向上滚到顶 → 弹出"加载更多"按钮
            this._attachScrollToTopListener(chatMessages);

            // 同联系人：scroll 后才触发 close 动画 → 动画结束时 chat-window 已就位
            // 绕过 close/closeChatSettings，自己管理 cleanup 便于 restoreFromPreview 取消
            if (sameContact) {
                this._savePreviewState();

                const searchPage = document.getElementById('chat-search');
                const settingsPage = document.getElementById('chat-settings');
                const chatWindow = document.getElementById('chat-window');

                if (searchPage) {
                    searchPage.classList.remove('active', 'slide-in');
                    searchPage.classList.add('slide-from-right');
                }
                if (settingsPage) {
                    settingsPage.classList.remove('active', 'slide-in');
                    settingsPage.classList.add('slide-from-right');
                }
                if (chatWindow) chatWindow.style.display = 'flex';

                if (NavigationManager.current() === 'chat-search') NavigationManager.pop();
                if (NavigationManager.current() === 'chat-settings') NavigationManager.pop();
                NavigationManager.push('chat-search-preview');

                if (this._closeTimer) clearTimeout(this._closeTimer);
                this._closeTimer = setTimeout(() => {
                    if (searchPage) {
                        searchPage.classList.remove('slide-from-right');
                        searchPage.style.display = 'none';
                    }
                    if (settingsPage) {
                        settingsPage.classList.remove('slide-from-right');
                        settingsPage.style.display = 'none';
                    }
                    this._closeTimer = null;
                }, 300);

                if (typeof vibrate === 'function') vibrate();
            }

            // 动画完成后触发高亮闪烁
            if (target) {
                setTimeout(() => {
                    target.classList.add('chat-search-hit');
                    setTimeout(() => target.classList.remove('chat-search-hit'), 1700);
                }, sameContact ? 320 : 50);
            }
        }
    };

    window.ChatSearchManager = ChatSearchManager;
})();
