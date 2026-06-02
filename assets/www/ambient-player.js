// ambient-player.js — 线下背景音（白噪音）播放器
// 设计要点：
//   1) 双 Audio 元素 cross-fade，避免单元素切换时的爆音
//   2) 触发：AmbientManager.matchAndPlay(text) 由 wechat.js 的 narrator 分支调用
//   3) 不命中时保持旧音继续（白噪音惯性）；切联系人/退出线下/关闭开关时 stopAll
//   4) 多匹配选择：matchCount 多者优先 → 平局排除当前播放的 → 余下随机
//   5) _switching 锁防止 narrator 快速连发时状态错乱
//   6) _settingsLoadPromise 避免首次加载漏掉第一条 narrator
//   7) Audio API Key 复用 dreamlandSettings.freesoundApiKey，无需重复配置

window.AmbientManager = {
    _audioA: null,
    _audioB: null,
    _currentSlot: 'A',          // 'A' | 'B'
    _currentSoundId: null,      // 当前播放的 ambientSound.id（去重 + 平局排除）
    _enabled: false,
    _masterVolume: 0.7,
    _fadeMs: 500,
    _initialized: false,
    _audioUnlocked: false,
    _settingsLoadPromise: null,
    _switching: false,

    init() {
        if (this._initialized) return;
        this._audioA = new Audio();
        this._audioB = new Audio();
        this._audioA.volume = 0;
        this._audioB.volume = 0;
        this._audioA.addEventListener('error', () => this._handleAudioError('A'));
        this._audioB.addEventListener('error', () => this._handleAudioError('B'));
        this._initialized = true;
        this._settingsLoadPromise = this.reloadSettings();

        // 用户首次交互时解锁 autoplay（沿用 chat-bgm.js 模式）
        const warmOnce = () => {
            this._warmUp();
            document.removeEventListener('click', warmOnce, true);
            document.removeEventListener('touchstart', warmOnce, true);
            document.removeEventListener('keydown', warmOnce, true);
        };
        document.addEventListener('click', warmOnce, true);
        document.addEventListener('touchstart', warmOnce, true);
        document.addEventListener('keydown', warmOnce, true);
    },

    _warmUp() {
        if (this._audioUnlocked) return;
        const silence = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';
        [this._audioA, this._audioB].forEach(a => {
            try {
                a.src = silence;
                const p = a.play();
                if (p && p.then) {
                    p.then(() => {
                        a.pause();
                        a.removeAttribute('src');
                        a.load();
                    }).catch(() => {});
                }
            } catch {}
        });
        this._audioUnlocked = true;
    },

    async reloadSettings() {
        try {
            const [en, mv, fm] = await Promise.all([
                AppDB.appSettings.get('ambient_enabled'),
                AppDB.appSettings.get('ambient_master_volume'),
                AppDB.appSettings.get('ambient_fade_ms')
            ]);
            this._enabled = !!(en?.value);
            this._masterVolume = typeof mv?.value === 'number' ? mv.value : 0.7;
            this._fadeMs = typeof fm?.value === 'number' ? fm.value : 500;
        } catch (e) {
            console.warn('[Ambient] reloadSettings failed:', e);
        }
    },

    // 文本 → 命中标签 → 切换音效（核心入口，由 addMessage 的 narrator 分支调用）
    async matchAndPlay(text) {
        if (!text) return;
        if (!this._initialized) this.init();
        // 首次：等设置加载完，避免漏掉第一条 narrator
        if (this._settingsLoadPromise) {
            try { await this._settingsLoadPromise; } catch {}
        }
        if (!this._enabled) return;
        if (typeof ChatManager === 'undefined') return;
        if (ChatManager.currentMeetingMode !== 'offline') return;
        // exitingOffline 期间（包括 getAiReply 告别回复）不触发新音效
        // 不要删除此守卫
        if (ChatManager.exitingOffline) return;

        let all;
        try {
            all = await AppDB.ambientSounds.toArray();
        } catch (e) {
            console.warn('[Ambient] DB read failed:', e);
            return;
        }
        if (!all.length) return;

        const lowered = String(text).toLowerCase();
        const candidates = [];
        for (const s of all) {
            const tags = Array.isArray(s.tags) ? s.tags : [];
            let matchCount = 0;
            for (const t of tags) {
                if (t && lowered.includes(String(t).toLowerCase())) matchCount++;
            }
            if (matchCount > 0) candidates.push({ sound: s, matchCount });
        }
        if (candidates.length === 0) return; // 不命中：保持旧音继续

        // 排序：matchCount 大的赢
        candidates.sort((a, b) => b.matchCount - a.matchCount);
        const topCount = candidates[0].matchCount;
        const tied = candidates.filter(c => c.matchCount === topCount);

        // 平局打破：排除当前 + 余下随机
        const pool = tied.filter(c => c.sound.id !== this._currentSoundId);
        if (pool.length === 0) return; // 当前在播的就是最佳，不切换
        const winner = pool[Math.floor(Math.random() * pool.length)].sound;

        await this._crossfadeTo(winner);
    },

    async _crossfadeTo(sound) {
        if (!sound || !sound.url) return;
        if (this._switching) return; // 上一次切换尚未稳定，跳过
        this._switching = true;
        try {
            const oldSlot = this._currentSlot;
            const newSlot = oldSlot === 'A' ? 'B' : 'A';
            const oldAudio = this[`_audio${oldSlot}`];
            const newAudio = this[`_audio${newSlot}`];

            try {
                newAudio.src = sound.url;
                newAudio.loop = !!sound.loop;
                newAudio.volume = 0;
                await newAudio.play();
            } catch (e) {
                console.warn('[Ambient] play failed:', e);
                try { newAudio.removeAttribute('src'); newAudio.load(); } catch {}
                return; // 失败：保持旧音继续
            }

            const baseVol = typeof sound.defaultVolume === 'number' ? sound.defaultVolume : 0.5;
            const targetVol = Math.max(0, Math.min(1, baseVol * this._masterVolume));

            this._fade(newAudio, 0, targetVol, this._fadeMs);
            if (oldAudio.src && !oldAudio.paused) {
                const fromVol = oldAudio.volume;
                this._fade(oldAudio, fromVol, 0, this._fadeMs, () => {
                    try {
                        oldAudio.pause();
                        oldAudio.removeAttribute('src');
                        oldAudio.load();
                    } catch {}
                });
            }

            this._currentSlot = newSlot;
            this._currentSoundId = sound.id;
        } finally {
            // fade 完成后再释放锁；narrator 间隔通常 >> fadeMs
            setTimeout(() => { this._switching = false; }, this._fadeMs + 100);
        }
    },

    _fade(audio, from, to, ms, onDone) {
        const start = performance.now();
        const tick = (now) => {
            const t = Math.min(1, (now - start) / Math.max(1, ms));
            try {
                audio.volume = Math.max(0, Math.min(1, from + (to - from) * t));
            } catch {}
            if (t < 1) requestAnimationFrame(tick);
            else if (onDone) onDone();
        };
        requestAnimationFrame(tick);
    },

    _handleAudioError(slot) {
        const audio = this[`_audio${slot}`];
        console.warn(`[Ambient] audio ${slot} error:`, audio?.error);
        if (slot === this._currentSlot) this._currentSoundId = null;
    },

    stopAll() {
        if (!this._initialized) {
            this._currentSoundId = null;
            return;
        }
        [this._audioA, this._audioB].forEach(a => {
            if (!a || !a.src || a.paused) return;
            const fromVol = a.volume;
            this._fade(a, fromVol, 0, this._fadeMs, () => {
                try {
                    a.pause();
                    a.removeAttribute('src');
                    a.load();
                } catch {}
            });
        });
        this._currentSoundId = null;
    },

    // 切换联系人时立即静音并重置（避免上一个聊天的氛围混入）
    onSwitchContact() {
        this.stopAll();
    },

    setMasterVolume(v) {
        const newV = Math.max(0, Math.min(1, Number(v) || 0));
        this._masterVolume = newV;
        const cur = this[`_audio${this._currentSlot}`];
        if (cur && cur.src && this._currentSoundId != null) {
            AppDB.ambientSounds.get(this._currentSoundId).then(s => {
                if (s && cur.src) {
                    const base = typeof s.defaultVolume === 'number' ? s.defaultVolume : 0.5;
                    cur.volume = Math.max(0, Math.min(1, base * newV));
                }
            }).catch(() => {});
        }
    },

    setEnabled(en) {
        this._enabled = !!en;
        if (!en) this.stopAll();
    }
};

// readyState-aware 初始化（沿用 chat-bgm.js 模式）
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => AmbientManager.init());
} else {
    AmbientManager.init();
}
