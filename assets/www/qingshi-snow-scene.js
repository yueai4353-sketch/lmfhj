// qingshi-snow-scene.js
// 诉情 - 冷雪 3D 主页（Canvas 2D 伪 3D 实现，零依赖）
//
// 模块职责（红线）:
//   1) Canvas 2D 渲染：中心慢转大雪花 + 300 颗背景雪花 + 18 个远景雪团
//   2) 球面坐标 + 透视投影模拟 3D 旋转
//   3) Pointer 事件 360° 触摸旋转 + 惯性衰减
//   4) 不接 AI / 不写 AppDB / 不动 navigation —— 纯 UI 渲染层
//   5) 入口由 HTML 卡片承担(qingshi-entry-card),本模块不处理交互
//
// 加载顺序: qingshi-email-scheduler.js 之后, qingshi.js 之前
//
// 相机模型:
//   camera 隐式位于球面 (yaw, pitch, radius) 上,始终看向原点 (0,0,0)
//   投影:对 world 点先绕 Y 旋转 yaw,再绕 X 旋转 pitch,再 z + radius,得 view 坐标
//   yaw 方向: dx>0(右拖) → yaw -= dx*k → 世界点跟手右移
//   pitch 方向: dy>0(下拖) → pitch += dy*k → 世界上方物体下移(自然 drag)
//
// API: window.QingShiSnowScene
//   mount(canvas, hint)   - 一次性创建（创建 sprite/绑事件）
//   start()                - 启动 RAF（idempotent，含兜底 _resize）
//   stop()                 - 停 RAF（保留资源）
//   dispose()              - 完全销毁（解绑事件 / 释放 sprite）

