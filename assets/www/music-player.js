/**
 * music-player.js
 * 共伴音乐播放器（仿网易云布局 + 黑白灰）
 *
 * 与 NovelReader/VideoPlayer/ComicReader 同级，但独立文件管理。
 * 入口：SharedScreenManager.openLocalMediaPicker('music') → MusicPlayer.enter()
 *
 * 数据：AppDB.musics / musicPlaylists / musicSettings (database.js v20)
 * 复用：MusicCore.searchLocal / searchMusicAll / searchMusic / fetchLyrics / parseLRC
 * 互斥：与 ChatBGMManager 共用 #bgm-lyrics-display 浮层；
 *       MusicPlayer.isPlaying 时 ChatBGM 跳过（chat-bgm.js handleBGMResponse 头部检查）
 *
 * 4a 仅含骨架 + 数据层 + 入口接驳；UI 渲染（renderHome 等）在 4b-4g 后逐批填充。
 */

const MusicPlayer = {
    // ===== 核心状态 =====
    audio: null,
    currentSong: null,
    currentPlaylist: null,
    queue: [],
    queueIndex: 0,
    isPlaying: false,

    // ===== 设置 =====
    settings: {
        loopMode: 'list',           // 'list' / 'single' / 'random'
        volume: 0.8
    },
    lastPlayed: null,               // { playlistId, songId, position }
    _pendingResumePosition: undefined,   // 4g：续播首次激活标记
    _floatBtnVisible: false,             // 4i：悬浮键可见标记
    _floatBtnState: { x: -1, y: -1 },    // 4i：悬浮键位置（-1 = 用默认）
    _floatBtnBound: false,               // 4i：拖动事件已绑定标记

    // ===== 页面栈（用完整 ID）=====
    pageStack: [],

    // ===== 歌词 =====
    lrcData: null,
    lyricsTimer: null,
    _lastLyricIdx: -1,

    // ===== 临时数据（4c-4g 用）=====
    _tempLocalFile: null,
    _tempLocalCover: null,
    _tempUrlCover: null,
    _searchResults: [],
    _selectedSearchSong: null,
    _addingFlag: false,
    _reselectingSong: null,
    _addToPlaylistTarget: null,
    _currentBlobUrl: null,

    // ===== 节流 =====
    _lastSettingsSave: 0,

    // ===== DOM 缓存 =====
    elements: {},

    // ===== 滑动状态（4f 用）=====
    _swipeState: null,

    // ===== 防重入 =====
    _initialized: false,

    // ====================================================================
    //                          初始化
    // ====================================================================
    async init() {
        if (this._initialized) return;
        try {
            await this.waitForDB();
            if (!this.audio) {
                this.audio = new Audio();
                this.bindAudioEvents();
            }
            this.cacheElements();
            this.bindEvents();
            await this.ensureLikePlaylist();
            await this.loadSettings();
            await this.restoreLastPlayed();   // 4g：续播状态恢复（不自动播放）
            this._initialized = true;
            console.log('🎵 MusicPlayer 初始化完成');
        } catch (e) {
            console.error('🎵 MusicPlayer init 失败:', e);
        }
    },

    async waitForDB() {
        if (window.AppDBReady) await window.AppDBReady;
    },

    cacheElements() {
        // 批量缓存所有需要 JS 操作的 DOM 元素
        const ids = [
            // ===== 4 个 page 容器 =====
            'music-home', 'music-search-results', 'music-playlist-detail', 'music-player-page',
            // ===== 主页 =====
            'music-home-back', 'music-home-search-btn',
            'music-search-trigger',
            'music-create-playlist-btn', 'music-playlist-list',
            'music-recent-list',
            // ===== 最近播放页 =====
            'music-recent-page', 'music-recent-back', 'music-recent-more',
            // ===== 搜索结果页 =====
            'music-search-back', 'music-search-input', 'music-search-go',
            'music-search-empty', 'music-search-loading', 'music-search-list',
            // ===== 歌单详情 =====
            'music-detail-back', 'music-detail-more',
            'music-detail-info', 'music-detail-songlist',
            'music-play-all-btn', 'music-add-songs-btn',
            // ===== 大播放器 =====
            'music-player-back', 'music-player-more',
            'music-player-song-name', 'music-player-song-artist',
            'music-player-swiper', 'music-player-track',
            'music-vinyl', 'music-vinyl-cover',
            'music-lyrics-scroll',
            'music-player-current', 'music-player-duration', 'music-player-progress',
            'music-loop-btn', 'music-prev-btn', 'music-play-btn', 'music-next-btn', 'music-like-btn',
            // ===== 迷你播放器 =====
            'music-mini-player', 'music-mini-cover', 'music-mini-info',
            'music-mini-title', 'music-mini-artist', 'music-mini-play', 'music-mini-queue',
            // ===== 队列抽屉 =====
            'music-queue-drawer', 'music-queue-list',
            'music-queue-count', 'music-queue-close',
            // ===== 添加歌曲弹窗 =====
            'music-add-modal', 'music-add-close', 'music-add-cancel', 'music-add-confirm',
            'music-online-panel', 'music-url-panel', 'music-local-panel',
            'music-online-input', 'music-online-go', 'music-online-results',
            'music-url-input', 'music-url-title', 'music-url-artist',
            'music-url-cover', 'music-url-cover-input',
            'music-file-upload', 'music-file-input', 'music-local-info',
            'music-local-title', 'music-local-artist',
            'music-local-cover', 'music-local-cover-input', 'music-file-info',
            // ===== 新建歌单弹窗 =====
            'music-create-playlist-modal', 'music-create-close', 'music-create-cancel',
            'music-create-confirm', 'music-create-name',
            // ===== 选歌单弹窗 =====
            'music-add-to-playlist-modal', 'music-add-to-pl-close', 'music-add-to-pl-list',
            // ===== 大文件重选弹窗 =====
            'music-reselect-modal', 'music-reselect-close', 'music-reselect-info',
            'music-reselect-btn', 'music-reselect-input',
            // ===== 上下文菜单 =====
            'music-context-menu',
            // ===== 4i：音乐悬浮键 =====
            'music-float-btn', 'music-float-cover-img'
        ];
        ids.forEach(id => { this.elements[id] = document.getElementById(id); });
    },

    bindEvents() {
        // ===== 通用：返回按钮 =====
        this.elements['music-home-back']?.addEventListener('click', () => this.popPage());
        this.elements['music-search-back']?.addEventListener('click', () => this.popPage());
        this.elements['music-detail-back']?.addEventListener('click', () => this.popPage());
        this.elements['music-player-back']?.addEventListener('click', () => this.popPage());

        // ===== 主页：搜索 trigger =====
        const goSearch = () => this.pushPage('music-search-results');
        this.elements['music-home-search-btn']?.addEventListener('click', goSearch);
        this.elements['music-search-trigger']?.addEventListener('click', goSearch);

        // ===== 弹窗：点击自身（背景区）关闭 =====
        ['music-add-modal', 'music-create-playlist-modal',
         'music-add-to-playlist-modal', 'music-reselect-modal'
        ].forEach(id => {
            const m = this.elements[id];
            if (!m) return;
            m.addEventListener('click', (e) => {
                if (e.target === m) m.style.display = 'none';
            });
        });

        // 弹窗内的关闭/取消按钮
        const closeMap = {
            'music-add-close': 'music-add-modal',
            'music-add-cancel': 'music-add-modal',
            'music-create-close': 'music-create-playlist-modal',
            'music-create-cancel': 'music-create-playlist-modal',
            'music-add-to-pl-close': 'music-add-to-playlist-modal',
            'music-reselect-close': 'music-reselect-modal'
        };
        Object.entries(closeMap).forEach(([btnId, modalId]) => {
            this.elements[btnId]?.addEventListener('click', () => {
                const m = this.elements[modalId];
                if (m) m.style.display = 'none';
            });
        });

        // ===== 队列抽屉：点击自身（背景区）关闭 =====
        const drawer = this.elements['music-queue-drawer'];
        if (drawer) {
            drawer.addEventListener('click', (e) => {
                if (e.target === drawer) drawer.style.display = 'none';
            });
        }
        this.elements['music-queue-close']?.addEventListener('click', () => {
            const d = this.elements['music-queue-drawer'];
            if (d) d.style.display = 'none';
        });

        // ===== 上下文菜单：点击外部关闭（修订 31：刚显示时忽略 200ms） =====
        document.addEventListener('click', (e) => {
            const ctx = this.elements['music-context-menu'];
            if (!ctx || ctx.style.display === 'none') return;
            if (this._ctxJustShown) return;
            if (!ctx.contains(e.target)) ctx.style.display = 'none';
        });

        // ===== 4c：新建歌单按钮 =====
        this.elements['music-create-playlist-btn']?.addEventListener('click', () => {
            this._showCreatePlaylistModal();
        });
        this.elements['music-create-confirm']?.addEventListener('click', () => {
            this._handleCreatePlaylist();
        });
        this.elements['music-create-name']?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') this._handleCreatePlaylist();
        });

        // ===== 4c：歌单详情 - "添加歌曲"按钮 =====
        this.elements['music-add-songs-btn']?.addEventListener('click', () => {
            this._showAddModal(this._currentDetailPlaylistId);
        });

        // ===== 4c：添加歌曲弹窗 tab 切换（仿 video-source-tab） =====
        document.querySelectorAll('.music-source-tab').forEach(tab => {
            tab.addEventListener('click', () => {
                document.querySelectorAll('.music-source-tab').forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                const source = tab.dataset.source;
                ['online', 'url', 'local'].forEach(s => {
                    const panel = document.getElementById(`music-${s}-panel`);
                    if (panel) panel.style.display = (s === source) ? '' : 'none';
                });
            });
        });

        // ===== 4d：在线搜索（add-modal 内）=====
        this.elements['music-online-go']?.addEventListener('click', () => this._handleOnlineSearch());
        this.elements['music-online-input']?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') this._handleOnlineSearch();
        });

        // ===== 4d：URL tab 输入监听 → 更新确定按钮 =====
        ['music-url-input', 'music-url-title', 'music-url-artist'].forEach(id => {
            this.elements[id]?.addEventListener('input', () => this._updateAddConfirmState());
        });

        // ===== 4d：本地文件选择 =====
        this.elements['music-file-upload']?.addEventListener('click', () => {
            this.elements['music-file-input']?.click();
        });
        this.elements['music-file-input']?.addEventListener('change', (e) => {
            const f = e.target.files?.[0];
            if (f) this._handleLocalFileSelect(f);
        });
        ['music-local-title', 'music-local-artist'].forEach(id => {
            this.elements[id]?.addEventListener('input', () => this._updateAddConfirmState());
        });

        // ===== 4d：封面上传（URL/Local 都支持）=====
        this.elements['music-url-cover']?.addEventListener('click', () => {
            this.elements['music-url-cover-input']?.click();
        });
        this.elements['music-url-cover-input']?.addEventListener('change', (e) => {
            const f = e.target.files?.[0];
            if (f) this._handleUrlCoverSelect(f);
        });
        this.elements['music-local-cover']?.addEventListener('click', () => {
            this.elements['music-local-cover-input']?.click();
        });
        this.elements['music-local-cover-input']?.addEventListener('change', (e) => {
            const f = e.target.files?.[0];
            if (f) this._handleLocalCoverSelect(f);
        });

        // ===== 4d：tab 切换时也更新确定按钮（追加，不替换 4c 的 tab UI 切换）=====
        document.querySelectorAll('.music-source-tab').forEach(tab => {
            tab.addEventListener('click', () => this._updateAddConfirmState());
        });

        // ===== 4d：add-modal 确定按钮 =====
        this.elements['music-add-confirm']?.addEventListener('click', () => this._handleAddConfirm());

        // ===== 4d：搜索结果页搜索 =====
        this.elements['music-search-go']?.addEventListener('click', () => this._handleSearchPageSearch());
        this.elements['music-search-input']?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') this._handleSearchPageSearch();
        });

        // ===== 4e：迷你播放器交互 =====
        this.elements['music-mini-info']?.addEventListener('click', () => {
            if (this.currentSong) this.pushPage('music-player-page');
        });
        this.elements['music-mini-play']?.addEventListener('click', (e) => {
            e.stopPropagation();
            this.togglePlay();
        });

        // ===== 4e：大播放器控制按钮 =====
        this.elements['music-play-btn']?.addEventListener('click', () => this.togglePlay());
        this.elements['music-prev-btn']?.addEventListener('click', () => this.playPrev());
        this.elements['music-next-btn']?.addEventListener('click', () => this.playNext());

        // ===== 4e：循环按钮（list → single → random → list） =====
        this.elements['music-loop-btn']?.addEventListener('click', () => {
            const modes = ['list', 'single', 'random'];
            const idx = modes.indexOf(this.settings.loopMode);
            const next = modes[(idx + 1) % modes.length];
            this.setLoopMode(next);
            this._renderLoopBtn();
        });

        // ===== 4e：喜欢按钮 =====
        this.elements['music-like-btn']?.addEventListener('click', async () => {
            if (!this.currentSong) return;
            const liked = await this.isLiked(this.currentSong.id);
            if (liked) {
                await this.unlikeSong(this.currentSong.id);
                this._notify('已从"我喜欢"移除');
            } else {
                await this.likeSong(this.currentSong.id);
                this._notify('已加入"我喜欢"');
            }
            await this._renderLikeBtn();
        });

        // ===== 4e：进度条拖拽 =====
        const progress = this.elements['music-player-progress'];
        if (progress) {
            progress.addEventListener('mousedown', () => { progress._dragging = true; });
            progress.addEventListener('touchstart', () => { progress._dragging = true; }, { passive: true });
            progress.addEventListener('input', (e) => {
                if (!this.audio.duration || !isFinite(this.audio.duration)) return;
                const percent = parseFloat(e.target.value);
                const time = (percent / 100) * this.audio.duration;
                const cur = this.elements['music-player-current'];
                if (cur) cur.textContent = this.formatTime(time);
            });
            progress.addEventListener('change', (e) => {
                const percent = parseFloat(e.target.value);
                if (this.audio.duration && isFinite(this.audio.duration)) {
                    this.audio.currentTime = (percent / 100) * this.audio.duration;
                }
                progress._dragging = false;
            });
        }

        // ===== 4f：左右滑切换（vinyl ↔ lyrics） =====
        this._bindPlayerSwipe();

        // ===== 4f：视图指示器点击切换 =====
        document.querySelectorAll('.music-player-indicator .dot').forEach(dot => {
            dot.addEventListener('click', () => {
                this._switchPlayerView(dot.dataset.view);
            });
        });

        // ===== 4g：最近播放页返回 / 更多 =====
        this.elements['music-recent-back']?.addEventListener('click', () => this.popPage());
        this.elements['music-recent-more']?.addEventListener('click', () => this._showRecentMoreMenu());

        // ===== 4g：迷你播放器队列按钮 =====
        this.elements['music-mini-queue']?.addEventListener('click', (e) => {
            e.stopPropagation();
            this._showQueueDrawer();
        });

        // ===== 4g：大播放器更多按钮 =====
        this.elements['music-player-more']?.addEventListener('click', () => this._showPlayerMoreMenu());

        // ===== 4g：歌单详情更多按钮（补绑 dead UI） =====
        this.elements['music-detail-more']?.addEventListener('click', () => {
            if (!this._currentDetailPlaylistId) return;
            const btn = this.elements['music-detail-more'];
            const r = btn.getBoundingClientRect();
            this._showPlaylistContextMenu(this._currentDetailPlaylistId, r.right, r.bottom + 4);
        });
    },

    bindAudioEvents() {
        this.audio.addEventListener('play', () => this._onAudioPlay());
        this.audio.addEventListener('pause', () => this._onAudioPause());
        this.audio.addEventListener('ended', () => this.playNext());
        this.audio.addEventListener('timeupdate', () => this._onTimeUpdate());
        this.audio.addEventListener('loadedmetadata', () => this._onLoadedMetadata());
        this.audio.addEventListener('error', () => this._onAudioError());
    },

    // ====================================================================
    //                         入口 / 退出
    // ====================================================================
    async enter() {
        try {
            this.pageStack = ['music-home'];
            await this._renderCurrentPage();
        } catch (e) {
            console.error('🎵 进入音乐模块失败:', e);
        }
    },

    exitToSharedHome() {
        // 隐藏所有音乐 UI（音频继续播放，保持后台播放语义）
        ['music-home', 'music-search-results', 'music-playlist-detail',
         'music-recent-page',
         'music-player-page', 'music-mini-player', 'music-queue-drawer'
        ].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
        const localHome = document.getElementById('shared-local-home');
        if (localHome) localHome.style.display = 'flex';
    },

    // ====================================================================
    //                         页面栈
    // ====================================================================
    pushPage(pageId) {
        this.pageStack.push(pageId);
        this._renderCurrentPage().catch(e => console.error('🎵 pushPage 失败:', e));
    },

    popPage() {
        if (this.pageStack.length <= 1) {
            this.exitToSharedHome();
            return;
        }
        this.pageStack.pop();
        this._renderCurrentPage().catch(e => console.error('🎵 popPage 失败:', e));
    },

    async _renderCurrentPage() {
        const current = this.pageStack[this.pageStack.length - 1];

        if (current === 'music-player-page') {
            // 大播放器叠加显示（不隐藏底层）
            const el = document.getElementById('music-player-page');
            if (el) el.style.display = 'flex';
        } else {
            // 普通切换：隐藏大播放器，切换底层
            const playerEl = document.getElementById('music-player-page');
            if (playerEl) playerEl.style.display = 'none';
            ['music-home', 'music-search-results', 'music-playlist-detail', 'music-recent-page'].forEach(p => {
                const el = document.getElementById(p);
                if (el) el.style.display = p === current ? 'flex' : 'none';
            });
        }

        this._updateMiniPlayerVisibility();
        await this._renderActivePage(current);
    },

    async _renderActivePage(pageId) {
        // 4b-4f 后各 render 函数会被定义；此处 if (this.xxx) 守卫骨架阶段不报错
        if (pageId === 'music-home' && this.renderHome) await this.renderHome();
        else if (pageId === 'music-search-results' && this.renderSearchResults) await this.renderSearchResults();
        else if (pageId === 'music-playlist-detail' && this.renderPlaylistDetail) await this.renderPlaylistDetail();
        else if (pageId === 'music-recent-page' && this.renderRecentPage) await this.renderRecentPage();
        else if (pageId === 'music-player-page' && this.renderPlayerPage) await this.renderPlayerPage();
    },

    _updateMiniPlayerVisibility() {
        const mini = document.getElementById('music-mini-player');
        if (!mini) return;
        const current = this.pageStack[this.pageStack.length - 1];
        const hasSong = !!this.currentSong;
        // player-page 全屏时 + 没歌时都隐藏迷你
        mini.style.display = (hasSong && current !== 'music-player-page') ? 'flex' : 'none';
    },

    // ====================================================================
    //                       数据：歌单
    // ====================================================================
    async ensureLikePlaylist() {
        const existing = await AppDB.musicPlaylists.get(1);
        if (!existing) {
            await AppDB.musicPlaylists.add({
                id: 1,
                name: '我喜欢的音乐',
                isLikePlaylist: 1,
                songIds: [],
                createTime: Date.now()
            });
        }
    },

    // ====================================================================
    //                       设置（loopMode / volume / lastPlayed）
    // ====================================================================
    async loadSettings() {
        try {
            const s = await AppDB.musicSettings.get('settings');
            if (s?.value) this.settings = { ...this.settings, ...s.value };
            const lp = await AppDB.musicSettings.get('lastPlayed');
            if (lp?.value) this.lastPlayed = lp.value;
        } catch (e) {
            console.warn('🎵 加载音乐设置失败:', e);
        }
    },

    async saveSettings() {
        try {
            await AppDB.musicSettings.put({
                key: 'settings',
                value: { loopMode: this.settings.loopMode, volume: this.settings.volume }
            });
        } catch (e) {}
    },

    async saveLastPlayed() {
        // 同步捕获快照（避免 audio.src 切换或 currentSong 替换造成的 race）
        const song = this.currentSong;
        if (!song) return;
        const snapshot = {
            playlistId: this.currentPlaylist?.id || null,
            songId: song.id,
            position: this.audio?.currentTime || 0
        };
        try {
            await AppDB.musicSettings.put({ key: 'lastPlayed', value: snapshot });
        } catch (e) {}
    },

    // ====================================================================
    //                  audio 事件回调（4d 后填充 UI 同步）
    // ====================================================================
    _onAudioPlay() {
        this.isPlaying = true;
        this._updatePlayBtnIcon();
        const vinyl = this.elements['music-vinyl'];
        if (vinyl) {
            vinyl.classList.add('playing');
            vinyl.classList.remove('paused');
        }
        const mini = this.elements['music-mini-player'];
        if (mini) mini.classList.add('playing');
        if (this._floatBtnVisible) this._renderFloatBtnCover();
    },

    _onAudioPause() {
        this.isPlaying = false;
        this.saveLastPlayed();   // fire-and-forget，内部已捕获快照防 race
        this._updatePlayBtnIcon();
        const vinyl = this.elements['music-vinyl'];
        if (vinyl) vinyl.classList.add('paused');   // 保留 .playing 让动画停在当前角度
        const mini = this.elements['music-mini-player'];
        if (mini) mini.classList.remove('playing');
        if (this._floatBtnVisible) this._renderFloatBtnCover();
    },

    _onTimeUpdate() {
        // 节流写续播
        const now = Date.now();
        if (now - this._lastSettingsSave >= 2000) {
            this._lastSettingsSave = now;
            this.saveLastPlayed();
        }
        // 4e：进度条更新
        this._renderProgress();
        // 4g 后填充 AI 注入
    },

    _onLoadedMetadata() {
        // 4e：加载完元数据后再次更新进度（duration 现在准确）
        this._renderProgress();
    },

    _onAudioError() {
        if (!this.currentSong) return;   // src='' 触发的 error 不通知
        console.error('🎵 audio error:', this.audio?.error);
        this.isPlaying = false;
        this._updatePlayBtnIcon();
    },

    // ====================================================================
    //                  播放控制（4d 后填充）
    // ====================================================================
    async play(songId, opts = {}) {
        if (!songId) return;
        this._pendingResumePosition = undefined;   // 4g：清除续播标记（用户开新歌）

        // 互斥：抢占 ChatBGM
        if (window.ChatBGMManager?.isPlaying) {
            ChatBGMManager.stopImmediate();
        }

        const song = await AppDB.musics.get(songId);
        if (!song) {
            this._notify('歌曲不存在');
            return;
        }

        // 切歌前保存上一首进度
        if (this.currentSong && this.currentSong.id !== song.id) {
            await this.saveLastPlayed();
        }

        this.currentSong = song;

        // 取可播 URL
        let audioUrl;
        try {
            audioUrl = await this._getPlayableUrl(song);
        } catch (e) {
            console.error('🎵 取播放 URL 失败:', e);
            this._notify('无法播放');
            return;
        }

        if (audioUrl === '__RESELECT__') {
            // 4g 实现 showReselectModal
            if (this.showReselectModal) {
                this.showReselectModal(song);
            } else {
                this._notify('大文件需重选（4g 实现）');
            }
            return;
        }
        if (!audioUrl) {
            this._notify('无法找到可播放的音源');
            return;
        }

        // 切 src 前 revoke 旧 blob URL
        this._revokeCurrentBlobUrl();
        if (audioUrl.startsWith('blob:')) {
            this._currentBlobUrl = audioUrl;
        }

        // 4g：续播位置（loadedmetadata 后跳到指定时间）
        if (opts.startPosition && opts.startPosition > 0) {
            const startAt = opts.startPosition;
            const handler = () => {
                try { this.audio.currentTime = startAt; } catch (e) {}
                this.audio.removeEventListener('loadedmetadata', handler);
            };
            this.audio.addEventListener('loadedmetadata', handler);
        }

        this.audio.src = audioUrl;
        this.audio.volume = this.settings.volume;

        try {
            await this.audio.play();
        } catch (e) {
            console.error('🎵 播放失败:', e);
            this._notify('播放失败');
            return;
        }

        // 更新最后播放时间
        try {
            await AppDB.musics.update(songId, { lastPlayTime: Date.now() });
        } catch (e) {}

        this._renderUIForCurrentSong();
    },

    pause() { this.audio.pause(); },
    resume() { this.audio.play().catch(() => {}); },

    togglePlay() {
        if (!this.currentSong) return;
        // 4g：续播首次激活（restoreLastPlayed 后第一次点 ▶）
        if (this._pendingResumePosition !== undefined) {
            const pos = this._pendingResumePosition;
            this._pendingResumePosition = undefined;
            this.play(this.currentSong.id, { startPosition: pos });
            return;
        }
        if (!this.audio.src) return;
        if (this.audio.paused) this.resume();
        else this.pause();
    },

    async playNext() {
        if (!this.queue.length) return;

        if (this.settings.loopMode === 'single') {
            this.audio.currentTime = 0;
            try { await this.audio.play(); } catch (e) {}
            return;
        }

        let nextIdx;
        if (this.settings.loopMode === 'random' && this.queue.length > 1) {
            do {
                nextIdx = Math.floor(Math.random() * this.queue.length);
            } while (nextIdx === this.queueIndex);
        } else {
            nextIdx = (this.queueIndex + 1) % this.queue.length;
        }

        this.queueIndex = nextIdx;
        await this.play(this.queue[nextIdx]);
    },

    async playPrev() {
        if (!this.queue.length) return;

        if (this.settings.loopMode === 'single') {
            this.audio.currentTime = 0;
            try { await this.audio.play(); } catch (e) {}
            return;
        }

        let prevIdx;
        if (this.settings.loopMode === 'random' && this.queue.length > 1) {
            do {
                prevIdx = Math.floor(Math.random() * this.queue.length);
            } while (prevIdx === this.queueIndex);
        } else {
            prevIdx = (this.queueIndex - 1 + this.queue.length) % this.queue.length;
        }

        this.queueIndex = prevIdx;
        await this.play(this.queue[prevIdx]);
    },
    seekTo(seconds) {
        if (this.audio.duration && isFinite(this.audio.duration)) {
            this.audio.currentTime = Math.max(0, Math.min(seconds, this.audio.duration));
        }
    },
    setLoopMode(mode) {
        this.settings.loopMode = mode;
        this.saveSettings();
    },
    setQueue(songIds, startIndex, playlist = null) {
        this.queue = songIds.slice();
        this.queueIndex = startIndex;
        this.currentPlaylist = playlist;
    },

    // ====================================================================
    //                       工具
    // ====================================================================
    formatTime(s) {
        if (!s || s < 0 || !isFinite(s)) return '0:00';
        const m = Math.floor(s / 60);
        const ss = Math.floor(s % 60);
        return `${m}:${ss.toString().padStart(2, '0')}`;
    },

    formatSize(b) {
        if (b < 1024 * 1024) return (b / 1024).toFixed(0) + 'KB';
        return (b / 1024 / 1024).toFixed(1) + 'MB';
    },

    _notify(msg) {
        alert(msg);
    },

    async extractAudioMeta(file) {
        return new Promise((resolve) => {
            const a = new Audio();
            a.preload = 'metadata';
            const url = URL.createObjectURL(file);
            a.src = url;
            const cleanup = () => { try { URL.revokeObjectURL(url); } catch (e) {} };
            a.onloadedmetadata = () => { cleanup(); resolve({ duration: a.duration || 0 }); };
            a.onerror = () => { cleanup(); resolve({ duration: 0 }); };
        });
    },

    async readFileAsDataURL(file) {
        return new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => resolve(r.result);
            r.onerror = reject;
            r.readAsDataURL(file);
        });
    },

    _revokeCurrentBlobUrl() {
        if (this._currentBlobUrl) {
            try { URL.revokeObjectURL(this._currentBlobUrl); } catch (e) {}
            this._currentBlobUrl = null;
        }
    },

    // ====================================================================
    //                       4c：主页渲染
    // ====================================================================
    async renderHome() {
        await this.renderPlaylistList();
    },

    async renderPlaylistList() {
        const list = this.elements['music-playlist-list'];
        if (!list) return;

        const playlists = await AppDB.musicPlaylists.toArray();
        // 排序：我喜欢（id=1）始终在前，其他按 createTime 倒序
        playlists.sort((a, b) => {
            if (a.isLikePlaylist) return -1;
            if (b.isLikePlaylist) return 1;
            return (b.createTime || 0) - (a.createTime || 0);
        });

        // 4g：最近播放虚拟卡（顶置在我喜欢之前）
        let html = `
            <div class="music-playlist-card" data-special="recent">
                <div class="music-playlist-cover recent-cover">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="12" cy="12" r="9"></circle>
                        <polyline points="12 7 12 12 15 14"></polyline>
                    </svg>
                </div>
                <div class="music-playlist-info">
                    <div class="music-playlist-name">最近播放</div>
                    <div class="music-playlist-meta">查看播放历史</div>
                </div>
            </div>
        `;
        for (const pl of playlists) {
            // 取首歌封面
            let cover = pl.cover || '';
            if (!cover && pl.songIds?.length > 0) {
                const firstSong = await AppDB.musics.get(pl.songIds[0]);
                cover = firstSong?.cover || '';
            }
            const songCount = pl.songIds?.length || 0;

            if (pl.isLikePlaylist) {
                html += `
                    <div class="music-playlist-card" data-playlist-id="${pl.id}">
                        <div class="music-playlist-cover like-cover">
                            <svg viewBox="0 0 24 24" fill="currentColor">
                                <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
                            </svg>
                        </div>
                        <div class="music-playlist-info">
                            <div class="music-playlist-name">${this._escapeHtml(pl.name)}</div>
                            <div class="music-playlist-meta">${songCount} 首</div>
                        </div>
                    </div>
                `;
            } else {
                const coverHtml = cover
                    ? `<img src="${this._escapeAttr(cover)}" alt="" />`
                    : `<svg viewBox="0 0 24 24" fill="none" stroke="#999" stroke-width="1.5" style="width:24px;height:24px;"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>`;
                html += `
                    <div class="music-playlist-card" data-playlist-id="${pl.id}">
                        <div class="music-playlist-cover">${coverHtml}</div>
                        <div class="music-playlist-info">
                            <div class="music-playlist-name">${this._escapeHtml(pl.name)}</div>
                            <div class="music-playlist-meta">歌单 · ${songCount} 首</div>
                        </div>
                    </div>
                `;
            }
        }
        list.innerHTML = html;

        // 修订 27：用 _bindPlaylistListInteraction 统一管理 click + 长按 + longPressed 标记
        this._bindPlaylistListInteraction(list);
    },

    _bindPlaylistListInteraction(list) {
        let longPressed = false;
        let pressTimer = null;

        list.onclick = (e) => {
            // 修订 27：长按刚触发后会有 click，需要拦截一次
            if (longPressed) {
                longPressed = false;
                return;
            }
            const card = e.target.closest('.music-playlist-card');
            if (!card) return;
            // 4g：最近播放虚拟卡 → push 子页面
            if (card.dataset.special === 'recent') {
                this.pushPage('music-recent-page');
                return;
            }
            const playlistId = parseInt(card.dataset.playlistId);
            if (playlistId) {
                this._currentDetailPlaylistId = playlistId;
                this.pushPage('music-playlist-detail');
            }
        };

        list.oncontextmenu = (e) => {
            const card = e.target.closest('.music-playlist-card');
            if (!card || card.dataset.special) return;   // 4g：special 卡跳过
            e.preventDefault();
            const playlistId = parseInt(card.dataset.playlistId);
            this._showPlaylistContextMenu(playlistId, e.clientX, e.clientY);
        };

        list.ontouchstart = (e) => {
            const card = e.target.closest('.music-playlist-card');
            if (!card || card.dataset.special) return;   // 4g：special 卡跳过
            const t = e.touches[0];
            if (!t) return;     // 修订 30：守卫
            const playlistId = parseInt(card.dataset.playlistId);
            const x = t.clientX, y = t.clientY;
            longPressed = false;
            pressTimer = setTimeout(() => {
                longPressed = true;
                this._showPlaylistContextMenu(playlistId, x, y);
            }, 500);
        };
        list.ontouchend = () => { if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; } };
        list.ontouchmove = () => { if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; } };
        list.ontouchcancel = () => { if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; } };
    },

    // ====================================================================
    //                       4c：创建歌单
    // ====================================================================
    _showCreatePlaylistModal() {
        const m = this.elements['music-create-playlist-modal'];
        const input = this.elements['music-create-name'];
        if (!m || !input) return;
        input.value = '';
        m.style.display = 'flex';
        setTimeout(() => input.focus(), 100);
    },

    _hideCreatePlaylistModal() {
        const m = this.elements['music-create-playlist-modal'];
        if (m) m.style.display = 'none';
    },

    async _handleCreatePlaylist() {
        const input = this.elements['music-create-name'];
        if (!input) return;
        const name = (input.value || '').trim();
        if (!name) {
            this._notify('请输入歌单名');
            return;
        }
        if (name.length > 30) {
            this._notify('歌单名最多 30 字');
            return;
        }
        try {
            await this.createPlaylist(name);
            this._hideCreatePlaylistModal();
            // 刷新主页
            if (this.pageStack[this.pageStack.length - 1] === 'music-home') {
                await this.renderPlaylistList();
            }
        } catch (e) {
            console.error('🎵 创建歌单失败:', e);
            this._notify('创建失败');
        }
    },

    async createPlaylist(name) {
        const id = Date.now();
        await AppDB.musicPlaylists.add({
            id,
            name,
            songIds: [],
            createTime: Date.now()
        });
        return id;
    },

    // ====================================================================
    //                       4c：歌单上下文菜单 + 删除/重命名
    // ====================================================================
    async _showPlaylistContextMenu(playlistId, x, y) {
        // 修订 29：加 try-catch 兜底异步异常
        try {
            const pl = await AppDB.musicPlaylists.get(playlistId);
            if (!pl) return;
            let items;
            if (pl.isLikePlaylist) {
                items = [{ label: '默认歌单不可修改', disabled: true, action: () => {} }];
            } else {
                items = [
                    { label: '✏️ 重命名', action: () => this._handleRenamePlaylist(playlistId) },
                    { label: '🗑️ 删除', danger: true, action: () => this._handleDeletePlaylist(playlistId) }
                ];
            }
            this._showContextMenuAt(items, x, y);
        } catch (e) {
            console.error('🎵 显示上下文菜单失败:', e);
        }
    },

    async _handleDeletePlaylist(playlistId) {
        if (!confirm('确认删除这个歌单？歌曲不会被删除。')) return;
        try {
            await this.deletePlaylist(playlistId);
            await this.renderPlaylistList();
        } catch (e) {
            console.error('🎵 删除失败:', e);
            this._notify('删除失败');
        }
    },

    async deletePlaylist(playlistId) {
        const pl = await AppDB.musicPlaylists.get(playlistId);
        if (!pl) return;
        if (pl.isLikePlaylist) {
            this._notify('"我喜欢的音乐"是默认歌单，不能删除');
            return;
        }
        await AppDB.musicPlaylists.delete(playlistId);
        // 注：不删歌曲（共享池保留，可能被其他歌单引用）
    },

    async _handleRenamePlaylist(playlistId) {
        const pl = await AppDB.musicPlaylists.get(playlistId);
        if (!pl) return;
        const newName = prompt('新歌单名：', pl.name);
        if (newName === null) return;
        const trimmed = newName.trim().slice(0, 30);
        if (!trimmed || trimmed === pl.name) return;
        await this.renamePlaylist(playlistId, trimmed);
        await this.renderPlaylistList();
    },

    async renamePlaylist(playlistId, name) {
        const pl = await AppDB.musicPlaylists.get(playlistId);
        if (!pl) return;
        if (pl.isLikePlaylist) {
            this._notify('"我喜欢的音乐"是默认歌单，不能修改');
            return;
        }
        pl.name = name;
        await AppDB.musicPlaylists.put(pl);
    },

    // ====================================================================
    //                       4c：歌单详情渲染
    // ====================================================================
    async renderPlaylistDetail() {
        const playlistId = this._currentDetailPlaylistId;
        if (!playlistId) {
            this.popPage();
            return;
        }
        const pl = await AppDB.musicPlaylists.get(playlistId);
        if (!pl) {
            this.popPage();
            return;
        }
        this.currentDetailPlaylist = pl;

        // 头部信息
        const info = this.elements['music-detail-info'];
        if (info) {
            let cover = pl.cover || '';
            if (!cover && pl.songIds?.length > 0) {
                const firstSong = await AppDB.musics.get(pl.songIds[0]);
                cover = firstSong?.cover || '';
            }
            const songCount = pl.songIds?.length || 0;
            const coverHtml = cover
                ? `<img src="${this._escapeAttr(cover)}" alt="" />`
                : (pl.isLikePlaylist
                    ? `<svg viewBox="0 0 24 24" fill="currentColor" style="width:40px;height:40px;color:#333;"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>`
                    : `<svg viewBox="0 0 24 24" fill="none" stroke="#999" stroke-width="1.5" style="width:40px;height:40px;"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>`);
            info.innerHTML = `
                <div class="music-detail-cover">${coverHtml}</div>
                <div class="music-detail-meta">
                    <div class="music-detail-name">${this._escapeHtml(pl.name)}</div>
                    <div class="music-detail-stats">${songCount} 首</div>
                </div>
            `;
        }

        // 歌曲列表
        const songlist = this.elements['music-detail-songlist'];
        if (songlist) {
            if (!pl.songIds?.length) {
                songlist.innerHTML = '<div class="music-empty-tip">歌单空空如也，点击右上角"添加"加入歌曲</div>';
                songlist.onclick = null;
            } else {
                // 修订 28：用 bulkGet 一次批量查询（避免串行 await 性能问题）
                const songs = await AppDB.musics.bulkGet(pl.songIds);
                let html = '';
                let idx = 0;
                for (let i = 0; i < songs.length; i++) {
                    const song = songs[i];
                    if (!song) continue;
                    idx++;
                    html += `
                        <div class="music-song-row" data-song-id="${song.id}" data-queue-idx="${idx - 1}">
                            <span class="music-song-index">${idx}</span>
                            <div class="music-song-info">
                                <div class="music-song-title">${this._escapeHtml(song.title)}</div>
                                <div class="music-song-artist">${this._escapeHtml(song.artist)}</div>
                            </div>
                            <span class="music-song-duration">${this.formatTime(song.duration || 0)}</span>
                        </div>
                    `;
                }
                songlist.innerHTML = html;

                // 点击歌曲 → 设置队列为整个歌单 + 播放该歌（4g：长按/右键弹 ctx 菜单）
                this._bindSongRowContextMenu(songlist, { sourcePage: 'playlist-detail' }, (e) => {
                    const row = e.target.closest('.music-song-row');
                    if (!row) return;
                    const songId = parseInt(row.dataset.songId);
                    const qIdx = parseInt(row.dataset.queueIdx);
                    if (songId) {
                        this.setQueue(pl.songIds.slice(), qIdx, pl);
                        this.play(songId);
                    }
                });
            }
        }

        // "播放全部"按钮（每次进入详情都重新赋值 onclick，闭包捕获最新 pl）
        const playAllBtn = this.elements['music-play-all-btn'];
        if (playAllBtn) {
            playAllBtn.onclick = () => {
                if (!pl.songIds?.length) {
                    this._notify('歌单没有歌曲');
                    return;
                }
                this.setQueue(pl.songIds.slice(), 0, pl);
                this.play(pl.songIds[0]);
            };
        }
    },

    // ====================================================================
    //                       4c：添加歌曲弹窗（4d 实现 tab 内功能）
    // ====================================================================
    _showAddModal(playlistId) {
        if (!playlistId) {
            this._notify('请先选择歌单');
            return;
        }
        this._addTargetPlaylistId = playlistId;
        this._resetAddModal();   // 4d：重置表单（清空残留）
        const m = this.elements['music-add-modal'];
        if (m) m.style.display = 'flex';
        // 重置 tab 到"在线搜索"
        document.querySelectorAll('.music-source-tab').forEach(t => {
            t.classList.toggle('active', t.dataset.source === 'online');
        });
        ['online', 'url', 'local'].forEach(s => {
            const panel = document.getElementById(`music-${s}-panel`);
            if (panel) panel.style.display = (s === 'online') ? '' : 'none';
        });
        this._updateAddConfirmState();   // 4d：初始按钮状态
    },

    _hideAddModal() {
        const m = this.elements['music-add-modal'];
        if (m) m.style.display = 'none';
    },

    // ====================================================================
    //                       4c：工具
    // ====================================================================
    _escapeHtml(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        }[c]));
    },

    _escapeAttr(s) {
        return this._escapeHtml(s);
    },

    // ====================================================================
    //                       4d：在线搜索（add-modal 内）
    // ====================================================================
    async _handleOnlineSearch() {
        const input = this.elements['music-online-input'];
        const results = this.elements['music-online-results'];
        if (!input || !results) return;

        const query = (input.value || '').trim();
        if (!query) return;

        results.innerHTML = '<div class="music-empty-tip">搜索中...</div>';
        try {
            const url = `${MusicCore.miguProxyUrl}/music/list-search?q=${encodeURIComponent(query)}&limit=20`;
            const resp = await fetch(url);
            if (!resp.ok) throw new Error('Search service error');
            const data = await resp.json();
            const list = data.results || [];

            if (!list.length) {
                results.innerHTML = '<div class="music-empty-tip">没有找到相关歌曲</div>';
                return;
            }

            this._searchResults = list;
            let html = '';
            list.forEach((s, idx) => {
                const coverHtml = s.cover ? `<img src="${this._escapeAttr(s.cover)}" alt="" />` : '';
                html += `
                    <div class="music-song-row" data-search-idx="${idx}">
                        <div class="music-song-cover">${coverHtml}</div>
                        <div class="music-song-info">
                            <div class="music-song-title">${this._escapeHtml(s.title)}</div>
                            <div class="music-song-artist">${this._escapeHtml(s.artist)}</div>
                        </div>
                        <button class="music-song-add" type="button" data-search-idx="${idx}">+</button>
                    </div>
                `;
            });
            results.innerHTML = html;

            results.onclick = (e) => {
                const btn = e.target.closest('.music-song-add');
                if (!btn) return;
                const idx = parseInt(btn.dataset.searchIdx);
                this._handleAddOnlineToTarget(idx);
            };
        } catch (e) {
            console.error('🎵 在线搜索失败:', e);
            results.innerHTML = '<div class="music-empty-tip">搜索失败，请重试</div>';
        }
    },

    async _handleAddOnlineToTarget(searchIdx) {
        const result = this._searchResults?.[searchIdx];
        if (!result || !this._addTargetPlaylistId) return;
        if (this._addingFlag) return;
        this._addingFlag = true;
        try {
            await this.addOnlineSong(result, this._addTargetPlaylistId);
            this._notify('已加入歌单');
            await this._refreshAfterAdd();
        } catch (e) {
            console.error('🎵 添加在线歌曲失败:', e);
            this._notify('添加失败');
        } finally {
            this._addingFlag = false;
        }
    },

    async addOnlineSong(searchResult, playlistId) {
        let songId;
        const existing = await this._findExistingSong(searchResult, 'online');
        if (existing) {
            songId = existing.id;
        } else {
            songId = Date.now();
            // ⚠️ 不要 ...searchResult 展开！searchResult.source = 'netease'（接口字段），
            //    musics.source 必须 = 'online'（数据类型字段）。两者命名相同含义不同。
            await AppDB.musics.add({
                id: songId,
                title: searchResult.title,
                artist: searchResult.artist,
                album: searchResult.album,
                cover: searchResult.cover,
                duration: searchResult.duration,
                source: 'online',           // 显式赋值
                neteaseId: searchResult.id,
                addTime: Date.now()
            });
        }
        await this._appendSongToPlaylist(playlistId, songId);
        return songId;
    },

    // ====================================================================
    //                       4d：URL 添加
    // ====================================================================
    async _handleAddUrl() {
        const url = this.elements['music-url-input']?.value?.trim();
        const title = this.elements['music-url-title']?.value?.trim();
        const artist = this.elements['music-url-artist']?.value?.trim();
        const cover = this._tempUrlCover || '';

        if (!url || !title || !artist) { this._notify('URL/歌名/歌手都必填'); return; }
        if (!this._addTargetPlaylistId) { this._notify('未选择歌单'); return; }
        if (this._addingFlag) return;

        this._addingFlag = true;
        try {
            await this.addUrlSong({ url, title, artist, cover }, this._addTargetPlaylistId);
            this._notify('已加入歌单');
            this._hideAddModal();
            await this._refreshAfterAdd();
        } catch (e) {
            console.error('🎵 添加 URL 失败:', e);
            this._notify('添加失败');
        } finally {
            this._addingFlag = false;
        }
    },

    async addUrlSong({ url, title, artist, cover }, playlistId) {
        let songId;
        const existing = await this._findExistingSong({ audioUrl: url }, 'url');
        if (existing) {
            songId = existing.id;
        } else {
            songId = Date.now();
            await AppDB.musics.add({
                id: songId,
                title, artist,
                cover: cover || '',
                audioUrl: url,
                source: 'url',
                addTime: Date.now()
            });
        }
        await this._appendSongToPlaylist(playlistId, songId);
        return songId;
    },

    // ====================================================================
    //                       4d：本地文件添加
    // ====================================================================
    async _handleLocalFileSelect(file) {
        if (!file) return;

        this._tempLocalFile = file;

        const titleInput = this.elements['music-local-title'];
        if (titleInput) titleInput.value = file.name.replace(/\.[^.]+$/, '');

        const fileInfo = this.elements['music-file-info'];
        if (fileInfo) {
            const isLarge = file.size > 150 * 1024 * 1024;
            fileInfo.textContent = `${file.name} (${this.formatSize(file.size)})${isLarge ? ' - 大文件，每次播放需重选' : ''}`;
        }

        const info = this.elements['music-local-info'];
        if (info) info.style.display = '';

        // 异步提取 duration
        try {
            const meta = await this.extractAudioMeta(file);
            this._tempLocalDuration = meta.duration || 0;
        } catch (e) {
            this._tempLocalDuration = 0;
        }

        this._updateAddConfirmState();
    },

    async _handleAddLocal() {
        const file = this._tempLocalFile;
        if (!file) { this._notify('请先选择文件'); return; }

        const title = this.elements['music-local-title']?.value?.trim();
        const artist = this.elements['music-local-artist']?.value?.trim();
        const cover = this._tempLocalCover || '';

        if (!title || !artist) { this._notify('歌名、歌手都必填'); return; }
        if (!this._addTargetPlaylistId) { this._notify('未选择歌单'); return; }
        if (this._addingFlag) return;

        this._addingFlag = true;
        try {
            await this.addLocalSong(file, { title, artist, cover, duration: this._tempLocalDuration }, this._addTargetPlaylistId);
            this._notify('已加入歌单');
            this._hideAddModal();
            await this._refreshAfterAdd();
        } catch (e) {
            console.error('🎵 添加本地失败:', e);
            this._notify('添加失败');
        } finally {
            this._addingFlag = false;
        }
    },

    async addLocalSong(file, info, playlistId) {
        // 查重：同 source（local-small/local-large）+ fileName + fileSize
        const existing = await AppDB.musics
            .where('source').anyOf(['local-small', 'local-large'])
            .filter(s => s.fileName === file.name && s.fileSize === file.size)
            .first();
        if (existing) {
            await this._appendSongToPlaylist(playlistId, existing.id);
            return existing.id;
        }

        const isLarge = file.size > 150 * 1024 * 1024;
        const songId = Date.now();
        const songData = {
            id: songId,
            title: info.title,
            artist: info.artist,
            cover: info.cover || '',
            source: isLarge ? 'local-large' : 'local-small',
            fileName: file.name,
            fileSize: file.size,
            addTime: Date.now()
        };
        if (info.duration) songData.duration = info.duration;
        if (!isLarge) songData.blob = file;

        await AppDB.musics.add(songData);
        await this._appendSongToPlaylist(playlistId, songId);

        if (isLarge) {
            this._notify('文件超过 150MB 未存储，每次播放需重选');
        }
        return songId;
    },

    // ====================================================================
    //                       4d：封面上传（URL/Local 共用）
    // ====================================================================
    async _handleUrlCoverSelect(file) {
        if (!file) return;
        try {
            const dataUrl = await this.readFileAsDataURL(file);
            this._tempUrlCover = dataUrl;
            const preview = this.elements['music-url-cover'];
            if (preview) preview.innerHTML = `<img src="${this._escapeAttr(dataUrl)}" alt="" />`;
        } catch (e) {}
    },

    async _handleLocalCoverSelect(file) {
        if (!file) return;
        try {
            const dataUrl = await this.readFileAsDataURL(file);
            this._tempLocalCover = dataUrl;
            const preview = this.elements['music-local-cover'];
            if (preview) preview.innerHTML = `<img src="${this._escapeAttr(dataUrl)}" alt="" />`;
        } catch (e) {}
    },

    // ====================================================================
    //                       4d：查重 + 公共 helper
    // ====================================================================
    async _findExistingSong(searchResult, source) {
        if (source === 'online') {
            return await AppDB.musics
                .where('source').equals('online')
                .filter(s => s.neteaseId === searchResult.id)
                .first() || null;
        }
        if (source === 'url') {
            const url = searchResult.audioUrl || searchResult.url;
            return await AppDB.musics
                .where('source').equals('url')
                .filter(s => s.audioUrl === url)
                .first() || null;
        }
        return null;
    },

    async _appendSongToPlaylist(playlistId, songId) {
        const pl = await AppDB.musicPlaylists.get(playlistId);
        if (!pl) return;
        if (!Array.isArray(pl.songIds)) pl.songIds = [];
        if (!pl.songIds.includes(songId)) {
            pl.songIds.push(songId);
            await AppDB.musicPlaylists.put(pl);
        }
    },

    async _refreshAfterAdd() {
        const current = this.pageStack[this.pageStack.length - 1];
        if (current === 'music-playlist-detail' &&
            this._currentDetailPlaylistId === this._addTargetPlaylistId) {
            await this.renderPlaylistDetail();
        } else if (current === 'music-home') {
            await this.renderPlaylistList();
        }
    },

    // ====================================================================
    //                       4d：表单状态 + 确定按钮分流
    // ====================================================================
    _updateAddConfirmState() {
        const confirm = this.elements['music-add-confirm'];
        if (!confirm) return;
        const activeTab = document.querySelector('.music-source-tab.active');
        const source = activeTab?.dataset.source || 'online';

        if (source === 'online') {
            confirm.textContent = '使用每行 + 添加';
            confirm.disabled = true;
        } else if (source === 'url') {
            const u = this.elements['music-url-input']?.value?.trim();
            const t = this.elements['music-url-title']?.value?.trim();
            const a = this.elements['music-url-artist']?.value?.trim();
            confirm.textContent = '确定';
            confirm.disabled = !(u && t && a);
        } else if (source === 'local') {
            const t = this.elements['music-local-title']?.value?.trim();
            const a = this.elements['music-local-artist']?.value?.trim();
            confirm.textContent = '确定';
            confirm.disabled = !(this._tempLocalFile && t && a);
        }
    },

    _resetAddModal() {
        const setVal = (id, v) => { const el = this.elements[id]; if (el) el.value = v; };
        const setHtml = (id, v) => { const el = this.elements[id]; if (el) el.innerHTML = v; };
        setVal('music-online-input', '');
        setHtml('music-online-results', '');
        setVal('music-url-input', '');
        setVal('music-url-title', '');
        setVal('music-url-artist', '');
        setHtml('music-url-cover', '<span class="cover-placeholder">点击上传</span>');
        setVal('music-local-title', '');
        setVal('music-local-artist', '');
        setHtml('music-local-cover', '<span class="cover-placeholder">点击上传</span>');
        if (this.elements['music-local-info']) this.elements['music-local-info'].style.display = 'none';
        if (this.elements['music-file-info']) this.elements['music-file-info'].textContent = '';
        if (this.elements['music-add-confirm']) {
            this.elements['music-add-confirm'].textContent = '使用每行 + 添加';
            this.elements['music-add-confirm'].disabled = true;
        }
        // 清理临时数据
        this._tempLocalFile = null;
        this._tempLocalCover = null;
        this._tempUrlCover = null;
        this._tempLocalDuration = 0;
        this._searchResults = [];
        // 清理 file input 的值（避免重选同名文件不触发 change）
        const fi = this.elements['music-file-input'];
        if (fi) fi.value = '';
        const ui = this.elements['music-url-cover-input'];
        if (ui) ui.value = '';
        const li = this.elements['music-local-cover-input'];
        if (li) li.value = '';
    },

    async _handleAddConfirm() {
        const activeTab = document.querySelector('.music-source-tab.active');
        const source = activeTab?.dataset.source || 'online';
        if (source === 'url') await this._handleAddUrl();
        else if (source === 'local') await this._handleAddLocal();
        // online tab：按钮已 disabled，不会到此
    },

    // ====================================================================
    //                       4d：搜索结果页 + 选歌单弹窗
    // ====================================================================
    async renderSearchResults() {
        // 进入搜索结果页：保留之前搜索状态（DOM display 切换天然保留）
        const list = this.elements['music-search-list'];
        const empty = this.elements['music-search-empty'];
        if (list && (!this._searchResults || !this._searchResults.length)) {
            list.style.display = 'none';
        }
        if (empty && (!this._searchResults || !this._searchResults.length)) {
            empty.style.display = '';
        }
    },

    async _handleSearchPageSearch() {
        const input = this.elements['music-search-input'];
        if (!input) return;
        const query = (input.value || '').trim();
        if (!query) return;

        const list = this.elements['music-search-list'];
        const empty = this.elements['music-search-empty'];
        const loading = this.elements['music-search-loading'];

        if (empty) empty.style.display = 'none';
        if (list) list.style.display = 'none';
        if (loading) loading.style.display = '';

        try {
            const url = `${MusicCore.miguProxyUrl}/music/list-search?q=${encodeURIComponent(query)}&limit=20`;
            const resp = await fetch(url);
            if (!resp.ok) throw new Error('Search service error');
            const data = await resp.json();
            const results = data.results || [];

            this._searchResults = results;
            if (loading) loading.style.display = 'none';

            if (!results.length) {
                if (empty) {
                    empty.style.display = '';
                    const t = empty.querySelector('.empty-text');
                    if (t) t.textContent = '没有找到相关歌曲';
                }
                return;
            }

            let html = '';
            results.forEach((s, idx) => {
                const coverHtml = s.cover ? `<img src="${this._escapeAttr(s.cover)}" alt="" />` : '';
                html += `
                    <div class="music-song-row" data-search-idx="${idx}">
                        <div class="music-song-cover">${coverHtml}</div>
                        <div class="music-song-info">
                            <div class="music-song-title">${this._escapeHtml(s.title)}</div>
                            <div class="music-song-artist">${this._escapeHtml(s.artist)}</div>
                        </div>
                        <button class="music-song-add" type="button" data-search-idx="${idx}">+</button>
                    </div>
                `;
            });
            if (list) {
                list.innerHTML = html;
                list.style.display = '';
                list.onclick = (e) => {
                    const btn = e.target.closest('.music-song-add');
                    if (btn) {
                        const idx = parseInt(btn.dataset.searchIdx);
                        this._showAddToPlaylistModal(idx);
                        return;
                    }
                    // 点行：4e 实现试听
                };
            }
        } catch (e) {
            console.error('🎵 搜索失败:', e);
            if (loading) loading.style.display = 'none';
            if (empty) {
                empty.style.display = '';
                const t = empty.querySelector('.empty-text');
                if (t) t.textContent = '搜索失败，请重试';
            }
        }
    },

    async _showAddToPlaylistModal(searchIdx) {
        // 修订 34：try-catch 兜底异步异常
        try {
            const m = this.elements['music-add-to-playlist-modal'];
            const list = this.elements['music-add-to-pl-list'];
            if (!m || !list) return;

            const playlists = await AppDB.musicPlaylists.toArray();
            playlists.sort((a, b) => {
                if (a.isLikePlaylist) return -1;
                if (b.isLikePlaylist) return 1;
                return (b.createTime || 0) - (a.createTime || 0);
            });

            list.innerHTML = playlists.map(pl => {
                const songCount = pl.songIds?.length || 0;
                return `
                    <div class="music-add-to-pl-item" data-playlist-id="${pl.id}">
                        <span class="music-add-to-pl-name">${this._escapeHtml(pl.name)}</span>
                        <span class="music-add-to-pl-count">${songCount} 首</span>
                    </div>
                `;
            }).join('');

            list.onclick = (e) => {
                const item = e.target.closest('.music-add-to-pl-item');
                if (!item) return;
                const playlistId = parseInt(item.dataset.playlistId);
                this._handleAddSearchResultToPlaylist(searchIdx, playlistId);
            };

            m.style.display = 'flex';
        } catch (e) {
            console.error('🎵 显示选歌单失败:', e);
        }
    },

    async _handleAddSearchResultToPlaylist(searchIdx, playlistId) {
        const result = this._searchResults?.[searchIdx];
        if (!result) return;
        if (this._addingFlag) return;
        this._addingFlag = true;
        try {
            const pl = await AppDB.musicPlaylists.get(playlistId);   // 修订 32：先取 pl
            await this.addOnlineSong(result, playlistId);
            this._notify(`已加入"${pl?.name || '歌单'}"`);             // 修订 32：通知带歌单名
            const m = this.elements['music-add-to-playlist-modal'];
            if (m) m.style.display = 'none';
        } catch (e) {
            console.error('🎵 加入失败:', e);
            this._notify('添加失败');
        } finally {
            this._addingFlag = false;
        }
    },

    // ====================================================================
    //                       4e：播放器渲染 + 辅助
    // ====================================================================
    async _getPlayableUrl(song) {
        if (song.source === 'online') {
            // 优先用 neteaseId 直接获取（保证歌名歌手 100% 匹配，避免跨平台错版）
            if (song.neteaseId) {
                return `${MusicCore.miguProxyUrl}/netease/play?id=${song.neteaseId}`;
            }
            // fallback：旧数据无 neteaseId 时降级到三级搜索
            const result = await MusicCore.searchMusic(song.title, song.artist);
            return result?.url || null;
        }
        if (song.source === 'url') return song.audioUrl || null;
        if (song.source === 'local-small') {
            if (!song.blob) return null;
            return URL.createObjectURL(song.blob);
        }
        if (song.source === 'local-large') {
            return '__RESELECT__';
        }
        return null;
    },

    _renderUIForCurrentSong() {
        this._renderMiniPlayer();
        this._renderPlayerHeader();
        this._renderVinylCover();
        this._renderProgress();
        this._renderLoopBtn();
        this._renderLikeBtn();
        this._updatePlayBtnIcon();
        this._updateMiniPlayerVisibility();
        // 4f：异步拉歌词（fire-and-forget，内部已 try/catch）+ 启动状态栏浮层
        this._loadLyricsForCurrent();
        this.startLyricsDisplay();
        if (this._floatBtnVisible) this._renderFloatBtnCover();
    },

    _renderMiniPlayer() {
        if (!this.currentSong) return;
        const cover = this.elements['music-mini-cover'];
        if (cover) {
            cover.src = this.currentSong.cover || '';
            cover.alt = this.currentSong.title || '';
        }
        const title = this.elements['music-mini-title'];
        if (title) title.textContent = this.currentSong.title || '—';
        const artist = this.elements['music-mini-artist'];
        if (artist) artist.textContent = this.currentSong.artist || '—';
    },

    _renderPlayerHeader() {
        const name = this.elements['music-player-song-name'];
        if (name) name.textContent = this.currentSong?.title || '—';
        const artist = this.elements['music-player-song-artist'];
        if (artist) artist.textContent = this.currentSong?.artist || '—';
    },

    _renderVinylCover() {
        const cover = this.elements['music-vinyl-cover'];
        if (cover) {
            cover.src = this.currentSong?.cover || '';
            cover.alt = this.currentSong?.title || '';
        }
    },

    _renderProgress() {
        const cur = this.elements['music-player-current'];
        const dur = this.elements['music-player-duration'];
        const prog = this.elements['music-player-progress'];

        const currentTime = this.audio?.currentTime || 0;
        const duration = (this.audio?.duration && isFinite(this.audio.duration))
            ? this.audio.duration
            : (this.currentSong?.duration || 0);

        if (cur) cur.textContent = this.formatTime(currentTime);
        if (dur) dur.textContent = this.formatTime(duration);

        if (prog && duration > 0 && !prog._dragging) {
            prog.value = (currentTime / duration) * 100;
        }
    },

    _renderLoopBtn() {
        const btn = this.elements['music-loop-btn'];
        if (!btn) return;
        btn.dataset.mode = this.settings.loopMode;
        const titles = { list: '列表循环', single: '单曲循环', random: '随机播放' };
        btn.title = titles[this.settings.loopMode] || '列表循环';
    },

    async _renderLikeBtn() {
        const btn = this.elements['music-like-btn'];
        if (!btn || !this.currentSong) return;
        const liked = await this.isLiked(this.currentSong.id);
        btn.classList.toggle('liked', liked);
    },

    _updatePlayBtnIcon() {
        [this.elements['music-play-btn'], this.elements['music-mini-play']].forEach(btn => {
            if (!btn) return;
            const icoPlay = btn.querySelector('.ico-play');
            const icoPause = btn.querySelector('.ico-pause');
            if (icoPlay) icoPlay.style.display = this.isPlaying ? 'none' : '';
            if (icoPause) icoPause.style.display = this.isPlaying ? '' : 'none';
        });
    },

    async isLiked(songId) {
        const like = await AppDB.musicPlaylists.get(1);
        return like?.songIds?.includes(songId) || false;
    },

    async likeSong(songId) {
        await this._appendSongToPlaylist(1, songId);
    },

    async unlikeSong(songId) {
        const pl = await AppDB.musicPlaylists.get(1);
        if (!pl?.songIds) return;
        pl.songIds = pl.songIds.filter(id => id !== songId);
        await AppDB.musicPlaylists.put(pl);
    },

    async renderPlayerPage() {
        if (!this.currentSong) {
            this.popPage();
            return;
        }
        this._renderPlayerHeader();
        this._renderVinylCover();
        this._renderProgress();
        this._renderLoopBtn();
        await this._renderLikeBtn();
        this._updatePlayBtnIcon();

        const vinyl = this.elements['music-vinyl'];
        if (vinyl) {
            vinyl.classList.toggle('playing', this.isPlaying);
            vinyl.classList.toggle('paused', !this.isPlaying);
        }
        // 4f：进入大播放器时强制将当前歌词行滚回中央（force=true 兼顾再进入与暂停态）
        this._highlightCurrentLyric(true);
    },

    // ====================================================================
    //                     4f：左右滑 + 歌词显示
    // ====================================================================

    /** 大播放器左右滑：vinyl ↔ lyrics（touch + mouse 双兼容；跟手拖拽 + 释放回弹） */
    _bindPlayerSwipe() {
        const wrap = this.elements['music-player-swiper'];
        const track = this.elements['music-player-track'];
        if (!wrap || !track) return;

        let startX = 0, startY = 0, currentX = 0;
        let isDragging = false, isHorizontal = false;
        const threshold = 50;

        const onStart = (x, y) => {
            startX = x; startY = y; currentX = x;
            isDragging = true; isHorizontal = false;
        };
        const onMove = (x, y) => {
            if (!isDragging) return;
            currentX = x;
            const dx = Math.abs(x - startX);
            const dy = Math.abs(y - startY);
            if (!isHorizontal && dx > 8 && dx > dy) {
                isHorizontal = true;
                track.classList.add('dragging');
            }
            if (isHorizontal) {
                // 跟手实时位移（与 .dragging { transition: none } 配合）
                const baseX = track.dataset.view === 'lyrics' ? -50 : 0;
                const wrapW = wrap.offsetWidth || 1;
                const pctOffset = ((x - startX) / wrapW) * 50;
                track.style.transform = `translateX(${baseX + pctOffset}%)`;
            }
        };
        const onEnd = () => {
            if (!isDragging) return;
            const wasHorizontal = isHorizontal;
            const dx = currentX - startX;
            isDragging = false;
            isHorizontal = false;
            // 顺序关键：先去 class 恢复 transition，再清 inline 让 CSS [data-view] 接管
            track.classList.remove('dragging');
            track.style.transform = '';
            if (!wasHorizontal) return;
            const cur = track.dataset.view || 'vinyl';
            if (dx < -threshold && cur === 'vinyl') this._switchPlayerView('lyrics');
            else if (dx > threshold && cur === 'lyrics') this._switchPlayerView('vinyl');
        };

        wrap.addEventListener('touchstart', (e) => {
            const t = e.touches[0]; onStart(t.clientX, t.clientY);
        }, { passive: true });
        wrap.addEventListener('touchmove', (e) => {
            const t = e.touches[0]; onMove(t.clientX, t.clientY);
        }, { passive: true });
        wrap.addEventListener('touchend', onEnd);
        wrap.addEventListener('touchcancel', onEnd);

        wrap.addEventListener('mousedown', (e) => onStart(e.clientX, e.clientY));
        wrap.addEventListener('mousemove', (e) => { if (isDragging) onMove(e.clientX, e.clientY); });
        wrap.addEventListener('mouseup', onEnd);
        wrap.addEventListener('mouseleave', onEnd);
    },

    /** 切换视图 + 同步指示器；切到 lyrics 时强制滚回当前行 */
    _switchPlayerView(view) {
        const track = this.elements['music-player-track'];
        if (track) track.dataset.view = view;
        document.querySelectorAll('.music-player-indicator .dot').forEach(dot => {
            dot.classList.toggle('active', dot.dataset.view === view);
        });
        if (view === 'lyrics') this._highlightCurrentLyric(true);
    },

    /** 拉歌词（race 守卫 + 整体 try/catch；切歌时立即清空给加载反馈） */
    async _loadLyricsForCurrent() {
        try {
            const song = this.currentSong;
            this.lrcData = null;
            this._renderLyricsScroll();
            if (!song) return;
            const lrc = await MusicCore.fetchLyrics(song.title, song.artist);
            if (this.currentSong?.id !== song.id) return;
            this.lrcData = lrc;
            this._renderLyricsScroll();
            this._highlightCurrentLyric();
        } catch (e) {
            console.warn('🎵 加载歌词失败:', e);
        }
    },

    /** 渲染歌词到 #music-lyrics-scroll；同时重置 _lastLyricIdx */
    _renderLyricsScroll() {
        const box = this.elements['music-lyrics-scroll'];
        if (!box) return;
        if (!this.lrcData || !this.lrcData.length) {
            box.innerHTML = '<div class="music-lyrics-empty">暂无歌词</div>';
            this._lastLyricIdx = -1;
            return;
        }
        box.innerHTML = this.lrcData.map((l, i) =>
            `<div class="music-lyric-line" data-idx="${i}">${this._escapeHtml(l.text)}</div>`
        ).join('');
        this._lastLyricIdx = -1;
    },

    /**
     * 高亮当前行 + 滚到中央
     * @param {boolean} force  true=即使 idx 未变也强制滚动一次（视图切换/再进入用）
     * @returns {number} 当前 idx，-1 表示未命中
     */
    _highlightCurrentLyric(force = false) {
        if (!this.lrcData?.length || !this.audio) return -1;
        const t = this.audio.currentTime || 0;
        let idx = -1;
        for (let i = this.lrcData.length - 1; i >= 0; i--) {
            if (t >= this.lrcData[i].time) { idx = i; break; }
        }
        if (idx < 0) return -1;
        const changed = idx !== this._lastLyricIdx;
        if (!changed && !force) return idx;

        this._lastLyricIdx = idx;
        const box = this.elements['music-lyrics-scroll'];
        if (!box) return idx;
        if (changed) {
            const lines = box.querySelectorAll('.music-lyric-line');
            lines.forEach((el, i) => el.classList.toggle('current', i === idx));
        }
        const cur = box.querySelector('.music-lyric-line.current');
        if (cur && typeof cur.scrollIntoView === 'function') {
            cur.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
        return idx;
    },

    /** 状态栏歌词浮层启动（与 ChatBGM 共享 #bgm-lyrics-display） */
    startLyricsDisplay() {
        const el = document.getElementById('bgm-lyrics-display');
        if (!el) return;
        el.classList.add('active');
        el.style.color = '';   // 清除可能残留的 BGM 情绪色
        if (this.currentSong) el.textContent = '♪ ' + this.currentSong.title;
        if (this.lyricsTimer) { clearInterval(this.lyricsTimer); this.lyricsTimer = null; }

        let lastBgmIdx = -1;
        this.lyricsTimer = setInterval(() => {
            if (!this.isPlaying || !this.lrcData?.length) return;
            const idx = this._highlightCurrentLyric();
            if (idx < 0 || idx === lastBgmIdx) return;
            lastBgmIdx = idx;
            try {
                el.textContent = this.lrcData[idx].text;
                el.style.opacity = '0';
                requestAnimationFrame(() => { el.style.opacity = '1'; });
            } catch (e) {}
        }, 500);
    },

    /** 停止浮层（4g 全停语义用；4f 流程不调用） */
    stopLyricsDisplay() {
        if (this.lyricsTimer) { clearInterval(this.lyricsTimer); this.lyricsTimer = null; }
        const el = document.getElementById('bgm-lyrics-display');
        if (el) { el.classList.remove('active'); el.textContent = ''; el.style.color = ''; }
    },

    /** 当前一行歌词（4g AI 注入用） */
    getCurrentLyric() {
        if (!this.lrcData?.length || !this.audio) return null;
        const t = this.audio.currentTime || 0;
        for (let i = this.lrcData.length - 1; i >= 0; i--) {
            if (t >= this.lrcData[i].time) return this.lrcData[i].text;
        }
        return null;
    },

    // ====================================================================
    //                     4g：上下文菜单 / 续播 / 重选 / 队列 / 删除 / AI
    // ====================================================================

    /** 公共底层：显示上下文菜单 + viewport→ 局部坐标转换 + 边界裁剪 + 点击分发 */
    _showContextMenuAt(items, x, y) {
        const ctx = this.elements['music-context-menu'];
        if (!ctx) return;
        ctx.innerHTML = items.map((item, i) => {
            const cls = ['music-context-item'];
            if (item.danger) cls.push('danger');
            if (item.disabled) cls.push('disabled');
            return `<div class="${cls.join(' ')}" data-idx="${i}">${item.label}</div>`;
        }).join('');
        this._ctxJustShown = true;
        setTimeout(() => { this._ctxJustShown = false; }, 200);
        ctx.style.display = 'block';
        // 修复：position: absolute 下，需要把 viewport 坐标 (clientX/Y) 转换为
        // 菜单 offsetParent (.shared-screen-body) 的局部坐标，否则在 .page 有 transform 时偏移严重
        const parent = ctx.offsetParent || document.body;
        const pRect = parent.getBoundingClientRect();
        const menuRect = ctx.getBoundingClientRect();
        let localX = x - pRect.left;
        let localY = y - pRect.top;
        if (localX + menuRect.width > pRect.width) localX = pRect.width - menuRect.width - 8;
        if (localY + menuRect.height > pRect.height) localY = pRect.height - menuRect.height - 8;
        ctx.style.left = Math.max(8, localX) + 'px';
        ctx.style.top = Math.max(8, localY) + 'px';
        ctx.onclick = (e) => {
            const item = e.target.closest('.music-context-item');
            if (!item || item.classList.contains('disabled')) return;
            const idx = parseInt(item.dataset.idx);
            items[idx].action();
            ctx.style.display = 'none';
        };
    },

    /** 续播状态恢复（init 时调，仅恢复 state + mini DOM，不自动播放） */
    async restoreLastPlayed() {
        if (!this.lastPlayed?.songId) return;
        try {
            const song = await AppDB.musics.get(this.lastPlayed.songId);
            if (!song) return;
            if (song.source === 'local-large') return;   // 大文件无 blob，跳过续播
            this.currentSong = song;
            if (this.lastPlayed.playlistId) {
                const pl = await AppDB.musicPlaylists.get(this.lastPlayed.playlistId);
                if (pl?.songIds?.length) {
                    const idx = pl.songIds.indexOf(song.id);
                    if (idx >= 0) {
                        this.queue = pl.songIds.slice();
                        this.queueIndex = idx;
                        this.currentPlaylist = pl;
                    }
                }
            }
            if (!this.queue.length) { this.queue = [song.id]; this.queueIndex = 0; }
            this._pendingResumePosition = this.lastPlayed.position || 0;
            this._renderMiniPlayer();   // 仅填 DOM，visibility 由 enter() 决定
        } catch (e) {
            console.warn('🎵 续播恢复失败:', e);
        }
    },

    /** 最近播放页渲染（全量，按 lastPlayTime 倒序） */
    async renderRecentPage() {
        const list = this.elements['music-recent-list'];
        if (!list) return;
        const songs = await AppDB.musics
            .where('lastPlayTime').above(0)
            .reverse()
            .toArray();

        if (!songs.length) {
            list.innerHTML = '<div class="music-empty-tip">暂无最近播放</div>';
            list.onclick = null;
            list.oncontextmenu = null;
            list.ontouchstart = null;
            list.ontouchend = null;
            list.ontouchmove = null;
            list.ontouchcancel = null;
            return;
        }

        let html = '';
        songs.forEach((song, idx) => {
            const coverHtml = song.cover ? `<img src="${this._escapeAttr(song.cover)}" alt="" />` : '';
            const playingCls = (this.currentSong?.id === song.id) ? ' playing' : '';
            html += `
                <div class="music-song-row${playingCls}" data-song-id="${song.id}" data-queue-idx="${idx}">
                    <span class="music-song-index">${idx + 1}</span>
                    <div class="music-song-cover">${coverHtml}</div>
                    <div class="music-song-info">
                        <div class="music-song-title">${this._escapeHtml(song.title)}</div>
                        <div class="music-song-artist">${this._escapeHtml(song.artist)}</div>
                    </div>
                    <span class="music-song-duration">${this.formatTime(song.duration || 0)}</span>
                </div>
            `;
        });
        list.innerHTML = html;

        const songIds = songs.map(s => s.id);
        this._bindSongRowContextMenu(list, { sourcePage: 'recent' }, (e) => {
            const row = e.target.closest('.music-song-row');
            if (!row) return;
            const songId = parseInt(row.dataset.songId);
            const qIdx = parseInt(row.dataset.queueIdx);
            if (songId) {
                this.setQueue(songIds.slice(), qIdx, null);
                this.play(songId);
            }
        });
    },

    /** 最近播放页 "更多" 菜单（清空播放历史） */
    _showRecentMoreMenu() {
        const btn = this.elements['music-recent-more'];
        if (!btn) return;
        const r = btn.getBoundingClientRect();
        this._showContextMenuAt([
            { label: '🗑️ 清空播放历史', danger: true, action: () => this._handleClearRecent() }
        ], r.right, r.bottom + 4);
    },

    /** 清空所有最近播放（lastPlayTime=0；歌曲不删） */
    async _handleClearRecent() {
        if (!confirm('清空所有最近播放记录？歌曲不会被删除。')) return;
        try {
            await AppDB.musics.where('lastPlayTime').above(0).modify({ lastPlayTime: 0 });
            await this.renderRecentPage();
        } catch (e) {
            console.error('🎵 清空最近播放失败:', e);
            this._notify('清空失败');
        }
    },

    /** 大文件重选（local-large 触发 / 用户重选原文件） */
    showReselectModal(song) {
        const m = this.elements['music-reselect-modal'];
        const info = this.elements['music-reselect-info'];
        const btn = this.elements['music-reselect-btn'];
        const input = this.elements['music-reselect-input'];
        if (!m || !info || !btn || !input) return;
        info.innerHTML = `需要重选原文件:<br><strong>${this._escapeHtml(song.title)} - ${this._escapeHtml(song.artist)}</strong><br>${this._escapeHtml(song.fileName)} (${this.formatSize(song.fileSize)})`;
        m.style.display = 'flex';
        btn.onclick = () => input.click();
        input.onchange = async (e) => {
            const file = e.target.files?.[0];
            input.value = '';
            if (!file) return;
            // 双重校验：fileName + fileSize
            if (file.name !== song.fileName || file.size !== song.fileSize) {
                this._notify('文件不匹配（请选择原文件）');
                return;
            }
            const url = URL.createObjectURL(file);
            this._revokeCurrentBlobUrl();
            this._currentBlobUrl = url;
            this.audio.src = url;
            this.audio.volume = this.settings.volume;
            try {
                await this.audio.play();
            } catch (err) {
                this._notify('播放失败');
                return;
            }
            try { await AppDB.musics.update(song.id, { lastPlayTime: Date.now() }); } catch (er) {}
            m.style.display = 'none';
            this._renderUIForCurrentSong();   // 触发 4f 歌词加载 + 浮层
        };
    },

    /** 显示队列抽屉 */
    async _showQueueDrawer() {
        const drawer = this.elements['music-queue-drawer'];
        if (!drawer) return;
        await this.renderQueue();
        drawer.style.display = 'flex';
    },

    /** 渲染队列内容（高亮当前播放 + ✕ 移除按钮） */
    async renderQueue() {
        const list = this.elements['music-queue-list'];
        const count = this.elements['music-queue-count'];
        if (!list) return;

        if (!this.queue.length) {
            list.innerHTML = '<div class="music-empty-tip">队列空空如也</div>';
            if (count) count.textContent = '0';
            list.onclick = null;
            return;
        }

        const songs = await AppDB.musics.bulkGet(this.queue);
        if (count) count.textContent = String(this.queue.length);

        let html = '';
        songs.forEach((song, idx) => {
            if (!song) return;
            const playingCls = idx === this.queueIndex ? ' playing' : '';
            const coverHtml = song.cover ? `<img src="${this._escapeAttr(song.cover)}" alt="" />` : '';
            html += `
                <div class="music-song-row${playingCls}" data-queue-idx="${idx}" data-song-id="${song.id}">
                    <div class="music-song-cover">${coverHtml}</div>
                    <div class="music-song-info">
                        <div class="music-song-title">${this._escapeHtml(song.title)}</div>
                        <div class="music-song-artist">${this._escapeHtml(song.artist)}</div>
                    </div>
                    <button class="music-song-remove" data-queue-idx="${idx}" title="从队列移除">×</button>
                </div>
            `;
        });
        list.innerHTML = html;

        list.onclick = (e) => {
            const removeBtn = e.target.closest('.music-song-remove');
            if (removeBtn) {
                e.stopPropagation();
                const idx = parseInt(removeBtn.dataset.queueIdx);
                this._removeFromQueue(idx);
                return;
            }
            const row = e.target.closest('.music-song-row');
            if (!row) return;
            const idx = parseInt(row.dataset.queueIdx);
            const songId = parseInt(row.dataset.songId);
            if (idx === this.queueIndex) return;
            this.queueIndex = idx;
            this.play(songId);
        };
    },

    /** 从队列移除（边界处理：移除当前播放歌时跳下一首/停止） */
    _removeFromQueue(idx) {
        if (idx < 0 || idx >= this.queue.length) return;
        const wasCurrent = idx === this.queueIndex;
        this.queue.splice(idx, 1);
        if (idx < this.queueIndex) this.queueIndex--;
        if (wasCurrent) {
            if (!this.queue.length) {
                this.audio.pause();
                this._revokeCurrentBlobUrl();
                this.audio.src = '';
                this.currentSong = null;
                this._updateMiniPlayerVisibility();
            } else {
                if (this.queueIndex >= this.queue.length) this.queueIndex = 0;
                this.play(this.queue[this.queueIndex]);
            }
        }
        this.renderQueue();
    },

    /**
     * 绑定歌曲行上下文菜单（长按 + 右键）
     * @param realOnClick 调用方的真实 click 处理（被本函数包装并加 longPressed 拦截）
     */
    _bindSongRowContextMenu(listEl, context, realOnClick) {
        let longPressed = false;
        let pressTimer = null;

        listEl.onclick = (e) => {
            if (longPressed) { longPressed = false; return; }
            if (realOnClick) realOnClick(e);
        };

        listEl.oncontextmenu = (e) => {
            const row = e.target.closest('.music-song-row');
            if (!row) return;
            e.preventDefault();
            const songId = parseInt(row.dataset.songId);
            if (!songId) return;
            this._showSongContextMenu(songId, context, e.clientX, e.clientY);
        };

        listEl.ontouchstart = (e) => {
            const row = e.target.closest('.music-song-row');
            if (!row) return;
            const t = e.touches[0];
            if (!t) return;
            const songId = parseInt(row.dataset.songId);
            if (!songId) return;
            const x = t.clientX, y = t.clientY;
            longPressed = false;
            pressTimer = setTimeout(() => {
                longPressed = true;
                this._showSongContextMenu(songId, context, x, y);
            }, 500);
        };
        listEl.ontouchend = () => { if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; } };
        listEl.ontouchmove = () => { if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; } };
        listEl.ontouchcancel = () => { if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; } };
    },

    /** 歌曲行上下文菜单（动态生成选项） */
    _showSongContextMenu(songId, context, x, y) {
        const items = [
            { label: '➕ 添加到歌单', action: () => this._showSongAddToPlaylistModal(songId) }
        ];
        if (context.sourcePage === 'playlist-detail' && this._currentDetailPlaylistId) {
            const isLike = this._currentDetailPlaylistId === 1;
            items.push({
                label: isLike ? '💔 取消喜欢' : '➖ 从此歌单移除',
                action: () => this._handleRemoveFromPlaylist(this._currentDetailPlaylistId, songId)
            });
        }
        if (context.sourcePage === 'recent') {
            items.push({ label: '➖ 从最近移除', action: () => this._handleRemoveFromRecent(songId) });
        }
        items.push({ label: '🗑️ 删除歌曲', danger: true, action: () => this._handleDeleteSong(songId) });
        this._showContextMenuAt(items, x, y);
    },

    /** 已存在歌曲 → 添加到歌单（区别于 search 版本的 _showAddToPlaylistModal） */
    async _showSongAddToPlaylistModal(songId) {
        const m = this.elements['music-add-to-playlist-modal'];
        const list = this.elements['music-add-to-pl-list'];
        if (!m || !list) return;
        const playlists = await AppDB.musicPlaylists.toArray();
        playlists.sort((a, b) => {
            if (a.isLikePlaylist) return -1;
            if (b.isLikePlaylist) return 1;
            return (b.createTime || 0) - (a.createTime || 0);
        });
        list.innerHTML = playlists.map(pl => {
            const songCount = pl.songIds?.length || 0;
            return `
                <div class="music-add-to-pl-item" data-playlist-id="${pl.id}">
                    <span class="music-add-to-pl-name">${this._escapeHtml(pl.name)}</span>
                    <span class="music-add-to-pl-count">${songCount} 首</span>
                </div>
            `;
        }).join('');
        list.onclick = async (e) => {
            const item = e.target.closest('.music-add-to-pl-item');
            if (!item) return;
            const playlistId = parseInt(item.dataset.playlistId);
            try {
                const pl = await AppDB.musicPlaylists.get(playlistId);
                await this._appendSongToPlaylist(playlistId, songId);
                this._notify(`已加入"${pl?.name || '歌单'}"`);
                m.style.display = 'none';
                const current = this.pageStack[this.pageStack.length - 1];
                if (current === 'music-playlist-detail' && this._currentDetailPlaylistId === playlistId) {
                    await this.renderPlaylistDetail();
                } else if (current === 'music-home') {
                    await this.renderPlaylistList();
                }
                if (playlistId === 1 && this.currentSong?.id === songId) await this._renderLikeBtn();
            } catch (er) {
                console.error('🎵 加入失败:', er);
                this._notify('添加失败');
            }
        };
        m.style.display = 'flex';
    },

    /** 从歌单移除（不动 queue：queue 是播放快照，与 playlist 解耦） */
    async _handleRemoveFromPlaylist(playlistId, songId) {
        const pl = await AppDB.musicPlaylists.get(playlistId);
        if (!pl) return;
        pl.songIds = (pl.songIds || []).filter(id => id !== songId);
        await AppDB.musicPlaylists.put(pl);
        if (this._currentDetailPlaylistId === playlistId) await this.renderPlaylistDetail();
        if (this.currentPlaylist?.id === playlistId) this.currentPlaylist = pl;
        if (playlistId === 1 && this.currentSong?.id === songId) await this._renderLikeBtn();
    },

    /** 从最近播放移除（lastPlayTime=0） */
    async _handleRemoveFromRecent(songId) {
        await AppDB.musics.update(songId, { lastPlayTime: 0 });
        await this.renderRecentPage();
    },

    /** 删除歌曲：所有歌单移除 + 共享池删 + 队列同步 + 当前播放检查 */
    async _handleDeleteSong(songId) {
        if (!confirm('删除这首歌？将从所有歌单和最近播放中移除。此操作不可恢复。')) return;
        try {
            const song = await AppDB.musics.get(songId);
            // 1. 所有歌单移除
            const playlists = await AppDB.musicPlaylists.toArray();
            await Promise.all(
                playlists.filter(pl => pl.songIds?.includes(songId)).map(pl => {
                    pl.songIds = pl.songIds.filter(id => id !== songId);
                    return AppDB.musicPlaylists.put(pl);
                })
            );
            // 2. 共享池删除
            await AppDB.musics.delete(songId);
            // 3. 队列同步
            const qIdx = this.queue.indexOf(songId);
            if (qIdx >= 0) {
                this.queue.splice(qIdx, 1);
                if (qIdx < this.queueIndex) this.queueIndex--;
            }
            // 4. 当前播放歌被删
            if (this.currentSong?.id === songId) {
                this.audio.pause();
                this._revokeCurrentBlobUrl();
                this.audio.src = '';
                this.currentSong = null;
                this._updateMiniPlayerVisibility();
                const cur = this.pageStack[this.pageStack.length - 1];
                if (cur === 'music-player-page') this.popPage();
            }
            // 5. 刷新当前页面
            const current = this.pageStack[this.pageStack.length - 1];
            if (current === 'music-playlist-detail') await this.renderPlaylistDetail();
            else if (current === 'music-recent-page') await this.renderRecentPage();
            else if (current === 'music-home') await this.renderPlaylistList();
            // 6. 队列抽屉如开着也刷新
            const drawer = this.elements['music-queue-drawer'];
            if (drawer && drawer.style.display !== 'none') await this.renderQueue();
            this._notify(`已删除"${song?.title || '歌曲'}"`);
        } catch (e) {
            console.error('🎵 删除歌曲失败:', e);
            this._notify('删除失败');
        }
    },

    /** 大播放器更多菜单（当前队列 / 添加到歌单 / 删除歌曲） */
    _showPlayerMoreMenu() {
        if (!this.currentSong) return;
        const songId = this.currentSong.id;
        const btn = this.elements['music-player-more'];
        const r = btn?.getBoundingClientRect();
        const x = r ? r.right : 100;
        const y = r ? r.bottom + 4 : 100;
        this._showContextMenuAt([
            { label: '📋 当前队列', action: () => this._showQueueDrawer() },
            { label: '➕ 添加到歌单', action: () => this._showSongAddToPlaylistModal(songId) },
            { label: '🗑️ 删除歌曲', danger: true, action: () => this._handleDeleteSong(songId) }
        ], x, y);
    },

    // ====================================================================
    //                     4h：AI 工具调用（与其他 3 个共伴模块对齐）
    // ====================================================================

    /** 构建播放控制工具提示词（仿 VideoPlayer.buildToolPrompt） */
    buildToolPrompt() {
        if (!this.currentSong) return '';
        const playState = this.isPlaying ? '播放中' : '已暂停';
        const cur = this.formatTime(this.audio?.currentTime || 0);
        const dur = this.formatTime(this.audio?.duration || this.currentSong.duration || 0);
        const loop = this.settings.loopMode || 'list';
        const lyric = this.getCurrentLyric();
        let prompt = `

【一起听·音乐控制工具】
你可以通过在回复末尾添加工具指令控制音乐播放。
格式：[TOOL:工具名] 或 [TOOL:工具名(参数)]

可用工具：
• play - 继续播放
• pause - 暂停
• next - 下一首
• prev - 上一首
• play_song(歌名,歌手) - 在线搜索并播放，如 play_song(晴天,周杰伦)
• play_playlist(歌单名) - 切换到指定歌单播放，如 play_playlist(我喜欢的音乐)
• loop_mode(模式) - 切换循环：list(列表)/single(单曲)/random(随机)
• seek(秒) - 跳到指定时间，如 seek(60)
• seek_lyric(关键词) - 跳到包含该词的歌词行，如 seek_lyric(晴天)
• volume(0-100) - 调音量,如 volume(80)
• like - 收藏当前歌到"我喜欢的音乐"
• close_music - 关闭音乐

当前状态：${this.currentSong.title} - ${this.currentSong.artist} | ${playState} | ${cur}/${dur} | 循环:${loop}`;
        if (lyric) prompt += `\n当前歌词:"${lyric}"`;
        return prompt;
    },

    /** 解析 AI 回复中的工具指令（容忍 [TOOL: foo]、[TOOL : foo]、[ TOOL:foo ] 等空白变体） */
    parseToolFromResponse(response) {
        const toolPattern = /\[\s*TOOL\s*:\s*(\w+)\s*(?:\(([^)]*)\))?\s*\]/i;
        let message = response;
        let tool = null;
        let params = null;
        const match = toolPattern.exec(response);
        if (match) {
            tool = match[1].toLowerCase();
            params = match[2] || null;
            message = response.replace(/\[\s*TOOL\s*:[^\]]*\]/gi, '').trim();
        }
        return { tool, params, message };
    },

    /** 执行播放控制工具 */
    async executeTool(tool, params, contactName) {
        try {
            switch (tool) {
                case 'play':
                    if (this.currentSong) {
                        if (this._pendingResumePosition !== undefined) {
                            const pos = this._pendingResumePosition;
                            this._pendingResumePosition = undefined;
                            await this.play(this.currentSong.id, { startPosition: pos });
                        } else if (this.audio.src) {
                            this.resume();
                        } else {
                            await this.play(this.currentSong.id);
                        }
                    }
                    break;
                case 'pause':
                    this.pause();
                    break;
                case 'next':
                    await this.playNext();
                    break;
                case 'prev':
                    await this.playPrev();
                    break;
                case 'play_song': {
                    if (!params) return { success: false };
                    const parts = params.split(/[,，]/).map(s => s.trim()).filter(Boolean);
                    const title = parts[0];
                    const artist = parts[1] || '';
                    if (!title) return { success: false };
                    const query = artist ? `${title} ${artist}` : title;
                    const url = `${MusicCore.miguProxyUrl}/music/list-search?q=${encodeURIComponent(query)}&limit=20`;
                    const resp = await fetch(url);
                    if (!resp.ok) return { success: false, reason: 'search_failed' };
                    const data = await resp.json();
                    const list = data.results || [];
                    if (!list.length) return { success: false, reason: 'no_result' };
                    const r = artist
                        ? (list.find(s => (s.artist || '').toLowerCase().includes(artist.toLowerCase())) || list[0])
                        : list[0];
                    let songId;
                    const existing = await this._findExistingSong(r, 'online');
                    if (existing) {
                        songId = existing.id;
                    } else {
                        songId = Date.now();
                        await AppDB.musics.add({
                            id: songId,
                            title: r.title, artist: r.artist,
                            album: r.album || '',
                            cover: r.cover || '',
                            duration: r.duration || 0,
                            source: 'online',
                            neteaseId: r.id,
                            addTime: Date.now()
                        });
                    }
                    this.setQueue([songId], 0, null);
                    await this.play(songId);
                    break;
                }
                case 'play_playlist': {
                    if (!params) return { success: false };
                    const playlists = await AppDB.musicPlaylists.toArray();
                    const target = playlists.find(p => p.name === params)
                                || playlists.find(p => p.name && p.name.includes(params));
                    if (!target || !target.songIds?.length) return { success: false, reason: 'not_found' };
                    this.setQueue(target.songIds.slice(), 0, target);
                    await this.play(target.songIds[0]);
                    break;
                }
                case 'loop_mode': {
                    const mode = (params || '').toLowerCase();
                    if (!['list', 'single', 'random'].includes(mode)) return { success: false };
                    this.setLoopMode(mode);
                    if (this._renderLoopBtn) this._renderLoopBtn();
                    break;
                }
                case 'seek':
                    this.seekTo(parseFloat(params) || 0);
                    break;
                case 'seek_lyric': {
                    if (!this.lrcData?.length || !params) return { success: false };
                    const kw = String(params).toLowerCase();
                    const found = this.lrcData.find(l => (l.text || '').toLowerCase().includes(kw));
                    if (!found) return { success: false, reason: 'lyric_not_found' };
                    this.seekTo(found.time);
                    if (this.audio.paused) {
                        try { await this.audio.play(); } catch (e) {}
                    }
                    break;
                }
                case 'volume': {
                    const v = Math.max(0, Math.min(100, parseFloat(params) || 0)) / 100;
                    this.settings.volume = v;
                    if (this.audio) this.audio.volume = v;
                    this.saveSettings();
                    break;
                }
                case 'like':
                    if (!this.currentSong) return { success: false };
                    await this._appendSongToPlaylist(1, this.currentSong.id);
                    if (this._renderLikeBtn) await this._renderLikeBtn();
                    break;
                case 'close_music':
                    this.audio.pause();
                    this._revokeCurrentBlobUrl();
                    this.audio.src = '';
                    this.currentSong = null;
                    this._updateMiniPlayerVisibility();
                    if (this.stopLyricsDisplay) this.stopLyricsDisplay();
                    this.hideFloatBtn();
                    break;
                default:
                    return { success: false, reason: 'unknown_tool' };
            }
            return { success: true, tool };
        } catch (e) {
            console.error('🎵 工具执行失败:', tool, params, e);
            return { success: false, reason: 'exception' };
        }
    },

    // ====================================================================
    //                     4i：共伴音乐悬浮键
    // ====================================================================

    /** 显示悬浮键（共伴窗口关闭时调用） */
    showFloatBtn() {
        if (!this.currentSong) return;
        const btn = this.elements['music-float-btn'];
        if (!btn) return;
        if (this._floatBtnState.x < 0 || this._floatBtnState.y < 0) {
            try {
                const saved = JSON.parse(localStorage.getItem('music_float_btn_pos') || 'null');
                if (saved && typeof saved.x === 'number' && typeof saved.y === 'number') {
                    this._floatBtnState = saved;
                }
            } catch (e) {}
        }
        btn.style.display = 'block';
        const parent = btn.offsetParent || document.body;
        const pw = parent.clientWidth;
        const ph = parent.clientHeight;
        let x = this._floatBtnState.x;
        let y = this._floatBtnState.y;
        if (x < 0 || y < 0 || x + 48 > pw || y + 48 > ph) {
            x = pw - 48 - 16;
            y = 16;
        }
        btn.style.left = x + 'px';
        btn.style.top = y + 'px';
        this._floatBtnState = { x, y };
        this._floatBtnVisible = true;
        this._renderFloatBtnCover();
        if (!this._floatBtnBound) {
            this._bindFloatBtn();
            this._floatBtnBound = true;
        }
    },

    /** 隐藏悬浮键 */
    hideFloatBtn() {
        const btn = this.elements['music-float-btn'];
        if (btn) btn.style.display = 'none';
        this._floatBtnVisible = false;
    },

    /** 同步悬浮键封面 + playing 类 */
    _renderFloatBtnCover() {
        const btn = this.elements['music-float-btn'];
        const img = this.elements['music-float-cover-img'];
        if (!btn || !img) return;
        const cover = this.currentSong?.cover || '';
        if (cover) {
            img.src = cover;
            img.style.display = '';
        } else {
            img.removeAttribute('src');
            img.style.display = 'none';
        }
        btn.classList.toggle('playing', !!this.isPlaying);
    },

    /** 绑定拖动 + 点击 + 长按关闭（一次性） */
    _bindFloatBtn() {
        const btn = this.elements['music-float-btn'];
        if (!btn) return;
        let startX = 0, startY = 0;
        let originX = 0, originY = 0;
        let dragging = false;
        let moved = false;
        let longPressed = false;
        let pressTimer = null;
        const THRESHOLD = 5;

        const clearPressTimer = () => {
            if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
        };

        const onStart = (clientX, clientY) => {
            const r = btn.getBoundingClientRect();
            const parent = btn.offsetParent || document.body;
            const pRect = parent.getBoundingClientRect();
            startX = clientX;
            startY = clientY;
            originX = r.left - pRect.left;
            originY = r.top - pRect.top;
            dragging = true;
            moved = false;
            longPressed = false;
            clearPressTimer();
            pressTimer = setTimeout(() => {
                pressTimer = null;
                if (moved) return;
                longPressed = true;
                dragging = false;
                btn.classList.remove('dragging');
                this._closeFromFloatBtn();
            }, 600);
        };

        const onMove = (clientX, clientY) => {
            if (!dragging) return;
            const dx = clientX - startX;
            const dy = clientY - startY;
            if (!moved && (Math.abs(dx) >= THRESHOLD || Math.abs(dy) >= THRESHOLD)) {
                moved = true;
                clearPressTimer();
                btn.classList.add('dragging');
            }
            if (!moved) return;
            const parent = btn.offsetParent || document.body;
            const pw = parent.clientWidth;
            const ph = parent.clientHeight;
            let x = Math.max(0, Math.min(originX + dx, pw - 48));
            let y = Math.max(0, Math.min(originY + dy, ph - 48));
            btn.style.left = x + 'px';
            btn.style.top = y + 'px';
            this._floatBtnState = { x, y };
        };

        const onEnd = () => {
            clearPressTimer();
            if (longPressed) {
                longPressed = false;
                dragging = false;
                moved = false;
                return;
            }
            if (!dragging) return;
            const wasMoved = moved;
            dragging = false;
            moved = false;
            btn.classList.remove('dragging');
            if (wasMoved) {
                try { localStorage.setItem('music_float_btn_pos', JSON.stringify(this._floatBtnState)); } catch (e) {}
            } else {
                this._restoreFromFloatBtn();
            }
        };

        btn.addEventListener('touchstart', (e) => {
            const t = e.touches[0]; if (!t) return;
            onStart(t.clientX, t.clientY);
        }, { passive: true });
        btn.addEventListener('touchmove', (e) => {
            const t = e.touches[0]; if (!t) return;
            onMove(t.clientX, t.clientY);
        }, { passive: true });
        btn.addEventListener('touchend', onEnd);
        btn.addEventListener('touchcancel', onEnd);

        btn.addEventListener('mousedown', (e) => onStart(e.clientX, e.clientY));
        document.addEventListener('mousemove', (e) => { if (dragging) onMove(e.clientX, e.clientY); });
        document.addEventListener('mouseup', () => { if (dragging || longPressed || pressTimer) onEnd(); });

        btn.addEventListener('click', (e) => e.stopPropagation());
    },

    /** 点击悬浮键 → 重开共伴窗口 + 恢复音乐页面 */
    _restoreFromFloatBtn() {
        this.hideFloatBtn();
        // 先准备 DOM 状态（同步切换 display），再打开窗口避免视觉 flicker
        const localHome = document.getElementById('shared-local-home');
        const welcome = document.getElementById('shared-screen-welcome');
        if (welcome) welcome.style.display = 'none';
        if (localHome) localHome.style.display = 'none';
        const top = this.pageStack[this.pageStack.length - 1];
        const musicPages = ['music-home', 'music-search-results', 'music-playlist-detail',
                            'music-recent-page', 'music-player-page'];
        if (musicPages.includes(top)) {
            this._renderCurrentPage().catch(e => console.error('🎵 恢复失败:', e));
        } else {
            this.enter();
        }
        if (window.SharedScreenManager?.open) SharedScreenManager.open();
    },

    /** 长按悬浮键 → 彻底关闭：停止音乐 + 隐藏悬浮键（等同关闭共伴，需重新走共伴入口） */
    _closeFromFloatBtn() {
        this.audio.pause();
        this._revokeCurrentBlobUrl();
        this.audio.src = '';
        this.currentSong = null;
        this._updateMiniPlayerVisibility();
        if (this.stopLyricsDisplay) this.stopLyricsDisplay();
        this.hideFloatBtn();
        if (typeof vibrate === 'function') vibrate();
    }
};

// ===== 全局挂载 + 自动初始化 =====
window.MusicPlayer = MusicPlayer;
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => MusicPlayer.init());
} else {
    MusicPlayer.init();
}
