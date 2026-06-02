// CharAlbumManager - char 相册管理器（per-contact 独立）
// v27 schema: charAlbumCategories + charAlbumImages
// 图片存储：D 方案——thumbnailData + imageData + url 三字段（A4 阶段实施）
// 参考：desktop-pet.js 2D 模式 + script.js:3265 compressImageFile
//
// 阶段进度：
//   A2: ✅ 静态外壳 + 导航骨架
//   A1: ✅ DB v27 + 5 处表清单同步
//   A3: ✅ 默认分类自动建 + 分类格栅渲染 + 分类 CRUD（新建/重命名/删除三选）
//   A4: 上传逻辑（compressImageFile 压缩 + 双字段写入 + HEIC 兼容）
//   A5: 单图详情页 + 设置页（contactSettings.charAlbum.aiGenEnabled）
//   批次2: findImageByDescription 命中查询（聊天 [image:描述] 拦截）

const CharAlbumManager = {
    currentContactId: null,
    currentCategoryId: null,
    currentImageId: null,

    // ===== A3: 内部状态 =====
    _editingCategoryId: null,    // null=新建模式，非空=重命名某分类
    _currentCategory: null,      // 当前进入的分类对象（含 isDefault 信息）

    // ===== 多选删除/识图：内部状态 =====
    _selectMode: false,
    _selectedImageIds: new Set(),
    _selectModeAction: 'delete',   // 'delete' | 'recognize'

    // ===== 整理相册：内部状态 =====
    _organizeStatsCache: null,     // 启动 confirm modal 时缓存（withDesc / defaultWithDesc / cats）
    _pendingOrganize: null,        // AI 返回后预览时的待应用方案

    // ===== 识图配置常量 =====
    _BATCH_SIZE: 5,                // 每批识图张数

    // ===== A4: 上传配置常量 =====
    _MAX_FILE_SIZE: 10 * 1024 * 1024,    // 10MB 上限（>10MB 拒绝）
    _IMAGE_WIDTH: 1280,                    // 原图最大边长（手机屏完美）
    _IMAGE_QUALITY: 0.85,                  // 原图 JPEG 质量
    _THUMB_WIDTH: 200,                     // 缩略图边长
    _THUMB_QUALITY: 0.70,                  // 缩略图质量

    // ===== 主入口（从记忆详情页相册卡片触发）=====
    async open() {
        const contactId = MemoryManager.currentContactId;
        if (!contactId) { alert('未选择联系人'); return; }
        this.currentContactId = contactId;

        await this.renderCategoryGrid();

        const page = document.getElementById('char-album-home');
        if (!page) return;
        page.classList.add('active');
        NavigationManager.push('char-album-home');
        vibrate();
    },
    hideHome() {
        const page = document.getElementById('char-album-home');
        if (page) page.classList.remove('active');
        NavigationManager.pop();
        // 退出相册时刷新一下记忆详情页"相册"卡片的数量统计（用户可能新增/删除/AI 偷图）
        if (this.currentContactId != null) {
            this.updateAlbumStats(this.currentContactId).catch(() => {});
        }
    },

    // 更新记忆详情页"相册"功能卡片的数量统计（dual-type 兼容历史 string/number contactId 混存）
    async updateAlbumStats(contactId) {
        const el = document.getElementById('char-album-stats');
        if (!el) return;
        let count = 0;
        try {
            const cidStr = String(contactId);
            const cidNum = typeof contactId === 'number' ? contactId : parseInt(contactId);
            const c1 = await AppDB.charAlbumImages.where('contactId').equals(cidStr).count();
            let c2 = 0;
            if (!isNaN(cidNum)) {
                c2 = await AppDB.charAlbumImages.where('contactId').equals(cidNum).count();
            }
            count = c1 + c2;
        } catch (e) {
            count = 0;
        }
        el.textContent = count > 0 ? `${count}张照片` : '暂无图片';
    },

    // ===== A3: 数据层 =====
    async ensureDefaultCategory(contactId) {
        const count = await AppDB.charAlbumCategories
            .where('contactId').equals(contactId)
            .count();
        if (count === 0) {
            await AppDB.charAlbumCategories.add({
                contactId,
                name: '默认',
                sortOrder: 0,
                isDefault: true,
                createdAt: Date.now()
            });
        }
    },

    async loadCategories(contactId) {
        const list = await AppDB.charAlbumCategories
            .where('contactId').equals(contactId)
            .toArray();
        list.sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
        return list;
    },

    async _getCategoryFirstImage(categoryId) {
        const img = await AppDB.charAlbumImages
            .where('categoryId').equals(categoryId)
            .first();
        return img ? (img.thumbnailData || img.imageData || img.url) : null;
    },

    async _getCategoryImageCount(categoryId) {
        return await AppDB.charAlbumImages
            .where('categoryId').equals(categoryId)
            .count();
    },

    _escapeHtml(str) {
        if (str == null) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    },

    // A4: 上传进度浮层（居中，不替换 grid 内容）
    _showProgress(c, t) {
        const overlay = document.getElementById('char-album-progress-overlay');
        const text = document.getElementById('char-album-progress-text');
        if (overlay && text) {
            text.textContent = `处理中 ${c}/${t}...`;
            overlay.style.display = 'block';
        }
    },
    _hideProgress() {
        const overlay = document.getElementById('char-album-progress-overlay');
        if (overlay) overlay.style.display = 'none';
    },

    // A5: 信息行格式化
    _formatFileSize(bytes) {
        if (!bytes) return '-';
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / 1024 / 1024).toFixed(2) + ' MB';
    },
    _formatTime(ts) {
        if (!ts) return '-';
        const d = new Date(ts);
        const pad = n => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    },
    _sourceLabel(source) {
        const map = { upload: '本地上传', url: '外链', search: '网络搜索', aigen: 'AI 生成' };
        return map[source] || source || '-';
    },

    // ===== A3: 分类格栅渲染 =====
    async renderCategoryGrid() {
        const grid = document.getElementById('char-album-category-grid');
        if (!grid) return;

        await this.ensureDefaultCategory(this.currentContactId);
        const categories = await this.loadCategories(this.currentContactId);

        const enriched = await Promise.all(categories.map(async (cat) => {
            const [firstImage, count] = await Promise.all([
                this._getCategoryFirstImage(cat.id),
                this._getCategoryImageCount(cat.id)
            ]);
            return { cat, firstImage, count };
        }));

        grid.innerHTML = enriched.map(({ cat, firstImage, count }) => {
            const empty = count === 0;
            const thumbStyle = (!empty && firstImage)
                ? ` style="background-image: url('${firstImage}');"`
                : '';
            return `
                <div class="char-album-category-card${empty ? ' empty' : ''}" onclick="CharAlbumManager.openCategory(${cat.id})">
                    <div class="char-album-category-card-thumb"${thumbStyle}></div>
                    <div class="char-album-category-card-info">
                        <div class="char-album-category-card-name">${this._escapeHtml(cat.name)}</div>
                        <div class="char-album-category-card-count">${count} 张</div>
                    </div>
                </div>
            `;
        }).join('');
    },

    // ===== A3: 分类页 =====
    async openCategory(categoryId) {
        const cat = await AppDB.charAlbumCategories.get(categoryId);
        if (!cat) { alert('分类不存在'); return; }

        this.currentCategoryId = categoryId;
        this._currentCategory = cat;

        const titleEl = document.getElementById('char-album-category-title');
        if (titleEl) titleEl.textContent = cat.name;

        await this.renderImageGrid(categoryId);

        const page = document.getElementById('char-album-category');
        if (!page) return;
        page.classList.add('active');
        NavigationManager.push('char-album-category');
        vibrate();
    },
    hideCategory() {
        if (this._selectMode) {
            this._selectMode = false;
            this._selectedImageIds = new Set();
            this._updateSelectModeUI();
        }
        const page = document.getElementById('char-album-category');
        if (page) page.classList.remove('active');
        NavigationManager.pop();
        this.currentCategoryId = null;
        this._currentCategory = null;
    },

    async renderImageGrid(categoryId) {
        const grid = document.getElementById('char-album-image-grid');
        if (!grid) return;

        const images = await AppDB.charAlbumImages
            .where('categoryId').equals(categoryId)
            .toArray();
        // 按上传时间降序：最新加的图在前
        images.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));

        if (images.length === 0) {
            grid.innerHTML = '<div class="char-album-empty-state">还没有图片，点上方添加</div>';
            return;
        }

        grid.innerHTML = images.map(img => {
            const thumb = img.thumbnailData || img.imageData || img.url || '';
            const badge = `<span class="char-album-image-item-badge">${this._escapeHtml(img.description || '无描述')}</span>`;
            const selected = this._selectedImageIds.has(img.id);
            const onclickHandler = this._selectMode
                ? `CharAlbumManager.toggleImageSelection(${img.id})`
                : `CharAlbumManager.openImageDetail(${img.id})`;
            return `
                <div class="char-album-image-item${selected ? ' selected' : ''}" data-image-id="${img.id}" onclick="${onclickHandler}">
                    <img src="${thumb}" alt="${this._escapeHtml(img.description || '')}">
                    ${badge}
                    ${this._selectMode ? '<div class="char-album-image-select-mark"></div>' : ''}
                </div>
            `;
        }).join('');
    },

    // ===== A3: 创建/重命名分类 modal =====
    openCreateCategoryModal() {
        this._editingCategoryId = null;
        const titleEl = document.getElementById('char-album-create-cat-title');
        const inputEl = document.getElementById('char-album-create-cat-input');
        const modalEl = document.getElementById('char-album-create-category-modal');
        if (!titleEl || !inputEl || !modalEl) return;
        titleEl.textContent = '新建分类';
        inputEl.value = '';
        modalEl.style.display = 'flex';
        setTimeout(() => inputEl.focus(), 50);
    },
    openRenameCategoryModal(categoryId, categoryName) {
        this._editingCategoryId = categoryId;
        const titleEl = document.getElementById('char-album-create-cat-title');
        const inputEl = document.getElementById('char-album-create-cat-input');
        const modalEl = document.getElementById('char-album-create-category-modal');
        if (!titleEl || !inputEl || !modalEl) return;
        titleEl.textContent = '重命名分类';
        inputEl.value = categoryName || '';
        modalEl.style.display = 'flex';
        setTimeout(() => { inputEl.focus(); inputEl.select(); }, 50);
    },
    closeCreateCategoryModal() {
        const modal = document.getElementById('char-album-create-category-modal');
        if (modal) modal.style.display = 'none';
        this._editingCategoryId = null;
    },
    async confirmCreateCategory() {
        const inputEl = document.getElementById('char-album-create-cat-input');
        const name = (inputEl?.value || '').trim();
        if (!name) { alert('请输入分类名'); return; }
        if (name.length > 20) { alert('分类名最多 20 字'); return; }

        const contactId = this.currentContactId;
        if (!contactId) return;

        if (this._editingCategoryId) {
            // 重命名
            await AppDB.charAlbumCategories.update(this._editingCategoryId, { name });
            // 如果当前在分类页内（_currentCategory 指向该分类），更新标题
            if (this._currentCategory && this._currentCategory.id === this._editingCategoryId) {
                this._currentCategory.name = name;
                const titleEl = document.getElementById('char-album-category-title');
                if (titleEl) titleEl.textContent = name;
            }
        } else {
            // 新建
            const existing = await AppDB.charAlbumCategories
                .where('contactId').equals(contactId)
                .toArray();
            const maxSort = existing.reduce((m, c) => Math.max(m, c.sortOrder || 0), -1);
            await AppDB.charAlbumCategories.add({
                contactId,
                name,
                sortOrder: maxSort + 1,
                isDefault: false,
                createdAt: Date.now()
            });
        }

        this.closeCreateCategoryModal();
        await this.renderCategoryGrid();
        vibrate();
    },

    // ===== A3: 分类菜单（⋯）=====
    openCategoryMenu() {
        const cat = this._currentCategory;
        if (!cat) return;
        const modal = document.getElementById('char-album-category-menu-modal');
        if (!modal) return;
        // 默认分类只能多选删除，隐藏改名/删分类按钮
        const nonDefaultBtns = modal.querySelectorAll('.char-album-cat-non-default');
        nonDefaultBtns.forEach(b => { b.style.display = cat.isDefault ? 'none' : ''; });
        modal.style.display = 'flex';
    },
    closeCategoryMenuModal() {
        const modal = document.getElementById('char-album-category-menu-modal');
        if (modal) modal.style.display = 'none';
    },

    // ===== 多选模式（删除 / 识图 共用框架）=====
    enterSelectMode(action = 'delete') {
        this.closeCategoryMenuModal();
        if (!this.currentCategoryId) return;
        this._selectMode = true;
        this._selectModeAction = action;
        this._selectedImageIds = new Set();
        this._updateSelectModeUI();
        this.renderImageGrid(this.currentCategoryId);
    },
    enterRecognizeMode() {
        this.enterSelectMode('recognize');
    },
    exitSelectMode() {
        this._selectMode = false;
        this._selectedImageIds = new Set();
        this._updateSelectModeUI();
        if (this.currentCategoryId) {
            this.renderImageGrid(this.currentCategoryId);
        }
    },
    _updateSelectModeUI() {
        const menuBtn = document.getElementById('char-album-category-menu-btn');
        const actions = document.getElementById('char-album-select-actions');
        const deleteBtn = actions ? actions.querySelector('[data-action="delete"]') : null;
        const recognizeBtn = actions ? actions.querySelector('[data-action="recognize"]') : null;
        const title = document.getElementById('char-album-category-title');
        if (this._selectMode) {
            if (menuBtn) menuBtn.style.display = 'none';
            if (actions) actions.style.display = 'flex';
            // 按 action 切换主按钮（删除 / 识图）
            if (this._selectModeAction === 'recognize') {
                if (deleteBtn) deleteBtn.style.display = 'none';
                if (recognizeBtn) recognizeBtn.style.display = '';
            } else {
                if (deleteBtn) deleteBtn.style.display = '';
                if (recognizeBtn) recognizeBtn.style.display = 'none';
            }
            if (title) title.textContent = `已选 ${this._selectedImageIds.size} 张`;
        } else {
            if (menuBtn) menuBtn.style.display = '';
            if (actions) actions.style.display = 'none';
            if (title && this._currentCategory) title.textContent = this._currentCategory.name;
        }
    },
    toggleImageSelection(imageId) {
        if (this._selectedImageIds.has(imageId)) {
            this._selectedImageIds.delete(imageId);
        } else {
            this._selectedImageIds.add(imageId);
        }
        this._updateSelectModeUI();
        const item = document.querySelector(`.char-album-image-item[data-image-id="${imageId}"]`);
        if (item) {
            if (this._selectedImageIds.has(imageId)) item.classList.add('selected');
            else item.classList.remove('selected');
        }
    },
    async deleteSelectedImages() {
        if (this._selectedImageIds.size === 0) { alert('请先选择图片'); return; }
        if (!confirm(`确认删除 ${this._selectedImageIds.size} 张图片？删除后无法恢复。`)) return;

        const ids = [...this._selectedImageIds];
        try {
            await AppDB.charAlbumImages.bulkDelete(ids);
        } catch (e) {
            alert('删除失败: ' + e.message);
            return;
        }
        this.exitSelectMode();   // 内部触发 renderImageGrid 刷新
        vibrate();
    },

    // ===== 批量 AI 识图 =====
    async recognizeSelectedImages() {
        if (this._selectedImageIds.size === 0) { alert('请先选择图片'); return; }
        if (!confirm(`对选中的 ${this._selectedImageIds.size} 张图进行 AI 识图？已有描述将被覆盖。`)) return;
        const ids = [...this._selectedImageIds];
        const images = await AppDB.charAlbumImages.where('id').anyOf(ids).toArray();
        this.exitSelectMode();
        await this._aiRecognizeImages(images);
    },

    async recognizeAllImages() {
        this.closeCategoryMenuModal();
        if (!this.currentCategoryId) return;
        const all = await AppDB.charAlbumImages
            .where('categoryId').equals(this.currentCategoryId)
            .toArray();
        if (all.length === 0) { alert('本分类没有图片'); return; }
        if (!confirm(`对全部 ${all.length} 张图进行 AI 识图？已有描述将被覆盖。`)) return;
        await this._aiRecognizeImages(all);
    },

    // 识图 API 配置读取（用户配 → 主 API 兜底）
    async _getVisionApiConfig() {
        // 1. 本 char 专属
        if (this.currentContactId != null && typeof ImageGenManager !== 'undefined') {
            const cv = (await ImageGenManager.loadCharGen(this.currentContactId)).visionApi;
            if (cv && cv.url && cv.key && cv.model) return cv;
        }
        // 2. 全局识图 API（现有配置，作回退默认）
        const userCfg = await AppDB.appSettings.get('char_album_vision_api');
        const v = userCfg?.value || {};
        if (v.url && v.key && v.model) return v;
        // 3. 主 API 兜底
        const url = (await AppDB.appSettings.get('ai-api-url'))?.value;
        const key = (await AppDB.appSettings.get('ai-api-key'))?.value;
        const model = (await AppDB.appSettings.get('ai-model-name'))?.value;
        if (!url || !key || !model) return null;
        return { url, key, model };
    },

    // 构建识图 prompt（char 视角 + 完整人设 + 用户人设 + 长期记忆 + 世界书 + 上下文，按 char 聊天设置真实条数）
    async _buildVisionPrompt(contactId, categoryName, imageCount) {
        const contact = await AppDB.contacts.get(contactId);
        const persona = contact?.persona || {};

        // 按 char 聊天设置真实读取条数
        const ctxSettings = await AppDB.appSettings.get(`chat_settings_${contactId}`);
        const contextLimit = ctxSettings?.value?.contextLimit || 50;
        const memLimitRecord = await AppDB.appSettings.get('memory_inject_limit');
        const memoryInjectLimit = memLimitRecord?.value || 15;

        // 1. char 完整内核
        const d = persona.detailedBio || persona;
        const charName = d.name || persona.name || contact?.nickname || contact?.name || '未知';
        let aiInfo;
        if (persona.detailedBio && typeof persona.detailedBio === 'object') {
            aiInfo = `【你的真实内核信息】
真实姓名: ${charName}
性别: ${d.gender || '未知'}
年龄: ${d.age || '未知'}
生日: ${d.birthday || '未知'}
身份: ${d.identity || '未知'}
性格: ${d.personality || '未知'}
外观: ${d.appearance || '未知'}
沟通风格: ${d.communication_style || d.speaking_style || '未知'}
生活习惯: ${d.lifestyle || '未知'}
成长经历: ${d.background || '未知'}${d.nsfw_info ? '\nNSFW相关: ' + d.nsfw_info : ''}`;
        } else {
            aiInfo = `【你的真实内核信息】
真实姓名: ${charName}
人设描述: ${persona.bio || ''}`;
        }

        // 2. 用户人设
        const myPersonaRecord = await AppDB.appSettings.get('my_persona');
        const myPersona = myPersonaRecord?.value || {};
        const userName = myPersona.wechatNickname || myPersona.nickname || myPersona.name || '对方';
        let userInfo = `【对方(用户)信息】\n昵称: ${userName}`;
        if (myPersona.mode === 'detailed' || myPersona.detailedBio) {
            const ud = myPersona.detailedBio || myPersona;
            userInfo += `
真实姓名: ${ud.name || userName}
性别: ${ud.gender || '未知'}
年龄: ${ud.age || '未知'}
身份: ${ud.identity || '未知'}
性格: ${ud.personality || '未知'}
外观: ${ud.appearance || '未知'}
与你的关系: ${ud.relationship || d.relationship || '未设定'}`;
        } else if (myPersona.bio) {
            userInfo += `\n人设描述: ${myPersona.bio}`;
        }

        // 3. 长期记忆（只读，按用户设置 N 条）
        let memoryContent = '';
        try {
            const memCidStr = String(contactId);
            const memCidNum = typeof contactId === 'number' ? contactId : parseInt(contactId);
            const queries = [AppDB.memories.where('contactId').equals(memCidStr).toArray()];
            if (!isNaN(memCidNum)) queries.push(AppDB.memories.where('contactId').equals(memCidNum).toArray());
            const results = await Promise.all(queries);
            const memMap = new Map();
            results.flat().forEach(m => memMap.set(m.id, m));
            const all = Array.from(memMap.values());
            if (all.length > 0) {
                const sorted = all.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0)).slice(0, memoryInjectLimit);
                memoryContent = `\n\n【你与对方的长期记忆】\n` +
                    sorted.map(m => `[${m.date || ''}] ${m.summary || ''}`).join('\n');
            }
        } catch (e) { console.warn('[CharAlbum] 读记忆失败:', e); }

        // 4. 世界书
        let worldbookContent = '';
        try {
            if (window.MeetManager && window.WorldbookManager) {
                const idx = MeetManager.customPersonas.findIndex(p =>
                    p.contactId === contactId || p.wechatId === persona?.wechatId
                );
                if (idx !== -1) {
                    const wb = await WorldbookManager.getPersonaWorldbooksContent(idx, []) || '';
                    if (wb) worldbookContent = '\n\n【世界设定】\n' + wb;
                }
            }
        } catch (e) { console.warn('[CharAlbum] 读世界书失败:', e); }

        // 5. 上下文聊天（按 contextLimit 取）
        let chatContext = '';
        try {
            const msgs = await ChatDB.messages
                .where('contactId').equals(String(contactId))
                .sortBy('fullTimestamp');
            const recent = (msgs || [])
                .filter(m => !m.isDate && !['emoji', 'image', 'voice', 'redpacket', 'transfer', 'video'].includes(m.messageType))
                .slice(-contextLimit);
            if (recent.length > 0) {
                chatContext = `\n\n【最近对话】\n` + recent.map(m =>
                    `${m.type === 'sent' ? '对方' : '你'}: ${(m.content || '').toString().slice(0, 100)}`
                ).join('\n');
            }
        } catch (e) { console.warn('[CharAlbum] 读聊天失败:', e); }

        return `${aiInfo}

${userInfo}${memoryContent}${worldbookContent}${chatContext}

---

这些是你相册「${categoryName}」分类里的 ${imageCount} 张图片。请为每张图填写描述和关键词。

【输出格式】
- 严格 JSON，第一个字符是 \`{\`
- 不要 markdown 代码块（不要 \`\`\`json）
- 不要任何前后说明文字
- 必须可被 JSON.parse() 直接解析
- images 数组长度必须等于 ${imageCount}
- 数组顺序对应图片顺序（第 1 张图 → images[0]）
- 无法识别的图：description 写 "[无法识别]"，tags 为 []

JSON 结构:
{
  "images": [
    { "description": "...", "tags": [...] }
  ]
}`;
    },

    // 调 vision API（OpenAI 多模态 → buildApiBody 自动适配 OpenAI / Anthropic / Gemini）
    async _callVisionApi(images, prompt, config) {
        const userContent = [
            { type: 'text', text: prompt },
            ...images.map(img => ({
                type: 'image_url',
                image_url: { url: img.imageData || img.thumbnailData || img.url || '' }
            }))
        ];
        const messages = [{ role: 'user', content: userContent }];

        const provider = window.detectApiProvider(config.url);
        const apiUrl = window.buildApiEndpoint(config.url, provider);
        const headers = window.buildApiHeaders(config.key, provider);
        const body = window.buildApiBody(messages, config.model, 0.3, false, provider);

        const response = await window.callApiViaBridge(apiUrl, {
            method: 'POST',
            headers,
            mode: 'cors',
            body: JSON.stringify(body)
        });
        if (!response.ok) {
            const errorText = await response.text().catch(() => '');
            throw new Error(`API ${response.status}: ${errorText.slice(0, 200)}`);
        }
        const data = await response.json();
        if (data.error && !data.choices && !data.content) {
            throw new Error('API 错误: ' + (data.error.message || JSON.stringify(data.error)));
        }
        const text = window.parseApiResponse(data, provider) || '';

        // 容错解析 JSON
        let cleanText = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
        let parsed;
        try {
            parsed = JSON.parse(cleanText);
        } catch (e) {
            const m = cleanText.match(/\{[\s\S]*\}/);
            if (m) parsed = JSON.parse(m[0]);
            else throw new Error('返回格式错误: ' + cleanText.slice(0, 200));
        }
        return parsed.images || [];
    },

    // 核心：分批识图 + 进度 + 写库
    async _aiRecognizeImages(images) {
        const config = await this._getVisionApiConfig();
        if (!config) {
            alert('识图 API 未配置（相册设置 → 识图 API 配置），且主 API 也未配置');
            return;
        }

        const oldCategoryId = this.currentCategoryId;
        const cat = await AppDB.charAlbumCategories.get(oldCategoryId);
        const categoryName = cat?.name || '默认';

        const batchSize = this._BATCH_SIZE;
        let successCount = 0;
        let failCount = 0;

        this._showProgress(0, images.length);

        for (let i = 0; i < images.length; i += batchSize) {
            const batch = images.slice(i, i + batchSize);
            try {
                const prompt = await this._buildVisionPrompt(this.currentContactId, categoryName, batch.length);
                const results = await this._callVisionApi(batch, prompt, config);
                for (let j = 0; j < batch.length; j++) {
                    const result = results[j];
                    if (!result) { failCount++; continue; }
                    await AppDB.charAlbumImages.update(batch[j].id, {
                        description: result.description || '',
                        tags: Array.isArray(result.tags) ? result.tags : []
                    });
                    successCount++;
                }
            } catch (e) {
                console.error('[CharAlbum] 识图批次失败:', e);
                failCount += batch.length;
            }
            this._showProgress(Math.min(i + batchSize, images.length), images.length);
        }

        this._hideProgress();
        alert(`识图完成\n成功:${successCount} 张\n失败:${failCount} 张${failCount > 0 ? '\n(失败原因见控制台)' : ''}`);
        if (this.currentCategoryId === oldCategoryId) {
            await this.renderImageGrid(oldCategoryId);
        }
    },

    // 识图 API 配置 modal
    async openVisionApiModal() {
        const charGen = (typeof ImageGenManager !== 'undefined' && this.currentContactId != null)
            ? await ImageGenManager.loadCharGen(this.currentContactId) : {};
        const val = charGen.visionApi || {};
        const urlEl = document.getElementById('char-album-vision-url');
        const keyEl = document.getElementById('char-album-vision-key');
        const modelEl = document.getElementById('char-album-vision-model');
        if (urlEl) urlEl.value = val.url || '';
        if (keyEl) keyEl.value = val.key || '';
        if (modelEl) modelEl.value = val.model || '';
        const modal = document.getElementById('char-album-vision-api-modal');
        if (modal) modal.style.display = 'flex';
    },
    closeVisionApiModal() {
        const modal = document.getElementById('char-album-vision-api-modal');
        if (modal) modal.style.display = 'none';
    },
    async saveVisionApiConfig() {
        const url = (document.getElementById('char-album-vision-url')?.value || '').trim();
        const key = (document.getElementById('char-album-vision-key')?.value || '').trim();
        const model = (document.getElementById('char-album-vision-model')?.value || '').trim();
        // 本 char 专属：填了存 per-char；全部留空存 null（该 char 回退全局识图 / 主 API）
        const visionApi = (url || key || model) ? { url, key, model } : null;
        if (typeof ImageGenManager !== 'undefined') {
            await ImageGenManager.saveCharGen(this.currentContactId, { visionApi });
        }
        this.closeVisionApiModal();
        vibrate();
        alert('保存成功');
    },

    // ===== 拉取识图 API 模型列表 =====
    async fetchVisionModels() {
        let url = (document.getElementById('char-album-vision-url')?.value || '').trim();
        let key = (document.getElementById('char-album-vision-key')?.value || '').trim();
        // 留空字段时兜底主 API
        if (!url) url = (await AppDB.appSettings.get('ai-api-url'))?.value || '';
        if (!key) key = (await AppDB.appSettings.get('ai-api-key'))?.value || '';
        if (!url || !key) { alert('请先填写 URL 和 Key（或先在主 API 配置）'); return; }

        const btn = document.querySelector('.char-album-vision-fetch-btn');
        if (btn) { btn.disabled = true; btn.textContent = '拉取中...'; }
        try {
            const provider = window.detectApiProvider(url);
            const models = await window.fetchModelList(url, key, provider);
            if (!models || models.length === 0) {
                alert('未获取到模型，请检查 URL/Key');
                return;
            }
            const listEl = document.getElementById('char-album-vision-models-list');
            if (listEl) {
                listEl.innerHTML = '';   // 清空旧元素 + 旧 listeners 自动 GC
                models.forEach(m => {
                    const id = String(m.id || m);
                    const div = document.createElement('div');
                    div.className = 'char-album-vision-model-item';
                    div.textContent = id;     // textContent 自动 escape
                    div.addEventListener('click', () => this.selectVisionModel(id));
                    listEl.appendChild(div);
                });
            }
            const modal = document.getElementById('char-album-vision-models-modal');
            if (modal) modal.style.display = 'flex';
        } catch (e) {
            alert('拉取失败: ' + e.message);
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = '拉取'; }
        }
    },
    selectVisionModel(modelId) {
        const modelEl = document.getElementById('char-album-vision-model');
        if (modelEl) modelEl.value = modelId;
        this.closeVisionModelsModal();
    },
    closeVisionModelsModal() {
        const modal = document.getElementById('char-album-vision-models-modal');
        if (modal) modal.style.display = 'none';
    },

    // ===== 让 char 自己整理相册 =====
    async openOrganizeConfirm() {
        const contactId = MemoryManager.currentContactId;
        if (!contactId) { alert('未选择联系人'); return; }

        const all = await AppDB.charAlbumImages.where('contactId').equals(contactId).toArray();
        if (all.length === 0) { alert('相册没有图片'); return; }

        const cats = await this.loadCategories(contactId);
        const withDesc = all.filter(img =>
            (img.description && img.description.trim()) ||
            (Array.isArray(img.tags) && img.tags.length > 0)
        );
        const skipped = all.length - withDesc.length;

        const defaultCat = cats.find(c => c.isDefault);
        const defaultWithDesc = defaultCat
            ? withDesc.filter(img => img.categoryId === defaultCat.id)
            : [];

        const stats = document.getElementById('char-album-organize-stats');
        if (stats) {
            stats.textContent = `共 ${all.length} 张图${skipped > 0 ? `，${skipped} 张无描述将跳过` : ''}`;
        }

        const btnFull = document.getElementById('char-album-organize-btn-full');
        const btnDefault = document.getElementById('char-album-organize-btn-default');
        if (btnFull) {
            btnFull.textContent = `整理全部 (${withDesc.length} 张)`;
            btnFull.disabled = withDesc.length === 0;
        }
        if (btnDefault) {
            btnDefault.textContent = `仅整理"默认"分类 (${defaultWithDesc.length} 张)`;
            btnDefault.disabled = defaultWithDesc.length === 0;
        }

        this._organizeStatsCache = { withDesc, defaultWithDesc, cats };

        const modal = document.getElementById('char-album-organize-confirm-modal');
        if (modal) modal.style.display = 'flex';
    },
    closeOrganizeConfirmModal() {
        const modal = document.getElementById('char-album-organize-confirm-modal');
        if (modal) modal.style.display = 'none';
        this._organizeStatsCache = null;
    },
    async startOrganize(mode) {
        const cache = this._organizeStatsCache;
        if (!cache) { alert('未加载数据'); return; }
        this._organizeStatsCache = null;
        const modal = document.getElementById('char-album-organize-confirm-modal');
        if (modal) modal.style.display = 'none';

        const config = await this._getVisionApiConfig();
        if (!config) {
            alert('API 未配置（相册设置 → 识图 API 配置），且主 API 也未配置');
            return;
        }

        const targetImages = mode === 'full' ? cache.withDesc : cache.defaultWithDesc;
        if (targetImages.length === 0) { alert('没有可整理的图片'); return; }

        const contactId = this.currentContactId;
        if (!contactId) return;

        // 进度浮层 - "char 思考中..."
        const overlay = document.getElementById('char-album-progress-overlay');
        const textEl = document.getElementById('char-album-progress-text');
        if (overlay && textEl) {
            textEl.textContent = 'char 思考中...';
            overlay.style.display = 'block';
        }

        try {
            const prompt = await this._buildOrganizePrompt(targetImages, cache.cats, contactId);
            const result = await this._callOrganizeApi(prompt, config);

            if (!result || !Array.isArray(result.assignments)) {
                throw new Error('AI 返回格式错误（无 assignments 数组）');
            }

            let newCats = Array.isArray(result.newCategories) ? result.newCategories : [];
            newCats = newCats.map(n => String(n || '').trim()).filter(n => n);
            if (newCats.length > 5) newCats = newCats.slice(0, 5);

            this._pendingOrganize = {
                mode,
                newCategories: newCats,
                assignments: result.assignments,
                images: targetImages,
                categories: cache.cats,
                contactId
            };
            this._renderOrganizePreview();
        } catch (e) {
            alert('整理失败: ' + e.message);
        } finally {
            if (overlay) overlay.style.display = 'none';
        }
    },
    async _buildOrganizePrompt(images, categories, contactId) {
        const contact = await AppDB.contacts.get(contactId);
        const persona = contact?.persona || {};

        // 按 char 聊天设置真实读取条数
        const ctxSettings = await AppDB.appSettings.get(`chat_settings_${contactId}`);
        const contextLimit = ctxSettings?.value?.contextLimit || 50;
        const memLimitRecord = await AppDB.appSettings.get('memory_inject_limit');
        const memoryInjectLimit = memLimitRecord?.value || 15;

        // 1. char 完整内核
        const d = persona.detailedBio || persona;
        const charName = d.name || persona.name || contact?.nickname || contact?.name || '未知';
        let aiInfo;
        if (persona.detailedBio && typeof persona.detailedBio === 'object') {
            aiInfo = `【你的真实内核信息】
真实姓名: ${charName}
性别: ${d.gender || '未知'}
年龄: ${d.age || '未知'}
身份: ${d.identity || '未知'}
性格: ${d.personality || '未知'}
外观: ${d.appearance || '未知'}
沟通风格: ${d.communication_style || d.speaking_style || '未知'}
生活习惯: ${d.lifestyle || '未知'}
成长经历: ${d.background || '未知'}`;
        } else {
            aiInfo = `【你的真实内核信息】
真实姓名: ${charName}
人设描述: ${persona.bio || ''}`;
        }

        // 2. 用户人设
        const myPersonaRecord = await AppDB.appSettings.get('my_persona');
        const myPersona = myPersonaRecord?.value || {};
        const userName = myPersona.wechatNickname || myPersona.nickname || myPersona.name || '对方';
        let userInfo = `【对方(用户)信息】\n昵称: ${userName}`;
        if (myPersona.mode === 'detailed' || myPersona.detailedBio) {
            const ud = myPersona.detailedBio || myPersona;
            userInfo += `
真实姓名: ${ud.name || userName}
性别: ${ud.gender || '未知'}
身份: ${ud.identity || '未知'}
性格: ${ud.personality || '未知'}
与你的关系: ${ud.relationship || d.relationship || '未设定'}`;
        } else if (myPersona.bio) {
            userInfo += `\n人设描述: ${myPersona.bio}`;
        }

        // 3. 长期记忆（只读）
        let memoryContent = '';
        try {
            const memCidStr = String(contactId);
            const memCidNum = typeof contactId === 'number' ? contactId : parseInt(contactId);
            const queries = [AppDB.memories.where('contactId').equals(memCidStr).toArray()];
            if (!isNaN(memCidNum)) queries.push(AppDB.memories.where('contactId').equals(memCidNum).toArray());
            const results = await Promise.all(queries);
            const memMap = new Map();
            results.flat().forEach(m => memMap.set(m.id, m));
            const all = Array.from(memMap.values());
            if (all.length > 0) {
                const sorted = all.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0)).slice(0, memoryInjectLimit);
                memoryContent = `\n\n【你与对方的长期记忆】\n` +
                    sorted.map(m => `[${m.date || ''}] ${m.summary || ''}`).join('\n');
            }
        } catch (e) { console.warn('[CharAlbum] 读记忆失败:', e); }

        // 4. 世界书
        let worldbookContent = '';
        try {
            if (window.MeetManager && window.WorldbookManager) {
                const idx = MeetManager.customPersonas.findIndex(p =>
                    p.contactId === contactId || p.wechatId === persona?.wechatId
                );
                if (idx !== -1) {
                    const wb = await WorldbookManager.getPersonaWorldbooksContent(idx, []) || '';
                    if (wb) worldbookContent = '\n\n【世界设定】\n' + wb;
                }
            }
        } catch (e) { console.warn('[CharAlbum] 读世界书失败:', e); }

        // 5. 上下文聊天
        let chatContext = '';
        try {
            const msgs = await ChatDB.messages
                .where('contactId').equals(String(contactId))
                .sortBy('fullTimestamp');
            const recent = (msgs || [])
                .filter(m => !m.isDate && !['emoji', 'image', 'voice', 'redpacket', 'transfer', 'video'].includes(m.messageType))
                .slice(-contextLimit);
            if (recent.length > 0) {
                chatContext = `\n\n【最近对话】\n` + recent.map(m =>
                    `${m.type === 'sent' ? '对方' : '你'}: ${(m.content || '').toString().slice(0, 100)}`
                ).join('\n');
            }
        } catch (e) { console.warn('[CharAlbum] 读聊天失败:', e); }

        // 现有分类
        const catList = categories.map(c => {
            const cnt = images.filter(img => img.categoryId === c.id).length;
            return `- "${c.name}" (${cnt} 张图)${c.isDefault ? '（默认）' : ''}`;
        }).join('\n');

        // 待整理图片（用 JSON.stringify 防特殊字符）
        const imageList = images.map(img => {
            const desc = (img.description || '').slice(0, 100);
            const tags = Array.isArray(img.tags) ? img.tags : [];
            return `- id=${img.id}: ${JSON.stringify({ description: desc, tags })}`;
        }).join('\n');

        return `${aiInfo}

${userInfo}${memoryContent}${worldbookContent}${chatContext}

---

【任务】
这是你相册的所有图片。请你以主人翁视角，整理这些图到合适的分类。

【现有分类】
${catList}

【待整理图片】（共 ${images.length} 张）
${imageList}

【约束】
- 可以新建分类，最多 5 个
- 每张图归属必须是「现有分类名 ∪ newCategories」之一
- assignments 数组长度必须等于待整理图片数（${images.length}）
- newCategories 最多 5 个

【输出格式 - 必须严格遵守】
- 第一个字符是 \`{\`
- 不要 markdown 代码块（不要 \`\`\`json）
- 不要任何前后说明文字
- 必须可被 JSON.parse() 直接解析

JSON 结构:
{
  "newCategories": ["新分类名1", "新分类名2"],
  "assignments": [
    {"imageId": 1, "category": "分类名"},
    {"imageId": 2, "category": "分类名"}
  ]
}`;
    },
    async _callOrganizeApi(prompt, config) {
        const messages = [{ role: 'user', content: prompt }];

        const provider = window.detectApiProvider(config.url);
        const apiUrl = window.buildApiEndpoint(config.url, provider);
        const headers = window.buildApiHeaders(config.key, provider);
        const body = window.buildApiBody(messages, config.model, 0.3, false, provider, 16000);

        const response = await window.callApiViaBridge(apiUrl, {
            method: 'POST',
            headers,
            mode: 'cors',
            body: JSON.stringify(body)
        });
        if (!response.ok) {
            const errorText = await response.text().catch(() => '');
            throw new Error(`API ${response.status}: ${errorText.slice(0, 200)}`);
        }
        const data = await response.json();
        if (data.error && !data.choices && !data.content) {
            throw new Error('API 错误: ' + (data.error.message || JSON.stringify(data.error)));
        }
        const text = window.parseApiResponse(data, provider) || '';

        let cleanText = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
        let parsed;
        try {
            parsed = JSON.parse(cleanText);
        } catch (e) {
            const m = cleanText.match(/\{[\s\S]*\}/);
            if (m) parsed = JSON.parse(m[0]);
            else throw new Error('返回格式错误: ' + cleanText.slice(0, 200));
        }
        return parsed;
    },
    _renderOrganizePreview() {
        const pending = this._pendingOrganize;
        if (!pending) return;

        const newCatsEl = document.getElementById('char-album-organize-new-cats');
        if (newCatsEl) {
            if (pending.newCategories.length > 0) {
                newCatsEl.textContent = '新建分类：' + pending.newCategories.join('、');
                newCatsEl.style.display = '';
            } else {
                newCatsEl.style.display = 'none';
            }
        }

        const imgById = new Map();
        pending.images.forEach(img => imgById.set(img.id, img));

        const listEl = document.getElementById('char-album-organize-list');
        if (listEl) {
            listEl.innerHTML = '';
            pending.assignments.forEach(a => {
                const img = imgById.get(a.imageId);
                if (!img) return;
                const fromCat = pending.categories.find(c => c.id === img.categoryId);
                const fromName = fromCat?.name || '未知';
                const toName = String(a.category || '').trim();
                if (!toName) return;
                const changed = fromName !== toName;

                const div = document.createElement('div');
                div.className = 'char-album-organize-item' + (changed ? '' : ' unchanged');

                const thumb = img.thumbnailData || img.imageData || img.url || '';
                const thumbDiv = document.createElement('div');
                thumbDiv.className = 'char-album-organize-thumb';
                if (thumb) {
                    const imgEl = document.createElement('img');
                    imgEl.src = thumb;
                    thumbDiv.appendChild(imgEl);
                }

                const infoDiv = document.createElement('div');
                infoDiv.className = 'char-album-organize-info';

                const descDiv = document.createElement('div');
                descDiv.className = 'char-album-organize-desc';
                descDiv.textContent = (img.description || '(无描述)').slice(0, 30);

                const arrowDiv = document.createElement('div');
                arrowDiv.className = 'char-album-organize-arrow';
                arrowDiv.textContent = changed ? `${fromName} → ${toName}` : `${fromName}（未变）`;

                infoDiv.appendChild(descDiv);
                infoDiv.appendChild(arrowDiv);
                div.appendChild(thumbDiv);
                div.appendChild(infoDiv);
                listEl.appendChild(div);
            });
        }

        const modal = document.getElementById('char-album-organize-preview-modal');
        if (modal) modal.style.display = 'flex';
    },
    closeOrganizePreviewModal() {
        const modal = document.getElementById('char-album-organize-preview-modal');
        if (modal) modal.style.display = 'none';
        this._pendingOrganize = null;
    },
    async applyOrganize() {
        const pending = this._pendingOrganize;
        if (!pending) return;
        const { newCategories, assignments, images, categories, contactId } = pending;

        const existingNames = new Map();
        categories.forEach(c => existingNames.set(c.name, c.id));

        const toCreate = [];
        newCategories.forEach(name => {
            if (!existingNames.has(name) && !toCreate.includes(name)) {
                toCreate.push(name);
            }
        });

        try {
            await AppDB.transaction('rw', AppDB.charAlbumCategories, AppDB.charAlbumImages, async () => {
                if (toCreate.length > 0) {
                    const existing = await AppDB.charAlbumCategories
                        .where('contactId').equals(contactId)
                        .toArray();
                    let maxSort = existing.reduce((m, c) => Math.max(m, c.sortOrder || 0), -1);
                    for (const name of toCreate) {
                        const newId = await AppDB.charAlbumCategories.add({
                            contactId,
                            name,
                            sortOrder: ++maxSort,
                            isDefault: false,
                            createdAt: Date.now()
                        });
                        existingNames.set(name, newId);
                    }
                }

                const imgById = new Map();
                images.forEach(img => imgById.set(img.id, img));

                for (const a of assignments) {
                    const img = imgById.get(a.imageId);
                    if (!img) continue;
                    const toName = String(a.category || '').trim();
                    if (!toName) continue;
                    const targetCatId = existingNames.get(toName);
                    if (!targetCatId) continue;
                    if (targetCatId === img.categoryId) continue;
                    await AppDB.charAlbumImages.update(a.imageId, { categoryId: targetCatId });
                }
            });
        } catch (e) {
            alert('应用失败（已回滚）: ' + e.message);
            return;
        }

        this.closeOrganizePreviewModal();
        vibrate();
        alert('整理完成');
        try { await this.renderCategoryGrid(); } catch (e) {}
    },

    openRenameCategoryFromMenu() {
        const cat = this._currentCategory;
        this.closeCategoryMenuModal();
        if (!cat) return;
        this.openRenameCategoryModal(cat.id, cat.name);
    },
    openDeleteCategoryFromMenu() {
        const cat = this._currentCategory;
        this.closeCategoryMenuModal();
        if (!cat || cat.isDefault) return;
        this.openDeleteCategoryConfirm();
    },

    // ===== A3: 删除分类三选 =====
    openDeleteCategoryConfirm() {
        const cat = this._currentCategory;
        if (!cat || cat.isDefault) return;
        const modal = document.getElementById('char-album-delete-category-modal');
        if (!modal) return;
        const titleEl = modal.querySelector('h3');
        if (titleEl) titleEl.textContent = `删除「${cat.name}」分类？`;
        modal.style.display = 'flex';
    },
    closeDeleteCategoryModal() {
        const modal = document.getElementById('char-album-delete-category-modal');
        if (modal) modal.style.display = 'none';
    },
    async deleteCategoryWithImages() {
        const cat = this._currentCategory;
        if (!cat || cat.isDefault) return;
        await AppDB.charAlbumImages.where('categoryId').equals(cat.id).delete();
        await AppDB.charAlbumCategories.delete(cat.id);

        this.closeDeleteCategoryModal();
        this.hideCategory();
        await this.renderCategoryGrid();
        vibrate();
    },
    async deleteCategoryMoveImages() {
        const cat = this._currentCategory;
        if (!cat || cat.isDefault) return;
        const all = await AppDB.charAlbumCategories
            .where('contactId').equals(this.currentContactId)
            .toArray();
        const defaultCat = all.find(c => c.isDefault);
        if (!defaultCat) { alert('找不到默认分类'); return; }
        await AppDB.charAlbumImages
            .where('categoryId').equals(cat.id)
            .modify({ categoryId: defaultCat.id });
        await AppDB.charAlbumCategories.delete(cat.id);

        this.closeDeleteCategoryModal();
        this.hideCategory();
        await this.renderCategoryGrid();
        vibrate();
    },

    // ===== A5: 图片详情页实装 =====
    async openImageDetail(imageId) {
        const img = await AppDB.charAlbumImages.get(imageId);
        if (!img) { alert('图片不存在'); return; }

        this.currentImageId = imageId;
        this._currentImage = img;

        // 大图：优先 imageData（高清），fallback url（外链）
        const previewSrc = img.imageData || img.url || '';
        const previewEl = document.getElementById('char-album-img-preview');
        if (previewEl) previewEl.src = previewSrc;

        // 描述
        const descEl = document.getElementById('char-album-img-desc');
        if (descEl) descEl.value = img.description || '';

        // 信息行（textContent 自动转义）
        const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
        setText('char-album-img-source', this._sourceLabel(img.source));
        if (img.source === 'url') {
            const u = img.url || '';
            setText('char-album-img-file', u.length > 60 ? u.slice(0, 60) + '...' : (u || '-'));
        } else {
            const name = img.fileName || '-';
            const size = this._formatFileSize(img.fileSize);
            setText('char-album-img-file', `${name} (${size})`);
        }
        setText('char-album-img-time', this._formatTime(img.addedAt));

        const page = document.getElementById('char-album-image-detail');
        if (!page) return;
        page.classList.add('active');
        NavigationManager.push('char-album-image-detail');
        vibrate();
    },
    hideImageDetail() {
        const page = document.getElementById('char-album-image-detail');
        if (page) page.classList.remove('active');
        NavigationManager.pop();
        this.currentImageId = null;
        this._currentImage = null;
    },

    // ===== A5: 设置页实装 =====
    async openSettings() {
        if (!this.currentContactId) { alert('未选择联系人'); return; }

        // 加载生图配置（全局 + 本 char）
        await this._loadImageGenSettings();

        const page = document.getElementById('char-album-settings');
        if (!page) return;
        page.classList.add('active');
        NavigationManager.push('char-album-settings');
        vibrate();
    },
    hideSettings() {
        const page = document.getElementById('char-album-settings');
        if (page) page.classList.remove('active');
        NavigationManager.pop();
    },

    // ========== 生图配置 IO（聚合在相册设置页）==========

    async _loadImageGenSettings() {
        if (typeof ImageGenManager === 'undefined') return;
        try {
            const charGen = await ImageGenManager.loadCharGen(this.currentContactId);
            const userFace = charGen.userFace || '';
            const userPortrait = charGen.userPortrait || '';

            const tierSel = document.getElementById('char-album-imagegen-tier');
            const userVirtualTierSel = document.getElementById('char-album-imagegen-user-virtual-tier');
            const disableAlbumToggle = document.getElementById('char-album-imagegen-disable-album');
            const dailyLimitInput = document.getElementById('char-album-imagegen-daily-limit');
            const userFacePreview = document.getElementById('char-album-imagegen-user-face-preview');
            const userPortraitTA = document.getElementById('char-album-imagegen-user-portrait');
            const charFacePreview = document.getElementById('char-album-imagegen-char-face-preview');
            const charPortraitTA = document.getElementById('char-album-imagegen-char-portrait');
            const lifeTA = document.getElementById('char-album-imagegen-life');

            if (tierSel) tierSel.value = charGen.charTier || 'off';
            if (userVirtualTierSel) userVirtualTierSel.value = charGen.userVirtualTier || 'off';
            if (disableAlbumToggle) disableAlbumToggle.checked = !!charGen.disableAlbumImage;
            if (dailyLimitInput) dailyLimitInput.value = charGen.dailyLimit || 0;
            if (userPortraitTA) userPortraitTA.value = userPortrait || '';
            if (charPortraitTA) charPortraitTA.value = charGen.portraitPrompt || '';
            if (lifeTA) lifeTA.value = charGen.lifePrompt || '';
            if (userFacePreview) {
                if (userFace) {
                    userFacePreview.innerHTML = `<img src="${userFace}" style="width:100%;height:100%;object-fit:cover;">`;
                } else {
                    userFacePreview.innerHTML = '<span>未设置</span>';
                }
            }
            if (charFacePreview) {
                if (charGen.face) {
                    charFacePreview.innerHTML = `<img src="${charGen.face}" style="width:100%;height:100%;object-fit:cover;">`;
                } else {
                    charFacePreview.innerHTML = '<span>未设置</span>';
                }
            }
        } catch (e) {
            console.warn('[CharAlbum] 加载生图配置失败:', e);
        }
    },

    // ----- 生图 API modal（仿主 API 面板：URL + Key → 模型 dropdown（默认隐藏，测试后显示）→ 三按钮）-----
    async openImageGenApiModal() {
        if (typeof ImageGenManager === 'undefined') { alert('ImageGenManager 未加载'); return; }
        const charGen = await ImageGenManager.loadCharGen(this.currentContactId);
        const cfg = charGen.imageGenApi || {};
        const urlInput = document.getElementById('char-album-imagegen-api-url');
        const keyInput = document.getElementById('char-album-imagegen-api-key');
        const modelSel = document.getElementById('char-album-imagegen-model');
        const modelContainer = document.getElementById('char-album-imagegen-model-container');
        const statusEl = document.getElementById('char-album-imagegen-test-status');
        if (urlInput) urlInput.value = cfg.baseUrl || '';
        if (keyInput) keyInput.value = cfg.apiKey || '';
        // 已保存的模型：作为唯一选项预填 dropdown 并显示 container（用户可重新测试拉取覆盖）
        if (modelSel) {
            modelSel.innerHTML = '';
            if (cfg.model) {
                const opt = document.createElement('option');
                opt.value = cfg.model;
                opt.textContent = cfg.model;
                modelSel.appendChild(opt);
                modelSel.value = cfg.model;
            } else {
                const opt = document.createElement('option');
                opt.value = '';
                opt.textContent = '请先测试连接以获取模型列表';
                modelSel.appendChild(opt);
            }
        }
        if (modelContainer) modelContainer.style.display = cfg.model ? 'block' : 'none';
        if (statusEl) { statusEl.textContent = ''; statusEl.style.color = '#999'; }
        const modal = document.getElementById('char-album-imagegen-api-modal');
        if (modal) modal.style.display = 'flex';
    },
    closeImageGenApiModal() {
        const modal = document.getElementById('char-album-imagegen-api-modal');
        if (modal) modal.style.display = 'none';
    },
    async saveImageGenApiConfig() {
        if (typeof ImageGenManager === 'undefined') return;
        try {
            const baseUrl = document.getElementById('char-album-imagegen-api-url')?.value?.trim() || '';
            const apiKey = document.getElementById('char-album-imagegen-api-key')?.value?.trim() || '';
            const model = document.getElementById('char-album-imagegen-model')?.value || '';

            // 本 char 专属：填了存 per-char；全部留空则存 null（该 char 回退全局生图 API / 主 API）
            const imageGenApi = (baseUrl || apiKey || model) ? { baseUrl, apiKey, model } : null;
            await ImageGenManager.saveCharGen(this.currentContactId, { imageGenApi });
            this.closeImageGenApiModal();
            vibrate();
            this._setImageGenStatus('✓ API 配置已保存', '#888');
        } catch (e) {
            alert('保存失败: ' + (e.message || e));
        }
    },

    // 取当前 modal URL/Key（留空时回退主 API）
    async _resolveImageGenUrlKey() {
        let url = (document.getElementById('char-album-imagegen-api-url')?.value || '').trim();
        let key = (document.getElementById('char-album-imagegen-api-key')?.value || '').trim();
        if (!url) url = (await AppDB.appSettings.get('ai-api-url'))?.value || '';
        if (!key) key = (await AppDB.appSettings.get('ai-api-key'))?.value || '';
        return { url, key };
    },

    // 测试连接 = 调 /v1/models 拉模型列表 + 填 dropdown（仿主 API"测试连接"行为）
    // 实际生图能力验证留到第一次使用时（rate limit/cost 顾虑）
    async testImageGenConnection() {
        const statusEl = document.getElementById('char-album-imagegen-test-status');
        const btn = document.getElementById('char-album-imagegen-test-btn');
        const modelSel = document.getElementById('char-album-imagegen-model');
        const { url, key } = await this._resolveImageGenUrlKey();

        if (!url || !key) {
            if (statusEl) { statusEl.textContent = '✗ 请先填 URL / Key（或先配置主 API）'; statusEl.style.color = '#d33'; }
            return;
        }
        if (statusEl) { statusEl.textContent = '测试中…'; statusEl.style.color = '#999'; }
        if (btn) { btn.disabled = true; }

        try {
            const provider = window.detectApiProvider(url);
            const models = await window.fetchModelList(url, key, provider);
            if (!models || models.length === 0) {
                if (statusEl) { statusEl.textContent = '✗ 未获取到任何模型，请检查 URL/Key'; statusEl.style.color = '#d33'; }
                return;
            }

            // 填充 dropdown：保留旧选中作为优先项（若仍在新列表里）
            const oldVal = modelSel ? modelSel.value : '';
            if (modelSel) {
                modelSel.innerHTML = '';
                models.forEach(m => {
                    const id = String(m.id || m);
                    const opt = document.createElement('option');
                    opt.value = id;
                    opt.textContent = id;
                    modelSel.appendChild(opt);
                });
                if (oldVal && Array.from(modelSel.options).some(o => o.value === oldVal)) {
                    modelSel.value = oldVal;
                }
            }
            // 显示 model-container（包含 label + dropdown + hint）
            const modelContainer = document.getElementById('char-album-imagegen-model-container');
            if (modelContainer) modelContainer.style.display = 'block';
            if (statusEl) {
                statusEl.textContent = `✓ 连接成功，获取到 ${models.length} 个模型，请在下方选择`;
                statusEl.style.color = '#888';
            }
            vibrate();
        } catch (e) {
            if (statusEl) {
                statusEl.textContent = '✗ ' + (e.message || e);
                statusEl.style.color = '#d33';
            }
        } finally {
            if (btn) { btn.disabled = false; }
        }
    },

    // ----- User face 锚点（全局）-----
    uploadImageGenUserFace() {
        const input = document.getElementById('char-album-imagegen-user-face-input');
        if (!input) return;
        input.value = '';
        input.onchange = async (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file) return;
            try {
                const dataUrl = await compressImageFile(file, 800, 0.85);
                if (typeof ImageGenManager !== 'undefined') {
                    await ImageGenManager.saveCharGen(this.currentContactId, { userFace: dataUrl });
                }
                const preview = document.getElementById('char-album-imagegen-user-face-preview');
                if (preview) preview.innerHTML = `<img src="${dataUrl}" style="width:100%;height:100%;object-fit:cover;">`;
                this._setImageGenStatus('✓ User face 已保存', '#888');
            } catch (err) {
                alert('上传失败: ' + (err.message || err));
            }
        };
        input.click();
    },
    async clearImageGenUserFace() {
        if (!confirm('确认清除 User face 锚点？')) return;
        if (typeof ImageGenManager !== 'undefined') await ImageGenManager.saveCharGen(this.currentContactId, { userFace: '' });
        const preview = document.getElementById('char-album-imagegen-user-face-preview');
        if (preview) preview.innerHTML = '<span>未设置</span>';
        this._setImageGenStatus('✓ User face 已清除', '#888');
    },

    // ----- Char face 锚点（本 char）-----
    uploadImageGenCharFace() {
        const input = document.getElementById('char-album-imagegen-char-face-input');
        if (!input) return;
        input.value = '';
        input.onchange = async (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file) return;
            try {
                const dataUrl = await compressImageFile(file, 800, 0.85);
                if (typeof ImageGenManager !== 'undefined') {
                    await ImageGenManager.saveCharGen(this.currentContactId, { face: dataUrl });
                }
                const preview = document.getElementById('char-album-imagegen-char-face-preview');
                if (preview) preview.innerHTML = `<img src="${dataUrl}" style="width:100%;height:100%;object-fit:cover;">`;
                this._setImageGenStatus('✓ Char face 已保存', '#888');
            } catch (err) {
                alert('上传失败: ' + (err.message || err));
            }
        };
        input.click();
    },
    async clearImageGenCharFace() {
        if (!confirm('确认清除本 char 的 face 锚点？')) return;
        if (typeof ImageGenManager !== 'undefined') {
            await ImageGenManager.saveCharGen(this.currentContactId, { face: '' });
        }
        const preview = document.getElementById('char-album-imagegen-char-face-preview');
        if (preview) preview.innerHTML = '<span>未设置</span>';
        this._setImageGenStatus('✓ Char face 已清除', '#888');
    },

    // ----- ✨ AI 写 prompt 模板（统一 helper + 3 个入口）-----
    async _aiWritePrompt(type, targetTextareaId, label) {
        if (typeof AIPromptWriterManager === 'undefined') {
            alert('AIPromptWriterManager 未加载');
            return;
        }
        const userInput = prompt(`描述你想要的${label}风格（中文，例：写实质感，电影感光影）：`);
        if (!userInput || !userInput.trim()) return;
        const ta = document.getElementById(targetTextareaId);
        if (!ta) return;
        const oldVal = ta.value;
        ta.value = '生成中…';
        ta.disabled = true;
        try {
            const template = await AIPromptWriterManager.writeTemplate(type, userInput.trim());
            ta.value = template;
        } catch (err) {
            ta.value = oldVal;
            alert('AI 写模板失败: ' + (err.message || err));
        } finally {
            ta.disabled = false;
        }
    },
    aiWriteImageGenUserPortrait() {
        return this._aiWritePrompt('portrait', 'char-album-imagegen-user-portrait', 'User 肖像');
    },
    aiWriteImageGenCharPortrait() {
        return this._aiWritePrompt('portrait', 'char-album-imagegen-char-portrait', 'Char 肖像');
    },
    aiWriteImageGenLife() {
        return this._aiWritePrompt('life', 'char-album-imagegen-life', '生活照');
    },

    // ----- 广播本 char 的生活照 prompt 到所有 char -----
    async broadcastImageGenLife() {
        const ta = document.getElementById('char-album-imagegen-life');
        const lifePrompt = ta?.value || '';
        if (!confirm('确认把当前生活照 prompt 广播给所有 char？这会覆盖每个 char 的同名字段。')) return;
        if (typeof ImageGenManager === 'undefined') return;
        try {
            const count = await ImageGenManager.broadcastLifePrompt(this.currentContactId, lifePrompt);
            this._setImageGenStatus(`✓ 已广播给 ${count} 个 char`, '#888');
            vibrate();
        } catch (e) {
            alert('广播失败: ' + (e.message || e));
        }
    },

    // ----- 保存生图配置（统一 save 按钮：tier / 上限 / user虚拟图 / user肖像 / char肖像 / 生活照）-----
    async saveImageGenAll() {
        if (typeof ImageGenManager === 'undefined') return;
        try {
            const charTier = document.getElementById('char-album-imagegen-tier')?.value || 'off';
            const userVirtualTier = document.getElementById('char-album-imagegen-user-virtual-tier')?.value || 'off';
            const disableAlbumImage = !!document.getElementById('char-album-imagegen-disable-album')?.checked;
            const dailyLimit = parseInt(document.getElementById('char-album-imagegen-daily-limit')?.value) || 0;
            const userPortrait = document.getElementById('char-album-imagegen-user-portrait')?.value || '';
            const charPortrait = document.getElementById('char-album-imagegen-char-portrait')?.value || '';
            const lifePrompt = document.getElementById('char-album-imagegen-life')?.value || '';

            await ImageGenManager.saveCharGen(this.currentContactId, {
                portraitPrompt: charPortrait,
                lifePrompt: lifePrompt,
                disableAlbumImage: disableAlbumImage,
                charTier: charTier,
                userVirtualTier: userVirtualTier,
                dailyLimit: dailyLimit,
                userPortrait: userPortrait
            });
            this._setImageGenStatus('✓ 生图配置已保存', '#888');
            vibrate();
        } catch (e) {
            this._setImageGenStatus('✗ 保存失败: ' + (e.message || e), '#d33');
        }
    },

    // ----- status 反馈 -----
    _setImageGenStatus(text, color) {
        const el = document.getElementById('char-album-imagegen-status');
        if (!el) return;
        el.textContent = text;
        el.style.color = color || '#999';
        // 3 秒后淡出
        if (this._imagegenStatusTimer) clearTimeout(this._imagegenStatusTimer);
        this._imagegenStatusTimer = setTimeout(() => {
            if (el) el.textContent = '';
        }, 3000);
    },

    // ===== A4: 上传图片实装 =====
    openUploadOptions() {
        if (!this.currentCategoryId) { alert('请先进入一个分类'); return; }
        const modal = document.getElementById('char-album-upload-options-modal');
        if (modal) modal.style.display = 'flex';
    },
    closeUploadOptionsModal() {
        const modal = document.getElementById('char-album-upload-options-modal');
        if (modal) modal.style.display = 'none';
    },

    // 本地上传：触发系统 file picker
    triggerLocalUpload() {
        this.closeUploadOptionsModal();
        const input = document.getElementById('char-album-file-input');
        if (!input) return;
        input.value = '';   // 清空上次选择，避免相同文件不触发 onchange
        input.onchange = (e) => this.handleFileSelect(e);
        input.click();
    },

    // 文件选择回调（批量串行处理）
    async handleFileSelect(event) {
        const files = Array.from(event.target.files || []);
        if (files.length === 0) return;

        // 锁定上下文：防止 async 处理过程中用户切换分类/contact
        const targetCategoryId = this.currentCategoryId;
        const targetContactId = this.currentContactId;
        if (!targetCategoryId || !targetContactId) {
            event.target.value = '';
            return;
        }

        let successCount = 0;
        const errors = [];

        // 上传中显示居中浮层（不替换 grid 内容，原图保持显示）
        this._showProgress(0, files.length);

        for (let i = 0; i < files.length; i++) {
            const file = files[i];
            try {
                const processed = await this._processImageFile(file);
                await AppDB.charAlbumImages.add({
                    contactId: targetContactId,
                    categoryId: targetCategoryId,
                    source: 'upload',
                    thumbnailData: processed.thumbnailData,
                    imageData: processed.imageData,
                    mimeType: 'image/jpeg',
                    originalFileSize: file.size,
                    fileSize: processed.imageData.length,
                    fileName: file.name,
                    description: '',
                    addedAt: Date.now(),
                    addedBy: 'user'
                });
                successCount++;
            } catch (err) {
                errors.push(`${file.name}: ${err.message}`);
            }
            this._showProgress(i + 1, files.length);
        }

        this._hideProgress();
        event.target.value = '';   // 清空 input，避免下次同名文件不触发

        // 仅当用户仍在原分类页时刷新
        if (this.currentCategoryId === targetCategoryId) {
            await this.renderImageGrid(targetCategoryId);
        }

        if (errors.length > 0) {
            alert(`成功 ${successCount} 张，失败：\n${errors.join('\n')}`);
        }
        if (successCount > 0) vibrate();
    },

    // 单文件处理：校验 → 压缩 → 返回 { thumbnailData, imageData }
    async _processImageFile(file) {
        if (!file.type || !file.type.startsWith('image/')) {
            throw new Error('不是图片文件');
        }
        if (file.size > this._MAX_FILE_SIZE) {
            throw new Error(`超过 ${this._MAX_FILE_SIZE / 1024 / 1024}MB 限制`);
        }
        if (typeof compressImageFile !== 'function') {
            throw new Error('压缩函数未加载');
        }

        // 压缩原图（1280px JPEG q=0.85）
        let imageData;
        try {
            imageData = await compressImageFile(file, this._IMAGE_WIDTH, this._IMAGE_QUALITY);
        } catch (e) {
            throw new Error(`处理失败: ${e.message}`);
        }

        // compressImageFile 在 decode 失败时 fallback 返回原 base64
        // 用 prefix 判断压缩是否真成功（HEIC 等不支持的格式会 fallback）
        if (!imageData.startsWith('data:image/jpeg')) {
            throw new Error(`格式不支持（${file.type}），请转换为 JPG/PNG`);
        }

        // 生成缩略图（200px JPEG q=0.70）
        let thumbnailData;
        try {
            thumbnailData = await compressImageFile(file, this._THUMB_WIDTH, this._THUMB_QUALITY);
            if (!thumbnailData.startsWith('data:image/jpeg')) {
                thumbnailData = imageData;   // 缩略压缩失败，用原图代替
            }
        } catch (e) {
            thumbnailData = imageData;
        }

        return { thumbnailData, imageData };
    },

    // ===== A4: 外链 URL 上传 =====
    openUrlInputModal() {
        this.closeUploadOptionsModal();
        const modal = document.getElementById('char-album-url-input-modal');
        const input = document.getElementById('char-album-url-input');
        if (!modal || !input) return;
        input.value = '';
        modal.style.display = 'flex';
        setTimeout(() => input.focus(), 50);
    },
    closeUrlInputModal() {
        const modal = document.getElementById('char-album-url-input-modal');
        if (modal) modal.style.display = 'none';
    },
    async confirmAddByUrl() {
        if (!this.currentCategoryId) return;
        const input = document.getElementById('char-album-url-input');
        const url = (input?.value || '').trim();
        if (!url) { alert('请输入链接'); return; }
        if (!/^https?:\/\//i.test(url)) { alert('链接必须以 http:// 或 https:// 开头'); return; }
        if (url.length > 4096) { alert('链接过长'); return; }

        const targetCategoryId = this.currentCategoryId;
        const targetContactId = this.currentContactId;

        try {
            await AppDB.charAlbumImages.add({
                contactId: targetContactId,
                categoryId: targetCategoryId,
                source: 'url',
                url,
                description: '',
                addedAt: Date.now(),
                addedBy: 'user'
            });
        } catch (e) {
            alert('保存失败: ' + e.message);
            return;
        }

        this.closeUrlInputModal();
        if (this.currentCategoryId === targetCategoryId) {
            await this.renderImageGrid(targetCategoryId);
        }
        vibrate();
    },

    // ===== 旧 modal stub（保留防御，A4 流程不主动触发，但 HTML 仍在）=====
    cancelUploadLarge() {
        const modal = document.getElementById('char-album-upload-confirm-modal');
        if (modal) modal.style.display = 'none';
    },
    continueUploadLarge() { this.cancelUploadLarge(); },

    // ===== A5: 图片操作实装 =====
    async saveDescription() {
        if (!this.currentImageId) return;
        const input = document.getElementById('char-album-img-desc');
        const description = (input?.value || '').trim();
        const oldCategoryId = this.currentCategoryId;
        try {
            await AppDB.charAlbumImages.update(this.currentImageId, { description });
            if (this._currentImage) this._currentImage.description = description;
            vibrate();
        } catch (e) {
            alert('保存失败: ' + e.message);
            return;
        }
        // 自动返回分类页并刷新（描述变化体现在徽章上）
        this.hideImageDetail();
        if (this.currentCategoryId === oldCategoryId) {
            await this.renderImageGrid(oldCategoryId);
        }
    },

    // 图片菜单（⋯）
    openImageMenu() {
        if (!this.currentImageId) return;
        const modal = document.getElementById('char-album-image-menu-modal');
        if (modal) modal.style.display = 'flex';
    },
    closeImageMenuModal() {
        const modal = document.getElementById('char-album-image-menu-modal');
        if (modal) modal.style.display = 'none';
    },
    openMoveModalFromMenu() {
        this.closeImageMenuModal();
        this.openMoveModal();
    },

    // 移动到分类
    async openMoveModal() {
        if (!this.currentImageId || !this.currentContactId) return;
        const list = document.getElementById('char-album-move-list');
        if (!list) return;

        const cats = await this.loadCategories(this.currentContactId);
        // 排除当前所在分类
        const others = cats.filter(c => c.id !== this.currentCategoryId);

        if (others.length === 0) {
            list.innerHTML = '<div style="text-align:center;color:#999;padding:20px;font-size:13px;">没有其他分类可移动</div>';
        } else {
            list.innerHTML = others.map(cat => `
                <div class="char-album-move-list-item" onclick="CharAlbumManager.moveImageTo(${cat.id})">
                    ${this._escapeHtml(cat.name)}${cat.isDefault ? ' <span style="color:#999;font-size:12px;">（默认）</span>' : ''}
                </div>
            `).join('');
        }

        const modal = document.getElementById('char-album-move-modal');
        if (modal) modal.style.display = 'flex';
    },
    closeMoveModal() {
        const modal = document.getElementById('char-album-move-modal');
        if (modal) modal.style.display = 'none';
    },
    async moveImageTo(newCategoryId) {
        if (!this.currentImageId) return;
        const oldCategoryId = this.currentCategoryId;
        try {
            await AppDB.charAlbumImages.update(this.currentImageId, { categoryId: newCategoryId });
        } catch (e) {
            alert('移动失败: ' + e.message);
            return;
        }
        this.closeMoveModal();
        this.hideImageDetail();
        if (this.currentCategoryId === oldCategoryId) {
            await this.renderImageGrid(oldCategoryId);
        }
        vibrate();
    },

    // 删除图片
    openDeleteImageConfirm() {
        this.closeImageMenuModal();
        const modal = document.getElementById('char-album-delete-image-modal');
        if (modal) modal.style.display = 'flex';
    },
    closeDeleteImageModal() {
        const modal = document.getElementById('char-album-delete-image-modal');
        if (modal) modal.style.display = 'none';
    },
    async confirmDeleteImage() {
        if (!this.currentImageId) return;
        const oldCategoryId = this.currentCategoryId;
        try {
            await AppDB.charAlbumImages.delete(this.currentImageId);
        } catch (e) {
            alert('删除失败: ' + e.message);
            return;
        }
        this.closeDeleteImageModal();
        this.hideImageDetail();
        if (this.currentCategoryId === oldCategoryId) {
            await this.renderImageGrid(oldCategoryId);
        }
        vibrate();
    },

    // ===== 命中查询（批次2 实装：char 聊天发 [image:描述] 时拦截查询相册命中）=====
    async findImageByDescription(query, contactId) {
        if (!query || !contactId) return null;
        const q = String(query).toLowerCase().trim();
        if (!q) return null;

        // 提取查询关键词（按中英文标点切分）
        const queryWords = q.split(/[\s,，。、!?！？:：;；()（）\[\]【】「」]+/)
                            .filter(w => w.length > 0);
        if (queryWords.length === 0) return null;

        // 双类型查询兼容（contactId 可能 string 可能 number）
        const cidStr = String(contactId);
        const cidNum = typeof contactId === 'number' ? contactId : parseInt(contactId);
        const queries = [AppDB.charAlbumImages.where('contactId').equals(cidStr).toArray()];
        if (!isNaN(cidNum)) queries.push(AppDB.charAlbumImages.where('contactId').equals(cidNum).toArray());
        const results = await Promise.all(queries);
        const seen = new Set();
        const all = [];
        results.flat().forEach(img => {
            if (!seen.has(img.id)) { seen.add(img.id); all.push(img); }
        });
        if (all.length === 0) return null;

        // 打分：整体匹配 +20 / tag 精确 +10 / tag 包含 +6 / 描述包含 +3
        const scored = all.map(img => {
            const desc = (img.description || '').toLowerCase();
            const tags = (img.tags || []).map(t => String(t).toLowerCase());
            let score = 0;

            if (q.length >= 2 && desc.includes(q)) score += 20;
            queryWords.forEach(qw => {
                if (qw.length === 0) return;
                if (tags.some(t => t === qw)) score += 10;
                else if (tags.some(t => t.includes(qw) || qw.includes(t))) score += 6;
            });
            queryWords.forEach(qw => {
                if (qw.length === 0) return;
                if (desc.includes(qw)) score += 3;
            });

            return { img, score };
        });

        const hits = scored.filter(s => s.score > 0);
        if (hits.length === 0) return null;
        // 高分优先，同分按 addedAt 倒序（最新优先）
        hits.sort((a, b) => {
            if (b.score !== a.score) return b.score - a.score;
            return (b.img.addedAt || 0) - (a.img.addedAt || 0);
        });
        return hits[0].img;
    },
};
window.CharAlbumManager = CharAlbumManager;
