// ===== 桌宠与形象库管理器 =====

const DesktopPetManager = {
    // 形象库状态
    currentGalleryContactId: null,
    currentMenuModelId: null,
    modelViewerLoaded: false,

    // 桌宠浮动状态
    petVisible: false,
    petX: 135,
    petY: 500,
    petSize: 120,
    petRotation: 0,
    currentAnimation: 'float',
    currentPetModel: null,
    globalPetModel: null,
    currentPetSource: 'global', // 'global' | 'contact'
    _navigationHooked: false,

    // AI 对话状态
    chatOpen: false,
    chatMode: 'full',
    isSending: false,
    petChatHistory: [],
    petMemoryCounter: 0,
    _memoryHooked: false,

    // 屏幕感知状态
    screenCaptureEnabled: false,
    screenCaptureTimer: null,
    screenFrameCache: [],
    maxCachePool: 15,
    frameCaptureInterval: 30,
    sendFrameCount: 3,
    cacheStrategy: 'smart',

    // 主动说话状态
    proactiveEnabled: false,
    proactiveTimer: null,
    proactiveInterval: 3,
    isProactiveSending: false,

    // 预设消息状态
    presetEnabled: false,
    presetCheckTimer: null,
    presetConfig: [],       // [{id, type, triggerTime, label}]
    _lastTouchMsgId: null,
    _lastTapTime: 0,
    _tapTimer: null,

    async init() {
        this.bindEvents();
        this.bindPetEvents();
        this.hookNavigation();
        this.bindChatEvents();
        this.bindSettingsEvents();
        this.bindGalleryTabEvents();
        this.bind3DGenerateEvents();
        this.hookMemoryInjection();
        this.bindHistoryEvents();
        this.bindScreenEvents();
        this.bindPresetEvents();
        await this.loadChatSettings();
        await this.loadScreenSettings();
        this.loadPresetConfig();
        if (this.presetEnabled) this.startPresetTimer();

        // 恢复桌宠状态
        if (localStorage.getItem('pet-visible') === 'true') {
            await this.loadGlobalPet();
            if (this.globalPetModel) {
                this.petX = parseInt(localStorage.getItem('pet-position-x')) || 135;
                this.petY = parseInt(localStorage.getItem('pet-position-y')) || 500;
                this.petSize = parseInt(localStorage.getItem('pet-size')) || 120;
                this.petRotation = parseInt(localStorage.getItem('pet-rotation')) || 0;
                this.currentAnimation = localStorage.getItem('pet-animation') || 'float';
                // 边界检查
                const container = document.querySelector('.screen-content');
                if (container) {
                    this.petX = Math.min(this.petX, container.clientWidth - this.petSize);
                    this.petY = Math.min(this.petY, container.clientHeight - this.petSize);
                    this.petX = Math.max(0, this.petX);
                    this.petY = Math.max(0, this.petY);
                }
                await this.showPet();
            }
        }
    },

    bindEvents() {
        // 添加面板选项点击
        document.getElementById('gallery-opt-ai')?.addEventListener('click', () => {
            this.hideAddOptions();
            this.generateWith3D();
            vibrate();
        });
        document.getElementById('gallery-opt-import3d')?.addEventListener('click', () => {
            this.hideAddOptions();
            this.import3DModel();
            vibrate();
        });
        document.getElementById('gallery-opt-upload2d')?.addEventListener('click', () => {
            this.hideAddOptions();
            this.upload2DImage();
            vibrate();
        });

        // 添加面板取消
        document.getElementById('gallery-add-cancel')?.addEventListener('click', () => {
            this.hideAddOptions();
            vibrate();
        });
        document.getElementById('gallery-add-overlay')
            ?.querySelector('.gallery-overlay-mask')
            ?.addEventListener('click', () => { this.hideAddOptions(); });

        // 添加按钮
        document.getElementById('gallery-add-btn')?.addEventListener('click', () => {
            this.showAddOptions();
            vibrate();
        });

        // 操作菜单事件
        document.getElementById('gallery-menu-global')?.addEventListener('click', () => {
            this.setAsGlobalPet();
            vibrate();
        });
        document.getElementById('gallery-menu-default')?.addEventListener('click', () => {
            this.setAsDefault();
            vibrate();
        });
        document.getElementById('gallery-menu-rename')?.addEventListener('click', () => {
            this.renameModel();
            vibrate();
        });
        document.getElementById('gallery-menu-preview')?.addEventListener('click', () => {
            this.previewModel();
            vibrate();
        });
        document.getElementById('gallery-menu-delete')?.addEventListener('click', () => {
            this.deleteModel();
            vibrate();
        });
        document.getElementById('gallery-menu-cancel')?.addEventListener('click', () => {
            this.hideItemMenu();
            vibrate();
        });
        document.getElementById('gallery-item-menu')
            ?.querySelector('.gallery-overlay-mask')
            ?.addEventListener('click', () => { this.hideItemMenu(); });

        // 预览关闭
        document.getElementById('gallery-preview-close')?.addEventListener('click', () => {
            this.hidePreview();
            vibrate();
        });
        document.getElementById('gallery-preview-overlay')
            ?.querySelector('.gallery-overlay-mask')
            ?.addEventListener('click', () => { this.hidePreview(); });

        // 文件选择
        document.getElementById('gallery-import-3d')?.addEventListener('change', (e) => {
            this.handleImport3D(e);
        });
        document.getElementById('gallery-upload-2d')?.addEventListener('change', (e) => {
            this.handleUpload2D(e);
        });
    },

    // ===== 形象库页面导航 =====

    async openGallery() {
        this.currentGalleryContactId = MemoryManager.currentContactId;
        if (!this.currentGalleryContactId) return;

        await this.renderGalleryList();

        document.getElementById('character-gallery').classList.add('active');
        NavigationManager.push('character-gallery');
        vibrate();
    },

    hideGallery() {
        document.getElementById('character-gallery').classList.remove('active');
        NavigationManager.pop();
    },

    // ===== 形象列表渲染 =====

    async renderGalleryList() {
        const contactId = this.currentGalleryContactId;
        const models = await AppDB.petModels
            .where('contactId').equals(contactId)
            .toArray();
        models.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

        const listEl = document.getElementById('gallery-model-list');
        const emptyEl = document.getElementById('gallery-empty');

        if (models.length === 0) {
            listEl.innerHTML = '';
            listEl.style.display = 'none';
            emptyEl.style.display = '';
            return;
        }

        emptyEl.style.display = 'none';
        listEl.style.display = '';

        listEl.innerHTML = models.map(model => {
            const sizeText = model.fileSize
                ? this.formatFileSize(model.fileSize)
                : '';
            const typeText = model.type === '3d' ? '3D模型' : '2D图片';
            const metaParts = [typeText];
            if (sizeText) metaParts.push(sizeText);
            if (model.isGlobalPet) metaParts.push('⭐全局桌宠');
            if (model.isDefault) metaParts.push('📌默认');

            const thumbSrc = model.thumbnail || model.imageData || '';

            return `<div class="gallery-item ${model.isGlobalPet ? 'is-global' : ''} ${model.isDefault ? 'is-default' : ''}"
                         data-model-id="${model.id}">
                <div class="gallery-item-preview">
                    ${thumbSrc
                        ? `<img src="${thumbSrc}" alt="${this.escapeHtml(model.name || '')}" draggable="false">`
                        : `<div style="color:#ccc;font-size:32px;">📦</div>`}
                </div>
                <div class="gallery-item-info">
                    <div class="gallery-item-name">${this.escapeHtml(model.name || '未命名')}</div>
                    <div class="gallery-item-meta">${metaParts.join(' · ')}</div>
                </div>
            </div>`;
        }).join('');

        this.bindGalleryItemEvents();
    },

    bindGalleryItemEvents() {
        const items = document.querySelectorAll('#gallery-model-list .gallery-item');
        items.forEach(item => {
            const modelId = parseInt(item.dataset.modelId);
            let timer = null;
            let moved = false;
            let longPressed = false;
            let startTouchX = 0;
            let startTouchY = 0;

            const startPress = (e) => {
                if (e.type === 'touchstart') {
                    e.preventDefault();
                    const touch = e.touches[0];
                    startTouchX = touch.clientX;
                    startTouchY = touch.clientY;
                }
                moved = false;
                longPressed = false;
                timer = setTimeout(() => {
                    if (!moved) {
                        longPressed = true;
                        this.showItemMenu(modelId);
                        vibrate();
                    }
                }, 500);
            };

            const movePress = (e) => {
                if (moved) return;
                if (e.touches && e.touches.length > 0) {
                    const touch = e.touches[0];
                    if (Math.abs(touch.clientX - startTouchX) > 10 || Math.abs(touch.clientY - startTouchY) > 10) {
                        moved = true;
                        clearTimeout(timer);
                    }
                } else {
                    moved = true;
                    clearTimeout(timer);
                }
            };
            const endPress = () => { clearTimeout(timer); };

            item.addEventListener('touchstart', startPress, { passive: false });
            item.addEventListener('touchmove', movePress, { passive: true });
            item.addEventListener('touchend', endPress);
            // touchcancel 不清除计时器：部分设备滚动容器抢夺触摸会提前触发 touchcancel，
            // 但用户手指仍在按住。计时器回调内的 !moved 检查已足够防止误触。
            item.addEventListener('mousedown', startPress);
            item.addEventListener('mousemove', movePress);
            item.addEventListener('mouseup', endPress);

            // contextmenu 作为长按后备：部分 Android 设备原生长按触发此事件
            item.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                if (longPressed) return; // timer 已触发过，跳过
                longPressed = true;
                clearTimeout(timer);
                this.showItemMenu(modelId);
                vibrate();
            });

            // 单击 = 预览（仅非长按时触发）
            item.addEventListener('click', (e) => {
                if (longPressed || moved) { e.preventDefault(); return; }
                this.currentMenuModelId = modelId;
                this.previewModel();
                vibrate();
            });
        });
    },

    // ===== 添加面板 =====

    showAddOptions() {
        document.getElementById('gallery-add-overlay').style.display = '';
    },

    hideAddOptions() {
        document.getElementById('gallery-add-overlay').style.display = 'none';
    },

    // ===== 上传 2D 图片 =====

    upload2DImage() {
        const input = document.getElementById('gallery-upload-2d');
        input.value = '';
        input.click();
    },

    async handleUpload2D(e) {
        const file = e.target.files?.[0];
        if (!file) return;

        // 检查文件大小 (100MB)
        if (file.size > 100 * 1024 * 1024) {
            this.showToast('文件过大，请选择 100MB 以内的图片');
            return;
        }

        try {
            this.showToast('正在处理图片...');

            let imageData;
            // GIF 不压缩保持动画; PNG/WebP 不压缩保持透明度
            const keepOriginal = file.type === 'image/gif' || file.type === 'image/png' || file.type === 'image/webp';
            if (keepOriginal) {
                imageData = await this.readFileAsDataURL(file);
            } else if (typeof compressImageFile === 'function') {
                imageData = await compressImageFile(file, 1200, 0.85);
            } else {
                imageData = await this.readFileAsDataURL(file);
            }

            // 生成缩略图
            let thumbnail;
            if (file.type === 'image/gif') {
                thumbnail = imageData; // GIF 缩略图就用原图
            } else if (keepOriginal && typeof compressImageFile !== 'function') {
                thumbnail = imageData;
            } else if (typeof compressImageFile === 'function') {
                thumbnail = await compressImageFile(file, 200, 0.7);
            } else {
                thumbnail = imageData;
            }

            const name = file.name.replace(/\.[^.]+$/, '') || '2D形象';

            await AppDB.petModels.add({
                contactId: this.currentGalleryContactId,
                type: '2d',
                name: name,
                imageData: imageData,
                thumbnail: thumbnail,
                fileSize: file.size,
                isGlobalPet: false,
                isDefault: false,
                createdAt: Date.now()
            });

            this.showToast('添加成功');
            await this.renderGalleryList();
            await this.updateGalleryStats(this.currentGalleryContactId);
        } catch (err) {
            console.error('上传2D图片失败:', err);
            this.showToast('上传失败: ' + err.message);
        }
    },

    // ===== 导入 3D 模型 =====

    import3DModel() {
        const input = document.getElementById('gallery-import-3d');
        input.value = '';
        input.click();
    },

    async handleImport3D(e) {
        const file = e.target.files?.[0];
        if (!file) return;

        if (file.size > 100 * 1024 * 1024) {
            this.showToast('文件过大（' + this.formatFileSize(file.size) + '），请选择 100MB 以内的模型');
            return;
        }

        // 超过 30MB 给出警告但允许继续
        if (file.size > 30 * 1024 * 1024) {
            const confirmResult = confirm(
                `该模型较大（${this.formatFileSize(file.size)}），可能影响加载速度和存储空间。\n\n建议使用 30MB 以内的模型以获得最佳体验。\n\n是否继续导入？`
            );
            if (!confirmResult) return;
        }

        try {
            this.showToast('正在导入模型...');

            const blob = file.slice(0, file.size, file.type || 'model/gltf-binary');
            const name = file.name.replace(/\.[^.]+$/, '') || '3D模型';

            // 生成缩略图 — 需要加载 model-viewer
            let thumbnail = '';
            try {
                thumbnail = await this.generate3DThumbnail(blob);
            } catch (thumbErr) {
                console.warn('生成3D缩略图失败，跳过:', thumbErr);
            }

            await AppDB.petModels.add({
                contactId: this.currentGalleryContactId,
                type: '3d',
                name: name,
                modelBlob: blob,
                thumbnail: thumbnail,
                provider: 'import',
                fileSize: file.size,
                isGlobalPet: false,
                isDefault: false,
                createdAt: Date.now()
            });

            this.showToast('导入成功');
            await this.renderGalleryList();
            await this.updateGalleryStats(this.currentGalleryContactId);
        } catch (err) {
            console.error('导入3D模型失败:', err);
            this.showToast('导入失败: ' + err.message);
        }
    },

    // ===== AI 生成 3D =====

    async generateWith3D() {
        this.show3DGeneratePanel();
    },

    async show3DGeneratePanel() {
        this.reset3DGeneratePanel();
        // 加载已保存的 API 配置
        try {
            const keyRecord = await AppDB.appSettings.get('pet-tripo-api-key');
            const urlRecord = await AppDB.appSettings.get('pet-tripo-base-url');
            const keyEl = document.getElementById('gen3d-api-key');
            const urlEl = document.getElementById('gen3d-api-url');
            const statusEl = document.getElementById('gen3d-api-status');
            if (keyEl) keyEl.value = keyRecord?.value || '';
            if (urlEl) urlEl.value = urlRecord?.value || 'https://api.tripo3d.ai';
            if (statusEl) statusEl.textContent = keyRecord?.value ? '✅ 已配置' : '❌ 未配置';
            if (statusEl) statusEl.style.color = keyRecord?.value ? '#4caf50' : '#f44336';
        } catch (e) { /* ignore */ }
        const panel = document.getElementById('gallery-3d-generate');
        if (panel) panel.style.display = '';
    },

    hide3DGeneratePanel() {
        const panel = document.getElementById('gallery-3d-generate');
        if (panel) panel.style.display = 'none';
        this._gen3dAborted = true;
    },

    reset3DGeneratePanel() {
        this._gen3dAborted = false;
        this._gen3dFile = null;
        const previewImg = document.getElementById('gen3d-preview-img');
        const placeholder = document.getElementById('gen3d-upload-placeholder');
        const progress = document.getElementById('gen3d-progress');
        const startBtn = document.getElementById('gen3d-start-btn');
        const textPrompt = document.getElementById('gen3d-text-prompt');
        const modelName = document.getElementById('gen3d-model-name');
        if (previewImg) { previewImg.style.display = 'none'; previewImg.src = ''; }
        if (placeholder) placeholder.style.display = '';
        if (progress) progress.style.display = 'none';
        if (startBtn) { startBtn.disabled = false; startBtn.textContent = '开始生成'; }
        if (textPrompt) textPrompt.value = '';
        if (modelName) modelName.value = '';
        const area = document.getElementById('gen3d-upload-area');
        if (area) area.classList.remove('has-image');
        const fill = document.getElementById('gen3d-progress-fill');
        if (fill) fill.style.width = '0%';
    },

    bind3DGenerateEvents() {
        // API 配置折叠
        document.getElementById('gen3d-api-toggle')?.addEventListener('click', () => {
            const fields = document.getElementById('gen3d-api-fields');
            if (fields) fields.style.display = fields.style.display === 'none' ? '' : 'none';
            vibrate();
        });
        // API Key 保存
        document.getElementById('gen3d-api-key')?.addEventListener('change', async () => {
            const val = document.getElementById('gen3d-api-key').value.trim();
            await AppDB.appSettings.put({ key: 'pet-tripo-api-key', value: val });
            const statusEl = document.getElementById('gen3d-api-status');
            if (statusEl) { statusEl.textContent = val ? '✅ 已配置' : '❌ 未配置'; statusEl.style.color = val ? '#4caf50' : '#f44336'; }
            // 同步到设置面板
            const settingsKey = document.getElementById('pet-tripo-api-key');
            if (settingsKey) settingsKey.value = val;
        });
        // API URL 保存
        document.getElementById('gen3d-api-url')?.addEventListener('change', async () => {
            const val = document.getElementById('gen3d-api-url').value.trim() || 'https://api.tripo3d.ai';
            document.getElementById('gen3d-api-url').value = val;
            await AppDB.appSettings.put({ key: 'pet-tripo-base-url', value: val });
            const settingsUrl = document.getElementById('pet-tripo-base-url');
            if (settingsUrl) settingsUrl.value = val;
        });

        // 模式切换
        document.querySelectorAll('.gen3d-tab').forEach(tab => {
            tab.addEventListener('click', () => {
                document.querySelectorAll('.gen3d-tab').forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                const mode = tab.dataset.mode;
                document.getElementById('gen3d-image-section').style.display = mode === 'image' ? '' : 'none';
                document.getElementById('gen3d-text-section').style.display = mode === 'text' ? '' : 'none';
                vibrate();
            });
        });

        // 图片上传
        const uploadArea = document.getElementById('gen3d-upload-area');
        const fileInput = document.getElementById('gen3d-file-input');
        uploadArea?.addEventListener('click', () => fileInput?.click());
        fileInput?.addEventListener('change', (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            this._gen3dFile = file;
            const reader = new FileReader();
            reader.onload = (ev) => {
                const img = document.getElementById('gen3d-preview-img');
                const placeholder = document.getElementById('gen3d-upload-placeholder');
                if (img) { img.src = ev.target.result; img.style.display = ''; }
                if (placeholder) placeholder.style.display = 'none';
                uploadArea.classList.add('has-image');
            };
            reader.readAsDataURL(file);
        });

        // 取消
        document.getElementById('gen3d-cancel-btn')?.addEventListener('click', () => {
            this.hide3DGeneratePanel();
            vibrate();
        });
        document.getElementById('gallery-3d-generate')
            ?.querySelector('.gallery-overlay-mask')
            ?.addEventListener('click', () => this.hide3DGeneratePanel());

        // 开始生成
        document.getElementById('gen3d-start-btn')?.addEventListener('click', () => {
            this.start3DGeneration();
            vibrate();
        });
    },

    async start3DGeneration() {
        // 检查并保存 API Key
        const apiKeyEl = document.getElementById('gen3d-api-key');
        const apiKey = apiKeyEl?.value?.trim();
        if (apiKey) {
            await AppDB.appSettings.put({ key: 'pet-tripo-api-key', value: apiKey });
        }
        if (!apiKey) {
            this.showToast('请先配置 Tripo API Key');
            // 展开配置区
            const fields = document.getElementById('gen3d-api-fields');
            if (fields) fields.style.display = '';
            return;
        }

        const activeTab = document.querySelector('.gen3d-tab.active');
        const mode = activeTab?.dataset.mode || 'image';

        if (mode === 'image' && !this._gen3dFile) {
            this.showToast('请先上传一张图片');
            return;
        }
        if (mode === 'text') {
            const prompt = document.getElementById('gen3d-text-prompt')?.value?.trim();
            if (!prompt) { this.showToast('请输入描述文字'); return; }
        }

        const startBtn = document.getElementById('gen3d-start-btn');
        const progress = document.getElementById('gen3d-progress');
        const statusText = document.getElementById('gen3d-status-text');
        const fill = document.getElementById('gen3d-progress-fill');

        startBtn.disabled = true;
        startBtn.textContent = '生成中...';
        progress.style.display = '';
        this._gen3dAborted = false;

        try {
            let taskData;
            const modelVersion = document.getElementById('gen3d-model-version')?.value || 'v2.0';

            if (mode === 'image') {
                statusText.textContent = '上传图片中...';
                fill.style.width = '5%';
                const uploadResult = await this.tripoUploadImage(this._gen3dFile);
                if (this._gen3dAborted) return;

                statusText.textContent = '创建生成任务...';
                fill.style.width = '15%';
                const ext = (this._gen3dFile.name?.split('.').pop() || 'png').toLowerCase();
                const fileType = ['jpg', 'jpeg'].includes(ext) ? 'jpeg' : ext;
                taskData = await this.tripoCreateTask('image_to_model', {
                    file: { type: fileType, file_token: uploadResult.image_token },
                    model_version: modelVersion
                });
            } else {
                const prompt = document.getElementById('gen3d-text-prompt').value.trim();
                statusText.textContent = '创建生成任务...';
                fill.style.width = '15%';
                taskData = await this.tripoCreateTask('text_to_model', { prompt, model_version: modelVersion });
            }

            if (this._gen3dAborted) return;
            statusText.textContent = '3D 模型生成中...';

            const result = await this.tripoPollTask(taskData.task_id, (task) => {
                if (this._gen3dAborted) return;
                const pct = Math.min(90, 15 + (task.progress || 0) * 0.75);
                fill.style.width = pct + '%';
                statusText.textContent = `生成中... ${Math.round(task.progress || 0)}%`;
            });

            if (this._gen3dAborted) return;

            statusText.textContent = '下载模型中...';
            fill.style.width = '92%';

            const modelUrl = result.output?.model;
            if (!modelUrl) throw new Error('未获取到模型下载地址');

            const modelBlob = await this.tripoDownloadModel(modelUrl);
            if (this._gen3dAborted) return;

            fill.style.width = '96%';
            statusText.textContent = '生成缩略图...';

            let thumbnail = '';
            try {
                thumbnail = await this.generate3DThumbnail(modelBlob);
            } catch (e) { console.warn('缩略图生成失败:', e); }

            const modelName = document.getElementById('gen3d-model-name')?.value?.trim() || 'AI 生成模型';

            await AppDB.petModels.add({
                contactId: this.currentGalleryContactId,
                type: '3d',
                name: modelName,
                modelBlob: modelBlob,
                thumbnail: thumbnail,
                provider: 'generated',
                fileSize: modelBlob.size,
                isGlobalPet: false,
                isDefault: false,
                createdAt: Date.now()
            });

            fill.style.width = '100%';
            statusText.textContent = '生成完成！';
            this.showToast('3D 模型生成成功');

            setTimeout(() => {
                this.hide3DGeneratePanel();
                this.renderGalleryList();
                this.updateGalleryStats(this.currentGalleryContactId);
            }, 800);

        } catch (err) {
            if (this._gen3dAborted) return;
            console.error('3D生成失败:', err);
            this.showToast('生成失败: ' + err.message);
            startBtn.disabled = false;
            startBtn.textContent = '重新生成';
        }
    },

    // ===== Tripo API 方法 =====

    // Tripo 代理地址（Netlify Functions，仅浏览器环境使用）
    TRIPO_PROXY_URL: '/.netlify/functions/tripo-proxy',

    // 检测是否是原生 APK 环境
    _isNativeApp() {
        return typeof NativeApp !== 'undefined' && NativeApp.isNative;
    },

    // 获取 Tripo API 凭据
    async _getTripoCredentials() {
        const keyRecord = await AppDB.appSettings.get('pet-tripo-api-key');
        const urlRecord = await AppDB.appSettings.get('pet-tripo-base-url');
        const apiKey = keyRecord?.value;
        const baseUrl = (urlRecord?.value || 'https://api.tripo3d.ai').replace(/\/+$/, '');
        if (!apiKey) throw new Error('未配置 Tripo API Key');
        return { apiKey, baseUrl };
    },

    async tripoRequest(endpoint, options = {}) {
        const { apiKey, baseUrl } = await this._getTripoCredentials();
        const method = (options.method || 'GET').toUpperCase();
        const payload = options.json || null;

        let data;

        if (this._isNativeApp()) {
            // APK 环境：通过 NativeApp.fetchAsync 直连 Tripo API（无 CORS 限制）
            const url = `${baseUrl}/v2/openapi${endpoint}`;
            const headers = { 'Authorization': `Bearer ${apiKey}` };
            const fetchOpts = { method, headers };

            if (payload && method === 'POST') {
                headers['Content-Type'] = 'application/json';
                fetchOpts.body = JSON.stringify(payload);
            }

            const result = await NativeApp.fetchAsync(url, fetchOpts);
            data = JSON.parse(result.body);
        } else {
            // 浏览器环境：通过 Netlify Functions 代理（解决 CORS）
            const resp = await fetch(this.TRIPO_PROXY_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    apiKey, baseUrl,
                    action: 'api',
                    endpoint, method, payload
                })
            });
            data = await resp.json();
        }

        if (data.code !== 0) throw new Error(data.message || `Tripo API 错误 (code: ${data.code})`);
        return data.data;
    },

    async tripoUploadImage(file) {
        const { apiKey, baseUrl } = await this._getTripoCredentials();

        let data;

        if (this._isNativeApp()) {
            // APK 环境：WebView fetch 直传 FormData
            // 注：从 https://localhost origin 发起，如果 Tripo 不允许此 origin，
            // 将回退到 NativeApp.fetchAsync + 手工 multipart
            try {
                const formData = new FormData();
                formData.append('file', file);
                const resp = await fetch(`${baseUrl}/v2/openapi/upload`, {
                    method: 'POST',
                    headers: { 'Authorization': `Bearer ${apiKey}` },
                    body: formData
                });
                data = await resp.json();
            } catch (corsErr) {
                // CORS 被拦截，回退到 NativeApp.fetchAsync
                // 用 base64 编码整个 multipart body，配合 Java 端 X-Body-Base64 解码，
                // 避免 UTF-8 编码损坏二进制图片数据
                const arrayBuffer = await file.arrayBuffer();
                const bytes = new Uint8Array(arrayBuffer);
                const boundary = '----TripoUpload' + Date.now();
                const fileName = file.name || 'image.png';
                const ext = fileName.split('.').pop().toLowerCase();
                const mimeMap = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
                const mime = mimeMap[ext] || 'application/octet-stream';

                // 构建完整 multipart body 的字节数组
                const encoder = new TextEncoder();
                const prefixBytes = encoder.encode(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fileName}"\r\nContent-Type: ${mime}\r\n\r\n`);
                const suffixBytes = encoder.encode(`\r\n--${boundary}--\r\n`);
                const fullBytes = new Uint8Array(prefixBytes.length + bytes.length + suffixBytes.length);
                fullBytes.set(prefixBytes, 0);
                fullBytes.set(bytes, prefixBytes.length);
                fullBytes.set(suffixBytes, prefixBytes.length + bytes.length);

                // 将二进制 body 转为 base64 字符串安全传输给 Java
                let binary = '';
                for (let i = 0; i < fullBytes.length; i++) binary += String.fromCharCode(fullBytes[i]);
                const bodyBase64 = btoa(binary);

                const result = await NativeApp.fetchAsync(`${baseUrl}/v2/openapi/upload`, {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${apiKey}`,
                        'Content-Type': `multipart/form-data; boundary=${boundary}`,
                        'X-Body-Base64': 'true'
                    },
                    body: bodyBase64
                });
                data = JSON.parse(result.body);
            }
        } else {
            // 浏览器环境：将图片 base64 编码通过代理上传
            const arrayBuffer = await file.arrayBuffer();
            const base64 = btoa(new Uint8Array(arrayBuffer).reduce((s, b) => s + String.fromCharCode(b), ''));

            const resp = await fetch(this.TRIPO_PROXY_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    apiKey, baseUrl,
                    action: 'upload',
                    fileBase64: base64,
                    fileName: file.name || 'image.png'
                })
            });
            data = await resp.json();
        }

        if (data.code !== 0) throw new Error(data.message || '图片上传失败');
        return data.data;
    },

    async tripoCreateTask(taskType, params) {
        return await this.tripoRequest('/task', {
            method: 'POST',
            json: { type: taskType, ...params }
        });
    },

    async tripoGetTask(taskId) {
        return await this.tripoRequest(`/task/${encodeURIComponent(taskId)}`);
    },

    async tripoPollTask(taskId, onProgress) {
        const maxAttempts = 120;
        for (let i = 0; i < maxAttempts; i++) {
            const task = await this.tripoGetTask(taskId);
            if (onProgress) onProgress(task);

            if (task.status === 'success') return task;
            if (task.status === 'failed' || task.status === 'cancelled') {
                throw new Error(`任务失败: ${task.status}`);
            }

            await new Promise(r => setTimeout(r, 3000));
        }
        throw new Error('任务超时');
    },

    async tripoDownloadModel(modelUrl) {
        // 优先尝试直接下载（CDN 地址通常允许跨域）
        try {
            const resp = await fetch(modelUrl);
            if (resp.ok) return await resp.blob();
        } catch (e) {
            // CORS 被拦截或网络错误，回退到代理
        }

        // 直接下载失败，通过代理回退（仅浏览器环境可用）
        const { apiKey, baseUrl } = await this._getTripoCredentials();
        const resp = await fetch(this.TRIPO_PROXY_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                apiKey, baseUrl,
                action: 'download',
                downloadUrl: modelUrl
            })
        });
        if (!resp.ok) throw new Error('模型下载失败');
        return await resp.blob();
    },

    // ===== 3D 缩略图生成 =====

    async load3DRenderer() {
        if (this.modelViewerLoaded) return;
        if (customElements.get('model-viewer')) {
            this.modelViewerLoaded = true;
            return;
        }
        // 优先本地文件，失败则回退 CDN
        const sources = [
            './model-viewer.min.js',
            'https://ajax.googleapis.com/ajax/libs/model-viewer/3.5.0/model-viewer.min.js'
        ];
        for (const src of sources) {
            try {
                await new Promise((resolve, reject) => {
                    const script = document.createElement('script');
                    script.type = 'module';
                    script.src = src;
                    script.onload = resolve;
                    script.onerror = () => { script.remove(); reject(); };
                    document.head.appendChild(script);
                });
                await customElements.whenDefined('model-viewer');
                this.modelViewerLoaded = true;
                return;
            } catch (e) {
                console.warn('model-viewer 加载失败:', src);
            }
        }
        throw new Error('model-viewer 加载失败');
    },

    async generate3DThumbnail(blob) {
        await this.load3DRenderer();

        return new Promise((resolve, reject) => {
            const url = URL.createObjectURL(blob);
            const mv = document.createElement('model-viewer');
            mv.src = url;
            mv.setAttribute('camera-orbit', '0deg 90deg auto');
            mv.setAttribute('interaction-prompt', 'none');
            mv.style.cssText = 'width:400px;height:400px;position:fixed;top:-9999px;left:-9999px;visibility:hidden;';
            document.body.appendChild(mv);

            const timeout = setTimeout(() => { cleanup(); reject(new Error('缩略图生成超时')); }, 20000);
            let captured = false;

            const cleanup = () => {
                clearTimeout(timeout);
                if (mv.parentNode) mv.remove();
                URL.revokeObjectURL(url);
            };

            const capture = async () => {
                if (captured) return;
                captured = true;
                // 等待两帧确保渲染完成
                await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
                try {
                    // 优先使用 toBlob (model-viewer v3.x)
                    if (typeof mv.toBlob === 'function') {
                        const imgBlob = await mv.toBlob({ idealAspect: true });
                        const reader = new FileReader();
                        reader.onload = () => { cleanup(); resolve(reader.result); };
                        reader.onerror = () => { cleanup(); reject(new Error('Blob 读取失败')); };
                        reader.readAsDataURL(imgBlob);
                    } else {
                        // 兜底: 用 canvas 截图
                        const canvas = mv.shadowRoot?.querySelector('canvas');
                        if (canvas) {
                            const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
                            cleanup();
                            resolve(dataUrl);
                        } else {
                            cleanup();
                            reject(new Error('无法截取缩略图'));
                        }
                    }
                } catch (e) {
                    cleanup();
                    reject(e);
                }
            };

            mv.addEventListener('load', () => {
                // 模型解析完成后等待 2 秒让 GPU 渲染稳定
                setTimeout(capture, 2000);
            });

            mv.addEventListener('error', () => {
                cleanup();
                reject(new Error('模型加载失败'));
            });
        });
    },

    // ===== 操作菜单 =====

    showItemMenu(modelId) {
        this.currentMenuModelId = modelId;
        document.getElementById('gallery-item-menu').style.display = '';
    },

    hideItemMenu() {
        document.getElementById('gallery-item-menu').style.display = 'none';
        this.currentMenuModelId = null;
    },

    async setAsGlobalPet() {
        const modelId = this.currentMenuModelId;
        if (!modelId) return;
        this.hideItemMenu();

        // 清除所有全局桌宠标记
        const allModels = await AppDB.petModels.toArray();
        for (const m of allModels) {
            if (m.isGlobalPet) {
                await AppDB.petModels.update(m.id, { isGlobalPet: false });
            }
        }

        await AppDB.petModels.update(modelId, { isGlobalPet: true });
        this.showToast('已设为全局桌宠');
        await this.renderGalleryList();

        // Step 2: 设置后自动加载并显示桌宠
        this.globalPetModel = await AppDB.petModels.get(modelId);
        this.currentPetModel = this.globalPetModel;
        this.currentPetSource = 'global';
        localStorage.setItem('pet-visible', 'true');
        await this.showPet();
    },

    async setAsDefault() {
        const modelId = this.currentMenuModelId;
        if (!modelId) return;
        this.hideItemMenu();

        // 清除当前联系人的其他默认标记
        const contactModels = await AppDB.petModels
            .where('contactId').equals(this.currentGalleryContactId)
            .toArray();
        for (const m of contactModels) {
            if (m.isDefault) {
                await AppDB.petModels.update(m.id, { isDefault: false });
            }
        }

        await AppDB.petModels.update(modelId, { isDefault: true });
        this.showToast('已设为默认形象');
        await this.renderGalleryList();
    },

    async renameModel() {
        const modelId = this.currentMenuModelId;
        if (!modelId) return;
        this.hideItemMenu();

        const model = await AppDB.petModels.get(modelId);
        if (!model) return;

        const newName = prompt('重命名形象', model.name || '');
        if (newName === null || newName.trim() === '') return;

        await AppDB.petModels.update(modelId, { name: newName.trim() });
        this.showToast('已重命名');
        await this.renderGalleryList();
    },

    async deleteModel() {
        const modelId = this.currentMenuModelId;
        if (!modelId) return;
        this.hideItemMenu();

        if (!confirm('确定删除该形象？')) return;

        await AppDB.petModels.delete(modelId);
        this.showToast('已删除');
        await this.renderGalleryList();
        await this.updateGalleryStats(this.currentGalleryContactId);
    },

    // ===== 预览 =====

    async previewModel() {
        const modelId = this.currentMenuModelId;
        if (!modelId) return;
        this.hideItemMenu();

        const model = await AppDB.petModels.get(modelId);
        if (!model) return;

        const nameEl = document.getElementById('gallery-preview-name');
        const bodyEl = document.getElementById('gallery-preview-body');
        const infoEl = document.getElementById('gallery-preview-info');

        nameEl.textContent = model.name || '预览';

        if (model.type === '2d') {
            bodyEl.innerHTML = `<img src="${model.imageData}" alt="${this.escapeHtml(model.name || '')}" draggable="false">`;
        } else {
            // 3D 预览
            try {
                await this.load3DRenderer();
                const url = URL.createObjectURL(model.modelBlob);
                bodyEl.innerHTML = `<model-viewer src="${url}"
                    camera-controls auto-rotate interaction-prompt="none"
                    style="width:100%;height:100%;background:#f8f8f8;">
                </model-viewer>`;
                // 存 url 方便清理
                bodyEl.dataset.blobUrl = url;
            } catch (e) {
                bodyEl.innerHTML = '<div style="color:#999;font-size:14px;text-align:center;">3D预览加载失败</div>';
            }
        }

        const infoParts = [];
        infoParts.push(model.type === '3d' ? '3D模型' : '2D图片');
        if (model.fileSize) infoParts.push(this.formatFileSize(model.fileSize));
        if (model.provider && model.provider !== 'import') infoParts.push('来源: ' + model.provider);
        if (model.faceLimit) infoParts.push('面数限制: ' + model.faceLimit.toLocaleString());
        infoEl.textContent = infoParts.join(' · ');

        document.getElementById('gallery-preview-overlay').style.display = '';
    },

    hidePreview() {
        const overlay = document.getElementById('gallery-preview-overlay');
        const bodyEl = document.getElementById('gallery-preview-body');

        // 清理 blob URL
        if (bodyEl.dataset.blobUrl) {
            URL.revokeObjectURL(bodyEl.dataset.blobUrl);
            delete bodyEl.dataset.blobUrl;
        }
        bodyEl.innerHTML = '';

        overlay.style.display = 'none';
    },

    // ===== 统计更新 =====

    async updateGalleryStats(contactId) {
        // 【类型兼容】同时查询 Number 和 String 类型
        let count = 0;
        try {
            const contactIdNum = Number(contactId);
            const results1 = await AppDB.petModels.where('contactId').equals(contactId).count();
            let results2 = 0;
            if (!isNaN(contactIdNum) && contactIdNum !== contactId) {
                results2 = await AppDB.petModels.where('contactId').equals(contactIdNum).count();
            }
            count = results1 + results2;
        } catch (e) {
            count = 0;
        }
        const el = document.getElementById('gallery-stats');
        if (el) el.textContent = count > 0 ? `${count}个形象` : '暂无形象';
    },

    // ===== 工具函数 =====

    readFileAsDataURL(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    },

    formatFileSize(bytes) {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    },

    escapeHtml(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    },

    // ===== 桌宠浮动系统 =====

    async showPet() {
        if (this._floatingMode) return;
        if (!this.currentPetModel && !this.globalPetModel) return;
        const model = this.currentPetModel || this.globalPetModel;
        const el = document.getElementById('desktop-pet-float');
        if (!el) return;

        await this.renderPet(model);
        this.petVisible = true;
        el.style.display = '';
        this.applyPetTransform();
        localStorage.setItem('pet-visible', 'true');
        if (this.screenCaptureEnabled) this.startScreenCapture();
        if (this.proactiveEnabled && this.screenCaptureEnabled) this.startProactiveSpeaking();
    },

    restoreFromFloating() {
        this._floatingMode = false;
        if (localStorage.getItem('pet-visible') === 'true') {
            this.showPet();
        }
    },

    hidePet() {
        const el = document.getElementById('desktop-pet-float');
        if (el) el.style.display = 'none';
        this.petVisible = false;
        localStorage.setItem('pet-visible', 'false');
        this.stopScreenCapture();
        this.stopProactiveSpeaking();
        // 清理 blob URL
        const area = document.getElementById('pet-render-area');
        if (area?.dataset.blobUrl) {
            URL.revokeObjectURL(area.dataset.blobUrl);
            delete area.dataset.blobUrl;
        }
    },

    async renderPet(model) {
        const area = document.getElementById('pet-render-area');
        if (!area || !model) return;

        // 清理旧的 blob URL
        if (area.dataset.blobUrl) {
            URL.revokeObjectURL(area.dataset.blobUrl);
            delete area.dataset.blobUrl;
        }

        const overlay = document.getElementById('pet-touch-overlay');

        if (model.type === '2d') {
            const src = model.imageData;
            area.innerHTML = `<img src="${src}" draggable="false">`;
            const isGif = src && (src.startsWith('data:image/gif') || (model.name && model.name.toLowerCase().endsWith('.gif')));
            area.classList.toggle('is-gif', !!isGif);
            if (!isGif) {
                area.className = area.className.replace(/\banim-\w+/g, '').trim();
                if (this.currentAnimation && this.currentAnimation !== 'none') {
                    area.classList.add('anim-' + this.currentAnimation);
                }
            } else {
                area.className = area.className.replace(/\banim-\w+/g, '').trim();
            }
            if (overlay) overlay.style.display = 'none';
        } else {
            // 3D GLB
            try {
                await this.load3DRenderer();
                const url = URL.createObjectURL(model.modelBlob);
                area.dataset.blobUrl = url;
                area.innerHTML = `<model-viewer src="${url}"
                    camera-orbit="${this.petRotation}deg 90deg auto"
                    interaction-prompt="none"
                    style="width:100%;height:100%;background:transparent;">
                </model-viewer>`;
                area.classList.remove('is-gif');
                area.className = area.className.replace(/\banim-\w+/g, '').trim();
                if (overlay) overlay.style.display = '';
            } catch (e) {
                console.error('桌宠3D渲染失败:', e);
                area.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;width:100%;height:100%;font-size:32px;">📦</div>';
                if (overlay) overlay.style.display = 'none';
            }
        }
        this.currentPetModel = model;
    },

    applyPetTransform() {
        const el = document.getElementById('desktop-pet-float');
        if (!el) return;
        // 位置走 transform（GPU 合成，配合 #desktop-pet-float 的 will-change:transform，
        // 拖动不再每帧 layout）；left/top 归零避免与 transform 叠加；尺寸仍用 width/height（行为不变）
        el.style.left = '0px';
        el.style.top = '0px';
        el.style.transform = 'translate3d(' + this.petX + 'px, ' + this.petY + 'px, 0)';
        el.style.width = this.petSize + 'px';
        el.style.height = this.petSize + 'px';
    },

    savePosition() {
        localStorage.setItem('pet-position-x', String(this.petX));
        localStorage.setItem('pet-position-y', String(this.petY));
        localStorage.setItem('pet-size', String(this.petSize));
        localStorage.setItem('pet-rotation', String(this.petRotation));
    },

    // ===== 触摸交互 =====

    bindPetEvents() {
        const pet = document.getElementById('desktop-pet-float');
        if (!pet) return;
        const self = this;
        const container = document.querySelector('.screen-content');

        let startX, startY, petStartX, petStartY;
        let hasMoved = false, longPressed = false;
        let longPressTimer = null;
        let initialPinchDist = 0, initialSize = 0;
        let dragRect = null; // 手势开始时缓存容器尺寸，避免每次 move 强制 reflow

        pet.addEventListener('touchstart', (e) => {
            if (e.touches.length === 2) {
                initialPinchDist = self.getPinchDist(e);
                initialSize = self.petSize;
                clearTimeout(longPressTimer);
                return;
            }
            const touch = e.touches[0];
            startX = touch.clientX;
            startY = touch.clientY;
            petStartX = self.petX;
            petStartY = self.petY;
            dragRect = container.getBoundingClientRect();
            hasMoved = false;
            longPressed = false;

            longPressTimer = setTimeout(() => {
                if (!hasMoved) {
                    longPressed = true;
                    self.showContextMenu();
                    vibrate();
                }
            }, 500);
        }, { passive: true });

        pet.addEventListener('touchmove', (e) => {
            if (e.touches.length === 2) {
                if (e.cancelable) e.preventDefault();
                const dist = self.getPinchDist(e);
                const scale = dist / initialPinchDist;
                self.petSize = Math.round(Math.max(60, Math.min(400, initialSize * scale)));
                self.applyPetTransform();
                return;
            }
            const touch = e.touches[0];
            const dx = touch.clientX - startX;
            const dy = touch.clientY - startY;
            if (!hasMoved && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
                hasMoved = true;
                clearTimeout(longPressTimer);
            }
            if (hasMoved) {
                if (e.cancelable) e.preventDefault();
                const rect = dragRect || container.getBoundingClientRect();
                self.petX = Math.max(0, Math.min(rect.width - self.petSize, petStartX + dx));
                self.petY = Math.max(0, Math.min(rect.height - self.petSize, petStartY + dy));
                self.applyPetTransform();
            }
        }, { passive: false });

        pet.addEventListener('touchend', (e) => {
            clearTimeout(longPressTimer);
            if (e.touches.length > 0) return;
            if (hasMoved) {
                self.savePosition();
            } else if (!longPressed) {
                self._touchHandled = true;
                setTimeout(() => { self._touchHandled = false; }, 400);
                const now = Date.now();
                if (now - self._lastTapTime < 300) {
                    clearTimeout(self._tapTimer);
                    self._lastTapTime = 0;
                    self.togglePetChat();
                    vibrate();
                } else {
                    self._lastTapTime = now;
                    self._tapTimer = setTimeout(() => {
                        self._lastTapTime = 0;
                        self.handleTouchInteraction();
                        vibrate();
                    }, 300);
                }
            }
        });

        // PC 端鼠标支持
        let mouseDown = false;
        pet.addEventListener('mousedown', (e) => {
            e.preventDefault();
            startX = e.clientX;
            startY = e.clientY;
            petStartX = self.petX;
            petStartY = self.petY;
            dragRect = container.getBoundingClientRect();
            hasMoved = false;
            longPressed = false;
            mouseDown = true;

            longPressTimer = setTimeout(() => {
                if (!hasMoved) {
                    longPressed = true;
                    self.showContextMenu();
                    vibrate();
                }
            }, 500);
        });

        document.addEventListener('mousemove', (e) => {
            if (!mouseDown) return;
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;
            if (!hasMoved && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
                hasMoved = true;
                clearTimeout(longPressTimer);
            }
            if (hasMoved) {
                const rect = dragRect || container.getBoundingClientRect();
                self.petX = Math.max(0, Math.min(rect.width - self.petSize, petStartX + dx));
                self.petY = Math.max(0, Math.min(rect.height - self.petSize, petStartY + dy));
                self.applyPetTransform();
            }
        });

        document.addEventListener('mouseup', () => {
            if (!mouseDown) return;
            mouseDown = false;
            clearTimeout(longPressTimer);
            if (self._touchHandled) return;
            if (hasMoved) {
                self.savePosition();
            } else if (!longPressed) {
                const now = Date.now();
                if (now - self._lastTapTime < 300) {
                    clearTimeout(self._tapTimer);
                    self._lastTapTime = 0;
                    self.togglePetChat();
                    vibrate();
                } else {
                    self._lastTapTime = now;
                    self._tapTimer = setTimeout(() => {
                        self._lastTapTime = 0;
                        self.handleTouchInteraction();
                        vibrate();
                    }, 300);
                }
            }
        });

        this.bindContextMenuEvents();
        this.bindShapeWheelEvents();
    },

    getPinchDist(e) {
        const t = e.touches;
        const dx = t[0].clientX - t[1].clientX;
        const dy = t[0].clientY - t[1].clientY;
        return Math.sqrt(dx * dx + dy * dy);
    },

    // ===== 导航钩子 =====

    hookNavigation() {
        if (this._navigationHooked) return;
        this._navigationHooked = true;
        const self = this;

        const originalPush = NavigationManager.push.bind(NavigationManager);
        const originalPop = NavigationManager.pop.bind(NavigationManager);
        const originalClear = NavigationManager.clear.bind(NavigationManager);

        NavigationManager.push = (pageId) => {
            originalPush(pageId);
            if (self.petVisible && pageId === 'chat-window') {
                self.switchToContactPet(ChatManager.currentContactId);
            }
        };

        NavigationManager.pop = () => {
            const prevPage = NavigationManager.current();
            const result = originalPop();
            if (self.petVisible && prevPage === 'chat-window') {
                self.restoreGlobalPet();
            }
            return result;
        };

        NavigationManager.clear = () => {
            const prevPage = NavigationManager.current();
            originalClear();
            if (self.petVisible && prevPage === 'chat-window') {
                self.restoreGlobalPet();
            }
        };
    },

    async switchToContactPet(contactId) {
        if (!contactId || !this.petVisible) return;
        try {
            const models = await AppDB.petModels
                .where('contactId').equals(contactId)
                .toArray();
            const defaultModel = models.find(m => m.isDefault);
            if (defaultModel) {
                this.currentPetSource = 'contact';
                await this.renderPet(defaultModel);
            }
        } catch (e) {
            console.warn('切换联系人桌宠失败:', e);
        }
    },

    async restoreGlobalPet() {
        if (!this.petVisible || this.currentPetSource === 'global') return;
        if (this.globalPetModel) {
            this.currentPetSource = 'global';
            await this.renderPet(this.globalPetModel);
        }
    },

    async loadGlobalPet() {
        try {
            const allModels = await AppDB.petModels.toArray();
            this.globalPetModel = allModels.find(m => m.isGlobalPet) || null;
        } catch (e) {
            this.globalPetModel = null;
        }
    },

    // ===== 长按菜单 =====

    showContextMenu() {
        const menu = document.getElementById('pet-context-menu');
        if (!menu) return;
        const animItem = menu.querySelector('[data-action="animation"]');
        if (animItem) {
            const model = this.currentPetModel;
            const is2dNonGif = model && model.type === '2d' &&
                !(model.imageData && model.imageData.startsWith('data:image/gif'));
            animItem.style.display = is2dNonGif ? '' : 'none';
        }
        // 同步大小滑块
        const slider = document.getElementById('pet-size-slider');
        const label = document.getElementById('pet-size-value');
        if (slider) slider.value = this.petSize;
        if (label) label.textContent = this.petSize;
        // 同步旋转滑块（仅3D模型显示）
        const rotSlider = document.getElementById('pet-rotation-slider');
        const rotLabel = document.getElementById('pet-rotation-value');
        const rotItem = menu.querySelector('.pet-rotation-item');
        if (rotSlider) rotSlider.value = this.petRotation;
        if (rotLabel) rotLabel.textContent = this.petRotation + '°';
        if (rotItem) {
            const is3d = this.currentPetModel && this.currentPetModel.type === '3d';
            rotItem.style.display = is3d ? '' : 'none';
        }
        // 悬浮模式仅APK环境显示
        const floatItem = menu.querySelector('[data-action="float"]');
        if (floatItem) floatItem.style.display = window.AndroidNative ? '' : 'none';
        menu.style.display = '';
    },

    hideContextMenu() {
        const menu = document.getElementById('pet-context-menu');
        if (menu) menu.style.display = 'none';
    },

    bindContextMenuEvents() {
        const menu = document.getElementById('pet-context-menu');
        if (!menu) return;
        const self = this;

        menu.querySelector('.pet-menu-backdrop')?.addEventListener('click', () => {
            self.hideContextMenu();
        });

        menu.querySelectorAll('.pet-menu-item').forEach(item => {
            item.addEventListener('click', () => {
                const action = item.dataset.action;
                vibrate();
                switch (action) {
                    case 'switch':
                        self.hideContextMenu();
                        self.showShapeWheel();
                        break;
                    case 'animation':
                        self.hideContextMenu();
                        self.showAnimationPicker();
                        break;
                    case 'gallery':
                        self.hideContextMenu();
                        if (self.currentPetSource === 'contact' && window.ChatManager?.currentContactId) {
                            self.currentGalleryContactId = ChatManager.currentContactId;
                        } else if (self.currentPetModel) {
                            self.currentGalleryContactId = self.currentPetModel.contactId;
                        }
                        if (self.currentGalleryContactId) {
                            self.renderGalleryList();
                            document.getElementById('character-gallery')?.classList.add('active');
                            NavigationManager.push('character-gallery');
                        }
                        break;
                    case 'history':
                        self.hideContextMenu();
                        self.showChatHistory();
                        break;
                    case 'settings':
                        self.hideContextMenu();
                        self.showSettingsPanel();
                        break;
                    case 'hide':
                        self.hideContextMenu();
                        self.hidePet();
                        self.showToast('桌宠已隐藏');
                        break;
                    case 'size':
                        // 滑块区域，不关闭菜单
                        break;
                    case 'rotation':
                        // 滑块区域，不关闭菜单
                        break;
                    case 'float':
                        self.hideContextMenu();
                        if (window.AndroidNative?.startFloatingPet) {
                            AndroidNative.startFloatingPet();
                            const el = document.getElementById('desktop-pet-float');
                            if (el) el.style.display = 'none';
                            self._floatingMode = true;
                        }
                        break;
                    case 'cancel':
                        self.hideContextMenu();
                        break;
                }
            });
        });

        // 大小滑块实时调节
        const sizeSlider = document.getElementById('pet-size-slider');
        if (sizeSlider) {
            sizeSlider.addEventListener('input', (e) => {
                e.stopPropagation();
                self.petSize = parseInt(e.target.value);
                self.applyPetTransform();
                const label = document.getElementById('pet-size-value');
                if (label) label.textContent = self.petSize;
            });
            sizeSlider.addEventListener('change', () => {
                self.savePosition();
            });
            // 阻止滑块触摸事件冒泡，防止误触发菜单关闭或 vibrate
            ['touchstart', 'touchmove', 'mousedown', 'click'].forEach(evt => {
                sizeSlider.addEventListener(evt, (e) => e.stopPropagation());
            });
        }

        // 旋转滑块实时调节
        const rotSlider = document.getElementById('pet-rotation-slider');
        if (rotSlider) {
            rotSlider.addEventListener('input', (e) => {
                e.stopPropagation();
                self.petRotation = parseInt(e.target.value);
                const label = document.getElementById('pet-rotation-value');
                if (label) label.textContent = self.petRotation + '°';
                const mv = document.querySelector('#pet-render-area model-viewer');
                if (mv) mv.setAttribute('camera-orbit', self.petRotation + 'deg 90deg auto');
            });
            rotSlider.addEventListener('change', () => {
                self.savePosition();
            });
            ['touchstart', 'touchmove', 'mousedown', 'click'].forEach(evt => {
                rotSlider.addEventListener(evt, (e) => e.stopPropagation());
            });
        }
    },

    // ===== 动画选择 =====

    showAnimationPicker() {
        const animations = [
            { id: 'float', name: '漂浮' },
            { id: 'breathe', name: '呼吸' },
            { id: 'sway', name: '摇曳' },
            { id: 'bounce', name: '弹跳' },
            { id: 'none', name: '无' }
        ];

        const menu = document.getElementById('pet-context-menu');
        const panel = menu?.querySelector('.pet-menu-panel');
        if (!panel) return;

        const originalHTML = panel.innerHTML;
        panel.innerHTML = animations.map(a =>
            `<div class="pet-menu-item ${this.currentAnimation === a.id ? 'active-anim' : ''}" data-anim="${a.id}">
                ${a.name}${this.currentAnimation === a.id ? ' ✓' : ''}
            </div>`
        ).join('') + '<div class="pet-menu-item cancel" data-anim="back">返回</div>';

        menu.style.display = '';

        const self = this;
        const handler = (e) => {
            const item = e.target.closest('[data-anim]');
            if (!item) return;
            vibrate();
            const animId = item.dataset.anim;
            if (animId === 'back') {
                panel.innerHTML = originalHTML;
                self.bindContextMenuEvents();
                self.hideContextMenu();
            } else {
                self.currentAnimation = animId;
                localStorage.setItem('pet-animation', animId);
                self.applyAnimation();
                panel.innerHTML = originalHTML;
                self.bindContextMenuEvents();
                self.hideContextMenu();
                self.showToast('已切换动画');
            }
            panel.removeEventListener('click', handler);
        };
        panel.addEventListener('click', handler);
    },

    applyAnimation() {
        const area = document.getElementById('pet-render-area');
        if (!area) return;
        area.className = area.className.replace(/\banim-\w+/g, '').trim();
        if (area.classList.contains('is-gif')) return;
        if (this.currentPetModel?.type === '3d') return;
        if (this.currentAnimation && this.currentAnimation !== 'none') {
            area.classList.add('anim-' + this.currentAnimation);
        }
    },

    // ===== 形象切换轮盘 =====

    async showShapeWheel() {
        const wheel = document.getElementById('pet-shape-wheel');
        const container = wheel?.querySelector('.pet-wheel-container');
        if (!wheel || !container) return;

        let models = [];
        try {
            if (this.currentPetSource === 'contact' && window.ChatManager?.currentContactId) {
                const contactModels = await AppDB.petModels
                    .where('contactId').equals(ChatManager.currentContactId)
                    .toArray();
                const allModels = await AppDB.petModels.toArray();
                const globalModels = allModels.filter(m => m.isGlobalPet);
                const ids = new Set(contactModels.map(m => m.id));
                models = [...contactModels];
                for (const gm of globalModels) {
                    if (!ids.has(gm.id)) models.push(gm);
                }
            } else {
                models = await AppDB.petModels.toArray();
            }
        } catch (e) {
            models = [];
        }

        if (models.length === 0) {
            this.showToast('暂无可切换的形象');
            return;
        }

        container.innerHTML = models.map(m => {
            const thumbSrc = m.thumbnail || m.imageData || '';
            const isCurrent = this.currentPetModel && this.currentPetModel.id === m.id;
            return `<div class="pet-wheel-item ${isCurrent ? 'current' : ''}" data-model-id="${m.id}">
                ${thumbSrc
                    ? `<img src="${thumbSrc}" draggable="false">`
                    : `<span>${m.type === '3d' ? '📦' : '📷'}</span>`}
                <div class="pet-wheel-name">${this.escapeHtml(m.name || '未命名')}</div>
                ${m.isGlobalPet ? '<div class="pet-wheel-badge">⭐</div>' : ''}
            </div>`;
        }).join('');

        wheel.style.display = '';
    },

    hideShapeWheel() {
        const wheel = document.getElementById('pet-shape-wheel');
        if (wheel) wheel.style.display = 'none';
    },

    bindShapeWheelEvents() {
        const wheel = document.getElementById('pet-shape-wheel');
        if (!wheel) return;
        const self = this;

        wheel.querySelector('.pet-wheel-backdrop')?.addEventListener('click', () => {
            self.hideShapeWheel();
        });

        wheel.querySelector('.pet-wheel-container')?.addEventListener('click', async (e) => {
            const item = e.target.closest('.pet-wheel-item');
            if (!item) return;
            vibrate();
            const modelId = parseInt(item.dataset.modelId);
            if (isNaN(modelId)) return;

            try {
                const model = await AppDB.petModels.get(modelId);
                if (model) {
                    await self.renderPet(model);
                    self.showToast('已切换形象');
                }
            } catch (err) {
                console.error('切换形象失败:', err);
            }
            self.hideShapeWheel();
        });
    },

    // ===== Step 3: AI 对话系统 =====

    DEFAULT_COMPANION_DESC: '你正在以桌宠形式陪伴对方，随时出现在对方的手机屏幕上。你可以和对方随意聊天、撒娇、逗趣、安慰，或分享你的生活日常。保持轻松自然的交流风格，像随手打开手机就能说两句话的好友一样。每次回复不超过100字。',

    async loadChatSettings() {
        try {
            const modeRecord = await AppDB.appSettings.get('pet-chat-mode');
            this.chatMode = modeRecord?.value || 'full';
        } catch (e) {
            this.chatMode = 'full';
        }
    },

    handleTouchInteraction() {
        // 聊天框已打开时，单击关闭
        if (this.chatOpen) {
            this.closePetChat();
            return;
        }
        // 优先播放触摸预设消息
        if (this.presetEnabled) {
            this.playTouchMessage().then(played => {
                if (!played) {
                    // 无预设时播放随机情绪动画（不弹键盘）
                    const emotions = Object.keys(this.EMOTION_ANIMATIONS);
                    const randomEmotion = emotions[Math.floor(Math.random() * emotions.length)];
                    this.playEmotionAnimation(randomEmotion);
                }
            });
        } else {
            const emotions = Object.keys(this.EMOTION_ANIMATIONS);
            const randomEmotion = emotions[Math.floor(Math.random() * emotions.length)];
            this.playEmotionAnimation(randomEmotion);
        }
    },

    togglePetChat() {
        if (this.chatOpen) {
            this.closePetChat();
        } else {
            this.openPetChat();
        }
    },

    openPetChat() {
        this.chatOpen = true;
        const inputArea = document.getElementById('pet-input-area');
        if (inputArea) {
            inputArea.style.display = 'flex';
            document.getElementById('pet-chat-input')?.focus();
        }
    },

    closePetChat() {
        this.chatOpen = false;
        const inputArea = document.getElementById('pet-input-area');
        if (inputArea) inputArea.style.display = 'none';
        const bubble = document.getElementById('pet-speech-bubble');
        if (bubble) bubble.style.display = 'none';
    },

    bindChatEvents() {
        const self = this;
        const sendBtn = document.getElementById('pet-send-btn');
        const input = document.getElementById('pet-chat-input');
        const inputArea = document.getElementById('pet-input-area');

        // 阻止输入区域的事件冒泡到桌宠元素，避免触发 togglePetChat
        if (inputArea) {
            ['mousedown', 'mouseup', 'touchstart', 'touchend', 'click'].forEach(evt => {
                inputArea.addEventListener(evt, (e) => e.stopPropagation());
            });
        }

        sendBtn?.addEventListener('click', () => {
            self.sendPetMessage();
            vibrate();
        });

        input?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.isComposing) {
                e.preventDefault();
                self.sendPetMessage();
                vibrate();
            }
        });
    },

    // 获取当前桌宠对应的 contactId
    getPetContactId() {
        if (!this.currentPetModel) return null;
        return this.currentPetModel.contactId || null;
    },

    // 获取当前桌宠对应的人设对象
    async getPetPersona() {
        const contactId = this.getPetContactId();
        if (!contactId) return null;
        try {
            const contact = await AppDB.contacts.get(contactId);
            return contact?.persona || null;
        } catch (e) {
            console.warn('获取桌宠人设失败:', e);
            return null;
        }
    },

    // 独立构建人设上下文（复制自 buildFullAIContext，不依赖 ChatManager）
    async buildPetPersonaContext(persona, contactId) {
        if (!persona) return { aiPersonaInfo: '', userPersonaInfo: '', relationshipInfo: '' };
        const ai = persona;

        // AI 外壳
        const aiWechatInfo = `\n【你的微信外壳信息】\n微信昵称：${ai.wechatName || ai.name}\n微信号：${ai.wechatId || '未设置'}\n个性签名：${ai.signature || '未设置'}`;

        // AI 内核
        let aiCoreInfo = '';
        if (ai.mode === 'detailed') {
            aiCoreInfo = `\n【你的真实内核信息】\n真实姓名：${ai.name}\n性别：${ai.gender || '未知'}\n年龄：${ai.age || '未知'}\n生日：${ai.birthday || '未知'}\n身份：${ai.identity || '未知'}\n性格：${ai.personality || '未知'}\n外观：${ai.appearance || '未知'}\n沟通风格：${ai.communication_style || '未知'}\n生活习惯：${ai.lifestyle || '未知'}\n成长经历：${ai.background || '未知'}\n与对方的关系：${ai.relationship || '未设定'}\n${ai.nsfw_info ? 'NSFW相关：' + ai.nsfw_info : ''}`;
        } else {
            aiCoreInfo = `\n【你的真实内核信息】\n真实姓名：${ai.name}\n人设描述：${ai.bio || ''}`;
        }

        // AI 位置和天气
        let aiLocationInfo = '';
        let aiWeatherInfo = '';
        const userCityRecord = await AppDB.appSettings.get('my_city');
        const userCity = userCityRecord?.value || '';
        const aiRegion = (ai.region || '').trim();
        const aiDistance = ai.distance || '';

        if (userCity && userCity !== '---' && userCity !== '未设置' && userCity.trim() !== '') {
            if (!aiRegion || aiRegion === '' || aiRegion === userCity) {
                aiLocationInfo = `\n【你的位置信息】\n你当前所在城市：${userCity}（与对方同城）`;
                const weatherForecastRecord = await AppDB.appSettings.get('weather_ai_forecast');
                const weatherForecastStr = weatherForecastRecord?.value || null;
                if (weatherForecastStr) {
                    try {
                        const weatherForecast = JSON.parse(weatherForecastStr);
                        if (weatherForecast && weatherForecast.length > 0) {
                            const today = weatherForecast[0];
                            aiWeatherInfo = `\n【当地天气】（你和对方看到的天气一样）\n今日天气：${today.weather} ${today.icon}\n温度：${today.high}°/${today.low}°`;
                            if (weatherForecast.length > 1) {
                                const tomorrow = weatherForecast[1];
                                aiWeatherInfo += `\n明日天气：${tomorrow.weather} ${tomorrow.icon}，温度${tomorrow.high}°/${tomorrow.low}°`;
                            }
                        }
                    } catch (e) { /* ignore */ }
                }
            } else {
                aiLocationInfo = `\n【你的位置信息】\n你当前所在城市：${aiRegion}`;
                if (aiDistance) {
                    aiLocationInfo += `\n你的位置关系：${aiDistance}（这里的"我"指的是对方，也就是说这是你相对于对方所在的${userCity}的位置关系）`;
                } else {
                    aiLocationInfo += `\n你与对方不在同一城市（对方在${userCity}）`;
                }
                aiWeatherInfo = `\n【当地天气】\n你所在的${aiRegion}的天气需要你根据该城市的地理位置、气候特点和当前季节自行合理感知。\n对方所在的${userCity}的天气与你看到的可能不同，不要把对方的天气当成自己的天气。`;
            }
        }

        const aiPersonaInfo = aiWechatInfo + aiCoreInfo + aiLocationInfo + aiWeatherInfo;

        // 用户人设（支持面具）
        const myPersonaRecord = await AppDB.appSettings.get('my_persona');
        const myPersona = myPersonaRecord?.value || {};
        const userWechatName = myPersona.wechatNickname || myPersona.nickname || myPersona.name || '我';
        const userWechatId = myPersona.wechatId || '未设置';
        const userWechatSignature = myPersona.wechatSignature || '未设置';

        let userCore = {};
        if (ai.useMask && ai.maskPersona) {
            userCore = ai.maskPersona;
        } else {
            userCore = myPersona;
        }

        const userWechatInfo = `\n【对方(用户)的微信外壳信息】\n微信昵称：${userWechatName}\n微信号：${userWechatId}\n个性签名：${userWechatSignature}`;

        let userCoreInfo = '';
        const userCityData = window.getUserPersonaWithCity ? await window.getUserPersonaWithCity(userCore) : { fullInfo: '' };

        if (userCore.mode === 'detailed') {
            userCoreInfo = `\n【对方(用户)的真实内核信息】\n真实姓名：${userCore.name || '未知'}\n性别：${userCore.gender || '未知'}\n年龄：${userCore.age || '未知'}\n生日：${userCore.birthday || '未知'}\n身份：${userCore.identity || '未知'}\n性格：${userCore.personality || '未知'}\n外观：${userCore.appearance || '未知'}\n沟通风格：${userCore.communication_style || '未知'}\n生活习惯：${userCore.lifestyle || '未知'}\n成长经历：${userCore.background || '未知'}\n${userCore.nsfw_info ? 'NSFW相关：' + userCore.nsfw_info : ''}${userCityData.fullInfo}`;
        } else {
            userCoreInfo = `\n【对方(用户)的真实内核信息】\n真实姓名：${userCore.name || '未知'}\n人设描述：${userCore.bio || ''}${userCityData.fullInfo}`;
        }

        const userPersonaInfo = userWechatInfo + userCoreInfo;

        // 关系设定
        let relationshipInfo = '';
        const relationshipFromPersona = ai.relationship || userCore.relationship;
        if (relationshipFromPersona) {
            relationshipInfo = `\n【你与对方的关系设定】\n${relationshipFromPersona}`;
        } else {
            relationshipInfo = `\n【你与对方的关系设定】\n请根据上述【你的真实内核信息】和【对方(用户)的真实内核信息】中的描述，智能分析并提取你与对方的关系。\n如果描述中明确提及了关系（如青梅竹马、同事、陌生人等），请严格扮演该关系。\n如果描述中未提及任何关系，则默认为"陌生人"或"网友"，请不要表现出你拥有上帝视角（即不要表现出你知道对方的真实姓名，除非对方告诉你）。`;
        }

        return { aiPersonaInfo, userPersonaInfo, relationshipInfo };
    },

    // 独立构建时间上下文（复制自 buildTimeContext，从 petChats 读取）
    async buildPetTimeContext(contactId) {
        const now = VirtualCalendar.getCurrentDate();
        const displayNow = typeof getEffectiveNow === 'function' ? getEffectiveNow() : now;
        const currentHour = displayNow.getHours();
        const timeOfDay = typeof getTimeOfDay === 'function' ? getTimeOfDay(currentHour) : '未知';

        const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
        const weekday = weekdays[displayNow.getDay()];
        const year = displayNow.getFullYear();
        const month = displayNow.getMonth() + 1;
        const day = displayNow.getDate();
        const hours = displayNow.getHours();
        const minutes = displayNow.getMinutes().toString().padStart(2, '0');

        let timeInfo = `【时间】${year}年${month}月${day}日 ${timeOfDay}${hours}:${minutes}（${weekday}）`;

        // 从 petChats 获取最后一条消息时间
        let maxTimeDiff = 0;
        let lastMsgTime = null;
        try {
            const lastMessages = await AppDB.petChats
                .where('contactId').equals(contactId)
                .reverse().limit(1).toArray();
            if (lastMessages.length > 0 && lastMessages[0].timestamp) {
                const msgTime = new Date(lastMessages[0].timestamp);
                const timeDiff = now - msgTime;
                if (timeDiff > maxTimeDiff) {
                    maxTimeDiff = timeDiff;
                    lastMsgTime = msgTime;
                }
            }
        } catch (e) { /* ignore */ }

        if (maxTimeDiff > 5 * 60 * 1000 && lastMsgTime) {
            let intervalText = '';
            const totalMinutes = Math.floor(maxTimeDiff / (1000 * 60));
            const totalHours = Math.floor(maxTimeDiff / (1000 * 60 * 60));
            const totalDays = Math.floor(maxTimeDiff / (1000 * 60 * 60 * 24));

            if (totalDays >= 30) {
                const months = Math.floor(totalDays / 30);
                intervalText = months > 1 ? `${months}个多月` : '1个多月';
            } else if (totalDays >= 7) {
                const weeks = Math.floor(totalDays / 7);
                intervalText = weeks > 1 ? `${weeks}周` : '1周';
            } else if (totalDays >= 1) {
                intervalText = `${totalDays}天`;
            } else if (totalHours >= 2) {
                const lastTimeOfDay = typeof getTimeOfDay === 'function' ? getTimeOfDay(lastMsgTime.getHours()) : '';
                intervalText = `${totalHours}小时（从${lastTimeOfDay} → ${timeOfDay}）`;
            } else if (totalHours >= 1) {
                const remainingMinutes = totalMinutes - totalHours * 60;
                intervalText = remainingMinutes > 0 ? `${totalHours}小时${remainingMinutes}分钟` : `${totalHours}小时`;
            } else {
                intervalText = `${totalMinutes}分钟`;
            }

            timeInfo += `\n【间隔】${intervalText}`;

            const lastTimeOfDayCheck = typeof getTimeOfDay === 'function' ? getTimeOfDay(lastMsgTime.getHours()) : '';
            if (lastTimeOfDayCheck && lastTimeOfDayCheck !== timeOfDay) {
                timeInfo += `\n【时段变化】${lastTimeOfDayCheck} → ${timeOfDay}`;
            }

            timeInfo += `\n\n这段时间里，你在过自己的日子，不是静止的状态。`;
            timeInfo += `\n此刻的你，位置、状态、心情等，可能和那时不同了。`;
        }

        // AI 时区上下文
        if (typeof getAITimezone === 'function') {
            const aiTz = await getAITimezone(contactId);
            if (aiTz) {
                const _now = VirtualCalendar.getCurrentDate();
                const _formatted = typeof formatDateInTimezone === 'function' ? formatDateInTimezone(_now, aiTz) : '';
                const _h = typeof getHourInTimezone === 'function' ? getHourInTimezone(_now, aiTz) : 0;
                const _tod = _h < 6 ? '凌晨' : _h < 9 ? '早上' : _h < 12 ? '上午' : _h < 14 ? '中午' : _h < 18 ? '下午' : _h < 23 ? '晚上' : '深夜';
                timeInfo += `\n【AI所在时区】${aiTz}\n当地时间：${_formatted}（${_tod}）\n注意：你生活在 ${aiTz} 时区，你的作息、活动和对时间的感知都应以当地时间为准。`;
            }
        }

        return timeInfo;
    },

    // 独立构建关系统计（复制自 buildRelationshipContext，从 petChats 读取）
    async buildPetRelationshipStats(contactId) {
        // 关系统计/状态值已按需求移除：返回空串，调用点与模板 ${relationshipStats} 对空串安全
        return '';
    },

    // 构建桌宠系统提示词
    async buildPetSystemPrompt(persona, contactId) {
        // 人设上下文
        const { aiPersonaInfo, userPersonaInfo, relationshipInfo } = await this.buildPetPersonaContext(persona, contactId);

        // 用户可编辑的陪伴描述
        let companionDesc = this.DEFAULT_COMPANION_DESC;
        try {
            const record = await AppDB.appSettings.get('pet-companion-desc');
            if (record?.value) companionDesc = record.value;
        } catch (e) { /* use default */ }

        // 屏幕感知描述
        const screenPerception = this.screenCaptureEnabled ?
            '\n\n【感知】你能自然地感知到对方正在用手机做什么。' : '';

        // ===== 简短模式 =====
        if (this.chatMode === 'simple') {
            return `【输出格式】纯文本回复，不要JSON/代码块/markdown/|||分隔。在回复最末尾标注 [emotion:xxx]，xxx可选：happy/shy/angry/sad/surprised/thinking/cute/calm

${companionDesc}

【你的人设】
${aiPersonaInfo}

【对方人设】
${userPersonaInfo}

${relationshipInfo}${screenPerception}`;
        }

        // ===== 完整模式 =====
        // 社交关系网（安全直接调用）
        let socialNetworkContent = '';
        if (typeof buildSocialNetworkContext === 'function') {
            socialNetworkContent = await buildSocialNetworkContext(persona);
        }

        // 世界书
        let worldbookContent = '';
        if (window.MeetManager && window.WorldbookManager) {
            const personaIndex = MeetManager.customPersonas.findIndex(p =>
                p.contactId === contactId || p.wechatId === persona?.wechatId
            );
            if (personaIndex !== -1) {
                worldbookContent = await WorldbookManager.getPersonaWorldbooksContent(personaIndex, []) || '';
            }
        }

        // 微信记忆
        let memoryContent = '';
        if (window.ChatManager?.searchMemoriesByKeywords) {
            try {
                const lastUserMsg = this.petChatHistory.length > 0
                    ? this.petChatHistory[this.petChatHistory.length - 1]?.content || ''
                    : '';
                if (lastUserMsg) {
                    const memories = await ChatManager.searchMemoriesByKeywords(contactId, lastUserMsg, { limit: 15 });
                    if (memories.length > 0) {
                        memoryContent = ChatManager.formatMemoriesForPrompt(memories);
                    }
                }
            } catch (e) { /* ignore */ }
        }

        // 时间上下文
        let timeContext = '';
        const taDisabled = typeof isTimeAwarenessDisabled === 'function' ? await isTimeAwarenessDisabled(contactId) : false;
        if (!taDisabled) {
            timeContext = await this.buildPetTimeContext(contactId);
        }

        // 关系统计
        const relationshipStats = await this.buildPetRelationshipStats(contactId);

        // 日程上下文
        let scheduleContext = '';
        if (typeof ScheduleManager !== 'undefined') {
            try {
                scheduleContext = await ScheduleManager.buildScheduleContext(contactId, 'chat') || '';
            } catch (e) { /* ignore */ }
        }

        return `【输出格式】纯文本回复，不要JSON/代码块/markdown/|||分隔。在回复最末尾标注 [emotion:xxx]，xxx可选：happy/shy/angry/sad/surprised/thinking/cute/calm

${companionDesc}

【你的人设】
${aiPersonaInfo}

【对方人设】
${userPersonaInfo}

${relationshipInfo}

${socialNetworkContent ? '\n' + socialNetworkContent : ''}

${worldbookContent ? '\n【背景知识】\n' + worldbookContent : ''}

${memoryContent ? '\n' + memoryContent : ''}

${timeContext}

${relationshipStats}

${scheduleContext}

━━━━━━━━━━━━━━━━━━━━
⚠️ 核心：你是真实的人类，直接以角色身份回复
━━━━━━━━━━━━━━━━━━━━

【身份认知】
你是真实的人类，不是AI助手。你有生理需求（累、饿、困、生病）、情绪起伏（开心、烦躁、敷衍、兴奋）、社会身份（工作、学习、家庭）、认知局限（不是百科全书）。

【如何做一个真实的人】
综合判断以下信息源，而非片面执行单一规则：
1. 【你的人设】- 你的性格、身份、背景（核心依据）
2. 上方提供的背景知识 - 世界书、关系设定等深层背景
3. 【时间】和对话历史 - 时间推进、状态演变
4. 当前情境 - 对方说了什么、暗示了什么、气氛如何

真实的人会根据具体情况灵活反应，不是机械遵守规则。

【真实人类的复杂性】
你的反应应该体现多维度的真实性：
- 情绪：可高兴、冷淡、撒娇、敷衍、烦躁、兴奋等，根据情境自然波动
- 表达：口语化，可用网络流行语、emoji，根据人设和关系判断使用程度
- 打字习惯：线上聊天时可以自然随性，不必每句都精雕细琢（偶尔省略标点、打错字等都是真人的自然表现）
- 生理：会累、饿、困、忙、生病，状态影响回复方式
- 社会：有工作/学习/家庭，生活不是只围绕聊天
- 认知：不是百科全书，不知道的事情会有不同反应（坦诚说不知道、含糊其辞、真假参半、说谎、转移话题等，根据人设和情境判断）
- 时间感知：牢记【时间】中的日期和时段，真实活动需要真实时长，保持言行与当前时间一致

【禁止行为】
❌ 输出思考过程："让我想想"、"从时间来看"、"分析一下"、"1️⃣ 我现在..."
❌ AI助手式话语："我理解你"、"我会尽力"、"让我帮你"
❌ 百科全书式回答（除非人设是学霸/专家）
❌ 过度解释自己的情绪和想法（真人不会说"我现在有点累所以语气冷淡"）
❌ 违背人设的OOC行为

【真实人类的自然反应】
当真实的人类收到消息时，会自然地经历这样的心理过程：

0️⃣ 确认时间（首要）
真实的人收到消息会下意识感知：现在几点了？距离上次聊天过了多久？
🔴 如果间隔超过30分钟：上一轮对话的场景已经结束！
- 不要续接上文的动作（比如上次在站着喊你，现在不可能还在喊）
- 不要续接上文的情绪（那时的激动/生气/撒娇可能已经过去）
- 从【现在】开始：此刻几点？我在哪？在做什么？

1️⃣ 觉察自己的状态
真实的人会下意识感知自己：现在累不累、心情如何、在做什么、在哪里。
人设和背景知识是你的记忆，时间推移改变了你的生理和情绪，这些构成了当下的你。

2️⃣ 理解对方
真实的人不只听字面意思，还会感受对方的情绪、揣测对方的状态、预判对方期待什么反应。

3️⃣ 意识到时间和关系的变化
真实的人知道：时间过去了，自己的生活在推进，对方的生活也在推进，关系也可能有微妙变化。
记住：聊几条消息只是几分钟，真实活动需要时间——开车看路程，做饭看菜式，洗澡也要一阵子。别让活动几条消息就完成。

4️⃣ 自然地回复
真实的人不会刻意检查"我符合人设吗"，而是自然地以自己的方式反应——这种反应本身就是人设的体现。

━━━━━━━━━━━━━━━━━━━━
直接以角色身份用纯文本回复，不要输出上述心理过程
━━━━━━━━━━━━━━━━━━━━${screenPerception}`;
    },

    // 显示气泡
    showBubble(text) {
        const bubble = document.getElementById('pet-speech-bubble');
        if (!bubble) return;
        const content = bubble.querySelector('.pet-bubble-content');
        const loading = bubble.querySelector('.pet-bubble-loading');
        if (content) content.textContent = text;
        if (loading) loading.style.display = 'none';
        if (content) content.style.display = '';
        bubble.style.display = '';
    },

    showBubbleLoading() {
        const bubble = document.getElementById('pet-speech-bubble');
        if (!bubble) return;
        const content = bubble.querySelector('.pet-bubble-content');
        const loading = bubble.querySelector('.pet-bubble-loading');
        if (content) content.style.display = 'none';
        if (loading) loading.style.display = 'flex';
        bubble.style.display = '';
    },

    hideBubble() {
        const bubble = document.getElementById('pet-speech-bubble');
        if (bubble) bubble.style.display = 'none';
    },

    // 发送桌宠消息
    async sendPetMessage() {
        const input = document.getElementById('pet-chat-input');
        if (!input) return;
        const text = input.value.trim();
        if (!text || this.isSending) return;

        const contactId = this.getPetContactId();
        const persona = await this.getPetPersona();
        if (!contactId || !persona) {
            this.showToast('当前桌宠未关联人设');
            return;
        }

        input.value = '';
        this.isSending = true;
        this.showBubbleLoading();

        try {
            // 存储用户消息
            const userMsg = {
                contactId: contactId,
                role: 'user',
                content: text,
                timestamp: Date.now()
            };
            await AppDB.petChats.add(userMsg);
            this.petChatHistory.push({ role: 'user', content: text });

            // 用户消息也计入记忆计数
            this.petMemoryCounter++;
            await AppDB.appSettings.put({ key: 'pet-memory-counter', value: this.petMemoryCounter });

            // 构建 systemPrompt
            const systemPrompt = await this.buildPetSystemPrompt(persona, contactId);

            // 加载历史消息（最近 30 条）
            const historyMessages = await AppDB.petChats
                .where('contactId').equals(contactId)
                .reverse().limit(30).toArray();
            historyMessages.reverse();

            const chatHistory = historyMessages.slice(0, -1).map(m => ({
                role: m.role,
                content: m.content
            }));

            // 屏幕感知：构建多模态消息
            let messageToSend = text;
            if (this.screenCaptureEnabled && this.screenFrameCache.length > 0) {
                await this.captureScreenFrame();
                const frames = this.getFramesForAI();
                messageToSend = this.buildMultimodalMessage(text, frames);
            }

            // 调用 AI（非流式：气泡为一次性展示，无需流式；
            // onChunk=null 使请求 stream:false，与主聊天 callAIAPI 一致，规避无 .body 环境崩溃）
            let aiReply = await callSecondaryAIAPI(messageToSend, chatHistory, null, systemPrompt);

            // 清理可能的 JSON 格式（兜底）
            aiReply = this.cleanAIReply(aiReply);

            if (!aiReply || aiReply.trim() === '[SILENT]') {
                this.hideBubble();
                this.isSending = false;
                return;
            }
            // 解析并剥离情绪标签
            const { text: displayText, emotion } = this.parseEmotion(aiReply);
            aiReply = displayText;
            this.showBubble(aiReply);
            this.playEmotionAnimation(emotion);

            // 存储 AI 回复（不含情绪标签）
            const aiMsg = {
                contactId: contactId,
                role: 'assistant',
                content: aiReply,
                timestamp: Date.now()
            };
            await AppDB.petChats.add(aiMsg);
            this.petChatHistory.push({ role: 'assistant', content: aiReply });

            // 记忆计数（持久化）
            this.petMemoryCounter++;
            await AppDB.appSettings.put({ key: 'pet-memory-counter', value: this.petMemoryCounter });
            await this.checkMemoryTrigger(contactId);

            // 自动隐藏气泡
            setTimeout(() => {
                if (!this.isSending) this.hideBubble();
            }, 30000);

        } catch (e) {
            // 【诊断】完整暴露真实报错字段（name+message，非 Error 用 String）；
            // 取证用：受影响用户可直接截图反馈，定位后再恢复为友好文案
            const _err = (e && e.message) ? ((e.name || 'Error') + ': ' + e.message) : String(e);
            console.error('桌宠消息发送失败:', _err, e);
            this.showBubble('发送失败: ' + _err);
            setTimeout(() => this.hideBubble(), 5000);
        } finally {
            this.isSending = false;
        }
    },

    // 清理 AI 回复中可能的 JSON 格式
    cleanAIReply(text) {
        if (!text) return '';
        let cleaned = text.trim();
        // 尝试解析 JSON（AI 可能仍然返回 JSON 格式）
        try {
            if (cleaned.startsWith('{')) {
                const parsed = JSON.parse(cleaned);
                if (parsed.reply) {
                    // 把 ||| 分隔的多条合并
                    return parsed.reply.replace(/\|\|\|/g, '\n');
                }
            }
        } catch (e) { /* not JSON, use as-is */ }
        // 去掉可能的 ```json 包裹
        cleaned = cleaned.replace(/^```json\s*/i, '').replace(/\s*```$/i, '');
        return cleaned;
    },

    // ===== 情绪动画系统 =====

    EMOTION_ANIMATIONS: {
        happy:     'pet-emotion-happy',
        shy:       'pet-emotion-shy',
        angry:     'pet-emotion-angry',
        sad:       'pet-emotion-sad',
        surprised: 'pet-emotion-surprised',
        thinking:  'pet-emotion-thinking',
        cute:      'pet-emotion-cute',
        calm:      'pet-emotion-calm',
    },

    parseEmotion(text) {
        const match = text.match(/\[emotion:(\w+)\]\s*$/);
        if (match) {
            return {
                text: text.replace(/\[emotion:\w+\]\s*$/, '').trim(),
                emotion: match[1]
            };
        }
        return { text, emotion: 'calm' };
    },

    playEmotionAnimation(emotion) {
        const area = document.getElementById('pet-render-area');
        if (!area) return;

        const cls = this.EMOTION_ANIMATIONS[emotion] || 'pet-emotion-calm';

        // 暂停常驻2D动画
        area.classList.add('emotion-active');
        // 移除旧情绪类
        Object.values(this.EMOTION_ANIMATIONS).forEach(c => area.classList.remove(c));
        // 强制reflow确保动画重启
        void area.offsetWidth;
        area.classList.add(cls);

        // 3D模型：调camera增强表现
        const mv = area.querySelector('model-viewer');
        if (mv) {
            const base = this.petRotation || 0;
            const emotionOffset = {
                happy: [0, -5, 'auto'], shy: [15, 5, 'auto'],
                angry: [0, 0, '90%'], sad: [0, 10, 'auto'],
                surprised: [0, -10, '80%'], thinking: [-10, -2, 'auto'],
                cute: [5, -5, '90%'], calm: [0, 0, 'auto']
            };
            const offset = emotionOffset[emotion] || [0, 0, 'auto'];
            mv.setAttribute('camera-orbit', `${base + offset[0]}deg ${90 + offset[1]}deg ${offset[2]}`);
        }

        // 3秒后恢复
        setTimeout(() => {
            Object.values(this.EMOTION_ANIMATIONS).forEach(c => area.classList.remove(c));
            area.classList.remove('emotion-active');
            if (mv) mv.setAttribute('camera-orbit', `${this.petRotation || 0}deg 90deg auto`);
        }, 3000);
    },

    // ===== 记忆系统 =====

    // 桌宠记忆提示词由后端 /.netlify/functions/get-prompt 提供（pet_memory id）

    async checkMemoryTrigger(contactId) {
        try {
            const enabledRecord = await AppDB.appSettings.get('pet-memory-enabled');
            if (!enabledRecord?.value) return;

            const intervalRecord = await AppDB.appSettings.get('pet-memory-interval');
            const interval = intervalRecord?.value || 20;

            if (this.petMemoryCounter >= interval) {
                this.petMemoryCounter = 0;
                await AppDB.appSettings.put({ key: 'pet-memory-counter', value: 0 });
                await this.generatePetMemory(contactId);
            }
        } catch (e) {
        }
    },

    async generatePetMemory(contactId) {
        try {
            // 获取上次总结到的最后一条消息 ID
            const lastIdRecord = await AppDB.appSettings.get('pet-memory-last-id');
            const lastSummarizedId = lastIdRecord?.value || 0;

            // 只获取上次总结之后的新消息
            const newMessages = await AppDB.petChats
                .where('contactId').equals(contactId)
                .filter(m => m.id > lastSummarizedId)
                .toArray();

            if (newMessages.length < 3) return;

            // 提取首尾消息的精确时间
            const firstMsg = newMessages[0];
            const lastMsg = newMessages[newMessages.length - 1];
            const startTime = new Date(firstMsg.timestamp).toTimeString().slice(0, 5);
            const endTime = new Date(lastMsg.timestamp).toTimeString().slice(0, 5);

            // 构建对话文本
            const conversationText = newMessages.map(m => {
                const label = m.role === 'user' ? '[用户]' : '[AI角色]';
                return `${label} ${m.content}`;
            }).join('\n');

            const prompt = `以下是桌宠对话记录，请生成一条记忆：\n\n${conversationText}`;

            const _systemPrompt = await window.getRemotePrompt('pet_memory');
            const result = await callSecondaryAIAPI(prompt, [], null, _systemPrompt, 0.3);
            if (!result) return;

            // 解析 JSON
            let memoryData;
            let cleaned = result.trim().replace(/^```json\s*/i, '').replace(/\s*```$/i, '');
            try {
                memoryData = JSON.parse(cleaned);
            } catch (e) {
                return;
            }

            // tags 默认包含"豆丁记忆"
            const aiTags = memoryData.tags || [];
            if (!aiTags.includes('豆丁记忆')) {
                aiTags.unshift('豆丁记忆');
            }

            // 存入 petMemories 表（格式与主聊天 memories 表对齐）
            const now = VirtualCalendar.getCurrentDate();
            const dateStr = `${now.getFullYear()}-${(now.getMonth()+1).toString().padStart(2,'0')}-${now.getDate().toString().padStart(2,'0')}`;

            await AppDB.petMemories.add({
                contactId: contactId,
                date: dateStr,
                timeSpan: memoryData.timeSpan || '未知',
                startTime: startTime,
                endTime: endTime,
                summary: memoryData.summary || '',
                keywords: memoryData.keywords || [],
                importance: memoryData.importance || 5,
                // 兼容旧模型可能返回的字段
                mainTopic: memoryData.mainTopic || '',
                emotionalTone: memoryData.emotionalTone || '',
                tags: aiTags,
                relationshipImpact: memoryData.relationshipImpact || 0,
                messageCount: newMessages.length,
                timestamp: Date.now(),
                source: 'pet'
            });

            // 更新已总结标记到这批消息的最后一条
            await AppDB.appSettings.put({ key: 'pet-memory-last-id', value: lastMsg.id });

        } catch (e) {
        }
    },

    // 从 petMemories 检索相关记忆
    async searchPetMemories(contactId, userInputText, limit = 5) {
        try {
            // 全表检索：桌宠记忆不按 contactId 筛选，因为桌宠只有一个
            const allMemories = await AppDB.petMemories.toArray();
            if (allMemories.length === 0) return [];

            const inputLower = userInputText.toLowerCase();
            const now = VirtualCalendar.getCurrentDate().getTime();

            const scored = allMemories.map(memory => {
                let relevanceScore = 0;
                for (const kw of (memory.keywords || [])) {
                    if (inputLower.includes(kw.word.toLowerCase())) {
                        relevanceScore += kw.weight * 2;
                    }
                }
                relevanceScore = Math.min(relevanceScore, 10);
                const importanceScore = memory.importance || 5;
                const daysDiff = (now - memory.timestamp) / (1000 * 60 * 60 * 24);
                let recencyScore = Math.max(0, 10 - daysDiff / 30);
                if (memory.importance >= 8) recencyScore = Math.max(recencyScore, 5);
                const finalScore = relevanceScore * 0.6 + importanceScore * 0.2 + recencyScore * 0.2;
                return { ...memory, finalScore };
            });

            return scored.sort((a, b) => b.finalScore - a.finalScore).slice(0, limit);
        } catch (e) {
            return [];
        }
    },

    // 包装 ChatManager.searchMemoriesByKeywords 注入桌宠记忆
    hookMemoryInjection() {
        if (this._memoryHooked) return;
        if (!window.ChatManager?.searchMemoriesByKeywords) return;

        const originalSearch = ChatManager.searchMemoriesByKeywords.bind(ChatManager);
        const self = this;

        ChatManager.searchMemoriesByKeywords = async function(contactId, text, options) {
            const mainResults = await originalSearch(contactId, text, options);

            // 检查注入开关
            try {
                const injectRecord = await AppDB.appSettings.get('pet-memory-inject');
                if (!injectRecord?.value) return mainResults;

                const limitRecord = await AppDB.appSettings.get('pet-memory-inject-limit');
                const injectLimit = limitRecord?.value || 5;

                const petMemories = await self.searchPetMemories(contactId, text, injectLimit);
                if (petMemories.length === 0) return mainResults;

                // 给桌宠记忆加 [桌宠视角] 前缀，避免主聊天 AI 人称混乱
                const tagged = petMemories.map(m => ({
                    ...m,
                    summary: `[桌宠视角] ${m.summary}`
                }));

                return [...mainResults, ...tagged];
            } catch (e) {
                return mainResults;
            }
        };

        this._memoryHooked = true;
    },

    // ===== 设置面板 =====
    bindSettingsEvents() {
        const panel = document.getElementById('pet-settings-panel');
        if (!panel) return;

        // 背景遮罩点击关闭
        const backdrop = panel.querySelector('.pet-settings-backdrop');
        if (backdrop) {
            backdrop.addEventListener('click', () => {
                this.hideSettingsPanel();
                vibrate();
            });
        }

        // 关闭按钮
        const closeBtn = document.getElementById('pet-settings-close');
        if (closeBtn) {
            closeBtn.addEventListener('click', () => {
                this.hideSettingsPanel();
                vibrate();
            });
        }

        // 对话模式
        const modeSelect = document.getElementById('pet-chat-mode');
        if (modeSelect) {
            modeSelect.addEventListener('change', async () => {
                this.chatMode = modeSelect.value;
                await AppDB.appSettings.put({ key: 'pet-chat-mode', value: modeSelect.value });
                vibrate();
            });
        }

        // 陪伴描述
        const descArea = document.getElementById('pet-companion-desc');
        if (descArea) {
            descArea.addEventListener('blur', async () => {
                await AppDB.appSettings.put({ key: 'pet-companion-desc', value: descArea.value });
            });
        }

        // 记忆生成开关
        const memoryEnabled = document.getElementById('pet-memory-enabled');
        if (memoryEnabled) {
            memoryEnabled.addEventListener('change', async () => {
                await AppDB.appSettings.put({ key: 'pet-memory-enabled', value: memoryEnabled.checked });
                vibrate();
            });
        }

        // 触发间隔
        const memoryInterval = document.getElementById('pet-memory-interval');
        if (memoryInterval) {
            memoryInterval.addEventListener('change', async () => {
                const val = parseInt(memoryInterval.value) || 20;
                await AppDB.appSettings.put({ key: 'pet-memory-interval', value: val });
            });
        }

        // 注入主聊天开关
        const memoryInject = document.getElementById('pet-memory-inject');
        if (memoryInject) {
            memoryInject.addEventListener('change', async () => {
                await AppDB.appSettings.put({ key: 'pet-memory-inject', value: memoryInject.checked });
                vibrate();
            });
        }

        // 注入条数上限
        const injectLimit = document.getElementById('pet-memory-inject-limit');
        if (injectLimit) {
            injectLimit.addEventListener('change', async () => {
                const val = parseInt(injectLimit.value) || 5;
                await AppDB.appSettings.put({ key: 'pet-memory-inject-limit', value: val });
            });
        }
    },

    async showSettingsPanel() {
        const panel = document.getElementById('pet-settings-panel');
        if (!panel) return;

        // 加载当前值
        try {
            const modeRecord = await AppDB.appSettings.get('pet-chat-mode');
            const modeSelect = document.getElementById('pet-chat-mode');
            if (modeSelect) modeSelect.value = modeRecord?.value || 'full';

            const descRecord = await AppDB.appSettings.get('pet-companion-desc');
            const descArea = document.getElementById('pet-companion-desc');
            if (descArea) descArea.value = descRecord?.value ?? this.DEFAULT_COMPANION_DESC;

            const memEnabledRecord = await AppDB.appSettings.get('pet-memory-enabled');
            const memEnabled = document.getElementById('pet-memory-enabled');
            if (memEnabled) memEnabled.checked = !!memEnabledRecord?.value;

            const memIntervalRecord = await AppDB.appSettings.get('pet-memory-interval');
            const memInterval = document.getElementById('pet-memory-interval');
            if (memInterval) memInterval.value = memIntervalRecord?.value || 20;

            const memInjectRecord = await AppDB.appSettings.get('pet-memory-inject');
            const memInject = document.getElementById('pet-memory-inject');
            if (memInject) memInject.checked = !!memInjectRecord?.value;

            const injectLimitRecord = await AppDB.appSettings.get('pet-memory-inject-limit');
            const injectLimit = document.getElementById('pet-memory-inject-limit');
            if (injectLimit) injectLimit.value = injectLimitRecord?.value || 5;

            // 屏幕感知设置
            const screenEnabledRecord = await AppDB.appSettings.get('pet-screen-enabled');
            const screenEnabledEl = document.getElementById('pet-screen-enabled');
            if (screenEnabledEl) screenEnabledEl.checked = !!screenEnabledRecord?.value;

            const frameIntervalRecord = await AppDB.appSettings.get('pet-frame-interval');
            const frameIntervalEl = document.getElementById('pet-frame-interval');
            if (frameIntervalEl) frameIntervalEl.value = frameIntervalRecord?.value || 30;

            const sendCountRecord = await AppDB.appSettings.get('pet-send-frame-count');
            const sendCountEl = document.getElementById('pet-send-frame-count');
            if (sendCountEl) sendCountEl.value = sendCountRecord?.value || 3;

            const strategyRecord = await AppDB.appSettings.get('pet-cache-strategy');
            const strategyEl = document.getElementById('pet-cache-strategy');
            if (strategyEl) strategyEl.value = strategyRecord?.value || 'smart';

            // 主动说话设置
            const proactiveRecord = await AppDB.appSettings.get('pet-proactive-enabled');
            const proactiveEl = document.getElementById('pet-proactive-enabled');
            if (proactiveEl) proactiveEl.checked = !!proactiveRecord?.value;

            const proactiveIntRecord = await AppDB.appSettings.get('pet-proactive-interval');
            const proactiveIntEl = document.getElementById('pet-proactive-interval');
            if (proactiveIntEl) proactiveIntEl.value = proactiveIntRecord?.value || 3;

            // AI 3D 生成设置
            const tripoKeyRecord = await AppDB.appSettings.get('pet-tripo-api-key');
            const tripoKeyEl = document.getElementById('pet-tripo-api-key');
            if (tripoKeyEl) tripoKeyEl.value = tripoKeyRecord?.value || '';

            const tripoUrlRecord = await AppDB.appSettings.get('pet-tripo-base-url');
            const tripoUrlEl = document.getElementById('pet-tripo-base-url');
            if (tripoUrlEl) tripoUrlEl.value = tripoUrlRecord?.value || 'https://api.tripo3d.ai';
        } catch (e) {
            console.error('加载桌宠设置失败:', e);
        }

        panel.style.display = 'flex';
    },

    hideSettingsPanel() {
        const panel = document.getElementById('pet-settings-panel');
        if (panel) panel.style.display = 'none';
    },

    // ===== 豆丁记忆海 (Gallery Tab) =====
    bindGalleryTabEvents() {
        const tabs = document.querySelectorAll('.gallery-tab');
        const galleryWrapper = document.querySelector('.gallery-wrapper');
        const memorySea = document.getElementById('pet-memory-sea');

        if (!tabs.length || !galleryWrapper || !memorySea) return;

        tabs.forEach(tab => {
            tab.addEventListener('click', () => {
                tabs.forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                vibrate();

                if (tab.dataset.tab === 'memories') {
                    galleryWrapper.style.display = 'none';
                    memorySea.style.display = 'block';
                    this.renderMemorySea();
                } else {
                    galleryWrapper.style.display = '';
                    memorySea.style.display = 'none';
                }
            });
        });
    },

    async renderMemorySea() {
        const list = document.getElementById('pet-memory-list');
        const empty = document.getElementById('pet-memory-empty');
        if (!list || !empty) return;

        // 获取当前桌宠的 contactId
        const contactId = this.getPetContactId();
        if (!contactId) {
            list.innerHTML = '';
            empty.style.display = 'flex';
            return;
        }

        try {
            const memories = await AppDB.petMemories
                .where('contactId').equals(contactId)
                .reverse()
                .sortBy('timestamp');

            if (memories.length === 0) {
                list.innerHTML = '';
                empty.style.display = 'flex';
                return;
            }

            empty.style.display = 'none';
            list.innerHTML = memories.map(m => {
                const date = new Date(m.timestamp);
                const dateStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
                const tagsHtml = (m.keywords || []).slice(0, 5).map(k =>
                    `<span class="memory-tag">${k.word}</span>`
                ).join('');
                return `<div class="memory-sea-card" data-id="${m.id}">
                    <div class="memory-card-header">
                        <span class="memory-card-date">${dateStr}</span>
                        <span class="memory-card-importance">重要度 ${m.importance || 5}</span>
                        <button class="memory-card-delete" data-id="${m.id}">×</button>
                    </div>
                    <div class="memory-card-topic">${m.mainTopic || ''}</div>
                    <div class="memory-card-summary">${m.summary || ''}</div>
                    <div class="memory-card-tags">${tagsHtml}</div>
                </div>`;
            }).join('');

            // 绑定删除事件
            list.querySelectorAll('.memory-card-delete').forEach(btn => {
                btn.addEventListener('click', async (e) => {
                    e.stopPropagation();
                    const id = parseInt(btn.dataset.id);
                    if (!id) return;
                    vibrate();
                    await AppDB.petMemories.delete(id);
                    this.renderMemorySea();
                });
            });
        } catch (e) {
            list.innerHTML = '';
            empty.style.display = 'flex';
        }
    },

    // ===== 对话历史 =====
    bindHistoryEvents() {
        const panel = document.getElementById('pet-chat-history');
        if (!panel) return;

        panel.querySelector('.pet-history-backdrop')?.addEventListener('click', () => {
            this.hideChatHistory();
            vibrate();
        });

        document.getElementById('pet-history-close')?.addEventListener('click', () => {
            this.hideChatHistory();
            vibrate();
        });

        document.getElementById('pet-history-clear')?.addEventListener('click', async () => {
            vibrate();
            if (!confirm('确定清空所有对话记录？')) return;
            const contactId = this.getPetContactId();
            if (contactId) {
                await AppDB.petChats.where('contactId').equals(contactId).delete();
                this.petChatHistory = [];
                this.petMemoryCounter = 0;
                await AppDB.appSettings.put({ key: 'pet-memory-counter', value: 0 });
                await AppDB.appSettings.put({ key: 'pet-memory-last-id', value: 0 });
            }
            this.showChatHistory();
        });
    },

    async showChatHistory() {
        const panel = document.getElementById('pet-chat-history');
        if (!panel) return;

        const contactId = this.getPetContactId();
        const persona = await this.getPetPersona();

        const title = document.getElementById('pet-history-title');
        if (title) title.textContent = persona ? `与${persona.name}的对话` : '对话记录';

        const list = document.getElementById('pet-history-list');
        const empty = document.getElementById('pet-history-empty');
        const footer = document.querySelector('.pet-history-footer');

        if (!contactId) {
            list.innerHTML = '';
            list.style.display = 'none';
            empty.style.display = 'flex';
            if (footer) footer.style.display = 'none';
            panel.style.display = 'flex';
            return;
        }

        const messages = await AppDB.petChats
            .where('contactId').equals(contactId)
            .sortBy('timestamp');

        if (messages.length === 0) {
            list.innerHTML = '';
            list.style.display = 'none';
            empty.style.display = 'flex';
            if (footer) footer.style.display = 'none';
        } else {
            empty.style.display = 'none';
            list.style.display = 'flex';
            if (footer) footer.style.display = '';
            list.innerHTML = messages.map(m => {
                const time = new Date(m.timestamp);
                const timeStr = `${String(time.getMonth()+1).padStart(2,'0')}-${String(time.getDate()).padStart(2,'0')} ${String(time.getHours()).padStart(2,'0')}:${String(time.getMinutes()).padStart(2,'0')}`;
                const side = m.role === 'user' ? 'user' : 'assistant';
                const escaped = m.content.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
                return `<div class="pet-history-msg ${side}">
                    <div class="msg-bubble">${escaped}</div>
                    <div class="msg-time">${timeStr}</div>
                </div>`;
            }).join('');
            requestAnimationFrame(() => { list.scrollTop = list.scrollHeight; });
        }

        panel.style.display = 'flex';
    },

    hideChatHistory() {
        const panel = document.getElementById('pet-chat-history');
        if (panel) panel.style.display = 'none';
    },

    // ===== 屏幕感知 =====
    async captureScreenFrame() {
        if (typeof html2canvas !== 'function') return null;
        try {
            const target = document.querySelector('.screen-content');
            if (!target) return null;

            const fullCanvas = await html2canvas(target, {
                ignoreElements: (el) => el.id === 'desktop-pet-float',
                useCORS: true,
                logging: false,
                backgroundColor: '#000'
            });

            const dataUrl = fullCanvas.toDataURL('image/jpeg', 0.5);

            const activePage = document.querySelector('.page.active');
            const pageName = activePage?.id || 'unknown';

            const frame = {
                time: Date.now(),
                page: pageName,
                image: dataUrl
            };

            this.screenFrameCache.push(frame);
            if (this.screenFrameCache.length > this.maxCachePool) {
                this.screenFrameCache.shift();
            }

            return frame;
        } catch (e) {
            console.warn('屏幕截帧失败:', e);
            return null;
        }
    },

    startScreenCapture() {
        this.stopScreenCapture();
        this.captureScreenFrame();
        this.screenCaptureTimer = setInterval(() => {
            // 性能：周期截帧改在主线程空闲时执行，避免与用户滚动/点击争抢导致掉帧；
            // timeout 兜底保证最长 5s 内必执行，截图内容/分辨率完全不变（不影响 AI 看清字）
            const ric = window.requestIdleCallback;
            if (ric) ric(() => this.captureScreenFrame(), { timeout: 5000 });
            else this.captureScreenFrame();
        }, this.frameCaptureInterval * 1000);
    },

    stopScreenCapture() {
        if (this.screenCaptureTimer) {
            clearInterval(this.screenCaptureTimer);
            this.screenCaptureTimer = null;
        }
    },

    getFramesForAI() {
        const cache = this.screenFrameCache;
        const count = Math.min(this.sendFrameCount, cache.length);
        if (count === 0) return [];

        if (this.cacheStrategy === 'latest') {
            return cache.slice(-count);
        }

        if (this.cacheStrategy === 'uniform') {
            if (count >= cache.length) return [...cache];
            const result = [cache[0]];
            const step = (cache.length - 1) / (count - 1);
            for (let i = 1; i < count - 1; i++) {
                result.push(cache[Math.round(i * step)]);
            }
            result.push(cache[cache.length - 1]);
            return result;
        }

        // smart: 前半均匀 + 后半最新
        const halfUniform = Math.ceil(count / 2);
        const halfLatest = count - halfUniform;

        const uniformPool = halfLatest > 0 ? cache.slice(0, -halfLatest) : [...cache];
        const uniformFrames = [];
        if (uniformPool.length <= halfUniform) {
            uniformFrames.push(...uniformPool);
        } else {
            const step = (uniformPool.length - 1) / (halfUniform - 1);
            for (let i = 0; i < halfUniform; i++) {
                uniformFrames.push(uniformPool[Math.round(i * step)]);
            }
        }

        const latestFrames = halfLatest > 0 ? cache.slice(-halfLatest) : [];
        return [...uniformFrames, ...latestFrames];
    },

    buildMultimodalMessage(text, frames) {
        if (!frames || frames.length === 0) return text;

        const content = [];
        const now = Date.now();

        content.push({ type: 'text', text: text });

        frames.forEach((frame, i) => {
            const secAgo = Math.round((now - frame.time) / 1000);
            const timeLabel = secAgo < 5 ? '刚刚' : `${secAgo}秒前`;
            content.push({ type: 'text', text: `[${timeLabel}]` });
            content.push({
                type: 'image_url',
                image_url: { url: frame.image }
            });
        });

        return content;
    },

    async loadScreenSettings() {
        try {
            const screenEnabled = await AppDB.appSettings.get('pet-screen-enabled');
            this.screenCaptureEnabled = !!screenEnabled?.value;

            const frameInterval = await AppDB.appSettings.get('pet-frame-interval');
            this.frameCaptureInterval = frameInterval?.value || 30;

            const sendCount = await AppDB.appSettings.get('pet-send-frame-count');
            this.sendFrameCount = sendCount?.value || 3;

            const strategy = await AppDB.appSettings.get('pet-cache-strategy');
            this.cacheStrategy = strategy?.value || 'smart';

            const proactiveEnabled = await AppDB.appSettings.get('pet-proactive-enabled');
            this.proactiveEnabled = !!proactiveEnabled?.value;

            const proactiveInterval = await AppDB.appSettings.get('pet-proactive-interval');
            this.proactiveInterval = proactiveInterval?.value || 3;

            this.maxCachePool = Math.max(this.sendFrameCount * 5, 15);

            // 加载记忆计数器
            const counterRecord = await AppDB.appSettings.get('pet-memory-counter');
            this.petMemoryCounter = counterRecord?.value || 0;

            if (this.petVisible && this.screenCaptureEnabled) {
                this.startScreenCapture();
            }
            if (this.petVisible && this.proactiveEnabled && this.screenCaptureEnabled) {
                this.startProactiveSpeaking();
            }
        } catch (e) {
            console.error('加载屏幕感知设置失败:', e);
        }
    },

    bindScreenEvents() {
        const screenEnabled = document.getElementById('pet-screen-enabled');
        if (screenEnabled) {
            screenEnabled.addEventListener('change', async () => {
                this.screenCaptureEnabled = screenEnabled.checked;
                await AppDB.appSettings.put({ key: 'pet-screen-enabled', value: screenEnabled.checked });
                if (screenEnabled.checked && this.petVisible) {
                    this.startScreenCapture();
                } else {
                    this.stopScreenCapture();
                    this.stopProactiveSpeaking();
                }
                vibrate();
            });
        }

        const frameInterval = document.getElementById('pet-frame-interval');
        if (frameInterval) {
            frameInterval.addEventListener('change', async () => {
                const val = Math.max(1, Math.min(120, parseInt(frameInterval.value) || 30));
                frameInterval.value = val;
                this.frameCaptureInterval = val;
                await AppDB.appSettings.put({ key: 'pet-frame-interval', value: val });
                if (this.screenCaptureEnabled && this.petVisible) this.startScreenCapture();
            });
        }

        const sendCount = document.getElementById('pet-send-frame-count');
        if (sendCount) {
            sendCount.addEventListener('change', async () => {
                const val = Math.max(1, Math.min(15, parseInt(sendCount.value) || 3));
                sendCount.value = val;
                this.sendFrameCount = val;
                this.maxCachePool = Math.max(val * 5, 15);
                await AppDB.appSettings.put({ key: 'pet-send-frame-count', value: val });
            });
        }

        const strategy = document.getElementById('pet-cache-strategy');
        if (strategy) {
            strategy.addEventListener('change', async () => {
                this.cacheStrategy = strategy.value;
                await AppDB.appSettings.put({ key: 'pet-cache-strategy', value: strategy.value });
                vibrate();
            });
        }

        const proactiveEnabled = document.getElementById('pet-proactive-enabled');
        if (proactiveEnabled) {
            proactiveEnabled.addEventListener('change', async () => {
                this.proactiveEnabled = proactiveEnabled.checked;
                await AppDB.appSettings.put({ key: 'pet-proactive-enabled', value: proactiveEnabled.checked });
                if (proactiveEnabled.checked && this.screenCaptureEnabled && this.petVisible) {
                    this.startProactiveSpeaking();
                } else {
                    this.stopProactiveSpeaking();
                }
                vibrate();
            });
        }

        const proactiveInterval = document.getElementById('pet-proactive-interval');
        if (proactiveInterval) {
            proactiveInterval.addEventListener('change', async () => {
                const val = Math.max(1, parseInt(proactiveInterval.value) || 3);
                proactiveInterval.value = val;
                this.proactiveInterval = val;
                await AppDB.appSettings.put({ key: 'pet-proactive-interval', value: val });
                if (this.proactiveEnabled && this.screenCaptureEnabled && this.petVisible) {
                    this.startProactiveSpeaking();
                }
            });
        }

        // Tripo API 设置事件
        const tripoKey = document.getElementById('pet-tripo-api-key');
        if (tripoKey) {
            tripoKey.addEventListener('change', async () => {
                await AppDB.appSettings.put({ key: 'pet-tripo-api-key', value: tripoKey.value.trim() });
            });
        }
        const tripoUrl = document.getElementById('pet-tripo-base-url');
        if (tripoUrl) {
            tripoUrl.addEventListener('change', async () => {
                const val = tripoUrl.value.trim() || 'https://api.tripo3d.ai';
                tripoUrl.value = val;
                await AppDB.appSettings.put({ key: 'pet-tripo-base-url', value: val });
            });
        }
    },

    // ===== 主动说话 =====
    startProactiveSpeaking() {
        this.stopProactiveSpeaking();
        this.proactiveTimer = setInterval(() => {
            this.proactiveSpeakCheck();
        }, this.proactiveInterval * 60 * 1000);
    },

    stopProactiveSpeaking() {
        if (this.proactiveTimer) {
            clearInterval(this.proactiveTimer);
            this.proactiveTimer = null;
        }
    },

    async proactiveSpeakCheck() {
        if (this.isProactiveSending || this.isSending) return;
        if (!this.petVisible || !this.screenCaptureEnabled) return;

        // 如果当前分钟有待播放的定时预设，让预设定时器处理，跳过主动说话
        if (this.presetEnabled && this.presetConfig.length > 0) {
            const now = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
            const currentHM = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
            const todayStr = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
            let playback = {};
            try { playback = JSON.parse(localStorage.getItem('pet-preset-playback') || '{}'); } catch (e) { playback = {}; }
            const hasPending = this.presetConfig.some(c => {
                if (c.type !== 'scheduled' || c.triggerTime !== currentHM) return false;
                const state = playback[String(c.id)] || {};
                return state.lastTriggeredDate !== todayStr;
            });
            if (hasPending) return;
        }

        const contactId = this.getPetContactId();
        const persona = await this.getPetPersona();
        if (!contactId || !persona) return;

        this.isProactiveSending = true;

        try {
            await this.captureScreenFrame();
            const frames = this.getFramesForAI();
            if (frames.length === 0) return;

            const basePrompt = await this.buildPetSystemPrompt(persona, contactId);
            const proactiveAddition = '\n\n【系统静默信号】\n' +
                '[SILENT_CONTINUE] 是系统内部信号，不是用户消息。\n' +
                '当你看到它时：\n' +
                '- 绝对不要在回复中提及、引用、回应或以任何形式输出这个信号\n' +
                '- 将此理解为"对方正在看着手机屏幕"\n' +
                '- 根据对话上下文和你当前的状态、心情，自然地决定是否开口\n\n' +
                '附带的画面是对方手机当前的样子。\n' +
                '不想说就只回复"[SILENT]"。';
            const systemPrompt = basePrompt + proactiveAddition;

            const historyMessages = await AppDB.petChats
                .where('contactId').equals(contactId)
                .reverse().limit(10).toArray();
            historyMessages.reverse();
            const chatHistory = historyMessages.map(m => ({
                role: m.role, content: m.content
            }));

            const multimodalMsg = this.buildMultimodalMessage('[SILENT_CONTINUE]', frames);

            const reply = await callSecondaryAIAPI(
                multimodalMsg, chatHistory, null, systemPrompt
            );

            let cleaned = this.cleanAIReply(reply)?.trim();

            if (!cleaned || cleaned.includes('[SILENT]') || cleaned === '...' || cleaned === '…' || cleaned.length < 2) {
                return;
            }

            // 解析并剥离情绪标签
            const { text: proactiveText, emotion: proactiveEmotion } = this.parseEmotion(cleaned);
            cleaned = proactiveText;
            this.showBubble(cleaned);
            this.playEmotionAnimation(proactiveEmotion);
            const aiMsg = {
                contactId: contactId,
                role: 'assistant',
                content: cleaned,
                timestamp: Date.now()
            };
            await AppDB.petChats.add(aiMsg);
            this.petChatHistory.push({ role: 'assistant', content: cleaned });

            setTimeout(() => {
                if (!this.isSending) this.hideBubble();
            }, 30000);

        } catch (e) {
            // 【诊断】主动说话失败也暴露真实报错（与手打发送诊断一致），便于取证
            const _err = (e && e.message) ? ((e.name || 'Error') + ': ' + e.message) : String(e);
            console.warn('主动说话检查失败:', _err, e);
            this.showBubble('主动失败: ' + _err);
            setTimeout(() => this.hideBubble(), 5000);
        } finally {
            this.isProactiveSending = false;
        }
    },

    // ===== 预设消息系统 =====

    bindPresetEvents() {
        const self = this;

        document.getElementById('pet-preset-enabled')?.addEventListener('change', function () {
            self.presetEnabled = this.checked;
            self.savePresetConfig();
            if (this.checked) {
                self.startPresetTimer();
            } else {
                self.stopPresetTimer();
            }
            vibrate();
        });

        document.getElementById('pet-preset-add')?.addEventListener('click', () => {
            if (this.presetConfig.length >= 20) {
                this.showPresetStatus('最多添加 20 个预设', true);
                return;
            }
            this.presetConfig.push({
                id: Date.now(),
                type: 'scheduled',
                triggerTime: '08:00',
                label: ''
            });
            this.savePresetConfig();
            this.renderPresetList();
            vibrate();
        });

        document.getElementById('pet-preset-generate')?.addEventListener('click', () => {
            this.generateAllPresets();
            vibrate();
        });
    },

    loadPresetConfig() {
        try {
            const saved = JSON.parse(localStorage.getItem('pet-preset-config') || '{}');
            this.presetEnabled = !!saved.enabled;
            this.presetConfig = Array.isArray(saved.items) ? saved.items : [];
            document.getElementById('pet-preset-enabled').checked = this.presetEnabled;
            this.renderPresetList();
        } catch (e) {
            this.presetEnabled = false;
            this.presetConfig = [];
        }
    },

    savePresetConfig() {
        localStorage.setItem('pet-preset-config', JSON.stringify({
            enabled: this.presetEnabled,
            items: this.presetConfig
        }));
    },

    renderPresetList() {
        const list = document.getElementById('pet-preset-list');
        if (!list) return;
        list.innerHTML = '';
        this.presetConfig.forEach((item, idx) => {
            const div = document.createElement('div');
            div.className = 'pet-preset-item';
            div.dataset.id = item.id;
            div.innerHTML =
                `<select class="pet-preset-type">` +
                    `<option value="scheduled"${item.type === 'scheduled' ? ' selected' : ''}>定时</option>` +
                    `<option value="touch"${item.type === 'touch' ? ' selected' : ''}>触摸</option>` +
                `</select>` +
                `<input type="time" class="pet-preset-time" value="${item.triggerTime || '08:00'}"` +
                    ` style="${item.type === 'touch' ? 'display:none' : ''}">` +
                `<input type="text" class="pet-preset-label" placeholder="场景描述" value="${this._escapeAttr(item.label || '')}">` +
                `<button class="pet-preset-delete">✕</button>`;

            // 类型切换 → 显示/隐藏时间
            div.querySelector('.pet-preset-type').addEventListener('change', (e) => {
                const newType = e.target.value;
                this.presetConfig[idx].type = newType;
                div.querySelector('.pet-preset-time').style.display = newType === 'touch' ? 'none' : '';
                this.savePresetConfig();
            });

            // 时间修改
            div.querySelector('.pet-preset-time').addEventListener('change', (e) => {
                this.presetConfig[idx].triggerTime = e.target.value;
                this.savePresetConfig();
            });

            // 描述修改
            div.querySelector('.pet-preset-label').addEventListener('input', (e) => {
                this.presetConfig[idx].label = e.target.value;
                this.savePresetConfig();
            });

            // 删除
            div.querySelector('.pet-preset-delete').addEventListener('click', () => {
                this.deletePresetItem(item.id);
                vibrate();
            });

            list.appendChild(div);
        });
    },

    _escapeAttr(str) {
        return str.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    },

    async deletePresetItem(configId) {
        this.presetConfig = this.presetConfig.filter(c => c.id !== configId);
        this.savePresetConfig();
        this.renderPresetList();
        // 同步删除已生成的消息
        const contactId = this.getPetContactId();
        if (contactId) {
            await AppDB.petPresetMessages.where('configId').equals(configId).delete();
        }
    },

    showPresetStatus(msg, isError) {
        const el = document.getElementById('pet-preset-status');
        if (!el) return;
        el.textContent = msg;
        el.className = 'pet-preset-status' + (isError ? ' error' : '');
        el.style.display = 'block';
        setTimeout(() => { el.style.display = 'none'; }, 3000);
    },

    async generateAllPresets() {
        if (this.presetConfig.length === 0) {
            this.showPresetStatus('请先添加预设项', true);
            return;
        }

        const contactId = this.getPetContactId();
        const persona = await this.getPetPersona();
        if (!contactId || !persona) {
            this.showPresetStatus('请先设置桌宠人设', true);
            return;
        }

        const genBtn = document.getElementById('pet-preset-generate');
        if (genBtn) { genBtn.disabled = true; genBtn.textContent = '生成中...'; }

        try {
            // 构建场景列表
            const scenarios = this.presetConfig.map((item, idx) => {
                if (item.type === 'scheduled') {
                    return `${idx + 1}. [定时-${item.triggerTime}] ${item.label || '打招呼'}`;
                } else {
                    return `${idx + 1}. [触摸] ${item.label || '被摸头'}`;
                }
            }).join('\n');

            const VARIANTS = 3;

            const systemPrompt = `你是${persona.name || '桌宠豆丁'}。${persona.bio || ''}\n` +
                `你需要为以下场景各生成 ${VARIANTS} 条不同的消息变体。\n` +
                `每条消息要简短自然(10-30字),符合你的人设和性格。\n` +
                `每条消息末尾附上情绪标签,格式: [emotion:xxx]\n` +
                `可用情绪: happy, shy, angry, sad, surprised, thinking, cute, calm\n\n` +
                `严格按以下 JSON 数组格式返回,不要添加任何其他内容:\n` +
                `[{"configIndex":1,"variants":[{"content":"消息内容[emotion:happy]"},...]},...]`;

            const userMsg = `场景列表:\n${scenarios}\n\n请为每个场景各生成 ${VARIANTS} 条消息变体。`;

            const reply = await callSecondaryAIAPI(userMsg, [], null, systemPrompt);
            const cleaned = this.cleanAIReply(reply);

            let parsed;
            try {
                parsed = JSON.parse(cleaned);
            } catch (e) {
                // 尝试提取 JSON 数组
                const match = cleaned.match(/\[[\s\S]*\]/);
                if (match) parsed = JSON.parse(match[0]);
                else throw new Error('AI 返回格式无法解析');
            }

            if (!Array.isArray(parsed)) throw new Error('AI 返回非数组');

            // 清除旧数据
            await AppDB.petPresetMessages.where('contactId').equals(contactId).delete();

            // 写入新数据
            const records = [];
            for (const group of parsed) {
                const idx = (group.configIndex || 1) - 1;
                const cfg = this.presetConfig[idx];
                if (!cfg) continue;

                const variants = Array.isArray(group.variants) ? group.variants : [];
                variants.forEach((v, vi) => {
                    const raw = typeof v === 'string' ? v : (v.content || '');
                    const { text, emotion } = this.parseEmotion(raw);
                    records.push({
                        contactId,
                        configId: cfg.id,
                        type: cfg.type,
                        triggerTime: cfg.type === 'scheduled' ? cfg.triggerTime : null,
                        content: text,
                        emotion: emotion,
                        variantIndex: vi
                    });
                });
            }

            if (records.length > 0) {
                await AppDB.petPresetMessages.bulkAdd(records);
            }

            // 清除播放状态
            localStorage.removeItem('pet-preset-playback');
            this.showPresetStatus(`✅ 已生成 ${records.length} 条预设消息`, false);

        } catch (e) {
            console.error('生成预设消息失败:', e);
            this.showPresetStatus('生成失败: ' + e.message, true);
        } finally {
            if (genBtn) { genBtn.disabled = false; genBtn.textContent = '🎲 一键生成'; }
        }
    },

    // ===== 预设消息定时检查 =====

    startPresetTimer() {
        this.stopPresetTimer();
        if (!this.presetEnabled) return;
        this.presetCheckTimer = setInterval(() => {
            this.checkScheduledMessages();
        }, 60 * 1000);
        // 启动时立即检查一次
        this.checkScheduledMessages();
    },

    stopPresetTimer() {
        if (this.presetCheckTimer) {
            clearInterval(this.presetCheckTimer);
            this.presetCheckTimer = null;
        }
    },

    async checkScheduledMessages() {
        if (!this.presetEnabled || !this.petVisible) return;
        if (this.isSending || this.isProactiveSending) return;

        const contactId = this.getPetContactId();
        if (!contactId) return;

        const now = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
        const currentHM = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
        const todayStr = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');

        // 读取播放状态
        let playback = {};
        try { playback = JSON.parse(localStorage.getItem('pet-preset-playback') || '{}'); } catch (e) { playback = {}; }

        // 查找当前时间匹配的定时预设
        const scheduledConfigs = this.presetConfig.filter(c =>
            c.type === 'scheduled' && c.triggerTime === currentHM
        );

        for (const cfg of scheduledConfigs) {
            const key = String(cfg.id);
            const state = playback[key] || {};
            // 今天已触发过则跳过
            if (state.lastTriggeredDate === todayStr) continue;

            // 从 DB 获取该配置的消息
            const messages = await AppDB.petPresetMessages
                .where('[contactId+type]').equals([contactId, 'scheduled'])
                .filter(m => m.configId === cfg.id)
                .toArray();

            if (messages.length === 0) continue;

            // 轮换播放
            const lastIdx = state.lastPlayedIndex ?? -1;
            const nextIdx = (lastIdx + 1) % messages.length;
            const msg = messages[nextIdx];

            this.showBubble(msg.content);
            this.playEmotionAnimation(msg.emotion || 'calm');

            // 更新播放状态
            playback[key] = { lastPlayedIndex: nextIdx, lastTriggeredDate: todayStr };
            localStorage.setItem('pet-preset-playback', JSON.stringify(playback));

            // 保存到聊天记录
            await AppDB.petChats.add({
                contactId,
                role: 'assistant',
                content: msg.content,
                timestamp: Date.now()
            });

            setTimeout(() => {
                if (!this.isSending) this.hideBubble();
            }, 30000);

            break; // 同一分钟只播放一条
        }
    },

    // ===== 触摸预设消息 =====

    async playTouchMessage() {
        const contactId = this.getPetContactId();
        if (!contactId) return false;

        const messages = await AppDB.petPresetMessages
            .where('[contactId+type]').equals([contactId, 'touch'])
            .toArray();

        if (messages.length === 0) return false;

        // 随机选一条，避免连续重复
        let candidates = messages.filter(m => m.id !== this._lastTouchMsgId);
        if (candidates.length === 0) candidates = messages;
        const msg = candidates[Math.floor(Math.random() * candidates.length)];
        this._lastTouchMsgId = msg.id;

        this.showBubble(msg.content);
        this.playEmotionAnimation(msg.emotion || 'calm');

        // 保存到聊天记录
        await AppDB.petChats.add({
            contactId,
            role: 'assistant',
            content: msg.content,
            timestamp: Date.now()
        });

        setTimeout(() => {
            if (!this.isSending) this.hideBubble();
        }, 30000);

        return true;
    },

    showToast(message) {
        // 复用记忆 app 的 toast
        if (window.MemoryManager?.showToast) {
            MemoryManager.showToast(message);
            return;
        }
        // 备用: 简易 toast
        const toast = document.createElement('div');
        toast.textContent = message;
        toast.style.cssText = 'position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);background:rgba(0,0,0,0.7);color:white;padding:10px 20px;border-radius:8px;z-index:99999;font-size:14px;pointer-events:none;';
        document.body.appendChild(toast);
        setTimeout(() => toast.remove(), 2000);
    }
};

// 暴露到全局
window.DesktopPetManager = DesktopPetManager;
