// 第二页桌面 - 照片墙 widget(3 槽位 + 图片来源选择弹窗 + URL 输入弹窗)
// 弹窗结构复用 widget-customize-modal / widget-url-modal 的 CSS class，视觉与第一页 home-widget 一致
// 数据存 AppDB.appSettings.page2_photo_grid = [dataURL_or_httpURL, ...] 长度 3
(function () {
    const STORAGE_KEY = 'page2_photo_grid';
    const SLOT_COUNT = 4;
    const cache = new Array(SLOT_COUNT).fill(null);
    let currentSlotIndex = -1;
    let fileInput = null;

    function ensureFileInput() {
        if (fileInput) return fileInput;
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = 'image/*,video/*';
        inp.style.display = 'none';
        inp.addEventListener('change', onFileChange);
        document.body.appendChild(inp);
        fileInput = inp;
        return inp;
    }

    function p2IsVideoUrl(url) {
        if (!url) return false;
        const path = String(url).split('?')[0].split('#')[0].toLowerCase();
        return /\.(mp4|webm|mov|m4v|ogv|ogg)$/.test(path);
    }

    function p2ReadMedia(v) {
        if (v === null || v === undefined) return null;
        if (typeof v === 'string') {
            if (!v) return null;
            return { kind: 'image', url: v };
        }
        if (typeof v === 'object' && v.url) {
            return { kind: v.kind === 'video' ? 'video' : 'image', url: v.url };
        }
        return null;
    }

    function fileToDataUrl(file) {
        return new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => resolve(r.result);
            r.onerror = () => reject(new Error('FileReader error'));
            r.readAsDataURL(file);
        });
    }

    async function onFileChange(e) {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!file || currentSlotIndex < 0) return;
        const isVideo = file.type.startsWith('video/');
        const isImage = file.type.startsWith('image/');
        if (!isVideo && !isImage) return;
        try {
            let dataUrl;
            if (isVideo) {
                // 视频大小限制 10MB
                if (file.size > 10 * 1024 * 1024) {
                    alert('视频文件不能超过 10MB');
                    return;
                }
                dataUrl = await fileToDataUrl(file);
                await applyImage(dataUrl, 'video');
                return;
            }
            // 只对 jpeg 压缩；png/gif/webp/apng 等保留原数据以维持透明/动画
            const isJpeg = file.type === 'image/jpeg';
            if (isJpeg && typeof compressImageFile === 'function') {
                try {
                    dataUrl = await compressImageFile(file, 600, 0.75);
                } catch (_) {
                    dataUrl = await fileToDataUrl(file);
                }
            } else {
                dataUrl = await fileToDataUrl(file);
            }
            await applyImage(dataUrl, 'image');
        } catch (err) {
            console.error('[page2-photos] upload failed:', err);
        }
    }

    async function applyImage(url, kind) {
        if (currentSlotIndex < 0 || currentSlotIndex >= SLOT_COUNT) return;
        if (url === null || url === undefined) {
            cache[currentSlotIndex] = null;
        } else {
            cache[currentSlotIndex] = { kind: (kind === 'video' ? 'video' : 'image'), url: url };
        }
        renderSlot(currentSlotIndex);
        await save();
    }

    function renderSlot(i) {
        const el = document.querySelector('.p2-photo-slot[data-slot="' + i + '"]');
        if (!el) return;
        // 总是先清旧 video
        const oldVideo = el.querySelector(':scope > .media-video');
        if (oldVideo) oldVideo.remove();
        const media = cache[i];
        if (!media) {
            el.style.backgroundImage = '';
            el.style.backgroundColor = '';  // 还原 CSS 默认灰底
            return;
        }
        if (media.kind === 'video') {
            el.style.backgroundImage = '';
            const video = document.createElement('video');
            video.className = 'media-video';
            video.autoplay = true;
            video.loop = true;
            video.muted = true;
            video.setAttribute('playsinline', '');
            video.setAttribute('muted', '');
            video.src = media.url;
            el.appendChild(video);
            const p = video.play();
            if (p && typeof p.catch === 'function') p.catch(() => {});
        } else {
            el.style.backgroundImage = 'url("' + media.url + '")';
        }
        // PNG/透明媒体透底：清掉 slot 自身灰底
        el.style.backgroundColor = 'transparent';
    }

    async function load() {
        try {
            if (window.AppDBReady) await window.AppDBReady;
            if (!window.AppDB) return;
            const rec = await AppDB.appSettings.get(STORAGE_KEY);
            const arr = rec && rec.value;
            if (Array.isArray(arr)) {
                for (let i = 0; i < SLOT_COUNT; i++) cache[i] = p2ReadMedia(arr[i]);
            }
            for (let i = 0; i < SLOT_COUNT; i++) renderSlot(i);
        } catch (err) {
            console.error('[page2-photos] load failed:', err);
        }
    }

    async function save() {
        try {
            if (!window.AppDB) return;
            await AppDB.appSettings.put({ key: STORAGE_KEY, value: cache });
        } catch (err) {
            console.error('[page2-photos] save failed:', err);
        }
    }

    function showModal(modal) {
        if (!modal) return;
        modal.classList.add('show');
        const content = modal.querySelector('.modal-content');
        if (content) {
            content.style.opacity = '1';
            content.style.transform = 'translateY(0)';
        }
    }

    function hideModal(modal) {
        if (modal) modal.classList.remove('show');
    }

    function bindModals() {
        const sourceModal = document.getElementById('p2-photo-source-modal');
        const urlModal = document.getElementById('p2-photo-url-modal');
        const selLocal = document.getElementById('p2-photo-select-local');
        const selUrl = document.getElementById('p2-photo-select-url');
        const selClear = document.getElementById('p2-photo-select-clear');
        const selEffect = document.getElementById('p2-photo-select-effect');
        const sourceClose = document.getElementById('p2-photo-source-close');
        const urlClose = document.getElementById('p2-photo-url-close');
        const urlCancel = document.getElementById('p2-photo-url-cancel');
        const urlConfirm = document.getElementById('p2-photo-url-confirm');
        const urlInput = document.getElementById('p2-photo-url-input');

        if (selLocal) {
            selLocal.addEventListener('click', (e) => {
                e.stopPropagation();
                e.preventDefault();
                if (typeof vibrate === 'function') vibrate();
                hideModal(sourceModal);
                ensureFileInput();
                fileInput.click();
            });
        }
        if (selUrl) {
            selUrl.addEventListener('click', (e) => {
                e.stopPropagation();
                if (typeof vibrate === 'function') vibrate();
                hideModal(sourceModal);
                if (urlInput) urlInput.value = '';
                showModal(urlModal);
            });
        }
        if (selClear) {
            selClear.addEventListener('click', async (e) => {
                e.stopPropagation();
                if (typeof vibrate === 'function') vibrate();
                hideModal(sourceModal);
                await applyImage(null);
            });
        }
        if (selEffect) {
            selEffect.addEventListener('click', (e) => {
                e.stopPropagation();
                if (typeof vibrate === 'function') vibrate();
                hideModal(sourceModal);
                if (window.PhotoEffect && currentSlotIndex >= 0 && currentSlotIndex < SLOT_COUNT) {
                    PhotoEffect.openConfig('photo-effect-p2-' + currentSlotIndex);
                }
            });
        }
        if (sourceClose) {
            sourceClose.addEventListener('click', (e) => {
                e.stopPropagation();
                hideModal(sourceModal);
                if (typeof vibrate === 'function') vibrate();
            });
        }
        if (urlClose) {
            urlClose.addEventListener('click', (e) => {
                e.stopPropagation();
                hideModal(urlModal);
                if (typeof vibrate === 'function') vibrate();
            });
        }
        if (urlCancel) {
            urlCancel.addEventListener('click', (e) => {
                e.stopPropagation();
                hideModal(urlModal);
                if (typeof vibrate === 'function') vibrate();
            });
        }
        if (urlConfirm) {
            urlConfirm.addEventListener('click', async (e) => {
                e.stopPropagation();
                const url = urlInput ? urlInput.value.trim() : '';
                if (!url) return;
                const kind = p2IsVideoUrl(url) ? 'video' : 'image';
                await applyImage(url, kind);
                hideModal(urlModal);
                if (typeof vibrate === 'function') vibrate();
            });
        }
        if (urlInput) {
            urlInput.addEventListener('keypress', (e) => {
                if (e.key === 'Enter' && urlConfirm) urlConfirm.click();
            });
        }
    }

    function bindSlots() {
        const sourceModal = document.getElementById('p2-photo-source-modal');
        document.querySelectorAll('.p2-photo-slot').forEach(el => {
            el.addEventListener('click', (e) => {
                e.stopPropagation();
                const idx = parseInt(el.getAttribute('data-slot'), 10);
                if (isNaN(idx) || idx < 0 || idx >= SLOT_COUNT) return;
                currentSlotIndex = idx;
                showModal(sourceModal);
                if (typeof vibrate === 'function') vibrate();
            });
        });
    }

    function init() {
        ensureFileInput();
        bindSlots();
        bindModals();
        load();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();

// 照片墙局部动效引擎（雨/雪）— 4 个位置独立配置
// 第一页 home-widget（背景）+ 第二页 photo-slot × 3
// DB key: photo-effect-widget, photo-effect-p2-0/1/2
// 每条配置: { enabled, type:'rain'|'snow', intensity:1-4, angle:0-359 }
//
// 性能策略: 离开所属页时清空粒子 DOM（layer.innerHTML/element.remove），
//           回到所属页时按 DB 配置重新生成。监听 home-page-changed 事件。
(function () {
    const TARGETS = {
        'photo-effect-widget':  { type: 'widget',                 pageIndex: 0 },
        'photo-effect-p2-0':    { type: 'slot', slotIndex: 0,     pageIndex: 1 },
        'photo-effect-p2-1':    { type: 'slot', slotIndex: 1,     pageIndex: 1 },
        'photo-effect-p2-2':    { type: 'slot', slotIndex: 2,     pageIndex: 1 },
        'photo-effect-p2-3':    { type: 'slot', slotIndex: 3,     pageIndex: 1 }
    };

    // 强度参数: n=粒子数, dMin/dMax=动画 duration（秒），完全复刻 DynamicWeather
    const PARAMS = {
        rain: {
            1: { n: 50,  dMin: 4.5, dMax: 6   },  // 小雨（图片范围小，整体放慢约 30%）
            2: { n: 80,  dMin: 3,   dMax: 4.5 },  // 中雨
            3: { n: 120, dMin: 2,   dMax: 3.5 },  // 大雨
            4: { n: 150, dMin: 1.5, dMax: 2.5 }   // 暴雨
        },
        snow: {
            1: { n: 60,  dMin: 10, dMax: 18 },    // 小雪
            2: { n: 100, dMin: 8,  dMax: 14 },    // 中雪
            3: { n: 150, dMin: 6,  dMax: 12 },    // 大雪
            4: { n: 200, dMin: 4,  dMax: 10 }     // 暴雪
        }
    };

    const SNOW_SYMBOLS = ['❅', '❅', '❆', '*', '⊹'];
    const DEFAULT_CFG = { enabled: false, type: 'rain', intensity: 2, angle: 0 };

    const PhotoEffect = {
        configs: {},
        currentPageIndex: 0,

        async init() {
            // 加载所有位置配置
            try {
                if (window.AppDBReady) await window.AppDBReady;
            } catch (_) {}
            if (window.AppDB) {
                for (const key of Object.keys(TARGETS)) {
                    try {
                        const rec = await AppDB.appSettings.get(key);
                        const stored = (rec && rec.value && typeof rec.value === 'object') ? rec.value : {};
                        this.configs[key] = Object.assign({}, DEFAULT_CFG, stored);
                    } catch (err) {
                        console.error('[PhotoEffect] load failed:', key, err);
                        this.configs[key] = Object.assign({}, DEFAULT_CFG);
                    }
                }
            } else {
                for (const key of Object.keys(TARGETS)) {
                    this.configs[key] = Object.assign({}, DEFAULT_CFG);
                }
            }

            // 监听 home page 切换
            document.addEventListener('home-page-changed', (e) => {
                const idx = e && e.detail && typeof e.detail.index === 'number' ? e.detail.index : null;
                if (idx === null) return;
                this.currentPageIndex = idx;
                this.onPageChange(idx);
            });

            // 绑定配置 modal 控件
            this.bindModal();

            // 检测初始 active 页
            const pages = document.querySelectorAll('.home-page');
            let activeIdx = -1;
            for (let i = 0; i < pages.length; i++) {
                if (pages[i].classList.contains('active')) { activeIdx = i; break; }
            }
            this.currentPageIndex = activeIdx >= 0 ? activeIdx : 0;
            this.onPageChange(this.currentPageIndex);
        },

        getContainer(key) {
            const meta = TARGETS[key];
            if (!meta) return null;
            if (meta.type === 'widget') {
                return document.getElementById('home-widget');
            }
            if (meta.type === 'slot') {
                return document.querySelector('.p2-photo-slot[data-slot="' + meta.slotIndex + '"]');
            }
            return null;
        },

        clearAt(key) {
            const container = this.getContainer(key);
            if (!container) return;
            const layer = container.querySelector('.photo-effect-layer');
            if (layer) layer.remove();
        },

        renderAt(key) {
            const container = this.getContainer(key);
            if (!container) return;
            const cfg = this.configs[key];
            if (!cfg || !cfg.enabled) return;

            const w = container.clientWidth;
            const h = container.clientHeight;
            if (w === 0 || h === 0) return;

            // 双保险:先清空已有 layer
            this.clearAt(key);

            const layer = document.createElement('div');
            layer.className = 'photo-effect-layer';
            container.appendChild(layer);

            const params = PARAMS[cfg.type] && PARAMS[cfg.type][cfg.intensity];
            if (!params) return;

            // 360° 任意角度: angle 逆时针, 0°=向下, 45°=左下, 90°=向左, 180°=向上, 270°=向右
            const userAngle = ((cfg.angle || 0) % 360);
            const rad = (-userAngle) * Math.PI / 180;
            const dx = Math.sin(rad);
            const dy = Math.cos(rad);

            // 总旅程距离 = 1.5 倍对角线（保证粒子穿越容器）
            const r = Math.hypot(w, h) * 1.5;

            // 反方向起点偏移（让粒子从入口边缘进入）
            const startOffsetX = -dx * r * 0.5;
            const startOffsetY = -dy * r * 0.5;
            const endX = dx * r;
            const endY = dy * r;

            for (let i = 0; i < params.n; i++) {
                const p = document.createElement('div');
                p.className = 'photo-effect-particle ' + cfg.type;

                const sx = startOffsetX + Math.random() * w;
                const sy = startOffsetY + Math.random() * h;
                const dur = params.dMin + Math.random() * (params.dMax - params.dMin);
                const delayNeg = Math.random() * dur; // 负 delay 让粒子立即从动画中段开始

                p.style.left = sx + 'px';
                p.style.top = sy + 'px';
                p.style.setProperty('--drift-x', endX + 'px');
                p.style.setProperty('--drift-y', endY + 'px');
                p.style.animationDuration = dur + 's';
                p.style.animationDelay = (-delayNeg) + 's';

                if (cfg.type === 'rain') {
                    // 雨线方向沿运动方向：rotate(+userAngle) 让雨滴头(box 底端)朝运动方向
                    // dx 用 sin(-θ) 已实现"逆时针运动",rotate 不再取负
                    p.style.setProperty('--rotate-deg', userAngle + 'deg');
                } else if (cfg.type === 'snow') {
                    p.textContent = SNOW_SYMBOLS[Math.floor(Math.random() * SNOW_SYMBOLS.length)];
                    p.style.fontSize = (8 + Math.random() * 8) + 'px';
                }

                layer.appendChild(p);
            }
        },

        onPageChange(idx) {
            // 切到 idx 页:清空所有 target,只 render 属于 idx 页且 enabled 的
            for (const key of Object.keys(TARGETS)) {
                this.clearAt(key);
                if (TARGETS[key].pageIndex === idx) {
                    this.renderAt(key);
                }
            }
        },

        async applyConfig(key, cfg) {
            this.configs[key] = Object.assign({}, DEFAULT_CFG, cfg);
            try {
                if (window.AppDB) {
                    await AppDB.appSettings.put({ key: key, value: this.configs[key] });
                }
            } catch (err) {
                console.error('[PhotoEffect] save failed:', key, err);
            }
            const meta = TARGETS[key];
            if (meta && meta.pageIndex === this.currentPageIndex) {
                this.clearAt(key);
                if (this.configs[key].enabled) this.renderAt(key);
            }
        },

        openConfig(key) {
            const modal = document.getElementById('photo-effect-modal');
            if (!modal) return;
            modal.dataset.targetKey = key;
            const cfg = this.configs[key] || DEFAULT_CFG;
            this.fillModal(cfg);
            modal.classList.add('show');
            const content = modal.querySelector('.modal-content');
            if (content) {
                content.style.opacity = '1';
                content.style.transform = 'translateY(0)';
            }
        },

        closeConfig() {
            const modal = document.getElementById('photo-effect-modal');
            if (modal) modal.classList.remove('show');
        },

        fillModal(cfg) {
            const modal = document.getElementById('photo-effect-modal');
            if (!modal) return;
            const enabled = !!cfg.enabled;
            const type = cfg.type || 'rain';
            const intensity = cfg.intensity || 2;
            const angle = (typeof cfg.angle === 'number') ? cfg.angle : 0;

            modal.querySelectorAll('.effect-enable-btn').forEach(b => {
                b.classList.toggle('active', (b.dataset.val === 'on') === enabled);
            });
            modal.querySelectorAll('.effect-type-btn').forEach(b => {
                b.classList.toggle('active', b.dataset.type === type);
            });
            modal.querySelectorAll('.effect-intensity-btn').forEach(b => {
                b.classList.toggle('active', parseInt(b.dataset.int, 10) === intensity);
            });
            const slider = modal.querySelector('.effect-angle-slider');
            const valueLabel = modal.querySelector('.effect-angle-value');
            const arrow = modal.querySelector('.effect-angle-arrow');
            if (slider) slider.value = String(angle);
            if (valueLabel) valueLabel.textContent = angle + '°';
            if (arrow) arrow.style.transform = 'rotate(' + angle + 'deg)';
        },

        readModal() {
            const modal = document.getElementById('photo-effect-modal');
            if (!modal) return Object.assign({}, DEFAULT_CFG);
            const enabledBtn = modal.querySelector('.effect-enable-btn.active');
            const typeBtn = modal.querySelector('.effect-type-btn.active');
            const intensityBtn = modal.querySelector('.effect-intensity-btn.active');
            const slider = modal.querySelector('.effect-angle-slider');
            return {
                enabled: enabledBtn ? enabledBtn.dataset.val === 'on' : false,
                type: typeBtn ? typeBtn.dataset.type : 'rain',
                intensity: intensityBtn ? parseInt(intensityBtn.dataset.int, 10) : 2,
                angle: slider ? (parseInt(slider.value, 10) || 0) : 0
            };
        },

        bindModal() {
            const modal = document.getElementById('photo-effect-modal');
            if (!modal) return;

            const bindExclusive = (selector) => {
                modal.querySelectorAll(selector).forEach(b => {
                    b.addEventListener('click', (e) => {
                        e.stopPropagation();
                        modal.querySelectorAll(selector).forEach(x => x.classList.remove('active'));
                        b.classList.add('active');
                    });
                });
            };
            bindExclusive('.effect-enable-btn');
            bindExclusive('.effect-type-btn');
            bindExclusive('.effect-intensity-btn');

            const slider = modal.querySelector('.effect-angle-slider');
            const valueLabel = modal.querySelector('.effect-angle-value');
            const arrow = modal.querySelector('.effect-angle-arrow');
            if (slider) {
                slider.addEventListener('input', () => {
                    const v = parseInt(slider.value, 10) || 0;
                    if (valueLabel) valueLabel.textContent = v + '°';
                    if (arrow) arrow.style.transform = 'rotate(' + v + 'deg)';
                });
            }

            ['photo-effect-close', 'photo-effect-cancel'].forEach(id => {
                const el = document.getElementById(id);
                if (el) {
                    el.addEventListener('click', (e) => {
                        e.stopPropagation();
                        this.closeConfig();
                        if (typeof vibrate === 'function') vibrate();
                    });
                }
            });

            const confirmBtn = document.getElementById('photo-effect-confirm');
            if (confirmBtn) {
                confirmBtn.addEventListener('click', async (e) => {
                    e.stopPropagation();
                    const key = modal.dataset.targetKey;
                    if (!key) return;
                    const cfg = this.readModal();
                    await this.applyConfig(key, cfg);
                    this.closeConfig();
                    if (typeof vibrate === 'function') vibrate();
                });
            }
        }
    };

    window.PhotoEffect = PhotoEffect;

    function start() {
        PhotoEffect.init();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }
})();