const QingShiSnowScene = {

    // ===== 内部状态 =====
    _canvas: null,
    _ctx: null,
    _hint: null,
    _rafId: null,
    _mounted: false,

    _dpr: 1,
    _w: 0,
    _h: 0,

    // 相机（球面坐标）
    _yaw: 0,
    _pitch: 0.15,
    _radius: 6,
    _focal: 300,
    _vYaw: 0,
    _vPitch: 0,

    // 触摸状态
    _dragging: false,
    _lastX: 0,
    _lastY: 0,
    _downX: 0,
    _downY: 0,
    _downTime: 0,
    _activePointerId: null,

    // 场景对象
    _particles: null,
    _centerFlake: { rotation: 0 },

    // 离屏 sprite（普通 canvas, 兼容性优于 OffscreenCanvas）
    _flakeSprite: null,         // 粒子用,简单 64x64
    _centerFlakeSprite: null,   // 中心雪花 96x96 繁杂多级
    _puffSprite: null,          // 远景雪团 128x128 柔模糊
    _puffs: null,               // 18 个 puff 球面分布数据

    // 事件 handler 引用（dispose 解绑用）
    _onPointerDown: null,
    _onPointerMove: null,
    _onPointerUp: null,
    _onResize: null,

    // ===== 对外 API =====

    mount(canvas, hint) {
        if (this._mounted) return;
        if (!canvas || !canvas.getContext) {
            console.warn('[QingShiSnowScene] canvas 不可用');
            return;
        }
        const ctx = canvas.getContext('2d');
        if (!ctx) {
            console.warn('[QingShiSnowScene] 无 2D context');
            return;
        }

        this._canvas = canvas;
        this._ctx = ctx;
        this._hint = hint;

        this._buildSprites();
        this._buildParticles(300);
        this._buildPuffs(18);
        this._resize();
        this._bindEvents();

        this._mounted = true;
    },

    start() {
        if (!this._mounted) return;
        if (this._rafId) return;  // idempotent
        this._resize();  // 兜底: start 时 layout 已稳定, 确保 w/h/focal 正确
        const loop = () => {
            this._rafId = requestAnimationFrame(loop);
            this._update();
            this._render();
        };
        this._rafId = requestAnimationFrame(loop);
    },

    stop() {
        if (this._rafId) {
            cancelAnimationFrame(this._rafId);
            this._rafId = null;
        }
    },

    dispose() {
        this.stop();
        this._unbindEvents();
        this._particles = null;
        this._flakeSprite = null;
        this._centerFlakeSprite = null;
        this._puffSprite = null;
        this._puffs = null;
        this._canvas = null;
        this._ctx = null;
        this._hint = null;
        this._mounted = false;
    },

    // ===== 初始化 =====

    _buildSprites() {
        // 雪花 sprite (64x64 共享给所有粒子)
        const fc = document.createElement('canvas');
        fc.width = 64; fc.height = 64;
        const fctx = fc.getContext('2d');
        fctx.translate(32, 32);
        fctx.strokeStyle = 'rgba(255,255,255,0.95)';
        fctx.lineWidth = 2.4;
        fctx.lineCap = 'round';
        for (let i = 0; i < 6; i++) {
            fctx.save();
            fctx.rotate((Math.PI / 3) * i);
            fctx.beginPath();
            fctx.moveTo(0, 0);
            fctx.lineTo(0, 26);
            fctx.moveTo(0, 14);
            fctx.lineTo(-6, 20);
            fctx.moveTo(0, 14);
            fctx.lineTo(6, 20);
            fctx.moveTo(0, 8);
            fctx.lineTo(-4, 12);
            fctx.moveTo(0, 8);
            fctx.lineTo(4, 12);
            fctx.stroke();
            fctx.restore();
        }
        // 中心小亮点
        fctx.fillStyle = 'rgba(255,255,255,1)';
        fctx.beginPath();
        fctx.arc(0, 0, 2.5, 0, Math.PI * 2);
        fctx.fill();
        this._flakeSprite = fc;

        // 中心雪花 sprite (96x96, 繁杂多级)
        this._buildCenterFlakeSprite();

        // 远景雪团 sprite (128x128, 柔模糊云絮)
        this._buildPuffSprite();
    },

    _buildCenterFlakeSprite() {
        const lc = document.createElement('canvas');
        lc.width = 96; lc.height = 96;
        const lctx = lc.getContext('2d');
        lctx.translate(48, 48);

        // 外层 6 主干 + 多级侧枝 + 末端水晶点
        lctx.strokeStyle = 'rgba(255,255,255,0.9)';
        lctx.lineWidth = 2.5;
        lctx.lineCap = 'round';
        for (let i = 0; i < 6; i++) {
            lctx.save();
            lctx.rotate((Math.PI / 3) * i);
            // 主干 + 多级侧枝
            lctx.beginPath();
            lctx.moveTo(0, 0);
            lctx.lineTo(0, 38);
            lctx.moveTo(0, 30);
            lctx.lineTo(-4, 36);
            lctx.moveTo(0, 30);
            lctx.lineTo(4, 36);
            lctx.moveTo(0, 22);
            lctx.lineTo(-8, 28);
            lctx.moveTo(0, 22);
            lctx.lineTo(8, 28);
            lctx.moveTo(0, 14);
            lctx.lineTo(-5, 18);
            lctx.moveTo(0, 14);
            lctx.lineTo(5, 18);
            lctx.stroke();
            // 末端水晶点
            lctx.fillStyle = 'rgba(255,255,255,0.95)';
            lctx.beginPath();
            lctx.arc(0, 38, 1.6, 0, Math.PI * 2);
            lctx.fill();
            lctx.beginPath();
            lctx.arc(-8, 28, 1.2, 0, Math.PI * 2);
            lctx.fill();
            lctx.beginPath();
            lctx.arc(8, 28, 1.2, 0, Math.PI * 2);
            lctx.fill();
            lctx.restore();
        }

        // 内层小六角(旋转 30° 错开,半透明)
        lctx.save();
        lctx.rotate(Math.PI / 6);
        lctx.strokeStyle = 'rgba(255,255,255,0.6)';
        lctx.lineWidth = 1.5;
        for (let i = 0; i < 6; i++) {
            lctx.save();
            lctx.rotate((Math.PI / 3) * i);
            lctx.beginPath();
            lctx.moveTo(0, 0);
            lctx.lineTo(0, 16);
            lctx.moveTo(0, 12);
            lctx.lineTo(-2.5, 15);
            lctx.moveTo(0, 12);
            lctx.lineTo(2.5, 15);
            lctx.stroke();
            lctx.restore();
        }
        lctx.restore();

        // 中心光晕 + 内核
        const grad = lctx.createRadialGradient(0, 0, 0, 0, 0, 8);
        grad.addColorStop(0,    'rgba(255,255,255,1)');
        grad.addColorStop(0.5,  'rgba(220,235,250,0.7)');
        grad.addColorStop(1,    'rgba(220,235,250,0)');
        lctx.fillStyle = grad;
        lctx.beginPath();
        lctx.arc(0, 0, 8, 0, Math.PI * 2);
        lctx.fill();
        lctx.fillStyle = 'rgba(255,255,255,1)';
        lctx.beginPath();
        lctx.arc(0, 0, 2.5, 0, Math.PI * 2);
        lctx.fill();

        this._centerFlakeSprite = lc;
    },

    _buildPuffSprite() {
        const pc = document.createElement('canvas');
        pc.width = 128; pc.height = 128;
        const pctx = pc.getContext('2d');
        // lighter 模式让 3 个错位 radial gradient 累加,形成不规则团块感
        pctx.globalCompositeOperation = 'lighter';
        const grads = [
            { cx: 64, cy: 64, r: 60 },
            { cx: 50, cy: 70, r: 45 },
            { cx: 80, cy: 55, r: 40 }
        ];
        for (const g of grads) {
            const grad = pctx.createRadialGradient(g.cx, g.cy, 0, g.cx, g.cy, g.r);
            grad.addColorStop(0,    'rgba(255,255,255,0.35)');
            grad.addColorStop(0.5,  'rgba(220,232,245,0.20)');
            grad.addColorStop(1,    'rgba(220,232,245,0)');
            pctx.fillStyle = grad;
            pctx.fillRect(0, 0, 128, 128);
        }
        pctx.globalCompositeOperation = 'source-over';
        this._puffSprite = pc;
    },

    _buildPuffs(count) {
        const arr = [];
        const r = 12;
        for (let i = 0; i < count; i++) {
            // 球面均匀分布: phi=acos(2v-1) 让 cos(phi) 均匀,避免两极聚集
            const u = Math.random();
            const v = Math.random();
            const theta = u * Math.PI * 2;
            const phi = Math.acos(2 * v - 1);
            arr.push({
                x: r * Math.sin(phi) * Math.cos(theta),
                y: r * Math.cos(phi),
                z: r * Math.sin(phi) * Math.sin(theta),
                sizeMul: 0.8 + Math.random() * 0.8,
                alphaMul: 0.4 + Math.random() * 0.3
            });
        }
        this._puffs = arr;
    },

    _buildParticles(count) {
        const arr = [];
        const sizes = [4, 6, 9];
        for (let i = 0; i < count; i++) {
            arr.push({
                x: (Math.random() - 0.5) * 20,
                y: (Math.random() - 0.5) * 20,
                z: (Math.random() - 0.5) * 20,
                vx: (Math.random() - 0.5) * 0.006,
                vy: -0.005 - Math.random() * 0.010,
                vz: (Math.random() - 0.5) * 0.006,
                baseSize: sizes[Math.floor(Math.random() * sizes.length)]
            });
        }
        this._particles = arr;
    },

    // ===== 事件绑定 =====

    _bindEvents() {
        const c = this._canvas;
        this._onPointerDown = (e) => {
            if (this._activePointerId !== null) return;
            this._activePointerId = e.pointerId;
            this._dragging = true;
            this._lastX = this._downX = e.clientX;
            this._lastY = this._downY = e.clientY;
            this._downTime = Date.now();
            this._vYaw = 0;
            this._vPitch = 0;
            try { c.setPointerCapture(e.pointerId); } catch {}
        };
        this._onPointerMove = (e) => {
            if (!this._dragging || e.pointerId !== this._activePointerId) return;
            const dx = e.clientX - this._lastX;
            const dy = e.clientY - this._lastY;
            this._yaw   -= dx * 0.006;
            this._pitch += dy * 0.006;  // dy>0(向下拖) → pitch+ → 上方物体下移(跟手感)
            const lim = Math.PI / 2 - 0.1;
            if (this._pitch > lim) this._pitch = lim;
            if (this._pitch < -lim) this._pitch = -lim;
            this._vYaw   = -dx * 0.006;
            this._vPitch =  dy * 0.006;
            this._lastX = e.clientX;
            this._lastY = e.clientY;
        };
        this._onPointerUp = (e) => {
            if (e.pointerId !== this._activePointerId) return;
            this._dragging = false;
            this._activePointerId = null;
            try { c.releasePointerCapture(e.pointerId); } catch {}
        };
        this._onResize = () => this._resize();

        c.addEventListener('pointerdown', this._onPointerDown);
        c.addEventListener('pointermove', this._onPointerMove);
        c.addEventListener('pointerup', this._onPointerUp);
        c.addEventListener('pointercancel', this._onPointerUp);
        window.addEventListener('resize', this._onResize);
    },

    _unbindEvents() {
        const c = this._canvas;
        if (c) {
            c.removeEventListener('pointerdown', this._onPointerDown);
            c.removeEventListener('pointermove', this._onPointerMove);
            c.removeEventListener('pointerup', this._onPointerUp);
            c.removeEventListener('pointercancel', this._onPointerUp);
        }
        if (this._onResize) window.removeEventListener('resize', this._onResize);
    },

    _resize() {
        const c = this._canvas;
        if (!c) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = c.clientWidth || 1;
        const h = c.clientHeight || 1;
        c.width = Math.max(1, Math.floor(w * dpr));
        c.height = Math.max(1, Math.floor(h * dpr));
        this._dpr = dpr;
        this._w = w;
        this._h = h;
        // focal 自适应屏幕,保证物体相对占比稳定
        this._focal = Math.min(w, h) * 0.6;
        this._ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    },

    // ===== 投影（world → screen）=====

    _project(p) {
        const cy = Math.cos(this._yaw),  sy = Math.sin(this._yaw);
        const x1 = p.x * cy - p.z * sy;
        const z1 = p.x * sy + p.z * cy;
        const y1 = p.y;
        const cp = Math.cos(this._pitch), sp = Math.sin(this._pitch);
        const y2 = y1 * cp - z1 * sp;
        const z2 = y1 * sp + z1 * cp;
        const x2 = x1;
        const z3 = z2 + this._radius;
        if (z3 < 0.1) return null;  // 相机后方剔除
        const sx_screen = x2 / z3 * this._focal + this._w / 2;
        const sy_screen = -y2 / z3 * this._focal + this._h / 2;
        return { sx: sx_screen, sy: sy_screen, scale: this._focal / z3, z: z3 };
    },

    // ===== 帧更新 =====

    _update() {
        // 触摸惯性衰减
        if (!this._dragging) {
            if (Math.abs(this._vYaw) > 0.0001 || Math.abs(this._vPitch) > 0.0001) {
                this._yaw   += this._vYaw;
                this._pitch += this._vPitch;
                const lim = Math.PI / 2 - 0.1;
                if (this._pitch > lim) { this._pitch = lim; this._vPitch = 0; }
                if (this._pitch < -lim) { this._pitch = -lim; this._vPitch = 0; }
                this._vYaw   *= 0.96;
                this._vPitch *= 0.96;
            }
        }

        // 粒子下落 + wrap
        const ps = this._particles;
        for (let i = 0; i < ps.length; i++) {
            const p = ps[i];
            p.x += p.vx;
            p.y += p.vy;
            p.z += p.vz;
            if (p.y < -10) p.y = 10;
            if (p.y >  10) p.y = -10;
            if (p.x < -10) p.x = 10;
            if (p.x >  10) p.x = -10;
            if (p.z < -10) p.z = 10;
            if (p.z >  10) p.z = -10;
        }

        // 中心雪花自旋
        this._centerFlake.rotation += 0.003;
    },

    // ===== 渲染 =====

    _render() {
        const ctx = this._ctx;
        if (!ctx) return;
        ctx.clearRect(0, 0, this._w, this._h);

        const items = [];
        const W = this._w, H = this._h;

        // 中心雪花
        const centerProj = this._project({ x: 0, y: 0, z: 0 });
        if (centerProj) {
            items.push({ proj: centerProj, kind: 'center', rotation: this._centerFlake.rotation });
        }

        // 远景雪团 puff (球面 r=12 分布,跟相机视差,fog alpha 衰减)
        const pfs = this._puffs;
        for (let i = 0; i < pfs.length; i++) {
            const pf = pfs[i];
            const proj = this._project(pf);
            if (!proj) continue;
            const sz = 128 * proj.scale * 0.04 * pf.sizeMul;
            const half = sz * 0.5;
            if (proj.sx < -half || proj.sx > W + half) continue;
            if (proj.sy < -half || proj.sy > H + half) continue;
            items.push({ proj, kind: 'puff', sz, alphaMul: pf.alphaMul });
        }

        // 粒子（含屏幕外剔除 + sz 预算）
        const ps = this._particles;
        for (let i = 0; i < ps.length; i++) {
            const p = ps[i];
            const proj = this._project(p);
            if (!proj) continue;
            const sz = p.baseSize * proj.scale * 0.04;
            if (sz < 0.5) continue;
            const half = sz * 0.5;
            if (proj.sx < -half || proj.sx > W + half) continue;
            if (proj.sy < -half || proj.sy > H + half) continue;
            items.push({ proj, kind: 'particle', sz });
        }

        // z 倒序（远先画）
        items.sort((a, b) => b.proj.z - a.proj.z);

        for (let i = 0; i < items.length; i++) {
            const it = items[i];
            const proj = it.proj;
            if (it.kind === 'center') {
                const sz = 96 * proj.scale * 0.04;
                // 底层(反向慢转, 半透明) - 制造水晶折射感
                ctx.save();
                ctx.translate(proj.sx, proj.sy);
                ctx.rotate(-it.rotation * 0.4);
                ctx.globalAlpha = 0.5;
                ctx.drawImage(this._centerFlakeSprite, -sz / 2, -sz / 2, sz, sz);
                ctx.restore();
                // 上层(正向, 主结构)
                ctx.save();
                ctx.translate(proj.sx, proj.sy);
                ctx.rotate(it.rotation);
                ctx.globalAlpha = 0.95;
                ctx.drawImage(this._centerFlakeSprite, -sz / 2, -sz / 2, sz, sz);
                ctx.restore();
            } else if (it.kind === 'puff') {
                ctx.save();
                ctx.globalAlpha = it.alphaMul * Math.min(1, 8 / proj.z);
                ctx.drawImage(this._puffSprite, proj.sx - it.sz / 2, proj.sy - it.sz / 2, it.sz, it.sz);
                ctx.restore();
            } else {
                const sz = it.sz;
                const alpha = Math.min(0.9, 0.3 + proj.scale * 0.005);
                ctx.save();
                ctx.globalAlpha = alpha;
                ctx.drawImage(this._flakeSprite, proj.sx - sz / 2, proj.sy - sz / 2, sz, sz);
                ctx.restore();
            }
        }
    }
};

window.QingShiSnowScene = QingShiSnowScene;
console.log('✅ QingShiSnowScene 模块已加载');
