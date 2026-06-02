/**
 * 公告弹窗系统
 * 
 * 功能：
 * 1. 正版声明 + 免责声明 + 更新日志 三合一
 * 2. 每个区块可折叠，记住用户折叠偏好
 * 3. 改 version 即可让所有用户重新看到公告
 * 4. 日间/夜间模式自动适配（CSS 继承 .night-mode）
 */

// ==================== 公告内容（修改这里即可） ====================
const ANNOUNCEMENT = {
    version: '2025.06.02',           // ← 改这个版本号 → 所有用户重新弹出
    title: '连绵雨 · 天气预报',
    sections: [
        {
            id: 'statement',
            icon: '📢',
            heading: '正版声明',
            defaultOpen: true,
            content: `连绵雨3.25已正式停售，并且仅在售前群和小红书进行售卖！
            三次开售价格一直为12.9元，无任何其他私人或公共购入渠道！！
如果3.25日之后购入或不是此价格购入者均为二盗贩子倒卖！！！
倒卖者未经任何授权，行为极其恶劣，严重侵权！！！
我现在并未加激活系统仅是方便我的用户使用，但若有人再度倒卖，使用倒卖者购入的用户您将会直接丢失您的所有数据，并且无法再打开此网站！
若您是通过非官方渠道购买，请立刻找其退款并在小红书@连绵雨rain进行举报，谢谢！！！`
        },
        {
            id: 'disclaimer',
            icon: '⚖️',
            heading: '免责声明',
            defaultOpen: false,
            content: `本产品仅供娱乐使用，AI 生成的内容不代表开发者立场。
用户应自行判断 AI 回复内容的真实性和适当性。
使用本产品即表示您同意以上条款。`
        },
        {
            id: 'changelog',
            icon: '🔄',
            heading: '更新日志',
            defaultOpen: true,
            scrollable: true,
            content: `v6.02 更新内容：
1.修正线下我方发送真实语音的气泡左侧复听键显示bug，以及修正所有地方的复听无效问题。
2.修正部分手机我方语音发送后复听有回声问题。
3.修正生图后长按弹窗无法关闭问题。
4.修正共伴部分ios无法上传音频文件问题。
5.新增图片放大后右上角的保存键，可以点击保存图片。
`
        }
    ]
};

// ==================== 公告管理器 ====================
const AnnouncementManager = {

    async init() {
        // 等待数据库就绪
        if (window.AppDBReady) {
            await window.AppDBReady;
        }
        console.log('[公告弹窗] 数据库就绪，开始检查公告版本');

        // 读取用户已读版本
        const record = await AppDB.appSettings.get('announcement_read_version');
        const readVersion = record ? record.value : null;
        console.log('[公告弹窗] 已读版本:', readVersion, '当前版本:', ANNOUNCEMENT.version);

        // 版本相同 → 不弹
        if (readVersion === ANNOUNCEMENT.version) {
            console.log('[公告弹窗] 版本相同，跳过');
            return;
        }

        // 读取折叠偏好
        const foldRecord = await AppDB.appSettings.get('announcement_fold_state');
        const savedFoldState = foldRecord ? foldRecord.value : null;

        // 渲染并显示
        console.log('[公告弹窗] 准备显示弹窗');
        this.render(savedFoldState);
        this.bindEvents();
        this.show();
    },

    render(savedFoldState) {
        // 设置标题
        const titleEl = document.getElementById('announcement-title');
        if (titleEl) {
            titleEl.textContent = ANNOUNCEMENT.title;
        }

        // 渲染区块
        const container = document.getElementById('announcement-sections');
        if (!container) return;
        container.innerHTML = '';

        ANNOUNCEMENT.sections.forEach(section => {
            // 优先使用用户保存的折叠状态，否则用默认值
            const isOpen = (savedFoldState && savedFoldState[section.id] !== undefined)
                ? savedFoldState[section.id]
                : section.defaultOpen;

            const sectionEl = document.createElement('div');
            sectionEl.className = 'announcement-section'
                + (isOpen ? ' open' : '')
                + (section.scrollable ? ' announcement-section--scroll' : '');
            sectionEl.setAttribute('data-section', section.id);

            // 标题行（可点击折叠）
            const headerEl = document.createElement('div');
            headerEl.className = 'announcement-section-header';
            headerEl.innerHTML = `
                <span class="announcement-section-arrow">›</span>
                <span class="announcement-section-icon">${section.icon}</span>
                <span class="announcement-section-heading">${section.heading}</span>
            `;

            // 内容区
            const contentEl = document.createElement('div');
            contentEl.className = 'announcement-section-body';

            const textEl = document.createElement('div');
            textEl.className = 'announcement-section-content';
            textEl.textContent = section.content;

            contentEl.appendChild(textEl);
            sectionEl.appendChild(headerEl);
            sectionEl.appendChild(contentEl);
            container.appendChild(sectionEl);
        });
    },

    bindEvents() {
        // 区块折叠/展开
        const container = document.getElementById('announcement-sections');
        if (container) {
            container.addEventListener('click', (e) => {
                const header = e.target.closest('.announcement-section-header');
                if (!header) return;
                const section = header.closest('.announcement-section');
                if (section) {
                    section.classList.toggle('open');
                }
            });
        }

        // "我知道了" 按钮
        const dismissBtn = document.getElementById('announcement-dismiss-btn');
        if (dismissBtn) {
            dismissBtn.addEventListener('click', () => {
                this.dismiss();
            });
        }

        // 点击蒙层外部不关闭（强制阅读）
    },

    show() {
        const overlay = document.getElementById('announcement-overlay');
        if (!overlay) return;
        overlay.style.display = 'flex';
        requestAnimationFrame(() => {
            overlay.classList.add('active');
        });
    },

    async dismiss() {
        // 保存已读版本
        await AppDB.appSettings.put({
            key: 'announcement_read_version',
            value: ANNOUNCEMENT.version
        });

        // 保存折叠状态
        await this.saveFoldState();

        // 关闭动画
        const overlay = document.getElementById('announcement-overlay');
        if (!overlay) return;
        overlay.classList.remove('active');
        setTimeout(() => {
            overlay.style.display = 'none';
        }, 300);
    },

    async saveFoldState() {
        const state = {};
        ANNOUNCEMENT.sections.forEach(section => {
            const el = document.querySelector(`[data-section="${section.id}"]`);
            state[section.id] = el ? el.classList.contains('open') : section.defaultOpen;
        });
        await AppDB.appSettings.put({
            key: 'announcement_fold_state',
            value: state
        });
    }
};

// ==================== 初始化 ====================
document.addEventListener('DOMContentLoaded', () => {
    AnnouncementManager.init().catch(err => {
        console.error('[公告弹窗] 初始化失败:', err);
    });
});
