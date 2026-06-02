// ===== 生图模块 =====
// 依赖：database.js (AppDB, ChatDB), script.js (callApiViaBridge / detectApiProvider / buildApiEndpoint / buildApiHeaders / buildApiBody),
//      char-album.js (CharAlbumManager), wechat.js (ChatManager)
// 加载顺序：在 char-album.js 之后引入

// 生图描述指令：charTier !== 'off' 时由 getAiReply / callAutoMessageAPI 追加到聊天主提示词末尾
// （不改原「图片：[image:描述]」行）。教 AI 选 scene 标签 + 在 || 后写围绕虚拟描述扩展的生图描述。
// scene 对应的脸部锚点/模板由系统内部（buildPrompt + collectFaceRefs）按标签自动追加，不在此说明。
const IMAGE_GEN_INSTRUCTION = `
【生图已开启】[image:] 会真实生成，整条标签写在同一条消息内（勿换行、勿用 ||| 拆开），格式：[image:场景:虚拟描述||生图描述]
场景：char(自己) / user(对方) / both(两人) / scene(无脸部画面)
|| 是双竖线；其后围绕虚拟描述补充 姿态/构图/光影/质感，禁止画风词、媒介词。
画面比例：在 || 之后的生图描述末尾择一注明——竖9:16 / 竖3:4 / 方1:1 / 横4:3 / 横16:9。`;
window.IMAGE_GEN_INSTRUCTION = IMAGE_GEN_INSTRUCTION;

// 线下生图指令：与线上分层对称——基础层（虚拟图占位，线下永远注入）+ 增强层（charTier 开启才追加，真实生成）。
// 线下解析按行/按「」逐行拆，故格式约束与线上不同：整条标签必须独占一行、不写进「」对话内（否则会被逐行解析拆碎）。
const IMAGE_GEN_OFFLINE_BASE = `
图片：[image:描述]（整条独占一行，不写进「」内、不换行）`;
const IMAGE_GEN_OFFLINE_EXTRA = `
【生图已开启】[image:] 会真实生成，整条标签独占一行（勿写进「」、勿换行、勿用 ||| 拆开），格式：[image:场景:虚拟描述||生图描述]
场景：char(自己) / user(对方) / both(两人) / scene(无脸部画面)
|| 是双竖线；其后围绕虚拟描述补充 姿态/构图/光影/质感，禁止画风词、媒介词。
画面比例：在 || 之后的生图描述末尾择一注明——竖9:16 / 竖3:4 / 方1:1 / 横4:3 / 横16:9。`;
window.IMAGE_GEN_OFFLINE_BASE = IMAGE_GEN_OFFLINE_BASE;
window.IMAGE_GEN_OFFLINE_EXTRA = IMAGE_GEN_OFFLINE_EXTRA;

