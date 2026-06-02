/**
 * shared-screen.js
 * 共伴功能 - 悬浮小窗浏览器
 * 支持一起看视频、听音乐、浏览网页
 */

const SharedScreenManager = {
    // ===== 状态 =====
    isOpen: false,
    currentUrl: null,
    history: [],
    historyIndex: -1,
    currentMode: null,         // 当前模式: 'online' | 'local' | null
    
    // ===== 共伴内容状态 =====
    currentContent: null,      // 当前内容元信息 { type, platform, title, author, ... }
    progressTracker: null,     // 进度追踪定时器
    
    // ===== 视觉共享状态 =====
    isVisionSharing: false,    // 是否开启视觉共享
    visionStream: null,        // MediaStream 对象
    visionVideo: null,         // 用于截帧的 video 元素
    
    // 窗口状态
    windowState: {
        x: 20,
        y: 60,
        width: 280,
        height: 220,
        isMaximized: false,
        savedState: null
    },
    
    // ===== 配置 =====
    config: {
        minWidth: 200,
        minHeight: 150,
        maxWidthPercent: 95,
        maxHeightPercent: 55,
        defaultWidth: 280,
        defaultHeight: 220,
        // Cloudflare Worker 代理地址（用于解析短链接、代理网页等）
        workerProxy: 'https://rain520continuous927.win',
        // 腾讯云函数（国内 IP，绕 B 站反爬）
        tencentProxy: 'https://1418536257-234tlkeixr.ap-guangzhou.tencentscf.com'
    },
    
    // ===== 搜索平台配置 =====
    platforms: {
        duckduckgo: { name: 'DuckDuckGo', icon: '🦆', searchUrl: 'https://html.duckduckgo.com/html/?q=' },
        youtube: { name: 'YouTube', icon: '▶️', searchUrl: 'https://www.youtube.com/results?search_query=' }
    },
    currentPlatform: 'duckduckgo',
    
    // URL 模式识别
    urlPatterns: {
        // 视频平台
        bilibili: {
            match: /bilibili\.com\/video\/(BV[\w]+|av\d+)/i,
            transform: (url, match) => `https://player.bilibili.com/player.html?bvid=${match[1]}&autoplay=0`
        },
        youtube: {
            match: /(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]+)/i,
            transform: (url, match) => `https://www.youtube.com/embed/${match[1]}`
        },
        // Invidious (yewtu.be) 视频链接 → YouTube embed
        invidious: {
            match: /yewtu\.be\/watch\?v=([\w-]+)/i,
            transform: (url, match) => `https://www.youtube.com/embed/${match[1]}`
        },
        // 网易云音乐单曲（支持各种格式：# 路径、/m/ 移动端、y. 子域名）
        netease: {
            match: /(?:y\.)?music\.163\.com.*song.*?[?&]?id[=:]?(\d{5,})/i,
            transform: (url, match) => `https://music.163.com/outchain/player?type=2&id=${match[1]}&auto=0&height=66`
        },
        // 网易云歌单（支持 /playlist、/m/playlist、#/playlist 等格式）
        neteasePlaylist: {
            match: /(?:y\.)?music\.163\.com.*playlist.*?[?&]?id[=:]?(\d{5,})/i,
            transform: (url, match) => `https://music.163.com/outchain/player?type=0&id=${match[1]}&auto=0&height=430`
        },
        // QQ音乐 - 外链播放器
        qqmusicMid: {
            match: /y\.qq\.com.*songDetail\/([\w]+)/i,
            transform: (url, match) => `https://i.y.qq.com/v8/playsong.html?songmid=${match[1]}&type=0`
        },
        qqmusicId: {
            match: /y\.qq\.com.*songid=(\d+)/i,
            transform: (url, match) => `https://i.y.qq.com/v8/playsong.html?songid=${match[1]}&type=0`
        },
        // 酷狗音乐 - 代理方式
        kugou: {
            match: /kugou\.com.*(?:hash=|song\/#hash=)([\w]+)/i,
            transform: (url, match) => null  // 返回 null 表示需要代理
        },
        // 酷我音乐 - 代理方式
        kuwo: {
            match: /kuwo\.cn.*(?:play_detail\/|playMusic\/)(\d+)/i,
            transform: (url, match) => null  // 返回 null 表示需要代理
        },
        // SoundCloud - 官方 iframe
        soundcloud: {
            match: /soundcloud\.com\/([\w-]+\/[\w-]+)/i,
            transform: (url, match) => `https://w.soundcloud.com/player/?url=https://soundcloud.com/${match[1]}&auto_play=false`
        }
    },
    
    // 短链接模式
    shortUrlPatterns: {
        b23: /^https?:\/\/b23\.tv\/([\w]+)/i,
        netease163cn: /^https?:\/\/163cn\.tv\/([\w]+)/i
    },
    
    // ===== DOM 缓存 =====
    elements: {},
    
    // ===== 拖拽状态 =====
    dragState: null,
    resizeState: null,
    
    // ===== 初始化 =====
    init() {
        this.cacheElements();
        if (!this.elements.window) {
            console.warn('📺 SharedScreenManager: DOM 元素未找到，跳过初始化');
            return;
        }
        this.bindEvents();
        this.loadState();
        this.loadPlatformSetting();
        
        // 监听 iframe 消息（用于内部导航返回）
        window.addEventListener('message', (e) => this._handleIframeMessage(e));
        
        console.log('📺 SharedScreenManager 初始化完成');
    },
    
    loadPlatformSetting() {
        const saved = localStorage.getItem('shared-screen-platform');
        if (saved && this.platforms[saved]) {
            this.currentPlatform = saved;
        }
        
        // 更新平台按钮图标
        const platformBtn = document.getElementById('shared-platform-btn');
        if (platformBtn) {
            platformBtn.textContent = this.platforms[this.currentPlatform].icon;
        }
    },
    
    cacheElements() {
        this.elements = {
            window: document.getElementById('shared-screen-window'),
            titlebar: document.getElementById('shared-screen-titlebar'),
            urlInput: document.getElementById('shared-screen-url-input'),
            iframe: document.getElementById('shared-screen-iframe'),
            welcome: document.getElementById('shared-screen-welcome'),
            loading: document.getElementById('shared-screen-loading'),
            error: document.getElementById('shared-screen-error'),
            errorDesc: document.getElementById('shared-error-desc'),
            body: document.getElementById('shared-screen-body'),
            backBtn: document.getElementById('shared-nav-back'),
            forwardBtn: document.getElementById('shared-nav-forward'),
            refreshBtn: document.getElementById('shared-nav-refresh'),
            closeBtn: document.getElementById('shared-screen-close'),
            openExternalBtn: document.getElementById('shared-open-external'),
            chatWindow: document.getElementById('chat-window'),
            chatMessages: document.getElementById('chat-messages')
        };
    },
    
    // ===== 公开方法 =====
    
    open() {
        if (!this.elements.window) return;

        this.isOpen = true;
        this.elements.window.style.display = 'flex';
        this.applyWindowState();
        this.elements.urlInput?.focus();

        // 4i：打开窗口时隐藏悬浮键（避免重叠）
        if (window.MusicPlayer?.hideFloatBtn) MusicPlayer.hideFloatBtn();

        if (typeof vibrate === 'function') vibrate();
    },
    
    close() {
        if (!this.elements.window) return;

        this.isOpen = false;
        this.elements.window.style.display = 'none';
        this.saveState();

        // 关闭视觉共享
        this.stopVisionShare();

        // 4i：仅当共伴音乐【正在播放】时显示悬浮键（暂停/停止/其他模块均不显示）
        if (window.MusicPlayer?.isPlaying && window.MusicPlayer.showFloatBtn) {
            MusicPlayer.showFloatBtn();
        }

        if (typeof vibrate === 'function') vibrate();
    },
    
    toggle() {
        if (this.isOpen) {
            this.close();
        } else {
            // 显示模式选择弹窗
            this.showModePicker();
        }
    },
    
    // ===== 模式选择弹窗 =====
    
    showModePicker() {
        const picker = document.getElementById('shared-mode-picker');
        if (picker) {
            picker.style.display = 'flex';
        }
        if (typeof vibrate === 'function') vibrate();
    },
    
    hideModePicker() {
        const picker = document.getElementById('shared-mode-picker');
        if (picker) {
            picker.style.display = 'none';
        }
    },
    
    /**
     * 设置模式并打开窗口
     * @param {'online' | 'local'} mode 
     */
    setMode(mode) {
        this.currentMode = mode;
        localStorage.setItem('shared-screen-mode', mode);
        
        this.hideModePicker();
        
        // 根据模式配置界面
        if (mode === 'online') {
            this.setupOnlineMode();
        } else if (mode === 'local') {
            this.setupLocalMode();
        }
        
        this.open();
    },
    
    setupOnlineMode() {
        const titlebar = this.elements.titlebar;
        const welcome = this.elements.welcome;
        const localHome = document.getElementById('shared-local-home');
        
        // 移除窗口的本地模式类
        if (this.elements.window) {
            this.elements.window.classList.remove('local-mode');
        }
        
        // 显示在线模式界面
        if (titlebar) {
            titlebar.classList.remove('local-mode');
        }
        if (welcome) {
            welcome.style.display = 'flex';
        }
        if (localHome) {
            localHome.style.display = 'none';
        }
        
        // 显示导航栏和搜索框
        const nav = titlebar?.querySelector('.shared-screen-nav');
        const urlbar = titlebar?.querySelector('.shared-screen-urlbar');
        if (nav) nav.style.display = '';
        if (urlbar) urlbar.style.display = '';
    },
    
    setupLocalMode() {
        const titlebar = this.elements.titlebar;
        const welcome = this.elements.welcome;
        const localHome = document.getElementById('shared-local-home');
        const iframe = this.elements.iframe;
        
        // 给窗口添加本地模式类（电视机造型）
        if (this.elements.window) {
            this.elements.window.classList.add('local-mode');
        }
        
        // 隐藏在线模式内容
        if (welcome) {
            welcome.style.display = 'none';
        }
        if (iframe) {
            iframe.style.display = 'none';
        }
        
        // 显示本地模式界面
        if (localHome) {
            localHome.style.display = 'flex';
        }
        
        // 简化标题栏（CSS 会自动隐藏不需要的元素）
        if (titlebar) {
            titlebar.classList.add('local-mode');
        }
    },
    
    async loadUrl(url) {
        if (!url) return;
        
        url = url.trim();
        
        // 检查是否是搜索请求（无 http 前缀，且不像域名）
        if (!url.match(/^https?:\/\//i) && (!url.includes('.') || url.includes(' '))) {
            // 这是搜索请求，使用当前选中的平台
            this.searchWithPlatform(url);
            return;
        }
        
        // 检查是否是 DuckDuckGo 重定向链接，直接提取真实 URL
        if (url.includes('duckduckgo.com/l/?')) {
            try {
                const urlObj = new URL(url);
                const realUrl = urlObj.searchParams.get('uddg');
                if (realUrl) {
                    console.log('📺 DuckDuckGo 重定向链接，提取真实 URL:', realUrl);
                    url = realUrl;
                }
            } catch (e) {
                console.warn('📺 DuckDuckGo 链接解析失败:', e);
            }
        }
        
        // 检查是否是 b23.tv 短链接
        if (this.shortUrlPatterns.b23.test(url)) {
            this.showLoading();
            console.log('📺 检测到 B站短链接，解析中...');
            const resolvedUrl = await this.resolveB23ShortUrl(url);
            if (resolvedUrl) {
                url = resolvedUrl;
                console.log('📺 短链接解析成功:', url);
            } else {
                console.warn('📺 短链接解析失败，尝试直接加载');
            }
        }
        
        // 检查是否是网易云短链接 (163cn.tv)
        if (this.shortUrlPatterns.netease163cn.test(url)) {
            this.showLoading();
            console.log('📺 检测到网易云短链接，解析中...');
            const resolvedUrl = await this.resolveShortUrl(url);
            if (resolvedUrl) {
                url = resolvedUrl;
                console.log('📺 网易云短链接解析成功:', url);
            } else {
                console.warn('📺 网易云短链接解析失败，尝试直接加载');
            }
        }
        
        const processed = this.processUrl(url);
        
        console.log('📺 加载 URL:', url, '→', processed);
        
        this.showLoading();
        
        if (this.elements.urlInput) {
            this.elements.urlInput.value = url;
        }
        this.currentUrl = url;
        
        this.addToHistory(url);
        
        if (this.elements.iframe) {
            this.elements.iframe.src = processed.embedUrl;
            this.elements.iframe.style.display = 'block';
        }
        
        // 异步获取内容元信息（不阻塞播放）
        this.fetchContentMeta(url, processed.platform, processed.matchData);
    },
    
    async resolveB23ShortUrl(shortUrl) {
        try {
            // 使用 Cloudflare Worker 解析短链接
            const proxyUrl = `${this.config.workerProxy}/resolve?url=${encodeURIComponent(shortUrl)}`;
            const response = await fetch(proxyUrl);
            const data = await response.json();
            
            // Worker 返回 {"url": "完整URL"}，从中提取 BV 号
            if (data.url) {
                const bvMatch = data.url.match(/BV[\w]{10}/i);
                if (bvMatch) {
                    return `https://www.bilibili.com/video/${bvMatch[0]}`;
                }
                // 如果没有 BV 号但有完整 URL，直接返回
                return data.url;
            }
        } catch (e) {
            console.warn('📺 短链接解析出错:', e);
        }
        return null;
    },
    
    async resolveShortUrl(shortUrl) {
        try {
            // 使用 Cloudflare Worker 解析短链接（通用）
            const proxyUrl = `${this.config.workerProxy}/resolve?url=${encodeURIComponent(shortUrl)}`;
            const response = await fetch(proxyUrl);
            const data = await response.json();
            
            if (data.url) {
                return data.url;
            }
        } catch (e) {
            console.warn('📺 短链接解析出错:', e);
        }
        return null;
    },
    
    // ===== 共伴内容元信息 =====
    
    /**
     * 获取内容元信息（标题、作者、弹幕、歌词等）
     */
    async fetchContentMeta(url, platform, matchData) {
        // 停止之前的进度追踪
        this.stopProgressTracking();
        
        let metaUrl = null;
        
        // 根据平台构建元信息请求 URL
        switch (platform) {
            case 'bilibili':
                if (matchData?.[1]) {
                    metaUrl = `${this.config.tencentProxy}/bilibili/meta?bvid=${matchData[1]}`;
                }
                break;
            case 'youtube':
            case 'invidious':
                if (matchData?.[1]) {
                    metaUrl = `${this.config.workerProxy}/meta/youtube?id=${matchData[1]}`;
                }
                break;
            case 'netease':
                if (matchData?.[1]) {
                    metaUrl = `${this.config.workerProxy}/meta/netease?id=${matchData[1]}`;
                }
                break;
            case 'neteasePlaylist':
                // 歌单暂时设置基础信息（不调用 API）
                this.currentContent = {
                    platform: 'netease',
                    type: 'music',
                    title: '网易云歌单',
                    author: '',
                    url,
                    currentTime: 0
                };
                console.log('📺 网易云歌单，使用基础信息');
                this.startProgressTracking();
                return;
            case 'soundcloud':
                metaUrl = `${this.config.workerProxy}/meta/soundcloud?url=${encodeURIComponent(url)}`;
                break;
        }
        
        if (!metaUrl) {
            // 普通网页，设置基础信息
            this.currentContent = { 
                type: 'webpage', 
                platform: platform,
                url,
                currentTime: 0
            };
            console.log('📺 普通网页，无元信息');
            return;
        }
        
        try {
            const res = await fetch(metaUrl);
            const data = await res.json();
            
            if (data.error) {
                console.warn('📺 元信息获取失败:', data.error);
                this.currentContent = { type: 'unknown', url, currentTime: 0 };
                return;
            }
            
            this.currentContent = {
                ...data,
                url,
                currentTime: 0,
                nearbyDanmaku: []
            };

            // 开始进度追踪
            this.startProgressTracking();
            
        } catch (e) {
            console.warn('📺 元信息获取出错:', e);
            this.currentContent = { type: 'unknown', url, currentTime: 0 };
        }
    },
    
    /**
     * 开始进度追踪（每秒更新）
     */
    startProgressTracking() {
        this.stopProgressTracking();
        
        if (!this.currentContent) return;
        
        this.currentContent.currentTime = 0;
        
        this.progressTracker = setInterval(() => {
            if (this.currentContent) {
                this.currentContent.currentTime++;
                this.updateNearbyDanmaku();
            }
        }, 1000);
        
        console.log('📺 开始进度追踪');
    },
    
    /**
     * 停止进度追踪
     */
    stopProgressTracking() {
        if (this.progressTracker) {
            clearInterval(this.progressTracker);
            this.progressTracker = null;
            console.log('📺 停止进度追踪');
        }
    },
    
    /**
     * 更新当前进度附近的弹幕
     */
    updateNearbyDanmaku() {
        if (!this.currentContent?.danmaku?.length) return;
        
        const currentTime = this.currentContent.currentTime;
        
        // 获取前后15秒内的弹幕
        this.currentContent.nearbyDanmaku = this.currentContent.danmaku
            .filter(d => d.time >= currentTime - 15 && d.time <= currentTime + 15)
            .slice(0, 20)  // 最多20条
            .map(d => d.content);
    },
    
    /**
     * 构建 AI 提示词注入内容
     * @param {boolean} isOffline - 是否线下模式
     * @returns {string} 共伴内容提示词
     */
    buildContentPrompt(isOffline = false) {
        const c = this.currentContent;
        if (!c?.title && !c?.type) return '';
        
        // 场景描述
        const sceneDesc = isOffline 
            ? '你们正在一起，看着同一块屏幕。'
            : '你们通过屏幕共享同步观看，各自在不同的地方。';
        
        let prompt = `\n\n【共伴】${sceneDesc}\n\n`;
        
        // ===== 视频 =====
        if (c.type === 'video') {
            prompt += `正在看视频：《${c.title}》\n`;
            
            if (c.author) {
                prompt += `作者：${c.author}\n`;
            }
            
            // 进度
            if (c.duration) {
                const cur = this.formatTime(c.currentTime || 0);
                const total = this.formatTime(c.duration);
                const percent = Math.floor(((c.currentTime || 0) / c.duration) * 100);
                prompt += `进度：${cur} / ${total} (${percent}%)\n`;
            } else if (c.currentTime > 0) {
                prompt += `当前进度：${this.formatTime(c.currentTime)}\n`;
            }
            
            // 简介
            if (c.description) {
                prompt += `简介：${c.description.slice(0, 200)}\n`;
            }
            
            // 字幕（本地视频）
            if (c.subtitle) {
                prompt += `\n当前字幕：「${c.subtitle}」\n`;
            }
            
            // 弹幕（在线B站）
            if (c.nearbyDanmaku?.length) {
                prompt += `\n当前弹幕：${c.nearbyDanmaku.slice(0, 15).join('｜')}\n`;
            }
            
            // 弹幕历史
            if (c.danmakuHistory?.length) {
                prompt += `\n近几分钟弹幕：\n`;
                c.danmakuHistory.slice(-8).forEach(d => {
                    prompt += `  ${this.formatTime(d.time)} "${d.content}"\n`;
                });
            }
            
            // 帧缓存提示
            if (c.frameCache?.length > 1) {
                prompt += `\n[画面回顾：附带了过去几分钟的截帧]\n`;
            }
            
            prompt += `\n视频正在播放中，画面持续变化。`;
        }
        
        // ===== 音乐 =====
        else if (c.type === 'music') {
            prompt += `正在听：《${c.title}》\n`;
            
            if (c.author) {
                prompt += `歌手：${c.author}\n`;
            }
            if (c.album) {
                prompt += `专辑：${c.album}\n`;
            }
            
            // 进度
            if (c.duration) {
                const cur = this.formatTime(c.currentTime || 0);
                const total = this.formatTime(c.duration);
                prompt += `进度：${cur} / ${total}\n`;
            }
            
            // 实时歌词（优先）
            if (c.currentLyric?.current) {
                prompt += `\n当前歌词：\n`;
                if (c.currentLyric.prev) {
                    prompt += `  ♪ ${c.currentLyric.prev}\n`;
                }
                prompt += `  → ${c.currentLyric.current} ←\n`;
                if (c.currentLyric.next) {
                    prompt += `  ♪ ${c.currentLyric.next}\n`;
                }
            } else if (c.lyrics) {
                // 完整歌词
                prompt += `\n歌词：\n${c.lyrics.slice(0, 1500)}\n`;
            }
            
            prompt += `\n音乐正在播放中。`;
        }
        
        // ===== 小说 =====
        else if (c.type === 'novel') {
            prompt += `正在看小说：《${c.title}》\n`;
            
            if (c.chapter) {
                prompt += `当前章节：${c.chapter}\n`;
            }
            if (c.progress !== undefined) {
                prompt += `阅读进度：${c.progress}%\n`;
            }
            
            // 正文内容
            if (c.textContent) {
                prompt += `\n───────── 当前阅读内容 ─────────\n`;
                prompt += c.textContent;
                prompt += `\n─────────────────────────────────\n`;
            }
            
            prompt += `\n你们正看到这里。`;
        }
        
        // ===== 漫画 =====
        else if (c.type === 'manga') {
            prompt += `正在看漫画：《${c.title}》\n`;
            
            if (c.author) {
                prompt += `作者：${c.author}\n`;
            }
            
            if (c.chapter) {
                prompt += `当前：${c.chapter}\n`;
            }
            
            // 本话进度
            if (c.currentPage && c.totalPages) {
                prompt += `本话进度：第 ${c.currentPage} 页 / 共 ${c.totalPages} 页\n`;
            }
            
            // 全书进度
            if (c.totalChapters) {
                prompt += `全书进度：第 ${(c.chapterIndex || 0) + 1} 话 / 共 ${c.totalChapters} 话\n`;
            }
            
            // 阅读模式
            if (c.readMode) {
                prompt += `阅读模式：${c.readMode === 'scroll' ? '条漫滚动' : '翻页'}\n`;
            }
            
            // 图片说明
            const pageCount = c.pageCache?.length || 1;
            if (pageCount > 1) {
                prompt += `\n[附带了当前页及前后页的漫画图像，共${pageCount}页]\n`;
            } else if (pageCount === 1) {
                prompt += `\n[附带了当前页的漫画图像]\n`;
            }
            
            prompt += `\n你们正看着这一页。`;
        }
        
        // ===== 播客/乙抓/音频 =====
        else if (c.type === 'audio' || c.type === 'podcast') {
            prompt += `正在听：《${c.title}》\n`;
            
            if (c.author) {
                prompt += `主播：${c.author}\n`;
            }
            if (c.category) {
                prompt += `类型：${c.category}\n`;
            }
            
            // 进度
            if (c.duration) {
                const cur = this.formatTime(c.currentTime || 0);
                const total = this.formatTime(c.duration);
                prompt += `进度：${cur} / ${total}\n`;
            }
            
            if (c.description) {
                prompt += `\n简介：${c.description.slice(0, 300)}\n`;
            }
            
            prompt += `\n音频正在播放中。`;
        }
        
        // ===== 网页（兜底） =====
        else if (c.type === 'webpage' && c.title) {
            prompt += `正在浏览：${c.title}\n`;
            
            if (c.content) {
                prompt += `\n页面内容：\n${c.content.slice(0, 1500)}\n`;
            }
        }
        
        // 无内容则返回空
        else {
            return '';
        }
        
        return prompt;
    },
    
    /**
     * 格式化时间（秒 → mm:ss 或 hh:mm:ss）
     */
    formatTime(seconds) {
        if (!seconds || seconds < 0) return '0:00';
        
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = Math.floor(seconds % 60);
        
        if (h > 0) {
            return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
        }
        return `${m}:${s.toString().padStart(2, '0')}`;
    },
    
    // ===== 平台搜索 =====
    
    async searchWithPlatform(query) {
        if (!query) return;
        
        const platform = this.platforms[this.currentPlatform];
        if (!platform) {
            console.warn('未知平台:', this.currentPlatform);
            return;
        }
        
        console.log('📺 搜索:', query, '平台:', platform.name);
        
        if (this.elements.urlInput) {
            this.elements.urlInput.value = query;
        }
        
        // 通过代理加载搜索页面
        const searchUrl = platform.searchUrl + encodeURIComponent(query);
        
        this.showLoading();
        this.currentUrl = searchUrl;
        
        const proxyUrl = `${this.config.workerProxy}/proxy?url=${encodeURIComponent(searchUrl)}`;
        
        if (this.elements.iframe) {
            this.elements.iframe.src = proxyUrl;
            this.elements.iframe.style.display = 'block';
        }
        
        this.addToHistory(searchUrl);
    },
    
    // YouTube API 搜索
    async searchYouTubeAPI(query) {
        this.showLoading();
        
        try {
            const apiUrl = `${this.config.workerProxy}/youtube/search?q=${encodeURIComponent(query)}&maxResults=15`;
            console.log('📺 YouTube API 搜索:', apiUrl);
            
            const response = await fetch(apiUrl);
            const data = await response.json();
            
            if (data.error) {
                console.error('📺 YouTube API 错误:', data.error);
                this.showError('搜索失败: ' + data.error);
                return;
            }
            
            if (!data.results || data.results.length === 0) {
                this.showYouTubeResults([]);
                return;
            }
            
            console.log('📺 YouTube 搜索结果:', data.results.length, '个');
            this.showYouTubeResults(data.results);
            
        } catch (e) {
            console.error('📺 YouTube 搜索出错:', e);
            this.showError('搜索出错: ' + e.message);
        }
    },
    
    // 显示 YouTube 搜索结果
    showYouTubeResults(results) {
        // 隐藏 loading
        if (this.elements.loading) this.elements.loading.style.display = 'none';
        
        // 隐藏其他内容
        if (this.elements.welcome) this.elements.welcome.style.display = 'none';
        if (this.elements.iframe) this.elements.iframe.style.display = 'none';
        if (this.elements.error) this.elements.error.style.display = 'none';
        
        const resultsContainer = document.getElementById('shared-screen-results');
        const resultsList = document.getElementById('results-list');
        
        if (!resultsContainer || !resultsList) {
            console.error('📺 找不到搜索结果容器');
            return;
        }
        
        // 清空并填充结果
        resultsList.innerHTML = '';
        
        if (results.length === 0) {
            resultsList.innerHTML = `
                <div class="results-empty">
                    <div class="results-empty-icon">🔍</div>
                    <div>未找到相关视频</div>
                </div>
            `;
        } else {
            results.forEach(item => {
                const div = document.createElement('div');
                div.className = 'result-item';
                div.innerHTML = `
                    <img class="result-thumbnail" src="${item.thumbnail}" alt="" loading="lazy" onerror="this.src='data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2280%22 height=%2245%22><rect fill=%22%23eee%22 width=%22100%%22 height=%22100%%22/><text x=%2250%%22 y=%2250%%22 text-anchor=%22middle%22 dy=%22.3em%22 fill=%22%23999%22 font-size=%2212%22>📺</text></svg>'">
                    <div class="result-info">
                        <div class="result-title">${this.escapeHtml(item.title)}</div>
                        <div class="result-channel">${this.escapeHtml(item.channel)}</div>
                    </div>
                `;
                div.addEventListener('click', () => {
                    this.playYouTubeVideo(item.videoId, item.title);
                });
                resultsList.appendChild(div);
            });
        }
        
        resultsContainer.style.display = 'flex';
        
        // 绑定关闭按钮
        const closeBtn = document.getElementById('results-close-btn');
        if (closeBtn) {
            closeBtn.onclick = () => this.hideYouTubeResults();
        }
    },
    
    // 隐藏搜索结果
    hideYouTubeResults() {
        const resultsContainer = document.getElementById('shared-screen-results');
        if (resultsContainer) {
            resultsContainer.style.display = 'none';
        }
        // 显示欢迎页或 iframe
        if (this.elements.iframe && this.elements.iframe.src) {
            this.elements.iframe.style.display = 'block';
        } else if (this.elements.welcome) {
            this.elements.welcome.style.display = 'flex';
        }
        if (typeof vibrate === 'function') vibrate();
    },
    
    // 显示 SearXNG 搜索结果
    showSearchResults(results, query) {
        // 隐藏 loading
        if (this.elements.loading) this.elements.loading.style.display = 'none';
        
        // 隐藏其他内容
        if (this.elements.welcome) this.elements.welcome.style.display = 'none';
        if (this.elements.iframe) this.elements.iframe.style.display = 'none';
        if (this.elements.error) this.elements.error.style.display = 'none';
        
        const resultsContainer = document.getElementById('shared-screen-results');
        const resultsList = document.getElementById('results-list');
        const resultsHeader = document.querySelector('.results-header span');
        
        if (!resultsContainer || !resultsList) {
            console.error('📺 找不到搜索结果容器');
            return;
        }
        
        // 更新标题
        if (resultsHeader) {
            resultsHeader.textContent = `"${query}" 的搜索结果`;
        }
        
        // 清空并填充结果
        resultsList.innerHTML = '';
        
        if (results.length === 0) {
            resultsList.innerHTML = `
                <div class="results-empty">
                    <div class="results-empty-icon">🔍</div>
                    <div>未找到相关结果</div>
                </div>
            `;
        } else {
            results.slice(0, 20).forEach(item => {
                const div = document.createElement('div');
                div.className = 'result-item search-result';
                
                // 获取网站图标
                let favicon = '';
                try {
                    const urlObj = new URL(item.url);
                    favicon = `https://www.google.com/s2/favicons?domain=${urlObj.hostname}&sz=32`;
                } catch (e) {}
                
                // 提取域名显示
                let domain = '';
                try {
                    domain = new URL(item.url).hostname;
                } catch (e) {}
                
                div.innerHTML = `
                    <div class="result-favicon">
                        <img src="${favicon}" alt="" onerror="this.style.display='none'">
                    </div>
                    <div class="result-info">
                        <div class="result-title">${this.escapeHtml(item.title)}</div>
                        <div class="result-url">${this.escapeHtml(domain)}</div>
                        <div class="result-content">${this.escapeHtml(item.content || '')}</div>
                    </div>
                `;
                
                div.addEventListener('click', () => {
                    this.openSearchResult(item.url, item.title);
                });
                
                resultsList.appendChild(div);
            });
        }
        
        resultsContainer.style.display = 'flex';
        
        // 绑定关闭按钮
        const closeBtn = document.getElementById('results-close-btn');
        if (closeBtn) {
            closeBtn.onclick = () => this.hideYouTubeResults();
        }
    },
    
    // 打开搜索结果
    openSearchResult(url, title) {
        console.log('📺 打开搜索结果:', url);
        
        // 隐藏搜索结果
        const resultsContainer = document.getElementById('shared-screen-results');
        if (resultsContainer) resultsContainer.style.display = 'none';
        
        // 通过 loadUrl 加载（会自动检测内容类型并处理）
        this.loadUrl(url);
        
        if (typeof vibrate === 'function') vibrate();
    },
    
    // 播放 YouTube 视频
    playYouTubeVideo(videoId, title) {
        console.log('📺 播放 YouTube 视频:', videoId, title);
        
        const embedUrl = `https://www.youtube.com/embed/${videoId}?autoplay=1`;
        
        // 隐藏搜索结果，显示 iframe
        const resultsContainer = document.getElementById('shared-screen-results');
        if (resultsContainer) resultsContainer.style.display = 'none';
        
        if (this.elements.welcome) this.elements.welcome.style.display = 'none';
        
        if (this.elements.iframe) {
            this.elements.iframe.src = embedUrl;
            this.elements.iframe.style.display = 'block';
        }
        
        // 更新输入框显示视频标题
        if (this.elements.urlInput) {
            this.elements.urlInput.value = title || videoId;
        }
        
        this.currentUrl = `https://www.youtube.com/watch?v=${videoId}`;
        this.currentVideoInfo = { videoId, title, platform: 'youtube' };
        this.addToHistory(this.currentUrl);
        
        if (typeof vibrate === 'function') vibrate();
    },
    
    // HTML 转义
    escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    },
    
    // 切换搜索平台
    setPlatform(platformKey) {
        if (!this.platforms[platformKey]) {
            console.warn('未知平台:', platformKey);
            return;
        }
        
        this.currentPlatform = platformKey;
        localStorage.setItem('shared-screen-platform', platformKey);
        
        // 更新平台按钮图标
        const platformBtn = document.getElementById('shared-platform-btn');
        if (platformBtn) {
            platformBtn.textContent = this.platforms[platformKey].icon;
        }
        
        // 关闭菜单
        this.closePlatformMenu();
        
        if (typeof vibrate === 'function') vibrate();
        console.log('📺 切换平台:', this.platforms[platformKey].name);
    },
    
    // 显示平台选择菜单
    showPlatformMenu() {
        let menu = document.getElementById('shared-platform-menu');
        if (!menu) {
            menu = this.createPlatformMenu();
        }
        
        // 更新选中状态
        menu.querySelectorAll('.platform-menu-item').forEach(item => {
            const key = item.getAttribute('data-platform');
            const checkmark = item.querySelector('.platform-checkmark');
            if (checkmark) {
                checkmark.style.display = key === this.currentPlatform ? 'block' : 'none';
            }
        });
        
        menu.style.display = 'block';
        
        // 点击外部关闭
        setTimeout(() => {
            document.addEventListener('click', this._closePlatformMenuHandler = (e) => {
                if (!menu.contains(e.target) && e.target.id !== 'shared-platform-btn') {
                    this.closePlatformMenu();
                }
            });
        }, 10);
    },
    
    closePlatformMenu() {
        const menu = document.getElementById('shared-platform-menu');
        if (menu) {
            menu.style.display = 'none';
        }
        if (this._closePlatformMenuHandler) {
            document.removeEventListener('click', this._closePlatformMenuHandler);
            this._closePlatformMenuHandler = null;
        }
    },
    
    createPlatformMenu() {
        const menu = document.createElement('div');
        menu.id = 'shared-platform-menu';
        menu.style.cssText = `
            position: absolute;
            top: 36px;
            right: 8px;
            background: white;
            border-radius: 10px;
            box-shadow: 0 4px 20px rgba(0,0,0,0.15);
            z-index: 1000;
            min-width: 160px;
            overflow: hidden;
            display: none;
        `;
        
        let html = `
            <div style="padding: 10px 12px; background: #f8f8f8; font-size: 12px; color: #666; border-bottom: 1px solid #eee;">
                选择搜索平台
            </div>
        `;
        
        for (const [key, platform] of Object.entries(this.platforms)) {
            const isSelected = key === this.currentPlatform;
            html += `
                <div class="platform-menu-item" data-platform="${key}" style="
                    padding: 12px 14px;
                    display: flex;
                    align-items: center;
                    cursor: pointer;
                    transition: background 0.15s;
                ">
                    <span style="font-size: 18px; margin-right: 10px;">${platform.icon}</span>
                    <span style="flex: 1; font-size: 14px;">${platform.name}</span>
                    <span class="platform-checkmark" style="color: #007aff; display: ${isSelected ? 'block' : 'none'};">✓</span>
                </div>
            `;
        }
        
        menu.innerHTML = html;
        
        // 绑定点击事件
        menu.querySelectorAll('.platform-menu-item').forEach(item => {
            item.addEventListener('click', () => {
                const key = item.getAttribute('data-platform');
                this.setPlatform(key);
            });
            item.addEventListener('mouseenter', () => {
                item.style.background = '#f5f5f5';
            });
            item.addEventListener('mouseleave', () => {
                item.style.background = '';
            });
        });
        
        // 添加到窗口
        this.elements.window.appendChild(menu);
        
        return menu;
    },
    
    getSharedContext() {
        if (!this.isOpen || !this.currentUrl) return null;
        
        const processed = this.processUrl(this.currentUrl);
        return {
            url: this.currentUrl,
            type: processed.type,
            platform: processed.platform || 'unknown',
            isSharing: true
        };
    },
    
    // ===== 私有方法 =====
    
    processUrl(url) {
        if (!url.match(/^https?:\/\//i)) {
            // 自动补全 https
            url = 'https://' + url;
        }
        
        // 如果已经是代理 URL，直接返回
        if (url.includes(this.config.workerProxy)) {
            return {
                type: 'proxy',
                platform: 'proxied',
                embedUrl: url,
                originalUrl: url
            };
        }
        
        // 晋江特殊处理（需要 proxy 代理）
        const jjwxcResult = this.processJjwxc(url);
        if (jjwxcResult) {
            return jjwxcResult;
        }
        
        for (const [platform, pattern] of Object.entries(this.urlPatterns)) {
            const match = url.match(pattern.match);
            if (match) {
                const embedUrl = pattern.transform(url, match);
                // 如果 transform 返回 null，使用代理方式
                if (embedUrl === null) {
                    return {
                        type: 'proxy',
                        platform: platform,
                        embedUrl: `${this.config.workerProxy}/proxy?url=${encodeURIComponent(url)}`,
                        originalUrl: url,
                        matchData: match  // 保留匹配数据用于获取元信息
                    };
                }
                return {
                    type: 'embed',
                    platform: platform,
                    embedUrl: embedUrl,
                    originalUrl: url,
                    matchData: match  // 保留匹配数据用于获取元信息
                };
            }
        }
        
        // 普通网页通过代理加载（解决 X-Frame-Options 和链接拦截问题）
        return {
            type: 'proxy',
            platform: 'webpage',
            embedUrl: `${this.config.workerProxy}/proxy?url=${encodeURIComponent(url)}`,
            originalUrl: url
        };
    },
    
    // 晋江文学城链接处理
    processJjwxc(url) {
        let match;
        let novelId, chapterId;
        
        // 1. PC 端链接: jjwxc.net/onebook.php?novelid=xxx&chapterid=xxx
        match = url.match(/jjwxc\.net\/onebook\.php\?novelid=(\d+)(?:&chapterid=(\d+))?/i);
        if (match) {
            novelId = match[1];
            chapterId = match[2];
        }
        
        // 2. 移动端链接: m.jjwxc.net/book2/xxx/xxx
        if (!novelId) {
            match = url.match(/m\.jjwxc\.net\/book2\/(\d+)(?:\/(\d+))?/i);
            if (match) {
                novelId = match[1];
                chapterId = match[2];
            }
        }
        
        // 3. 邀请链接: jjwxc.net/invite/...novelid=xxx
        if (!novelId) {
            match = url.match(/jjwxc\.net\/invite\/.*novelid=(\d+)/i);
            if (match) {
                novelId = match[1];
            }
        }
        
        // 如果匹配到晋江链接
        if (novelId) {
            const targetUrl = chapterId 
                ? `https://m.jjwxc.net/book2/${novelId}/${chapterId}`
                : `https://m.jjwxc.net/book2/${novelId}`;
            
            console.log('📺 晋江链接识别:', { novelId, chapterId, targetUrl });
            
            return {
                type: 'proxy',
                platform: 'jjwxc',
                embedUrl: `${this.config.workerProxy}/proxy?url=${encodeURIComponent(targetUrl)}`,
                originalUrl: url
            };
        }
        
        return null;
    },
    
    applyWindowState() {
        const w = this.elements.window;
        if (!w) return;
        
        const s = this.windowState;
        w.style.left = s.x + 'px';
        w.style.top = s.y + 'px';
        w.style.width = s.width + 'px';
        w.style.height = s.height + 'px';
    },
    
    showLoading() {
        if (this.elements.welcome) this.elements.welcome.style.display = 'none';
        if (this.elements.error) this.elements.error.style.display = 'none';
        if (this.elements.iframe) this.elements.iframe.style.display = 'none';
        if (this.elements.loading) this.elements.loading.style.display = 'flex';
    },
    
    showContent() {
        if (this.elements.loading) this.elements.loading.style.display = 'none';
        if (this.elements.welcome) this.elements.welcome.style.display = 'none';
        if (this.elements.error) this.elements.error.style.display = 'none';
        if (this.elements.iframe) this.elements.iframe.style.display = 'block';
    },
    
    showError(message) {
        if (this.elements.loading) this.elements.loading.style.display = 'none';
        if (this.elements.welcome) this.elements.welcome.style.display = 'none';
        if (this.elements.iframe) this.elements.iframe.style.display = 'none';
        if (this.elements.error) this.elements.error.style.display = 'flex';
        if (this.elements.errorDesc) this.elements.errorDesc.textContent = message || '该网站不允许被嵌入';
    },
    
    showWelcome() {
        if (this.elements.loading) this.elements.loading.style.display = 'none';
        if (this.elements.error) this.elements.error.style.display = 'none';
        if (this.elements.iframe) this.elements.iframe.style.display = 'none';
        if (this.elements.welcome) this.elements.welcome.style.display = 'flex';
    },
    
    addToHistory(url) {
        if (this.historyIndex < this.history.length - 1) {
            this.history = this.history.slice(0, this.historyIndex + 1);
        }
        this.history.push(url);
        this.historyIndex = this.history.length - 1;
        this.updateNavButtons();
    },
    
    goBack() {
        // 优先尝试 iframe 内部返回
        if (this.elements.iframe && this.elements.iframe.contentWindow) {
            try {
                this.elements.iframe.contentWindow.postMessage('goBack', '*');
                // 设置超时，如果 iframe 没响应则走外部历史
                this._backTimeout = setTimeout(() => {
                    this._fallbackGoBack();
                }, 300);
            } catch (e) {
                // 跨域错误，直接走外部历史
                this._fallbackGoBack();
            }
        } else {
            this._fallbackGoBack();
        }
    },
    
    _fallbackGoBack() {
        // 外部历史返回
        if (this.historyIndex > 0) {
            this.historyIndex--;
            const url = this.history[this.historyIndex];
            if (this.elements.urlInput) this.elements.urlInput.value = url;
            this.currentUrl = url;
            const processed = this.processUrl(url);
            if (this.elements.iframe) this.elements.iframe.src = processed.embedUrl;
            this.updateNavButtons();
        }
    },
    
    _handleIframeMessage(event) {
        if (!event.data || typeof event.data !== 'object') return;
        
        // 处理内部导航请求（来自代理页面的链接点击）
        if (event.data.type === 'shared-screen-navigate') {
            const url = event.data.url;
            console.log('📺 收到导航请求:', url);
            if (url) {
                this.loadUrl(url);
            }
            return;
        }
        
        // 处理外部打开请求（如 POST 表单）
        if (event.data.type === 'shared-screen-open-external') {
            const url = event.data.url;
            console.log('📺 在外部打开:', url);
            if (url) {
                window.open(url, '_blank');
            }
            return;
        }
        
        if (event.data.type === 'backResult') {
            // 清除超时
            if (this._backTimeout) {
                clearTimeout(this._backTimeout);
                this._backTimeout = null;
            }
            // 如果 iframe 内部没有历史，走外部历史
            if (!event.data.success) {
                this._fallbackGoBack();
            }
        }
    },
    
    goForward() {
        if (this.historyIndex < this.history.length - 1) {
            this.historyIndex++;
            const url = this.history[this.historyIndex];
            if (this.elements.urlInput) this.elements.urlInput.value = url;
            this.currentUrl = url;
            const processed = this.processUrl(url);
            if (this.elements.iframe) this.elements.iframe.src = processed.embedUrl;
            this.updateNavButtons();
        }
    },
    
    refresh() {
        if (this.elements.iframe && this.elements.iframe.src) {
            this.showLoading();
            this.elements.iframe.src = this.elements.iframe.src;
        }
    },
    
    updateNavButtons() {
        if (this.elements.backBtn) {
            this.elements.backBtn.classList.toggle('disabled', this.historyIndex <= 0);
        }
        if (this.elements.forwardBtn) {
            this.elements.forwardBtn.classList.toggle('disabled', this.historyIndex >= this.history.length - 1);
        }
    },
    
    openExternal() {
        if (this.currentUrl) {
            window.open(this.currentUrl, '_blank');
        }
    },
    
    // ===== 事件绑定 =====
    
    bindEvents() {
        this.elements.closeBtn?.addEventListener('click', () => this.close());
        this.elements.backBtn?.addEventListener('click', () => this.goBack());
        this.elements.forwardBtn?.addEventListener('click', () => this.goForward());
        this.elements.refreshBtn?.addEventListener('click', () => this.refresh());
        this.elements.openExternalBtn?.addEventListener('click', () => this.openExternal());
        
        // 平台切换按钮
        const platformBtn = document.getElementById('shared-platform-btn');
        if (platformBtn) {
            platformBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.showPlatformMenu();
                if (typeof vibrate === 'function') vibrate();
            });
        }
        
        // 视觉共享按钮
        const visionBtn = document.getElementById('shared-vision-btn');
        if (visionBtn) {
            visionBtn.addEventListener('click', () => this.toggleVisionShare());
        }
        
        this.elements.urlInput?.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                const value = e.target.value.trim();
                if (value) {
                    this.loadUrl(value);
                }
            }
        });
        
        if (this.elements.iframe) {
            this.elements.iframe.addEventListener('load', () => {
                this.showContent();
            });
            this.elements.iframe.addEventListener('error', () => {
                this.showError('加载失败');
            });
        }
        
        this.bindDrag();
        this.bindResize();
        
        this.elements.titlebar?.addEventListener('dblclick', (e) => {
            if (e.target.tagName !== 'INPUT' && !e.target.closest('button')) {
                this.toggleMaximize();
            }
        });
        
        // ===== 模式选择弹窗事件 =====
        this.bindModePickerEvents();
        
        // ===== 本地模式 App 点击事件 =====
        this.bindLocalAppEvents();
    },
    
    bindModePickerEvents() {
        const picker = document.getElementById('shared-mode-picker');
        if (!picker) return;
        
        // 模式选项点击
        const options = picker.querySelectorAll('.mode-option');
        options.forEach(opt => {
            opt.addEventListener('click', () => {
                const mode = opt.dataset.mode;
                if (mode) {
                    this.setMode(mode);
                    if (typeof vibrate === 'function') vibrate();
                }
            });
        });
        
        // 关闭按钮
        const closeBtn = picker.querySelector('.mode-picker-close');
        if (closeBtn) {
            closeBtn.addEventListener('click', () => {
                this.hideModePicker();
                if (typeof vibrate === 'function') vibrate();
            });
        }
        
        // 点击遮罩层关闭
        picker.addEventListener('click', (e) => {
            if (e.target === picker) {
                this.hideModePicker();
                if (typeof vibrate === 'function') vibrate();
            }
        });
    },
    
    bindLocalAppEvents() {
        const localHome = document.getElementById('shared-local-home');
        if (!localHome) return;
        
        const apps = localHome.querySelectorAll('.local-app-item');
        apps.forEach(app => {
            app.addEventListener('click', () => {
                const type = app.dataset.type;
                if (type) {
                    this.openLocalMediaPicker(type);
                    if (typeof vibrate === 'function') vibrate();
                }
            });
        });
        
        // 电视机关闭按钮
        const tvCloseBtn = document.getElementById('tv-close-btn');
        if (tvCloseBtn) {
            tvCloseBtn.addEventListener('click', () => {
                this.close();
                if (typeof vibrate === 'function') vibrate();
            });
        }
    },
    
    /**
     * 打开本地媒体文件选择器
     * @param {'music' | 'video' | 'novel' | 'manga'} type 
     */
    openLocalMediaPicker(type) {
        console.log('📂 打开本地文件选择器:', type);
        
        // 小说类型 -> 打开书架
        if (type === 'novel') {
            const localHome = document.getElementById('shared-local-home');
            if (localHome) localHome.style.display = 'none';
            
            if (window.NovelReader) {
                NovelReader.showShelf();
            }
            return;
        }
        
        // 视频类型 -> 打开视频架
        if (type === 'video') {
            const localHome = document.getElementById('shared-local-home');
            if (localHome) localHome.style.display = 'none';
            
            if (window.VideoPlayer) {
                VideoPlayer.showShelf();
            }
            return;
        }
        
        // 漫画类型 -> 打开漫画架
        if (type === 'manga') {
            const localHome = document.getElementById('shared-local-home');
            if (localHome) localHome.style.display = 'none';
            
            if (window.ComicReader) {
                ComicReader.showShelf();
            }
            return;
        }
        
        // 音乐类型 -> 打开音乐主页
        if (type === 'music') {
            const localHome = document.getElementById('shared-local-home');
            if (localHome) localHome.style.display = 'none';

            if (window.MusicPlayer) {
                MusicPlayer.enter();
            }
            return;
        }
    },
    
    bindDrag() {
        const titlebar = this.elements.titlebar;
        if (!titlebar) return;
        
        const self = this;
        
        const onMouseDown = (e) => {
            if (e.target.tagName === 'BUTTON' || 
                e.target.tagName === 'INPUT' ||
                e.target.closest('button') ||
                e.target.closest('input')) {
                return;
            }
            
            e.preventDefault();
            
            self.dragState = {
                startX: e.clientX || e.touches?.[0]?.clientX,
                startY: e.clientY || e.touches?.[0]?.clientY,
                startLeft: self.windowState.x,
                startTop: self.windowState.y
            };
            
            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', onMouseUp);
            document.addEventListener('touchmove', onMouseMove, { passive: false });
            document.addEventListener('touchend', onMouseUp);
        };
        
        const onMouseMove = (e) => {
            if (!self.dragState) return;
            e.preventDefault();
            
            const clientX = e.clientX || e.touches?.[0]?.clientX;
            const clientY = e.clientY || e.touches?.[0]?.clientY;
            
            const dx = clientX - self.dragState.startX;
            const dy = clientY - self.dragState.startY;
            
            self.windowState.x = self.dragState.startLeft + dx;
            self.windowState.y = self.dragState.startTop + dy;
            
            self.constrainPosition();
            self.applyWindowState();
        };
        
        const onMouseUp = () => {
            self.dragState = null;
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
            document.removeEventListener('touchmove', onMouseMove);
            document.removeEventListener('touchend', onMouseUp);
            self.saveState();
        };
        
        titlebar.addEventListener('mousedown', onMouseDown);
        titlebar.addEventListener('touchstart', onMouseDown, { passive: false });
    },
    
    bindResize() {
        const handles = this.elements.window?.querySelectorAll('.shared-resize-handle');
        if (!handles) return;
        
        const self = this;
        
        handles.forEach(handle => {
            const onMouseDown = (e) => {
                e.preventDefault();
                e.stopPropagation();
                
                const direction = handle.dataset.direction;
                
                self.resizeState = {
                    direction,
                    startX: e.clientX || e.touches?.[0]?.clientX,
                    startY: e.clientY || e.touches?.[0]?.clientY,
                    startWidth: self.windowState.width,
                    startHeight: self.windowState.height,
                    startLeft: self.windowState.x,
                    startTop: self.windowState.y
                };
                
                document.addEventListener('mousemove', onMouseMove);
                document.addEventListener('mouseup', onMouseUp);
                document.addEventListener('touchmove', onMouseMove, { passive: false });
                document.addEventListener('touchend', onMouseUp);
            };
            
            const onMouseMove = (e) => {
                if (!self.resizeState) return;
                e.preventDefault();
                
                const clientX = e.clientX || e.touches?.[0]?.clientX;
                const clientY = e.clientY || e.touches?.[0]?.clientY;
                
                const s = self.resizeState;
                const dx = clientX - s.startX;
                const dy = clientY - s.startY;
                const dir = s.direction;
                
                if (dir.includes('e')) {
                    self.windowState.width = Math.max(self.config.minWidth, s.startWidth + dx);
                }
                if (dir.includes('w')) {
                    const newWidth = s.startWidth - dx;
                    if (newWidth >= self.config.minWidth) {
                        self.windowState.width = newWidth;
                        self.windowState.x = s.startLeft + dx;
                    }
                }
                if (dir.includes('s')) {
                    self.windowState.height = Math.max(self.config.minHeight, s.startHeight + dy);
                }
                if (dir.includes('n')) {
                    const newHeight = s.startHeight - dy;
                    if (newHeight >= self.config.minHeight) {
                        self.windowState.height = newHeight;
                        self.windowState.y = s.startTop + dy;
                    }
                }
                
                self.constrainSize();
                self.constrainPosition();
                self.applyWindowState();
            };
            
            const onMouseUp = () => {
                self.resizeState = null;
                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
                document.removeEventListener('touchmove', onMouseMove);
                document.removeEventListener('touchend', onMouseUp);
                self.saveState();
            };
            
            handle.addEventListener('mousedown', onMouseDown);
            handle.addEventListener('touchstart', onMouseDown, { passive: false });
        });
    },
    
    constrainPosition() {
        const chatWindow = this.elements.chatWindow;
        if (!chatWindow) return;
        
        const bounds = chatWindow.getBoundingClientRect();
        const maxX = bounds.width - this.windowState.width - 5;
        const maxY = bounds.height - this.windowState.height - 5;
        
        this.windowState.x = Math.max(5, Math.min(this.windowState.x, maxX));
        this.windowState.y = Math.max(45, Math.min(this.windowState.y, maxY));
    },
    
    constrainSize() {
        const chatWindow = this.elements.chatWindow;
        if (!chatWindow) return;
        
        const bounds = chatWindow.getBoundingClientRect();
        const maxWidth = bounds.width * this.config.maxWidthPercent / 100;
        const maxHeight = bounds.height * this.config.maxHeightPercent / 100;
        
        this.windowState.width = Math.min(this.windowState.width, maxWidth);
        this.windowState.height = Math.min(this.windowState.height, maxHeight);
    },
    
    toggleMaximize() {
        if (this.windowState.isMaximized) {
            if (this.windowState.savedState) {
                this.windowState.x = this.windowState.savedState.x;
                this.windowState.y = this.windowState.savedState.y;
                this.windowState.width = this.windowState.savedState.width;
                this.windowState.height = this.windowState.savedState.height;
            }
            this.windowState.isMaximized = false;
        } else {
            this.windowState.savedState = {
                x: this.windowState.x,
                y: this.windowState.y,
                width: this.windowState.width,
                height: this.windowState.height
            };
            
            const chatWindow = this.elements.chatWindow;
            if (chatWindow) {
                const bounds = chatWindow.getBoundingClientRect();
                this.windowState.x = 5;
                this.windowState.y = 45;
                this.windowState.width = bounds.width - 10;
                this.windowState.height = bounds.height * 0.5;
            }
            this.windowState.isMaximized = true;
        }
        
        this.applyWindowState();
        this.saveState();
        
        if (typeof vibrate === 'function') vibrate();
    },
    
    saveState() {
        try {
            localStorage.setItem('shared_screen_state', JSON.stringify({
                windowState: this.windowState,
                history: this.history.slice(-20)
            }));
        } catch (e) {
            console.warn('保存共享屏幕状态失败:', e);
        }
    },
    
    loadState() {
        try {
            const saved = localStorage.getItem('shared_screen_state');
            if (saved) {
                const data = JSON.parse(saved);
                if (data.windowState) {
                    Object.assign(this.windowState, data.windowState);
                    this.windowState.isMaximized = false;
                }
                if (data.history) {
                    this.history = data.history;
                }
            }
        } catch (e) {
            console.warn('加载共享屏幕状态失败:', e);
        }
    },
    
    // ===== 视觉共享功能 =====
    
    async toggleVisionShare() {
        if (typeof vibrate === 'function') vibrate();
        
        if (this.isVisionSharing) {
            this.stopVisionShare();
        } else {
            await this.startVisionShare();
        }
    },
    
    async startVisionShare() {
        try {
            // 请求屏幕共享权限
            this.visionStream = await navigator.mediaDevices.getDisplayMedia({
                video: {
                    cursor: 'never',
                    displaySurface: 'browser'
                },
                audio: false
            });
            
            // 创建视频元素用于截帧
            this.visionVideo = document.createElement('video');
            this.visionVideo.srcObject = this.visionStream;
            this.visionVideo.muted = true;
            await this.visionVideo.play();
            
            this.isVisionSharing = true;
            this.updateVisionShareButton();
            
            // 监听停止事件（用户点击浏览器停止按钮）
            this.visionStream.getVideoTracks()[0].onended = () => {
                this.stopVisionShare();
            };
            
            console.log('视觉共享已开启');
        } catch (err) {
            console.warn('开启视觉共享失败:', err);
            this.isVisionSharing = false;
            this.updateVisionShareButton();
        }
    },
    
    stopVisionShare() {
        if (this.visionStream) {
            this.visionStream.getTracks().forEach(track => track.stop());
            this.visionStream = null;
        }
        if (this.visionVideo) {
            this.visionVideo.srcObject = null;
            this.visionVideo = null;
        }
        this.isVisionSharing = false;
        this.updateVisionShareButton();
        console.log('视觉共享已关闭');
    },
    
    captureFrame() {
        if (!this.isVisionSharing || !this.visionVideo) return null;
        
        try {
            const video = this.visionVideo;
            const canvas = document.createElement('canvas');
            
            // 固定输出 854×480
            canvas.width = 854;
            canvas.height = 480;
            
            const ctx = canvas.getContext('2d');
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            
            // 转为 JPEG base64, 质量 0.75
            return canvas.toDataURL('image/jpeg', 0.75);
        } catch (e) {
            console.warn('截帧失败:', e);
            return null;
        }
    },
    
    updateVisionShareButton() {
        const btn = document.getElementById('shared-vision-btn');
        if (!btn) return;
        
        if (this.isVisionSharing) {
            btn.classList.add('active');
            btn.title = '关闭视觉共享';
        } else {
            btn.classList.remove('active');
            btn.title = '开启视觉共享';
        }
    }
};

