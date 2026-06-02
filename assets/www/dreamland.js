// ===== 眠梦 App =====
// 助眠 + ASMR + 角色陪伴

// ===== 脚本引擎 =====
// 执行 AI 生成的沉浸式脚本
const ScriptEngine = {
    // 状态
    isPlaying: false,
    isPaused: false,
    session: null,
    persona: null,
    contactId: null,
    segments: [],
    currentSegmentIndex: 0,
    startTime: 0,
    elapsedTime: 0,
    timerInterval: null,

    // 背景轮播
    bgRotateIndex: 0,             // 当前背景在 session.backgrounds 的下标
    bgRotateAnchorSec: 0,         // 上次轮播/AI切换时的 elapsedTime（秒）
    isChangingBackground: false,  // changeBackground 过渡进行中（防 轮播↔AI[background] 并发覆盖）

    // AI 背景音乐
    musicAudio: null,             // 低音量循环垫底 HTMLAudioElement（独立于 currentTTS/activeAmbients）
    musicVolume: 0.18,            // 音乐音量 0-1（可在音量弹窗调节）
    musicGenerating: false,       // 是否正在生成音乐

    // 音频相关
    audioContext: null,
    activeAmbients: {},   // { soundId: { source, gain, volume } }
    currentTTS: null,     // 当前播放的 TTS Audio 对象
    ttsQueue: [],         // TTS 待播放队列

    // 对话历史
    dialogHistory: [],    // [{ role: 'ai'|'user', content: '' }]
    
    // 双缓冲队列预加载
    secondaryQueue: [],           // 预加载的下一轮脚本
    isPreloadingSecondary: false, // 是否正在预加载
    preloadPromise: null,         // 预加载 Promise（用于等待）
    allSegments: [],              // 累积所有脚本（用于回放保存）
    
    // 软暂停模式（背景音继续但降低）
    softPauseMode: false,
    
    // 用户连续输入检测
    pendingUserInputs: [],       // 待处理的用户输入列表
    lastVoiceInputTime: 0,       // 上次语音输入完成时间
    voiceInputCooldown: 5000,    // 等待用户继续说话的时间（5秒）
    voiceInputTimer: null,       // 等待计时器
    
    // 回放控制
    replayMode: false,            // 是否处于回放模式
    replayProgress: 0,            // 当前进度（秒）
    replayTotalDuration: 0,       // 总时长（秒）
    replaySegmentTimes: [],       // 每个 segment 的累计时长
    replayIsSeeking: false,       // 是否正在拖动进度条
    isSeeking: false,             // 是否正在跳转（用于中断 playAudio）
    isSkippingTTS: false,         // 用户语音互动打断时置位，让 playAudio 的 onpause 立即 resolve
    replayLoop: false,            // 循环播放开关
    
    // 结尾生成控制
    isGeneratingEnding: false,    // 是否正在生成结尾
    endingGenerated: false,       // 是否已生成结尾
    
    // UI 元素缓存
    elements: {},

    // 初始化
    init() {
        this.cacheElements();
        this.bindEvents();
    },

    cacheElements() {
        this.elements = {
            immersive: document.getElementById('dreamland-immersive'),
            bgCurrent: document.getElementById('dreamland-immersive-bg'),
            bgNext: document.getElementById('dreamland-immersive-bg-next'),
            lyricsArea: document.getElementById('dreamland-lyrics-area'),
            loading: document.getElementById('dreamland-immersive-loading'),
            loadingText: document.querySelector('.dreamland-immersive-loading .loading-text'),
            plusBtn: document.getElementById('dreamland-plus-btn'),
            timer: document.getElementById('dreamland-timer'),
            pauseBtn: document.getElementById('dreamland-pause-btn'),
            talkBtn: document.getElementById('dreamland-talk-btn'),
            endBtn: document.getElementById('dreamland-end-btn'),
            voiceOptions: document.getElementById('dreamland-voice-options'),
            voiceText: document.getElementById('dreamland-voice-text'),
            editModal: document.getElementById('dreamland-edit-modal'),
            editTextarea: document.getElementById('dreamland-edit-textarea'),
            volumeModal: document.getElementById('dreamland-volume-modal'),
            volumeContent: document.getElementById('dreamland-volume-content')
        };
    },

    bindEvents() {
        // 暂停按钮
        if (this.elements.pauseBtn) {
            this.elements.pauseBtn.addEventListener('click', () => {
                vibrate();
                this.togglePause();
            });
        }

        // 说话按钮
        if (this.elements.talkBtn) {
            this.elements.talkBtn.addEventListener('click', () => {
                vibrate();
                this.startVoiceInput();
            });
        }

        // 结束按钮
        if (this.elements.endBtn) {
            this.elements.endBtn.addEventListener('click', () => {
                vibrate();
                this.confirmEnd();
            });
        }

        // +号按钮（音量调节）
        if (this.elements.plusBtn) {
            this.elements.plusBtn.addEventListener('click', () => {
                vibrate();
                this.showVolumeModal();
            });
        }

        // 音量弹窗关闭
        const volumeClose = document.getElementById('dreamland-volume-close');
        if (volumeClose) {
            volumeClose.addEventListener('click', () => {
                vibrate();
                this.hideVolumeModal();
            });
        }

        // 语音选项按钮
        const voiceSendBtn = document.getElementById('dreamland-voice-send');
        const voiceEditBtn = document.getElementById('dreamland-voice-edit');
        const voiceCancelBtn = document.getElementById('dreamland-voice-cancel');

        if (voiceSendBtn) {
            voiceSendBtn.addEventListener('click', () => {
                vibrate();
                this.sendVoiceText();
            });
        }
        if (voiceEditBtn) {
            voiceEditBtn.addEventListener('click', () => {
                vibrate();
                this.showEditModal();
            });
        }
        if (voiceCancelBtn) {
            voiceCancelBtn.addEventListener('click', () => {
                vibrate();
                this.hideVoiceOptions();
            });
        }

        // 编辑弹窗按钮
        const editCancelBtn = document.getElementById('dreamland-edit-cancel');
        const editSendBtn = document.getElementById('dreamland-edit-send');

        if (editCancelBtn) {
            editCancelBtn.addEventListener('click', () => {
                vibrate();
                this.hideEditModal();
            });
        }
        if (editSendBtn) {
            editSendBtn.addEventListener('click', () => {
                vibrate();
                this.sendEditedText();
            });
        }
    },
    
    // ===== 屏幕常亮 Wake Lock =====
    wakeLock: null,
    
    async requestWakeLock() {
        try {
            if ('wakeLock' in navigator) {
                this.wakeLock = await navigator.wakeLock.request('screen');
                console.log('[眠梦] 屏幕常亮已启用');
                
                // 监听释放事件（如用户切换标签页）
                this.wakeLock.addEventListener('release', () => {
                    console.log('[眠梦] 屏幕常亮被释放');
                    // 如果还在播放，尝试重新请求
                    if (this.isPlaying && !this.isPaused) {
                        this.requestWakeLock();
                    }
                });
            } else {
                console.warn('[眠梦] 此浏览器不支持屏幕常亮 API');
            }
        } catch (err) {
            console.error('[眠梦] 请求屏幕常亮失败:', err);
        }
    },
    
    async releaseWakeLock() {
        if (this.wakeLock) {
            try {
                await this.wakeLock.release();
                this.wakeLock = null;
                console.log('[眠梦] 屏幕常亮已关闭');
            } catch (e) {
                console.error('[眠梦] 释放屏幕常亮失败:', e);
            }
        }
    },

    // ===== 会话启动 =====
    async start(session) {
        try {
            this.session = session;
            this.contactId = session.contactId;
            this.ttsProvider = session.ttsProvider || 'minimax';
            this.isPlaying = true;
            this.isPaused = false;
            this.softPauseMode = false;
            this.isSeeking = false;
            this.dialogHistory = [];
            this.segments = [];
            this.currentSegmentIndex = 0;
            this.elapsedTime = 0;
            this.bgRotateIndex = 0;
            this.bgRotateAnchorSec = 0;
            this.isChangingBackground = false;
            this.stopMusic();

            // 清空预加载队列
            this.secondaryQueue = [];
            this.isPreloadingSecondary = false;
            this.preloadPromise = null;

            // 清空上一次的气泡内容
            if (this.elements.lyricsArea) {
                this.elements.lyricsArea.innerHTML = '';
            }

            // 加载人设
            await this.loadPersona();

            // 显示沉浸界面
            this.showImmersive();

            // 初始化音频上下文
            this.initAudioContext();
            
            // 请求屏幕常亮
            await this.requestWakeLock();

            // 开场并行生成/取用 AI 背景音乐（fire-and-forget，不阻塞脚本生成）
            this.startMusicForSession();

            // 显示加载状态（回放模式跳过动画）
            if (!session.isReplay) {
                this.showLoading('正在进入专属于你的眠梦时刻...');
            }

            // 生成初始脚本
            await this.generateInitialScript();
        } catch (e) {
            console.error('启动沉浸式播放失败:', e);
            this.showRetry('启动失败: ' + e.message);
        }
    },

    async loadPersona() {
        try {
            // 从联系人 ID 加载人设
            const contacts = await AppDB.contacts.toArray();
            const contact = contacts.find(c => c.id === this.contactId);
            if (contact) {
                // 尝试关联人设
                const personas = await AppDB.personas.toArray();
                this.persona = personas.find(p => 
                    p.wechatId === contact.wechatId || 
                    p.name === contact.nickname
                ) || {
                    name: contact.nickname || this.session?.contactName || '未知',
                    bio: '',
                    wechatId: contact.wechatId
                };
            } else {
                // 没找到联系人，使用 session 中的信息
                this.persona = {
                    name: this.session?.contactName || '未知',
                    bio: ''
                };
            }
        } catch (e) {
            console.error('加载人设失败:', e);
            this.persona = { 
                name: this.session?.contactName || '未知', 
                bio: '' 
            };
        }
    },

    initAudioContext() {
        if (!this.audioContext) {
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
        }
        if (this.audioContext.state === 'suspended') {
            this.audioContext.resume();
        }
    },

    showImmersive() {
        if (this.elements.immersive) {
            this.elements.immersive.classList.add('active');
            // 设置初始背景（如果有选择的背景，显示第一张）
            if (this.elements.bgCurrent) {
                const firstBg = this.session?.backgrounds?.[0];
                if (firstBg?.url) {
                    this.setBgLayer(this.elements.bgCurrent, firstBg.url);
                } else {
                    this.setBgLayer(this.elements.bgCurrent, '#1a1a1a');
                }
            }
        }
    },

    hideImmersive() {
        if (this.elements.immersive) {
            this.elements.immersive.classList.remove('active');
        }
    },

    showLoading(text) {
        if (this.elements.loading) {
            this.elements.loading.style.display = 'flex';
            // 隐藏重试按钮
            const retryBtn = this.elements.loading.querySelector('.dreamland-retry-btn');
            if (retryBtn) retryBtn.style.display = 'none';
        }
        if (this.elements.loadingText) {
            this.elements.loadingText.textContent = text;
        }
        // 隐藏控制区
        const controls = document.querySelector('.dreamland-controls');
        if (controls) controls.style.display = 'none';
    },

    hideLoading() {
        if (this.elements.loading) {
            this.elements.loading.style.display = 'none';
        }
        // 显示控制区
        const controls = document.querySelector('.dreamland-controls');
        if (controls) controls.style.display = 'flex';
    },

    showRetry(errorMsg) {
        if (this.elements.loading) {
            this.elements.loading.style.display = 'flex';
        }
        if (this.elements.loadingText) {
            this.elements.loadingText.textContent = errorMsg;
        }
        // 显示重试按钮
        let retryBtn = this.elements.loading?.querySelector('.dreamland-retry-btn');
        if (!retryBtn && this.elements.loading) {
            retryBtn = document.createElement('button');
            retryBtn.className = 'dreamland-retry-btn';
            retryBtn.textContent = '重试';
            retryBtn.addEventListener('click', () => {
                vibrate();
                this.showLoading('正在重新加载...');
                this.generateInitialScript();
            });
            this.elements.loading.appendChild(retryBtn);
        }
        if (retryBtn) retryBtn.style.display = 'block';
        
        // 添加返回按钮
        let backBtn = this.elements.loading?.querySelector('.dreamland-back-btn');
        if (!backBtn && this.elements.loading) {
            backBtn = document.createElement('button');
            backBtn.className = 'dreamland-back-btn';
            backBtn.textContent = '返回';
            backBtn.addEventListener('click', () => {
                vibrate();
                this.hideImmersive();
                this.reset();
            });
            this.elements.loading.appendChild(backBtn);
        }
        if (backBtn) backBtn.style.display = 'block';
    },

    // ===== 回放进度条控制 =====
    calculateSegmentTimes() {
        this.replaySegmentTimes = [0];
        let total = 0;
        
        for (const seg of this.segments) {
            if (seg.type === 'speech') {
                // 估算 TTS 时长：中文约 4 字/秒
                const text = seg.content.replace(/<[^>]*>/g, '').replace(/\([^)]*\)/g, '');
                const charCount = text.length;
                total += Math.max(2, charCount / 4);
            } else if (seg.type === 'pause') {
                total += seg.duration || 1;
            } else {
                total += 0.5;  // ambient/background 切换约 0.5 秒
            }
            this.replaySegmentTimes.push(total);
        }
        
        this.replayTotalDuration = total;
        this.replayProgress = 0;
        console.log(`[眠梦回放] 预估总时长: ${Math.floor(total / 60)}分${Math.floor(total % 60)}秒`);
    },
    
    showReplayControls() {
        // 动态创建进度条
        let bar = document.getElementById('dreamland-replay-bar');
        if (!bar && this.elements.immersive) {
            bar = document.createElement('div');
            bar.id = 'dreamland-replay-bar';
            bar.className = 'dreamland-replay-bar';
            bar.innerHTML = `
                <span class="replay-time-current">00:00</span>
                <input type="range" class="replay-slider" id="dreamland-replay-slider" 
                    min="0" max="${this.replayTotalDuration}" value="0" step="1">
                <span class="replay-time-total">${this.formatReplayTime(this.replayTotalDuration)}</span>
                <button class="replay-loop-btn" id="dreamland-replay-loop" title="循环播放">
                    <i class="fa-solid fa-repeat"></i>
                </button>
            `;
            this.elements.immersive.appendChild(bar);
            
            // 绑定滑块事件
            const slider = document.getElementById('dreamland-replay-slider');
            if (slider) {
                // 开始拖动
                slider.addEventListener('mousedown', () => {
                    this.replayIsSeeking = true;
                });
                slider.addEventListener('touchstart', () => {
                    this.replayIsSeeking = true;
                });
                
                // 拖动中
                slider.addEventListener('input', (e) => {
                    this.updateReplayTimeDisplay(parseFloat(e.target.value));
                });
                
                // 结束拖动 - 跳转
                slider.addEventListener('mouseup', (e) => {
                    this.seekReplay(parseFloat(e.target.value));
                    this.replayIsSeeking = false;
                });
                slider.addEventListener('touchend', (e) => {
                    this.seekReplay(parseFloat(slider.value));
                    this.replayIsSeeking = false;
                });
            }
            
            // 绑定循环按钮事件
            const loopBtn = document.getElementById('dreamland-replay-loop');
            if (loopBtn) {
                loopBtn.addEventListener('click', () => {
                    vibrate();
                    this.replayLoop = !this.replayLoop;
                    loopBtn.classList.toggle('active', this.replayLoop);
                    DreamlandManager.showToast(this.replayLoop ? '循环播放已开启' : '循环播放已关闭', 1500);
                });
            }
        }
        
        if (bar) bar.style.display = 'flex';
    },
    
    hideReplayControls() {
        const bar = document.getElementById('dreamland-replay-bar');
        if (bar) bar.style.display = 'none';
    },
    
    formatReplayTime(seconds) {
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    },
    
    updateReplayTimeDisplay(currentTime) {
        const currentEl = document.querySelector('.replay-time-current');
        if (currentEl) {
            currentEl.textContent = this.formatReplayTime(currentTime);
        }
    },
    
    updateReplayProgress() {
        if (this.replayIsSeeking) return;  // 拖动中不更新
        
        const slider = document.getElementById('dreamland-replay-slider');
        if (slider) slider.value = this.replayProgress;
        this.updateReplayTimeDisplay(this.replayProgress);
    },
    
    // 跳转到指定时间点
    async seekReplay(targetTime) {
        console.log(`[眠梦回放] 跳转到 ${this.formatReplayTime(targetTime)}`);
        
        // 标记正在 seek
        this.isSeeking = true;
        
        // 找到对应的 segment 索引
        let targetIndex = 0;
        for (let i = 0; i < this.replaySegmentTimes.length; i++) {
            if (this.replaySegmentTimes[i] > targetTime) {
                targetIndex = Math.max(0, i - 1);
                break;
            }
            if (i === this.replaySegmentTimes.length - 1) {
                targetIndex = i;
            }
        }
        
        // 停止当前 TTS（这会触发 playAudio 的 resolve）
        if (this.currentTTS) {
            this.currentTTS.pause();
            this.currentTTS = null;
        }
        
        // 更新位置
        this.currentSegmentIndex = targetIndex;
        this.replayProgress = targetTime;
        
        // 更新显示
        this.updateReplayProgress();
        
        // 短暂延迟后取消 seek 标记，让 executeSegments 继续
        await new Promise(r => setTimeout(r, 50));
        this.isSeeking = false;
        
        DreamlandManager.showToast(`跳转到 ${this.formatReplayTime(targetTime)}`, 1000);
    },

    // ===== 计时器 =====
    startTimer() {
        this.timerInterval = setInterval(() => {
            if (!this.isPaused) {
                this.elapsedTime = Math.floor((Date.now() - this.startTime) / 1000);
                this.updateTimerDisplay();
                this.checkDuration();
                this.tickBackgroundCarousel();
            }
        }, 1000);
    },

    updateTimerDisplay() {
        if (this.elements.timer) {
            const mins = Math.floor(this.elapsedTime / 60);
            const secs = this.elapsedTime % 60;
            this.elements.timer.textContent = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
        }
    },

    checkDuration() {
        if (!this.session || !this.isPlaying) return;
        const duration = this.session.duration;
        
        // 持续模式（duration=0）不检查时长
        if (duration <= 0) return;
        
        const maxSeconds = duration * 60;
        const remainingSeconds = maxSeconds - this.elapsedTime;
        
        // 剩余120秒且未生成结尾时，触发结尾生成
        if (remainingSeconds <= 120 && remainingSeconds > 0 && 
            !this.isGeneratingEnding && !this.endingGenerated && !this.session.isReplay) {
            this.generateEndingScript();
        }
        
        // 时间到了
        if (this.elapsedTime >= maxSeconds) {
            this.endSession(true);  // 自动结束
        }
    },
    
    // 背景轮播：每 backgroundInterval 分钟切到下一张（多图时生效）
    tickBackgroundCarousel() {
        if (!this.isPlaying) return;             // 会话已结束（含 checkDuration 触发的自动结束）
        const s = this.session;
        if (!s) return;
        const interval = s.backgroundInterval;
        const bgs = s.backgrounds;
        if (!interval || interval <= 0) return;          // 未开启轮播
        if (!bgs || bgs.length < 2) return;              // 少于2张无需轮播
        if (this.softPauseMode || this.isSeeking || this.isChangingBackground) return;  // 互动/跳转/切换中跳过
        if (this.elapsedTime - this.bgRotateAnchorSec < interval * 60) return;  // 未到间隔
        this.bgRotateAnchorSec = this.elapsedTime;
        this.bgRotateIndex = (this.bgRotateIndex + 1) % bgs.length;
        const next = bgs[this.bgRotateIndex];
        if (next && next.url) {
            this.changeBackground(next.url);     // 不 await：计时器回调不应被 2s 过渡阻塞
        }
    },

    // ===== 结尾脚本生成 =====
    async generateEndingScript() {
        if (this.isGeneratingEnding || this.endingGenerated) return;
        this.isGeneratingEnding = true;
        
        console.log('[眠梦] 即将结束，生成收尾脚本...');
        
        try {
            const context = await this.buildDreamlandContext();
            const session = this.session;
            
            // 获取最近对话
            const recentDialogues = this.dialogHistory
                .slice(-8)
                .map(d => `${d.role === 'ai' ? 'AI' : '用户'}: ${d.content}`)
                .join('\n');
            
            const prompt = `【重要】本次眠梦即将在约2分钟后结束，请根据当前场景和人设生成自然的收尾内容。

【AI 人设】
${context.aiPersonaInfo || ''}

【场景描述】
${session.sceneText}

【最近对话】
${recentDialogues || '(无)'}

【可用环境音】
${session.ambientPool.map(a => a.name).join('、') || '无'}

【要求】
1. 约1-2分钟的收尾内容
2. 收尾风格应符合场景氛围和人设性格
3. 可以包含告别语或结束语
4. 氛围音可以逐渐变化或淡出
5. 让结束感觉自然，不要戛然而止
6. 输出语言必须为${this.getLanguageName(session.language || 'zh')}
${session.language !== 'zh' && session.showTranslation ? '7. 附带中文翻译，格式: 外语内容|||中文翻译' : ''}

【输出格式】
请输出一系列脚本片段，每个片段用 --- 分隔。每个片段格式为：
[类型] 内容

类型说明：
- [speech] 你说的话
- [ambient:音效名:音量] 播放/调整环境音，音量0-1
- [ambient:音效名:stop] 停止环境音
- [pause:秒数] 静默等待`;

            const response = await this.callAI(prompt);
            const endingSegments = this.parseScript(response);
            
            if (endingSegments.length > 0) {
                // 清空后续内容，用结尾脚本替换
                this.segments = this.segments.slice(0, this.currentSegmentIndex + 1);
                this.segments = this.segments.concat(endingSegments);
                
                // 清空预加载队列（不再需要续写）
                this.secondaryQueue = [];
                this.isPreloadingSecondary = false;
                
                this.endingGenerated = true;
                console.log(`[眠梦] 收尾脚本生成完成，共 ${endingSegments.length} 个 segment`);
            }
        } catch (e) {
            console.error('[眠梦] 生成收尾脚本失败:', e);
        } finally {
            this.isGeneratingEnding = false;
        }
    },

    // ===== 暂停控制 =====
    togglePause() {
        this.isPaused = !this.isPaused;
        
        if (this.elements.pauseBtn) {
            this.elements.pauseBtn.classList.toggle('paused', this.isPaused);
            this.elements.pauseBtn.innerHTML = this.isPaused ? '▶' : '⏸';
        }

        // 暂停/恢复音频
        if (this.currentTTS) {
            if (this.isPaused) {
                this.currentTTS.pause();
            } else {
                this.currentTTS.play();
            }
        }

        // 暂停/恢复背景音乐
        if (this.musicAudio) {
            if (this.isPaused) {
                this.musicAudio.pause();
            } else {
                this.musicAudio.play().catch(() => {});
            }
        }

        // 暂停/恢复环境音
        Object.values(this.activeAmbients).forEach(ambient => {
            if (ambient.gain) {
                ambient.gain.gain.value = this.isPaused ? 0 : ambient.volume;
            }
        });
    },

    // ===== 软暂停控制（背景音继续但降低）=====
    enterSoftPause() {
        this.softPauseMode = true;
        
        // 背景音降到 70%
        Object.values(this.activeAmbients).forEach(ambient => {
            if (ambient.gain) {
                this.fadeGain(ambient.gain, ambient.volume, ambient.volume * 0.7, 300);
            }
        });
        
        // 跳过当前 TTS：置位 isSkippingTTS，让 playAudio 的 onpause 立即 resolve，
        // 使 executeSegments 主循环越过这一段、停在下方 softPause 等待门，互动结束后再继续
        if (this.currentTTS) {
            this.isSkippingTTS = true;
            const wasPaused = this.currentTTS.paused;
            this.currentTTS.pause();
            // 规范：对已暂停的媒体调用 pause() 不会再派发 'pause' 事件，
            // 此时（如先硬暂停再点说话）手动派发一次，确保 onpause 跳过逻辑被执行
            if (wasPaused) {
                this.currentTTS.dispatchEvent(new Event('pause'));
            }
        }
    },

    exitSoftPause() {
        this.softPauseMode = false;
        
        // 背景音恢复 100%
        this.restoreAmbientVolume();
    },

    // 仅恢复背景音音量（不解除软暂停）
    restoreAmbientVolume() {
        Object.values(this.activeAmbients).forEach(ambient => {
            if (ambient.gain) {
                this.fadeGain(ambient.gain, ambient.volume * 0.7, ambient.volume, 300);
            }
        });
    },

    // ===== 思考中指示器 =====
    showThinkingIndicator() {
        if (!this.elements.lyricsArea) return;
        this.hideThinkingIndicator();
        
        const thinking = document.createElement('div');
        thinking.id = 'dreamland-thinking';
        thinking.className = 'dreamland-bubble-ai dreamland-thinking';
        thinking.innerHTML = '<span>.</span><span>.</span><span>.</span>';
        this.elements.lyricsArea.appendChild(thinking);
        this.elements.lyricsArea.scrollTop = this.elements.lyricsArea.scrollHeight;
    },

    hideThinkingIndicator() {
        document.getElementById('dreamland-thinking')?.remove();
    },

    // ===== 气泡显示 =====
    maxBubbles: 10,  // 最多显示的气泡数量

    addBubble(text, isUser = false) {
        if (!this.elements.lyricsArea) return;

        // 清理情绪标签和停顿标记（仅用于显示）
        let displayText = text;
        let translationText = '';
        
        if (!isUser) {
            // 检查是否有翻译（格式：外语内容|||中文翻译）
            if (text.includes('|||')) {
                const parts = text.split('|||');
                displayText = parts[0].trim();
                translationText = parts[1]?.trim() || '';
            }
            
            displayText = displayText
                .replace(/\([^)]*\)/g, '')           // 移除 (breath), (sighs) 等
                .replace(/<#[\d.]+#>/g, '')          // 移除 <#1.5#> 等停顿标记
                .replace(/\s{2,}/g, ' ')             // 合并多余空格
                .trim();
                
            if (translationText) {
                translationText = translationText
                    .replace(/\([^)]*\)/g, '')
                    .replace(/<#[\d.]+#>/g, '')
                    .replace(/\s{2,}/g, ' ')
                    .trim();
            }
        }

        const bubble = document.createElement('div');
        bubble.className = isUser ? 'dreamland-bubble-user' : 'dreamland-bubble-ai';
        
        // 如果有翻译，显示双语
        if (translationText && !isUser) {
            bubble.innerHTML = `
                <div class="dreamland-bubble-main">${displayText}</div>
                <div class="dreamland-bubble-translation">${translationText}</div>
            `;
        } else {
            bubble.textContent = displayText;
        }
        
        this.elements.lyricsArea.appendChild(bubble);

        // 记录对话历史（保留原始内容）
        this.dialogHistory.push({
            role: isUser ? 'user' : 'ai',
            content: text
        });

        // 限制气泡数量，超过则移除最上面的
        const bubbles = this.elements.lyricsArea.querySelectorAll('.dreamland-bubble-ai, .dreamland-bubble-user');
        if (bubbles.length > this.maxBubbles) {
            bubbles[0].remove();
        }

        // 滚动到底部
        this.elements.lyricsArea.scrollTop = this.elements.lyricsArea.scrollHeight;
    },

    // 统一设置背景层：渐变/图片走 backgroundImage（CSS 已给 cover/center），纯色走 backgroundColor，
    // 绝不用 background 简写——简写会把 background-size/position 重置为 auto/0% 覆盖 CSS 的 cover/center
    setBgLayer(el, value) {
        if (!el || !value) return;
        if (value.startsWith('#')) {
            el.style.backgroundImage = 'none';
            el.style.backgroundColor = value;
        } else if (value.startsWith('linear-gradient') || value.startsWith('radial-gradient')) {
            el.style.backgroundColor = '';
            el.style.backgroundImage = value;
        } else {
            el.style.backgroundColor = '';
            el.style.backgroundImage = `url(${value})`;
        }
    },

    // ===== 背景切换 =====
    async changeBackground(urlOrGradient) {
        if (!this.elements.bgNext || !this.elements.bgCurrent) return;
        if (this.isChangingBackground) return;  // 上次过渡未完成则跳过，避免两次过渡互相覆盖
        this.isChangingBackground = true;
        try {

        // 预设下一层背景并淡入
        this.setBgLayer(this.elements.bgNext, urlOrGradient);
        this.elements.bgNext.style.opacity = '1';

        // 等待过渡
        await new Promise(r => setTimeout(r, 2000));

        // 切换层
        this.setBgLayer(this.elements.bgCurrent, urlOrGradient);
        this.elements.bgNext.style.opacity = '0';

        } finally {
            this.isChangingBackground = false;
        }
    },

    // ===== 环境音管理 =====
    async playAmbient(soundId, volume = 0.5, fadeIn = true) {
        // 如果已经在播放，调整音量即可
        if (this.activeAmbients[soundId]) {
            this.adjustAmbientVolume(soundId, volume);
            return;
        }

        try {
            let source;
            
            // 检查是否是内置音效
            const isBuiltin = ['white', 'pink', 'brown', 'wind'].includes(soundId);
            
            if (isBuiltin) {
                source = this.createBuiltinSound(soundId);
            } else {
                // Freesound 或自定义音效
                const url = this.getAmbientUrl(soundId);
                if (!url) return;
                
                const response = await fetch(url);
                const arrayBuffer = await response.arrayBuffer();
                const audioBuffer = await this.audioContext.decodeAudioData(arrayBuffer);
                source = this.audioContext.createBufferSource();
                source.buffer = audioBuffer;
                source.loop = true;
            }

            const gainNode = this.audioContext.createGain();
            gainNode.gain.value = fadeIn ? 0 : volume;

            source.connect(gainNode);
            gainNode.connect(this.audioContext.destination);
            source.start();

            this.activeAmbients[soundId] = {
                source,
                gain: gainNode,
                volume
            };

            // 淡入
            if (fadeIn) {
                this.fadeGain(gainNode, 0, volume, 2000);
            }
        } catch (e) {
            console.error('播放环境音失败:', e);
        }
    },

    createBuiltinSound(type) {
        // 复用 DreamlandManager 的生成器
        switch (type) {
            case 'white': return DreamlandManager.createWhiteNoise(this.audioContext);
            case 'pink': return DreamlandManager.createPinkNoise(this.audioContext);
            case 'brown': return DreamlandManager.createBrownNoise(this.audioContext);
            case 'wind': return DreamlandManager.createWindSound(this.audioContext);
            default: return null;
        }
    },

    getAmbientUrl(soundId) {
        // 从会话的 ambientPool 中查找 URL
        const ambient = this.session.ambientPool.find(a => a.id === soundId);
        return ambient?.url || null;
    },

    adjustAmbientVolume(soundId, volume) {
        const ambient = this.activeAmbients[soundId];
        if (ambient) {
            ambient.volume = volume;
            this.fadeGain(ambient.gain, ambient.gain.gain.value, volume, 500);
        }
    },

    async stopAmbient(soundId, fadeOut = true) {
        const ambient = this.activeAmbients[soundId];
        if (!ambient) return;

        if (fadeOut) {
            await this.fadeGain(ambient.gain, ambient.volume, 0, 2000);
        }

        try {
            ambient.source.stop();
        } catch (e) {}

        delete this.activeAmbients[soundId];
    },

    fadeGain(gainNode, from, to, duration) {
        return new Promise(resolve => {
            const startTime = Date.now();
            const update = () => {
                const elapsed = Date.now() - startTime;
                const progress = Math.min(elapsed / duration, 1);
                gainNode.gain.value = from + (to - from) * progress;
                if (progress < 1) {
                    requestAnimationFrame(update);
                } else {
                    resolve();
                }
            };
            update();
        });
    },

    stopAllAmbients() {
        Object.keys(this.activeAmbients).forEach(id => {
            this.stopAmbient(id, false);
        });
    },

    // ===== TTS 播放 =====
    // 估算一句话朗读时长（秒），与 calculateSegmentTimes 进度估算同一口径
    estimateSpeechDuration(text) {
        const clean = (text || '')
            .replace(/<[^>]*>/g, '')
            .replace(/\([^)]*\)/g, '')
            .replace(/\|\|\|[\s\S]*/, '');
        return Math.max(2, clean.length / 4);
    },

    // 不可重试的 TTS 错误（配置缺失 / 克隆音色失效）——重试也不会成功
    isFatalTTSError(err) {
        const msg = (err && err.message) || '';
        return msg.includes('配置 MiniMax') || msg.includes('voice_id') || msg.includes('access');
    },

    // 可中断停顿：到时 / 结束 / 回放跳转 / 段落被切走 时立即返回
    waitInterruptible(ms) {
        return new Promise(resolve => {
            const start = Date.now();
            const idx = this.currentSegmentIndex;
            const tick = () => {
                if (!this.isPlaying || this.isSeeking || this.currentSegmentIndex !== idx) {
                    return resolve();
                }
                if (Date.now() - start >= ms) return resolve();
                setTimeout(tick, 100);
            };
            tick();
        });
    },

    async playTTS(text) {
        // 分离外语和翻译，TTS 只朗读外语部分
        let speechText = text;
        if (text.includes('|||')) speechText = text.split('|||')[0].trim();
        // 清理情绪/停顿标签（MiniMax turbo 不支持）
        const ttsText = speechText
            .replace(/\([^)]*\)/g, '')
            .replace(/<#[\d.]+#>/g, '')
            .replace(/\s{2,}/g, ' ')
            .trim();

        // 气泡只在此处显示一次（dialogHistory 也仅在 addBubble 内 push 一次，顺序不变）
        this.addBubble(text, false);

        try {
            const voiceConfig = await VoiceManager.getContactVoice(this.contactId);

            // 按本次助眠会话选择的 provider 取音色 ID
            // 不依赖 voiceConfig.enabled（入口已校验音色 ID，这里仅保险）
            const provider = this.ttsProvider || voiceConfig?.provider || 'minimax';
            const usedVoiceId = provider === 'fish' ? voiceConfig?.fishVoiceId : voiceConfig?.voiceId;

            if (!usedVoiceId) {
                // 双保险：入口已拦截，万一异常按朗读时长停顿避免快进
                await this.waitInterruptible(this.estimateSpeechDuration(ttsText) * 1000);
                return;
            }

            let audioUrl = null;
            // 缓存共享（任意 provider 生成过都命中，二次播放免转换）
            const cached = await VoiceManager.getCachedVoice(this.contactId, ttsText);
            if (cached && cached.audio) {
                audioUrl = cached.audio;
            } else {
                // language_boost 仅 MiniMax 适用，Fish 自动识别多语言
                const usedLanguage = provider === 'minimax' ? (voiceConfig?.language || '') : '';
                const maxAttempts = 3;
                let lastErr = null;
                for (let attempt = 1; attempt <= maxAttempts; attempt++) {
                    try {
                        audioUrl = await VoiceManager.generateVoice(
                            ttsText, usedVoiceId, voiceConfig?.speed || 1.0, usedLanguage, provider
                        );
                        lastErr = null;
                        break;
                    } catch (voiceError) {
                        lastErr = voiceError;
                        console.error(`[眠梦] TTS 生成失败 (${attempt}/${maxAttempts}):`, voiceError.message);
                        if (this.isFatalTTSError(voiceError) || attempt === maxAttempts) break;
                        await this.waitInterruptible(1500 * attempt);  // 退避重试，期间不快进
                    }
                }

                if (audioUrl) {
                    await VoiceManager.cacheVoice(this.contactId, ttsText, audioUrl, usedVoiceId);
                } else {
                    if (lastErr && this.isFatalTTSError(lastErr)) {
                        DreamlandManager.showToast('克隆音色无法使用，请在微信语音设置中重新生成');
                    } else {
                        DreamlandManager.showToast('语音生成失败，已跳过这句');
                    }
                    // 重试用尽：按朗读时长停顿，保持节奏与进度，不再轰炸 API
                    await this.waitInterruptible(this.estimateSpeechDuration(ttsText) * 1000);
                    return;
                }
            }

            // 会话已结束（用户按结束）则不再出声
            if (!this.isPlaying) return;
            await this.playAudio(audioUrl);

        } catch (e) {
            console.error('[眠梦] TTS 播放失败:', e);
            // 浏览器自动播放拦截：明确告知 + 监听任意点击重试解锁（一次性，照搬视频通话 _ttsSpeak）
            if (e && (e.name === 'NotAllowedError' || /not allowed|gesture/i.test(String((e && e.message) || '')))) {
                DreamlandManager.showToast('浏览器拦截了自动播放，请在屏幕任意处点一下开启声音', 3000);
                if (!this._audioRetryHooked) {
                    this._audioRetryHooked = true;
                    const retry = () => {
                        this._audioRetryHooked = false;
                        document.removeEventListener('click', retry, true);
                        document.removeEventListener('touchend', retry, true);
                        if (window.VoiceManager && typeof VoiceManager.unlockAudio === 'function') VoiceManager.unlockAudio();
                    };
                    document.addEventListener('click', retry, true);
                    document.addEventListener('touchend', retry, true);
                }
            }
            await this.waitInterruptible(this.estimateSpeechDuration(ttsText) * 1000);
        }
    },

    playAudio(url) {
        return new Promise((resolve, reject) => {
            if (this.currentTTS) {
                this.currentTTS.pause();
                this.currentTTS = null;
            }

            const audio = new Audio(url);
            this.currentTTS = audio;

            audio.onended = () => {
                this.currentTTS = null;
                resolve();
            };

            audio.onerror = (e) => {
                this.currentTTS = null;
                reject(e);
            };
            
            // 监听暂停事件（seek 或 skip 时会触发）
            audio.onpause = () => {
                // 如果是 seek 触发的暂停，立即 resolve 让流程继续
                if (this.isSeeking) {
                    this.currentTTS = null;
                    resolve();
                }
                // 如果是跳过 TTS（用户交互后使用新脚本），也 resolve
                if (this.isSkippingTTS) {
                    this.isSkippingTTS = false;
                    this.currentTTS = null;
                    resolve();
                }
            };

            if (this.isPaused) {
                // 如果处于暂停状态，等待恢复后播放
                const checkPaused = () => {
                    // 该音频已被跳过/替换（互动打断后 currentTTS 被置空或换新），放弃重播，避免孤儿重播
                    if (this.currentTTS !== audio) {
                        resolve();
                        return;
                    }
                    if (!this.isPaused) {
                        audio.play().catch(e => {
                            console.error('[眠梦] TTS 播放被阻止:', e);
                            this.currentTTS = null;
                            resolve(); // 播放失败也要 resolve，让流程继续
                        });
                    } else {
                        setTimeout(checkPaused, 100);
                    }
                };
                checkPaused();
            } else {
                audio.play().catch(e => {
                    console.error('[眠梦] TTS 播放被阻止:', e);
                    this.currentTTS = null;
                    resolve(); // 播放失败也要 resolve，让流程继续
                });
            }
        });
    },

    // ===== 脚本生成 =====
    async generateInitialScript() {
        try {
            // 回放模式：使用保存的脚本内容
            if (this.session.isReplay && this.session.savedSegments) {
                this.replayMode = true;
                this.segments = this.session.savedSegments;
                this.dialogHistory = this.session.savedDialogHistory || [];
                
                // 计算每个 segment 的时长（用于进度条）
                this.calculateSegmentTimes();
                
                // 显示回放进度条
                this.showReplayControls();
                
                // 启动计时器（回放模式也需要）
                this.startTime = Date.now();
                this.startTimer();
                
                this.hideLoading();
                
                // 开始执行保存的脚本
                await this.executeSegments();
                return;
            }
            
            // 正常模式：生成新脚本
            this.replayMode = false;
            
            // 构建上下文
            const context = await this.buildDreamlandContext();
            
            // 构建 prompt
            const prompt = this.buildScriptPrompt(context, true);
            
            // 调用 AI
            const response = await this.callAI(prompt);
            
            // 解析脚本
            this.segments = this.parseScript(response);
            
            // 累积保存所有脚本（用于回放）
            this.allSegments = [...this.segments];
            
            // 成功后才启动计时器
            this.startTime = Date.now();
            this.startTimer();
            
            this.hideLoading();
            
            // 开始执行
            await this.executeSegments();
            
        } catch (e) {
            console.error('生成初始脚本失败:', e);
            this.showRetry('生成失败: ' + e.message);
        }
    },

    // 语言代码转名称
    getLanguageName(code) {
        const names = {
            'zh': '中文',
            'en': 'English',
            'ja': '日本語',
            'ko': '한국어',
            'fr': 'Français',
            'de': 'Deutsch',
            'es': 'Español',
            'ru': 'Русский'
        };
        return names[code] || '中文';
    },

    async buildDreamlandContext() {
        // 复用 wechat.js 的 buildFullAIContext，但移除天气/位置
        if (typeof buildFullAIContext === 'function') {
            const fullContext = await buildFullAIContext(this.persona, this.contactId, []);
            return {
                aiPersonaInfo: fullContext.aiPersonaInfo,
                userPersonaInfo: fullContext.userPersonaInfo,
                relationshipInfo: fullContext.relationshipInfo,
                worldbookContent: fullContext.worldbookContent,
                memoryContent: fullContext.memoryContent,
                // 移除 timeContext 因为场景自带时间设定
            };
        }
        return {};
    },

    // 获取脚本生成要求（统一要求，供初始生成、续写、互动后续写共用）
    getScriptRequirements(isInitial = true) {
        const session = this.session;
        
        // 获取最近对话历史摘要（用于防重复）
        const recentTexts = this.dialogHistory
            .filter(d => d.role === 'ai')
            .slice(-15)
            .map(d => {
                // 清理情绪标签，只保留纯文本
                let text = d.content
                    .replace(/\([^)]*\)/g, '')
                    .replace(/<#[\d.]+#>/g, '')
                    .replace(/\|\|\|.*/g, '')  // 移除翻译部分
                    .trim();
                return text.substring(0, 60);  // 截取前60字
            })
            .filter(t => t.length > 0);
        
        // 获取最近使用的环境音
        const recentAmbients = [];
        for (let i = Math.max(0, this.segments.length - 30); i < this.segments.length; i++) {
            const seg = this.segments[i];
            if (seg?.type === 'ambient' && seg.name && !recentAmbients.includes(seg.name)) {
                recentAmbients.push(seg.name);
            }
        }
        
        let requirements = `【要求】
1. 生成充足的内容，约 ${isInitial ? '5-8分钟' : '4-5分钟'}，宁多勿少
2. 语言风格符合人设性格，自然真实，不要模板化
3. 适当使用 MiniMax 情绪标签如 (breath)、(sighs)、(humming) 和停顿 <#秒数#>
4. 自然地融入环境音和背景变化，让氛围有层次感
5. 内容要符合场景设定自然展开
6. 不要有任何说明文字，只输出脚本片段
7. 输出语言必须为${this.getLanguageName(session.language || 'zh')}
8. 保持语音密度，避免连续多个 [pause] 或 [ambient]，[speech] 之间的间隔不要太长
9. 每段 [speech] 内容可长可短，根据情境自然变化，不要刻意控制字数`;

        // 续写时增加接续点
        if (!isInitial) {
            // 获取最后5句完整的台词
            const lastSpeeches = this.dialogHistory
                .filter(d => d.role === 'ai')
                .slice(-5)
                .map(d => d.content.replace(/\([^)]*\)/g, '').replace(/<#[\d.]+#>/g, '').replace(/\|\|\|.*/g, '').trim());
            
            if (lastSpeeches.length > 0) {
                requirements = `【重要：这是续写内容】
你正在继续之前的脚本，请自然衔接，不要重复已说过的内容。

【当前进展 - 最后说的几句话】
${lastSpeeches.map((t, i) => `${i + 1}. ${t}`).join('\n')}

请从这里自然续接，不要重复以上内容。

` + requirements;
            }
        }

        // 防重复要求
        if (recentTexts.length > 0) {
            requirements += `

【严禁重复】以下是之前已说过的内容关键词，绝对不要重复类似的话题或表达：
${recentTexts.map(t => `- ${t}`).join('\n')}

【续写原则】
- 绝对不要重复已说过的话，即使换一种说法也不行
- 话题必须向前推进，不能回到之前的内容
- 对于前文已经做过的事不要重复做
- 引入全新的话题或意象`;
        }
        
        // 环境音变化要求
        if (recentAmbients.length > 0) {
            requirements += `

【环境音要求】最近使用过: ${recentAmbients.join('、')}
请适当切换不同的环境音，让氛围有变化。可以调整音量或更换音效。`;
        }

        if (session.language !== 'zh' && session.showTranslation) {
            requirements += `\n\n【翻译要求】每句话后必须附带中文翻译，格式: [speech] 外语内容|||中文翻译`;
        }
        
        return requirements;
    },

    buildScriptPrompt(context, isInitial = true) {
        const session = this.session;
        const historyStr = this.dialogHistory.map(d => 
            `${d.role === 'ai' ? 'AI' : '用户'}: ${d.content}`
        ).join('\n');

        let prompt = `你是一个沉浸式角色陪伴脚本编写专家。请根据以下信息生成一段连续的沉浸式陪伴脚本。

【AI 人设】
${context.aiPersonaInfo || ''}

【用户人设】
${context.userPersonaInfo || ''}

【关系设定】
${context.relationshipInfo || ''}

【世界书/背景知识】
${context.worldbookContent || ''}

【长期记忆】
${context.memoryContent || ''}

【场景描述】
${session.sceneText}

${session.aiReason ? `【AI 推荐理由】\n${session.aiReason}` : ''}

【对话历史】
${historyStr || '(刚开始)'}

【可用环境音】
${session.ambientPool.map(a => a.name).join('、') || '无'}

【可用背景图】
${session.backgrounds.map(b => b.name).join('、') || '无'}

【输出格式】
请输出一系列脚本片段，每个片段用 --- 分隔。每个片段格式为：
[类型] 内容

类型说明：
- [speech] 你说的话，可使用情绪标签如(breath)、(sighs)、(humming)等
- [ambient:音效名:音量] 播放/调整环境音，音量0-1
- [ambient:音效名:stop] 停止环境音
- [background:背景名] 切换背景图
- [pause:秒数] 静默等待

示例：
---
[ambient:雨声:0.3]
---
[background:雨夜]
---
[speech] (sighs)外面下着雨呢...<#1.5#>你听，雨打在窗户上的声音...(breath)
---
[pause:3]
---
[speech] 今天累了吧...(humming)来，靠在我身上...

${this.getScriptRequirements(isInitial)}`;

        return prompt;
    },

    parseScript(response) {
        const segments = [];
        const parts = response.split('---').map(p => p.trim()).filter(p => p);

        for (const part of parts) {
            const match = part.match(/^\[([^\]]+)\]\s*([\s\S]*)$/);
            if (!match) continue;

            const typeStr = match[1];
            const content = match[2].trim();

            if (typeStr === 'speech') {
                segments.push({ type: 'speech', content });
            } else if (typeStr.startsWith('ambient:')) {
                const [, name, action] = typeStr.split(':');
                if (action === 'stop') {
                    segments.push({ type: 'ambient_stop', name });
                } else {
                    segments.push({ type: 'ambient', name, volume: parseFloat(action) || 0.5 });
                }
            } else if (typeStr.startsWith('background:')) {
                const name = typeStr.split(':')[1];
                segments.push({ type: 'background', name });
            } else if (typeStr.startsWith('pause:')) {
                const seconds = parseFloat(typeStr.split(':')[1]) || 1;
                segments.push({ type: 'pause', duration: seconds });
            }
        }

        return segments;
    },

    async executeSegments() {
        // 开始播放后立即触发预加载下一轮（双缓冲）
        if (!this.session.isReplay && !this.isPreloadingSecondary && this.secondaryQueue.length === 0) {
            this.preloadSecondaryQueue();
        }
        
        while (this.currentSegmentIndex < this.segments.length && this.isPlaying) {
            // 等待暂停或软暂停解除（软暂停用于用户语音输入期间）
            while ((this.isPaused || this.softPauseMode) && this.isPlaying) {
                await new Promise(r => setTimeout(r, 100));
            }

            if (!this.isPlaying) break;

            const segment = this.segments[this.currentSegmentIndex];
            await this.executeSegment(segment);
            this.currentSegmentIndex++;
        }
        
        // 当前队列播完，检查是否需要继续
        if (this.isPlaying && !this.session.isReplay) {
            await this.switchToSecondaryQueue();
        } else if (this.isPlaying && this.session.isReplay && this.replayLoop) {
            // 回放模式且开启循环：重置到开头重新播放
            console.log('[眠梦回放] 循环播放，从头开始');
            this.currentSegmentIndex = 0;
            this.replayProgress = 0;
            this.updateReplayProgress();
            DreamlandManager.showToast('循环播放中...', 1500);
            await this.executeSegments();
        }
    },
    
    // 切换到预加载队列
    async switchToSecondaryQueue() {
        if (this.secondaryQueue.length > 0) {
            // 预加载完成，无缝切换
            console.log('[眠梦] 切换到预加载队列，共', this.secondaryQueue.length, '个 segment');
            
            // 累积保存到 allSegments（用于回放）
            this.allSegments.push(...this.secondaryQueue);
            
            this.segments = this.secondaryQueue;
            this.secondaryQueue = [];
            this.currentSegmentIndex = 0;
            
            // 继续播放
            await this.executeSegments();
        } else if (this.isPreloadingSecondary) {
            // 预加载中，显示等待提示并等待完成
            console.log('[眠梦] 预加载中，等待...');
            this.showLoadingBubble();
            
            try {
                await this.preloadPromise;
                this.hideLoadingBubble();
                
                if (this.secondaryQueue.length > 0 && this.isPlaying) {
                    // 累积保存到 allSegments（用于回放）
                    this.allSegments.push(...this.secondaryQueue);
                    
                    this.segments = this.secondaryQueue;
                    this.secondaryQueue = [];
                    this.currentSegmentIndex = 0;
                    await this.executeSegments();
                }
            } catch (e) {
                console.error('[眠梦] 等待预加载失败:', e);
                this.hideLoadingBubble();
                // 重试一次
                await this.retryPreload();
            }
        } else {
            // 没有预加载也没在加载中，触发新的预加载
            console.log('[眠梦] 触发紧急预加载');
            this.showLoadingBubble();
            await this.preloadSecondaryQueue();
            this.hideLoadingBubble();
            
            if (this.secondaryQueue.length > 0 && this.isPlaying) {
                // 累积保存到 allSegments（用于回放）
                this.allSegments.push(...this.secondaryQueue);
                
                this.segments = this.secondaryQueue;
                this.secondaryQueue = [];
                this.currentSegmentIndex = 0;
                await this.executeSegments();
            }
        }
    },
    
    // 预加载下一轮脚本
    async preloadSecondaryQueue() {
        if (this.isPreloadingSecondary) return;
        this.isPreloadingSecondary = true;
        
        console.log('[眠梦] 开始预加载下一轮脚本...');
        
        this.preloadPromise = (async () => {
            try {
                const context = await this.buildDreamlandContext();
                const prompt = this.buildScriptPrompt(context, false);
                const response = await this.callAIWithRetry(prompt);
                const newSegments = this.parseScript(response);
                
                if (newSegments.length > 0) {
                    this.secondaryQueue = newSegments;
                    console.log('[眠梦] 预加载完成，共', newSegments.length, '个 segment');
                } else {
                    throw new Error('解析脚本为空');
                }
            } catch (e) {
                console.error('[眠梦] 预加载失败:', e);
                throw e;
            } finally {
                this.isPreloadingSecondary = false;
            }
        })();
        
        return this.preloadPromise;
    },
    
    // 重试预加载
    async retryPreload() {
        DreamlandManager.showToast('正在重新加载内容...', 2000);
        await new Promise(r => setTimeout(r, 1000));
        
        try {
            await this.preloadSecondaryQueue();
            if (this.secondaryQueue.length > 0 && this.isPlaying) {
                this.segments = this.secondaryQueue;
                this.secondaryQueue = [];
                this.currentSegmentIndex = 0;
                await this.executeSegments();
            }
        } catch (e) {
            // 二次失败，给用户选择
            this.showGenerationError();
        }
    },
    
    // 显示加载中气泡
    showLoadingBubble() {
        if (!this.elements.lyricsArea) return;
        this.hideLoadingBubble();
        
        const bubble = document.createElement('div');
        bubble.id = 'dreamland-loading-bubble';
        bubble.className = 'dreamland-bubble-ai dreamland-thinking';
        bubble.innerHTML = '<span>.</span><span>.</span><span>.</span>';
        this.elements.lyricsArea.appendChild(bubble);
        this.elements.lyricsArea.scrollTop = this.elements.lyricsArea.scrollHeight;
    },
    
    hideLoadingBubble() {
        document.getElementById('dreamland-loading-bubble')?.remove();
    },
    
    // 显示生成错误对话框
    showGenerationError() {
        const modal = document.createElement('div');
        modal.className = 'dreamland-error-modal';
        modal.innerHTML = `
            <div class="dreamland-error-content">
                <div class="dreamland-error-title">内容生成失败</div>
                <div class="dreamland-error-msg">可能是网络不稳定，请稍后重试</div>
                <div class="dreamland-error-actions">
                    <button class="dreamland-error-retry">重试</button>
                    <button class="dreamland-error-end">结束本次</button>
                </div>
            </div>
        `;
        
        modal.querySelector('.dreamland-error-retry').addEventListener('click', () => {
            modal.remove();
            this.retryPreload();
        });
        
        modal.querySelector('.dreamland-error-end').addEventListener('click', () => {
            modal.remove();
            this.endSession(false);
        });
        
        document.body.appendChild(modal);
    },

    async executeSegment(segment) {
        // 回放模式：更新进度条
        if (this.replayMode && this.currentSegmentIndex < this.replaySegmentTimes.length) {
            this.replayProgress = this.replaySegmentTimes[this.currentSegmentIndex];
            this.updateReplayProgress();
        }
        
        switch (segment.type) {
            case 'speech':
                await this.playTTS(segment.content);
                break;
            case 'ambient':
                const ambientId = this.findAmbientId(segment.name);
                if (ambientId) {
                    await this.playAmbient(ambientId, segment.volume);
                }
                break;
            case 'ambient_stop':
                const stopId = this.findAmbientId(segment.name);
                if (stopId) {
                    await this.stopAmbient(stopId);
                }
                break;
            case 'background':
                const bgUrl = this.findBackgroundUrl(segment.name);
                if (bgUrl) {
                    await this.changeBackground(bgUrl);
                    this.bgRotateAnchorSec = this.elapsedTime;  // AI切换后重新计间隔，避免紧接着又轮播
                }
                break;
            case 'pause':
                await new Promise(r => setTimeout(r, segment.duration * 1000));
                break;
        }
    },

    findAmbientId(name) {
        const ambient = this.session.ambientPool.find(a => 
            a.name.includes(name) || name.includes(a.name)
        );
        return ambient?.id || null;
    },

    findBackgroundUrl(name) {
        const bg = this.session.backgrounds.find(b => 
            b.name.includes(name) || name.includes(b.name)
        );
        return bg?.url || null;
    },

    isGeneratingMore: false,
    
    // 带重试的 AI 调用
    async callAIWithRetry(prompt, maxRetries = 3, options = {}) {
        let lastError;

        for (let i = 0; i < maxRetries; i++) {
            try {
                const result = await this.callAI(prompt, options);
                return result;
            } catch (e) {
                lastError = e;
                console.error(`[眠梦] AI 调用失败 (${i + 1}/${maxRetries}):`, e);
                
                if (i < maxRetries - 1) {
                    DreamlandManager.showToast(`生成遇到问题，正在重试 (${i + 1}/3)...`, 2000);
                    await new Promise(r => setTimeout(r, 2000 * (i + 1)));
                }
            }
        }
        
        throw lastError;
    },
    
    // 保留旧函数兼容（但不再使用）
    async generateMoreScript() {
        // 已被 preloadSecondaryQueue 替代
    },

    // ===== 用户语音输入 =====
    recognizedText: '',
    speechRecognition: null,

    async startVoiceInput() {
        // 再点 = 停（按当前模式停；照搬视频通话 startCallSpeech 重入处理）
        if (this._dreamSpeechActive) {
            if (this._dreamSpeechMode === 'native') { try { if (typeof NativeApp !== 'undefined') NativeApp.stopSpeech(''); } catch (e) {} }
            else if (this._dreamSpeechMode === 'asr-native') { try { if (typeof NativeApp !== 'undefined') NativeApp.stopRecord(''); } catch (e) {} }
            else if (this._dreamSpeechMode === 'asr-web') { try { if (this._dreamMediaRec && this._dreamMediaRec.state !== 'inactive') this._dreamMediaRec.stop(); } catch (e) {} }
            else if (this.speechRecognition) { try { this.speechRecognition.stop(); } catch (e) {} }
            return;
        }

        // 如果在等待期内再次点击，清除计时器（表示用户要继续说）
        if (this.voiceInputTimer) {
            clearTimeout(this.voiceInputTimer);
            this.voiceInputTimer = null;
        }

        // 如果不是软暂停状态，进入软暂停（背景音降到70%）
        if (!this.softPauseMode) {
            this.enterSoftPause();
        }

        const talkBtn = this.elements.talkBtn;
        const finish = () => {
            this._dreamSpeechActive = false;
            this._dreamSpeechMode = null;
            this._dreamMediaRec = null;
            this.speechRecognition = null;
            if (talkBtn) talkBtn.classList.remove('recording');
        };
        // 识别完成 → 走 dreamland 已有的 onVoiceInputComplete（其内已处理空文本 exitSoftPause）
        const fill = (text) => {
            this.onVoiceInputComplete((text || '').trim());
        };
        // 失败兜底（仅非 onVoiceInputComplete 路径用）：无待处理输入时退出软暂停，避免背景音永久压低
        const onFailure = () => {
            if (this.pendingUserInputs.length === 0) {
                this.exitSoftPause();
                if (this.isPaused) this.togglePause();
            }
        };

        // 0) 用户配了 ASR → 优先"录音 → 转写"（双端通用、最可靠，再点麦克风=停并识别）
        let asrCfg = null;
        try { asrCfg = window.VoiceManager ? await window.VoiceManager.getAsrConfig() : null; } catch (e) {}
        if (asrCfg && asrCfg.url && asrCfg.key) {
            // APK：原生 MediaRecorder
            if (typeof NativeApp !== 'undefined' && NativeApp.isNative && typeof NativeApp.startRecord === 'function') {
                this._dreamSpeechActive = true;
                this._dreamSpeechMode = 'asr-native';
                if (talkBtn) talkBtn.classList.add('recording');
                const tid = setTimeout(() => { try { NativeApp.stopRecord(''); } catch (e) {} }, 15000);
                try {
                    const audioB64 = await NativeApp.startRecord();
                    clearTimeout(tid);
                    finish();
                    const txt = await window.VoiceManager.transcribe(audioB64, 'audio/m4a', 'a.m4a');
                    fill(txt);
                } catch (e) {
                    clearTimeout(tid);
                    finish();
                    DreamlandManager.showToast('语音转文字失败：' + ((e && e.message) || ''));
                    onFailure();
                }
                return;
            }
            // 网页：MediaRecorder + getUserMedia
            if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia && typeof MediaRecorder !== 'undefined') {
                let stream;
                try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
                catch (e) { DreamlandManager.showToast('麦克风不可用：' + ((e && e.message) || '')); onFailure(); return; }
                let recM;
                try { recM = new MediaRecorder(stream); }
                catch (e) { try { stream.getTracks().forEach(t => t.stop()); } catch (_) {} DreamlandManager.showToast('录音不可用'); onFailure(); return; }
                this._dreamSpeechActive = true;
                this._dreamSpeechMode = 'asr-web';
                this._dreamMediaRec = recM;
                if (talkBtn) talkBtn.classList.add('recording');
                const chunks = [];
                recM.ondataavailable = (ev) => { if (ev.data && ev.data.size) chunks.push(ev.data); };
                recM.onstop = async () => {
                    try { stream.getTracks().forEach(t => t.stop()); } catch (_) {}
                    finish();
                    try {
                        const blob = new Blob(chunks, { type: recM.mimeType || 'audio/webm' });
                        const b64 = await new Promise((res, rej) => {
                            const fr = new FileReader();
                            fr.onload = () => res(String(fr.result).split(',')[1] || '');
                            fr.onerror = () => rej(new Error('读取录音失败'));
                            fr.readAsDataURL(blob);
                        });
                        const txt = await window.VoiceManager.transcribe(b64, recM.mimeType || 'audio/webm', 'a.webm');
                        fill(txt);
                    } catch (e) {
                        DreamlandManager.showToast('语音转文字失败：' + ((e && e.message) || ''));
                        onFailure();
                    }
                };
                try { recM.start(); }
                catch (e) { try { stream.getTracks().forEach(t => t.stop()); } catch (_) {} finish(); DreamlandManager.showToast('录音启动失败'); onFailure(); return; }
                setTimeout(() => { if (this._dreamSpeechMode === 'asr-web' && this._dreamMediaRec === recM && recM.state !== 'inactive') { try { recM.stop(); } catch (e) {} } }, 15000);
                return;
            }
            // 配了 ASR 但无录音手段 → 继续往下尝试原生/Web Speech
        }

        // 1) APK 原生 SpeechRecognizer
        if (typeof NativeApp !== 'undefined' && NativeApp.isNative && typeof NativeApp.startSpeech === 'function') {
            this._dreamSpeechActive = true;
            this._dreamSpeechMode = 'native';
            if (talkBtn) talkBtn.classList.add('recording');
            try {
                const text = await NativeApp.startSpeech('zh-CN');
                finish();
                fill(text);
                return;
            } catch (e) {
                finish();
                const msg = String((e && e.message) || '');
                if (msg.indexOf('NOT_IMPLEMENTED') === -1) {
                    DreamlandManager.showToast(msg && msg !== 'Native speech timeout' ? msg : '语音识别失败');
                    onFailure();
                    return;
                }
            }
        }

        // 2) Web Speech API（浏览器兜底）
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) {
            DreamlandManager.showToast((typeof NativeApp !== 'undefined' && NativeApp.isNative) ? '请在 设置-语音识别 配置后使用' : '设备不支持语音识别');
            onFailure();
            return;
        }
        let rec;
        try { rec = new SR(); } catch (e) { DreamlandManager.showToast('设备不支持语音识别'); onFailure(); return; }
        this._dreamSpeechActive = true;
        this._dreamSpeechMode = 'web';
        this.speechRecognition = rec;
        rec.lang = 'zh-CN';
        rec.continuous = false;
        rec.interimResults = true;
        let recognized = '';
        let _ended = false;
        const handleEnd = () => {
            if (_ended) return;
            _ended = true;
            finish();
            this.onVoiceInputComplete(recognized);
        };
        rec.onresult = (ev) => {
            let finalT = '', interimT = '';
            for (let i = ev.resultIndex; i < ev.results.length; i++) {
                if (ev.results[i].isFinal) finalT += ev.results[i][0].transcript;
                else interimT += ev.results[i][0].transcript;
            }
            recognized = finalT || interimT;
        };
        rec.onend = handleEnd;
        rec.onerror = (event) => {
            console.error('语音识别错误:', event.error);
            if (event.error !== 'no-speech') {
                DreamlandManager.showToast('语音识别失败');
            }
            handleEnd();
        };
        try { rec.start(); }
        catch (e) { finish(); DreamlandManager.showToast('语音识别启动失败'); onFailure(); return; }
        if (talkBtn) talkBtn.classList.add('recording');
        setTimeout(() => { if (this._dreamSpeechMode === 'web' && this.speechRecognition === rec) { try { rec.stop(); } catch (e) {} } }, 10000);
    },

    // 语音识别得到结果后调用
    onVoiceInputComplete(text) {
        if (!text || !text.trim()) {
            // 没有识别到内容
            if (this.pendingUserInputs.length === 0) {
                // 第一次就没识别到，恢复
                this.exitSoftPause();
                if (this.isPaused) this.togglePause();
            }
            return;
        }
        
        // 清除之前的等待计时器
        if (this.voiceInputTimer) {
            clearTimeout(this.voiceInputTimer);
            this.voiceInputTimer = null;
        }
        
        // 添加到待处理列表
        this.pendingUserInputs.push(text.trim());
        this.lastVoiceInputTime = Date.now();
        
        // 显示用户气泡
        this.addBubble(text.trim(), true);
        
        // 设置等待计时器（5秒后如果用户没有继续说话，就处理）
        this.voiceInputTimer = setTimeout(() => {
            this.processAllPendingInputs();
        }, this.voiceInputCooldown);
        
        // 提示用户可以继续说
        DreamlandManager.showToast('继续说话或等待回复...', 2000);
    },

    // 处理所有待处理输入
    async processAllPendingInputs() {
        if (this.pendingUserInputs.length === 0) {
            console.log('[眠梦] 没有待处理的用户输入');
            return;
        }
        
        // 合并所有输入
        const allUserText = this.pendingUserInputs.join('。');
        const inputCount = this.pendingUserInputs.length;
        this.pendingUserInputs = [];  // 清空
        this.voiceInputTimer = null;
        
        console.log(`[眠梦] 开始处理用户输入，共 ${inputCount} 条: ${allUserText}`);
        
        // 显示思考中
        this.showThinkingIndicator();
        DreamlandManager.showToast('正在思考回复...', 2000);
        
        try {
            // 生成 AI 回复（完整上下文）
            console.log('[眠梦] 调用 AI 生成回复...');
            const aiResponse = await this.generateContextualAIResponse(allUserText);
            console.log('[眠梦] AI 回复生成成功:', aiResponse?.substring(0, 50) + '...');
            
            if (!aiResponse || !aiResponse.trim()) {
                throw new Error('AI 返回空回复');
            }
            
            // 隐藏思考中
            this.hideThinkingIndicator();
            
            // 【提前判断】是否需要重新生成后续脚本
            const shouldRegenerate = this.shouldRegenerateScript(allUserText, inputCount);
            
            // 【异步启动】如果需要重新生成，立即开始（不等待）
            let regeneratePromise = null;
            if (shouldRegenerate) {
                console.log('[眠梦] 需要重新生成后续脚本，异步启动生成...');
                regeneratePromise = this.regenerateAfterInteraction(allUserText, aiResponse);
            } else {
                console.log('[眠梦] 将继续原脚本');
            }
            
            // 恢复背景音（但脚本仍暂停，等 AI 回复播完）
            this.restoreAmbientVolume();
            
            // 播放 AI 回复
            console.log('[眠梦] 播放 TTS...');
            await this.playTTS(aiResponse);
            console.log('[眠梦] TTS 播放完成');
            
            // 短暂停顿
            await new Promise(r => setTimeout(r, 800));
            
            if (shouldRegenerate) {
                // 【新脚本路径】等待新脚本生成完成
                if (regeneratePromise) {
                    try {
                        // 最多等待 15 秒
                        const timeout = new Promise((_, reject) => 
                            setTimeout(() => reject(new Error('生成超时')), 15000)
                        );
                        this.showLoadingBubble();
                        await Promise.race([regeneratePromise, timeout]);
                        this.hideLoadingBubble();
                        console.log('[眠梦] 新脚本生成完成');
                    } catch (e) {
                        console.warn('[眠梦] 等待新脚本超时或失败:', e);
                        this.hideLoadingBubble();
                        DreamlandManager.showToast('内容生成较慢，继续原脚本', 2000);
                    }
                }
            }
            
            // 退出软暂停，让 executeSegments 循环继续
            this.exitSoftPause();
            
        } catch (e) {
            console.error('[眠梦] 处理用户输入失败:', e);
            this.hideThinkingIndicator();
            this.exitSoftPause();
            
            // 显示错误提示
            DreamlandManager.showToast('回复生成失败，请稍后再试', 3000);
            
            // 恢复播放
            if (this.isPaused) this.togglePause();
        }
    },

    // 判断是否需要重新生成后续脚本
    shouldRegenerateScript(userText, inputCount) {
        // 条件1：用户说了多句话（连续点击多次语音）
        if (inputCount > 1) {
            return true;
        }
        
        // 条件2：用户提问（包含问号或疑问词）
        if (userText.includes('?') || userText.includes('？')) {
            return true;
        }
        if (/什么|为什么|怎么|哪里|哪个|谁|几|多少|是不是|能不能|可不可以/.test(userText)) {
            return true;
        }
        
        // 条件3：明显话题转换
        if (/对了|话说|说起来|那个|其实|突然|你知道/.test(userText)) {
            return true;
        }
        
        // 条件4：输入较长（超过20字，可能是新话题）
        if (userText.length > 20) {
            return true;
        }
        
        // 默认：继续原脚本（简短回应如"嗯"、"好的"等）
        return false;
    },

    // 生成带完整上下文的 AI 回复
    async generateContextualAIResponse(userText) {
        const context = await this.buildDreamlandContext();
        const session = this.session;
        
        const prompt = `你正在进行一场沉浸式角色陪伴。用户刚刚对你说话了，请用符合人设的方式自然回应。

【AI 人设】
${context.aiPersonaInfo || ''}

【用户人设】
${context.userPersonaInfo || ''}

【关系设定】
${context.relationshipInfo || ''}

【世界书/背景知识】
${context.worldbookContent || ''}

【长期记忆】
${context.memoryContent || ''}

【场景描述】
${session.sceneText}

【最近对话历史】
${this.dialogHistory.slice(-10).map(d => 
    `${d.role === 'ai' ? 'AI' : '用户'}: ${d.content}`
).join('\n')}

【用户刚才说】
${userText}

【要求】
1. 用符合人设性格的方式自然回应
2. 保持场景氛围，自然延续对话
3. 可以使用情绪标签 (breath)、(sighs)、(humming) 等
4. 输出语言必须为${this.getLanguageName(session.language || 'zh')}${session.language !== 'zh' && session.showTranslation ? '\n5. 附带中文翻译，格式: 外语内容|||中文翻译' : ''}

【输出】
直接输出回复内容，不要任何前缀或说明`;

        return await this.callAI(prompt);
    },

    // 重新生成后续脚本（与初始生成要求一致）
    async regenerateAfterInteraction(userText, aiResponse) {
        this.isGeneratingMore = true;
        
        const context = await this.buildDreamlandContext();
        const session = this.session;
        
        const prompt = `你是一个沉浸式 ASMR 脚本编写专家。用户刚刚与你进行了互动，请根据互动内容自然地继续生成后续脚本。

【AI 人设】
${context.aiPersonaInfo || ''}

【用户人设】
${context.userPersonaInfo || ''}

【关系设定】
${context.relationshipInfo || ''}

【世界书/背景知识】
${context.worldbookContent || ''}

【长期记忆】
${context.memoryContent || ''}

【场景描述】
${session.sceneText}

【刚才的互动】
用户: ${userText}
你的回复: ${aiResponse}

【对话历史】
${this.dialogHistory.slice(-10).map(d => 
    `${d.role === 'ai' ? 'AI' : '用户'}: ${d.content}`
).join('\n')}

【可用环境音】
${session.ambientPool.map(a => a.name).join('、') || '无'}

【可用背景图】
${session.backgrounds.map(b => b.name).join('、') || '无'}

【输出格式】
请输出一系列脚本片段，每个片段用 --- 分隔。每个片段格式为：
[类型] 内容

类型说明：
- [speech] 你说的话，可使用情绪标签如(breath)、(sighs)、(humming)等
- [ambient:音效名:音量] 播放/调整环境音，音量0-1
- [ambient:音效名:stop] 停止环境音
- [background:背景名] 切换背景图
- [pause:秒数] 静默等待

【特别要求】
从刚才的互动自然过渡，不要突兀转换，自然回归场景氛围。

${this.getScriptRequirements(false)}`;

        try {
            const response = await this.callAI(prompt);
            const newSegments = this.parseScript(response);
            
            // 保留5个原脚本作为备用
            const backupSegments = this.segments.slice(
                this.currentSegmentIndex + 1, 
                this.currentSegmentIndex + 6
            );
            
            // 替换为新脚本
            this.segments = this.segments.slice(0, this.currentSegmentIndex + 1);
            this.segments = this.segments.concat(newSegments);
            
            // 如果新脚本太短，附加备用
            if (newSegments.filter(s => s.type === 'speech').length < 3) {
                console.log('[眠梦] 新脚本较短，附加备用脚本');
                this.segments = this.segments.concat(backupSegments);
            }
            
            console.log(`[眠梦] 重新生成完成，新增 ${newSegments.length} 个 segment`);
            
            // 清空旧的预加载队列（内容已过时）并触发新的预加载
            this.secondaryQueue = [];
            this.isPreloadingSecondary = false;
            this.preloadSecondaryQueue();
        } catch (e) {
            console.error('[眠梦] 重新生成失败:', e);
        } finally {
            this.isGeneratingMore = false;
        }
    },

    stopVoiceInput() {
        if (this.speechRecognition) {
            try {
                this.speechRecognition.stop();
            } catch (e) {}
            this.speechRecognition = null;
        }
        if (this.elements.talkBtn) {
            this.elements.talkBtn.classList.remove('recording');
        }
    },

    showVoiceOptions(text) {
        // 保留旧接口兼容性，但不再使用
        this.recognizedText = text;
    },

    hideVoiceOptions() {
        if (this.elements.voiceOptions) {
            this.elements.voiceOptions.style.display = 'none';
        }
    },

    async sendVoiceText() {
        // 保留旧接口兼容性
        this.hideVoiceOptions();
    },

    showEditModal() {
        // 保留旧接口兼容性
    },

    hideEditModal() {
        if (this.elements.editModal) {
            this.elements.editModal.style.display = 'none';
        }
    },

    async sendEditedText() {
        // 保留旧接口兼容性
        this.hideEditModal();
    },

    // ===== 音量调节 =====
    showVolumeModal() {
        if (!this.elements.volumeModal || !this.elements.volumeContent) return;

        // 生成音量列表
        const items = [];

        // TTS 音量
        items.push(`
            <div class="dreamland-volume-item">
                <div class="dreamland-volume-label">
                    <span>🗣️ 语音</span>
                    <span class="dreamland-volume-value" id="vol-tts-val">100%</span>
                </div>
                <input type="range" class="dreamland-volume-slider" id="vol-tts" 
                    min="0" max="100" value="100" data-type="tts">
            </div>
        `);

        // 各环境音
        Object.keys(this.activeAmbients).forEach(id => {
            const ambient = this.activeAmbients[id];
            const name = this.session.ambientPool.find(a => a.id === id)?.name || id;
            const vol = Math.round(ambient.volume * 100);
            items.push(`
                <div class="dreamland-volume-item">
                    <div class="dreamland-volume-label">
                        <span>🔊 ${name}</span>
                        <span class="dreamland-volume-value" id="vol-${id}-val">${vol}%</span>
                    </div>
                    <input type="range" class="dreamland-volume-slider" id="vol-${id}" 
                        min="0" max="100" value="${vol}" data-type="ambient" data-id="${id}">
                </div>
            `);
        });

        // AI 背景音乐音量
        if (this.musicAudio) {
            const mvol = Math.round((this.musicAudio.volume ?? this.musicVolume) * 100);
            items.push(`
                <div class="dreamland-volume-item">
                    <div class="dreamland-volume-label">
                        <span>🎵 音乐</span>
                        <span class="dreamland-volume-value" id="vol-music-val">${mvol}%</span>
                    </div>
                    <input type="range" class="dreamland-volume-slider" id="vol-music"
                        min="0" max="100" value="${mvol}" data-type="music">
                </div>
            `);
        }

        this.elements.volumeContent.innerHTML = items.join('');

        // 绑定滑块事件
        this.elements.volumeContent.querySelectorAll('.dreamland-volume-slider').forEach(slider => {
            slider.addEventListener('input', (e) => {
                const val = e.target.value;
                const type = e.target.dataset.type;
                const id = e.target.dataset.id;

                // 更新显示
                const valEl = document.getElementById(e.target.id + '-val');
                if (valEl) valEl.textContent = val + '%';

                // 调整音量
                if (type === 'tts' && this.currentTTS) {
                    this.currentTTS.volume = val / 100;
                } else if (type === 'ambient' && id) {
                    this.adjustAmbientVolume(id, val / 100);
                } else if (type === 'music' && this.musicAudio) {
                    this.musicAudio.volume = val / 100;
                }
            });
        });

        this.elements.volumeModal.classList.add('show');
    },

    hideVolumeModal() {
        if (this.elements.volumeModal) {
            this.elements.volumeModal.classList.remove('show');
        }
    },

    // ===== 结束会话 =====
    confirmEnd() {
        if (confirm('确定要结束本次眠梦吗？')) {
            this.endSession(false);
        }
    },

    async endSession(isAuto = false) {
        this.isPlaying = false;

        // 停止计时器
        if (this.timerInterval) {
            clearInterval(this.timerInterval);
            this.timerInterval = null;
        }

        // 停止所有音频
        this.stopAllAmbients();
        if (this.currentTTS) {
            this.currentTTS.pause();
            this.currentTTS = null;
        }
        this.stopMusic();

        // 释放屏幕常亮
        await this.releaseWakeLock();

        // 保存生成的脚本内容到会话记录（用于回放）
        if (this.session && this.session.id && !this.session.isReplay) {
            try {
                await AppDB.dreamlandSessions.update(this.session.id, {
                    savedSegments: this.allSegments,  // 保存累积的所有脚本
                    savedDialogHistory: this.dialogHistory,
                    actualDuration: this.elapsedTime
                });
            } catch (e) {
                console.error('保存会话脚本失败:', e);
            }
        }

        // 生成会话总结（仅非回放模式且启用时）
        if (!this.session.isReplay && this.session.enableSummary && this.dialogHistory.length > 0) {
            this.showLoading('正在生成回忆...');
            await this.generateSessionSummary();
            this.hideLoading();
        }

        // 隐藏沉浸界面
        this.hideImmersive();
        this.hideVolumeModal();

        // 显示结束提示
        const mins = Math.floor(this.elapsedTime / 60);
        DreamlandManager.showToast(isAuto ? `眠梦结束，共 ${mins} 分钟` : '已结束');

        // 重置状态
        this.reset();
    },

    async generateSessionSummary() {
        try {
            // 计算时间信息
            const startDate = new Date(this.startTime);
            const endDate = new Date();
            const formatTime = (d) => `${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')}`;
            const startTimeStr = formatTime(startDate);
            const endTimeStr = formatTime(endDate);
            const durationMins = Math.floor(this.elapsedTime / 60);
            
            // 构建对话记录（标注身份，与prompt中的说明对应）
            const historyStr = this.dialogHistory.map(d => 
                `${d.role === 'ai' ? '[AI角色]' : '[用户]'}: ${d.content}`
            ).join('\n');

            // 复用聊天总结的完整 prompt 格式
            const prompt = `# 任务
将以下对话整理为一条记忆。
这条记忆将在未来对话中提供给AI角色阅读，作为它对这段经历的回忆。
这是一次"眠梦"沉浸式陪伴互动，${this.persona?.name || 'AI'}陪伴用户进行了约${durationMins}分钟的${this.session?.sceneText || '场景互动'}。

# 人称
- [AI角色]的发言 → 写"我"
- [用户]的发言 → 写"对方"
- 第三方保留原名

# 准确性原则
记忆中的每一句话都必须能在对话原文中找到出处。
对话中明确表达过的事实、情感、态度都应如实记录。
没说过的话不记，没发生的事不写，没表达过的态度不加。

# 输出JSON（不加markdown代码块）
{
  "summary": "以我的视角回忆这段对话——谈了什么、发生了什么、各自表达了什么、有什么结果。内容具体，长度以记清楚为准。",
  "keywords": [
    {"word": "关键词", "type": "location|time|activity|person|topic|object|event|plan|relationship", "weight": 0.0-1.0}
  ],
  "importance": 0-10,
  "timeSpan": "用自然语言描述对话发生的时段，如'深夜''凌晨'",
  "relationshipImpact": -1.0到1.0
}

# 各字段约束
summary — 角色未来能读到的只有这段文字，它就是角色关于这段对话的全部记忆，必须包含所有值得记住的内容。只写对话中发生的经过和结果，不写对这段对话本身的归纳评价。
keywords — 5到10个，提取对话中出现的具体信息点。
importance — 这段经历在角色记忆中的留存强度，不是价值判断。
timeSpan — 自然语言时段描述，不要写精确数字时间。
relationshipImpact — 没有明确关系事件时一律写0，不要给出试探性的微小值。

【对话记录】
${historyStr}

请生成记忆JSON：`;

            const response = await this.callAI(prompt, { bypassFishTag: true });
            
            // 解析JSON
            let memoryData;
            try {
                // 尝试提取JSON
                const jsonMatch = response.match(/\{[\s\S]*\}/);
                memoryData = JSON.parse(jsonMatch ? jsonMatch[0] : response);
            } catch (e) {
                console.error('解析记忆JSON失败，使用默认值:', e);
                memoryData = {
                    summary: response.trim(),
                    keywords: [],
                    importance: 4,
                    timeSpan: `${startTimeStr}到${endTimeStr}`,
                    relationshipImpact: 0
                };
            }

            // 存储到记忆表（字段与聊天总结完全一致）
            await AppDB.memories.add({
                contactId: String(this.contactId),
                type: 'dreamland_summary',
                content: memoryData.summary,
                summary: memoryData.summary,
                keywords: memoryData.keywords || [],
                // 兼容旧模型可能返回的字段
                tags: memoryData.tags || ['眠梦'],
                timeSpan: memoryData.timeSpan || `${durationMins}分钟`,
                startTime: startTimeStr,
                endTime: endTimeStr,
                mainTopic: memoryData.mainTopic || '',
                emotionalTone: memoryData.emotionalTone || '',
                importance: memoryData.importance || 4,
                relationshipImpact: memoryData.relationshipImpact || 0,
                date: new Date().toISOString().split('T')[0],
                timestamp: Date.now()
            });

        } catch (e) {
            console.error('生成会话总结失败:', e);
        }
    },

    reset() {
        this.session = null;
        this.persona = null;
        this.contactId = null;
        this.segments = [];
        this.currentSegmentIndex = 0;
        this.dialogHistory = [];
        this.elapsedTime = 0;
        this.isGeneratingMore = false;
        
        // 双缓冲队列状态
        this.secondaryQueue = [];
        this.isPreloadingSecondary = false;
        this.preloadPromise = null;
        this.allSegments = [];
        
        // 回放状态
        this.replayMode = false;
        this.replayProgress = 0;
        this.replayTotalDuration = 0;
        this.replaySegmentTimes = [];
        this.replayIsSeeking = false;
        this.isSeeking = false;
        this.isSkippingTTS = false;
        this.replayLoop = false;
        this.hideReplayControls();
        
        // 结尾生成状态
        this.isGeneratingEnding = false;
        this.endingGenerated = false;
        
        // 软暂停状态
        this.softPauseMode = false;
        
        // 清空用户输入相关
        this.pendingUserInputs = [];
        this.lastVoiceInputTime = 0;
        if (this.voiceInputTimer) {
            clearTimeout(this.voiceInputTimer);
            this.voiceInputTimer = null;
        }
        
        // 停止音频
        this.stopAllAmbients();
        if (this.currentTTS) {
            this.currentTTS.pause();
            this.currentTTS = null;
        }
        this.stopMusic();

        // 隐藏思考指示器和加载气泡
        this.hideThinkingIndicator();
        this.hideLoadingBubble();
    },

    // ===== AI 背景音乐生成（MiniMax music_generation，复用主设置凭据）=====
    // 镜像 VoiceManager.generateVoice 双路（APK 直连 / 浏览器代理）；hex→Uint8Array→Blob
    // 避开 String.fromCharCode/btoa 对多 MB 输入的崩溃；返回 Blob 供调用方 objectURL/缓存
    async generateMusic(prompt, model) {
        const config = await VoiceManager.getConfig();
        if (!config.apiKey || !config.groupId) {
            throw new Error('请先在设置中配置 MiniMax API');
        }

        // 低音量循环垫底音：32kbps 足够，且控制响应体 < Netlify 6MB、缓存不撑爆
        const payload = {
            model: model || 'music-2.6',
            prompt: prompt,
            is_instrumental: true,
            audio_setting: { sample_rate: 32000, bitrate: 32000, format: 'mp3' },
            output_format: 'hex'
        };

        const baseUrl = config.region === 'overseas'
            ? 'https://api.minimaxi.chat'
            : 'https://api.minimax.chat';

        let response;
        if (typeof NativeApp !== 'undefined' && NativeApp.isNative) {
            // APK：原生 fetch 直连官方，绕 CORS、无 Netlify 超时/体积限制
            const nativeResult = await NativeApp.fetchAsync(
                `${baseUrl}/v1/music_generation?GroupId=${config.groupId}`,
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${config.apiKey}`
                    },
                    body: JSON.stringify(payload)
                }
            );
            response = {
                ok: nativeResult.status >= 200 && nativeResult.status < 300,
                status: nativeResult.status,
                text: async () => nativeResult.body,
                json: async () => JSON.parse(nativeResult.body)
            };
        } else {
            // 浏览器：走专用音乐代理（同步 60s 上限 > 生成 ~25s）
            response = await fetch('/.netlify/functions/minimax-music-proxy', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    apiKey: config.apiKey,
                    groupId: config.groupId,
                    region: config.region || 'china',
                    ...payload
                })
            });
        }

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`音乐 API 请求失败: ${response.status} - ${errorText}`);
        }

        const data = await response.json();
        if (data.base_resp?.status_code !== 0) {
            throw new Error(data.base_resp?.status_msg || ('音乐生成失败 (code ' + (data.base_resp?.status_code) + ')'));
        }

        const hex = data.data?.audio;
        if (!hex) {
            throw new Error('未返回音频数据');
        }

        // hex → Uint8Array（O(n) 数组写入，多 MB 安全）→ Blob（不建巨串、不 btoa 大输入）
        const len = Math.floor(hex.length / 2);
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
            bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
        }
        return new Blob([bytes], { type: 'audio/mp3' });
    },

    // 开场取用/生成 AI 背景音乐：缓存命中即用，否则生成并缓存；得到后低音量循环垫底
    async startMusicForSession() {
        const s = this.session;
        if (!s || !s.enableMusic || !s.musicPrompt || !this.contactId) return;
        const sid = s.id;
        const model = s.musicModel || 'music-2.6';
        // cacheKey 在 await 前以 const 固化，免受后续 contactId 置空影响
        const cacheKey = `music_${this.contactId}_${VoiceManager.hashText(s.musicPrompt + '|' + model)}`;
        let url = null;
        try {
            const list = await AppDB.dreamlandAssets.where('type').equals('music').toArray();
            const hit = list.find(a => a.cacheKey === cacheKey);
            if (hit && hit.url) {
                url = hit.url;
            } else {
                this.musicGenerating = true;
                const blob = await this.generateMusic(s.musicPrompt, model);
                url = await new Promise((resolve, reject) => {
                    const r = new FileReader();
                    r.onload = () => resolve(r.result);
                    r.onerror = () => reject(r.error || new Error('音乐读取失败'));
                    r.readAsDataURL(blob);
                });
                // 写缓存（失败不影响本次播放）
                try {
                    await AppDB.dreamlandAssets.add({
                        type: 'music',
                        cacheKey,
                        name: (s.musicPrompt || '').slice(0, 30) || '背景音乐',
                        url,
                        size: blob.size,
                        createdAt: new Date().toISOString()
                    });
                } catch (e) { console.warn('[眠梦] 音乐缓存写入失败:', e); }
            }
        } catch (e) {
            console.error('[眠梦] 背景音乐生成失败（静默降级，无音乐）:', e);
            this.musicGenerating = false;
            return;
        }
        this.musicGenerating = false;
        // 会话已结束 / 已切到别的会话 / 无音频 → 不出声（防结束后出声、防跨会话串音）
        if (!this.isPlaying || !url || this.session?.id !== sid) return;
        try {
            this.musicAudio = new Audio(url);
            this.musicAudio.loop = true;
            this.musicAudio.volume = this.musicVolume;
            if (!this.isPaused) {
                this.musicAudio.play().catch(err => console.warn('[眠梦] 音乐播放被阻止:', err));
            }
        } catch (e) {
            console.error('[眠梦] 音乐播放初始化失败:', e);
        }
    },

    // 停止并清理背景音乐（idempotent）
    stopMusic() {
        if (this.musicAudio) {
            try { this.musicAudio.pause(); } catch (e) {}
            this.musicAudio.src = '';
            this.musicAudio = null;
        }
        this.musicGenerating = false;
    },

    // ===== AI 调用 =====
    async callAI(prompt, options = {}) {
        let finalPrompt = prompt;
        // Fish 情绪标签注入（仅本次助眠选了 Fish 且全条件满足时拼到 prompt 末尾）
        // 总结类调用传 { bypassFishTag: true } 跳过注入，避免 LLM 在总结文字里写 tag
        if (!options.bypassFishTag && this.ttsProvider === 'fish' && window.VoiceManager && this.contactId) {
            try {
                if (await window.VoiceManager.isFishConfigured()) {
                    const vc = await window.VoiceManager.getContactVoice(this.contactId);
                    if (vc?.fishVoiceId) {
                        finalPrompt = prompt + window.VoiceManager.FISH_TAG_PROMPT;
                    }
                }
            } catch(e) { console.warn('[眠梦] Fish prompt 注入失败:', e); }
        }
        // 复用全局的 callAIAPI 函数（定义在 script.js）
        if (typeof callAIAPI === 'function') {
            return await callAIAPI(finalPrompt, [], null, null, 0.8);
        } else if (typeof window.callAIAPI === 'function') {
            return await window.callAIAPI(finalPrompt, [], null, null, 0.8);
        } else {
            throw new Error('AI API 未初始化');
        }
    }
};

const DreamlandManager = {
    // 状态
    isInitialized: false,
    coins: 0,
    allContacts: [],
    
    // 音频相关
    audioContext: null,
    activeNodes: {},  // 当前播放的音频节点 { soundId: { source, gain } }
    streamingAudio: null,  // 当前流式播放的音频元素
    currentSort: 'downloads_desc',  // 当前排序方式
    favorites: [],  // 收藏列表缓存
    
    // 创建会话状态
    createState: {
        step: 1,
        entryMode: null,              // 'ai' | 'manual' - 进入第3步的方式
        
        // 第1步
        selectedContact: null,
        
        // 第2步
        selectedTemplate: 'custom',
        sceneText: '',
        
        // 第3步
        language: 'zh',               // 对话语言: zh, ja, ko, en, fr, de, es, ru
        showTranslation: true,        // 显示翻译（外语时）
        
        duration: 30,                 // 5-120 分钟
        isContinuousMode: false,      // true=持续模式
        
        ambientPool: [],              // 音效池 [{id, name, type, url?}]
        
        backgrounds: [],              // 背景图 [{id, name, type, url?}]
        backgroundInterval: 0,        // 轮播间隔（分钟），0=不轮播

        ttsProvider: 'minimax',       // 'minimax' | 'fish' - 本次助眠的 TTS 引擎

        enableMusic: false,
        musicPrompt: '',

        enableSummary: true,

        aiReason: '',                 // AI推荐理由
        aiRecommendedAmbients: []     // AI推荐的Freesound音效（临时）
    },

    // 内置资源定义
    builtinAmbients: [
        { id: 'white', name: '白噪音', emoji: '📻', desc: '专注、屏蔽杂音' },
        { id: 'pink', name: '粉噪音', emoji: '🌸', desc: '深度睡眠、放松' },
        { id: 'brown', name: '棕噪音', emoji: '🍂', desc: '冥想、安抚' },
        { id: 'wind', name: '风声', emoji: '💨', desc: '自然、户外' }
    ],
    
    builtinBackgrounds: [
        { id: 'starry', name: '星空', emoji: '✨', desc: '浪漫、梦幻' },
        { id: 'night', name: '夜色', emoji: '🌃', desc: '静谧、都市' },
        { id: 'forest', name: '森林', emoji: '🌲', desc: '自然、治愈' },
        { id: 'beach', name: '海边', emoji: '🏖️', desc: '放松、度假' },
        { id: 'aurora', name: '极光', emoji: '🌌', desc: '神秘、壮丽' },
        { id: 'mountain', name: '山峦', emoji: '🏔️', desc: '辽阔、平静' },
        { id: 'moon', name: '月夜', emoji: '🌙', desc: '温柔、思念' },
        { id: 'candle', name: '烛光', emoji: '🕯️', desc: '温馨、私密' }
    ],

    // 场景模板内容
    templates: {
        night: {
            name: '温柔晚安',
            text: '夜深了，你轻声细语地哄我入睡，声音温柔又有磁性，让我感到安心...',
            ambients: []
        },
        rain: {
            name: '雨夜安眠',
            text: '窗外下着雨，我们躺在床上，听着淅淅沥沥的雨声，你在我耳边低语，轻轻哄我入睡...',
            ambients: ['rain']
        },
        home: {
            name: '居家陪伴',
            text: '平常的一天结束了，我们在家里，你陪我聊聊天放松一下，说说今天发生的事...',
            ambients: []
        },
        massage: {
            name: '按摩放松',
            text: '我今天很累，你帮我按摩肩膀，一边按一边轻声和我说话，让我慢慢放松下来...',
            ambients: []
        },
        intimate: {
            name: '亲密哄睡',
            text: '我们依偎在一起，你亲昵地哄我睡觉，轻轻抚摸我的头发，在我耳边说些甜蜜的话...',
            ambients: []
        },
        custom: {
            name: '自定义',
            text: '',
            ambients: []
        }
    },

    // 初始化
    init() {
        if (this.isInitialized) return;
        console.log('🌙 眠梦 App 初始化');
        this.isInitialized = true;
        this.loadCoins();
        this.bindEvents();
        this.loadHistory();
    },

    // 加载金币
    async loadCoins() {
        try {
            const settings = await AppDB.dreamlandSettings.get('coins');
            this.coins = settings?.value || 0;
        } catch (e) {
            console.error('加载金币失败:', e);
            this.coins = 0;
        }
        this.updateCoinDisplay();
    },

    // 保存金币
    async saveCoins() {
        try {
            await AppDB.dreamlandSettings.put({ key: 'coins', value: this.coins });
        } catch (e) {
            console.error('保存金币失败:', e);
        }
    },

    // 更新金币显示
    updateCoinDisplay() {
        const el = document.getElementById('dreamland-coin-count');
        if (el) el.textContent = this.coins;
    },

    // 绑定事件
    bindEvents() {
        // 创建按钮
        document.getElementById('dreamland-create-btn')?.addEventListener('click', () => {
            vibrate();
            this.openCreateModal();
        });

        // 商城按钮
        document.getElementById('dreamland-shop-btn')?.addEventListener('click', () => {
            vibrate();
            this.showToast('梦境商城即将上线');
        });

        // 素材管理按钮
        document.getElementById('dreamland-assets-btn')?.addEventListener('click', () => {
            vibrate();
            this.openAssetsPage();
        });

        // 使用说明按钮
        document.getElementById('dreamland-help-btn')?.addEventListener('click', () => {
            vibrate();
            this.openHelpPage();
        });

        // 素材管理返回
        document.getElementById('dreamland-assets-back')?.addEventListener('click', () => {
            vibrate();
            this.closeAssetsPage();
        });

        // 使用说明返回
        document.getElementById('dreamland-help-back')?.addEventListener('click', () => {
            vibrate();
            this.closeHelpPage();
        });

        // 前往主设置按钮
        document.getElementById('goto-main-settings')?.addEventListener('click', () => {
            vibrate();
            this.closeHelpPage();
            // 打开设置页
            if (typeof openPage === 'function') {
                openPage('settings');
            }
        });

        // 弹窗关闭
        document.getElementById('dreamland-modal-close')?.addEventListener('click', () => {
            vibrate();
            this.closeCreateModal();
        });

        document.querySelector('#dreamland-create-modal .dreamland-modal-overlay')?.addEventListener('click', () => {
            this.closeCreateModal();
        });

        // Step 1: 联系人搜索
        document.getElementById('dreamland-contact-search')?.addEventListener('input', (e) => {
            this.filterContacts(e.target.value);
        });

        // Step 1: 下一步
        document.getElementById('dreamland-step1-next')?.addEventListener('click', () => {
            vibrate();
            this.goToStep(2);
        });

        // Step 2: 返回
        document.getElementById('dreamland-step2-back')?.addEventListener('click', () => {
            vibrate();
            this.goToStep(1);
        });

        // Step 2: 模板选择
        document.getElementById('dreamland-template-grid')?.addEventListener('click', (e) => {
            const item = e.target.closest('.dreamland-template-item');
            if (item) {
                vibrate();
                this.selectTemplate(item.dataset.template);
            }
        });

        // Step 2: 场景输入
        document.getElementById('dreamland-scene-input')?.addEventListener('input', (e) => {
            this.createState.sceneText = e.target.value;
            this.updateStep2Buttons();
        });

        // Step 2: AI推荐按钮
        document.getElementById('dreamland-ai-recommend')?.addEventListener('click', () => {
            vibrate();
            this.createState.entryMode = 'ai';
            this.analyzeSceneWithAI();
        });

        // Step 2: 自行选择按钮
        document.getElementById('dreamland-manual-select')?.addEventListener('click', () => {
            vibrate();
            this.createState.entryMode = 'manual';
            this.goToStep(3);
        });

        // AI失败重试
        document.getElementById('dreamland-ai-retry')?.addEventListener('click', () => {
            vibrate();
            this.analyzeSceneWithAI();
        });

        // AI失败后自行选择
        document.getElementById('dreamland-ai-fallback')?.addEventListener('click', () => {
            vibrate();
            document.getElementById('dreamland-ai-error').style.display = 'none';
            this.createState.entryMode = 'manual';
            this.goToStep(3);
        });

        // Step 3: 返回
        document.getElementById('dreamland-step3-back')?.addEventListener('click', () => {
            vibrate();
            this.goToStep(2);
        });

        // Step 3: 语言选择
        document.getElementById('dreamland-language-select')?.addEventListener('change', (e) => {
            vibrate();
            this.createState.language = e.target.value;
            // 非中文时显示翻译选项
            const translationRow = document.getElementById('dreamland-translation-check-row');
            if (translationRow) {
                translationRow.style.display = e.target.value === 'zh' ? 'none' : 'flex';
            }
        });

        // Step 3: 显示翻译复选框
        document.getElementById('dreamland-show-translation')?.addEventListener('change', (e) => {
            this.createState.showTranslation = e.target.checked;
        });

        // Step 3: TTS 引擎选择
        document.getElementById('dreamland-tts-provider-select')?.addEventListener('change', (e) => {
            vibrate();
            this.createState.ttsProvider = e.target.value;
        });

        // Step 3: 时长滑块
        document.getElementById('dreamland-duration-slider')?.addEventListener('input', (e) => {
            const value = parseInt(e.target.value);
            this.createState.duration = value;
            document.getElementById('dreamland-duration-value').textContent = `${value} 分钟`;
        });

        // Step 3: 持续模式
        document.getElementById('dreamland-continuous-mode')?.addEventListener('change', (e) => {
            this.createState.isContinuousMode = e.target.checked;
            const slider = document.getElementById('dreamland-duration-slider');
            const valueEl = document.getElementById('dreamland-duration-value');
            if (e.target.checked) {
                slider.disabled = true;
                valueEl.textContent = '持续';
            } else {
                slider.disabled = false;
                valueEl.textContent = `${this.createState.duration} 分钟`;
            }
        });

        // Step 3: 音效选择按钮
        document.getElementById('dreamland-ambient-select-btn')?.addEventListener('click', () => {
            vibrate();
            this.openAmbientModal();
        });

        // Step 3: 背景图选择按钮
        document.getElementById('dreamland-bg-select-btn')?.addEventListener('click', () => {
            vibrate();
            this.openBgModal();
        });

        // Step 3: 音乐开关
        document.getElementById('dreamland-music-toggle')?.addEventListener('change', (e) => {
            this.createState.enableMusic = e.target.checked;
            document.getElementById('dreamland-music-prompt-section').style.display = 
                e.target.checked ? 'block' : 'none';
        });

        // Step 3: 音乐描述输入
        document.getElementById('dreamland-music-prompt')?.addEventListener('input', (e) => {
            this.createState.musicPrompt = e.target.value;
        });

        // Step 3: 间隔下拉框
        document.getElementById('dreamland-interval-select')?.addEventListener('change', (e) => {
            this.createState.backgroundInterval = parseInt(e.target.value);
        });

        document.getElementById('dreamland-summary-toggle')?.addEventListener('change', (e) => {
            this.createState.enableSummary = e.target.checked;
        });

        // Step 3: 开始按钮
        document.getElementById('dreamland-start-btn')?.addEventListener('click', () => {
            vibrate();
            this.startSession();
        });

        // ===== 音效选择弹窗事件 =====
        document.getElementById('dreamland-ambient-done')?.addEventListener('click', () => {
            vibrate();
            this.closeAmbientModal();
        });

        document.getElementById('dreamland-ambient-clear')?.addEventListener('click', () => {
            vibrate();
            this.createState.ambientPool = [];
            this.updateAmbientModalUI();
        });

        document.querySelector('#dreamland-ambient-modal .dreamland-select-modal-overlay')?.addEventListener('click', () => {
            this.closeAmbientModal();
        });

        // 内置音效点击
        document.getElementById('dreamland-ambient-builtin-grid')?.addEventListener('click', (e) => {
            const option = e.target.closest('.dreamland-ambient-option');
            if (option) {
                vibrate();
                this.toggleAmbientSelection(option.dataset.id, option.dataset.type);
            }
        });

        // 音效搜索
        document.getElementById('dreamland-ambient-search-btn')?.addEventListener('click', () => {
            vibrate();
            this.searchAmbientSounds();
        });

        document.getElementById('dreamland-ambient-search-input')?.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                vibrate();
                this.searchAmbientSounds();
            }
        });

        // ===== 背景图选择弹窗事件 =====
        document.getElementById('dreamland-bg-done')?.addEventListener('click', () => {
            vibrate();
            this.closeBgModal();
        });

        document.getElementById('dreamland-bg-clear')?.addEventListener('click', () => {
            vibrate();
            this.createState.backgrounds = [];
            this.updateBgModalUI();
        });

        document.querySelector('#dreamland-bg-modal .dreamland-select-modal-overlay')?.addEventListener('click', () => {
            this.closeBgModal();
        });

        // 内置背景点击
        document.getElementById('dreamland-bg-builtin-grid')?.addEventListener('click', (e) => {
            const option = e.target.closest('.dreamland-bg-option');
            if (option) {
                vibrate();
                this.toggleBgSelection(option.dataset.id, option.dataset.type);
            }
        });

        // 轮播间隔选择
        document.getElementById('dreamland-modal-interval-options')?.addEventListener('click', (e) => {
            const option = e.target.closest('.dreamland-interval-option');
            if (option) {
                vibrate();
                document.querySelectorAll('#dreamland-modal-interval-options .dreamland-interval-option')
                    .forEach(o => o.classList.remove('active'));
                option.classList.add('active');
                this.createState.backgroundInterval = parseInt(option.dataset.interval);
            }
        });

        // Step 3: 开始按钮
        document.getElementById('dreamland-start-btn')?.addEventListener('click', () => {
            vibrate();
            this.startSession();
        });
    },

    // 打开创建弹窗
    openCreateModal() {
        this.resetCreateState();
        this.loadContacts();
        document.getElementById('dreamland-create-modal')?.classList.add('active');
    },

    // 关闭创建弹窗
    closeCreateModal() {
        document.getElementById('dreamland-create-modal')?.classList.remove('active');
    },

    // 重置创建状态
    resetCreateState() {
        this.createState = {
            step: 1,
            entryMode: null,           // 'ai' | 'manual'
            selectedContact: null,
            selectedTemplate: 'custom',
            sceneText: '',
            language: 'zh',            // 对话语言
            showTranslation: true,     // 显示翻译
            duration: 30,              // 5-120
            isContinuousMode: false,
            ambientPool: [],           // [{id, name, type, url?, desc?}]
            backgrounds: [],           // [{id, name, type, url?}]
            backgroundInterval: 0,     // 0/1/3/5/10
            ttsProvider: 'minimax',    // 本次助眠 TTS 引擎
            enableMusic: false,
            musicPrompt: '',
            enableSummary: true,
            aiReason: '',
            aiRecommendedAmbients: []  // AI搜索Freesound得到的推荐
        };

        // UI 重置
        this.goToStep(1, false);

        // 重置搜索框
        const searchInput = document.getElementById('dreamland-contact-search');
        if (searchInput) searchInput.value = '';

        // 重置模板选择
        document.querySelectorAll('.dreamland-template-item').forEach(item => {
            item.classList.toggle('active', item.dataset.template === 'custom');
        });

        // 重置场景输入
        const sceneInput = document.getElementById('dreamland-scene-input');
        if (sceneInput) sceneInput.value = '';

        // 重置语言选择
        const langSelect = document.getElementById('dreamland-language-select');
        if (langSelect) langSelect.value = 'zh';
        const translationRow = document.getElementById('dreamland-translation-check-row');
        if (translationRow) translationRow.style.display = 'none';
        const translationCheck = document.getElementById('dreamland-show-translation');
        if (translationCheck) translationCheck.checked = true;

        // 重置时长滑块
        const slider = document.getElementById('dreamland-duration-slider');
        if (slider) {
            slider.value = 30;
            slider.disabled = false;
        }
        const durationValue = document.getElementById('dreamland-duration-value');
        if (durationValue) durationValue.textContent = '30 分钟';

        // 重置持续模式
        const continuous = document.getElementById('dreamland-continuous-mode');
        if (continuous) continuous.checked = false;

        // 重置音效池预览
        const ambientPreview = document.getElementById('dreamland-ambient-preview');
        if (ambientPreview) ambientPreview.innerHTML = '<span class="dreamland-pool-empty">点击选择音效</span>';

        // 重置背景预览
        const bgPreview = document.getElementById('dreamland-bg-preview-grid');
        if (bgPreview) bgPreview.innerHTML = '<span class="dreamland-pool-empty">点击选择背景</span>';

        // 重置间隔选项
        document.querySelectorAll('.dreamland-interval-option').forEach(opt => {
            opt.classList.toggle('active', opt.dataset.interval === '0');
        });

        // 重置开关
        const musicToggle = document.getElementById('dreamland-music-toggle');
        if (musicToggle) musicToggle.checked = false;

        const musicPromptSection = document.getElementById('dreamland-music-prompt-section');
        if (musicPromptSection) musicPromptSection.style.display = 'none';

        const musicPrompt = document.getElementById('dreamland-music-prompt');
        if (musicPrompt) musicPrompt.value = '';

        const summaryToggle = document.getElementById('dreamland-summary-toggle');
        if (summaryToggle) summaryToggle.checked = true;

        // 重置按钮状态
        const step1Next = document.getElementById('dreamland-step1-next');
        if (step1Next) step1Next.disabled = true;

        this.updateStep2Buttons();

        // 隐藏AI加载和错误
        document.getElementById('dreamland-ai-loading')?.style && (document.getElementById('dreamland-ai-loading').style.display = 'none');
        document.getElementById('dreamland-ai-error')?.style && (document.getElementById('dreamland-ai-error').style.display = 'none');
    },

    // 切换步骤
    goToStep(step, animate = true) {
        this.createState.step = step;

        // 隐藏所有步骤
        document.querySelectorAll('.dreamland-step').forEach(s => {
            s.style.display = 'none';
        });

        // 显示目标步骤
        const targetStep = document.getElementById(`dreamland-step-${step}`);
        if (targetStep) {
            targetStep.style.display = 'flex';
        }

        // 如果进入 Step 3，更新预览
        if (step === 3) {
            this.updateStep3Preview();
        }
    },

    // 加载联系人
    async loadContacts() {
        const grid = document.getElementById('dreamland-contact-grid');
        if (!grid) return;

        try {
            const contacts = await AppDB.contacts.toArray();
            
            if (contacts.length === 0) {
                grid.innerHTML = `
                    <div class="dreamland-contact-empty">
                        <p>暂无联系人</p>
                        <p style="font-size:12px;opacity:0.7;">请先在「遇见」创建人设并添加好友</p>
                    </div>
                `;
                return;
            }

            this.allContacts = contacts;
            this.renderContacts(contacts);
        } catch (e) {
            console.error('加载联系人失败:', e);
            grid.innerHTML = '<div class="dreamland-contact-empty"><p>加载失败</p></div>';
        }
    },

    // 渲染联系人
    renderContacts(contacts) {
        const grid = document.getElementById('dreamland-contact-grid');
        if (!grid) return;

        const defaultAvatar = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect fill="#333" width="100" height="100"/><text x="50" y="55" text-anchor="middle" fill="#666" font-size="40">?</text></svg>');

        grid.innerHTML = contacts.map(c => {
            const isSelected = this.createState.selectedContact?.id === c.id;
            return `
                <div class="dreamland-contact-item ${isSelected ? 'selected' : ''}" data-id="${c.id}">
                    <img class="dreamland-contact-avatar" src="${c.avatar || defaultAvatar}" alt="">
                    <span class="dreamland-contact-name">${c.nickname || c.name || '未知'}</span>
                </div>
            `;
        }).join('');

        // 绑定点击
        grid.querySelectorAll('.dreamland-contact-item').forEach(item => {
            item.addEventListener('click', () => {
                vibrate();
                const id = parseInt(item.dataset.id);
                const contact = contacts.find(c => c.id === id);
                if (contact) {
                    this.selectContact(contact);
                }
            });
        });
    },

    // 搜索联系人
    filterContacts(keyword) {
        if (!this.allContacts) return;

        if (!keyword.trim()) {
            this.renderContacts(this.allContacts);
            return;
        }

        const filtered = this.allContacts.filter(c => {
            const name = c.nickname || c.name || '';
            return name.toLowerCase().includes(keyword.toLowerCase());
        });

        this.renderContacts(filtered);
    },

    // 选择联系人
    selectContact(contact) {
        this.createState.selectedContact = contact;

        // 更新 UI
        document.querySelectorAll('.dreamland-contact-item').forEach(item => {
            item.classList.toggle('selected', parseInt(item.dataset.id) === contact.id);
        });

        // 启用下一步按钮
        const nextBtn = document.getElementById('dreamland-step1-next');
        if (nextBtn) nextBtn.disabled = false;
    },

    // 选择模板
    selectTemplate(templateKey) {
        this.createState.selectedTemplate = templateKey;

        // 更新 UI
        document.querySelectorAll('.dreamland-template-item').forEach(item => {
            item.classList.toggle('active', item.dataset.template === templateKey);
        });

        // 填充场景文本
        const template = this.templates[templateKey];
        const sceneInput = document.getElementById('dreamland-scene-input');
        if (sceneInput && template) {
            sceneInput.value = template.text;
            this.createState.sceneText = template.text;
        }

        // 预设环境音 (需要转换为新格式)
        if (template && template.ambients && template.ambients.length > 0) {
            this.createState.ambientPool = template.ambients.map(a => {
                const builtin = this.builtinAmbients.find(b => b.id === a);
                if (builtin) {
                    return { id: builtin.id, name: builtin.name, type: 'builtin', desc: builtin.desc };
                }
                return { id: a, name: a, type: 'unknown' };
            });
        }

        this.updateStep2Buttons();
    },

    // 更新 Step 2 双按钮状态
    updateStep2Buttons() {
        const aiBtn = document.getElementById('dreamland-ai-recommend');
        const manualBtn = document.getElementById('dreamland-manual-select');
        const hasScene = this.createState.sceneText.trim().length > 0;

        if (aiBtn) aiBtn.disabled = !hasScene;
        if (manualBtn) manualBtn.disabled = !hasScene;
    },

    // 更新 Step 3 预览
    updateStep3Preview() {
        const contact = this.createState.selectedContact;
        if (!contact) return;

        const defaultAvatar = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect fill="#333" width="100" height="100"/><text x="50" y="55" text-anchor="middle" fill="#666" font-size="40">?</text></svg>');

        const avatarEl = document.getElementById('dreamland-preview-avatar');
        const nameEl = document.getElementById('dreamland-preview-name');
        const sceneEl = document.getElementById('dreamland-preview-scene');

        if (avatarEl) avatarEl.src = contact.avatar || defaultAvatar;
        if (nameEl) nameEl.textContent = contact.nickname || contact.name || '未知';
        if (sceneEl) {
            const text = this.createState.sceneText;
            sceneEl.textContent = text.length > 50 ? text.slice(0, 50) + '...' : text;
        }

        // 更新音效池预览
        this.updateAmbientPoolPreview();

        // 更新背景图预览
        this.updateBgPoolPreview();

        // 如果是AI推荐模式，显示推荐理由
        const aiReasonEl = document.getElementById('dreamland-ai-reason');
        if (aiReasonEl) {
            if (this.createState.entryMode === 'ai' && this.createState.aiReason) {
                aiReasonEl.style.display = 'block';
                document.getElementById('dreamland-ai-reason-text').textContent = this.createState.aiReason;
            } else {
                aiReasonEl.style.display = 'none';
            }
        }

        // 设置滑块值
        const slider = document.getElementById('dreamland-duration-slider');
        if (slider) {
            slider.value = this.createState.duration;
            slider.disabled = this.createState.isContinuousMode;
        }
        const durationValue = document.getElementById('dreamland-duration-value');
        if (durationValue) {
            durationValue.textContent = this.createState.isContinuousMode ? '持续' : `${this.createState.duration} 分钟`;
        }

        // 设置持续模式
        const continuous = document.getElementById('dreamland-continuous-mode');
        if (continuous) continuous.checked = this.createState.isContinuousMode;

        // 设置间隔选项
        document.querySelectorAll('.dreamland-interval-option').forEach(opt => {
            opt.classList.toggle('active', parseInt(opt.dataset.interval) === this.createState.backgroundInterval);
        });

        // 同步音乐开关状态（从设置中读取默认值）
        this.syncMusicToggleState();

        // 默认从该联系人的聊天设置同步 TTS provider（异步，不阻塞主渲染）
        (async () => {
            try {
                if (window.VoiceManager && contact?.id) {
                    const vc = await VoiceManager.getContactVoice(contact.id);
                    const provider = (vc?.provider) || 'minimax';
                    this.createState.ttsProvider = provider;
                    const sel = document.getElementById('dreamland-tts-provider-select');
                    if (sel) sel.value = provider;
                }
            } catch (e) { console.warn('[dreamland] TTS provider 默认同步失败:', e); }
        })();
    },

    // 同步音乐开关状态
    async syncMusicToggleState() {
        try {
            // 从设置读取默认开关状态
            const musicEnabled = await AppDB.dreamlandSettings.get('musicEnabled');
            
            // 如果是AI模式且有AI推荐的musicPrompt，优先启用
            if (this.createState.entryMode === 'ai' && this.createState.musicPrompt) {
                this.createState.enableMusic = true;
            } else if (musicEnabled !== undefined) {
                // 否则使用设置中的默认值
                this.createState.enableMusic = musicEnabled;
            }

            // 更新UI
            const musicToggle = document.getElementById('dreamland-music-toggle');
            if (musicToggle) musicToggle.checked = this.createState.enableMusic;

            const musicPromptSection = document.getElementById('dreamland-music-prompt-section');
            if (musicPromptSection) {
                musicPromptSection.style.display = this.createState.enableMusic ? 'block' : 'none';
            }

            const musicPromptInput = document.getElementById('dreamland-music-prompt');
            if (musicPromptInput && this.createState.musicPrompt) {
                musicPromptInput.value = this.createState.musicPrompt;
            }
        } catch (e) {
            console.warn('同步音乐状态失败:', e);
        }
    },

    // 更新音效池预览
    updateAmbientPoolPreview() {
        const preview = document.getElementById('dreamland-ambient-preview');
        if (!preview) return;

        if (this.createState.ambientPool.length === 0) {
            preview.innerHTML = '<span class="dreamland-pool-empty">点击选择音效</span>';
        } else {
            preview.innerHTML = this.createState.ambientPool.map(a => {
                const builtin = this.builtinAmbients.find(b => b.id === a.id);
                const emoji = builtin ? builtin.emoji : '🔊';
                return `<span class="dreamland-pool-tag">${emoji} ${a.name}</span>`;
            }).join('');
        }
    },

    // 更新背景图预览
    updateBgPoolPreview() {
        const preview = document.getElementById('dreamland-bg-preview-grid');
        const intervalRow = document.getElementById('dreamland-bg-interval-row');
        if (!preview) return;

        if (this.createState.backgrounds.length === 0) {
            preview.innerHTML = '<div class="dreamland-pool-empty">点击"选择"添加背景图片</div>';
            if (intervalRow) intervalRow.style.display = 'none';
        } else {
            preview.innerHTML = this.createState.backgrounds.map(bg => {
                const builtin = this.builtinBackgrounds.find(b => b.id === bg.id);
                const emoji = builtin ? builtin.emoji : '🖼️';
                return `<span class="dreamland-pool-tag">${emoji} ${bg.name}</span>`;
            }).join('');
            // 多于1张时显示间隔选项
            if (intervalRow) {
                intervalRow.style.display = this.createState.backgrounds.length > 1 ? 'flex' : 'none';
            }
        }

        // 更新间隔下拉值
        const intervalSelect = document.getElementById('dreamland-interval-select');
        if (intervalSelect) {
            intervalSelect.value = this.createState.backgroundInterval;
        }
    },

    // ========== AI 场景分析 ==========
    async analyzeSceneWithAI() {
        const loadingEl = document.getElementById('dreamland-ai-loading');
        const errorEl = document.getElementById('dreamland-ai-error');

        // 显示加载
        loadingEl.style.display = 'flex';
        errorEl.style.display = 'none';

        try {
            // 1. 构建上下文（人设 + 世界书）
            const context = await this.buildDreamlandContext();

            // 2. 构建 AI 分析 prompt
            const prompt = this.buildSceneAnalysisPrompt(context);

            // 3. 调用 AI API
            const aiResponse = await this.callSceneAnalysisAI(prompt);

            // 4. 解析 AI 响应
            const recommendation = this.parseAIRecommendation(aiResponse);

            // 5. 搜索 Freesound 获取推荐的在线音效
            if (recommendation.freesoundKeywords && recommendation.freesoundKeywords.length > 0) {
                const onlineSounds = await this.searchFreesoundForScene(recommendation.freesoundKeywords);
                this.createState.aiRecommendedAmbients = onlineSounds;
            }

            // 6. 应用推荐到 createState
            this.applyAIRecommendation(recommendation);

            // 7. 隐藏加载，进入 Step 3
            loadingEl.style.display = 'none';
            this.goToStep(3);

        } catch (err) {
            console.error('AI分析失败:', err);
            loadingEl.style.display = 'none';
            errorEl.style.display = 'flex';
            document.getElementById('dreamland-ai-error-msg').textContent = err.message || '分析失败，请重试';
        }
    },

    // 构建眠梦上下文（人设 + 世界书，不含长期记忆）
    async buildDreamlandContext() {
        const contact = this.createState.selectedContact;
        if (!contact) {
            return { aiPersonaInfo: '', userPersonaInfo: '', worldbookContent: '' };
        }

        const result = {
            aiPersonaInfo: '',
            userPersonaInfo: '',
            worldbookContent: ''
        };

        // === 1. 获取联系人关联的人设 ===
        let persona = null;
        if (window.MeetManager && contact.personaId) {
            persona = MeetManager.customPersonas.find(p => p.id === contact.personaId);
        }
        // 如果没有 personaId，尝试通过 wechatId 匹配
        if (!persona && window.MeetManager && contact.wechatId) {
            persona = MeetManager.customPersonas.find(p => p.wechatId === contact.wechatId);
        }

        // === 2. 构建 AI 人设信息 ===
        if (persona) {
            // AI 外壳
            const aiWechatInfo = `【角色微信信息】
微信昵称：${persona.wechatName || persona.name}
微信号：${persona.wechatId || '未设置'}
个性签名：${persona.signature || '未设置'}`;

            // AI 内核
            let aiCoreInfo = '';
            if (persona.mode === 'detailed' || persona.detailedBio) {
                const d = persona.detailedBio || persona;
                aiCoreInfo = `\n【角色真实信息】
真实姓名：${d.name || persona.name}
性别：${d.gender || '未知'}
年龄：${d.age || '未知'}
身份：${d.identity || '未知'}
性格：${d.personality || '未知'}
外观：${d.appearance || '未知'}
沟通风格：${d.communication_style || '未知'}
生活习惯：${d.lifestyle || '未知'}
成长经历：${d.background || '未知'}
${d.nsfw_info ? 'NSFW相关：' + d.nsfw_info : ''}`;
            } else {
                aiCoreInfo = `\n【角色信息】
姓名：${persona.name}
人设描述：${persona.bio || ''}`;
            }

            result.aiPersonaInfo = aiWechatInfo + aiCoreInfo;

            // === 3. 获取世界书 ===
            if (window.WorldbookManager) {
                const personaIndex = MeetManager.customPersonas.findIndex(p => p.id === persona.id);
                if (personaIndex !== -1) {
                    try {
                        result.worldbookContent = await WorldbookManager.getPersonaWorldbooksContent(personaIndex, []) || '';
                    } catch (e) {
                        console.warn('获取世界书失败:', e);
                    }
                }
            }
        } else {
            // 没有关联人设，使用联系人基本信息
            result.aiPersonaInfo = `【角色信息】
昵称：${contact.nickname || contact.name || '未知'}
备注：${contact.remark || '无'}`;
        }

        // === 4. 构建用户人设信息（支持面具）===
        try {
            const myPersonaRecord = await AppDB.appSettings.get('my_persona');
            const myPersona = myPersonaRecord?.value || {};
            
            let userCore = {};
            if (persona && persona.useMask && persona.maskPersona) {
                userCore = persona.maskPersona;
            } else {
                userCore = myPersona;
            }

            const userWechatName = userCore.wechatNickname || userCore.nickname || userCore.name || '我';
            
            if (userCore.mode === 'detailed') {
                result.userPersonaInfo = `【用户信息】
昵称：${userWechatName}
真实姓名：${userCore.name || '未知'}
性别：${userCore.gender || '未知'}
年龄：${userCore.age || '未知'}
身份：${userCore.identity || '未知'}
性格：${userCore.personality || '未知'}
${userCore.relationship ? '与角色关系：' + userCore.relationship : ''}`;
            } else {
                result.userPersonaInfo = `【用户信息】
昵称：${userWechatName}
人设描述：${userCore.bio || '普通用户'}`;
            }
        } catch (e) {
            console.warn('获取用户人设失败:', e);
            result.userPersonaInfo = '【用户信息】\n普通用户';
        }

        return result;
    },

    // 构建 AI 场景分析 prompt
    buildSceneAnalysisPrompt(context) {
        const sceneText = this.createState.sceneText;
        const contactName = this.createState.selectedContact?.nickname || 
                            this.createState.selectedContact?.name || '未知';

        return `你是一个专业的 ASMR/助眠内容策划师。根据场景描述和角色信息，策划最佳的环境音效与背景音乐配置。

## 一、场景描述
「${sceneText}」

## 二、角色档案
${context.aiPersonaInfo}
${context.worldbookContent ? `\n## 三、背景知识\n${context.worldbookContent}` : ''}

## ${context.worldbookContent ? '四' : '三'}、用户档案
${context.userPersonaInfo}

## 可用音效资源

### 内置生成器
| ID | 名称 | 特点 |
|----|------|------|
| white | 白噪音 | 专注、屏蔽杂音、安静环境 |
| pink | 粉噪音 | 深度睡眠、放松、治愈 |
| brown | 棕噪音 | 冥想、安抚、低沉氛围 |
| wind | 风声 | 自然、户外、空旷 |

### Freesound 在线音效库
通过英文关键词搜索，可获取各类环境音效，例如：
rain, thunder, fireplace, ocean, birds, cafe, typing, heartbeat, breathing, footsteps, crickets, clock, wind chimes, piano, music box, forest, river, train, subway, airplane, keyboard, pen writing 等。
（可自由推荐任意英文关键词，不限于以上列表）

## 策划任务

### 1. 场景与角色分析
- 理解场景的氛围、环境、时间、情绪
- 分析角色在此场景的表现特点
- 考虑用户与角色的关系如何影响氛围

### 2. 音效配置
- 可从内置生成器选择（可选，非必须）
- 推荐 Freesound 英文关键词（自由推荐，数量不限）
- 注意音效搭配的协调性和层次感

### 3. 音乐风格
为 AI 音乐生成器设计描述（中文），格式参考：
「风格类型,情绪氛围,场景环境,乐器特色,氛围关键词」
示例：「轻柔钢琴,温柔私密,深夜卧室,弦乐点缀,ASMR氛围,舒缓入眠」

## 输出格式

严格 JSON 格式：
{
  "sceneAnalysis": {
    "type": "场景类型",
    "environment": "环境设定",
    "mood": "情绪氛围",
    "characterNote": "角色在此场景的特点"
  },
  "ambients": ["内置音效ID，可为空数组"],
  "freesoundKeywords": ["英文关键词"],
  "musicPrompt": "音乐风格描述",
  "reason": "策划理由说明"
}

只输出 JSON。`;
    },

    // 调用 AI API 进行场景分析
    async callSceneAnalysisAI(prompt) {
        // 使用统一的 AI API 调用函数
        const systemPrompt = '你是一个专业的睡眠助手，擅长根据场景推荐合适的音效和氛围配置。只输出JSON，不要其他内容。';
        
        try {
            const response = await window.callAIAPI(prompt, [], null, systemPrompt, 0.7);
            return response;
        } catch (e) {
            throw new Error(e.message || 'AI API 调用失败');
        }
    },

    // 解析 AI 推荐响应
    parseAIRecommendation(responseText) {
        // 提取 JSON
        const jsonMatch = responseText.match(/```json\s*([\s\S]*?)\s*```/) || responseText.match(/\{[\s\S]*\}/);
        if (!jsonMatch) {
            throw new Error('AI 响应格式错误');
        }

        const jsonStr = jsonMatch[1] || jsonMatch[0];
        const parsed = JSON.parse(jsonStr);

        return {
            sceneAnalysis: parsed.sceneAnalysis || {},
            ambients: parsed.ambients || [],
            freesoundKeywords: parsed.freesoundKeywords || [],
            musicPrompt: parsed.musicPrompt || '',
            reason: parsed.reason || ''
        };
    },

    // 搜索 Freesound 获取推荐的在线音效
    async searchFreesoundForScene(keywords) {
        const apiKeySetting = await AppDB.dreamlandSettings.get('freesoundApiKey');
        const apiKey = apiKeySetting?.value;
        if (!apiKey) return [];

        const results = [];
        // 限制最多搜索3个关键词，每个最多取2个结果
        const limitedKeywords = keywords.slice(0, 3);

        for (const keyword of limitedKeywords) {
            try {
                const url = `https://freesound.org/apiv2/search/text/?query=${encodeURIComponent(keyword)}&filter=duration:[5 TO 300]&fields=id,name,previews,duration&page_size=2&token=${apiKey}`;
                const response = await fetch(url);
                if (response.ok) {
                    const data = await response.json();
                    for (const sound of data.results || []) {
                        results.push({
                            id: `freesound:${sound.id}`,
                            name: sound.name.slice(0, 30),
                            type: 'freesound',
                            url: sound.previews?.['preview-hq-mp3'] || sound.previews?.['preview-lq-mp3'],
                            duration: sound.duration
                        });
                    }
                }
            } catch (e) {
                console.warn(`Freesound 搜索 "${keyword}" 失败:`, e);
            }
        }

        return results;
    },

    // 应用 AI 推荐到 createState
    applyAIRecommendation(recommendation) {
        // 音效池：内置 + AI推荐的Freesound
        this.createState.ambientPool = [];
        for (const id of recommendation.ambients) {
            const builtin = this.builtinAmbients.find(b => b.id === id);
            if (builtin) {
                this.createState.ambientPool.push({
                    id: builtin.id,
                    name: builtin.name,
                    type: 'builtin',
                    desc: builtin.desc
                });
            }
        }
        // 加入 AI 推荐的 Freesound 音效
        this.createState.ambientPool.push(...this.createState.aiRecommendedAmbients);

        // 音乐描述
        if (recommendation.musicPrompt) {
            this.createState.enableMusic = true;
            this.createState.musicPrompt = recommendation.musicPrompt;
        }

        // AI 推荐理由（包含场景分析）
        let reasonText = recommendation.reason || '';
        if (recommendation.sceneAnalysis) {
            const sa = recommendation.sceneAnalysis;
            reasonText = `【${sa.type || ''}·${sa.mood || ''}】${sa.characterNote || ''} ${reasonText}`;
        }
        this.createState.aiReason = reasonText;
    },

    // ========== 音效选择弹窗 ==========
    openAmbientModal() {
        const modal = document.getElementById('dreamland-ambient-modal');
        if (!modal) return;

        // 重置搜索输入框和结果
        const searchInput = document.getElementById('dreamland-ambient-search-input');
        const searchResults = document.getElementById('dreamland-ambient-search-results');
        if (searchInput) searchInput.value = '';
        if (searchResults) searchResults.innerHTML = '';

        // 停止正在试听的音频
        this.stopStreamingAudio();

        // 渲染内置音效
        this.renderBuiltinAmbients();

        // 渲染收藏音效
        this.renderFavoriteAmbients();

        // 渲染 AI 推荐音效
        this.renderAIRecommendedAmbients();

        modal.classList.add('show');
    },

    closeAmbientModal() {
        const modal = document.getElementById('dreamland-ambient-modal');
        if (modal) modal.classList.remove('show');
        this.updateAmbientPoolPreview();
    },

    renderBuiltinAmbients() {
        // 内置音效在HTML中是静态的，只需更新选中状态
        document.querySelectorAll('#dreamland-ambient-builtin-grid .dreamland-ambient-option').forEach(opt => {
            const isSelected = this.createState.ambientPool.some(p => p.id === opt.dataset.id && p.type === 'builtin');
            opt.classList.toggle('selected', isSelected);
        });
    },

    async renderFavoriteAmbients() {
        const container = document.getElementById('dreamland-ambient-favorites-list');
        if (!container) return;

        try {
            // 统一使用 dreamlandAssets 表（与 toggleFavorite 一致）
            await this.loadFavoritesCache();
            const favorites = this.favorites || [];

            if (favorites.length === 0) {
                container.innerHTML = '<div class="dreamland-empty-hint">暂无收藏，可在搜索结果中收藏音效</div>';
                return;
            }

            container.innerHTML = favorites.map(f => {
                // 从 dreamlandAssets 表的字段映射
                const id = `freesound:${f.sourceId}`;
                const isSelected = this.createState.ambientPool.some(p => p.id === id);
                return `
                    <div class="dreamland-ambient-option ${isSelected ? 'selected' : ''}" 
                         data-id="${id}" data-type="freesound" 
                         data-url="${f.previewUrl || ''}" data-name="${this.escapeHtml(f.name)}">
                        <button class="ambient-preview-btn" data-url="${f.previewUrl || ''}" title="试听">
                            <i class="fa-solid fa-play"></i>
                        </button>
                        <span class="ambient-name">${this.escapeHtml(f.name)}</span>
                        <span class="ambient-check"></span>
                    </div>
                `;
            }).join('');

            // 绑定点击事件
            container.querySelectorAll('.dreamland-ambient-option').forEach(opt => {
                // 试听按钮
                const previewBtn = opt.querySelector('.ambient-preview-btn');
                if (previewBtn) {
                    previewBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        vibrate();
                        this.playStreamingAudio(previewBtn.dataset.url, previewBtn);
                    });
                }
                // 选择整个选项
                opt.addEventListener('click', (e) => {
                    if (e.target.closest('.ambient-preview-btn')) return;
                    vibrate();
                    // 添加到 AI 推荐列表以便后续引用
                    const existingAI = this.createState.aiRecommendedAmbients.find(a => a.id === opt.dataset.id);
                    if (!existingAI && opt.dataset.url) {
                        this.createState.aiRecommendedAmbients.push({
                            id: opt.dataset.id,
                            name: opt.dataset.name,
                            type: 'freesound',
                            url: opt.dataset.url
                        });
                    }
                    this.toggleAmbientSelection(opt.dataset.id, opt.dataset.type);
                });
            });
        } catch (e) {
            console.warn('加载收藏失败:', e);
            container.innerHTML = '<div class="dreamland-empty-hint">加载收藏失败</div>';
        }
    },

    renderAIRecommendedAmbients() {
        const section = document.getElementById('dreamland-ambient-ai-section');
        const container = document.getElementById('dreamland-ambient-ai-list');
        if (!container) return;

        const aiResults = this.createState.aiRecommendedAmbients || [];

        if (aiResults.length === 0) {
            if (section) section.style.display = 'none';
            container.innerHTML = '';
            return;
        }

        // 显示 AI 推荐区域
        if (section) section.style.display = 'block';

        container.innerHTML = aiResults.map(a => {
            const isSelected = this.createState.ambientPool.some(p => p.id === a.id);
            return `
                <div class="dreamland-ambient-option ${isSelected ? 'selected' : ''}" 
                     data-id="${a.id}" data-type="freesound" 
                     data-url="${a.url || ''}" data-name="${this.escapeHtml(a.name)}">
                    <button class="ambient-preview-btn" data-url="${a.url || ''}" title="试听">
                        <i class="fa-solid fa-play"></i>
                    </button>
                    <span class="ambient-name">${this.escapeHtml(a.name)}</span>
                    <span class="ambient-check"></span>
                </div>
            `;
        }).join('');

        // 绑定点击事件
        container.querySelectorAll('.dreamland-ambient-option').forEach(opt => {
            // 试听按钮
            const previewBtn = opt.querySelector('.ambient-preview-btn');
            if (previewBtn) {
                previewBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    vibrate();
                    this.playStreamingAudio(previewBtn.dataset.url, previewBtn);
                });
            }
            // 选择整个选项
            opt.addEventListener('click', (e) => {
                if (e.target.closest('.ambient-preview-btn')) return;
                vibrate();
                this.toggleAmbientSelection(opt.dataset.id, opt.dataset.type);
            });
        });
    },

    toggleAmbientSelection(id, type) {
        const index = this.createState.ambientPool.findIndex(p => p.id === id);

        if (index >= 0) {
            // 取消选择
            this.createState.ambientPool.splice(index, 1);
        } else {
            // 添加选择
            let item;
            if (type === 'builtin') {
                const builtin = this.builtinAmbients.find(b => b.id === id);
                item = { id, name: builtin?.name || id, type: 'builtin', desc: builtin?.desc };
            } else if (type === 'freesound') {
                // 从 AI 推荐或收藏中查找
                const aiItem = this.createState.aiRecommendedAmbients.find(a => a.id === id);
                if (aiItem) {
                    item = aiItem;
                } else {
                    item = { id, name: id.replace('freesound:', ''), type: 'freesound' };
                }
            }
            if (item) {
                this.createState.ambientPool.push(item);
            }
        }

        this.updateAmbientModalUI();
    },

    updateAmbientModalUI() {
        // 更新内置选中状态
        document.querySelectorAll('#dreamland-ambient-builtin-grid .dreamland-ambient-option').forEach(opt => {
            const isSelected = this.createState.ambientPool.some(p => p.id === opt.dataset.id);
            opt.classList.toggle('selected', isSelected);
        });

        // 更新收藏选中状态
        document.querySelectorAll('#dreamland-ambient-favorites-list .dreamland-ambient-option').forEach(opt => {
            const isSelected = this.createState.ambientPool.some(p => p.id === opt.dataset.id);
            opt.classList.toggle('selected', isSelected);
        });

        // 更新 AI 推荐选中状态
        document.querySelectorAll('#dreamland-ambient-ai-list .dreamland-ambient-option').forEach(opt => {
            const isSelected = this.createState.ambientPool.some(p => p.id === opt.dataset.id);
            opt.classList.toggle('selected', isSelected);
        });

        // 更新已选列表显示
        const selectedList = document.getElementById('dreamland-ambient-selected-list');
        if (selectedList) {
            if (this.createState.ambientPool.length === 0) {
                selectedList.textContent = '无';
            } else {
                selectedList.textContent = this.createState.ambientPool.map(p => p.name).join('、');
            }
        }
    },

    // 搜索在线音效
    async searchAmbientSounds() {
        const input = document.getElementById('dreamland-ambient-search-input');
        const resultsContainer = document.getElementById('dreamland-ambient-search-results');
        const query = input?.value?.trim();

        if (!query) {
            this.showToast('请输入搜索关键词');
            return;
        }

        const apiKeySetting = await AppDB.dreamlandSettings.get('freesoundApiKey');
        const apiKey = apiKeySetting?.value;
        if (!apiKey) {
            this.showToast('请先在设置中配置 Freesound API Key');
            return;
        }

        resultsContainer.innerHTML = '<div class="dreamland-loading-text">搜索中...</div>';

        try {
            const url = `https://freesound.org/apiv2/search/text/?query=${encodeURIComponent(query)}&filter=duration:[5 TO 300]&fields=id,name,previews,duration&page_size=10&token=${apiKey}`;
            const response = await fetch(url);

            if (!response.ok) {
                throw new Error(`搜索失败: ${response.status}`);
            }

            const data = await response.json();
            const results = data.results || [];

            if (results.length === 0) {
                resultsContainer.innerHTML = '<div class="dreamland-empty-hint">未找到结果</div>';
                return;
            }

            resultsContainer.innerHTML = results.map(sound => {
                const id = `freesound:${sound.id}`;
                const isSelected = this.createState.ambientPool.some(p => p.id === id);
                return `
                    <div class="dreamland-ambient-option ${isSelected ? 'selected' : ''}" data-id="${id}" data-type="freesound" data-url="${sound.previews?.['preview-hq-mp3'] || ''}" data-name="${sound.name.slice(0, 30)}">
                        <span class="dreamland-ambient-emoji">🔊</span>
                        <span class="dreamland-ambient-name">${sound.name.slice(0, 25)}</span>
                        <span class="dreamland-ambient-desc">${Math.round(sound.duration)}秒</span>
                    </div>
                `;
            }).join('');

            // 绑定点击事件
            resultsContainer.querySelectorAll('.dreamland-ambient-option').forEach(opt => {
                opt.addEventListener('click', () => {
                    vibrate();
                    // 添加到 AI 推荐列表以便后续引用
                    const existingAI = this.createState.aiRecommendedAmbients.find(a => a.id === opt.dataset.id);
                    if (!existingAI) {
                        this.createState.aiRecommendedAmbients.push({
                            id: opt.dataset.id,
                            name: opt.dataset.name,
                            type: 'freesound',
                            url: opt.dataset.url
                        });
                    }
                    this.toggleAmbientSelection(opt.dataset.id, 'freesound');
                });
            });

        } catch (e) {
            console.error('搜索失败:', e);
            resultsContainer.innerHTML = `<div class="dreamland-empty-hint">搜索失败: ${e.message}</div>`;
        }
    },

    // ========== 背景图选择弹窗 ==========
    openBgModal() {
        const modal = document.getElementById('dreamland-bg-modal');
        if (!modal) return;

        // 渲染内置背景
        this.renderBuiltinBackgrounds();

        // 渲染用户上传背景
        this.renderUserBackgrounds();

        // 设置间隔选项状态
        document.querySelectorAll('#dreamland-modal-interval-options .dreamland-interval-option').forEach(opt => {
            opt.classList.toggle('active', parseInt(opt.dataset.interval) === this.createState.backgroundInterval);
        });

        modal.classList.add('show');
    },

    closeBgModal() {
        const modal = document.getElementById('dreamland-bg-modal');
        if (modal) modal.classList.remove('show');
        this.updateBgPoolPreview();
    },

    renderBuiltinBackgrounds() {
        // 内置背景在HTML中是静态的，只需更新选中状态
        document.querySelectorAll('#dreamland-bg-builtin-grid .dreamland-bg-option').forEach(opt => {
            const isSelected = this.createState.backgrounds.some(b => b.id === opt.dataset.id && b.type === 'builtin');
            opt.classList.toggle('selected', isSelected);
        });
    },

    async renderUserBackgrounds() {
        const container = document.getElementById('dreamland-bg-user-grid');
        if (!container) return;

        try {
            const assets = await AppDB.dreamlandAssets.where('type').equals('background').toArray();

            if (assets.length === 0) {
                container.innerHTML = '<div class="dreamland-empty-hint">暂无上传的背景图</div>';
                return;
            }

            container.innerHTML = assets.map(asset => {
                const isSelected = this.createState.backgrounds.some(b => b.id === asset.id);
                return `
                    <div class="dreamland-bg-option ${isSelected ? 'selected' : ''}" data-id="${asset.id}" data-type="user">
                        <div class="bg-thumb user" style="background-image: url('${asset.url}')"></div>
                        <span class="bg-name">${asset.name}</span>
                        <span class="bg-check"></span>
                    </div>
                `;
            }).join('');

            // 绑定点击事件
            container.querySelectorAll('.dreamland-bg-option').forEach(opt => {
                opt.addEventListener('click', () => {
                    vibrate();
                    this.toggleBgSelection(opt.dataset.id, 'user');
                });
            });
        } catch (e) {
            console.warn('加载用户背景失败:', e);
            container.innerHTML = '<div class="dreamland-empty-hint">加载失败</div>';
        }
    },

    async toggleBgSelection(id, type) {
        const index = this.createState.backgrounds.findIndex(b => b.id === id);

        if (index >= 0) {
            // 取消选择
            this.createState.backgrounds.splice(index, 1);
        } else {
            // 添加选择
            let item;
            if (type === 'builtin') {
                const builtin = this.builtinBackgrounds.find(b => b.id === id);
                // 内置背景使用预定义的渐变色
                const builtinUrls = {
                    'starry': 'linear-gradient(135deg, #0c0c2e 0%, #1a1a4e 50%, #2d1b4e 100%)',
                    'night': 'linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%)',
                    'forest': 'linear-gradient(135deg, #134e3c 0%, #1a3a2f 50%, #0d2818 100%)',
                    'beach': 'linear-gradient(135deg, #0a2a3a 0%, #1a4a5a 50%, #2a6070 100%)',
                    'aurora': 'linear-gradient(135deg, #0a1628 0%, #1a3050 30%, #104040 60%, #1a5050 100%)',
                    'mountain': 'linear-gradient(135deg, #2c3e50 0%, #3d566e 50%, #4a6572 100%)',
                    'moon': 'linear-gradient(135deg, #1a1a2e 0%, #2d2d44 50%, #3d3d5c 100%)',
                    'candle': 'linear-gradient(135deg, #1a0a00 0%, #2d1a0a 50%, #3d2a1a 100%)'
                };
                item = { id, name: builtin?.name || id, type: 'builtin', url: builtinUrls[id] || '#1a1a1a' };
            } else if (type === 'user') {
                // 从数据库获取用户上传的背景图
                try {
                    const asset = await AppDB.dreamlandAssets.get(parseInt(id));
                    item = { id, name: asset?.name || id, type: 'user', url: asset?.url || '' };
                } catch (e) {
                    item = { id, name: id, type: 'user', url: '' };
                }
            }
            if (item) {
                this.createState.backgrounds.push(item);
            }
        }

        this.updateBgModalUI();
    },

    updateBgModalUI() {
        // 更新内置选中状态
        document.querySelectorAll('#dreamland-bg-builtin-grid .dreamland-bg-option').forEach(opt => {
            const isSelected = this.createState.backgrounds.some(b => b.id === opt.dataset.id);
            opt.classList.toggle('selected', isSelected);
        });

        // 更新用户上传选中状态
        document.querySelectorAll('#dreamland-bg-user-grid .dreamland-bg-option').forEach(opt => {
            const isSelected = this.createState.backgrounds.some(b => b.id === opt.dataset.id);
            opt.classList.toggle('selected', isSelected);
        });

        // 更新已选列表显示
        const selectedList = document.getElementById('dreamland-bg-selected-list');
        if (selectedList) {
            if (this.createState.backgrounds.length === 0) {
                selectedList.textContent = '无';
            } else {
                selectedList.textContent = this.createState.backgrounds.map(b => b.name).join('、');
            }
        }
    },

    // 开始会话
    isStartingSession: false,  // 防重复标记
    
    async startSession() {
        // 防止重复点击
        if (this.isStartingSession) return;
        this.isStartingSession = true;

        try {
            const { selectedContact, sceneText, duration, isContinuousMode, ambientPool, backgrounds, backgroundInterval, enableMusic, musicPrompt, enableSummary } = this.createState;

            if (!selectedContact || !sceneText.trim()) {
                this.showToast('请完成必填项');
                this.isStartingSession = false;
                return;
            }

            // === 音色 ID 前置校验（按当前选择的 provider 严格校验）===
            const _ttsProvider = this.createState.ttsProvider || 'minimax';
            if (!window.VoiceManager) {
                this.showToast('语音模块未就绪');
                this.isStartingSession = false;
                return;
            }
            if (_ttsProvider === 'fish') {
                if (!(await VoiceManager.isFishConfigured())) {
                    this.showToast('请先在设置中配置 Fish Audio API');
                    this.isStartingSession = false;
                    return;
                }
            } else {
                if (!(await VoiceManager.isConfigured())) {
                    this.showToast('请先在设置中配置 MiniMax API');
                    this.isStartingSession = false;
                    return;
                }
            }
            const _vc = await VoiceManager.getContactVoice(selectedContact.id);
            const _usedVoiceId = _ttsProvider === 'fish' ? _vc?.fishVoiceId : _vc?.voiceId;
            if (!_usedVoiceId) {
                const _providerName = _ttsProvider === 'fish' ? 'Fish' : 'MiniMax';
                const _charName = selectedContact.nickname || selectedContact.name || 'TA';
                this.showToast(`请先到「${_charName}」的语音设置配置 ${_providerName} 音色 ID`);
                this.isStartingSession = false;
                return;
            }

        const defaultAvatar = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect fill="#333" width="100" height="100"/><text x="50" y="55" text-anchor="middle" fill="#666" font-size="40">?</text></svg>');

        // 读取全局音乐 model 设置，快照进 session（回放缓存键稳定）
        const musicModelRec = await AppDB.dreamlandSettings.get('musicModel');

        // 保存会话配置
        const session = {
            id: Date.now(),
            contactId: selectedContact.id,
            contactName: selectedContact.nickname || selectedContact.name,
            contactAvatar: selectedContact.avatar || defaultAvatar,
            scene: this.createState.selectedTemplate,
            sceneText: sceneText,
            duration: isContinuousMode ? -1 : duration,  // -1 表示持续模式
            isContinuousMode: isContinuousMode,
            ambientPool: ambientPool,
            backgrounds: backgrounds,
            backgroundInterval: backgroundInterval,
            enableMusic: enableMusic,
            musicPrompt: musicPrompt,
            musicModel: musicModelRec?.value || 'music-2.6',
            enableSummary: enableSummary,
            entryMode: this.createState.entryMode,
            aiReason: this.createState.aiReason,
            language: this.createState.language || 'zh',  // 对话语言
            showTranslation: this.createState.showTranslation,  // 是否显示翻译
            ttsProvider: _ttsProvider,  // 本次助眠的 TTS 引擎
            createdAt: new Date().toISOString(),
            type: 'session'
        };

        // 存储到 IndexedDB
        try {
            await AppDB.dreamlandSessions.add(session);
        } catch (e) {
            console.error('保存会话失败:', e);
        }

        // 直接进入沉浸式播放界面（不关闭弹窗，避免回到主页面）
        ScriptEngine.start(session);
        
        // 延迟关闭弹窗和刷新历史（在沉浸界面显示后）
        setTimeout(() => {
            this.closeCreateModal();
            this.loadHistory();
            this.isStartingSession = false;  // 重置防重复标记
        }, 100);

        } catch (e) {
            console.error('启动会话失败:', e);
            this.showToast('启动失败');
            this.isStartingSession = false;
        }
    },

    // 加载历史记录
    async loadHistory() {
        const listEl = document.getElementById('dreamland-history-list');
        const emptyEl = document.getElementById('dreamland-empty-state');
        if (!listEl || !emptyEl) return;

        let sessions = [];
        try {
            sessions = await AppDB.dreamlandSessions.orderBy('id').reverse().limit(50).toArray();
        } catch (e) {
            console.error('加载历史失败:', e);
        }

        // 清除旧的历史项
        const oldItems = listEl.querySelectorAll('.dreamland-history-item');
        oldItems.forEach(item => item.remove());

        if (sessions.length === 0) {
            emptyEl.style.display = 'block';
            return;
        }

        emptyEl.style.display = 'none';

        sessions.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

        const templateNames = {
            night: '温柔晚安',
            rain: '雨夜安眠',
            home: '居家陪伴',
            massage: '按摩放松',
            intimate: '亲密哄睡',
            custom: '自定义'
        };

        const defaultAvatar = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect fill="#333" width="100" height="100"/><text x="50" y="55" text-anchor="middle" fill="#666" font-size="40">?</text></svg>');

        const historyHTML = sessions.map(s => {
            const date = new Date(s.createdAt);
            const timeStr = this.formatDate(date);
            const isPurchased = s.type === 'purchased';
            
            return `
                <div class="dreamland-history-item" data-id="${s.id}">
                    <img class="dreamland-history-avatar" src="${s.contactAvatar || defaultAvatar}" alt="">
                    <div class="dreamland-history-info">
                        <div class="dreamland-history-title">
                            ${s.contactName || '未知'}
                            <span class="dreamland-history-tag ${isPurchased ? 'purchased' : ''}">${isPurchased ? '已购买' : (templateNames[s.scene] || s.scene)}</span>
                        </div>
                        <div class="dreamland-history-meta">
                            <span>${timeStr}</span>
                            <span>·</span>
                            <span>${(s.isContinuousMode || s.duration <= 0) ? '持续' : s.duration + '分钟'}</span>
                        </div>
                    </div>
                    <div class="dreamland-history-play">▶</div>
                </div>
            `;
        }).join('');

        // 插入新的历史项
        listEl.insertAdjacentHTML('beforeend', historyHTML);

        // 绑定点击播放和长按删除
        listEl.querySelectorAll('.dreamland-history-item').forEach(item => {
            let pressTimer;
            let isLongPress = false;

            // 长按删除
            item.addEventListener('touchstart', (e) => {
                isLongPress = false;
                pressTimer = setTimeout(() => {
                    isLongPress = true;
                    vibrate();
                    const sessionId = parseInt(item.dataset.id);
                    if (confirm('确定删除这条记录吗？')) {
                        AppDB.dreamlandSessions.delete(sessionId).then(() => {
                            item.remove();
                            this.showToast('已删除');
                            // 检查是否需要显示空状态
                            const remaining = listEl.querySelectorAll('.dreamland-history-item');
                            if (remaining.length === 0) {
                                emptyEl.style.display = 'block';
                            }
                        });
                    }
                }, 600);
            });

            item.addEventListener('touchend', () => {
                clearTimeout(pressTimer);
            });

            item.addEventListener('touchmove', () => {
                clearTimeout(pressTimer);
            });

            // 点击回放
            item.addEventListener('click', async () => {
                if (isLongPress) return; // 长按后不触发点击
                vibrate();
                const sessionId = parseInt(item.dataset.id);
                try {
                    const session = await AppDB.dreamlandSessions.get(sessionId);
                    if (session) {
                        session.isReplay = true;  // 标记为回放模式
                        ScriptEngine.start(session);
                    } else {
                        this.showToast('会话数据不存在');
                    }
                } catch (e) {
                    console.error('加载会话失败:', e);
                    this.showToast('加载失败');
                }
            });
        });
    },

    // 格式化日期
    formatDate(date) {
        const now = new Date();
        const diff = now - date;
        const days = Math.floor(diff / (1000 * 60 * 60 * 24));

        if (days === 0) return '今天';
        if (days === 1) return '昨天';
        if (days < 7) return `${days}天前`;
        
        return `${date.getMonth() + 1}/${date.getDate()}`;
    },

    // 显示提示
    showToast(message) {
        const toast = document.createElement('div');
        toast.className = 'dreamland-toast';
        toast.textContent = message;
        document.body.appendChild(toast);

        setTimeout(() => toast.classList.add('show'), 10);
        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => toast.remove(), 300);
        }, 2000);
    },

    // ===== 素材管理页 =====
    openAssetsPage() {
        const page = document.getElementById('dreamland-assets-page');
        if (page) {
            page.style.display = 'flex';
            this.loadAssetsPageData();
        }
    },

    closeAssetsPage() {
        const page = document.getElementById('dreamland-assets-page');
        if (page) {
            page.style.display = 'none';
        }
    },

    async loadAssetsPageData() {
        // 加载设置
        await this.loadAssetsSettings();
        // 加载用户素材
        await this.loadUserAssets();
        // 加载收藏列表
        await this.loadFavorites();
        // 更新存储信息
        await this.updateStorageInfo();
        // 绑定素材页事件
        this.bindAssetsPageEvents();
    },

    async loadAssetsSettings() {
        try {
            // 加载音乐开关
            const musicEnabled = await AppDB.dreamlandSettings.get('enableMusic');
            const toggle = document.getElementById('dreamland-music-enabled');
            if (toggle) {
                toggle.checked = musicEnabled?.value || false;
                this.updateMusicSettingsVisibility(toggle.checked);
            }

            // 加载 Freesound API Key
            const freesoundKey = await AppDB.dreamlandSettings.get('freesoundApiKey');
            const keyInput = document.getElementById('freesound-api-key');
            if (keyInput && freesoundKey?.value) {
                keyInput.value = freesoundKey.value;
            }

            // 加载音乐 model 设置（默认 music-2.6）
            const musicModel = await AppDB.dreamlandSettings.get('musicModel');
            const modelSel = document.getElementById('dreamland-music-model');
            if (modelSel) {
                modelSel.value = musicModel?.value || 'music-2.6';
            }
        } catch (e) {
            console.error('加载素材设置失败:', e);
        }
    },

    async loadUserAssets() {
        try {
            // 加载用户音效
            const sounds = await AppDB.dreamlandAssets.where('type').equals('sound').toArray();
            this.renderUserSounds(sounds);

            // 加载用户背景图
            const bgs = await AppDB.dreamlandAssets.where('type').equals('background').toArray();
            this.renderMyBackgrounds(bgs);
        } catch (e) {
            console.error('加载用户素材失败:', e);
        }
    },

    renderUserSounds(sounds) {
        const container = document.getElementById('dreamland-my-sounds');
        const countEl = document.getElementById('my-sounds-count');
        if (!container) return;

        if (countEl) countEl.textContent = `(${sounds.length}个)`;

        if (sounds.length === 0) {
            container.innerHTML = '';
            return;
        }

        container.innerHTML = sounds.map(s => `
            <div class="dreamland-my-sound-item" data-id="${s.id}">
                <span class="my-sound-name">${s.name}</span>
                <button class="my-sound-play" data-id="${s.id}">▶</button>
                <button class="my-sound-delete" data-id="${s.id}">✕</button>
            </div>
        `).join('');
    },

    // 素材管理页 - 我的背景图渲染
    renderMyBackgrounds(bgs) {
        const container = document.getElementById('dreamland-my-bgs');
        const countEl = document.getElementById('my-bgs-count');
        if (!container) return;

        if (countEl) countEl.textContent = `(${bgs.length}张)`;

        // 生成用户背景 + 上传按钮
        const bgItems = bgs.map(b => `
            <div class="dreamland-bg-item user-bg" data-id="${b.id}">
                <div class="bg-preview" style="background-image: url('${b.url}')"></div>
                <span class="bg-name editable" data-id="${b.id}">${this.escapeHtml(b.name)}</span>
                <button class="my-bg-delete" data-id="${b.id}">✕</button>
            </div>
        `).join('');

        // 上传按钮始终在最后
        const uploadBtn = `
            <div class="dreamland-bg-item dreamland-bg-upload">
                <div class="bg-preview bg-upload-btn">
                    <span class="upload-plus">+</span>
                </div>
                <span class="bg-name">上传图片</span>
            </div>
        `;

        container.innerHTML = bgItems + uploadBtn;
    },

    async updateStorageInfo() {
        try {
            let soundsSize = 0;
            let bgsSize = 0;
            let musicSize = 0;

            const assets = await AppDB.dreamlandAssets.toArray();
            assets.forEach(a => {
                const size = a.size || 0;
                if (a.type === 'sound') soundsSize += size;
                else if (a.type === 'background') bgsSize += size;
                else if (a.type === 'music') musicSize += size;
            });

            const formatSize = (bytes) => {
                if (bytes < 1024) return bytes + ' B';
                if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
                return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
            };

            document.getElementById('storage-sounds').textContent = formatSize(soundsSize);
            document.getElementById('storage-bgs').textContent = formatSize(bgsSize);
            document.getElementById('storage-music').textContent = formatSize(musicSize);
            document.getElementById('storage-total').textContent = formatSize(soundsSize + bgsSize + musicSize);
        } catch (e) {
            console.error('更新存储信息失败:', e);
        }
    },

    bindAssetsPageEvents() {
        // 音乐开关
        const musicToggle = document.getElementById('dreamland-music-enabled');
        if (musicToggle && !musicToggle._bound) {
            musicToggle._bound = true;
            musicToggle.addEventListener('change', async (e) => {
                const enabled = e.target.checked;
                await AppDB.dreamlandSettings.put({ key: 'enableMusic', value: enabled });
                this.updateMusicSettingsVisibility(enabled);
            });
        }

        // Freesound API Key 保存
        const apiSaveBtn = document.getElementById('freesound-api-save');
        if (apiSaveBtn && !apiSaveBtn._bound) {
            apiSaveBtn._bound = true;
            apiSaveBtn.addEventListener('click', async () => {
                vibrate();
                const apiKey = document.getElementById('freesound-api-key')?.value?.trim();
                if (!apiKey) {
                    this.showToast('请输入API Key');
                    return;
                }
                await AppDB.dreamlandSettings.put({ key: 'freesoundApiKey', value: apiKey });
                this.showToast('API Key已保存');
            });
        }

        // 排序按钮
        const sortOptions = document.getElementById('dreamland-sort-options');
        if (sortOptions && !sortOptions._bound) {
            sortOptions._bound = true;
            sortOptions.addEventListener('click', (e) => {
                const btn = e.target.closest('.dreamland-sort-btn');
                if (btn) {
                    vibrate();
                    sortOptions.querySelectorAll('.dreamland-sort-btn').forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                    this.currentSort = btn.dataset.sort;
                    // 如果已有搜索结果，重新搜索
                    const keyword = document.getElementById('dreamland-sound-search')?.value?.trim();
                    if (keyword) {
                        this.searchOnlineSounds();
                    }
                }
            });
        }

        // 搜索按钮
        const searchBtn = document.getElementById('dreamland-sound-search-btn');
        if (searchBtn && !searchBtn._bound) {
            searchBtn._bound = true;
            searchBtn.addEventListener('click', () => {
                vibrate();
                this.searchOnlineSounds();
            });
        }

        // 搜索输入框回车
        const searchInput = document.getElementById('dreamland-sound-search');
        if (searchInput && !searchInput._bound) {
            searchInput._bound = true;
            searchInput.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') {
                    vibrate();
                    this.searchOnlineSounds();
                }
            });
        }

        // 搜索结果容器点击（播放/收藏）
        const searchResults = document.getElementById('dreamland-search-results');
        if (searchResults && !searchResults._bound) {
            searchResults._bound = true;
            searchResults.addEventListener('click', (e) => {
                const playBtn = e.target.closest('.search-item-play');
                const favBtn = e.target.closest('.search-item-fav');
                
                if (playBtn) {
                    vibrate();
                    const url = playBtn.dataset.url;
                    this.playStreamingAudio(url, playBtn);
                } else if (favBtn) {
                    vibrate();
                    const item = favBtn.closest('.dreamland-search-item');
                    this.toggleFavorite(item, favBtn);
                }
            });
        }

        // 收藏列表点击（播放/删除）
        const favoritesList = document.getElementById('dreamland-favorites-list');
        if (favoritesList && !favoritesList._bound) {
            favoritesList._bound = true;
            favoritesList.addEventListener('click', (e) => {
                const playBtn = e.target.closest('.favorite-play-btn');
                const deleteBtn = e.target.closest('.favorite-delete-btn');
                
                if (playBtn) {
                    vibrate();
                    const url = playBtn.dataset.url;
                    this.playStreamingAudio(url, playBtn);
                } else if (deleteBtn) {
                    vibrate();
                    const id = parseInt(deleteBtn.dataset.id);
                    this.removeFavorite(id);
                }
            });
        }

        // 音乐 model 选择
        const musicModelSel = document.getElementById('dreamland-music-model');
        if (musicModelSel && !musicModelSel._bound) {
            musicModelSel._bound = true;
            musicModelSel.addEventListener('change', async (e) => {
                vibrate();
                await AppDB.dreamlandSettings.put({ key: 'musicModel', value: e.target.value });
            });
        }

        // 上传音效
        const uploadSound = document.getElementById('dreamland-upload-sound');
        const soundInput = document.getElementById('dreamland-sound-input');
        if (uploadSound && soundInput && !uploadSound._bound) {
            uploadSound._bound = true;
            uploadSound.addEventListener('click', () => soundInput.click());
            soundInput.addEventListener('change', (e) => this.handleSoundUpload(e));
        }

        // 背景图 file input（放在网格外，不会被替换）
        const bgInput = document.getElementById('dreamland-bg-input');
        if (bgInput && !bgInput._bound) {
            bgInput._bound = true;
            bgInput.addEventListener('change', (e) => this.handleBgUpload(e));
        }

        // 内置音效试听
        const builtinSounds = document.getElementById('dreamland-builtin-sounds');
        if (builtinSounds && !builtinSounds._bound) {
            builtinSounds._bound = true;
            builtinSounds.addEventListener('click', (e) => {
                const item = e.target.closest('.dreamland-sound-item');
                if (item) {
                    vibrate();
                    const soundType = item.dataset.sound;
                    this.toggleBuiltinSound(soundType, item);
                }
            });
        }

        // 清理缓存按钮
        const clearMusicBtn = document.getElementById('clear-music-cache');
        if (clearMusicBtn && !clearMusicBtn._bound) {
            clearMusicBtn._bound = true;
            clearMusicBtn.addEventListener('click', async () => {
                vibrate();
                if (confirm('确定要清理音乐缓存吗？')) {
                    await AppDB.dreamlandAssets.where('type').equals('music').delete();
                    this.updateStorageInfo();
                    this.showToast('音乐缓存已清理');
                }
            });
        }

        // 清理全部素材按钮
        const clearAllBtn = document.getElementById('clear-all-assets');
        if (clearAllBtn && !clearAllBtn._bound) {
            clearAllBtn._bound = true;
            clearAllBtn.addEventListener('click', async () => {
                vibrate();
                if (confirm('确定要清理全部素材吗？此操作不可恢复！')) {
                    await AppDB.dreamlandAssets.clear();
                    this.loadUserAssets();
                    this.updateStorageInfo();
                    this.showToast('全部素材已清理');
                }
            });
        }

        // 用户音效操作（播放/删除）
        const mySounds = document.getElementById('dreamland-my-sounds');
        if (mySounds && !mySounds._bound) {
            mySounds._bound = true;
            mySounds.addEventListener('click', async (e) => {
                const playBtn = e.target.closest('.my-sound-play');
                const deleteBtn = e.target.closest('.my-sound-delete');

                if (playBtn) {
                    vibrate();
                    const id = parseInt(playBtn.dataset.id);
                    const asset = await AppDB.dreamlandAssets.get(id);
                    if (asset && asset.url) {
                        this.playStreamingAudio(asset.url, playBtn);
                    } else {
                        this.showToast('音效数据不存在');
                    }
                } else if (deleteBtn) {
                    vibrate();
                    const id = parseInt(deleteBtn.dataset.id);
                    if (confirm('确定要删除这个音效吗？')) {
                        await AppDB.dreamlandAssets.delete(id);
                        this.loadUserAssets();
                        this.updateStorageInfo();
                    }
                }
            });
        }

        // 用户背景图操作（上传/删除/编辑名字）- 使用事件委托
        const myBgs = document.getElementById('dreamland-my-bgs');
        if (myBgs && !myBgs._bound) {
            myBgs._bound = true;
            myBgs.addEventListener('click', async (e) => {
                const deleteBtn = e.target.closest('.my-bg-delete');
                const nameEl = e.target.closest('.bg-name.editable');
                const uploadBtn = e.target.closest('.dreamland-bg-upload');
                
                if (deleteBtn) {
                    vibrate();
                    const id = parseInt(deleteBtn.dataset.id);
                    if (confirm('确定要删除这张背景图吗？')) {
                        await AppDB.dreamlandAssets.delete(id);
                        this.loadUserAssets();
                        this.updateStorageInfo();
                    }
                } else if (nameEl) {
                    vibrate();
                    this.startEditBgName(nameEl);
                } else if (uploadBtn) {
                    vibrate();
                    const bgInput = document.getElementById('dreamland-bg-input');
                    if (bgInput) bgInput.click();
                }
            });
        }

        // 命名弹窗按钮
        const nameConfirmBtn = document.getElementById('dreamland-bg-name-confirm');
        const nameCancelBtn = document.getElementById('dreamland-bg-name-cancel');
        const nameInput = document.getElementById('dreamland-bg-name-input');
        
        if (nameConfirmBtn && !nameConfirmBtn._bound) {
            nameConfirmBtn._bound = true;
            nameConfirmBtn.addEventListener('click', () => {
                vibrate();
                const name = nameInput?.value;
                this.confirmBgUpload(name);
            });
        }
        
        if (nameCancelBtn && !nameCancelBtn._bound) {
            nameCancelBtn._bound = true;
            nameCancelBtn.addEventListener('click', () => {
                vibrate();
                // 跳过使用默认名称
                this.confirmBgUpload(this.pendingBgUpload?.defaultName);
            });
        }
        
        if (nameInput && !nameInput._bound) {
            nameInput._bound = true;
            nameInput.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') {
                    vibrate();
                    this.confirmBgUpload(nameInput.value);
                }
            });
        }
    },

    // 开始编辑背景名字
    startEditBgName(nameEl) {
        const id = parseInt(nameEl.dataset.id);
        const currentName = nameEl.textContent;
        
        // 创建输入框替换
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'bg-name-input';
        input.value = currentName;
        input.maxLength = 10;
        
        nameEl.replaceWith(input);
        input.focus();
        input.select();
        
        const finishEdit = async () => {
            const newName = input.value.trim() || currentName;
            
            // 创建新的名字元素
            const newNameEl = document.createElement('span');
            newNameEl.className = 'bg-name editable';
            newNameEl.dataset.id = id;
            newNameEl.textContent = newName;
            
            input.replaceWith(newNameEl);
            
            if (newName !== currentName) {
                await this.updateBgName(id, newName);
            }
        };
        
        input.addEventListener('blur', finishEdit);
        input.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                input.blur();
            }
        });
    },

    updateMusicSettingsVisibility(show) {
        const settings = document.getElementById('dreamland-music-settings');
        if (settings) {
            settings.style.display = show ? 'block' : 'none';
        }
    },

    async handleSoundUpload(e) {
        const file = e.target.files?.[0];
        if (!file) return;

        if (!file.type.startsWith('audio/')) {
            this.showToast('请选择音频文件');
            return;
        }

        // 限制大小 10MB
        if (file.size > 10 * 1024 * 1024) {
            this.showToast('文件过大，请选择10MB以内的音频');
            return;
        }

        try {
            const reader = new FileReader();
            reader.onload = async (event) => {
                const soundId = `sound_${Date.now()}`;
                let audioUrl = event.target.result;
                
                const asset = {
                    type: 'sound',
                    name: file.name.replace(/\.[^/.]+$/, ''),
                    url: audioUrl,
                    size: file.size,
                    createdAt: new Date().toISOString()
                };
                await AppDB.dreamlandAssets.add(asset);
                this.loadUserAssets();
                this.updateStorageInfo();
                this.showToast('音效已添加');
            };
            reader.readAsDataURL(file);
        } catch (err) {
            console.error('上传音效失败:', err);
            this.showToast('上传失败');
        }

        e.target.value = '';
    },

    // 待上传的背景数据（临时存储）
    pendingBgUpload: null,

    async handleBgUpload(e) {
        const file = e.target.files?.[0];
        if (!file) return;

        if (!file.type.startsWith('image/')) {
            this.showToast('请选择图片文件');
            return;
        }

        // 限制大小 5MB
        if (file.size > 5 * 1024 * 1024) {
            this.showToast('文件过大，请选择5MB以内的图片');
            return;
        }

        try {
            // 压缩图片
            const dataUrl = await compressImageFile(file, 1080, 0.8);
            
            // 计算默认名称
            const existingBgs = await AppDB.dreamlandAssets.where('type').equals('background').count();
            const defaultName = `背景${existingBgs + 1}`;
            
            // 存储待上传数据
            this.pendingBgUpload = {
                dataUrl,
                size: dataUrl.length,
                defaultName
            };
            
            // 显示命名弹窗
            this.showBgNameModal(defaultName);
        } catch (err) {
            console.error('处理背景图失败:', err);
            this.showToast('处理图片失败');
        }

        e.target.value = '';
    },

    showBgNameModal(defaultName) {
        const modal = document.getElementById('dreamland-bg-name-modal');
        const input = document.getElementById('dreamland-bg-name-input');
        if (modal && input) {
            input.value = defaultName;
            modal.classList.add('show');
            setTimeout(() => {
                input.focus();
                input.select();
            }, 100);
        }
    },

    hideBgNameModal() {
        const modal = document.getElementById('dreamland-bg-name-modal');
        if (modal) {
            modal.classList.remove('show');
        }
        this.pendingBgUpload = null;
    },

    async confirmBgUpload(name) {
        if (!this.pendingBgUpload) return;
        
        const finalName = name?.trim() || this.pendingBgUpload.defaultName;
        
        try {
            const bgId = `bg_${Date.now()}`;
            let imageUrl = this.pendingBgUpload.dataUrl;
            
            const asset = {
                type: 'background',
                name: finalName,
                url: imageUrl,
                size: this.pendingBgUpload.size,
                createdAt: new Date().toISOString()
            };
            await AppDB.dreamlandAssets.add(asset);
            this.loadUserAssets();
            this.updateStorageInfo();
            this.showToast('背景图已添加');
        } catch (err) {
            console.error('保存背景图失败:', err);
            this.showToast('保存失败');
        }
        
        this.hideBgNameModal();
    },

    async updateBgName(id, newName) {
        if (!newName?.trim()) return;
        
        try {
            await AppDB.dreamlandAssets.update(id, { name: newName.trim() });
            this.showToast('名称已更新');
        } catch (err) {
            console.error('更新名称失败:', err);
            this.showToast('更新失败');
        }
    },

    // ===== Freesound 在线搜索 =====
    async searchOnlineSounds() {
        const keyword = document.getElementById('dreamland-sound-search')?.value?.trim();
        if (!keyword) {
            this.showToast('请输入搜索关键词');
            return;
        }

        // 获取 API Key
        const apiKeyRecord = await AppDB.dreamlandSettings.get('freesoundApiKey');
        const apiKey = apiKeyRecord?.value;
        if (!apiKey) {
            this.showToast('请先配置Freesound API Key');
            return;
        }

        const resultsContainer = document.getElementById('dreamland-search-results');
        if (!resultsContainer) return;

        // 显示加载状态
        resultsContainer.innerHTML = `
            <div class="dreamland-search-loading">
                <i class="fa-solid fa-spinner"></i>
                <div>搜索中...</div>
            </div>
        `;

        try {
            // Freesound API 搜索
            const params = new URLSearchParams({
                query: keyword,
                token: apiKey,
                fields: 'id,name,duration,avg_rating,num_downloads,previews,tags',
                page_size: '15',
                sort: this.currentSort,
                filter: 'duration:[5 TO 300]'  // 5秒到5分钟
            });

            const response = await fetch(`https://freesound.org/apiv2/search/text/?${params}`);
            
            if (!response.ok) {
                if (response.status === 401) {
                    throw new Error('API Key无效，请检查');
                }
                throw new Error(`搜索失败: ${response.status}`);
            }

            const data = await response.json();
            
            if (!data.results || data.results.length === 0) {
                resultsContainer.innerHTML = `
                    <div class="search-empty-hint">
                        <i class="fa-solid fa-search"></i>
                        <div>未找到相关音效</div>
                        <div style="font-size:12px;margin-top:4px;">试试其他关键词</div>
                    </div>
                `;
                return;
            }

            // 加载收藏列表用于标记
            await this.loadFavoritesCache();
            const favoriteIds = new Set(this.favorites.map(f => f.sourceId));

            // 渲染搜索结果
            resultsContainer.innerHTML = data.results.map(sound => {
                const previewUrl = sound.previews?.['preview-hq-mp3'] || sound.previews?.['preview-lq-mp3'];
                const duration = Math.round(sound.duration);
                const rating = sound.avg_rating?.toFixed(1) || '-';
                const downloads = sound.num_downloads || 0;
                const isFavorited = favoriteIds.has(String(sound.id));
                
                return `
                    <div class="dreamland-search-item" 
                         data-id="${sound.id}" 
                         data-name="${this.escapeHtml(sound.name)}"
                         data-url="${previewUrl}"
                         data-duration="${duration}"
                         data-rating="${rating}"
                         data-downloads="${downloads}"
                         data-tags="${(sound.tags || []).slice(0, 5).join(',')}">
                        <button class="search-item-play" data-url="${previewUrl}">
                            <i class="fa-solid fa-play"></i>
                        </button>
                        <div class="search-item-info">
                            <div class="search-item-name">${this.escapeHtml(sound.name)}</div>
                            <div class="search-item-meta">
                                <span><i class="fa-solid fa-clock"></i> ${this.formatDuration(duration)}</span>
                                <span><i class="fa-solid fa-star"></i> ${rating}</span>
                                <span><i class="fa-solid fa-download"></i> ${this.formatNumber(downloads)}</span>
                            </div>
                        </div>
                        <button class="search-item-fav ${isFavorited ? 'favorited' : ''}" title="${isFavorited ? '取消收藏' : '添加收藏'}">
                            <i class="fa-${isFavorited ? 'solid' : 'regular'} fa-heart"></i>
                        </button>
                    </div>
                `;
            }).join('');

        } catch (error) {
            console.error('搜索失败:', error);
            resultsContainer.innerHTML = `
                <div class="search-empty-hint">
                    <i class="fa-solid fa-exclamation-triangle"></i>
                    <div>${error.message || '搜索失败，请稍后重试'}</div>
                </div>
            `;
        }
    },

    // ===== 收藏功能 =====
    async loadFavoritesCache() {
        try {
            this.favorites = await AppDB.dreamlandAssets.where('type').equals('favorite').toArray();
        } catch (e) {
            console.error('加载收藏失败:', e);
            this.favorites = [];
        }
    },

    async loadFavorites() {
        await this.loadFavoritesCache();
        const container = document.getElementById('dreamland-favorites-list');
        if (!container) return;

        if (this.favorites.length === 0) {
            container.innerHTML = `
                <div class="favorites-empty-hint">
                    <i class="fa-regular fa-heart"></i>
                    <div>暂无收藏</div>
                    <div style="font-size:12px;margin-top:4px;">搜索音效后点击❤️收藏</div>
                </div>
            `;
            return;
        }

        container.innerHTML = this.favorites.map(fav => `
            <div class="dreamland-favorite-item" data-id="${fav.id}">
                <button class="favorite-play-btn" data-url="${fav.previewUrl}">
                    <i class="fa-solid fa-play"></i>
                </button>
                <div class="favorite-info">
                    <div class="favorite-name">${this.escapeHtml(fav.name)}</div>
                    <div class="favorite-meta">
                        ${this.formatDuration(fav.duration)} · 评分 ${fav.rating || '-'}
                    </div>
                </div>
                <button class="favorite-delete-btn" data-id="${fav.id}">
                    <i class="fa-solid fa-trash"></i>
                </button>
            </div>
        `).join('');
    },

    async toggleFavorite(itemElement, favBtn) {
        const sourceId = itemElement.dataset.id;
        const isFavorited = favBtn.classList.contains('favorited');

        if (isFavorited) {
            // 取消收藏
            const existing = this.favorites.find(f => f.sourceId === sourceId);
            if (existing) {
                await AppDB.dreamlandAssets.delete(existing.id);
                favBtn.classList.remove('favorited');
                favBtn.innerHTML = '<i class="fa-regular fa-heart"></i>';
                favBtn.title = '添加收藏';
                this.showToast('已取消收藏');
            }
        } else {
            // 添加收藏
            const favorite = {
                type: 'favorite',
                source: 'freesound',
                sourceId: sourceId,
                name: itemElement.dataset.name,
                previewUrl: itemElement.dataset.url,
                duration: parseInt(itemElement.dataset.duration) || 0,
                rating: itemElement.dataset.rating,
                downloads: parseInt(itemElement.dataset.downloads) || 0,
                tags: itemElement.dataset.tags ? itemElement.dataset.tags.split(',') : [],
                createdAt: new Date().toISOString()
            };
            await AppDB.dreamlandAssets.add(favorite);
            favBtn.classList.add('favorited');
            favBtn.innerHTML = '<i class="fa-solid fa-heart"></i>';
            favBtn.title = '取消收藏';
            this.showToast('已添加到收藏');
        }

        // 刷新缓存
        await this.loadFavoritesCache();
        // 如果收藏页可见，刷新
        const favList = document.getElementById('dreamland-favorites-list');
        if (favList && favList.offsetParent !== null) {
            this.loadFavorites();
        }
    },

    async removeFavorite(id) {
        if (!confirm('确定要删除这个收藏吗？')) return;
        
        await AppDB.dreamlandAssets.delete(id);
        await this.loadFavoritesCache();
        this.loadFavorites();
        this.showToast('已删除收藏');
    },

    // ===== 流式播放 =====
    playStreamingAudio(url, buttonElement) {
        if (!url) {
            this.showToast('无法播放');
            return;
        }

        // 如果当前正在播放同一个音频，停止
        if (this.streamingAudio && this.streamingAudio.src === url) {
            this.stopStreamingAudio();
            return;
        }

        // 停止之前的播放
        this.stopStreamingAudio();

        // 创建新的音频元素
        this.streamingAudio = new Audio(url);
        this.streamingAudioButton = buttonElement;
        
        // 更新按钮状态
        buttonElement.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
        
        // 使用直接赋值绑定事件（这样才能用 = null 移除）
        this.streamingAudio.oncanplay = () => {
            buttonElement.innerHTML = '<i class="fa-solid fa-pause"></i>';
        };

        this.streamingAudio.onended = () => {
            this.stopStreamingAudio();
        };

        this.streamingAudio.onerror = () => {
            this.showToast('播放失败');
            this.stopStreamingAudio();
        };

        this.streamingAudio.play().catch(err => {
            console.error('播放失败:', err);
            this.showToast('播放失败');
            this.stopStreamingAudio();
        });
    },

    stopStreamingAudio() {
        if (this.streamingAudio) {
            // 先移除事件监听，避免设置 src='' 触发 error 事件
            this.streamingAudio.oncanplay = null;
            this.streamingAudio.onended = null;
            this.streamingAudio.onerror = null;
            this.streamingAudio.pause();
            this.streamingAudio.src = '';
            this.streamingAudio = null;
        }
        if (this.streamingAudioButton) {
            this.streamingAudioButton.innerHTML = '<i class="fa-solid fa-play"></i>';
            this.streamingAudioButton = null;
        }
    },

    // ===== 工具方法 =====
    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    },

    formatDuration(seconds) {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    },

    formatNumber(num) {
        if (num >= 10000) {
            return (num / 10000).toFixed(1) + 'w';
        } else if (num >= 1000) {
            return (num / 1000).toFixed(1) + 'k';
        }
        return num.toString();
    },

    // ===== 使用说明页 =====
    openHelpPage() {
        const page = document.getElementById('dreamland-help-page');
        if (page) {
            page.style.display = 'flex';
        }
    },

    closeHelpPage() {
        const page = document.getElementById('dreamland-help-page');
        if (page) {
            page.style.display = 'none';
        }
    },

    // ===== Web Audio API 噪音生成器 =====
    
    // 初始化 AudioContext
    getAudioContext() {
        if (!this.audioContext) {
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
        }
        // 如果是暂停状态，恢复
        if (this.audioContext.state === 'suspended') {
            this.audioContext.resume();
        }
        return this.audioContext;
    },

    // 切换内置音效播放/停止
    toggleBuiltinSound(soundType, itemElement) {
        // 如果正在播放，停止
        if (this.activeNodes[soundType]) {
            this.stopSound(soundType);
            itemElement.classList.remove('playing');
            return;
        }
        
        // 开始播放
        this.playBuiltinSound(soundType);
        itemElement.classList.add('playing');
    },

    // 播放内置音效
    playBuiltinSound(soundType) {
        const ctx = this.getAudioContext();
        
        let sourceNode;
        const gainNode = ctx.createGain();
        gainNode.gain.value = 0.3;  // 音量
        gainNode.connect(ctx.destination);

        switch (soundType) {
            case 'white':
                sourceNode = this.createWhiteNoise(ctx);
                break;
            case 'pink':
                sourceNode = this.createPinkNoise(ctx);
                break;
            case 'brown':
                sourceNode = this.createBrownNoise(ctx);
                break;
            case 'wind':
                sourceNode = this.createWindSound(ctx);
                break;
            default:
                this.showToast('未知音效类型');
                return;
        }

        sourceNode.connect(gainNode);
        sourceNode.start();

        this.activeNodes[soundType] = { source: sourceNode, gain: gainNode };
    },

    // 停止音效
    stopSound(soundType) {
        const nodes = this.activeNodes[soundType];
        if (nodes) {
            try {
                nodes.source.stop();
            } catch (e) {
                // 已停止
            }
            delete this.activeNodes[soundType];
        }
    },

    // 停止所有音效
    stopAllSounds() {
        Object.keys(this.activeNodes).forEach(key => {
            this.stopSound(key);
        });
        // 更新UI
        document.querySelectorAll('.dreamland-sound-item.playing').forEach(item => {
            item.classList.remove('playing');
        });
    },

    // 白噪音生成器
    createWhiteNoise(ctx) {
        const bufferSize = 2 * ctx.sampleRate;  // 2秒缓冲
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        
        for (let i = 0; i < bufferSize; i++) {
            data[i] = Math.random() * 2 - 1;
        }
        
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        return source;
    },

    // 粉红噪音生成器 (1/f noise)
    createPinkNoise(ctx) {
        const bufferSize = 2 * ctx.sampleRate;
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        
        for (let i = 0; i < bufferSize; i++) {
            const white = Math.random() * 2 - 1;
            b0 = 0.99886 * b0 + white * 0.0555179;
            b1 = 0.99332 * b1 + white * 0.0750759;
            b2 = 0.96900 * b2 + white * 0.1538520;
            b3 = 0.86650 * b3 + white * 0.3104856;
            b4 = 0.55000 * b4 + white * 0.5329522;
            b5 = -0.7616 * b5 - white * 0.0168980;
            data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
            b6 = white * 0.115926;
        }
        
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        return source;
    },

    // 棕色噪音生成器 (Brownian noise)
    createBrownNoise(ctx) {
        const bufferSize = 2 * ctx.sampleRate;
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        
        let lastOut = 0;
        for (let i = 0; i < bufferSize; i++) {
            const white = Math.random() * 2 - 1;
            data[i] = (lastOut + (0.02 * white)) / 1.02;
            lastOut = data[i];
            data[i] *= 3.5;  // 增益补偿
        }
        
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        return source;
    },

    // 风声生成器 (调制棕色噪音)
    createWindSound(ctx) {
        const bufferSize = 4 * ctx.sampleRate;  // 4秒缓冲，更自然的循环
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        
        let lastOut = 0;
        for (let i = 0; i < bufferSize; i++) {
            const white = Math.random() * 2 - 1;
            // 棕色噪音基础
            lastOut = (lastOut + (0.02 * white)) / 1.02;
            
            // 添加缓慢的振幅调制，模拟风的起伏
            const modFreq = 0.1;  // 调制频率
            const modDepth = 0.4;  // 调制深度
            const mod = 1 - modDepth + modDepth * Math.sin(2 * Math.PI * modFreq * i / ctx.sampleRate);
            
            data[i] = lastOut * mod * 3;
        }
        
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        return source;
    }
};

// 页面加载完成后初始化
document.addEventListener('DOMContentLoaded', () => {
    DreamlandManager.init();
    ScriptEngine.init();
});