const ImageGenManager = {
    // ===== 配置 IO（全局，AppDB.appSettings）=====

    // 读全局配置
    async loadConfig() {
        const rec = await AppDB.appSettings.get('imagegen_config');
        const def = {
            baseUrl: '',
            apiKey: '',
            model: '',                    // 必须经"测试连接 / 拉取模型"后从 dropdown 选
            size: '1024x1024',
            dailyLimit: 0,                // 0 = 无限制
            charTier: 'off',              // 'off' | 'mid' | 'auto'
            userVirtualTier: 'off'        // user 虚拟图三档（与 char 对称）
        };
        const cfg = Object.assign({}, def, (rec && rec.value) || {});
        // 向后兼容：旧字段 userVirtualToggle:boolean → 映射到新 tier
        if (cfg.userVirtualToggle !== undefined && cfg.userVirtualTier === 'off') {
            cfg.userVirtualTier = cfg.userVirtualToggle ? 'auto' : 'off';
            delete cfg.userVirtualToggle;
        }
        // 向后兼容：旧字段 provider 已废弃（改用 URL 自动检测），忽略
        if (cfg.provider !== undefined) delete cfg.provider;
        return cfg;
    },

    // ===== User face 锚点 / portrait prompt（全局，仅群聊回退/兜底读，单聊已 per-char）=====

    async loadUserFace() {
        const rec = await AppDB.appSettings.get('imagegen_user_face');
        return (rec && rec.value) || '';
    },

    async loadUserPortraitPrompt() {
        const rec = await AppDB.appSettings.get('imagegen_user_portrait_prompt');
        return (rec && rec.value) || '';
    },

    // ===== Per-char 配置（AppDB.contactSettings.{cid}.charAlbumGen）=====

    async loadCharGen(contactId) {
        const def = {
            face: '', portraitPrompt: '', lifePrompt: '', disableAlbumImage: false,
            // ===== 全 per-char 化字段 =====
            // 非 API 项：纯 per-char，默认系统默认（新 char 从默认开始；不迁移旧全局值）
            charTier: 'off',          // 'off' | 'mid' | 'auto'
            userVirtualTier: 'off',   // 'off' | 'mid' | 'auto'
            dailyLimit: 0,            // 0 = 无限制
            userFace: '',             // 本 char 的 user 脸部锚点（base64 dataURL）
            userPortrait: '',         // 本 char 的 user 肖像 prompt
            // API 项：留空（null）回退——生图回退全局生图 API，识图回退全局识图 / 主 API
            imageGenApi: null,        // { baseUrl, apiKey, model, size } | null
            visionApi: null           // { url, key, model } | null
        };
        if (contactId == null) return def;
        try {
            const settings = await AppDB.contactSettings.get(contactId);
            return Object.assign({}, def, (settings && settings.charAlbumGen) || {});
        } catch (e) {
            return def;
        }
    },

    async saveCharGen(contactId, partial) {
        if (contactId == null) return false;
        try {
            let settings = await AppDB.contactSettings.get(contactId);
            if (!settings) settings = { contactId };
            if (!settings.charAlbumGen) settings.charAlbumGen = {};
            Object.assign(settings.charAlbumGen, partial || {});
            await AppDB.contactSettings.put(settings);
            return true;
        } catch (e) {
            console.warn('[ImageGen] saveCharGen 失败:', e);
            return false;
        }
    },

    // ===== 取生效档位（群聊回退全局；单聊读 per-char）=====
    // 注入/触发等消费点统一走这里；群聊无 per-char 相册配置，保持读全局，行为不变
    async getEffCharTier(contactId) {
        if (contactId != null && String(contactId).startsWith('group_')) {
            return (await this.loadConfig()).charTier || 'off';
        }
        return (await this.loadCharGen(contactId)).charTier || 'off';
    },
    async getEffUserVirtualTier(contactId) {
        if (contactId != null && String(contactId).startsWith('group_')) {
            return (await this.loadConfig()).userVirtualTier || 'off';
        }
        return (await this.loadCharGen(contactId)).userVirtualTier || 'off';
    },
    async getEffDailyLimit(contactId) {
        if (contactId != null && String(contactId).startsWith('group_')) {
            return (await this.loadConfig()).dailyLimit || 0;
        }
        return (await this.loadCharGen(contactId)).dailyLimit || 0;
    },
    // User face / 肖像 prompt：群聊回退全局；单聊读 per-char
    async getEffUserFace(contactId) {
        if (contactId != null && String(contactId).startsWith('group_')) {
            return await this.loadUserFace();
        }
        return (await this.loadCharGen(contactId)).userFace || '';
    },
    async getEffUserPortrait(contactId) {
        if (contactId != null && String(contactId).startsWith('group_')) {
            return await this.loadUserPortraitPrompt();
        }
        return (await this.loadCharGen(contactId)).userPortrait || '';
    },
    // 生图 API：三级回退 char.imageGenApi → 全局 imagegen_config → 主 API（聊天 url/key）
    async getEffImageGenApi(contactId) {
        if (contactId != null && !String(contactId).startsWith('group_')) {
            const a = (await this.loadCharGen(contactId)).imageGenApi;
            if (a && a.baseUrl && a.apiKey) return a;
        }
        const g = await this.loadConfig();
        if (g.baseUrl && g.apiKey) return g;
        const mainUrl = (await AppDB.appSettings.get('ai-api-url'))?.value || '';
        const mainKey = (await AppDB.appSettings.get('ai-api-key'))?.value || '';
        return { baseUrl: mainUrl, apiKey: mainKey, model: g.model || '' };
    },

    // 广播：把当前 char 的 lifePrompt 应用到所有 char
    async broadcastLifePrompt(sourceCid, lifePrompt) {
        try {
            const list = await AppDB.contactSettings.toArray();
            let count = 0;
            for (const s of list) {
                // 跳过群聊 contactSettings（群没有生图功能）
                if (String(s.contactId || '').startsWith('group_')) continue;
                if (!s.charAlbumGen) s.charAlbumGen = {};
                s.charAlbumGen.lifePrompt = lifePrompt || '';
                await AppDB.contactSettings.put(s);
                count++;
            }
            return count;
        } catch (e) {
            console.warn('[ImageGen] broadcastLifePrompt 失败:', e);
            return 0;
        }
    },

    // ===== 每日上限（YYYYMMDD key，跨日自然分桶，transaction 原子+1）=====

    _todayKey(contactId) {
        const d = new Date();
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        const cid = (contactId == null) ? 'global' : String(contactId);
        return `imagegen_daily_count_${cid}_${y}${m}${day}`;
    },

    async getDailyCount(contactId) {
        const rec = await AppDB.appSettings.get(this._todayKey(contactId));
        return (rec && rec.value) || 0;
    },

    async checkDailyLimit(contactId) {
        const limit = parseInt(await this.getEffDailyLimit(contactId)) || 0;
        if (limit <= 0) return true;  // 0 = 无限制
        const cur = await this.getDailyCount(contactId);
        return cur < limit;
    },

    // 原子 +1（用 Dexie transaction，防并发 race 计数失准）
    async incrementDailyCount(contactId) {
        const todayKey = this._todayKey(contactId);
        let newCount = 0;
        try {
            await AppDB.transaction('rw', AppDB.appSettings, async () => {
                const rec = await AppDB.appSettings.get(todayKey);
                newCount = ((rec && rec.value) || 0) + 1;
                await AppDB.appSettings.put({ key: todayKey, value: newCount });
            });
        } catch (e) {
            console.warn('[ImageGen] incrementDailyCount 失败:', e);
        }
        return newCount;
    },

    // 清理 30 天前的旧计数 key（启动时调用，防 appSettings 累积无意义记录）
    async cleanOldDailyCounters() {
        try {
            const cutoff = new Date();
            cutoff.setDate(cutoff.getDate() - 30);
            const all = await AppDB.appSettings.toArray();
            for (const rec of all) {
                if (!rec.key || !rec.key.startsWith('imagegen_daily_count_')) continue;
                // 兼容旧格式 ..._{YYYYMMDD} 与新格式 ..._{cid}_{YYYYMMDD}：统一取结尾 8 位日期
                const _dm = rec.key.match(/_(\d{8})$/);
                if (!_dm) continue;
                const dateStr = _dm[1];
                const y = parseInt(dateStr.slice(0, 4));
                const m = parseInt(dateStr.slice(4, 6));
                const d = parseInt(dateStr.slice(6, 8));
                const recDate = new Date(y, m - 1, d);
                if (recDate < cutoff) {
                    await AppDB.appSettings.delete(rec.key);
                }
            }
        } catch (e) {
            console.warn('[ImageGen] cleanOldDailyCounters 失败:', e);
        }
    },

    // ===== Prompt 拼装 =====
    // scene: 'char' | 'user' | 'both' | 'scene'
    // 模板含 {description} 占位符；占位符可空（则描述直接附末尾）
    _renderTemplate(template, description) {
        if (!template) return description || '';
        if (template.indexOf('{description}') >= 0) {
            return template.replace(/\{description\}/g, description || '');
        }
        // 模板没占位符，附末尾
        return template.trim() + ', ' + (description || '');
    },

    async buildPrompt(scene, description, contactId) {
        const charGen = await this.loadCharGen(contactId);
        const userPortrait = await this.getEffUserPortrait(contactId);
        const sceneType = (scene || 'char').toLowerCase();
        const desc = description || '';

        if (sceneType === 'user') {
            return this._renderTemplate(userPortrait, desc);
        }
        if (sceneType === 'scene') {
            return this._renderTemplate(charGen.lifePrompt, desc);
        }
        if (sceneType === 'both') {
            // 双人：char 模板 + user 模板 + 描述
            const ct = (charGen.portraitPrompt || '').replace(/\{description\}/g, '').trim().replace(/[,，.。]+$/, '');
            const ut = (userPortrait || '').replace(/\{description\}/g, '').trim().replace(/[,，.。]+$/, '');
            const parts = [ct, ut, desc].filter(Boolean);
            return parts.join(', ');
        }
        // 默认 'char'
        return this._renderTemplate(charGen.portraitPrompt, desc);
    },

    // 按场景收集 face 锚点列表（base64 data URL 数组）
    async collectFaceRefs(scene, contactId) {
        const sceneType = (scene || 'char').toLowerCase();
        const refs = [];
        if (sceneType === 'char' || sceneType === 'both') {
            const cg = await this.loadCharGen(contactId);
            if (cg.face) refs.push(cg.face);
        }
        if (sceneType === 'user' || sceneType === 'both') {
            const uf = await this.getEffUserFace(contactId);
            if (uf) refs.push(uf);
        }
        return refs;
    },

    // ===== Provider 调用（统一走 /v1/chat/completions JSON，APK 兼容）=====

    async _callProvider(cfg, prompt, faceRefs) {
        if (!cfg.baseUrl || !cfg.apiKey) {
            throw new Error('生图 API 未配置（base URL / key 缺失）');
        }
        const provider = window.detectApiProvider(cfg.baseUrl);
        // 防御：Anthropic 协议没生图能力，且 body.modalities 会让 Anthropic 400
        if (provider === 'anthropic') {
            throw new Error('Anthropic 协议不支持生图，请改用 OpenAI / Gemini 兼容协议的中转站');
        }
        const apiUrl = window.buildApiEndpoint(cfg.baseUrl, provider);
        const headers = window.buildApiHeaders(cfg.apiKey, provider);

        // 构建 user message：有 face 用 multimodal array，无 face 用纯字符串（更广兼容）
        const validRefs = (faceRefs || []).filter(Boolean);
        let userContentValue;
        if (validRefs.length > 0) {
            userContentValue = [{ type: 'text', text: prompt }];
            for (const dataUrl of validRefs) {
                userContentValue.push({ type: 'image_url', image_url: { url: dataUrl } });
            }
        } else {
            userContentValue = prompt;
        }
        const messages = [{ role: 'user', content: userContentValue }];

        // 默认 model 按 URL 检测到的 provider 决定（无 cfg.provider 字段，自动推断）
        const defaultModel = (provider === 'gemini') ? 'gemini-3-pro-image-preview' : 'gpt-image-2';
        const modelName = cfg.model || defaultModel;

        // 用现有 buildApiBody 生成基础 body
        const body = window.buildApiBody(messages, modelName, 0.7, false, provider);
        // 标记图像输出（部分 provider 需要；其他 provider 会 ignore，不影响）
        body.modalities = ['image'];
        // 注：不放 size（非 chat completions 标准参数，严格协议会 400）
        // 用户如需指定尺寸，可在 prompt 模板里用文字暗示（如 "at 1024x1024 resolution"）

        const response = await window.callApiViaBridge(apiUrl, {
            method: 'POST',
            headers,
            body: JSON.stringify(body)
        });
        if (!response.ok) {
            const errText = await response.text().catch(() => '');
            throw new Error(`生图 API HTTP ${response.status}: ${errText.slice(0, 200)}`);
        }
        const data = await response.json();
        if (data.error && !data.choices && !data.data) {
            throw new Error('生图 API 错误: ' + (data.error.message || JSON.stringify(data.error)));
        }
        return this._parseImageResponse(data);
    },

    // 多路径 fallback 解析响应（不同 provider / 中转站 字段位置差异）
    // 返回 base64 dataUrl 或 https URL
    _parseImageResponse(data) {
        // 1. choices[0].message.images[0].image_url.url  (Gemini 风格)
        try {
            const url = data?.choices?.[0]?.message?.images?.[0]?.image_url?.url;
            if (url) return url;
        } catch (e) {}
        // 2. choices[0].message.content (可能含 data URL 字符串)
        try {
            const c = data?.choices?.[0]?.message?.content;
            if (typeof c === 'string') {
                const m = c.match(/data:image\/[a-zA-Z]+;base64,[A-Za-z0-9+/=]+/);
                if (m) return m[0];
                // OpenAI 部分中转站把 URL 嵌在 content
                const urlM = c.match(/https?:\/\/[^\s)]+\.(?:png|jpg|jpeg|webp)(?:\?[^\s)]*)?/i);
                if (urlM) return urlM[0];
            }
            // content 是 array（多模态输出）
            if (Array.isArray(c)) {
                for (const part of c) {
                    if (part && part.type === 'image_url' && part.image_url && part.image_url.url) return part.image_url.url;
                    if (part && part.type === 'image' && part.source && part.source.data) {
                        return `data:${part.source.media_type || 'image/jpeg'};base64,${part.source.data}`;
                    }
                    if (part && part.image_url && part.image_url.url) return part.image_url.url;
                }
            }
        } catch (e) {}
        // 3. data[0].b64_json (OpenAI Image API 标准)
        try {
            const b64 = data?.data?.[0]?.b64_json;
            if (b64) return `data:image/png;base64,${b64}`;
            const u = data?.data?.[0]?.url;
            if (u) return u;
        } catch (e) {}
        // 4. images[0].url / images[0].b64_json
        try {
            const img0 = data?.images?.[0];
            if (img0) {
                if (img0.url) return img0.url;
                if (img0.b64_json) return `data:image/png;base64,${img0.b64_json}`;
            }
        } catch (e) {}
        throw new Error('生图响应解析失败：未在任何已知字段位置找到图片');
    },

    // ===== 核心生图入口 =====
    // 返回：{ dataUrl, actualPrompt, provider, model }
    async generate(opts) {
        const { scene, description, contactId } = opts || {};
        if (!description) throw new Error('描述为空');
        if (contactId == null) throw new Error('contactId 缺失');

        const cfg = await this.getEffImageGenApi(contactId);
        if (!cfg.baseUrl || !cfg.apiKey) {
            throw new Error('生图 API 未配置');
        }

        // 每日上限检查
        const ok = await this.checkDailyLimit(contactId);
        if (!ok) {
            throw new Error('生图每日上限已达，明天再试');
        }

        // 拼装 prompt：description 始终走 buildPrompt 套用户模板（模板是基底，任何描述都 +模板一起发）
        const actualPrompt = await this.buildPrompt(scene, description, contactId);
        const faceRefs = await this.collectFaceRefs(scene, contactId);

        // 调 provider
        const dataUrl = await this._callProvider(cfg, actualPrompt, faceRefs);

        // 计数 +1
        await this.incrementDailyCount(contactId);

        return {
            dataUrl,
            actualPrompt,
            provider: cfg.provider || 'openai',
            model: cfg.model || 'gpt-image-2'
        };
    },

    // ===== DB patch：生图完成后，把 DB 中对应 image 消息的 image 字段更新为 dataUrl =====
    // 关键：saveMessage 有 [contactId+fullTimestamp] dedup，重复调跳过 → 必须直接 .put(rec)
    async patchImageMessageInDB(contactId, fullTimestamp, dataUrl, meta) {
        try {
            // 规范化 timestamp 为 number（来源可能是 dataset.fullTimestamp 字符串）
            const ts = typeof fullTimestamp === 'number' ? fullTimestamp : parseInt(fullTimestamp);
            if (isNaN(ts)) return false;
            const cidStr = String(contactId);
            const cidNum = typeof contactId === 'number' ? contactId : parseInt(contactId);
            let rec = await ChatDB.messages
                .where('[contactId+fullTimestamp]')
                .equals([cidStr, ts])
                .first();
            if (!rec && !isNaN(cidNum)) {
                rec = await ChatDB.messages
                    .where('[contactId+fullTimestamp]')
                    .equals([cidNum, ts])
                    .first();
            }
            if (!rec) return false;
            rec.image = dataUrl;
            if (meta) {
                if (meta.actualPrompt) rec.actualPrompt = meta.actualPrompt;
                if (meta.provider) rec.genProvider = meta.provider;
                if (meta.model) rec.genModel = meta.model;
                if (meta.scene) rec.genScene = meta.scene;
                // 生图描述（|| 后半）持久化，重启后详情可编辑/重生用；虚拟描述用 rec.content（前半）即可
                if (meta.genPromptDesc) rec.genPromptDesc = meta.genPromptDesc;
                if (meta.genAlbumId != null) rec.genAlbumId = meta.genAlbumId;
            }
            await ChatDB.messages.put(rec);
            return true;
        } catch (e) {
            console.warn('[ImageGen] DB patch 失败:', e);
            return false;
        }
    },

    // ===== 存进 char 相册 =====
    async saveToCharAlbum(contactId, dataUrl, description, meta) {
        if (contactId == null || !dataUrl) return null;
        const cidNum = typeof contactId === 'number' ? contactId : parseInt(contactId);
        if (isNaN(cidNum)) return null;
        try {
            // 找默认分类
            let categoryId = null;
            const cidStr = String(cidNum);
            const [byNum, byStr] = await Promise.all([
                AppDB.charAlbumCategories.where('contactId').equals(cidNum).toArray(),
                AppDB.charAlbumCategories.where('contactId').equals(cidStr).toArray()
            ]);
            const seen = new Set();
            const cats = [];
            [...byNum, ...byStr].forEach(c => { if (!seen.has(c.id)) { seen.add(c.id); cats.push(c); } });
            const def = cats.find(c => c.isDefault) || cats[0];
            if (def) categoryId = def.id;
            if (categoryId == null && typeof CharAlbumManager !== 'undefined' && typeof CharAlbumManager.ensureDefaultCategory === 'function') {
                await CharAlbumManager.ensureDefaultCategory(cidNum);
                const defCats = await AppDB.charAlbumCategories.where('contactId').equals(cidNum).toArray();
                const def2 = defCats.find(c => c.isDefault) || defCats[0];
                if (def2) categoryId = def2.id;
            }
            if (categoryId == null) return null;

            // 准确解析 mime type（支持 png/jpeg/webp/gif 等，远程 URL 默认 jpeg）
            let mimeType = 'image/jpeg';
            if (dataUrl.startsWith('data:')) {
                const m = dataUrl.match(/^data:(image\/[^;]+)/);
                if (m) mimeType = m[1];
            }

            const newId = await AppDB.charAlbumImages.add({
                contactId: cidNum,
                categoryId,
                source: 'ai_generated',
                imageData: dataUrl,
                thumbnailData: dataUrl,
                mimeType,
                fileSize: dataUrl.length,
                fileName: '',
                description: description || '',
                tags: [],
                actualPrompt: (meta && meta.actualPrompt) || '',
                genProvider: (meta && meta.provider) || '',
                genModel: (meta && meta.model) || '',
                addedAt: Date.now(),
                addedBy: (meta && meta.addedBy) || 'char'
            });
            return newId;
        } catch (e) {
            console.warn('[ImageGen] saveToCharAlbum 失败:', e);
            return null;
        }
    },

    // 重生：按 id 原地更新相册图（imageData + actualPrompt/provider/model），不新增、不留重复
    async updateCharAlbumImage(imageId, dataUrl, meta) {
        if (imageId == null || !dataUrl) return false;
        const idNum = typeof imageId === 'number' ? imageId : parseInt(imageId);
        if (isNaN(idNum)) return false;
        try {
            const rec = await AppDB.charAlbumImages.get(idNum);
            if (!rec) return false;
            let mimeType = 'image/jpeg';
            if (dataUrl.startsWith('data:')) {
                const m = dataUrl.match(/^data:(image\/[^;]+)/);
                if (m) mimeType = m[1];
            }
            rec.imageData = dataUrl;
            rec.thumbnailData = dataUrl;
            rec.mimeType = mimeType;
            rec.fileSize = dataUrl.length;
            if (meta) {
                if (meta.actualPrompt !== undefined) rec.actualPrompt = meta.actualPrompt || '';
                if (meta.provider !== undefined) rec.genProvider = meta.provider || '';
                if (meta.model !== undefined) rec.genModel = meta.model || '';
            }
            await AppDB.charAlbumImages.put(rec);
            return true;
        } catch (e) {
            console.warn('[ImageGen] updateCharAlbumImage 失败:', e);
            return false;
        }
    },
};