// ===========================================
// NovelReader - 小说阅读器
// ===========================================
const NovelReader = {
    // ===== 状态 =====
    currentNovel: null,       // 当前阅读的小说
    currentChapterIndex: 0,   // 当前章节索引
    chapters: [],             // 章节列表 [{ title, start, end }]
    settings: {               // 阅读器设置
        fontSize: 18,
        lineHeight: 1.8,
        padding: 16,
        bgType: 'color',      // 'color' | 'image'
        bgColor: '#ffffff',
        bgImage: '',
        textColor: '#333333',
        pageMode: 'scroll',   // 'scroll' | 'swipe' | 'tap' | 'button'
        spoilerGuard: false   // 防剧透：AI 只能读到屏幕可见的最后一个字符，严格不前瞻
    },
    
    // 翻页状态
    totalPages: 1,
    currentPage: 1,
    menuVisible: false,
    
    // DOM 缓存
    elements: {},
    
    // ===== 初始化 =====
    async init() {
        await this.waitForDB();
        this.cacheElements();
        await this.loadSettings();
        this.bindEvents();
        this.bindForwardEvents();
        console.log('📚 NovelReader 初始化完成');
    },
    
    async waitForDB() {
        if (window.AppDBReady) {
            await window.AppDBReady;
        }
    },
    
    cacheElements() {
        this.elements = {
            // 书架
            shelf: document.getElementById('novel-shelf'),
            shelfGrid: document.getElementById('novel-shelf-grid'),
            shelfEmpty: document.getElementById('novel-shelf-empty'),
            shelfBack: document.getElementById('novel-shelf-back'),
            addBtn: document.getElementById('novel-add-btn'),
            
            // 阅读器
            reader: document.getElementById('novel-reader'),
            content: document.getElementById('novel-reader-content'),
            pageButtons: document.getElementById('novel-page-buttons'),
            pagePrev: document.getElementById('novel-page-prev'),
            pageNext: document.getElementById('novel-page-next'),
            
            // 菜单
            menuTop: document.getElementById('novel-menu-top'),
            menuBottom: document.getElementById('novel-menu-bottom'),
            menuTitle: document.getElementById('novel-menu-title'),
            readerBack: document.getElementById('novel-reader-back'),
            tocBtn: document.getElementById('novel-toc-btn'),
            progress: document.getElementById('novel-progress'),
            progressText: document.getElementById('novel-progress-text'),
            settingsBtn: document.getElementById('novel-settings-btn'),
            
            // 弹窗
            addModal: document.getElementById('novel-add-modal'),
            tocModal: document.getElementById('novel-toc-modal'),
            tocList: document.getElementById('novel-toc-list'),
            settingsPanel: document.getElementById('novel-settings-panel'),
            contextMenu: document.getElementById('novel-context-menu'),
            
            // 添加弹窗表单
            coverUpload: document.getElementById('novel-cover-upload'),
            coverPreview: document.getElementById('novel-cover-preview'),
            coverInput: document.getElementById('novel-cover-input'),
            nameInput: document.getElementById('novel-name-input'),
            authorInput: document.getElementById('novel-author-input'),
            fileUpload: document.getElementById('novel-file-upload'),
            fileInput: document.getElementById('novel-file-input'),
            fileName: document.getElementById('novel-file-name'),
            
            // 设置滑块
            fontSizeSlider: document.getElementById('novel-font-size'),
            fontSizeValue: document.getElementById('font-size-value'),
            lineHeightSlider: document.getElementById('novel-line-height'),
            lineHeightValue: document.getElementById('line-height-value'),
            paddingSlider: document.getElementById('novel-padding'),
            paddingValue: document.getElementById('padding-value'),
            bgColorPreview: document.getElementById('bg-color-preview'),
            bgColorText: document.getElementById('bg-color-text'),
            bgColorInput: document.getElementById('bg-color-input'),
            bgImageUpload: document.getElementById('bg-image-upload'),
            bgImageInput: document.getElementById('bg-image-input'),
            bgImageClear: document.getElementById('bg-image-clear'),
            textColorPreview: document.getElementById('text-color-preview'),
            textColorText: document.getElementById('text-color-text'),
            textColorInput: document.getElementById('text-color-input'),
            
            // 评分系统
            rateBtn: document.getElementById('novel-rate-btn'),
            rateName: document.getElementById('novel-rate-name'),
            chapterRating: document.getElementById('novel-chapter-rating'),
            bookRating: document.getElementById('novel-book-rating'),
            ratingLoading: document.getElementById('novel-rating-loading'),
            
            // 划线批注
            selectionToolbar: document.getElementById('novel-selection-toolbar'),
            annotateModal: document.getElementById('novel-annotate-modal'),
            annotateQuote: document.getElementById('annotate-quote'),
            annotateInput: document.getElementById('annotate-input'),
            annotateColors: document.getElementById('annotate-colors'),
            annotationView: document.getElementById('novel-annotation-view'),
            
            // 选择模式
            selectBtn: document.getElementById('novel-select-btn'),
            selectModeTip: document.getElementById('novel-select-mode-tip'),
            selectModeBar: document.getElementById('novel-select-mode-bar'),
            actionSheet: document.getElementById('novel-action-sheet'),
            
            // AI弹幕
            commentBtn: document.getElementById('novel-comment-btn'),
            aiBubbles: document.getElementById('novel-ai-bubbles'),
            aiDanmaku: document.getElementById('novel-ai-danmaku')
        };
    },
    
    bindEvents() {
        // ===== 书架页面 =====
        this.elements.shelfBack?.addEventListener('click', () => {
            this.hideShelf();
            if (typeof vibrate === 'function') vibrate();
        });
        
        this.elements.addBtn?.addEventListener('click', () => {
            this.showAddModal();
            if (typeof vibrate === 'function') vibrate();
        });
        
        // ===== 添加弹窗 =====
        this.elements.coverPreview?.addEventListener('click', () => {
            this.elements.coverInput?.click();
        });
        
        this.elements.coverInput?.addEventListener('change', (e) => {
            this.handleCoverUpload(e.target.files);
        });
        
        this.elements.fileUpload?.addEventListener('click', () => {
            this.elements.fileInput?.click();
        });
        
        this.elements.fileInput?.addEventListener('change', (e) => {
            this.handleFileSelect(e.target.files);
        });
        
        document.getElementById('novel-add-close')?.addEventListener('click', () => {
            this.hideAddModal();
            if (typeof vibrate === 'function') vibrate();
        });
        
        document.getElementById('novel-add-cancel')?.addEventListener('click', () => {
            this.hideAddModal();
            if (typeof vibrate === 'function') vibrate();
        });
        
        document.getElementById('novel-add-confirm')?.addEventListener('click', () => {
            this.confirmAddNovel();
            if (typeof vibrate === 'function') vibrate();
        });
        
        // 点击弹窗外部关闭
        this.elements.addModal?.addEventListener('click', (e) => {
            if (e.target === this.elements.addModal) {
                this.hideAddModal();
            }
        });
        
        // ===== 阅读器 =====
        this.elements.content?.addEventListener('click', (e) => {
            this.handleContentClick(e);
        });
        
        this.elements.readerBack?.addEventListener('click', () => {
            this.backToShelf();
            if (typeof vibrate === 'function') vibrate();
        });
        
        this.elements.tocBtn?.addEventListener('click', () => {
            this.showTocModal();
            if (typeof vibrate === 'function') vibrate();
        });
        
        this.elements.settingsBtn?.addEventListener('click', () => {
            this.showSettingsPanel();
            if (typeof vibrate === 'function') vibrate();
        });
        
        // 进度条
        this.elements.progress?.addEventListener('input', (e) => {
            this.handleProgressChange(e.target.value);
        });
        
        // 翻页按钮
        this.elements.pagePrev?.addEventListener('click', () => {
            this.prevPage();
            if (typeof vibrate === 'function') vibrate();
        });
        
        this.elements.pageNext?.addEventListener('click', () => {
            this.nextPage();
            if (typeof vibrate === 'function') vibrate();
        });
        
        // ===== 目录弹窗 =====
        document.getElementById('novel-toc-close')?.addEventListener('click', () => {
            this.hideTocModal();
            if (typeof vibrate === 'function') vibrate();
        });
        
        this.elements.tocModal?.addEventListener('click', (e) => {
            if (e.target === this.elements.tocModal) {
                this.hideTocModal();
            }
        });
        
        // ===== 设置面板 =====
        document.getElementById('novel-settings-close')?.addEventListener('click', () => {
            this.hideSettingsPanel();
            if (typeof vibrate === 'function') vibrate();
        });
        
        this.elements.settingsPanel?.addEventListener('click', (e) => {
            if (e.target === this.elements.settingsPanel) {
                this.hideSettingsPanel();
            }
        });
        
        // 设置滑块事件
        this.bindSettingsEvents();
        
        // ===== 长按菜单 =====
        this.elements.contextMenu?.querySelectorAll('.context-menu-item').forEach(item => {
            item.addEventListener('click', () => {
                this.handleContextAction(item.dataset.action);
                if (typeof vibrate === 'function') vibrate();
            });
        });
        
        // 点击其他区域关闭菜单
        document.addEventListener('click', (e) => {
            if (!e.target.closest('.novel-context-menu') && !e.target.closest('.novel-book-card')) {
                this.hideContextMenu();
            }
        });
        
        // ===== 删书确认弹窗 =====
        document.getElementById('delete-reject-btn')?.addEventListener('click', () => {
            this.confirmDelete(false);
            if (typeof vibrate === 'function') vibrate();
        });
        
        document.getElementById('delete-accept-btn')?.addEventListener('click', () => {
            this.confirmDelete(true);
            if (typeof vibrate === 'function') vibrate();
        });
        
        // ===== 评分系统 =====
        this.elements.rateBtn?.addEventListener('click', () => {
            this.requestChapterRating();
            if (typeof vibrate === 'function') vibrate();
        });
        
        document.getElementById('chapter-rating-close')?.addEventListener('click', () => {
            this.hideChapterRating();
            if (typeof vibrate === 'function') vibrate();
        });
        
        document.getElementById('rating-close-btn')?.addEventListener('click', () => {
            this.hideChapterRating();
            if (typeof vibrate === 'function') vibrate();
        });
        
        document.getElementById('rating-next-btn')?.addEventListener('click', () => {
            this.hideChapterRating();
            this.nextChapter();
            if (typeof vibrate === 'function') vibrate();
        });
        
        document.getElementById('book-rating-close')?.addEventListener('click', () => {
            this.hideBookRating();
            if (typeof vibrate === 'function') vibrate();
        });
        
        document.getElementById('book-rating-close-btn')?.addEventListener('click', () => {
            this.hideBookRating();
            if (typeof vibrate === 'function') vibrate();
        });
        
        // 点击弹窗外部关闭
        this.elements.chapterRating?.addEventListener('click', (e) => {
            if (e.target === this.elements.chapterRating) {
                this.hideChapterRating();
            }
        });
        
        this.elements.bookRating?.addEventListener('click', (e) => {
            if (e.target === this.elements.bookRating) {
                this.hideBookRating();
            }
        });
        
        // 滚动时更新AI内容（节流）+ 自动加载下一章
        let scrollTimer;
        this.elements.content?.addEventListener('scroll', () => {
            clearTimeout(scrollTimer);
            scrollTimer = setTimeout(() => {
                this.updateAIContent();
                
                // 上下滚动模式：检测是否滚到底部，自动追加下一章
                if (this.settings.pageMode === 'scroll') {
                    const el = this.elements.content;
                    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 100) {
                        this.appendNextChapter();
                    }
                }
            }, 200);
        });
        
        // ===== 划线批注系统 =====
        // PC端：鼠标选中后自动显示工具栏
        this.elements.content?.addEventListener('mouseup', (e) => {
            // 只在非选择模式下自动弹出（PC端）
            if (!this._selectMode && !('ontouchstart' in window)) {
                setTimeout(() => this.handleTextSelection(e), 10);
            }
        });
        
        // 移动端：使用选择模式按钮
        this.elements.selectBtn?.addEventListener('click', () => {
            this.enterSelectMode();
            if (typeof vibrate === 'function') vibrate();
        });
        
        // 选择模式取消
        document.getElementById('select-mode-cancel')?.addEventListener('click', () => {
            this.exitSelectMode();
            if (typeof vibrate === 'function') vibrate();
        });
        
        // 选择模式确认
        document.getElementById('select-mode-confirm')?.addEventListener('click', () => {
            this.confirmSelection();
            if (typeof vibrate === 'function') vibrate();
        });
        
        // 操作选项弹窗按钮
        this.elements.actionSheet?.querySelectorAll('.action-sheet-options button').forEach(btn => {
            btn.addEventListener('click', () => {
                this.handleSelectionAction(btn.dataset.action);
                this.hideActionSheet();
                if (typeof vibrate === 'function') vibrate();
            });
        });
        
        // 操作选项弹窗取消
        document.getElementById('action-sheet-cancel')?.addEventListener('click', () => {
            this.hideActionSheet();
            if (typeof vibrate === 'function') vibrate();
        });
        
        // 点击遮罩关闭
        this.elements.actionSheet?.addEventListener('click', (e) => {
            if (e.target === this.elements.actionSheet) {
                this.hideActionSheet();
            }
        });
        
        // 选中操作栏按钮（PC端用）
        this.elements.selectionToolbar?.querySelectorAll('button').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.handleSelectionAction(btn.dataset.action);
                if (typeof vibrate === 'function') vibrate();
            });
        });
        
        // 批注弹窗
        document.getElementById('annotate-close')?.addEventListener('click', () => {
            this.hideAnnotateModal();
            if (typeof vibrate === 'function') vibrate();
        });
        
        document.getElementById('annotate-cancel')?.addEventListener('click', () => {
            this.hideAnnotateModal();
            if (typeof vibrate === 'function') vibrate();
        });
        
        document.getElementById('annotate-save')?.addEventListener('click', () => {
            this.saveAnnotation();
            if (typeof vibrate === 'function') vibrate();
        });
        
        // 批注颜色选择
        this.elements.annotateColors?.querySelectorAll('.color-option').forEach(opt => {
            opt.addEventListener('click', () => {
                this.elements.annotateColors.querySelectorAll('.color-option').forEach(o => o.classList.remove('active'));
                opt.classList.add('active');
                this._currentAnnotateColor = opt.dataset.color;
                if (typeof vibrate === 'function') vibrate();
            });
        });
        
        // 批注查看弹窗
        document.getElementById('annotation-view-close')?.addEventListener('click', () => {
            this.hideAnnotationView();
            if (typeof vibrate === 'function') vibrate();
        });
        
        document.getElementById('annotation-delete')?.addEventListener('click', () => {
            this.deleteAnnotation();
            if (typeof vibrate === 'function') vibrate();
        });
        
        this.elements.annotateModal?.addEventListener('click', (e) => {
            if (e.target === this.elements.annotateModal) {
                this.hideAnnotateModal();
            }
        });
        
        this.elements.annotationView?.addEventListener('click', (e) => {
            if (e.target === this.elements.annotationView) {
                this.hideAnnotationView();
            }
        });
        
        // AI吐槽查看弹窗
        document.getElementById('ai-comment-view-close')?.addEventListener('click', () => {
            this.hideAICommentView();
            if (typeof vibrate === 'function') vibrate();
        });
        
        document.getElementById('ai-comment-delete')?.addEventListener('click', () => {
            this.deleteAIComment();
            if (typeof vibrate === 'function') vibrate();
        });
        
        document.getElementById('ai-comment-view')?.addEventListener('click', (e) => {
            if (e.target.id === 'ai-comment-view') {
                this.hideAICommentView();
            }
        });
        
        // ===== AI弹幕吐槽 =====
        this.elements.commentBtn?.addEventListener('click', () => {
            this.requestAIComment();
            if (typeof vibrate === 'function') vibrate();
        });
        
        // 点击其他区域关闭选中工具栏
        document.addEventListener('mousedown', (e) => {
            if (!e.target.closest('.novel-selection-toolbar') && !e.target.closest('.novel-reader-content')) {
                this.hideSelectionToolbar();
            }
        });
    },
    
    bindSettingsEvents() {
        // 字体大小
        this.elements.fontSizeSlider?.addEventListener('input', (e) => {
            const value = parseInt(e.target.value);
            this.settings.fontSize = value;
            this.elements.fontSizeValue.textContent = value;
            this.applySettings();
        });
        
        this.elements.fontSizeSlider?.addEventListener('change', () => this.saveSettings());
        
        // 行距
        this.elements.lineHeightSlider?.addEventListener('input', (e) => {
            const value = parseInt(e.target.value) / 10;
            this.settings.lineHeight = value;
            this.elements.lineHeightValue.textContent = value.toFixed(1);
            this.applySettings();
        });
        
        this.elements.lineHeightSlider?.addEventListener('change', () => this.saveSettings());
        
        // 边距
        this.elements.paddingSlider?.addEventListener('input', (e) => {
            const value = parseInt(e.target.value);
            this.settings.padding = value;
            this.elements.paddingValue.textContent = value;
            this.applySettings();
        });
        
        this.elements.paddingSlider?.addEventListener('change', () => this.saveSettings());
        
        // 背景Tab切换
        document.querySelectorAll('.setting-tab').forEach(tab => {
            tab.addEventListener('click', () => {
                document.querySelectorAll('.setting-tab').forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                
                const tabName = tab.dataset.tab;
                document.getElementById('bg-color-tab').style.display = tabName === 'color' ? '' : 'none';
                document.getElementById('bg-image-tab').style.display = tabName === 'image' ? '' : 'none';
                
                if (typeof vibrate === 'function') vibrate();
            });
        });
        
        // 背景颜色
        this.elements.bgColorInput?.addEventListener('input', (e) => {
            const color = e.target.value;
            this.settings.bgColor = color;
            this.settings.bgType = 'color';
            this.elements.bgColorText.value = color;
            this.elements.bgColorPreview.style.background = color;
            this.applySettings();
        });
        
        this.elements.bgColorInput?.addEventListener('change', () => this.saveSettings());
        
        this.elements.bgColorText?.addEventListener('change', (e) => {
            const color = e.target.value;
            if (/^#[0-9a-f]{6}$/i.test(color)) {
                this.settings.bgColor = color;
                this.settings.bgType = 'color';
                this.elements.bgColorInput.value = color;
                this.elements.bgColorPreview.style.background = color;
                this.applySettings();
                this.saveSettings();
            }
        });
        
        // 颜色预设
        document.querySelectorAll('.color-preset').forEach(preset => {
            preset.addEventListener('click', () => {
                const color = preset.dataset.color;
                this.settings.bgColor = color;
                this.settings.bgType = 'color';
                this.elements.bgColorInput.value = color;
                this.elements.bgColorText.value = color;
                this.elements.bgColorPreview.style.background = color;
                this.applySettings();
                this.saveSettings();
                if (typeof vibrate === 'function') vibrate();
            });
        });
        
        // 背景图片
        this.elements.bgImageUpload?.addEventListener('click', () => {
            this.elements.bgImageInput?.click();
        });
        
        this.elements.bgImageInput?.addEventListener('change', (e) => {
            this.handleBgImageUpload(e.target.files);
        });
        
        this.elements.bgImageClear?.addEventListener('click', () => {
            this.settings.bgImage = '';
            this.settings.bgType = 'color';
            this.elements.bgImageClear.style.display = 'none';
            this.applySettings();
            this.saveSettings();
            if (typeof vibrate === 'function') vibrate();
        });
        
        // 字体颜色
        this.elements.textColorInput?.addEventListener('input', (e) => {
            const color = e.target.value;
            this.settings.textColor = color;
            this.elements.textColorText.value = color;
            this.elements.textColorPreview.style.background = color;
            this.applySettings();
        });
        
        this.elements.textColorInput?.addEventListener('change', () => this.saveSettings());
        
        this.elements.textColorText?.addEventListener('change', (e) => {
            const color = e.target.value;
            if (/^#[0-9a-f]{6}$/i.test(color)) {
                this.settings.textColor = color;
                this.elements.textColorInput.value = color;
                this.elements.textColorPreview.style.background = color;
                this.applySettings();
                this.saveSettings();
            }
        });
        
        // 翻页模式
        document.querySelectorAll('input[name="pageMode"]').forEach(radio => {
            radio.addEventListener('change', (e) => {
                this.settings.pageMode = e.target.value;
                this.applyPageMode();
                this.saveSettings();
                if (typeof vibrate === 'function') vibrate();
            });
        });
        
        // 弹幕模式开关
        const danmakuToggle = document.getElementById('novel-danmaku-toggle');
        if (danmakuToggle) {
            // 加载保存的设置
            danmakuToggle.checked = localStorage.getItem('novel-danmaku-mode') === 'true';
            
            danmakuToggle.addEventListener('change', () => {
                localStorage.setItem('novel-danmaku-mode', danmakuToggle.checked ? 'true' : 'false');
                if (typeof vibrate === 'function') vibrate();
            });
        }

        // 防剧透模式开关
        const spoilerToggle = document.getElementById('novel-spoiler-toggle');
        if (spoilerToggle) {
            spoilerToggle.checked = !!this.settings.spoilerGuard;
            spoilerToggle.addEventListener('change', () => {
                this.settings.spoilerGuard = spoilerToggle.checked;
                this.saveSettings();
                this.updateAIContent();
                if (typeof vibrate === 'function') vibrate();
            });
        }
    },
    
    // ===== 设置存储 =====
    async loadSettings() {
        try {
            const saved = await AppDB.novelSettings.get('readerSettings');
            if (saved && saved.value) {
                Object.assign(this.settings, saved.value);
            }
            this.syncSettingsUI();
        } catch (e) {
            console.warn('📚 加载设置失败:', e);
        }
    },
    
    async saveSettings() {
        try {
            await AppDB.novelSettings.put({
                key: 'readerSettings',
                value: { ...this.settings }
            });
        } catch (e) {
            console.warn('📚 保存设置失败:', e);
        }
    },
    
    syncSettingsUI() {
        const { fontSize, lineHeight, padding, bgColor, bgImage, textColor, pageMode } = this.settings;
        
        if (this.elements.fontSizeSlider) {
            this.elements.fontSizeSlider.value = fontSize;
            this.elements.fontSizeValue.textContent = fontSize;
        }
        
        if (this.elements.lineHeightSlider) {
            this.elements.lineHeightSlider.value = lineHeight * 10;
            this.elements.lineHeightValue.textContent = lineHeight.toFixed(1);
        }
        
        if (this.elements.paddingSlider) {
            this.elements.paddingSlider.value = padding;
            this.elements.paddingValue.textContent = padding;
        }
        
        if (this.elements.bgColorInput) {
            this.elements.bgColorInput.value = bgColor;
            this.elements.bgColorText.value = bgColor;
            this.elements.bgColorPreview.style.background = bgColor;
        }
        
        if (this.elements.textColorInput) {
            this.elements.textColorInput.value = textColor;
            this.elements.textColorText.value = textColor;
            this.elements.textColorPreview.style.background = textColor;
        }
        
        if (bgImage) {
            this.elements.bgImageClear.style.display = '';
        }
        
        document.querySelector(`input[name="pageMode"][value="${pageMode}"]`)?.click();

        const spoilerToggle = document.getElementById('novel-spoiler-toggle');
        if (spoilerToggle) spoilerToggle.checked = !!this.settings.spoilerGuard;
    },
    
    applySettings() {
        const content = this.elements.content;
        if (!content) return;
        
        content.style.fontSize = `${this.settings.fontSize}px`;
        content.style.lineHeight = this.settings.lineHeight;
        content.style.padding = `${this.settings.padding}px`;
        content.style.color = this.settings.textColor;
        
        if (this.settings.bgType === 'image' && this.settings.bgImage) {
            content.style.background = `url(${this.settings.bgImage}) center/cover`;
        } else {
            content.style.background = this.settings.bgColor;
        }
    },
    
    applyPageMode() {
        const mode = this.settings.pageMode;
        const content = this.elements.content;
        const buttons = this.elements.pageButtons;
        
        // 重置状态
        content?.classList.remove('horizontal-mode');
        if (buttons) buttons.style.display = 'none';
        
        switch (mode) {
            case 'scroll':
                // 默认上下滚动，无需特殊处理
                break;
            case 'swipe':
                // 左右滑动模式
                content?.classList.add('horizontal-mode');
                this.calculatePages();
                break;
            case 'tap':
                // 点击翻页模式
                content?.classList.add('horizontal-mode');
                this.calculatePages();
                break;
            case 'button':
                // 按钮翻页
                content?.classList.add('horizontal-mode');
                if (buttons) buttons.style.display = 'flex';
                this.calculatePages();
                break;
        }
    },
    
    // ===== 书架管理 =====
    async showShelf() {
        this.elements.shelf.style.display = 'flex';
        await this.loadShelf();
    },
    
    hideShelf() {
        this.elements.shelf.style.display = 'none';
        // 返回到本地模式主页
        const localHome = document.getElementById('shared-local-home');
        if (localHome) localHome.style.display = 'flex';
    },
    
    async loadShelf() {
        try {
            const novels = await AppDB.novels.orderBy('lastReadTime').reverse().toArray();
            
            if (novels.length === 0) {
                this.elements.shelfGrid.style.display = 'none';
                this.elements.shelfEmpty.style.display = 'flex';
            } else {
                this.elements.shelfGrid.style.display = 'grid';
                this.elements.shelfEmpty.style.display = 'none';
                this.renderShelf(novels);
            }
        } catch (e) {
            console.error('📚 加载书架失败:', e);
        }
    },
    
    renderShelf(novels) {
        this.elements.shelfGrid.innerHTML = novels.map(novel => `
            <div class="novel-book-card" data-id="${novel.id}">
                <div class="novel-book-cover">
                    ${novel.cover 
                        ? `<img src="${novel.cover}" alt="${novel.name}">`
                        : `<span class="cover-text">${novel.name.charAt(0)}</span>`
                    }
                </div>
                <div class="novel-book-name">${novel.name}</div>
            </div>
        `).join('');
        
        // 绑定点击事件
        this.elements.shelfGrid.querySelectorAll('.novel-book-card').forEach(card => {
            // 单击打开
            card.addEventListener('click', () => {
                const id = parseInt(card.dataset.id);
                this.openNovel(id);
                if (typeof vibrate === 'function') vibrate();
            });
            
            // 长按显示菜单
            let pressTimer;
            card.addEventListener('touchstart', (e) => {
                pressTimer = setTimeout(() => {
                    this.showContextMenu(parseInt(card.dataset.id), e);
                }, 500);
            });
            card.addEventListener('touchend', () => clearTimeout(pressTimer));
            card.addEventListener('touchmove', () => clearTimeout(pressTimer));
            
            // 右键显示菜单
            card.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                this.showContextMenu(parseInt(card.dataset.id), e);
            });
        });
    },
    
    // ===== 添加小说 =====
    showAddModal() {
        this.resetAddForm();
        this.elements.addModal.style.display = 'flex';
    },
    
    hideAddModal() {
        this.elements.addModal.style.display = 'none';
    },
    
    resetAddForm() {
        this._coverData = null;
        this._fileContent = null;
        
        this.elements.coverPreview.innerHTML = `
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                <rect x="3" y="3" width="18" height="18" rx="2"/>
                <circle cx="8.5" cy="8.5" r="1.5"/>
                <polyline points="21 15 16 10 5 21"/>
            </svg>
            <span>点击上传封面</span>
            <span class="optional">(可选)</span>
        `;
        
        this.elements.nameInput.value = '';
        this.elements.authorInput.value = '';
        this.elements.fileName.textContent = '点击选择TXT文件';
        this.elements.fileUpload.classList.remove('has-file');
    },
    
    handleCoverUpload(files) {
        if (!files || files.length === 0) return;
        
        const file = files[0];
        const reader = new FileReader();
        
        reader.onload = (e) => {
            this._coverData = e.target.result;
            this.elements.coverPreview.innerHTML = `<img src="${this._coverData}">`;
        };
        
        reader.readAsDataURL(file);
    },
    
    handleFileSelect(files) {
        if (!files || files.length === 0) return;
        
        const file = files[0];
        this.elements.fileName.textContent = file.name;
        this.elements.fileUpload.classList.add('has-file');
        
        // 读取文件为 ArrayBuffer，自动检测编码后解码
        const reader = new FileReader();
        reader.onload = (e) => {
            const buffer = e.target.result;
            const uint8 = new Uint8Array(buffer);
            
            let text = '';
            
            // 1. 检测 BOM 头
            if (uint8[0] === 0xFF && uint8[1] === 0xFE) {
                // UTF-16 LE
                text = new TextDecoder('utf-16le').decode(buffer);
            } else if (uint8[0] === 0xFE && uint8[1] === 0xFF) {
                // UTF-16 BE
                text = new TextDecoder('utf-16be').decode(buffer);
            } else if (uint8[0] === 0xEF && uint8[1] === 0xBB && uint8[2] === 0xBF) {
                // UTF-8 BOM
                text = new TextDecoder('utf-8').decode(buffer);
            } else {
                // 2. 无 BOM，尝试 UTF-8 严格模式解码
                try {
                    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
                } catch {
                    // 3. UTF-8 解码失败，回退到 GB18030（兼容 GBK/GB2312）
                    try {
                        text = new TextDecoder('gb18030').decode(buffer);
                    } catch {
                        // 4. 最终回退：UTF-8 宽松模式（替换无效字符为 �）
                        text = new TextDecoder('utf-8').decode(buffer);
                    }
                }
            }
            
            this._fileContent = text;
            
            // 自动填充书名（不含扩展名）
            if (!this.elements.nameInput.value) {
                this.elements.nameInput.value = file.name.replace(/\.txt$/i, '');
            }
        };
        reader.readAsArrayBuffer(file);
    },
    
    async confirmAddNovel() {
        const name = this.elements.nameInput.value.trim();
        const author = this.elements.authorInput.value.trim();
        const content = this._fileContent;
        
        if (!name) {
            alert('请输入书名');
            return;
        }
        
        if (!content) {
            alert('请选择小说文件');
            return;
        }
        
        // 解析章节
        const chapters = this.parseChapters(content);
        const novelId = Date.now();
        
        let coverUrl = this._coverData || '';
        
        const novel = {
            id: novelId,
            name,
            author: author || '佚名',
            cover: coverUrl,
            content,
            chapters,
            addTime: Date.now(),
            lastReadTime: Date.now(),
            lastChapterIndex: 0,
            lastScrollTop: 0,
            lastPage: 1
        };
        
        try {
            await AppDB.novels.put(novel);
            this.hideAddModal();
            await this.loadShelf();
            console.log('📚 添加小说成功:', name);
        } catch (e) {
            console.error('📚 添加小说失败:', e);
            alert('添加失败，请重试');
        }
    },
    
    parseChapters(content) {
        // 多模式章节匹配
        const patterns = [
            /^[\s　]*(第[零一二三四五六七八九十百千万\d]+[章节回卷篇部集]).*/gm,  // 第X章
            /^[\s　]*(章节[零一二三四五六七八九十百千万\d]+).*/gm,               // 章节1、章节一
            /^[\s　]*(Chapter\s*\d+).*/gim,                                       // Chapter 1
            /^[\s　]*(序章|序言|楔子|引子|番外|尾声|后记|终章|prologue|epilogue).*/gim, // 特殊章节
            /^[\s　]*(\d{1,4}[、.．\s]\s*\S{2,}).*/gm,                           // 1、标题 / 1.标题 / 1 标题
            /^[\s　]*(\d{1,4})[\s　]*$/gm,                                        // 纯数字行 1 2 3
            /^[\s　]*([(（][一二三四五六七八九十百]+[)）]).*/gm                     // （一）
        ];
        
        // 收集所有匹配结果
        const allMatches = [];
        for (const regex of patterns) {
            let match;
            while ((match = regex.exec(content)) !== null) {
                allMatches.push({
                    title: match[0].trim().substring(0, 50), // 限制标题长度
                    start: match.index
                });
            }
        }
        
        // 按位置排序并去重（相近位置只保留第一个）
        allMatches.sort((a, b) => a.start - b.start);
        const chapters = [];
        for (const m of allMatches) {
            if (chapters.length === 0 || m.start - chapters[chapters.length - 1].start > 500) {
                chapters.push(m);
            }
        }
        
        // 设置每章的结束位置
        for (let i = 0; i < chapters.length; i++) {
            chapters[i].end = i < chapters.length - 1 ? chapters[i + 1].start : content.length;
        }
        
        // 如果没有找到章节，按2500字分段
        if (chapters.length === 0) {
            const chunkSize = 2500;
            const totalChunks = Math.ceil(content.length / chunkSize);
            for (let i = 0; i < totalChunks; i++) {
                chapters.push({
                    title: `第${i + 1}节`,
                    start: i * chunkSize,
                    end: Math.min((i + 1) * chunkSize, content.length)
                });
            }
        }
        
        console.log(`📚 章节解析完成: ${chapters.length}章`);
        return chapters;
    },
    
    // ===== 阅读器 =====
    async openNovel(id) {
        try {
            const novel = await AppDB.novels.get(id);
            if (!novel) {
                alert('找不到该小说');
                return;
            }
            
            this.currentNovel = novel;
            this.chapters = novel.chapters || [];
            this.currentChapterIndex = novel.lastChapterIndex || 0;
            
            // 隐藏书架，显示阅读器
            this.elements.shelf.style.display = 'none';
            this.elements.reader.style.display = 'flex';
            
            // 加载章节内容
            this.loadChapter(this.currentChapterIndex);
            
            // 恢复阅读进度
            setTimeout(() => {
                if (this.settings.pageMode === 'scroll') {
                    this.elements.content.scrollTop = novel.lastScrollTop || 0;
                } else {
                    this.currentPage = novel.lastPage || 1;
                    this.goToPage(this.currentPage);
                }
            }, 100);
            
            // 应用设置
            this.applySettings();
            this.applyPageMode();
            
            // 更新评分按钮名称
            this.updateRateName();
            
            // 更新最后阅读时间
            await AppDB.novels.update(id, { lastReadTime: Date.now() });
            
        } catch (e) {
            console.error('📚 打开小说失败:', e);
        }
    },
    
    loadChapter(index) {
        if (!this.currentNovel || !this.chapters[index]) return;
        
        const chapter = this.chapters[index];
        const content = this.currentNovel.content.substring(chapter.start, chapter.end);
        
        this.currentChapterIndex = index;
        this.elements.content.textContent = content;
        this.elements.menuTitle.textContent = `${this.currentNovel.name}·${chapter.title}`;
        
        // 更新进度
        this.updateProgress();
        
        // 如果是分页模式，重新计算页数
        if (this.settings.pageMode !== 'scroll') {
            this.calculatePages();
            this.currentPage = 1;
            this.goToPage(1);
        }
        
        // 更新AI可见内容
        this.updateAIContent();
        
        // 渲染高亮批注
        this.renderAnnotations();
        
        // 加载已有的AI吐槽
        this.loadSavedComments();
        
        // 检查是否到达最后一章（自动触发全书评分提示）
        if (index === this.chapters.length - 1 && !this._lastChapterPrompted) {
            this._lastChapterPrompted = true;
            // 延迟提示，让用户先看到内容
            setTimeout(() => {
                const contactName = this.getCurrentContactName();
                if (confirm(`🎉 已达最后一章！\n\n要让${contactName}评价这本书吗？`)) {
                    this.requestBookRating(true);
                }
            }, 1000);
        }
    },
    
    /**
     * 更新AI可见的小说内容（只读取已看过的内容，防止剧透）
     */
    updateAIContent() {
        if (!this.currentNovel || !this.chapters[this.currentChapterIndex]) return;
        
        const chapter = this.chapters[this.currentChapterIndex];
        const fullChapterContent = this.currentNovel.content.substring(chapter.start, chapter.end);
        
        // 计算用户当前视野范围（滚动位置）
        const scrollTop = this.elements.content?.scrollTop || 0;
        const containerHeight = this.elements.content?.clientHeight || 500;
        const lineHeight = this.settings.fontSize * this.settings.lineHeight;
        const approxCharPerLine = 30;  // 估算每行字符数
        
        // 计算屏幕底部对应的字符位置（用户已看到的最后位置）
        const visibleBottomChar = Math.floor((scrollTop + containerHeight) / lineHeight) * approxCharPerLine;
        
        // 只读取已看过的内容：从开头到屏幕底部 + 50字缓冲
        const visibleEnd = Math.min(fullChapterContent.length, visibleBottomChar + 50);
        
        // 如果内容太长，只取最近的4000字
        const maxLength = 4000;
        const visibleStart = Math.max(0, visibleEnd - maxLength);
        let visibleContent = fullChapterContent.substring(visibleStart, visibleEnd);
        if (this.settings.spoilerGuard) {
            // 防剧透：用 DOM 几何精确截到屏幕可见的最后一个字符，覆盖估算结果
            visibleContent = this._extractVisibleText(this.elements.content);
        }
        
        // 更新 SharedScreenManager.currentContent
        SharedScreenManager.currentContent = {
            type: 'novel',
            platform: 'local',
            title: this.currentNovel.name,
            author: this.currentNovel.author,
            chapter: chapter.title,
            chapterIndex: this.currentChapterIndex,
            totalChapters: this.chapters.length,
            progress: Math.round((this.currentChapterIndex / Math.max(1, this.chapters.length - 1)) * 100),
            textContent: visibleContent,           // 给AI的内容
            fullChapterContent: fullChapterContent, // 完整章节（用于评分等）
            isLastChapter: this.currentChapterIndex === this.chapters.length - 1,
            novelId: this.currentNovel.id
        };
        
        console.log('📚 AI内容已更新:', chapter.title, `(${visibleContent.length}字)`);
    },

    /**
     * 防剧透：基于 DOM 几何，提取容器内"从开头到屏幕可见最后一个字符"的文本。
     * 滚动模式按垂直底边、分页模式按可见列右边界判定，随字符偏移单调 → 二分安全。
     * 任何异常都返回 ''（宁可不给 AI 正文，绝不泄漏后文）。
     */
    _extractVisibleText(el) {
        try {
            if (!el) return '';
            const elRect = el.getBoundingClientRect();
            const horizontal = el.classList.contains('horizontal-mode');
            const limit = horizontal
                ? elRect.left + el.clientWidth
                : elRect.top + el.clientHeight;
            const metricOf = (rects) => {
                let m = -Infinity;
                for (let i = 0; i < rects.length; i++) {
                    const v = horizontal ? rects[i].right : rects[i].bottom;
                    if (v > m) m = v;
                }
                return m;
            };

            const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
            const textNodes = [];
            let n;
            while ((n = walker.nextNode())) {
                if (n.nodeValue && n.nodeValue.length) textNodes.push(n);
            }
            if (!textNodes.length) return '';

            const range = document.createRange();
            let result = '';

            for (let ni = 0; ni < textNodes.length; ni++) {
                const tn = textNodes[ni];
                const len = tn.nodeValue.length;
                range.setStart(tn, 0);
                range.setEnd(tn, len);
                const wholeRects = range.getClientRects();
                if (!wholeRects.length) continue;
                if (metricOf(wholeRects) <= limit + 0.5) {
                    result += tn.nodeValue;
                    continue;
                }
                // 跨越可见边界 → 二分最后一个仍可见的字符
                let lo = 1, hi = len, cut = 0;
                while (lo <= hi) {
                    const mid = (lo + hi) >> 1;
                    range.setStart(tn, 0);
                    range.setEnd(tn, mid);
                    const r = range.getClientRects();
                    const m = r.length ? metricOf(r) : Infinity;
                    if (m <= limit + 0.5) { cut = mid; lo = mid + 1; }
                    else { hi = mid - 1; }
                }
                result += tn.nodeValue.substring(0, cut);
                break;   // 之后的节点都在屏幕外
            }

            const maxLength = 4000;
            if (result.length > maxLength) result = result.slice(-maxLength);
            return result;
        } catch (e) {
            console.warn('📚 防剧透提取失败，安全降级（不发送正文）:', e);
            return '';
        }
    },
    
    updateProgress() {
        const progress = this.chapters.length > 1 
            ? Math.round((this.currentChapterIndex / (this.chapters.length - 1)) * 100)
            : 100;
        
        if (this.elements.progress) {
            this.elements.progress.value = progress;
        }
        if (this.elements.progressText) {
            this.elements.progressText.textContent = `${progress}%`;
        }
    },
    
    handleProgressChange(value) {
        const index = Math.round((value / 100) * (this.chapters.length - 1));
        this.loadChapter(index);
    },
    
    // ===== 翻页 =====
    calculatePages() {
        const content = this.elements.content;
        if (!content) return;
        
        // 计算总页数（基于容器宽度）
        const scrollWidth = content.scrollWidth;
        const clientWidth = content.clientWidth;
        this.totalPages = Math.ceil(scrollWidth / clientWidth) || 1;
    },
    
    goToPage(page) {
        page = Math.max(1, Math.min(page, this.totalPages));
        this.currentPage = page;
        
        const content = this.elements.content;
        if (content) {
            content.scrollLeft = (page - 1) * content.clientWidth;
        }
    },
    
    prevPage() {
        if (this.currentPage > 1) {
            this.goToPage(this.currentPage - 1);
        } else if (this.currentChapterIndex > 0) {
            // 切到上一章最后一页
            this.loadChapter(this.currentChapterIndex - 1);
            setTimeout(() => {
                this.calculatePages();
                this.currentPage = this.totalPages;
                this.goToPage(this.totalPages);
            }, 100);
        }
    },
    
    nextPage() {
        if (this.currentPage < this.totalPages) {
            this.goToPage(this.currentPage + 1);
        } else if (this.currentChapterIndex < this.chapters.length - 1) {
            // 切到下一章第一页
            this.loadChapter(this.currentChapterIndex + 1);
            setTimeout(() => {
                this.calculatePages();
                this.currentPage = 1;
                this.goToPage(1);
            }, 100);
        }
    },
    
    handleContentClick(e) {
        const content = this.elements.content;
        const rect = content.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const width = rect.width;
        
        // 点击翻页模式
        if (this.settings.pageMode === 'tap') {
            if (x < width * 0.33) {
                this.prevPage();
            } else if (x > width * 0.66) {
                this.nextPage();
            } else {
                this.toggleMenu();
            }
        } else if (this.settings.pageMode === 'scroll') {
            this.toggleMenu();
        } else {
            // swipe 或 button 模式，点击中间区域显示菜单
            if (x > width * 0.33 && x < width * 0.66) {
                this.toggleMenu();
            }
        }
    },
    
    toggleMenu() {
        this.menuVisible = !this.menuVisible;
        this.elements.menuTop.style.display = this.menuVisible ? 'flex' : 'none';
        this.elements.menuBottom.style.display = this.menuVisible ? 'block' : 'none';
    },
    
    // ===== 返回书架 =====
    async backToShelf() {
        // 保存阅读进度
        if (this.currentNovel) {
            await AppDB.novels.update(this.currentNovel.id, {
                lastChapterIndex: this.currentChapterIndex,
                lastScrollTop: this.elements.content?.scrollTop || 0,
                lastPage: this.currentPage
            });
        }
        
        this.elements.reader.style.display = 'none';
        this.menuVisible = false;
        this.elements.menuTop.style.display = 'none';
        this.elements.menuBottom.style.display = 'none';
        
        await this.showShelf();
    },
    
    // ===== 目录弹窗 =====
    showTocModal() {
        this.elements.tocList.innerHTML = this.chapters.map((ch, idx) => `
            <div class="novel-toc-item ${idx === this.currentChapterIndex ? 'current' : ''}" data-index="${idx}">
                ${ch.title}
            </div>
        `).join('');
        
        // 绑定点击
        this.elements.tocList.querySelectorAll('.novel-toc-item').forEach(item => {
            item.addEventListener('click', () => {
                const index = parseInt(item.dataset.index);
                this.loadChapter(index);
                this.hideTocModal();
                if (typeof vibrate === 'function') vibrate();
            });
        });
        
        this.elements.tocModal.style.display = 'flex';
        
        // 滚动到当前章节
        const current = this.elements.tocList.querySelector('.current');
        if (current) {
            current.scrollIntoView({ block: 'center' });
        }
    },
    
    hideTocModal() {
        this.elements.tocModal.style.display = 'none';
    },
    
    // ===== 设置面板 =====
    showSettingsPanel() {
        this.syncSettingsUI();
        this.elements.settingsPanel.style.display = 'flex';
    },
    
    hideSettingsPanel() {
        this.elements.settingsPanel.style.display = 'none';
    },
    
    handleBgImageUpload(files) {
        if (!files || files.length === 0) return;
        
        const file = files[0];
        const reader = new FileReader();
        
        reader.onload = (e) => {
            this.settings.bgImage = e.target.result;
            this.settings.bgType = 'image';
            this.elements.bgImageClear.style.display = '';
            this.applySettings();
            this.saveSettings();
        };
        
        reader.readAsDataURL(file);
    },
    
    // ===== 长按菜单 =====
    _contextNovelId: null,
    
    showContextMenu(novelId, e) {
        this._contextNovelId = novelId;
        const menu = this.elements.contextMenu;

        // 计算位置（先显示再读 offsetParent）
        const touch = e.touches?.[0] || e;
        const cx = touch.clientX || touch.pageX;
        const cy = touch.clientY || touch.pageY;
        menu.style.display = 'block';
        // 修复：position: absolute 下需把 viewport 坐标转为 offsetParent 局部坐标，
        // 否则 .page 的 transform 会导致菜单偏移严重
        const parent = menu.offsetParent || document.body;
        const pRect = parent.getBoundingClientRect();
        const mRect = menu.getBoundingClientRect();
        let x = cx - pRect.left;
        let y = cy - pRect.top;
        if (x + mRect.width > pRect.width) x = pRect.width - mRect.width - 8;
        if (y + mRect.height > pRect.height) y = pRect.height - mRect.height - 8;
        menu.style.left = `${Math.max(8, x)}px`;
        menu.style.top = `${Math.max(8, y)}px`;

        if (typeof vibrate === 'function') vibrate();
    },
    
    hideContextMenu() {
        this.elements.contextMenu.style.display = 'none';
    },
    
    async handleContextAction(action) {
        this.hideContextMenu();
        
        if (!this._contextNovelId) return;
        
        switch (action) {
            case 'continue':
                this.openNovel(this._contextNovelId);
                break;
            case 'forward':
                this.showForwardModal(this._contextNovelId);
                break;
            case 'edit':
                // TODO: 编辑功能
                alert('编辑功能开发中');
                break;
            case 'delete':
                if (confirm('确定要删除这本书吗？')) {
                    await AppDB.novels.delete(this._contextNovelId);
                    await this.loadShelf();
                }
                break;
        }
    },
    
    // ===== 转发到聊天 =====
    _forwardNovelId: null,
    
    async showForwardModal(novelId) {
        const novel = await AppDB.novels.get(novelId);
        if (!novel) return;
        
        this._forwardNovelId = novelId;
        
        // 获取当前聊天联系人名
        const contactName = window.ChatManager?.currentPersona?.name 
            || document.getElementById('chat-window-title')?.textContent 
            || '对方';
        
        const modal = document.getElementById('novel-forward-modal');
        document.getElementById('novel-forward-title').textContent = `转发《${novel.name}》给 ${contactName}`;
        document.getElementById('novel-forward-charcount').textContent = novel.content.length.toLocaleString();
        
        // 重置为全文模式
        const fullRadio = modal.querySelector('input[value="full"]');
        if (fullRadio) fullRadio.checked = true;
        document.getElementById('novel-forward-chapters').style.display = 'none';
        
        // 填充章节列表
        const chapterList = document.getElementById('novel-forward-chapter-list');
        const selectAll = document.getElementById('novel-forward-select-all');
        if (selectAll) selectAll.checked = false;
        
        if (novel.chapters && novel.chapters.length > 0) {
            chapterList.innerHTML = novel.chapters.map((ch, idx) => `
                <label class="novel-forward-chapter-item">
                    <input type="checkbox" data-chapter-idx="${idx}">
                    <span>${ch.title || '第' + (idx + 1) + '章'}</span>
                </label>
            `).join('');
        } else {
            chapterList.innerHTML = '<div style="padding:8px;color:#999;font-size:13px;">此书无章节划分，请使用全文注入</div>';
        }
        
        modal.style.display = 'flex';
        if (typeof vibrate === 'function') vibrate();
    },
    
    hideForwardModal() {
        document.getElementById('novel-forward-modal').style.display = 'none';
        this._forwardNovelId = null;
    },
    
    async executeForward() {
        const novelId = this._forwardNovelId;
        if (!novelId) return;
        
        const contactId = window.ChatManager?.currentContactId;
        if (!contactId) {
            alert('请先打开一个聊天窗口');
            return;
        }
        
        const novel = await AppDB.novels.get(novelId);
        if (!novel) {
            alert('小说不存在');
            return;
        }
        
        // 读取模式
        const modal = document.getElementById('novel-forward-modal');
        const modeRadio = modal.querySelector('input[name="forward-mode"]:checked');
        const mode = modeRadio?.value || 'full';
        
        let selectedChapters = [];
        let charCount = novel.content.length;
        let chapterCount = 0;
        
        if (mode === 'chapters') {
            const checkboxes = document.querySelectorAll('#novel-forward-chapter-list input[type="checkbox"]:checked');
            selectedChapters = Array.from(checkboxes).map(cb => parseInt(cb.dataset.chapterIdx));
            if (selectedChapters.length === 0) {
                alert('请至少选择一个章节');
                return;
            }
            chapterCount = selectedChapters.length;
            // 计算选中章节字数
            charCount = selectedChapters.reduce((sum, idx) => {
                const ch = novel.chapters[idx];
                if (ch) return sum + (ch.end - ch.start);
                return sum;
            }, 0);
        }
        
        // 先清理该联系人旧的转发记录
        const existing = await AppDB.novelForwards
            .where('contactId').equals(contactId)
            .toArray();
        for (const old of existing) {
            await AppDB.novelForwards.delete([old.contactId, old.novelId]);
        }
        
        // 写入 novelForwards 表
        await AppDB.novelForwards.put({
            contactId: contactId,
            novelId: novelId,
            active: true,
            mode: mode,
            selectedChapters: selectedChapters,
            novelName: novel.name,
            charCount: charCount,
            chapterCount: chapterCount,
            timestamp: Date.now()
        });
        
        // 在聊天里添加文件卡片
        if (window.ChatManager) {
            await ChatManager.addMessage('user', {
                name: novel.name,
                charCount: charCount,
                mode: mode,
                chapterCount: chapterCount
            }, 'file', {
                fileName: novel.name,
                fileCharCount: charCount,
                fileMode: mode,
                fileChapterCount: chapterCount
            });
        }
        
        // 关闭弹窗和共伴窗口
        this.hideForwardModal();
        if (window.SharedScreenManager?.isOpen) {
            SharedScreenManager.close();
        }
        
        // 刷新聊天页注入状态条
        if (window.ChatManager) {
            ChatManager.refreshNovelInjectBar(contactId);
        }
        
        if (typeof vibrate === 'function') vibrate();
        console.log(`📤 已转发《${novel.name}》给 ${contactId}，模式: ${mode}`);
    },
    
    bindForwardEvents() {
        // 模式切换：显示/隐藏章节选择区
        const modal = document.getElementById('novel-forward-modal');
        if (!modal) return;
        
        modal.querySelectorAll('input[name="forward-mode"]').forEach(radio => {
            radio.addEventListener('change', (e) => {
                const chaptersDiv = document.getElementById('novel-forward-chapters');
                chaptersDiv.style.display = e.target.value === 'chapters' ? 'block' : 'none';
            });
        });
        
        // 全选
        const selectAll = document.getElementById('novel-forward-select-all');
        selectAll?.addEventListener('change', (e) => {
            document.querySelectorAll('#novel-forward-chapter-list input[type="checkbox"]')
                .forEach(cb => cb.checked = e.target.checked);
        });
        
        // 取消/确认
        document.getElementById('novel-forward-cancel')?.addEventListener('click', () => {
            this.hideForwardModal();
        });
        document.getElementById('novel-forward-confirm')?.addEventListener('click', () => {
            this.executeForward();
        });
        
        // 点击遮罩关闭
        modal.addEventListener('click', (e) => {
            if (e.target === modal) this.hideForwardModal();
        });
    },
    
    // ===== Tool Calling 工具系统 =====
    
    /**
     * 解析AI回复中的工具调用
     * @param {string} response AI回复内容
     * @returns {{ message: string, tool: string|null, params: string|null }}
     */
    parseToolFromResponse(response) {
        // 容忍空白变体：[TOOL: foo]、[TOOL : foo]、[ TOOL:foo ]、大小写
        const match = response.match(/\[\s*TOOL\s*:\s*(\w+)\s*(?:\(([^)]*)\))?\s*\]/i);
        if (match) {
            return {
                message: response.replace(match[0], '').trim(),
                tool: match[1],
                params: match[2] || null
            };
        }
        return { message: response, tool: null, params: null };
    },
    
    /**
     * 执行工具命令
     * @param {string} tool 工具名
     * @param {string|null} params 参数
     * @param {string} contactName 联系人名称（用于显示）
     * @returns {Promise<{ success: boolean, feedback?: string }>}
     */
    async executeTool(tool, params, contactName = 'TA') {
        console.log(`📚 执行工具: ${tool}(${params || ''})`);
        
        switch (tool) {
            case 'next_chapter':
                if (this.currentChapterIndex < this.chapters.length - 1) {
                    this.loadChapter(this.currentChapterIndex + 1);
                    return { success: true };
                }
                return { success: false, feedback: '已经是最后一章了' };
                
            case 'prev_chapter':
                if (this.currentChapterIndex > 0) {
                    this.loadChapter(this.currentChapterIndex - 1);
                    return { success: true };
                }
                return { success: false, feedback: '已经是第一章了' };
                
            case 'goto_chapter':
                const idx = parseInt(params);
                if (!isNaN(idx) && idx >= 0 && idx < this.chapters.length) {
                    this.loadChapter(idx);
                    return { success: true };
                }
                return { success: false, feedback: '章节不存在' };
                
            case 'close_novel':
                await this.backToShelf();
                return { success: true };
                
            case 'delete_novel':
                // 显示5秒确认弹窗
                const reason = params || '不好看';
                this.showDeleteConfirm(this.currentNovel?.id, this.currentNovel?.name, reason, contactName);
                return { success: true, feedback: 'pending_confirm' };
                
            case 'switch_novel':
                await this.backToShelf();
                return { success: true };
                
            default:
                console.warn('📚 未知工具:', tool);
                return { success: false, feedback: '未知操作' };
        }
    },
    
    // ===== 删书确认弹窗 =====
    _deleteConfirmTimer: null,
    _deleteConfirmNovelId: null,
    _deleteConfirmCallback: null,
    
    /**
     * 显示删书确认弹窗（5秒倒计时）
     */
    showDeleteConfirm(novelId, novelName, reason, contactName) {
        this._deleteConfirmNovelId = novelId;
        
        const modal = document.getElementById('novel-delete-confirm');
        if (!modal) {
            console.warn('📚 删书确认弹窗未找到');
            return;
        }
        
        // 填充内容
        document.getElementById('delete-confirm-name').textContent = contactName;
        document.getElementById('delete-confirm-book').textContent = `《${novelName}》`;
        document.getElementById('delete-confirm-reason').textContent = `理由：${reason}`;
        
        // 显示弹窗
        modal.style.display = 'flex';
        
        // 5秒倒计时
        let countdown = 5;
        const countdownEl = document.getElementById('delete-countdown');
        countdownEl.textContent = countdown;
        
        this._deleteConfirmTimer = setInterval(() => {
            countdown--;
            countdownEl.textContent = countdown;
            if (countdown <= 0) {
                this.confirmDelete(true);
            }
        }, 1000);
        
        if (typeof vibrate === 'function') vibrate();
    },
    
    /**
     * 确认/拒绝删书
     * @param {boolean} accept 是否同意删除
     */
    async confirmDelete(accept) {
        // 清除定时器
        if (this._deleteConfirmTimer) {
            clearInterval(this._deleteConfirmTimer);
            this._deleteConfirmTimer = null;
        }
        
        // 隐藏弹窗
        const modal = document.getElementById('novel-delete-confirm');
        if (modal) modal.style.display = 'none';
        
        if (accept && this._deleteConfirmNovelId) {
            // 执行删除
            await AppDB.novels.delete(this._deleteConfirmNovelId);
            console.log('📚 书籍已删除:', this._deleteConfirmNovelId);
            
            // 清除当前阅读状态
            this.currentNovel = null;
            this.chapters = [];
            this.currentChapterIndex = 0;
            SharedScreenManager.currentContent = null;
            
            // 返回书架
            this.elements.reader.style.display = 'none';
            await this.showShelf();
            
            // 触发反馈（告诉AI删除成功）
            this._lastToolFeedback = { action: 'delete_novel', result: 'accepted' };
        } else {
            // 用户拒绝
            this._lastToolFeedback = { action: 'delete_novel', result: 'rejected' };
            console.log('📚 用户拒绝删除');
        }
        
        this._deleteConfirmNovelId = null;
    },
    
    /**
     * 获取上次工具执行的反馈（用于告知AI）
     */
    getLastToolFeedback() {
        const feedback = this._lastToolFeedback;
        this._lastToolFeedback = null;
        return feedback;
    },
    
    /**
     * 构建小说阅读的Tool提示词
     */
    buildToolPrompt() {
        if (!this.currentNovel) return '';
        
        const contactId = ChatManager?.currentContactId;
        let prompt = `

【阅读控制工具】
你可以通过在回复末尾添加工具指令来控制阅读进度。
格式：[TOOL:工具名] 或 [TOOL:工具名(参数)]

可用工具：
• next_chapter - 翻到下一章
• prev_chapter - 回到上一章
• goto_chapter(数字) - 跳转到指定章节（从0开始）
• close_novel - 关闭小说返回书架
• delete_novel(理由) - 删除这本书，需说明理由
• switch_novel - 打开书架换书

当前状态：第${this.currentChapterIndex + 1}章 / 共${this.chapters.length}章`;
        
        // === 注入评分记忆 ===
        if (contactId) {
            const chapterRatings = this.currentNovel.chapterRatings?.[contactId] || {};
            const ratedChapters = Object.entries(chapterRatings);
            if (ratedChapters.length > 0) {
                prompt += `\n\n【你的阅读评价记忆】`;
                prompt += `\n《${this.currentNovel.name}》已评${ratedChapters.length}章`;
                ratedChapters.slice(-5).forEach(([idx, r]) => {
                    prompt += `\n- 第${+idx+1}章: ${r.score}分 "${r.comment?.slice(0,15) || ''}"`;
                });
                const bookRating = this.currentNovel.bookRatings?.[contactId];
                if (bookRating) {
                    prompt += `\n全书评分: ${bookRating.score}分`;
                }
            }
            
            // === 注入AI吐槽记忆（当前章节） ===
            const myComments = this.currentNovel.aiComments?.[contactId]?.[this.currentChapterIndex] || [];
            if (myComments.length > 0) {
                prompt += `\n\n【你在本章的吐槽】`;
                myComments.slice(-5).forEach(c => {
                    prompt += `\n- "${c.content}"`;
                });
            }
        }
        
        // === 注入用户划线批注（当前章节） ===
        const annotations = (this.currentNovel.annotations || [])
            .filter(a => a.chapterIndex === this.currentChapterIndex);
        if (annotations.length > 0) {
            prompt += `\n\n【用户在本章的划线批注】`;
            annotations.slice(-5).forEach(a => {
                prompt += `\n- 划线："${a.text.slice(0,20)}..."`;
                if (a.note) prompt += ` 批注："${a.note.slice(0,15)}"`;
            });
        }
        
        return prompt;
    },
    
    // ===== 评分系统 =====
    
    /**
     * 获取当前联系人名称
     */
    getCurrentContactName() {
        if (typeof ChatManager !== 'undefined' && ChatManager.currentContactId) {
            const contacts = JSON.parse(localStorage.getItem('wechat_contacts') || '[]');
            const contact = contacts.find(c => c.id === ChatManager.currentContactId);
            if (contact) {
                return contact.remark || contact.nickname || contact.name || contact.persona?.wechatName || 'TA';
            }
        }
        return 'TA';
    },
    
    /**
     * 更新评分按钮上的联系人名字
     */
    updateRateName() {
        const name = this.getCurrentContactName();
        if (this.elements.rateName) {
            this.elements.rateName.textContent = name;
        }
    },
    
    /**
     * 请求章节评分
     */
    async requestChapterRating() {
        if (!this.currentNovel || !this.chapters[this.currentChapterIndex]) {
            console.warn('📚 没有正在阅读的小说');
            return;
        }
        
        const contactId = ChatManager?.currentContactId;
        const contactName = this.getCurrentContactName();
        
        // 检查是否已有该联系人对该章节的评分
        const existingRating = this.currentNovel?.chapterRatings?.[contactId]?.[this.currentChapterIndex];
        if (existingRating) {
            console.log('📚 使用已有评分:', contactName, this.currentChapterIndex);
            this.showChapterRating(existingRating);
            return;
        }
        
        // 显示加载
        if (this.elements.ratingLoading) {
            document.getElementById('rating-loading-name').textContent = contactName;
            this.elements.ratingLoading.style.display = 'flex';
        }
        
        try {
            const chapter = this.chapters[this.currentChapterIndex];
            const chapterContent = this.currentNovel.content.substring(chapter.start, chapter.end);
            
            const prompt = `你是一位专业的小说评论家，请以"${contactName}"的身份评价这一章节。

【小说信息】
书名：《${this.currentNovel.name}》
作者：${this.currentNovel.author || '未知'}
章节：${chapter.title}（第${this.currentChapterIndex + 1}章，共${this.chapters.length}章）

【章节内容】
${chapterContent.substring(0, 4000)}${chapterContent.length > 4000 ? '...(内容已截断)' : ''}

请严格按以下JSON格式输出评价（不要添加任何其他内容）：
{
  "score": 4.2,
  "dimensions": {
    "plot": 4,
    "character": 5,
    "pacing": 4,
    "writing": 3
  },
  "comment": "一句话点评（20-50字）"
}

评分说明：
- score: 综合评分(1-5分，可用小数)
- plot: 情节推进(1-5分)
- character: 人物塑造(1-5分)
- pacing: 节奏把控(1-5分)
- writing: 文笔水平(1-5分)
- comment: 简短评语，要有个人风格`;
            
            const response = await this.callRatingAPI(prompt);
            const rating = this.parseRatingResponse(response);
            
            if (rating) {
                // 保存评分
                await this.saveChapterRating(rating);
                // 显示评分卡
                this.showChapterRating(rating);
            } else {
                console.error('📚 评分解析失败');
                alert('评分获取失败，请检查API设置');
            }
        } catch (error) {
            console.error('📚 评分请求失败:', error);
            alert('评分请求失败: ' + error.message);
        } finally {
            if (this.elements.ratingLoading) {
                this.elements.ratingLoading.style.display = 'none';
            }
        }
    },
    
    /**
     * 请求全书评分
     */
    async requestBookRating(autoTriggered = false) {
        if (!this.currentNovel) {
            console.warn('📚 没有正在阅读的小说');
            return;
        }
        
        const contactId = ChatManager?.currentContactId;
        const contactName = this.getCurrentContactName();
        
        // 检查是否已有该联系人的全书评分
        const existingRating = this.currentNovel?.bookRatings?.[contactId];
        if (existingRating) {
            console.log('📚 使用已有全书评分:', contactName);
            this.showBookRating(existingRating);
            return;
        }
        
        // 显示加载
        if (this.elements.ratingLoading) {
            document.getElementById('rating-loading-name').textContent = contactName;
            this.elements.ratingLoading.style.display = 'flex';
        }
        
        try {
            // 收集所有章节的概要（每章取前300字）
            let novelSummary = '';
            for (let i = 0; i < Math.min(this.chapters.length, 20); i++) {
                const ch = this.chapters[i];
                const content = this.currentNovel.content.substring(ch.start, ch.end);
                novelSummary += `【${ch.title}】\n${content.substring(0, 300)}...\n\n`;
            }
            
            const prompt = `你是一位专业的小说评论家，请以"${contactName}"的身份对这本小说进行全面评价。

【小说信息】
书名：《${this.currentNovel.name}》
作者：${this.currentNovel.author || '未知'}
总章数：${this.chapters.length}章
${autoTriggered ? '（用户刚刚读完全书）' : ''}

【各章概要】
${novelSummary}

请严格按以下JSON格式输出评价（不要添加任何其他内容）：
{
  "score": 4.2,
  "dimensions": {
    "plot": { "score": 4, "comment": "剧情评价（10字内）" },
    "character": { "score": 5, "comment": "人设评价（10字内）" },
    "writing": { "score": 4, "comment": "文笔评价（10字内）" },
    "pacing": { "score": 3, "comment": "节奏评价（10字内）" },
    "enjoyment": { "score": 4, "comment": "爽点评价（10字内）" }
  },
  "summary": "总体评价（50-100字）",
  "recommendation": "推荐语（20字内）"
}

评分说明：
- score: 综合评分(1-5分，可用小数)
- 各维度分数1-5分，评语简短有力
- summary: 整体感受和亮点
- recommendation: 适合什么读者`;
            
            const response = await this.callRatingAPI(prompt);
            const rating = this.parseBookRatingResponse(response);
            
            if (rating) {
                // 保存评分
                await this.saveBookRating(rating);
                // 显示评分卡
                this.showBookRating(rating);
            } else {
                console.error('📚 全书评分解析失败');
                alert('评分获取失败，请检查API设置');
            }
        } catch (error) {
            console.error('📚 全书评分请求失败:', error);
            alert('评分请求失败: ' + error.message);
        } finally {
            if (this.elements.ratingLoading) {
                this.elements.ratingLoading.style.display = 'none';
            }
        }
    },
    
    /**
     * 调用AI API
     */
    async callRatingAPI(prompt) {
        const apiUrl = await AppDB.appSettings.get('ai-api-url');
        const apiKey = await AppDB.appSettings.get('ai-api-key');
        const modelName = await AppDB.appSettings.get('ai-model-name');
        
        if (!apiUrl?.value || !apiKey?.value) {
            throw new Error('请先在设置中配置API');
        }
        
        const response = await window.callApiViaBridge(apiUrl.value, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey.value}`
            },
            body: JSON.stringify({
                model: modelName?.value || 'gpt-3.5-turbo',
                messages: [{ role: 'user', content: prompt }],
                temperature: 0.7
            })
        });
        
        if (!response.ok) {
            throw new Error(`API请求失败: ${response.status}`);
        }
        
        const data = await response.json();
        return data.choices?.[0]?.message?.content || '';
    },
    
    /**
     * 解析章节评分响应
     */
    parseRatingResponse(response) {
        try {
            // 尝试提取JSON
            const jsonMatch = response.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                const json = JSON.parse(jsonMatch[0]);
                return {
                    score: Math.min(5, Math.max(1, parseFloat(json.score) || 3)),
                    dimensions: {
                        plot: Math.min(5, Math.max(1, parseInt(json.dimensions?.plot) || 3)),
                        character: Math.min(5, Math.max(1, parseInt(json.dimensions?.character) || 3)),
                        pacing: Math.min(5, Math.max(1, parseInt(json.dimensions?.pacing) || 3)),
                        writing: Math.min(5, Math.max(1, parseInt(json.dimensions?.writing) || 3))
                    },
                    comment: json.comment || '暂无评价',
                    contactId: ChatManager?.currentContactId,
                    contactName: this.getCurrentContactName(),
                    timestamp: Date.now()
                };
            }
        } catch (e) {
            console.error('📚 JSON解析失败:', e);
        }
        return null;
    },
    
    /**
     * 解析全书评分响应
     */
    parseBookRatingResponse(response) {
        try {
            const jsonMatch = response.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                const json = JSON.parse(jsonMatch[0]);
                return {
                    score: Math.min(5, Math.max(1, parseFloat(json.score) || 3)),
                    dimensions: {
                        plot: { 
                            score: Math.min(5, Math.max(1, parseInt(json.dimensions?.plot?.score) || 3)),
                            comment: json.dimensions?.plot?.comment || ''
                        },
                        character: { 
                            score: Math.min(5, Math.max(1, parseInt(json.dimensions?.character?.score) || 3)),
                            comment: json.dimensions?.character?.comment || ''
                        },
                        writing: { 
                            score: Math.min(5, Math.max(1, parseInt(json.dimensions?.writing?.score) || 3)),
                            comment: json.dimensions?.writing?.comment || ''
                        },
                        pacing: { 
                            score: Math.min(5, Math.max(1, parseInt(json.dimensions?.pacing?.score) || 3)),
                            comment: json.dimensions?.pacing?.comment || ''
                        },
                        enjoyment: { 
                            score: Math.min(5, Math.max(1, parseInt(json.dimensions?.enjoyment?.score) || 3)),
                            comment: json.dimensions?.enjoyment?.comment || ''
                        }
                    },
                    summary: json.summary || '暂无总评',
                    recommendation: json.recommendation || '',
                    contactId: ChatManager?.currentContactId,
                    contactName: this.getCurrentContactName(),
                    timestamp: Date.now()
                };
            }
        } catch (e) {
            console.error('📚 全书评分JSON解析失败:', e);
        }
        return null;
    },
    
    /**
     * 保存章节评分（按联系人独立存储）
     */
    async saveChapterRating(rating) {
        if (!this.currentNovel) return;
        
        const contactId = ChatManager?.currentContactId;
        if (!contactId) {
            console.warn('📚 无法保存评分：没有当前联系人');
            return;
        }
        
        const novel = await AppDB.novels.get(this.currentNovel.id);
        if (novel) {
            // 按联系人ID -> 章节索引 存储
            if (!novel.chapterRatings) novel.chapterRatings = {};
            if (!novel.chapterRatings[contactId]) novel.chapterRatings[contactId] = {};
            novel.chapterRatings[contactId][this.currentChapterIndex] = rating;
            await AppDB.novels.put(novel);
            this.currentNovel = novel;
            console.log('📚 章节评分已保存:', contactId, this.currentChapterIndex, rating.score);
        }
    },
    
    /**
     * 保存全书评分（按联系人独立存储）
     */
    async saveBookRating(rating) {
        if (!this.currentNovel) return;
        
        const contactId = ChatManager?.currentContactId;
        if (!contactId) {
            console.warn('📚 无法保存评分：没有当前联系人');
            return;
        }
        
        const novel = await AppDB.novels.get(this.currentNovel.id);
        if (novel) {
            // 按联系人ID存储全书评分
            if (!novel.bookRatings) novel.bookRatings = {};
            novel.bookRatings[contactId] = rating;
            await AppDB.novels.put(novel);
            this.currentNovel = novel;
            console.log('📚 全书评分已保存:', contactId, rating.score);
        }
    },
    
    /**
     * 生成星星
     */
    generateStars(score) {
        const fullStars = Math.floor(score);
        const hasHalf = score - fullStars >= 0.5;
        let stars = '';
        for (let i = 0; i < 5; i++) {
            if (i < fullStars) {
                stars += '★';
            } else if (i === fullStars && hasHalf) {
                stars += '☆';  // 用空心星代表半星
            } else {
                stars += '☆';
            }
        }
        return stars;
    },
    
    /**
     * 显示章节评分卡
     */
    showChapterRating(rating) {
        const contactName = this.getCurrentContactName();
        const chapter = this.chapters[this.currentChapterIndex];
        
        // 更新标题
        document.getElementById('chapter-rating-title').textContent = `📖 ${chapter?.title || '当前章节'}`;
        document.getElementById('chapter-rating-name').textContent = contactName;
        
        // 更新评分
        document.getElementById('chapter-score-stars').textContent = this.generateStars(rating.score);
        document.getElementById('chapter-score-number').textContent = `${rating.score.toFixed(1)}/5`;
        
        // 更新维度
        const dims = rating.dimensions;
        document.getElementById('dim-plot').style.width = `${(dims.plot / 5) * 100}%`;
        document.getElementById('dim-plot-val').textContent = dims.plot;
        document.getElementById('dim-char').style.width = `${(dims.character / 5) * 100}%`;
        document.getElementById('dim-char-val').textContent = dims.character;
        document.getElementById('dim-pace').style.width = `${(dims.pacing / 5) * 100}%`;
        document.getElementById('dim-pace-val').textContent = dims.pacing;
        document.getElementById('dim-writ').style.width = `${(dims.writing / 5) * 100}%`;
        document.getElementById('dim-writ-val').textContent = dims.writing;
        
        // 更新评语
        document.getElementById('chapter-rating-comment').textContent = `💬 "${rating.comment}"`;
        
        // 更新下一章按钮状态
        const nextBtn = document.getElementById('rating-next-btn');
        if (this.currentChapterIndex >= this.chapters.length - 1) {
            nextBtn.textContent = '已是最后一章';
            nextBtn.disabled = true;
        } else {
            nextBtn.textContent = '下一章';
            nextBtn.disabled = false;
        }
        
        this.elements.chapterRating.style.display = 'flex';
    },
    
    /**
     * 隐藏章节评分卡
     */
    hideChapterRating() {
        if (this.elements.chapterRating) {
            this.elements.chapterRating.style.display = 'none';
        }
    },
    
    /**
     * 显示全书评分卡
     */
    showBookRating(rating) {
        const contactName = this.getCurrentContactName();
        
        // 更新标题
        document.getElementById('book-rating-title').textContent = `📚 《${this.currentNovel?.name || '未知'}》`;
        document.getElementById('book-rating-name').textContent = contactName;
        
        // 更新主评分
        document.getElementById('book-score-big').textContent = rating.score.toFixed(1);
        document.getElementById('book-stars').textContent = this.generateStars(rating.score);
        document.getElementById('book-progress').textContent = `已读完 ${this.chapters.length} 章`;
        
        // 更新五维评分
        const dims = rating.dimensions;
        document.getElementById('book-dim-plot').textContent = dims.plot.score;
        document.getElementById('book-dim-plot-c').textContent = dims.plot.comment;
        document.getElementById('book-dim-char').textContent = dims.character.score;
        document.getElementById('book-dim-char-c').textContent = dims.character.comment;
        document.getElementById('book-dim-writ').textContent = dims.writing.score;
        document.getElementById('book-dim-writ-c').textContent = dims.writing.comment;
        document.getElementById('book-dim-pace').textContent = dims.pacing.score;
        document.getElementById('book-dim-pace-c').textContent = dims.pacing.comment;
        document.getElementById('book-dim-enjoy').textContent = dims.enjoyment.score;
        document.getElementById('book-dim-enjoy-c').textContent = dims.enjoyment.comment;
        
        // 更新总评
        let summaryText = `💬 ${rating.summary}`;
        if (rating.recommendation) {
            summaryText += `\n\n📌 ${rating.recommendation}`;
        }
        document.getElementById('book-rating-summary').textContent = summaryText;
        
        this.elements.bookRating.style.display = 'flex';
    },
    
    /**
     * 隐藏全书评分卡
     */
    hideBookRating() {
        if (this.elements.bookRating) {
            this.elements.bookRating.style.display = 'none';
        }
    },
    
    /**
     * 下一章（供评分卡调用）
     */
    nextChapter() {
        if (this.currentChapterIndex < this.chapters.length - 1) {
            this.loadChapter(this.currentChapterIndex + 1);
        }
    },
    
    /**
     * 追加下一章内容（滚动模式专用，无缝衔接）
     */
    appendNextChapter() {
        if (this._appendingChapter) return; // 防止重复触发
        if (this.currentChapterIndex >= this.chapters.length - 1) return; // 已是最后一章
        
        this._appendingChapter = true;
        
        const nextIndex = this.currentChapterIndex + 1;
        const nextChapter = this.chapters[nextIndex];
        const nextContent = this.currentNovel.content.substring(nextChapter.start, nextChapter.end);
        
        // 记录当前滚动位置
        const scrollTop = this.elements.content.scrollTop;
        
        // 追加章节分隔符和新内容
        const divider = document.createElement('div');
        divider.className = 'novel-chapter-divider';
        divider.dataset.chapter = nextIndex;
        divider.innerHTML = `<span>═══ ${nextChapter.title} ═══</span>`;
        
        const contentDiv = document.createElement('div');
        contentDiv.className = 'novel-chapter-content';
        contentDiv.dataset.chapter = nextIndex;
        contentDiv.textContent = nextContent;
        
        this.elements.content.appendChild(divider);
        this.elements.content.appendChild(contentDiv);
        
        // 更新当前章节索引
        this.currentChapterIndex = nextIndex;
        this.elements.menuTitle.textContent = `${this.currentNovel.name}·${nextChapter.title}`;
        
        // 恢复滚动位置
        this.elements.content.scrollTop = scrollTop;
        
        // 更新进度
        this.updateProgress();
        
        // 渲染新章节的批注
        this.renderAnnotations();
        
        console.log(`📚 自动加载章节: ${nextChapter.title}`);
        
        this._appendingChapter = false;
        
        // 检查是否到达最后一章
        if (nextIndex === this.chapters.length - 1 && !this._lastChapterPrompted) {
            this._lastChapterPrompted = true;
            setTimeout(() => {
                const contactName = this.getCurrentContactName();
                if (confirm(`🎉 已达最后一章！\n\n要让${contactName}评价这本书吗？`)) {
                    this.requestBookRating(true);
                }
            }, 1000);
        }
    },
    
    // ===== 划线批注系统 =====
    
    _currentSelection: null,      // 当前选中信息
    _currentAnnotateColor: '#ffeb3b',  // 当前批注颜色
    _viewingAnnotationId: null,   // 正在查看的批注ID
    
    /**
     * 处理文字选中
     */
    handleTextSelection(e) {
        const selection = window.getSelection();
        const selectedText = selection.toString().trim();
        
        if (selectedText.length > 0 && selectedText.length < 500) {
            // 保存选中信息
            const range = selection.getRangeAt(0);
            const rect = range.getBoundingClientRect();
            const contentRect = this.elements.content.getBoundingClientRect();
            
            this._currentSelection = {
                text: selectedText,
                range: range.cloneRange()
            };
            
            // 显示操作栏
            this.showSelectionToolbar(
                rect.left + rect.width / 2 - contentRect.left,
                rect.top - contentRect.top - 45
            );
        } else {
            this.hideSelectionToolbar();
        }
    },
    
    /**
     * 显示选中操作栏
     */
    showSelectionToolbar(x, y) {
        if (!this.elements.selectionToolbar) return;
        
        const toolbar = this.elements.selectionToolbar;
        toolbar.style.left = `${Math.max(50, Math.min(x, this.elements.content.clientWidth - 50))}px`;
        toolbar.style.top = `${Math.max(10, y)}px`;
        toolbar.style.display = 'flex';
    },
    
    /**
     * 隐藏选中操作栏
     */
    hideSelectionToolbar() {
        if (this.elements.selectionToolbar) {
            this.elements.selectionToolbar.style.display = 'none';
        }
        this._currentSelection = null;
    },
    
    // ===== 选择模式（移动端专用）=====
    _selectMode: false,
    _selectStartNode: null,
    _selectStartOffset: null,
    _selectEndNode: null,
    _selectEndOffset: null,
    
    /**
     * 进入选择模式
     */
    enterSelectMode() {
        this._selectMode = true;
        this._selectStartNode = null;
        this._selectStartOffset = null;
        this._selectEndNode = null;
        this._selectEndOffset = null;
        
        // 隐藏底部菜单，显示选择模式UI
        this.elements.menuBottom.style.display = 'none';
        this.elements.menuTop.style.display = 'none';
        this.elements.selectModeTip.style.display = 'block';
        this.elements.selectModeBar.style.display = 'flex';
        
        // 重置提示文本和按钮状态
        document.getElementById('select-mode-tip-text').textContent = '① 点击选择起点';
        document.getElementById('select-mode-confirm').disabled = true;
        
        // 清除之前的选择
        window.getSelection().removeAllRanges();
        
        // 绑定点击事件
        this._selectClickHandler = (e) => this.handleSelectClick(e);
        this.elements.content?.addEventListener('click', this._selectClickHandler);
    },
    
    /**
     * 退出选择模式
     */
    exitSelectMode() {
        this._selectMode = false;
        this.elements.selectModeTip.style.display = 'none';
        this.elements.selectModeBar.style.display = 'none';
        
        // 移除点击事件
        if (this._selectClickHandler) {
            this.elements.content?.removeEventListener('click', this._selectClickHandler);
            this._selectClickHandler = null;
        }
        
        // 清除选择
        window.getSelection().removeAllRanges();
    },
    
    /**
     * 处理选择模式中的点击
     */
    handleSelectClick(e) {
        e.preventDefault();
        e.stopPropagation();
        
        // 获取点击位置的文本节点和偏移
        const range = document.caretRangeFromPoint(e.clientX, e.clientY);
        if (!range) return;
        
        const node = range.startContainer;
        const offset = range.startOffset;
        
        // 确保点击在文本节点上
        if (node.nodeType !== Node.TEXT_NODE) return;
        
        if (!this._selectStartNode) {
            // 第一次点击：记录起点
            this._selectStartNode = node;
            this._selectStartOffset = offset;
            
            // 更新提示
            document.getElementById('select-mode-tip-text').textContent = '② 点击选择终点';
            
            // 显示起点标记（临时高亮一个字）
            const tempRange = document.createRange();
            tempRange.setStart(node, offset);
            tempRange.setEnd(node, Math.min(offset + 1, node.length));
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(tempRange);
            
            if (typeof vibrate === 'function') vibrate();
        } else {
            // 第二次点击：记录终点并选中范围
            this._selectEndNode = node;
            this._selectEndOffset = offset;
            
            // 创建选择范围
            try {
                const selection = window.getSelection();
                selection.removeAllRanges();
                
                const newRange = document.createRange();
                
                // 确定起点和终点的顺序（用户可能先点后面再点前面）
                const startPos = this.getTextPosition(this._selectStartNode, this._selectStartOffset);
                const endPos = this.getTextPosition(this._selectEndNode, this._selectEndOffset);
                
                if (startPos <= endPos) {
                    newRange.setStart(this._selectStartNode, this._selectStartOffset);
                    newRange.setEnd(this._selectEndNode, Math.min(this._selectEndOffset + 1, this._selectEndNode.length));
                } else {
                    newRange.setStart(this._selectEndNode, this._selectEndOffset);
                    newRange.setEnd(this._selectStartNode, Math.min(this._selectStartOffset + 1, this._selectStartNode.length));
                }
                
                selection.addRange(newRange);
                
                const selectedText = selection.toString().trim();
                if (selectedText) {
                    // 更新提示
                    document.getElementById('select-mode-tip-text').textContent = `已选择 ${selectedText.length} 字`;
                    // 启用确认按钮
                    document.getElementById('select-mode-confirm').disabled = false;
                    
                    if (typeof vibrate === 'function') vibrate();
                }
            } catch (err) {
                console.error('选择范围失败:', err);
                // 重置，让用户重新选择
                this._selectStartNode = null;
                document.getElementById('select-mode-tip-text').textContent = '① 点击选择起点';
            }
        }
    },
    
    /**
     * 获取文本节点在容器中的位置（用于比较先后顺序）
     */
    getTextPosition(node, offset) {
        const treeWalker = document.createTreeWalker(
            this.elements.content,
            NodeFilter.SHOW_TEXT,
            null,
            false
        );
        
        let position = 0;
        while (treeWalker.nextNode()) {
            if (treeWalker.currentNode === node) {
                return position + offset;
            }
            position += treeWalker.currentNode.length;
        }
        return position;
    },
    
    /**
     * 确认选择
     */
    confirmSelection() {
        const selection = window.getSelection();
        const selectedText = selection.toString().trim();
        
        if (selectedText && selectedText.length < 500) {
            this._currentSelection = { text: selectedText };
            this.exitSelectMode();
            this.showActionSheet(selectedText);
        } else {
            alert('请先选择文本');
        }
    },
    
    /**
     * 显示操作选项弹窗
     */
    showActionSheet(text) {
        if (!this.elements.actionSheet) return;
        
        const title = document.getElementById('action-sheet-title');
        if (title) {
            title.textContent = `"${text.slice(0, 30)}${text.length > 30 ? '...' : ''}"`;
        }
        
        this.elements.actionSheet.style.display = 'flex';
    },
    
    /**
     * 隐藏操作选项弹窗
     */
    hideActionSheet() {
        if (this.elements.actionSheet) {
            this.elements.actionSheet.style.display = 'none';
        }
    },
    
    /**
     * 处理选中操作
     */
    handleSelectionAction(action) {
        if (!this._currentSelection) return;
        
        const text = this._currentSelection.text;
        
        switch (action) {
            case 'highlight':
                this.addHighlight(text, this._currentAnnotateColor);
                break;
            case 'annotate':
                this.showAnnotateModal(text);
                break;
            case 'ai-comment':
                this.requestAIComment(text);
                break;
            case 'copy':
                navigator.clipboard.writeText(text);
                this.hideSelectionToolbar();
                break;
        }
        
        window.getSelection().removeAllRanges();
    },
    
    /**
     * 添加高亮（无批注）
     */
    async addHighlight(text, color) {
        await this.saveAnnotationData({
            text: text,
            note: '',
            color: color
        });
        this.hideSelectionToolbar();
        this.renderAnnotations();
    },
    
    /**
     * 显示批注弹窗
     */
    showAnnotateModal(text) {
        if (!this.elements.annotateModal) return;
        
        // 保存要批注的文本
        this._pendingAnnotationText = text;
        
        this.elements.annotateQuote.textContent = `"${text.slice(0, 100)}${text.length > 100 ? '...' : ''}"`;
        this.elements.annotateInput.value = '';
        this._currentAnnotateColor = '#ffeb3b';
        
        // 重置颜色选择
        this.elements.annotateColors?.querySelectorAll('.color-option').forEach((opt, i) => {
            opt.classList.toggle('active', i === 0);
        });
        
        this.elements.annotateModal.style.display = 'flex';
        this.elements.annotateInput.focus();
        this.hideSelectionToolbar();
    },
    
    /**
     * 隐藏批注弹窗
     */
    hideAnnotateModal() {
        if (this.elements.annotateModal) {
            this.elements.annotateModal.style.display = 'none';
        }
    },
    
    /**
     * 保存批注
     */
    async saveAnnotation() {
        // 使用暂存的批注文本
        if (!this._pendingAnnotationText) {
            this.hideAnnotateModal();
            return;
        }
        
        const note = this.elements.annotateInput?.value.trim() || '';
        
        await this.saveAnnotationData({
            text: this._pendingAnnotationText,
            note: note,
            color: this._currentAnnotateColor
        });
        
        this._pendingAnnotationText = null;
        this.hideAnnotateModal();
        this.renderAnnotations();
    },
    
    /**
     * 保存批注数据到数据库
     */
    async saveAnnotationData(data) {
        if (!this.currentNovel) return;
        
        const annotation = {
            id: Date.now(),
            chapterIndex: this.currentChapterIndex,
            text: data.text,
            note: data.note,
            color: data.color,
            timestamp: Date.now()
        };
        
        const novel = await AppDB.novels.get(this.currentNovel.id);
        if (novel) {
            if (!novel.annotations) novel.annotations = [];
            novel.annotations.push(annotation);
            await AppDB.novels.put(novel);
            this.currentNovel = novel;
            console.log('📚 批注已保存:', annotation.text.slice(0, 20));
        }
    },
    
    /**
     * 渲染高亮批注和AI下划线
     */
    renderAnnotations() {
        if (!this.currentNovel || !this.elements.content) return;
        
        const contactId = ChatManager?.currentContactId;
        
        // 用户高亮批注
        const userAnnotations = (this.currentNovel.annotations || [])
            .filter(a => a.chapterIndex === this.currentChapterIndex);
        
        // AI下划线批注
        const aiComments = (contactId && this.currentNovel.aiComments?.[contactId]?.[this.currentChapterIndex]) || [];
        
        // 如果都没有，无需处理
        if (userAnnotations.length === 0 && aiComments.length === 0) return;
        
        // 获取当前章节内容
        const chapter = this.chapters[this.currentChapterIndex];
        if (!chapter) return;
        
        let content = this.currentNovel.content.substring(chapter.start, chapter.end);
        
        // 合并所有标记，按文本长度降序排列
        const allMarks = [
            ...userAnnotations.map(a => ({ ...a, markType: 'highlight' })),
            ...aiComments.filter(c => c.text).map(c => ({ ...c, markType: 'underline' }))
        ].sort((a, b) => (b.text?.length || 0) - (a.text?.length || 0));
        
        // 渲染标记
        allMarks.forEach(mark => {
            const escapedText = mark.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const regex = new RegExp(escapedText);
            
            if (mark.markType === 'highlight') {
                // 用户高亮：背景色
                content = content.replace(regex, `<span class="novel-highlight" data-id="${mark.id}" data-color="${mark.color}" style="background: ${mark.color}40">${mark.text}</span>`);
            } else {
                // AI下划线：虚线下划线
                content = content.replace(regex, `<span class="novel-ai-underline" data-id="${mark.id}">${mark.text}</span>`);
            }
        });
        
        this.elements.content.innerHTML = content;
        
        // 绑定用户高亮点击事件
        this.elements.content.querySelectorAll('.novel-highlight').forEach(el => {
            el.addEventListener('click', (e) => {
                e.stopPropagation();
                this.showAnnotationView(parseInt(el.dataset.id));
            });
        });
        
        // 绑定AI下划线点击事件
        this.elements.content.querySelectorAll('.novel-ai-underline').forEach(el => {
            el.addEventListener('click', (e) => {
                e.stopPropagation();
                this.showAICommentView(parseInt(el.dataset.id));
            });
        });
    },
    
    /**
     * 显示批注查看弹窗（只有有批注内容时才弹窗）
     */
    showAnnotationView(annotationId) {
        const annotation = (this.currentNovel?.annotations || []).find(a => a.id === annotationId);
        if (!annotation) return;
        
        // 如果没有批注内容，不弹窗（纯高亮）
        if (!annotation.note) return;
        
        this._viewingAnnotationId = annotationId;
        
        document.getElementById('annotation-view-quote').textContent = `"${annotation.text.slice(0, 100)}${annotation.text.length > 100 ? '...' : ''}"`;
        document.getElementById('annotation-view-quote').style.borderLeftColor = annotation.color;
        document.getElementById('annotation-view-note').textContent = annotation.note;
        
        this.elements.annotationView.style.display = 'flex';
    },
    
    /**
     * 隐藏批注查看弹窗
     */
    hideAnnotationView() {
        if (this.elements.annotationView) {
            this.elements.annotationView.style.display = 'none';
        }
        this._viewingAnnotationId = null;
    },
    
    /**
     * 删除批注
     */
    async deleteAnnotation() {
        if (!this._viewingAnnotationId || !this.currentNovel) return;
        
        const novel = await AppDB.novels.get(this.currentNovel.id);
        if (novel) {
            novel.annotations = (novel.annotations || []).filter(a => a.id !== this._viewingAnnotationId);
            await AppDB.novels.put(novel);
            this.currentNovel = novel;
            console.log('📚 批注已删除:', this._viewingAnnotationId);
        }
        
        this.hideAnnotationView();
        this.renderAnnotations();
        
        // 如果没有高亮了，恢复纯文本
        if ((this.currentNovel.annotations || []).filter(a => a.chapterIndex === this.currentChapterIndex).length === 0) {
            this.loadChapter(this.currentChapterIndex);
        }
    },
    
    // ===== AI吐槽系统 =====
    
    /**
     * 显示AI吐槽查看弹窗
     */
    showAICommentView(commentId) {
        const contactId = ChatManager?.currentContactId;
        if (!contactId || !this.currentNovel) return;
        
        const comments = this.currentNovel.aiComments?.[contactId]?.[this.currentChapterIndex] || [];
        const comment = comments.find(c => c.id === commentId);
        if (!comment) return;
        
        this._viewingAICommentId = commentId;
        
        const viewEl = document.getElementById('ai-comment-view');
        if (!viewEl) return;
        
        document.getElementById('ai-comment-view-quote').textContent = `"${comment.text}"`;
        document.getElementById('ai-comment-view-content').textContent = comment.content;
        
        viewEl.style.display = 'flex';
    },
    
    /**
     * 隐藏AI吐槽查看弹窗
     */
    hideAICommentView() {
        const viewEl = document.getElementById('ai-comment-view');
        if (viewEl) {
            viewEl.style.display = 'none';
        }
        this._viewingAICommentId = null;
    },
    
    /**
     * 删除AI吐槽
     */
    async deleteAIComment() {
        const contactId = ChatManager?.currentContactId;
        if (!this._viewingAICommentId || !this.currentNovel || !contactId) return;
        
        const novel = await AppDB.novels.get(this.currentNovel.id);
        if (novel && novel.aiComments?.[contactId]?.[this.currentChapterIndex]) {
            novel.aiComments[contactId][this.currentChapterIndex] = 
                novel.aiComments[contactId][this.currentChapterIndex].filter(c => c.id !== this._viewingAICommentId);
            await AppDB.novels.put(novel);
            this.currentNovel = novel;
            console.log('📚 AI吐槽已删除:', this._viewingAICommentId);
        }
        
        this.hideAICommentView();
        this.renderAnnotations();
        
        // 如果没有任何标记了，恢复纯文本
        const userAnn = (this.currentNovel.annotations || []).filter(a => a.chapterIndex === this.currentChapterIndex);
        const aiAnn = this.currentNovel.aiComments?.[contactId]?.[this.currentChapterIndex] || [];
        if (userAnn.length === 0 && aiAnn.length === 0) {
            this.loadChapter(this.currentChapterIndex);
        }
    },
    
    /**
     * 请求AI吐槽 - AI选择原文并吐槽
     */
    async requestAIComment(targetText = '') {
        const contactId = ChatManager?.currentContactId;
        const contactName = this.getCurrentContactName();
        
        if (!contactId) {
            alert('请先进入聊天界面');
            return;
        }
        
        // 显示加载
        if (this.elements.ratingLoading) {
            document.getElementById('rating-loading-name').textContent = contactName;
            this.elements.ratingLoading.style.display = 'flex';
        }
        
        this.hideSelectionToolbar();
        
        try {
            const chapter = this.chapters[this.currentChapterIndex];
            const chapterTitle = chapter?.title || '当前章节';
            const chapterContent = this.currentNovel.content.substring(chapter.start, chapter.end);
            
            let prompt;
            if (targetText) {
                // 用户选中了文字，直接针对这段吐槽
                prompt = `你是"${contactName}"，正在读《${this.currentNovel.name}》的${chapterTitle}。
针对这段文字吐槽一句（15字以内，要幽默/毒舌/有趣）：
"${targetText.slice(0, 200)}"

请用JSON格式返回：{"text": "${targetText.slice(0, 50)}", "comment": "你的吐槽"}
只输出JSON，不要其他内容。`;
            } else {
                // AI自己选择一段原文吐槽
                prompt = `你是"${contactName}"，正在读《${this.currentNovel.name}》的${chapterTitle}。
从以下内容中选择一个有趣/值得吐槽的短句或词语（5-20字），然后吐槽一句（15字以内，要幽默/毒舌/有趣）。

章节内容：
"${chapterContent.slice(0, 1500)}"

请用JSON格式返回：{"text": "选中的原文", "comment": "你的吐槽"}
只输出JSON，不要其他内容。`;
            }
            
            const response = await this.callRatingAPI(prompt);
            
            // 解析JSON响应
            let text = '', comment = '';
            try {
                const jsonMatch = response.match(/\{[^}]+\}/s);
                if (jsonMatch) {
                    const parsed = JSON.parse(jsonMatch[0]);
                    text = (parsed.text || '').trim().slice(0, 100);
                    comment = (parsed.comment || '').trim().slice(0, 30);
                }
            } catch (e) {
                // 解析失败，使用原始文本作为comment
                comment = response.trim().replace(/^["']|["']$/g, '').slice(0, 30);
                text = targetText || '';
            }
            
            // 如果用户选中了文字但AI没返回text，使用用户选中的
            if (targetText && !text) {
                text = targetText.slice(0, 100);
            }
            
            if (comment && text) {
                const aiComment = {
                    id: Date.now(),
                    text: text,
                    content: comment,
                    type: 'underline',
                    timestamp: Date.now()
                };
                
                await this.saveAIComment(aiComment);
                this.renderAnnotations(); // 重新渲染包含AI下划线
                
                // 检查是否启用弹幕模式
                const danmakuMode = localStorage.getItem('novel-danmaku-mode') === 'true';
                if (danmakuMode) {
                    this.showDanmaku(aiComment);
                }
                
                console.log('📚 AI吐槽已添加:', text, '->', comment);
            }
        } catch (error) {
            console.error('📚 AI吐槽失败:', error);
        } finally {
            if (this.elements.ratingLoading) {
                this.elements.ratingLoading.style.display = 'none';
            }
        }
    },
    
    /**
     * 保存AI吐槽
     */
    async saveAIComment(comment) {
        if (!this.currentNovel) return;
        
        const contactId = ChatManager?.currentContactId;
        if (!contactId) return;
        
        const novel = await AppDB.novels.get(this.currentNovel.id);
        if (novel) {
            if (!novel.aiComments) novel.aiComments = {};
            if (!novel.aiComments[contactId]) novel.aiComments[contactId] = {};
            if (!novel.aiComments[contactId][this.currentChapterIndex]) {
                novel.aiComments[contactId][this.currentChapterIndex] = [];
            }
            novel.aiComments[contactId][this.currentChapterIndex].push(comment);
            await AppDB.novels.put(novel);
            this.currentNovel = novel;
            console.log('📚 AI吐槽已保存:', comment.content);
        }
    },
    
    /**
     * 显示弹幕
     */
    showDanmaku(comment) {
        if (!this.elements.aiDanmaku) return;
        
        const dm = document.createElement('div');
        dm.className = 'ai-danmaku-item';
        dm.textContent = comment.content;
        // 弹幕在屏幕上半部分随机位置
        dm.style.top = `${Math.floor(Math.random() * 50) + 5}%`;
        
        this.elements.aiDanmaku.appendChild(dm);
        
        console.log('📚 弹幕显示:', comment.content);
        
        // 动画结束后移除
        dm.addEventListener('animationend', () => {
            dm.remove();
        });
    },
    
    /**
     * 加载章节时渲染已有的AI下划线
     */
    loadSavedComments() {
        // renderAnnotations会同时处理用户高亮和AI下划线
        this.renderAnnotations();
    }
};

// ===========================================
// VideoPlayer - 视频播放器
// ===========================================
const VideoPlayer = {
    // ===== 状态 =====
    currentVideo: null,       // 当前播放的视频
    isPlaying: false,
    controlsTimeout: null,
    
    // 帧缓存（用于AI注入）
    frameCache: [],           // 缓存最近的截帧 [{time, image}]
    maxFrameCacheSize: 6,     // 最多保留6帧（约1分钟）
    frameCaptureTimer: null,  // 截帧定时器
    
    // 字幕
    subtitles: [],
    
    // 临时数据（添加视频时用）
    _tempFile: null,
    _tempCover: null,
    _tempSubtitle: null,
    _tempDuration: 0,
    
    // 设置
    settings: {
        aiInterval: 10,       // AI截帧间隔（秒）
        playbackRate: 1
    },
    
    // DOM缓存
    elements: {},
    
    // ===== 初始化 =====
    async init() {
        await this.waitForDB();
        this.cacheElements();
        await this.loadSettings();
        this.bindEvents();
        console.log('🎬 VideoPlayer 初始化完成');
    },
    
    async waitForDB() {
        if (window.AppDBReady) {
            await window.AppDBReady;
        }
    },
    
    cacheElements() {
        this.elements = {
            // 视频架
            shelf: document.getElementById('video-shelf'),
            shelfGrid: document.getElementById('video-shelf-grid'),
            shelfEmpty: document.getElementById('video-shelf-empty'),
            shelfBack: document.getElementById('video-shelf-back'),
            addBtn: document.getElementById('video-add-btn'),
            
            // 播放器
            player: document.getElementById('video-player'),
            video: document.getElementById('video-element'),
            controls: document.getElementById('video-controls'),
            topBar: document.querySelector('.video-top-bar'),
            bottomBar: document.querySelector('.video-bottom-bar'),
            playerBack: document.getElementById('video-player-back'),
            playerTitle: document.getElementById('video-player-title'),
            moreBtn: document.getElementById('video-more-btn'),
            centerPlay: document.getElementById('video-center-play'),
            currentTime: document.getElementById('video-current-time'),
            duration: document.getElementById('video-duration'),
            progress: document.getElementById('video-progress'),
            progressBuffered: document.getElementById('video-progress-buffered'),
            subtitle: document.getElementById('video-subtitle'),
            aiDanmaku: document.getElementById('video-ai-danmaku'),
            
            // 添加弹窗
            addModal: document.getElementById('video-add-modal'),
            addClose: document.getElementById('video-add-close'),
            addCancel: document.getElementById('video-add-cancel'),
            addConfirm: document.getElementById('video-add-confirm'),
            localPanel: document.getElementById('video-local-panel'),
            urlPanel: document.getElementById('video-url-panel'),
            fileUpload: document.getElementById('video-file-upload'),
            fileInput: document.getElementById('video-file-input'),
            urlInput: document.getElementById('video-url-input'),
            infoSection: document.getElementById('video-info-section'),
            nameInput: document.getElementById('video-name-input'),
            coverUpload: document.getElementById('video-cover-upload'),
            coverPreview: document.getElementById('video-cover-preview'),
            coverInput: document.getElementById('video-cover-input'),
            subtitleUpload: document.getElementById('video-subtitle-upload'),
            subtitleName: document.getElementById('video-subtitle-name'),
            subtitleInput: document.getElementById('video-subtitle-input'),
            fileInfo: document.getElementById('video-file-info'),
            
            // 重选弹窗
            reselectModal: document.getElementById('video-reselect-modal'),
            reselectInfo: document.getElementById('reselect-info'),
            reselectBtn: document.getElementById('reselect-btn'),
            reselectCancel: document.getElementById('reselect-cancel'),
            reselectInput: document.getElementById('reselect-file-input'),
            
            // 设置面板
            settingsPanel: document.getElementById('video-settings-panel'),
            settingsClose: document.getElementById('video-settings-close'),
            aiIntervalSlider: document.getElementById('video-ai-interval'),
            aiIntervalValue: document.getElementById('ai-interval-value'),
            subtitleSetting: document.getElementById('video-subtitle-setting'),
            subtitleSelect: document.getElementById('video-subtitle-select'),
            
            // 右键菜单
            contextMenu: document.getElementById('video-context-menu')
        };
    },
    
    async loadSettings() {
        try {
            const saved = await AppDB.videoSettings.get('settings');
            if (saved && saved.value) {
                this.settings = { ...this.settings, ...saved.value };
            }
        } catch (e) {
            console.warn('🎬 加载视频设置失败:', e);
        }
    },
    
    async saveSettings() {
        try {
            await AppDB.videoSettings.put({ key: 'settings', value: this.settings });
        } catch (e) {
            console.warn('🎬 保存视频设置失败:', e);
        }
    },
    
    bindEvents() {
        // ===== 视频架页面 =====
        this.elements.shelfBack?.addEventListener('click', () => {
            this.hideShelf();
            if (typeof vibrate === 'function') vibrate();
        });
        
        this.elements.addBtn?.addEventListener('click', () => {
            this.showAddModal();
            if (typeof vibrate === 'function') vibrate();
        });
        
        // ===== 添加弹窗 =====
        // 来源切换
        document.querySelectorAll('.video-source-tab').forEach(tab => {
            tab.addEventListener('click', () => {
                document.querySelectorAll('.video-source-tab').forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                
                const source = tab.dataset.source;
                if (source === 'local') {
                    this.elements.localPanel.style.display = 'block';
                    this.elements.urlPanel.style.display = 'none';
                } else {
                    this.elements.localPanel.style.display = 'none';
                    this.elements.urlPanel.style.display = 'block';
                }
                this.resetAddForm();
            });
        });
        
        // 文件选择
        this.elements.fileUpload?.addEventListener('click', () => {
            this.elements.fileInput?.click();
        });
        
        this.elements.fileInput?.addEventListener('change', (e) => {
            const file = e.target.files?.[0];
            if (file) this.handleFileSelect(file);
        });
        
        // URL输入
        this.elements.urlInput?.addEventListener('input', (e) => {
            const url = e.target.value.trim();
            if (url) {
                this.elements.infoSection.style.display = 'block';
                this.elements.nameInput.value = this.extractNameFromUrl(url);
                this.elements.addConfirm.disabled = false;
            } else {
                this.elements.infoSection.style.display = 'none';
                this.elements.addConfirm.disabled = true;
            }
        });
        
        // 封面上传
        this.elements.coverPreview?.addEventListener('click', () => {
            this.elements.coverInput?.click();
        });
        
        this.elements.coverInput?.addEventListener('change', async (e) => {
            const file = e.target.files?.[0];
            if (file) {
                const dataUrl = await this.readFileAsDataURL(file);
                this._tempCover = dataUrl;
                this.elements.coverPreview.innerHTML = `<img src="${dataUrl}" alt="封面">`;
            }
        });
        
        // 字幕上传
        this.elements.subtitleUpload?.addEventListener('click', () => {
            this.elements.subtitleInput?.click();
        });
        
        this.elements.subtitleInput?.addEventListener('change', async (e) => {
            const file = e.target.files?.[0];
            if (file) {
                const content = await this.readFileAsText(file);
                this._tempSubtitle = {
                    name: file.name,
                    content: content
                };
                this.elements.subtitleName.textContent = file.name;
                this.elements.subtitleUpload.classList.add('has-file');
            }
        });
        
        // 关闭/取消
        this.elements.addClose?.addEventListener('click', () => this.hideAddModal());
        this.elements.addCancel?.addEventListener('click', () => this.hideAddModal());
        
        // 确定添加
        this.elements.addConfirm?.addEventListener('click', () => {
            this.confirmAdd();
            if (typeof vibrate === 'function') vibrate();
        });
        
        // ===== 重选弹窗 =====
        this.elements.reselectBtn?.addEventListener('click', () => {
            this.elements.reselectInput?.click();
        });
        
        this.elements.reselectInput?.addEventListener('change', (e) => {
            const file = e.target.files?.[0];
            if (file) this.handleReselectFile(file);
        });
        
        this.elements.reselectCancel?.addEventListener('click', () => {
            this.hideReselectModal();
        });
        
        // ===== 播放器 =====
        // 点击显示/隐藏控制栏（点击视频或控制层空白区域）
        this.elements.player?.addEventListener('click', (e) => {
            // 排除按钮点击
            if (e.target.closest('button') || e.target.closest('input') || e.target.closest('.video-center-play')) {
                return;
            }
            this.toggleControls();
        });
        
        // 中央播放按钮
        this.elements.centerPlay?.addEventListener('click', (e) => {
            e.stopPropagation();
            this.togglePlay();
        });
        
        // 返回按钮
        this.elements.playerBack?.addEventListener('click', () => {
            this.closePlayer();
            if (typeof vibrate === 'function') vibrate();
        });
        
        // 更多按钮
        this.elements.moreBtn?.addEventListener('click', (e) => {
            e.stopPropagation();
            this.showSettingsPanel();
        });
        
        // 进度条
        this.elements.progress?.addEventListener('input', (e) => {
            const percent = parseFloat(e.target.value);
            const time = (percent / 100) * this.elements.video.duration;
            this.elements.video.currentTime = time;
        });
        
        // 视频事件
        const video = this.elements.video;
        if (video) {
            video.addEventListener('loadedmetadata', () => {
                console.log('🎬 视频元数据已加载, duration:', video.duration);
                this.elements.duration.textContent = this.formatTime(video.duration);
            });
            
            video.addEventListener('canplay', () => {
                console.log('🎬 视频可以播放');
            });
            
            video.addEventListener('error', (e) => {
                console.error('🎬 视频加载错误:', video.error);
            });
            
            video.addEventListener('timeupdate', () => {
                this.updateProgress();
            });
            
            video.addEventListener('play', () => {
                this.isPlaying = true;
                this.elements.player?.classList.remove('paused');
            });
            
            video.addEventListener('pause', () => {
                this.isPlaying = false;
                this.elements.player?.classList.add('paused');
            });
            
            video.addEventListener('ended', () => {
                this.isPlaying = false;
                this.elements.player?.classList.add('paused');
                this.showControls();
            });
            
            video.addEventListener('progress', () => {
                this.updateBuffered();
            });
        }
        
        // ===== 设置面板 =====
        this.elements.settingsPanel?.addEventListener('click', (e) => {
            if (e.target === this.elements.settingsPanel) {
                this.hideSettingsPanel();
            }
        });
        
        this.elements.settingsClose?.addEventListener('click', () => {
            this.hideSettingsPanel();
        });
        
        // AI截帧间隔
        this.elements.aiIntervalSlider?.addEventListener('input', (e) => {
            const value = parseInt(e.target.value);
            this.settings.aiInterval = value;
            this.elements.aiIntervalValue.textContent = value + '秒';
            this.saveSettings();
            
            if (this.isPlaying) {
                this.restartFrameCapture();
            }
        });
        
        // 倍速按钮
        document.querySelectorAll('.video-speed-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.video-speed-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                
                const speed = parseFloat(btn.dataset.speed);
                this.setPlaybackRate(speed);
            });
        });
        
        // ===== 右键菜单 =====
        this.elements.contextMenu?.querySelectorAll('.video-context-item').forEach(item => {
            item.addEventListener('click', () => {
                const action = item.dataset.action;
                this.handleContextAction(action);
                this.hideContextMenu();
            });
        });
        
        // 点击其他地方关闭菜单
        document.addEventListener('click', (e) => {
            if (!this.elements.contextMenu?.contains(e.target)) {
                this.hideContextMenu();
            }
        });
    },
    
    // ===== 视频架管理 =====
    async showShelf() {
        this.elements.shelf.style.display = 'flex';
        await this.loadShelf();
    },
    
    hideShelf() {
        this.elements.shelf.style.display = 'none';
        // 返回到本地模式主页
        const localHome = document.getElementById('shared-local-home');
        if (localHome) localHome.style.display = 'flex';
    },
    
    async loadShelf() {
        try {
            const videos = await AppDB.videos.orderBy('lastPlayTime').reverse().toArray();
            
            if (videos.length === 0) {
                this.elements.shelfGrid.style.display = 'none';
                this.elements.shelfEmpty.style.display = 'flex';
            } else {
                this.elements.shelfGrid.style.display = 'grid';
                this.elements.shelfEmpty.style.display = 'none';
                this.renderShelf(videos);
            }
        } catch (e) {
            console.error('🎬 加载视频架失败:', e);
        }
    },
    
    renderShelf(videos) {
        this.elements.shelfGrid.innerHTML = videos.map(video => {
            const progress = video.lastPosition && video.duration 
                ? (video.lastPosition / video.duration * 100).toFixed(1)
                : 0;
            const isLarge = video.source === 'local-large';
            
            return `
                <div class="video-card" data-id="${video.id}">
                    <div class="video-card-cover">
                        ${video.cover 
                            ? `<img src="${video.cover}" alt="${video.name}">`
                            : `<span class="cover-text">🎬</span>`
                        }
                        ${isLarge ? `<span class="video-card-large-badge">需选择</span>` : ''}
                        <span class="video-card-duration">${this.formatTime(video.duration || 0)}</span>
                        ${progress > 0 ? `<div class="video-card-progress" style="width:${progress}%"></div>` : ''}
                    </div>
                    <div class="video-card-name">${video.name}</div>
                    <div class="video-card-size">${this.formatSize(video.fileSize || 0)}</div>
                </div>
            `;
        }).join('');
        
        // 绑定事件
        this.elements.shelfGrid.querySelectorAll('.video-card').forEach(card => {
            // 单击打开
            card.addEventListener('click', () => {
                const id = parseInt(card.dataset.id);
                this.openVideo(id);
                if (typeof vibrate === 'function') vibrate();
            });
            
            // 长按/右键菜单
            let pressTimer;
            card.addEventListener('touchstart', (e) => {
                pressTimer = setTimeout(() => {
                    this.showContextMenu(parseInt(card.dataset.id), e);
                }, 500);
            });
            card.addEventListener('touchend', () => clearTimeout(pressTimer));
            card.addEventListener('touchmove', () => clearTimeout(pressTimer));
            
            card.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                this.showContextMenu(parseInt(card.dataset.id), e);
            });
        });
    },
    
    // ===== 添加视频 =====
    showAddModal() {
        this.resetAddForm();
        this.elements.addModal.style.display = 'flex';
    },
    
    hideAddModal() {
        this.elements.addModal.style.display = 'none';
        this.resetAddForm();
    },
    
    resetAddForm() {
        this._tempFile = null;
        this._tempCover = null;
        this._tempSubtitle = null;
        this._tempDuration = 0;
        
        this.elements.fileInput.value = '';
        this.elements.urlInput.value = '';
        this.elements.nameInput.value = '';
        this.elements.coverPreview.innerHTML = '<span>自动截取</span><span class="cover-hint">点击手动上传</span>';
        this.elements.coverInput.value = '';
        this.elements.subtitleName.textContent = '点击添加SRT字幕（可选）';
        this.elements.subtitleUpload.classList.remove('has-file');
        this.elements.subtitleInput.value = '';
        this.elements.fileUpload.classList.remove('has-file');
        this.elements.infoSection.style.display = 'none';
        this.elements.fileInfo.textContent = '';
        this.elements.addConfirm.disabled = true;
    },
    
    async handleFileSelect(file) {
        this._tempFile = file;
        
        // 显示文件信息
        this.elements.fileUpload.classList.add('has-file');
        this.elements.infoSection.style.display = 'block';
        
        const isLarge = file.size > 50 * 1024 * 1024;
        this.elements.fileInfo.textContent = `${file.name} (${this.formatSize(file.size)})${isLarge ? ' - 大文件，需每次选择' : ''}`;
        
        // 自动填充名称
        const name = file.name.replace(/\.[^.]+$/, '');
        this.elements.nameInput.value = name;
        
        // 提取封面和时长
        try {
            const meta = await this.extractVideoMeta(file);
            this._tempDuration = meta.duration;
            if (!this._tempCover && meta.cover) {
                this._tempCover = meta.cover;
                this.elements.coverPreview.innerHTML = `<img src="${meta.cover}" alt="封面">`;
            }
        } catch (e) {
            console.warn('🎬 提取视频信息失败:', e);
        }
        
        this.elements.addConfirm.disabled = false;
    },
    
    extractNameFromUrl(url) {
        try {
            const urlObj = new URL(url);
            const path = urlObj.pathname;
            const filename = path.split('/').pop();
            return filename.replace(/\.[^.]+$/, '') || '网络视频';
        } catch {
            return '网络视频';
        }
    },
    
    async confirmAdd() {
        const activeTab = document.querySelector('.video-source-tab.active');
        const source = activeTab?.dataset.source || 'local';
        const videoId = Date.now();
        
        let coverUrl = this._tempCover || '';
        
        let videoData = {
            id: videoId,
            name: this.elements.nameInput.value.trim() || '未命名视频',
            addTime: Date.now(),
            lastPlayTime: Date.now(),
            lastPosition: 0,
            cover: coverUrl,
            duration: this._tempDuration || 0,
            subtitles: this._tempSubtitle ? [this._tempSubtitle] : [],
            aiComments: {},
            marks: []
        };
        
        if (source === 'local' && this._tempFile) {
            const file = this._tempFile;
            // APK端：存储限制，所有本地视频都当大视频处理
            const isNativeEnv = typeof NativeApp !== 'undefined' && NativeApp.isNative;
            const isLarge = isNativeEnv ? true : (file.size > 50 * 1024 * 1024);
            
            videoData.source = isLarge ? 'local-large' : 'local-small';
            videoData.fileName = file.name;
            videoData.fileSize = file.size;
            
            if (!isLarge) {
                // Web端小视频存blob
                videoData.blob = file;
            }
        } else if (source === 'url') {
            const url = this.elements.urlInput.value.trim();
            videoData.source = 'url';
            videoData.url = url;
        } else {
            return;
        }
        
        try {
            await AppDB.videos.add(videoData);
            console.log('🎬 视频添加成功:', videoData.name);
            this.hideAddModal();
            await this.loadShelf();
            
            // APK端本地视频：提示用户
            if (isNativeEnv && source === 'local') {
                alert('视频信息已保存！\n\n由于设备限制，每次播放需要重新选择视频文件。');
            }
        } catch (e) {
            console.error('🎬 添加视频失败:', e);
            alert('添加失败：' + e.message);
        }
    },
    
    // ===== 打开视频 =====
    async openVideo(id) {
        try {
            const video = await AppDB.videos.get(id);
            if (!video) return;
            
            this.currentVideo = video;
            
            if (video.source === 'local-large') {
                // 大视频：显示重选弹窗
                this.showReselectModal(video);
            } else if (video.source === 'local-small') {
                // 小视频：直接播放
                const url = URL.createObjectURL(video.blob);
                this.startPlayback(url);
            } else if (video.source === 'url') {
                // URL视频
                this.startPlayback(video.url);
            }
        } catch (e) {
            console.error('🎬 打开视频失败:', e);
        }
    },
    
    // ===== 大视频重选 =====
    showReselectModal(video) {
        this.elements.reselectInfo.innerHTML = `
            文件名：${video.fileName}<br>
            大小：约 ${this.formatSize(video.fileSize)}
        `;
        this.elements.reselectModal.style.display = 'flex';
    },
    
    hideReselectModal() {
        this.elements.reselectModal.style.display = 'none';
        this.elements.reselectInput.value = '';
    },
    
    handleReselectFile(file) {
        const video = this.currentVideo;
        if (!video) return;
        
        // 验证文件
        const nameMismatch = file.name !== video.fileName;
        const sizeDiff = Math.abs(file.size - video.fileSize) / video.fileSize;
        
        if (nameMismatch || sizeDiff > 0.05) {
            const confirmed = confirm(
                `文件可能不匹配：\n` +
                `预期：${video.fileName} (${this.formatSize(video.fileSize)})\n` +
                `选择：${file.name} (${this.formatSize(file.size)})\n\n` +
                `确定继续播放吗？`
            );
            if (!confirmed) return;
        }
        
        this.hideReselectModal();
        const url = URL.createObjectURL(file);
        this.startPlayback(url);
    },
    
    // ===== 播放控制 =====
    startPlayback(url) {
        const video = this.elements.video;
        console.log('🎬 开始播放, URL:', url?.substring(0, 100));
        
        video.src = url;
        video.load();  // 显式调用 load 确保开始加载
        
        // 监听 loadedmetadata 后再恢复进度
        const restoreProgress = () => {
            if (this.currentVideo?.lastPosition) {
                video.currentTime = this.currentVideo.lastPosition;
                console.log('🎬 恢复进度到:', this.currentVideo.lastPosition);
            }
            video.removeEventListener('loadedmetadata', restoreProgress);
        };
        video.addEventListener('loadedmetadata', restoreProgress);
        
        // 加载字幕
        this.loadSubtitles();
        
        // 显示播放器
        this.elements.shelf.style.display = 'none';
        this.elements.player.style.display = 'flex';
        this.elements.playerTitle.textContent = this.currentVideo?.name || '视频';
        this.elements.player.classList.add('paused');
        
        // 显示控制栏
        this.showControls();
        
        // 更新设置面板数值
        this.elements.aiIntervalSlider.value = this.settings.aiInterval;
        this.elements.aiIntervalValue.textContent = this.settings.aiInterval + '秒';
        
        // 启动帧缓存（不调用API，只截帧存缓存）
        this.startFrameCapture();
        
        // 自动保存进度
        this._progressSaveTimer = setInterval(() => {
            this.saveProgress();
        }, 10000);
    },
    
    togglePlay() {
        const video = this.elements.video;
        if (video.paused) {
            video.play();
        } else {
            video.pause();
        }
    },
    
    setPlaybackRate(rate) {
        this.elements.video.playbackRate = rate;
        this.settings.playbackRate = rate;
        this.saveSettings();
    },
    
    updateProgress() {
        const video = this.elements.video;
        if (!video.duration) return;
        
        const percent = (video.currentTime / video.duration) * 100;
        this.elements.progress.value = percent;
        this.elements.currentTime.textContent = this.formatTime(video.currentTime);
        
        // 更新字幕
        this.updateSubtitle();
    },
    
    updateBuffered() {
        const video = this.elements.video;
        if (!video.duration || !video.buffered.length) return;
        
        const bufferedEnd = video.buffered.end(video.buffered.length - 1);
        const percent = (bufferedEnd / video.duration) * 100;
        this.elements.progressBuffered.style.width = percent + '%';
    },
    
    async saveProgress() {
        if (!this.currentVideo) return;
        
        try {
            await AppDB.videos.update(this.currentVideo.id, {
                lastPosition: this.elements.video.currentTime,
                lastPlayTime: Date.now()
            });
        } catch (e) {
            console.warn('🎬 保存进度失败:', e);
        }
    },
    
    closePlayer() {
        // 保存进度
        this.saveProgress();
        
        // 停止帧缓存
        this.stopFrameCapture();
        
        // 清除 currentContent
        SharedScreenManager.currentContent = null;
        this.frameCache = [];
        
        // 清理定时器
        if (this._progressSaveTimer) {
            clearInterval(this._progressSaveTimer);
            this._progressSaveTimer = null;
        }
        
        // 停止播放
        const video = this.elements.video;
        video.pause();
        video.src = '';
        
        // 隐藏播放器
        this.elements.player.style.display = 'none';
        this.elements.shelf.style.display = 'flex';
        
        this.currentVideo = null;
        this.subtitles = [];
    },
    
    // ===== 控制栏显示/隐藏 =====
    showControls() {
        this.elements.player?.classList.add('show-controls');
        this.resetControlsTimeout();
    },
    
    hideControls() {
        this.elements.player?.classList.remove('show-controls');
    },
    
    toggleControls() {
        if (this.elements.player?.classList.contains('show-controls')) {
            this.hideControls();
        } else {
            this.showControls();
        }
    },
    
    resetControlsTimeout() {
        if (this.controlsTimeout) {
            clearTimeout(this.controlsTimeout);
        }
        this.controlsTimeout = setTimeout(() => {
            if (this.isPlaying) {
                this.hideControls();
            }
        }, 3000);
    },
    
    // ===== 字幕处理 =====
    loadSubtitles() {
        this.subtitles = [];
        const video = this.currentVideo;
        if (!video?.subtitles?.length) return;
        
        // 解析字幕
        const subtitle = video.subtitles[0];
        if (subtitle.content) {
            this.subtitles = this.parseSRT(subtitle.content);
        }
        
        // 更新设置面板
        if (this.subtitles.length > 0) {
            this.elements.subtitleSetting.style.display = 'block';
            this.elements.subtitleSelect.innerHTML = `
                <option value="">关闭</option>
                <option value="0" selected>${subtitle.name}</option>
            `;
        } else {
            this.elements.subtitleSetting.style.display = 'none';
        }
    },
    
    parseSRT(content) {
        const lines = content.split('\n');
        const subtitles = [];
        let current = null;
        
        for (const line of lines) {
            const trimmed = line.trim();
            
            if (/^\d+$/.test(trimmed)) {
                if (current && current.text) {
                    subtitles.push(current);
                }
                current = { index: parseInt(trimmed), text: '' };
            } else if (trimmed.includes('-->')) {
                const parts = trimmed.split('-->');
                current.start = this.parseTime(parts[0].trim());
                current.end = this.parseTime(parts[1].trim());
            } else if (trimmed && current) {
                current.text += (current.text ? '\n' : '') + trimmed;
            }
        }
        
        if (current && current.text) {
            subtitles.push(current);
        }
        
        return subtitles;
    },
    
    parseTime(timeStr) {
        // 00:00:00,000 或 00:00:00.000
        const parts = timeStr.replace(',', '.').split(':');
        const seconds = parseFloat(parts[2]) || 0;
        const minutes = parseInt(parts[1]) || 0;
        const hours = parseInt(parts[0]) || 0;
        return hours * 3600 + minutes * 60 + seconds;
    },
    
    updateSubtitle() {
        const time = this.elements.video.currentTime;
        const subtitle = this.subtitles.find(s => time >= s.start && time <= s.end);
        
        if (subtitle) {
            this.elements.subtitle.textContent = subtitle.text;
            this.elements.subtitle.classList.add('show');
        } else {
            this.elements.subtitle.classList.remove('show');
        }
    },
    
    getCurrentSubtitle() {
        const time = this.elements.video.currentTime;
        const subtitle = this.subtitles.find(s => time >= s.start && time <= s.end);
        return subtitle?.text || '';
    },
    
    // ===== 帧缓存与AI内容更新 =====
    
    /**
     * 启动定时截帧（只缓存，不调用 API）
     */
    startFrameCapture() {
        this.stopFrameCapture();
        this.frameCache = [];
        
        // 立即截一帧
        this.captureFrameToCache();
        
        // 定时截帧
        this.frameCaptureTimer = setInterval(() => {
            if (this.isPlaying) {
                this.captureFrameToCache();
            }
        }, this.settings.aiInterval * 1000);
        
        console.log('🎬 帧缓存已启动，间隔:', this.settings.aiInterval, '秒');
    },
    
    /**
     * 停止定时截帧
     */
    stopFrameCapture() {
        if (this.frameCaptureTimer) {
            clearInterval(this.frameCaptureTimer);
            this.frameCaptureTimer = null;
        }
    },
    
    /**
     * 重启定时截帧（间隔变化时调用）
     */
    restartFrameCapture() {
        this.startFrameCapture();
    },
    
    /**
     * 截取当前帧并存入缓存
     */
    captureFrameToCache() {
        const video = this.elements.video;
        if (!video || !video.videoWidth || !video.videoHeight) return;
        
        try {
            // 截取当前帧
            const canvas = document.createElement('canvas');
            canvas.width = Math.min(video.videoWidth, 640);
            canvas.height = Math.min(video.videoHeight, 360);
            
            const ctx = canvas.getContext('2d');
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            
            // 压缩为JPEG
            const imageData = canvas.toDataURL('image/jpeg', 0.6);
            const currentTime = video.currentTime;
            
            // 添加到缓存
            this.frameCache.push({
                time: currentTime,
                timecode: this.formatTime(currentTime),
                image: imageData
            });
            
            // 限制缓存大小
            if (this.frameCache.length > this.maxFrameCacheSize) {
                this.frameCache.shift();
            }
            
            // 更新 SharedScreenManager.currentContent
            this.updateVideoContent();
            
            console.log('🎬 截帧已缓存:', this.formatTime(currentTime), `(共${this.frameCache.length}帧)`);
        } catch (e) {
            console.warn('🎬 截帧失败:', e);
        }
    },
    
    /**
     * 更新 SharedScreenManager.currentContent（供 AI 注入使用）
     */
    updateVideoContent() {
        if (!this.currentVideo || !this.elements.video) return;
        
        const video = this.elements.video;
        const currentSubtitle = this.getCurrentSubtitle();
        
        SharedScreenManager.currentContent = {
            type: 'video',
            platform: 'local',
            title: this.currentVideo.name,
            currentTime: video.currentTime,
            duration: video.duration || this.currentVideo.duration,
            progress: video.duration ? Math.floor((video.currentTime / video.duration) * 100) : 0,
            subtitle: currentSubtitle,
            frameCache: this.frameCache,
            videoId: this.currentVideo.id
        };
    },
    
    showAIDanmaku(text) {
        const danmaku = document.createElement('div');
        danmaku.className = 'video-danmaku-item';
        danmaku.textContent = text;
        
        // 随机垂直位置（上半部分）
        danmaku.style.top = Math.random() * 50 + 5 + '%';
        
        this.elements.aiDanmaku.appendChild(danmaku);
        
        // 动画结束后移除
        danmaku.addEventListener('animationend', () => danmaku.remove());
    },
    
    async saveAIComment(timecode, content) {
        if (!this.currentVideo) return;
        
        const contactId = window.ChatManager?.currentContactId || 'default';
        
        try {
            const video = await AppDB.videos.get(this.currentVideo.id);
            if (!video) return;
            
            const aiComments = video.aiComments || {};
            if (!aiComments[contactId]) {
                aiComments[contactId] = [];
            }
            
            aiComments[contactId].push({
                timecode,
                content,
                timestamp: Date.now()
            });
            
            await AppDB.videos.update(this.currentVideo.id, { aiComments });
            // 同步更新内存对象
            this.currentVideo.aiComments = aiComments;
        } catch (e) {
            console.warn('🎬 保存AI评论失败:', e);
        }
    },
    
    // ===== AI 工具系统 =====
    
    /**
     * 构建视频控制的Tool提示词
     */
    buildToolPrompt() {
        if (!this.currentVideo) return '';
        
        const contactId = window.ChatManager?.currentContactId;
        const video = this.elements.video;
        
        let prompt = `

【视频控制工具】
你可以通过在回复末尾添加工具指令来控制视频或发弹幕。
格式：[TOOL:工具名] 或 [TOOL:工具名(参数)]

可用工具：
• pause - 暂停播放
• play - 继续播放
• seek(秒数) - 跳转到指定时间，如 seek(120) 跳到2分钟
• forward(秒数) - 快进，如 forward(30)
• backward(秒数) - 快退，如 backward(10)
• speed(倍速) - 调整播放速度，如 speed(1.5)、speed(2)
• close_video - 关闭视频返回视频架
• switch_video - 打开视频架换片
• danmaku(内容) - 发送弹幕飘过画面，如 danmaku(笑死我了)

当前状态：${video.paused ? '已暂停' : '播放中'} | ${this.formatTime(video.currentTime)} / ${this.formatTime(video.duration)} | ${video.playbackRate}x`;

        // 注入AI弹幕记忆
        if (contactId && this.currentVideo.aiComments?.[contactId]) {
            const comments = this.currentVideo.aiComments[contactId];
            if (comments.length > 0) {
                prompt += `\n\n【你在这个视频的弹幕记录】`;
                comments.slice(-8).forEach(c => {
                    prompt += `\n- ${c.timecode} "${c.content}"`;
                });
            }
        }
        
        return prompt;
    },
    
    /**
     * 解析AI回复中的工具指令
     */
    parseToolFromResponse(response) {
        // 容忍空白变体：[TOOL: foo]、[TOOL : foo]、[ TOOL:foo ]、大小写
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
    
    /**
     * 执行视频控制工具
     */
    async executeTool(tool, params, contactName) {
        const video = this.elements.video;
        if (!video) return { success: false };
        
        switch(tool) {
            case 'pause':
                video.pause();
                break;
            case 'play':
                video.play();
                break;
            case 'seek':
                video.currentTime = parseFloat(params) || 0;
                break;
            case 'forward':
                video.currentTime = Math.min(video.duration, video.currentTime + (parseFloat(params) || 10));
                break;
            case 'backward':
                video.currentTime = Math.max(0, video.currentTime - (parseFloat(params) || 10));
                break;
            case 'speed':
                video.playbackRate = parseFloat(params) || 1;
                break;
            case 'close_video':
            case 'switch_video':
                this.closePlayer();
                break;
            case 'danmaku':
                if (params) {
                    this.showAIDanmaku(params);
                    await this.saveAIComment(this.formatTime(video.currentTime), params);
                }
                break;
        }
        
        return { success: true, tool };
    },
    
    // ===== 设置面板 =====
    showSettingsPanel() {
        this.elements.settingsPanel.style.display = 'flex';
    },
    
    hideSettingsPanel() {
        this.elements.settingsPanel.style.display = 'none';
    },
    
    // ===== 右键菜单 =====
    _contextVideoId: null,
    
    showContextMenu(videoId, event) {
        this._contextVideoId = videoId;
        
        const menu = this.elements.contextMenu;
        const rect = this.elements.shelf.getBoundingClientRect();
        
        let x = (event.touches?.[0]?.clientX || event.clientX) - rect.left;
        let y = (event.touches?.[0]?.clientY || event.clientY) - rect.top;
        
        // 防止超出边界
        const menuWidth = 140;
        const menuHeight = 120;
        x = Math.min(x, rect.width - menuWidth);
        y = Math.min(y, rect.height - menuHeight);
        
        menu.style.left = x + 'px';
        menu.style.top = y + 'px';
        menu.style.display = 'block';
        
        if (typeof vibrate === 'function') vibrate();
    },
    
    hideContextMenu() {
        this.elements.contextMenu.style.display = 'none';
    },
    
    async handleContextAction(action) {
        const videoId = this._contextVideoId;
        if (!videoId) return;
        
        switch (action) {
            case 'edit':
                // TODO: 编辑视频信息
                alert('编辑功能开发中');
                break;
            case 'subtitle':
                // TODO: 管理字幕
                alert('字幕管理功能开发中');
                break;
            case 'delete':
                if (confirm('确定删除这个视频吗？')) {
                    await this.deleteVideo(videoId);
                }
                break;
        }
    },
    
    async deleteVideo(id) {
        try {
            await AppDB.videos.delete(id);
            await this.loadShelf();
            console.log('🎬 视频已删除:', id);
        } catch (e) {
            console.error('🎬 删除视频失败:', e);
        }
    },
    
    // ===== 工具方法 =====
    formatTime(seconds) {
        if (!seconds || isNaN(seconds)) return '00:00';
        
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = Math.floor(seconds % 60);
        
        if (h > 0) {
            return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
        }
        return `${m}:${s.toString().padStart(2, '0')}`;
    },
    
    formatSize(bytes) {
        if (!bytes) return '0B';
        const units = ['B', 'KB', 'MB', 'GB'];
        let i = 0;
        while (bytes >= 1024 && i < units.length - 1) {
            bytes /= 1024;
            i++;
        }
        return bytes.toFixed(i > 0 ? 1 : 0) + units[i];
    },
    
    async extractVideoMeta(file) {
        return new Promise((resolve, reject) => {
            const video = document.createElement('video');
            video.preload = 'metadata';
            let resolved = false;
            let objectUrl = null;
            
            const cleanup = () => {
                if (objectUrl) {
                    try {
                        video.src = '';  // 先清空 src 防止继续加载
                        video.load();    // 强制停止
                        URL.revokeObjectURL(objectUrl);
                    } catch (e) { /* 忽略 */ }
                    objectUrl = null;
                }
            };
            
            const done = (result) => {
                if (resolved) return;
                resolved = true;
                cleanup();
                resolve(result);
            };
            
            const fail = (error) => {
                if (resolved) return;
                resolved = true;
                cleanup();
                reject(error);
            };
            
            objectUrl = URL.createObjectURL(file);
            video.src = objectUrl;
            
            video.onloadedmetadata = () => {
                if (resolved) return;
                // 跳到第一秒截图
                video.currentTime = Math.min(1, video.duration / 10);
            };
            
            video.onseeked = () => {
                if (resolved) return;
                try {
                    const canvas = document.createElement('canvas');
                    canvas.width = 320;
                    canvas.height = 180;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(video, 0, 0, 320, 180);
                    
                    const cover = canvas.toDataURL('image/jpeg', 0.7);
                    done({
                        duration: video.duration,
                        cover: cover
                    });
                } catch (e) {
                    fail(new Error('截图失败'));
                }
            };
            
            video.onerror = () => {
                fail(new Error('无法加载视频'));
            };
            
            // 超时处理
            setTimeout(() => {
                fail(new Error('加载超时'));
            }, 10000);
        });
    },
    
    readFileAsDataURL(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    },
    
    readFileAsText(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsText(file);
        });
    }
};

// ========================================
// 漫画阅读器 ComicReader
// ========================================
const ComicReader = {
    // 状态
    currentComic: null,
    currentChapterIndex: 0,
    currentPageIndex: 0,
    chapters: [],
    readMode: 'scroll',  // 'scroll' 条漫 | 'page' 翻页
    pageCache: [],
    maxPageCacheSize: 3,
    
    // 临时导入数据
    _importData: null,
    _contextComicId: null,
    
    // DOM 元素缓存
    elements: {},
    
    // 设置
    settings: {},
    
    // ===== 初始化 =====
    init() {
        this.cacheElements();
        this.bindEvents();
        this.loadSettings();
        this.controlsVisible = true;  // 操作栏默认显示
        console.log('📚 ComicReader 初始化完成');
    },
    
    cacheElements() {
        this.elements = {
            shelf: document.getElementById('manga-shelf'),
            shelfGrid: document.getElementById('manga-shelf-grid'),
            shelfEmpty: document.getElementById('manga-shelf-empty'),
            reader: document.getElementById('manga-reader'),
            readerTitle: document.getElementById('manga-reader-title'),
            pageContainer: document.getElementById('manga-page-container'),
            pageImage: document.getElementById('manga-page-image'),
            scrollContainer: document.getElementById('manga-scroll-container'),
            aiDanmaku: document.getElementById('manga-ai-danmaku'),
            controls: document.getElementById('manga-controls'),
            chapterName: document.getElementById('manga-chapter-name'),
            pageInfo: document.getElementById('manga-page-info'),
            progressSlider: document.getElementById('manga-progress-slider'),
            addModal: document.getElementById('manga-add-modal'),
            reselectModal: document.getElementById('manga-reselect-modal'),
            reselectName: document.getElementById('manga-reselect-name'),
            chapterPanel: document.getElementById('manga-chapter-panel'),
            chapterList: document.getElementById('manga-chapter-list'),
            settingsPanel: document.getElementById('manga-settings-panel'),
            contextMenu: document.getElementById('manga-context-menu'),
            importInfo: document.getElementById('manga-import-info'),
            importProgress: document.getElementById('manga-import-progress'),
            progressText: document.getElementById('manga-progress-text'),
            progressBarFill: document.getElementById('manga-progress-bar-fill'),
            modalFooter: document.getElementById('manga-modal-footer'),
            nameInput: document.getElementById('manga-name-input'),
            authorInput: document.getElementById('manga-author-input'),
            coverPreview: document.getElementById('manga-cover-preview'),
            chaptersCount: document.getElementById('manga-chapters-count'),
            pagesCount: document.getElementById('manga-pages-count')
        };
    },
    
    bindEvents() {
        // 书架返回
        document.getElementById('manga-shelf-back')?.addEventListener('click', () => {
            this.hideShelf();
            const localHome = document.getElementById('shared-local-home');
            if (localHome) localHome.style.display = 'flex';
            if (typeof vibrate === 'function') vibrate();
        });
        
        // 添加按钮
        document.getElementById('manga-add-btn')?.addEventListener('click', () => {
            this.showAddModal();
            if (typeof vibrate === 'function') vibrate();
        });
        
        // 导入按钮
        document.getElementById('manga-import-zip')?.addEventListener('click', () => this.triggerImport('zip'));
        document.getElementById('manga-import-pdf')?.addEventListener('click', () => this.triggerImport('pdf'));
        document.getElementById('manga-import-folder')?.addEventListener('click', () => this.triggerImport('folder'));
        document.getElementById('manga-import-images')?.addEventListener('click', () => this.triggerImport('images'));
        
        // 添加弹窗
        document.getElementById('manga-add-close')?.addEventListener('click', () => this.hideAddModal());
        document.getElementById('manga-add-cancel')?.addEventListener('click', () => this.hideAddModal());
        document.getElementById('manga-add-confirm')?.addEventListener('click', () => this.confirmAdd());
        
        // 重选弹窗
        document.getElementById('manga-reselect-close')?.addEventListener('click', () => this.hideReselectModal());
        document.getElementById('manga-reselect-btn')?.addEventListener('click', () => this.handleReselect());
        
        // 阅读器返回
        document.getElementById('manga-reader-back')?.addEventListener('click', () => {
            this.closeReader();
            if (typeof vibrate === 'function') vibrate();
        });
        
        // 设置按钮
        document.getElementById('manga-reader-settings-btn')?.addEventListener('click', () => {
            this.showSettingsPanel();
            if (typeof vibrate === 'function') vibrate();
        });
        
        // 翻页按钮
        document.getElementById('manga-prev-page')?.addEventListener('click', () => this.prevPage());
        document.getElementById('manga-next-page')?.addEventListener('click', () => this.nextPage());
        document.getElementById('manga-prev-chapter')?.addEventListener('click', () => this.prevChapter());
        document.getElementById('manga-next-chapter')?.addEventListener('click', () => this.nextChapter());
        
        // 章节列表按钮
        document.getElementById('manga-chapters-btn')?.addEventListener('click', () => {
            this.showChapterPanel();
            if (typeof vibrate === 'function') vibrate();
        });
        
        // 章节面板关闭
        document.getElementById('manga-chapter-close')?.addEventListener('click', () => this.hideChapterPanel());
        
        // 设置面板
        document.getElementById('manga-settings-close')?.addEventListener('click', () => this.hideSettingsPanel());
        
        // 阅读模式切换
        this.elements.settingsPanel?.querySelectorAll('.manga-mode-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const mode = btn.dataset.mode;
                this.setReadMode(mode);
                if (typeof vibrate === 'function') vibrate();
            });
        });
        
        // 进度条
        this.elements.progressSlider?.addEventListener('input', (e) => {
            const value = parseInt(e.target.value);
            this.gotoPage(value);
        });
        
        // 点击页面：翻页模式翻页，中间区域切换操作栏
        this.elements.pageContainer?.addEventListener('click', (e) => {
            // 条漫模式下由 scrollContainer 处理，跳过
            if (this.readMode === 'scroll') return;
            
            const rect = this.elements.pageContainer.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const width = rect.width;
            
            // 翻页模式：左1/3上一页，右1/3下一页，中间1/3切换菜单
            if (x < width / 3) {
                this.prevPage();
            } else if (x > width * 2 / 3) {
                this.nextPage();
            } else {
                this.toggleControls();
            }
        });
        
        // 条漫滚动容器的点击事件（中间区域切换菜单）
        this.elements.scrollContainer?.addEventListener('click', (e) => {
            const rect = this.elements.scrollContainer.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const width = rect.width;
            
            // 中间1/3区域切换操作栏
            if (x > width / 3 && x < width * 2 / 3) {
                this.toggleControls();
            }
        });
        
        // 右键菜单
        this.elements.contextMenu?.addEventListener('click', (e) => {
            const action = e.target.closest('.manga-context-item')?.dataset.action;
            if (action === 'delete') {
                this.deleteComic(this._contextComicId);
            } else if (action === 'edit') {
                // TODO: 编辑功能
            }
            this.hideContextMenu();
        });
        
        // 点击其他地方关闭右键菜单
        document.addEventListener('click', (e) => {
            if (!e.target.closest('.manga-context-menu')) {
                this.hideContextMenu();
            }
        });
    },
    
    async loadSettings() {
        try {
            const record = await AppDB.comicSettings.get('manga_settings');
            if (record) {
                this.settings = record.value || {};
                this.readMode = this.settings.readMode || 'scroll';
            }
        } catch (e) {
            console.warn('📚 加载设置失败:', e);
        }
    },
    
    async saveSettings() {
        try {
            await AppDB.comicSettings.put({
                key: 'manga_settings',
                value: {
                    readMode: this.readMode,
                    ...this.settings
                }
            });
        } catch (e) {
            console.warn('📚 保存设置失败:', e);
        }
    },
    
    // 切换操作栏显示/隐藏
    toggleControls() {
        this.controlsVisible = !this.controlsVisible;
        if (this.controlsVisible) {
            this.elements.reader?.querySelector('.manga-reader-header')?.classList.add('show');
            this.elements.controls?.classList.add('show');
        } else {
            this.elements.reader?.querySelector('.manga-reader-header')?.classList.remove('show');
            this.elements.controls?.classList.remove('show');
        }
    },
    
    // ===== 书架 =====
    showShelf() {
        this.elements.shelf.style.display = 'flex';
        this.loadShelf();
    },
    
    hideShelf() {
        this.elements.shelf.style.display = 'none';
    },
    
    async loadShelf() {
        try {
            // 使用 addTime 降序排列（新添加的在前）
            const comics = await AppDB.comics.orderBy('addTime').reverse().toArray();
            
            if (comics.length === 0) {
                this.elements.shelfGrid.style.display = 'none';
                this.elements.shelfEmpty.style.display = 'flex';
                return;
            }
            
            this.elements.shelfGrid.style.display = 'grid';
            this.elements.shelfEmpty.style.display = 'none';
            
            this.elements.shelfGrid.innerHTML = comics.map(comic => `
                <div class="manga-card" data-id="${comic.id}">
                    <img class="manga-card-cover" src="${comic.cover || ''}" alt="${comic.name}">
                    <div class="manga-card-info">
                        <div class="manga-card-name">${comic.name}</div>
                        <div class="manga-card-meta">${comic.chapters?.length || 0} 话</div>
                    </div>
                </div>
            `).join('');
            
            // 绑定点击事件
            this.elements.shelfGrid.querySelectorAll('.manga-card').forEach(card => {
                card.addEventListener('click', () => {
                    const id = parseInt(card.dataset.id);
                    this.openComic(id);
                    if (typeof vibrate === 'function') vibrate();
                });
                
                // 长按菜单
                let pressTimer;
                card.addEventListener('touchstart', (e) => {
                    pressTimer = setTimeout(() => {
                        this._contextComicId = parseInt(card.dataset.id);
                        this.showContextMenu(e.touches[0].clientX, e.touches[0].clientY);
                        if (typeof vibrate === 'function') vibrate();
                    }, 500);
                });
                card.addEventListener('touchend', () => clearTimeout(pressTimer));
                card.addEventListener('touchmove', () => clearTimeout(pressTimer));
            });
        } catch (e) {
            console.error('📚 加载书架失败:', e);
        }
    },
    
    // ===== 添加漫画 =====
    showAddModal() {
        this.elements.addModal.style.display = 'flex';
        this.elements.importInfo.style.display = 'none';
        this.elements.importProgress.style.display = 'none';
        this.elements.modalFooter.style.display = 'none';
        this._importData = null;
    },
    
    hideAddModal() {
        this.elements.addModal.style.display = 'none';
        this._importData = null;
    },
    
    triggerImport(type) {
        const input = document.createElement('input');
        input.type = 'file';
        
        switch (type) {
            case 'zip':
                input.accept = '.zip,.cbz,.cbr';
                break;
            case 'pdf':
                input.accept = '.pdf';
                break;
            case 'folder':
                input.webkitdirectory = true;
                break;
            case 'images':
                input.accept = 'image/*';
                input.multiple = true;
                break;
        }
        
        input.onchange = async (e) => {
            const files = e.target.files;
            if (!files || files.length === 0) return;
            
            this.elements.importProgress.style.display = 'block';
            this.elements.progressText.textContent = '正在解析...';
            this.elements.progressBarFill.style.width = '0%';
            
            try {
                let result;
                if (type === 'zip') {
                    result = await this.parseZip(files[0]);
                } else if (type === 'pdf') {
                    result = await this.parsePdf(files[0]);
                } else if (type === 'folder') {
                    result = await this.parseFolder(files);
                } else if (type === 'images') {
                    result = await this.parseImages(files);
                }
                
                this._importData = result;
                this.showImportPreview(result);
            } catch (e) {
                console.error('📚 解析失败:', e);
                alert('解析失败: ' + e.message);
                this.elements.importProgress.style.display = 'none';
            }
        };
        
        input.click();
    },
    
    async parseZip(file) {
        // 简化实现：使用 JSZip（需要引入）
        if (typeof JSZip === 'undefined') {
            throw new Error('需要引入 JSZip 库');
        }
        
        const zip = await JSZip.loadAsync(file);
        const chapters = {};
        const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
        
        // 遍历所有文件
        const entries = Object.keys(zip.files).sort();
        let processedCount = 0;
        const totalCount = entries.length;
        
        for (const path of entries) {
            const zipEntry = zip.files[path];
            if (zipEntry.dir) continue;
            
            const ext = path.toLowerCase().match(/\.[^.]+$/)?.[0] || '';
            if (!imageExtensions.includes(ext)) continue;
            
            // 解析章节（按文件夹分）
            const parts = path.split('/');
            let chapterName = '全部';
            let fileName = parts[parts.length - 1];
            
            if (parts.length > 1) {
                chapterName = parts[parts.length - 2];
            }
            
            if (!chapters[chapterName]) {
                chapters[chapterName] = [];
            }
            
            // 读取图片
            const blob = await zipEntry.async('blob');
            const dataUrl = await this.readBlobAsDataURL(blob);
            chapters[chapterName].push({ name: fileName, data: dataUrl });
            
            processedCount++;
            this.elements.progressBarFill.style.width = (processedCount / totalCount * 100) + '%';
            this.elements.progressText.textContent = `解析中... ${processedCount}/${totalCount}`;
        }
        
        // 转换为数组格式
        const chapterArray = Object.entries(chapters).map(([title, pages]) => ({
            title,
            pages: pages.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
                        .map(p => p.data)
        }));
        
        return {
            name: file.name.replace(/\.[^.]+$/, ''),
            author: '',
            cover: chapterArray[0]?.pages[0] || '',
            chapters: chapterArray,
            totalPages: chapterArray.reduce((sum, ch) => sum + ch.pages.length, 0),
            source: 'zip',
            originalFile: file
        };
    },
    
    async parsePdf(file) {
        // PDF 解析需要 pdf.js
        if (typeof pdfjsLib === 'undefined') {
            throw new Error('需要引入 pdf.js 库');
        }
        
        const arrayBuffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
        const pages = [];
        
        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const scale = 2;
            const viewport = page.getViewport({ scale });
            
            const canvas = document.createElement('canvas');
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            const ctx = canvas.getContext('2d');
            
            await page.render({ canvasContext: ctx, viewport }).promise;
            pages.push(canvas.toDataURL('image/jpeg', 0.9));
            
            this.elements.progressBarFill.style.width = (i / pdf.numPages * 100) + '%';
            this.elements.progressText.textContent = `渲染中... ${i}/${pdf.numPages}`;
        }
        
        return {
            name: file.name.replace(/\.pdf$/i, ''),
            author: '',
            cover: pages[0] || '',
            chapters: [{ title: '全部', pages }],
            totalPages: pages.length,
            source: 'pdf',
            originalFile: file
        };
    },
    
    async parseFolder(files) {
        const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
        const chapters = {};
        
        const imageFiles = Array.from(files).filter(f => {
            const ext = f.name.toLowerCase().match(/\.[^.]+$/)?.[0] || '';
            return imageExtensions.includes(ext);
        });
        
        for (let i = 0; i < imageFiles.length; i++) {
            const file = imageFiles[i];
            const path = file.webkitRelativePath || file.name;
            const parts = path.split('/');
            
            let chapterName = '全部';
            if (parts.length > 2) {
                chapterName = parts[parts.length - 2];
            }
            
            if (!chapters[chapterName]) {
                chapters[chapterName] = [];
            }
            
            const dataUrl = await this.readFileAsDataURL(file);
            chapters[chapterName].push({ name: file.name, data: dataUrl });
            
            this.elements.progressBarFill.style.width = ((i + 1) / imageFiles.length * 100) + '%';
            this.elements.progressText.textContent = `读取中... ${i + 1}/${imageFiles.length}`;
        }
        
        const folderName = imageFiles[0]?.webkitRelativePath.split('/')[0] || '未命名';
        const chapterArray = Object.entries(chapters).map(([title, pages]) => ({
            title,
            pages: pages.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
                        .map(p => p.data)
        }));
        
        return {
            name: folderName,
            author: '',
            cover: chapterArray[0]?.pages[0] || '',
            chapters: chapterArray,
            totalPages: chapterArray.reduce((sum, ch) => sum + ch.pages.length, 0),
            source: 'folder'
        };
    },
    
    async parseImages(files) {
        const pages = [];
        const sortedFiles = Array.from(files).sort((a, b) => 
            a.name.localeCompare(b.name, undefined, { numeric: true })
        );
        
        for (let i = 0; i < sortedFiles.length; i++) {
            const dataUrl = await this.readFileAsDataURL(sortedFiles[i]);
            pages.push(dataUrl);
            
            this.elements.progressBarFill.style.width = ((i + 1) / sortedFiles.length * 100) + '%';
            this.elements.progressText.textContent = `读取中... ${i + 1}/${sortedFiles.length}`;
        }
        
        return {
            name: '未命名漫画',
            author: '',
            cover: pages[0] || '',
            chapters: [{ title: '全部', pages }],
            totalPages: pages.length,
            source: 'images'
        };
    },
    
    showImportPreview(data) {
        this.elements.importProgress.style.display = 'none';
        this.elements.importInfo.style.display = 'block';
        this.elements.modalFooter.style.display = 'flex';
        
        this.elements.nameInput.value = data.name;
        this.elements.authorInput.value = data.author;
        this.elements.coverPreview.src = data.cover;
        this.elements.chaptersCount.textContent = data.chapters.length + ' 话';
        this.elements.pagesCount.textContent = data.totalPages + ' 页';
    },
    
    async confirmAdd() {
        if (!this._importData) return;
        
        const data = this._importData;
        const name = this.elements.nameInput.value.trim() || '未命名';
        const author = this.elements.authorInput.value.trim();
        const comicId = Date.now();
        
        // 计算总大小（估算）
        let totalSize = 0;
        data.chapters.forEach(ch => {
            ch.pages.forEach(p => {
                totalSize += p.length * 0.75;  // base64 约为实际大小的 4/3
            });
        });
        
        const isLarge = totalSize > 50 * 1024 * 1024;  // 50MB
        
        let coverUrl = data.cover;
        
        // 直接使用原始章节数据（base64 存 IndexedDB）
        let processedChapters = data.chapters;
        
        const comicData = {
            id: comicId,
            name,
            author,
            cover: coverUrl,
            source: isLarge ? 'large' : 'small',
            chapters: isLarge ? data.chapters.map(ch => ({ title: ch.title, pages: null })) : processedChapters,
            totalPages: data.totalPages,
            currentChapter: 0,
            currentPage: 0,
            readMode: this.readMode,
            aiComments: {},
            addTime: Date.now(),
            lastReadTime: null
        };
        
        // 如果是大文件，保存原始文件信息
        if (isLarge) {
            comicData.originalFileName = data.originalFile?.name || '';
            comicData.originalSource = data.source;
        }
        
        try {
            await AppDB.comics.add(comicData);
            console.log('📚 漫画添加成功:', name);
            this.hideAddModal();
            await this.loadShelf();
        } catch (e) {
            console.error('📚 添加漫画失败:', e);
            alert('添加失败：' + e.message);
        }
    },
    
    // ===== 打开漫画 =====
    async openComic(id) {
        try {
            const comic = await AppDB.comics.get(id);
            if (!comic) return;
            
            this.currentComic = comic;
            this.currentChapterIndex = comic.currentChapter || 0;
            this.currentPageIndex = comic.currentPage || 0;
            this.chapters = comic.chapters || [];
            this.readMode = comic.readMode || 'scroll';
            
            if (comic.source === 'large') {
                // 大文件需要重选
                this.showReselectModal(comic);
            } else {
                this.startReading();
            }
        } catch (e) {
            console.error('📚 打开漫画失败:', e);
        }
    },
    
    showReselectModal(comic) {
        this.elements.reselectModal.style.display = 'flex';
        this.elements.reselectName.textContent = comic.originalFileName || comic.name;
    },
    
    hideReselectModal() {
        this.elements.reselectModal.style.display = 'none';
    },
    
    async handleReselect() {
        const input = document.createElement('input');
        input.type = 'file';
        
        const source = this.currentComic?.originalSource;
        if (source === 'zip') {
            input.accept = '.zip,.cbz,.cbr';
        } else if (source === 'pdf') {
            input.accept = '.pdf';
        } else {
            input.webkitdirectory = true;
        }
        
        input.onchange = async (e) => {
            const files = e.target.files;
            if (!files || files.length === 0) return;
            
            try {
                let result;
                if (source === 'zip') {
                    result = await this.parseZip(files[0]);
                } else if (source === 'pdf') {
                    result = await this.parsePdf(files[0]);
                } else {
                    result = await this.parseFolder(files);
                }
                
                // 更新章节数据（临时）
                this.chapters = result.chapters;
                this.hideReselectModal();
                this.startReading();
            } catch (e) {
                console.error('📚 重选失败:', e);
                alert('解析失败: ' + e.message);
            }
        };
        
        input.click();
    },
    
    startReading() {
        this.hideShelf();
        this.elements.reader.style.display = 'flex';
        this.elements.readerTitle.textContent = this.currentComic.name;
        
        // 默认显示操作栏
        this.controlsVisible = true;
        this.elements.reader.querySelector('.manga-reader-header')?.classList.add('show');
        this.elements.controls?.classList.add('show');
        
        // 更新阅读模式按钮
        this.elements.settingsPanel.querySelectorAll('.manga-mode-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.mode === this.readMode);
        });
        
        // 更新 SharedScreenManager
        this.updateComicContent();
        
        // 渲染页面
        this.renderPage();
        
        // 更新进度
        this.updateProgress();
        
        // 记录阅读时间
        this.saveProgress();
    },
    
    closeReader() {
        this.saveProgress();
        this.elements.reader.style.display = 'none';
        this.showShelf();
        
        SharedScreenManager.currentContent = null;
        this.pageCache = [];
        this.currentComic = null;
    },
    
    // ===== 翻页 =====
    getCurrentChapterPages() {
        return this.chapters[this.currentChapterIndex]?.pages?.length || 0;
    },
    
    nextPage() {
        const totalPages = this.getCurrentChapterPages();
        if (this.currentPageIndex < totalPages - 1) {
            this.currentPageIndex++;
            this.renderPage();
            this.updateProgress();
            this.saveProgress();
            this.updateComicContent();
            if (typeof vibrate === 'function') vibrate();
        } else if (this.currentChapterIndex < this.chapters.length - 1) {
            // 下一话
            this.nextChapter();
        }
    },
    
    prevPage() {
        if (this.currentPageIndex > 0) {
            this.currentPageIndex--;
            this.renderPage();
            this.updateProgress();
            this.saveProgress();
            this.updateComicContent();
            if (typeof vibrate === 'function') vibrate();
        } else if (this.currentChapterIndex > 0) {
            // 上一话最后一页
            this.currentChapterIndex--;
            this.currentPageIndex = this.getCurrentChapterPages() - 1;
            this.renderPage();
            this.updateProgress();
            this.saveProgress();
            this.updateComicContent();
            if (typeof vibrate === 'function') vibrate();
        }
    },
    
    gotoPage(index) {
        const totalPages = this.getCurrentChapterPages();
        if (index >= 0 && index < totalPages) {
            this.currentPageIndex = index;
            this.renderPage();
            this.updateProgress();
            this.saveProgress();
            this.updateComicContent();
        }
    },
    
    nextChapter() {
        if (this.currentChapterIndex < this.chapters.length - 1) {
            this.currentChapterIndex++;
            this.currentPageIndex = 0;
            this.renderPage();
            this.updateProgress();
            this.saveProgress();
            this.updateComicContent();
            if (typeof vibrate === 'function') vibrate();
        }
    },
    
    prevChapter() {
        if (this.currentChapterIndex > 0) {
            this.currentChapterIndex--;
            this.currentPageIndex = 0;
            this.renderPage();
            this.updateProgress();
            this.saveProgress();
            this.updateComicContent();
            if (typeof vibrate === 'function') vibrate();
        }
    },
    
    gotoChapter(index) {
        if (index >= 0 && index < this.chapters.length) {
            this.currentChapterIndex = index;
            this.currentPageIndex = 0;
            this.renderPage();
            this.updateProgress();
            this.saveProgress();
            this.updateComicContent();
            this.hideChapterPanel();
        }
    },
    
    // ===== 渲染 =====
    renderPage() {
        const chapter = this.chapters[this.currentChapterIndex];
        if (!chapter || !chapter.pages) return;
        
        if (this.readMode === 'scroll') {
            // 条漫模式
            this.elements.pageImage.style.display = 'none';
            this.elements.scrollContainer.style.display = 'block';
            
            this.elements.scrollContainer.innerHTML = chapter.pages
                .map((src, i) => `<img src="${src}" alt="第${i + 1}页" loading="lazy">`)
                .join('');
            
            // 滚动到当前页
            const targetImg = this.elements.scrollContainer.children[this.currentPageIndex];
            if (targetImg) {
                targetImg.scrollIntoView({ behavior: 'instant' });
            }
            
            // 监听滚动更新页码
            this.elements.scrollContainer.onscroll = () => {
                const scrollTop = this.elements.scrollContainer.scrollTop;
                const images = this.elements.scrollContainer.querySelectorAll('img');
                for (let i = 0; i < images.length; i++) {
                    if (images[i].offsetTop > scrollTop) {
                        if (this.currentPageIndex !== Math.max(0, i - 1)) {
                            this.currentPageIndex = Math.max(0, i - 1);
                            this.updateProgress();
                            this.updateComicContent();
                        }
                        break;
                    }
                }
            };
        } else {
            // 翻页模式
            this.elements.scrollContainer.style.display = 'none';
            this.elements.pageImage.style.display = 'block';
            this.elements.pageImage.src = chapter.pages[this.currentPageIndex] || '';
        }
        
        // 缓存当前页用于 AI
        this.updatePageCache();
    },
    
    updatePageCache() {
        const chapter = this.chapters[this.currentChapterIndex];
        if (!chapter || !chapter.pages) return;
        
        this.pageCache = [];
        
        // 当前页
        if (chapter.pages[this.currentPageIndex]) {
            this.pageCache.push(chapter.pages[this.currentPageIndex]);
        }
        
        // 前一页
        if (this.currentPageIndex > 0 && chapter.pages[this.currentPageIndex - 1]) {
            this.pageCache.unshift(chapter.pages[this.currentPageIndex - 1]);
        }
        
        // 后一页
        if (this.currentPageIndex < chapter.pages.length - 1 && chapter.pages[this.currentPageIndex + 1]) {
            this.pageCache.push(chapter.pages[this.currentPageIndex + 1]);
        }
    },
    
    updateProgress() {
        const chapter = this.chapters[this.currentChapterIndex];
        const totalPages = chapter?.pages?.length || 0;
        
        this.elements.chapterName.textContent = chapter?.title || `第${this.currentChapterIndex + 1}话`;
        this.elements.pageInfo.textContent = `${this.currentPageIndex + 1} / ${totalPages}`;
        
        this.elements.progressSlider.max = totalPages - 1;
        this.elements.progressSlider.value = this.currentPageIndex;
    },
    
    async saveProgress() {
        if (!this.currentComic) return;
        
        try {
            await AppDB.comics.update(this.currentComic.id, {
                currentChapter: this.currentChapterIndex,
                currentPage: this.currentPageIndex,
                readMode: this.readMode,
                lastReadTime: Date.now()
            });
        } catch (e) {
            console.warn('📚 保存进度失败:', e);
        }
    },
    
    // ===== 阅读模式 =====
    setReadMode(mode) {
        this.readMode = mode;
        
        this.elements.settingsPanel.querySelectorAll('.manga-mode-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.mode === mode);
        });
        
        this.renderPage();
        this.saveSettings();
        this.saveProgress();
    },
    
    toggleMode() {
        this.setReadMode(this.readMode === 'scroll' ? 'page' : 'scroll');
    },
    
    // ===== 面板 =====
    showChapterPanel() {
        this.elements.chapterPanel.style.display = 'flex';
        
        this.elements.chapterList.innerHTML = this.chapters.map((ch, i) => `
            <div class="manga-chapter-item ${i === this.currentChapterIndex ? 'active' : ''}" data-index="${i}">
                ${ch.title || '第' + (i + 1) + '话'}
            </div>
        `).join('');
        
        this.elements.chapterList.querySelectorAll('.manga-chapter-item').forEach(item => {
            item.addEventListener('click', () => {
                const index = parseInt(item.dataset.index);
                this.gotoChapter(index);
                if (typeof vibrate === 'function') vibrate();
            });
        });
    },
    
    hideChapterPanel() {
        this.elements.chapterPanel.style.display = 'none';
    },
    
    showSettingsPanel() {
        this.elements.settingsPanel.style.display = 'block';
    },
    
    hideSettingsPanel() {
        this.elements.settingsPanel.style.display = 'none';
    },
    
    showContextMenu(cx, cy) {
        const menu = this.elements.contextMenu;
        menu.style.display = 'block';
        // 修复：position: absolute 下需把 viewport 坐标转为 offsetParent 局部坐标，
        // 否则 .page 的 transform 会导致菜单偏移严重
        const parent = menu.offsetParent || document.body;
        const pRect = parent.getBoundingClientRect();
        const mRect = menu.getBoundingClientRect();
        let x = cx - pRect.left;
        let y = cy - pRect.top;
        if (x + mRect.width > pRect.width) x = pRect.width - mRect.width - 8;
        if (y + mRect.height > pRect.height) y = pRect.height - mRect.height - 8;
        menu.style.left = Math.max(8, x) + 'px';
        menu.style.top = Math.max(8, y) + 'px';
    },
    
    hideContextMenu() {
        this.elements.contextMenu.style.display = 'none';
    },
    
    // ===== 删除 =====
    async deleteComic(id) {
        if (!id) return;
        if (!confirm('确定要删除这本漫画吗？')) return;
        
        try {
            await AppDB.comics.delete(id);
            await this.loadShelf();
            console.log('📚 漫画已删除:', id);
        } catch (e) {
            console.error('📚 删除漫画失败:', e);
        }
    },
    
    // ===== AI 系统 =====
    updateComicContent() {
        if (!this.currentComic) return;
        
        const chapter = this.chapters[this.currentChapterIndex];
        
        SharedScreenManager.currentContent = {
            type: 'manga',
            platform: 'local',
            title: this.currentComic.name,
            author: this.currentComic.author,
            chapter: chapter?.title || `第${this.currentChapterIndex + 1}话`,
            chapterIndex: this.currentChapterIndex,
            currentPage: this.currentPageIndex + 1,
            totalPages: chapter?.pages?.length || 0,
            totalChapters: this.chapters.length,
            readMode: this.readMode,
            pageCache: this.pageCache,
            comicId: this.currentComic.id
        };
    },
    
    buildToolPrompt() {
        if (!this.currentComic) return '';
        
        const contactId = window.ChatManager?.currentContactId;
        const chapter = this.chapters[this.currentChapterIndex];
        const totalPages = chapter?.pages?.length || 0;
        
        let prompt = `

【漫画控制工具】
你可以通过在回复末尾添加工具指令来控制漫画阅读或发弹幕。
格式：[TOOL:工具名] 或 [TOOL:工具名(参数)]

可用工具：
• next_page - 下一页
• prev_page - 上一页
• goto_page(数字) - 跳转到本话指定页，如 goto_page(10)
• next_chapter - 下一话
• prev_chapter - 上一话
• goto_chapter(数字) - 跳转到指定话，如 goto_chapter(5)
• toggle_mode - 切换阅读模式（条漫/翻页）
• close_comic - 关闭漫画返回漫画架
• switch_comic - 打开漫画架换书
• danmaku(内容) - 发送弹幕飘过画面，如 danmaku(这画风太绝了)

当前状态：${chapter?.title || '第' + (this.currentChapterIndex + 1) + '话'} | 第${this.currentPageIndex + 1}页/共${totalPages}页 | ${this.readMode === 'scroll' ? '条漫' : '翻页'}模式`;

        // 注入AI弹幕记忆
        if (contactId && this.currentComic.aiComments?.[contactId]) {
            const comments = this.currentComic.aiComments[contactId];
            if (comments.length > 0) {
                prompt += `\n\n【你在这本漫画的弹幕记录】`;
                comments.slice(-8).forEach(c => {
                    prompt += `\n- 第${c.chapter + 1}话第${c.page + 1}页 "${c.content}"`;
                });
            }
        }
        
        return prompt;
    },
    
    parseToolFromResponse(response) {
        // 容忍空白变体：[TOOL: foo]、[TOOL : foo]、[ TOOL:foo ]、大小写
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
    
    async executeTool(tool, params, contactName) {
        switch(tool) {
            case 'next_page':
                this.nextPage();
                break;
            case 'prev_page':
                this.prevPage();
                break;
            case 'goto_page':
                this.gotoPage(parseInt(params) - 1 || 0);
                break;
            case 'next_chapter':
                this.nextChapter();
                break;
            case 'prev_chapter':
                this.prevChapter();
                break;
            case 'goto_chapter':
                this.gotoChapter(parseInt(params) - 1 || 0);
                break;
            case 'toggle_mode':
                this.toggleMode();
                break;
            case 'close_comic':
            case 'switch_comic':
                this.closeReader();
                break;
            case 'danmaku':
                if (params) {
                    this.showAIDanmaku(params);
                    await this.saveAIComment(params);
                }
                break;
        }
        
        return { success: true, tool };
    },
    
    showAIDanmaku(text) {
        const danmaku = document.createElement('div');
        danmaku.className = 'manga-danmaku-item';
        danmaku.textContent = text;
        danmaku.style.top = Math.random() * 50 + 5 + '%';
        
        this.elements.aiDanmaku.appendChild(danmaku);
        danmaku.addEventListener('animationend', () => danmaku.remove());
    },
    
    async saveAIComment(content) {
        if (!this.currentComic) return;
        
        const contactId = window.ChatManager?.currentContactId || 'default';
        
        try {
            const comic = await AppDB.comics.get(this.currentComic.id);
            if (!comic) return;
            
            const aiComments = comic.aiComments || {};
            if (!aiComments[contactId]) {
                aiComments[contactId] = [];
            }
            
            aiComments[contactId].push({
                chapter: this.currentChapterIndex,
                page: this.currentPageIndex,
                content,
                timestamp: Date.now()
            });
            
            await AppDB.comics.update(this.currentComic.id, { aiComments });
            this.currentComic.aiComments = aiComments;
        } catch (e) {
            console.warn('📚 保存AI评论失败:', e);
        }
    },
    
    // ===== 工具方法 =====
    readFileAsDataURL(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    },
    
    readBlobAsDataURL(blob) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });
    }
};

// 导出
if (typeof window !== 'undefined') {
    window.NovelReader = NovelReader;
    window.VideoPlayer = VideoPlayer;
    window.ComicReader = ComicReader;
    window.SharedScreenManager = SharedScreenManager;
    
    // 初始化
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            SharedScreenManager.init();
            NovelReader.init();
            VideoPlayer.init();
            ComicReader.init();
        });
    } else {
        SharedScreenManager.init();
        NovelReader.init();
        VideoPlayer.init();
        ComicReader.init();
    }
}
