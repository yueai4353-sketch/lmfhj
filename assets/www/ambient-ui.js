// ambient-ui.js — 线下背景音管理弹窗
// API Key 复用 dreamlandSettings.freesoundApiKey；模态框打开时渲染设置 + 已收藏库
// 不命中 / 未配置 API Key 时给清晰的引导文案

window.AmbientUI = {
    _previewAudio: null,           // 试听独立 Audio（不污染 AmbientManager 的双轨）
    _pendingResult: null,          // 暂存搜索结果待加入库

    async openModal() {
        const modal = document.getElementById('ambient-modal');
        if (!modal) return;
        // 先显示弹窗，再异步加载数据（即使数据加载失败也不影响弹窗显示）
        modal.style.display = 'flex';
        // 清空搜索区
        const input = document.getElementById('ambient-search-input');
        const results = document.getElementById('ambient-search-results');
        if (input) input.value = '';
        if (results) results.innerHTML = '';
        try { await this._renderSettings(); } catch (e) { console.warn('[AmbientUI] renderSettings failed:', e); }
        try { await this._renderLibrary(); } catch (e) { console.warn('[AmbientUI] renderLibrary failed:', e); }
    },

    closeModal() {
        const modal = document.getElementById('ambient-modal');
        if (modal) modal.style.display = 'none';
        this._stopPreview();
        this._closeAddDialog();
    },

    // ===== 顶部：开关 + 主音量 =====
    async _renderSettings() {
        try {
            const en = await AppDB.appSettings.get('ambient_enabled');
            const mv = await AppDB.appSettings.get('ambient_master_volume');
            const toggle = document.getElementById('ambient-enabled-toggle');
            if (toggle) toggle.checked = !!en?.value;
            const vol = document.getElementById('ambient-master-vol');
            if (vol) vol.value = Math.round(((typeof mv?.value === 'number' ? mv.value : 0.7)) * 100);
            const volLabel = document.getElementById('ambient-master-vol-label');
            if (volLabel) volLabel.textContent = `${vol?.value || 70}%`;
        } catch (e) {
            console.warn('[AmbientUI] render settings failed:', e);
        }
    },

    async toggleEnabled(checked) {
        await AppDB.appSettings.put({ key: 'ambient_enabled', value: !!checked });
        if (window.AmbientManager) AmbientManager.setEnabled(!!checked);
    },

    async changeMasterVolume(percent) {
        const v = Math.max(0, Math.min(1, Number(percent) / 100));
        await AppDB.appSettings.put({ key: 'ambient_master_volume', value: v });
        if (window.AmbientManager) AmbientManager.setMasterVolume(v);
        const label = document.getElementById('ambient-master-vol-label');
        if (label) label.textContent = `${Math.round(v * 100)}%`;
    },

    // ===== Freesound 搜索 =====
    async search() {
        const input = document.getElementById('ambient-search-input');
        const resultsEl = document.getElementById('ambient-search-results');
        if (!input || !resultsEl) return;
        const query = input.value.trim();
        if (!query) {
            resultsEl.innerHTML = '<div class="ambient-hint">请输入搜索关键词</div>';
            return;
        }

        const apiKeySetting = await AppDB.dreamlandSettings.get('freesoundApiKey');
        const apiKey = apiKeySetting?.value;
        if (!apiKey) {
            resultsEl.innerHTML = `
                <div class="ambient-hint">
                    需要配置 Freesound API Key（可从 freesound.org 免费申请）<br>
                    <input type="text" id="ambient-apikey-input" placeholder="粘贴你的 API Key" style="width:60%;margin-top:8px;">
                    <button onclick="AmbientUI.saveApiKey()">保存</button>
                </div>`;
            return;
        }

        resultsEl.innerHTML = '<div class="ambient-hint">搜索中...</div>';
        try {
            const url = `https://freesound.org/apiv2/search/text/?query=${encodeURIComponent(query)}&filter=duration:[5 TO 300]&fields=id,name,previews,duration&page_size=15&token=${apiKey}`;
            const resp = await fetch(url);
            if (!resp.ok) throw new Error(`${resp.status}`);
            const data = await resp.json();
            const results = data.results || [];
            if (!results.length) {
                resultsEl.innerHTML = '<div class="ambient-hint">未找到结果</div>';
                return;
            }
            resultsEl.innerHTML = results.map(s => {
                const audioUrl = s.previews?.['preview-hq-mp3'] || s.previews?.['preview-lq-mp3'] || '';
                const safeName = (s.name || '').slice(0, 30).replace(/"/g, '&quot;').replace(/</g, '&lt;');
                return `
                    <div class="ambient-result-item" data-sourceid="${s.id}" data-url="${audioUrl}" data-name="${safeName}" data-duration="${Math.round(s.duration || 0)}">
                        <div class="ambient-result-name">🔊 ${safeName}</div>
                        <div class="ambient-result-meta">
                            <span>${Math.round(s.duration || 0)}秒</span>
                            <button class="ambient-btn-mini" onclick="AmbientUI.preview('${audioUrl}')">试听</button>
                            <button class="ambient-btn-mini ambient-btn-add" onclick="AmbientUI.openAddDialog(this)">添加</button>
                        </div>
                    </div>`;
            }).join('');
        } catch (e) {
            resultsEl.innerHTML = `<div class="ambient-hint">搜索失败：${e.message}</div>`;
        }
    },

    async saveApiKey() {
        const input = document.getElementById('ambient-apikey-input');
        if (!input) return;
        const key = input.value.trim();
        if (!key) return;
        await AppDB.dreamlandSettings.put({ key: 'freesoundApiKey', value: key });
        const resultsEl = document.getElementById('ambient-search-results');
        if (resultsEl) resultsEl.innerHTML = '<div class="ambient-hint">API Key 已保存，请重新搜索</div>';
    },

    preview(url) {
        if (!url) return;
        this._stopPreview();
        this._previewAudio = new Audio(url);
        this._previewAudio.volume = 0.5;
        this._previewAudio.play().catch(e => console.warn('[AmbientUI] preview failed:', e));
    },

    _stopPreview() {
        if (this._previewAudio) {
            try { this._previewAudio.pause(); } catch {}
            this._previewAudio = null;
        }
    },

    // ===== 添加到库（弹出小对话框收集 tags + loop + volume） =====
    openAddDialog(btn) {
        const item = btn.closest('.ambient-result-item');
        if (!item) return;
        this._pendingResult = {
            sourceId: item.dataset.sourceid,
            url: item.dataset.url,
            name: item.dataset.name,
            duration: parseInt(item.dataset.duration) || 0
        };
        const dlg = document.getElementById('ambient-add-dialog');
        const nameEl = document.getElementById('ambient-add-name');
        const tagsEl = document.getElementById('ambient-add-tags');
        const loopEl = document.getElementById('ambient-add-loop');
        const volEl = document.getElementById('ambient-add-vol');
        if (nameEl) nameEl.textContent = this._pendingResult.name;
        if (tagsEl) tagsEl.value = '';
        if (loopEl) loopEl.checked = true;
        if (volEl) volEl.value = 50;
        if (dlg) dlg.style.display = 'flex';
    },

    _closeAddDialog() {
        const dlg = document.getElementById('ambient-add-dialog');
        if (dlg) dlg.style.display = 'none';
        this._pendingResult = null;
    },

    async confirmAdd() {
        if (!this._pendingResult) return;
        const tagsStr = (document.getElementById('ambient-add-tags')?.value || '').trim();
        const tags = tagsStr.split(/[,，、\s]+/).map(t => t.trim()).filter(Boolean);
        if (tags.length === 0) {
            alert('至少需要 1 个标签');
            return;
        }
        const loop = !!document.getElementById('ambient-add-loop')?.checked;
        const vol = Math.max(0, Math.min(1, (parseInt(document.getElementById('ambient-add-vol')?.value) || 50) / 100));

        await AppDB.ambientSounds.add({
            name: this._pendingResult.name,
            source: 'freesound',
            sourceId: String(this._pendingResult.sourceId),
            url: this._pendingResult.url,
            tags,
            loop,
            defaultVolume: vol,
            duration: this._pendingResult.duration,
            addTime: Date.now()
        });

        this._closeAddDialog();
        await this._renderLibrary();
    },

    cancelAdd() {
        this._closeAddDialog();
    },

    // ===== 已收藏列表 =====
    async _renderLibrary() {
        const listEl = document.getElementById('ambient-library-list');
        if (!listEl) return;
        let all;
        try {
            all = await AppDB.ambientSounds.orderBy('addTime').reverse().toArray();
        } catch (e) {
            listEl.innerHTML = '<div class="ambient-hint">数据库未就绪，请刷新页面后重试</div>';
            return;
        }
        if (!all.length) {
            listEl.innerHTML = '<div class="ambient-hint">还没有收藏</div>';
            return;
        }
        listEl.innerHTML = all.map(s => {
            const tagsHtml = (s.tags || []).map(t =>
                `<span class="ambient-tag">${String(t).replace(/</g, '&lt;')}</span>`
            ).join('');
            const safeName = String(s.name || '').replace(/"/g, '&quot;').replace(/</g, '&lt;');
            return `
                <div class="ambient-lib-item" data-id="${s.id}">
                    <div class="ambient-lib-name">${safeName}</div>
                    <div class="ambient-lib-tags">${tagsHtml}</div>
                    <div class="ambient-lib-controls">
                        <input type="range" min="0" max="100" value="${Math.round((s.defaultVolume || 0.5) * 100)}"
                            onchange="AmbientUI.changeItemVolume(${s.id}, this.value)" title="默认音量">
                        <label class="ambient-loop-label">
                            <input type="checkbox" ${s.loop ? 'checked' : ''} onchange="AmbientUI.toggleItemLoop(${s.id}, this.checked)">
                            🔁
                        </label>
                        <button class="ambient-btn-mini" onclick="AmbientUI.preview('${s.url}')">试听</button>
                        <button class="ambient-btn-mini" onclick="AmbientUI.editTags(${s.id})">改标签</button>
                        <button class="ambient-btn-mini ambient-btn-del" onclick="AmbientUI.deleteItem(${s.id})">删除</button>
                    </div>
                </div>`;
        }).join('');
    },

    async changeItemVolume(id, percent) {
        const v = Math.max(0, Math.min(1, Number(percent) / 100));
        await AppDB.ambientSounds.update(id, { defaultVolume: v });
    },

    async toggleItemLoop(id, checked) {
        await AppDB.ambientSounds.update(id, { loop: !!checked });
    },

    async editTags(id) {
        const s = await AppDB.ambientSounds.get(id);
        if (!s) return;
        const str = prompt('标签（逗号或空格分隔）', (s.tags || []).join(', '));
        if (str === null) return;
        const tags = str.split(/[,，、\s]+/).map(t => t.trim()).filter(Boolean);
        if (tags.length === 0) {
            alert('至少需要 1 个标签');
            return;
        }
        await AppDB.ambientSounds.update(id, { tags });
        await this._renderLibrary();
    },

    async deleteItem(id) {
        if (!confirm('确认删除？')) return;
        await AppDB.ambientSounds.delete(id);
        await this._renderLibrary();
    }
};

// 用事件委托绑定 — 在 document 上挂一次，无论目标元素何时存在都能响应
// 比 getElementById + addEventListener 更鲁棒（避免时序 / 动态加载问题）
document.addEventListener('click', (e) => {
    const t = e.target;
    if (!t || !t.closest) return;
    // 主入口按钮（底部功能栏 + 折叠模式弹窗）
    if (t.closest('#ambient-btn')) {
        if (typeof vibrate === 'function') vibrate();
        AmbientUI.openModal();
        return;
    }
    // 弹窗内的固定按钮
    if (t.closest('#ambient-modal-close')) { AmbientUI.closeModal(); return; }
    if (t.closest('#ambient-search-btn')) { AmbientUI.search(); return; }
    if (t.closest('#ambient-add-confirm')) { AmbientUI.confirmAdd(); return; }
    if (t.closest('#ambient-add-cancel')) { AmbientUI.cancelAdd(); return; }
    // 弹窗背景点击关闭（点到 overlay 自身才关，点到内容区不关）
    if (t.id === 'ambient-modal') { AmbientUI.closeModal(); return; }
}, false);

document.addEventListener('change', (e) => {
    const t = e.target;
    if (!t || !t.id) return;
    if (t.id === 'ambient-enabled-toggle') AmbientUI.toggleEnabled(t.checked);
}, false);

document.addEventListener('input', (e) => {
    const t = e.target;
    if (!t || !t.id) return;
    if (t.id === 'ambient-master-vol') AmbientUI.changeMasterVolume(t.value);
}, false);

document.addEventListener('keydown', (e) => {
    const t = e.target;
    if (!t || !t.id) return;
    if (t.id === 'ambient-search-input' && e.key === 'Enter') AmbientUI.search();
}, false);