window.ImageGenManager = ImageGenManager;

// ===== AI 写提示词模板（调聊天 API，与生图 API 分离）=====
const AIPromptWriterManager = {
    async writeTemplate(type, userInput) {
        // type: 'portrait' | 'life'
        if (!userInput || !userInput.trim()) throw new Error('请输入需求描述');

        // 用聊天 API（与生图 API 独立，复用用户既有 key）
        let apiUrl = '', apiKey = '', model = '';
        try {
            const u = await AppDB.appSettings.get('ai-api-url');
            const k = await AppDB.appSettings.get('ai-api-key');
            const m = await AppDB.appSettings.get('ai-model-name');
            apiUrl = u?.value || '';
            apiKey = k?.value || '';
            model = m?.value || '';
        } catch (e) {}
        if (!apiUrl || !apiKey) {
            throw new Error('聊天 API 未配置，无法用 AI 写模板');
        }
        if (!model) {
            throw new Error('聊天 API 模型未配置，先去齿轮页 → AI 模型配置选个模型');
        }

        const typeLabel = type === 'life' ? '生活照' : '肖像照';
        const metaPrompt = `请根据用户的需求，写一段英文生图 prompt 模板（{description} 是占位符，运行时会被实际场景描述替换）。
模板类型：${typeLabel}
用户需求：${userInput}
要求：
1. 英文输出
2. 必须含 {description} 占位符
3. 包含画质/风格/光线等修饰词
4. 50-150 词
5. 不要 negative 表达（用正向描述替代）
直接输出模板字符串，不要解释、不要代码块。`;

        const provider = window.detectApiProvider(apiUrl);
        const endpoint = window.buildApiEndpoint(apiUrl, provider);
        const headers = window.buildApiHeaders(apiKey, provider);
        const messages = [{ role: 'user', content: metaPrompt }];
        const body = window.buildApiBody(messages, model, 0.5, false, provider);

        const response = await window.callApiViaBridge(endpoint, {
            method: 'POST',
            headers,
            body: JSON.stringify(body)
        });
        if (!response.ok) {
            const errText = await response.text().catch(() => '');
            throw new Error(`AI 写模板 HTTP ${response.status}: ${errText.slice(0, 200)}`);
        }
        const data = await response.json();
        const text = window.parseApiResponse(data, provider) || '';
        // 清理可能的 markdown 代码块包裹
        return text.trim().replace(/^```[a-z]*\s*/i, '').replace(/\s*```$/i, '').trim();
    },
};

window.AIPromptWriterManager = AIPromptWriterManager;

// 启动清理过期 daily count（不阻塞）
if (typeof AppDB !== 'undefined') {
    setTimeout(() => {
        ImageGenManager.cleanOldDailyCounters().catch(() => {});
    }, 5000);
}
