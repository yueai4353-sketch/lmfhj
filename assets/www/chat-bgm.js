/**
 * 聊天 BGM 管理器
 * AI 角色根据聊天情境自主搜索并播放背景音乐
 *
 * 依赖：
 * - HTML5 Audio API
 * - LRCLIB（免费歌词 API，无需 Key）
 * - Cloudflare Worker /music/search 路由
 */
const ChatBGMManager = {
    audio: null,
    currentSongInfo: null,
    lrcData: null,
    lyricsTimer: null,
    fadeTimer: null,
    leaveTimer: null,
    isPlaying: false,
    _contactEnabled: false,
    _metadataHandler: null,
    _audioUnlocked: false,

    // 已迁移至 MusicCore（搜索/歌词函数已抽离），保留字段以备外部读取
    workerUrl: 'https://rain520continuous927.win',
    miguProxyUrl: 'https://1418536257-234tlkeixr.ap-guangzhou.tencentscf.com',  // 腾讯云函数（国内IP，咪咕+网易云代理）

    init() {
        this.audio = new Audio();
        this.audio.addEventListener('ended', () => this.cleanup());
        this.audio.addEventListener('error', () => { if (this.isPlaying) this.cleanup(); });

        // 在用户首次交互时预热音频元素，解锁自动播放
        const warmOnce = () => {
            this.warmUp();
            document.removeEventListener('click', warmOnce, true);
            document.removeEventListener('touchstart', warmOnce, true);
            document.removeEventListener('keydown', warmOnce, true);
        };
        document.addEventListener('click', warmOnce, true);
        document.addEventListener('touchstart', warmOnce, true);
        document.addEventListener('keydown', warmOnce, true);
    },

    // 预热音频元素：播放静音片段让浏览器标记为"用户已激活"，后续 play() 不再被拦截
    warmUp() {
        if (this._audioUnlocked) return;
        const silence = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';
        this.audio.src = silence;
        this.audio.volume = 0;
        const p = this.audio.play();
        if (p && p.then) {
            p.then(() => {
                this._audioUnlocked = true;
                this.audio.pause();
                this.audio.volume = 0.8;
            }).catch(() => {});
        }
    },

    // ==================== AI 提示词注入 ====================
    getSystemPrompt() {
        if (!this._contactEnabled) return '';

        return `\n\n[情绪BGM]
在对话中，你可以通过播放一首歌来渲染当下的情绪氛围。就像生活中的背景音乐——当情绪到了那个点，一首歌自然而然地响起来。每首歌都有自己的灵魂和情绪，选对了歌，胜过千言万语。

什么时候放，完全取决于你此刻的真实感受。当你真切地感受到某种情绪，而恰好有一首歌能替你说出心里的话，或是能把此刻的氛围烘托到极致，那就放。对方想听歌、点歌的时候，也放。没有感觉的时候，绝对不放。

当你决定放歌时，在回复末尾单独添加以下标签（不要放在JSON内，和正文内容分开）：

[BGM]
song: 歌曲名
artist: 歌手名
version: (可选) 版本偏好
feeling: 此刻你的心声
color: #这首歌的情绪色彩
start: chorus
[/BGM]

- song: 精确的歌曲名称（必须是真实存在、能在音乐平台搜到的歌曲，禁止编造、改编或模糊描述）
- artist: 真实唱过该歌曲的歌手全名（禁止写错歌手，确保歌名和歌手严格对应）
- version: 可选。同一首歌有很多版本——原唱、纯音乐、钢琴版、翻唱、live现场、acoustic不插电、粤语版、日语版、合唱版、remix……每种版本有不同的声音质感和情绪温度。不写这个字段就是原唱。如果你觉得此刻某个特定版本更能传达你想表达的感受，写上来。这也是你表达情绪的一部分，不必拘束。
- feeling: 此刻你有感而发的真实心绪——一句最心水的歌词、自己的话、一句诗、一个词、一种情绪，什么都可以
- color: 此刻这首歌的颜色，用于文字显示
- start: "intro"(前奏) / "chorus"(副歌) / 或一句歌词关键词（会定位到那个位置播放）

注意：song 和 artist 必须严格对应真实歌曲。如果不确定准确的歌名或歌手，宁可不输出 [BGM] 标签。用户点歌时，如果你不确定用户说的具体是哪首歌，先和用户确认歌名和歌手再输出。
不需要时绝对不要加[BGM]标签。`;
    },

    // ==================== BGM 标签解析 ====================
    parseBGMTag(text) {
        const get = (key) => {
            const m = text.match(new RegExp(key + '\\s*[:：]\\s*(.+)', 'i'));
            return m ? m[1].trim() : '';
        };
        const song = get('song');
        const artist = get('artist');
        if (!song || !artist) return null;
        return {
            song, artist,
            feeling: get('feeling'),
            color: get('color') || '#8B5CF6',
            start: get('start') || 'chorus',
            version: get('version') || ''
        };
    },

    // ==================== 响应处理（核心入口）====================
    async handleBGMResponse(bgmData, contactId) {
        if (!this._contactEnabled || !bgmData?.song || !bgmData?.artist) return;

        // 互斥：共伴音乐播放中时跳过情绪 BGM（用户主动播放优先于 char 自动放歌）
        if (window.MusicPlayer?.isPlaying) {
            console.log('[BGM] 共伴音乐播放中，跳过情绪 BGM');
            return;
        }

        if (this.isPlaying) this.stopImmediate();

        const songInfo = {
            title: bgmData.song,
            artist: bgmData.artist,
            feeling: bgmData.feeling || '',
            color: bgmData.color || '#8B5CF6',
            start: bgmData.start || 'chorus',
            version: bgmData.version || '',
            audioUrl: null
        };

        this.lrcData = null;
        // 歌词异步获取，不阻塞播放
        MusicCore.fetchLyrics(songInfo.title, songInfo.artist).then(data => {
            this.lrcData = data;
            // 如果歌词晚到但正在播放，立即启动歌词显示
            if (this.isPlaying && data) this.startLyricsDisplay();
        });

        // 获取所有可用音源（按优先级排列）
        const allResults = await MusicCore.searchMusicAll(songInfo.title, songInfo.artist, songInfo.version);

        if (allResults.length === 0) {
            console.warn('[BGM] 所有音源均未找到:', songInfo.title);
            return;
        }

        // 尝试播放，失败则自动切换到下一个音源
        let played = false;
        for (let i = 0; i < allResults.length; i++) {
            const result = allResults[i];
            songInfo.audioUrl = result.url;
            this.currentSongInfo = songInfo;
            const seekTime = this.getSeekTime(songInfo.start);

            const success = await this.tryPlayAudio(result.url, seekTime);
            if (success) {
                console.log(`[BGM] 播放成功 (源${i + 1}/${allResults.length}):`, result.source || '', result.title || '');
                played = true;
                break;
            } else {
                console.warn(`[BGM] 源${i + 1}播放失败，尝试下一个...`, result.source || '');
            }
        }

        if (played) {
            this.renderBGMCardInChat(songInfo, contactId);
        } else {
            console.error('[BGM] 所有音源播放失败');
            this.cleanup();
        }
    },

    // ==================== 音频播放（带验证） ====================
    // 尝试播放音频，返回 Promise<boolean> 表示是否成功开始播放
    tryPlayAudio(url, seekTime) {
        return new Promise((resolve) => {
            if (this._metadataHandler) {
                this.audio.removeEventListener('loadedmetadata', this._metadataHandler);
                this._metadataHandler = null;
            }
            if (this._playErrorHandler) {
                this.audio.removeEventListener('error', this._playErrorHandler);
                this._playErrorHandler = null;
            }

            this._revokeIfBlobUrl();
            this.audio.pause();
            this.audio.src = url;
            this.audio.volume = 0.8;
            this.isPlaying = true;

            // 超时 8 秒未开始播放则认为失败
            const timeout = setTimeout(() => {
                cleanup();
                resolve(false);
            }, 8000);

            const cleanup = () => {
                clearTimeout(timeout);
                this.audio.removeEventListener('error', onError);
                this.audio.removeEventListener('canplay', onCanPlay);
            };

            const onError = () => {
                const err = this.audio.error;
                console.error('[BGM] 音频加载失败:', err?.code, err?.message);
                cleanup();
                resolve(false);
            };

            const onCanPlay = () => {
                cleanup();
                // 音频可以播放了
                if (seekTime > 0 && this.audio.duration && seekTime < this.audio.duration) {
                    this.audio.currentTime = seekTime;
                }
                this.audio.play().then(() => {
                    this.startLyricsDisplay();
                    resolve(true);
                }).catch(e => {
                    console.error('[BGM] play() rejected:', e.message);
                    resolve(false);
                });
            };

            this.audio.addEventListener('error', onError, { once: true });
            this.audio.addEventListener('canplay', onCanPlay, { once: true });
            this.audio.load();
        });
    },

    replay(bgmData) {
        if (!bgmData?.audioUrl) return;
        if (this.isPlaying) this.stopImmediate();
        this.currentSongInfo = bgmData;
        this.lrcData = null;

        // 先尝试用已有URL播放，失败则重新搜索获取新URL（CDN链接有时效）
        const tryPlay = () => {
            this._revokeIfBlobUrl();
            this.audio.pause();
            this.audio.src = bgmData.audioUrl;
            this.audio.volume = 0.8;
            this.isPlaying = true;

            const onError = async () => {
                this.audio.removeEventListener('error', onError);
                // URL过期，重新搜索并用 tryPlayAudio 自动降级
                if (bgmData.title && bgmData.artist) {
                    const allResults = await MusicCore.searchMusicAll(bgmData.title, bgmData.artist);
                    let played = false;
                    for (const result of allResults) {
                        if (await this.tryPlayAudio(result.url, 0)) {
                            bgmData.audioUrl = result.url;
                            played = true;
                            break;
                        }
                    }
                    if (!played) this.cleanup();
                } else {
                    this.cleanup();
                }
            };
            this.audio.addEventListener('error', onError, { once: true });
            this.audio.play().catch(() => {});
            this.startLyricsDisplay();
        };
        tryPlay();

        if (bgmData.title && bgmData.artist) {
            MusicCore.fetchLyrics(bgmData.title, bgmData.artist).then(data => { this.lrcData = data; });
        }
    },

    getSeekTime(hint) {
        if (!hint || !this.lrcData || this.lrcData.length === 0) return 0;
        if (hint === 'intro') return 0;
        if (hint === 'chorus') {
            return this.lrcData[Math.floor(this.lrcData.length / 3)]?.time || 0;
        }
        const matchLine = this.lrcData.find(l => l.text.includes(hint));
        if (matchLine) return matchLine.time;
        return this.lrcData[Math.floor(this.lrcData.length / 3)]?.time || 0;
    },

    // ==================== 状态栏歌词显示 ====================
    startLyricsDisplay() {
        const el = document.getElementById('bgm-lyrics-display');
        if (!el) return;
        el.classList.add('active');
        // 歌词颜色跟随情绪色
        if (this.currentSongInfo?.color) {
            el.style.color = this.currentSongInfo.color;
        }
        if (this.currentSongInfo) el.textContent = '\u266a ' + this.currentSongInfo.title;
        if (this.lyricsTimer) clearInterval(this.lyricsTimer);
        let lastIdx = -1;
        this.lyricsTimer = setInterval(() => {
            if (!this.isPlaying || !this.lrcData || this.lrcData.length === 0) return;
            try {
                const t = this.audio.currentTime;
                let idx = -1;
                for (let i = this.lrcData.length - 1; i >= 0; i--) {
                    if (t >= this.lrcData[i].time) { idx = i; break; }
                }
                if (idx >= 0 && idx !== lastIdx) {
                    lastIdx = idx;
                    el.textContent = this.lrcData[idx].text;
                    el.style.opacity = '0';
                    requestAnimationFrame(() => { el.style.opacity = '1'; });
                }
            } catch(e) {}
        }, 500);
    },

    stopLyricsDisplay() {
        if (this.lyricsTimer) { clearInterval(this.lyricsTimer); this.lyricsTimer = null; }
        const el = document.getElementById('bgm-lyrics-display');
        if (el) { el.classList.remove('active'); el.textContent = ''; el.style.color = ''; }
    },

    // ==================== BGM 卡片渲染 ====================
    async renderBGMCardInChat(songInfo, contactId) {
        if (typeof ChatManager === 'undefined') return;
        await ChatManager.addMessage('ai', JSON.stringify({
            title: songInfo.title,
            artist: songInfo.artist,
            feeling: songInfo.feeling,
            color: songInfo.color,
            audioUrl: songInfo.audioUrl,
            start: songInfo.start
        }), 'bgm', null, null, null, contactId);
    },

    // ==================== 停止 / 淡出 ====================
    stopImmediate() {
        if (this.fadeTimer) { clearTimeout(this.fadeTimer); this.fadeTimer = null; }
        if (this.leaveTimer) { clearTimeout(this.leaveTimer); this.leaveTimer = null; }
        try { this.audio.pause(); } catch(e) {}
        this.cleanup();
    },

    fadeOutAndStop(duration) {
        duration = duration || 3000;
        if (!this.isPlaying) { this.cleanup(); return; }
        let vol = this.audio.volume;
        const steps = 15;
        const stepTime = duration / steps;
        const volStep = vol / steps;
        let step = 0;
        if (this.fadeTimer) clearTimeout(this.fadeTimer);
        const doFade = () => {
            step++;
            this.audio.volume = Math.max(0, vol - volStep * step);
            if (step < steps) {
                this.fadeTimer = setTimeout(doFade, stepTime);
            } else {
                try { this.audio.pause(); } catch(e) {}
                this.cleanup();
            }
        };
        this.fadeTimer = setTimeout(doFade, stepTime);
    },

    // 释放可能存在的 blob: URL（本地接口产生的临时 URL），防内存泄漏
    _revokeIfBlobUrl() {
        try {
            const src = this.audio?.src;
            if (src && src.startsWith('blob:')) {
                URL.revokeObjectURL(src);
            }
        } catch(e) {}
    },

    cleanup() {
        this.isPlaying = false;
        this.currentSongInfo = null;
        this.lrcData = null;
        this.stopLyricsDisplay();
        if (this.fadeTimer) { clearTimeout(this.fadeTimer); this.fadeTimer = null; }
        if (this.leaveTimer) { clearTimeout(this.leaveTimer); this.leaveTimer = null; }
        if (this._metadataHandler) {
            try { this.audio.removeEventListener('loadedmetadata', this._metadataHandler); } catch(e) {}
            this._metadataHandler = null;
        }
        try { this.audio.pause(); } catch(e) {}
        this._revokeIfBlobUrl();
        try { if (this.audio) this.audio.src = ''; } catch(e) {}
    },

    // ==================== 生命周期管理 ====================
    onLeaveChatPage() {
        if (!this.isPlaying) return;
        if (this.leaveTimer) clearTimeout(this.leaveTimer);
        this.leaveTimer = setTimeout(() => this.fadeOutAndStop(3000), 30000);
    },

    async onEnterChatPage(contactId) {
        if (this.leaveTimer) { clearTimeout(this.leaveTimer); this.leaveTimer = null; }
        this._contactEnabled = false;
        if (contactId && typeof AppDB !== 'undefined') {
            try {
                const record = await AppDB.appSettings.get(`bgm_enabled_${contactId}`);
                this._contactEnabled = record ? record.value : false;
            } catch(e) {}
        }
    },

    onSwitchContact() {
        if (this.isPlaying) this.stopImmediate();
    }
};

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => ChatBGMManager.init());
} else {
    ChatBGMManager.init();
}
